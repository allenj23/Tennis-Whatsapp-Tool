const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode');

const execFileAsync = promisify(execFile);

const SESSION_DIR = path.join(process.cwd(), '.wwebjs_auth', 'session');
const QR_INIT_TIMEOUT_MS = 90_000;
const SESSION_READY_TIMEOUT_MS = 60_000;
const HEALTH_CHECK_TIMEOUT_MS = 8_000;
const HEARTBEAT_INTERVAL_MS = 50_000;
const ENSURE_READY_WAIT_MS = Number(process.env.WA_ENSURE_READY_WAIT_MS) || 45_000;
const ENSURE_READY_SOFT_ATTEMPTS = 2;
const LOCK_RETRY_ATTEMPTS = Number(process.env.WA_LOCK_RETRY_ATTEMPTS) || 3;
const LOCK_RETRY_BACKOFF_MS = Number(process.env.WA_LOCK_RETRY_BACKOFF_MS) || 1500;
const STOP_SETTLE_MS = Number(process.env.WA_STOP_SETTLE_MS) || 800;
const SESSION_READY_SOFT_ATTEMPTS = Number(process.env.WA_SESSION_READY_SOFT_ATTEMPTS) || 3;
const INIT_SOFT_RETRY_ATTEMPTS = Number(process.env.WA_INIT_SOFT_RETRY_ATTEMPTS) || 2;

const MSG_NOT_READY = 'וואטסאפ עדיין לא מוכן לשליחה.';
const MSG_RECONNECTING = 'וואטסאפ מתחבר מחדש. נסו שוב בעוד כמה שניות.';
const MSG_NEEDS_QR = 'נדרש לסרוק QR — פנו למשרד או סרקו מחדש.';

let client = null;
let clientGeneration = 0;
let currentState = 'disconnected'; // disconnected | authenticating | reconnecting | ready
let currentInfo = null;
let lastQrDataUrl = null;
let initTimer = null;
let sessionReadyTimer = null;
let restartTimer = null;
let heartbeatTimer = null;
let _softRestartInProgress = false;
let _softRestartGeneration = 0;
let _bootInProgress = false;
let _ensureReadyChain = null;
let _io = null;
let _lastInitWasLock = false;
let _sessionReadySoftCount = 0;

function getStatus() {
  return { state: currentState, info: currentInfo };
}

function getLastQr() {
  return lastQrDataUrl;
}

function isStaleSessionError(err) {
  const msg = String(err?.message || err || '').toLowerCase();
  return /detached frame|target closed|session closed|protocol error|browser has disconnected|navigation failed|page has been closed|execution context was destroyed/i.test(msg);
}

function isSessionLockError(err) {
  const msg = String(err?.message || err || '');
  const lower = msg.toLowerCase();
  if (/browser is already running/i.test(msg)) return true;
  if (/userdatadir/i.test(msg)) return true;
  if (/singletonlock/i.test(msg)) return true;
  if (/profile appears to be in use/i.test(msg)) return true;
  if (/the browser is already running for/i.test(msg)) return true;
  if (msg.includes('EBUSY') && (msg.includes('wwebjs_auth') || lower.includes('session'))) return true;
  return false;
}

async function isClientHealthy() {
  if (!client || currentState !== 'ready') return false;
  try {
    const page = client.pupPage;
    if (!page || (typeof page.isClosed === 'function' && page.isClosed())) return false;

    if (typeof client.getState === 'function') {
      const state = await Promise.race([
        client.getState(),
        new Promise((_, reject) => {
          setTimeout(() => reject(new Error('health check timeout')), HEALTH_CHECK_TIMEOUT_MS);
        }),
      ]);
      // CONNECTED is the only state that can actually deliver. OPENING/PAIRING/etc.
      // mean the socket is not ready — treat as unhealthy so we do not false-send.
      if (state && state !== 'CONNECTED') return false;
    }
    return true;
  } catch {
    return false;
  }
}

function _clearInitTimer() {
  if (initTimer) {
    clearTimeout(initTimer);
    initTimer = null;
  }
}

function _clearSessionReadyTimer() {
  if (sessionReadyTimer) {
    clearTimeout(sessionReadyTimer);
    sessionReadyTimer = null;
  }
}

function _clearHeartbeat() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

function _releaseSoftRestartMutex(generation) {
  if (generation != null && generation !== _softRestartGeneration) return;
  _softRestartInProgress = false;
}

function _markBootTerminal(generation) {
  if (generation === clientGeneration) {
    _bootInProgress = false;
    _releaseSoftRestartMutex(generation);
  }
}

function _startHeartbeat(io) {
  _clearHeartbeat();
  heartbeatTimer = setInterval(async () => {
    if (currentState !== 'ready') return;
    const healthy = await isClientHealthy();
    if (healthy) return;
    console.warn('[whatsapp] Heartbeat: session unhealthy — reconnecting');
    softRestart(io, 'heartbeat').catch((err) => {
      console.error('[whatsapp] Heartbeat reconnect failed:', err.message);
    });
  }, HEARTBEAT_INTERVAL_MS);
}

function _delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Wipe LocalAuth profile. ONLY for explicit Sign out or WhatsApp LOGOUT.
 * Never call this on sleep/wake recovery, hang, or init failure.
 */
async function _clearSessionDir() {
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      await fs.promises.rm(SESSION_DIR, { recursive: true, force: true, maxRetries: 5 });
      return true;
    } catch (err) {
      if (attempt === 7) {
        console.warn('[whatsapp] Could not clear session folder:', err.message);
        return false;
      }
      await _delay(400 * (attempt + 1));
    }
  }
  return false;
}

async function _removeLockFiles() {
  const candidates = [
    path.join(SESSION_DIR, 'SingletonLock'),
    path.join(SESSION_DIR, 'lockfile'),
    path.join(SESSION_DIR, 'SingletonCookie'),
    path.join(SESSION_DIR, 'SingletonSocket'),
  ];
  for (const file of candidates) {
    try {
      await fs.promises.rm(file, { force: true });
    } catch {
      // ignore
    }
  }
}

/**
 * Build the orphan-kill PowerShell script body (exported for unit tests).
 * Uses a here-string so Windows paths need no escaping.
 */
function buildOrphanKillScript(sessionDir = SESSION_DIR) {
  return [
    "$marker = @'",
    sessionDir,
    "'@",
    'Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |',
    "  Where-Object { $_.Name -match '^(chrome|chromium)\\.exe$' -and $_.CommandLine -and $_.CommandLine.Contains($marker) } |",
    '  ForEach-Object {',
    '    try { Stop-Process -Id $_.ProcessId -Force -ErrorAction Stop; Write-Output $_.ProcessId } catch {}',
    '  }',
    '',
  ].join('\n');
}

/**
 * After PC sleep, orphan Chromium often still holds the profile.
 * Kill only chrome/chromium processes whose command line references our session dir.
 * Uses a temp .ps1 + -File to avoid PowerShell -Command quoting bugs.
 */
async function _killOrphanChromium() {
  if (process.platform !== 'win32') return;
  if (process.env.WA_SKIP_ORPHAN_KILL === '1') return;

  const os = require('os');
  const scriptPath = path.join(os.tmpdir(), `wa-orphan-kill-${process.pid}-${Date.now()}.ps1`);
  const script = buildOrphanKillScript(SESSION_DIR);

  try {
    await fs.promises.writeFile(scriptPath, script, 'utf8');
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
      { timeout: 12_000, windowsHide: true }
    );
    const killed = String(stdout || '').trim();
    if (killed) {
      console.warn('[whatsapp] Killed orphan Chromium PIDs:', killed.replace(/\s+/g, ' '));
    }
  } catch (err) {
    const firstLine = String(err?.message || err).split('\n')[0];
    console.warn('[whatsapp] Orphan Chromium kill skipped:', firstLine);
  } finally {
    try {
      await fs.promises.unlink(scriptPath);
    } catch {
      // ignore
    }
  }
}

async function _forceCloseBrowser(active) {
  if (active) {
    try {
      await active.destroy();
    } catch (err) {
      // Expected when Chrome already died after sleep — keep quiet unless unusual.
      if (!isStaleSessionError(err) && !isSessionLockError(err)) {
        console.warn('[whatsapp] Destroy:', err.message);
      }
    }

    try {
      const browser = active.pupBrowser;
      if (browser && typeof browser.close === 'function') {
        await browser.close();
      }
    } catch (err) {
      if (!isStaleSessionError(err) && !isSessionLockError(err)) {
        console.warn('[whatsapp] pupBrowser.close:', err.message);
      }
    }
  }

  await _delay(STOP_SETTLE_MS);
  await _killOrphanChromium();
  await _removeLockFiles();
  await _delay(STOP_SETTLE_MS);
}

function _attachHandlers(c, io, generation) {
  c.on('qr', async (qr) => {
    if (generation !== clientGeneration) return;
    currentState = 'authenticating';
    currentInfo = null;
    _clearInitTimer();
    // QR with an existing LocalAuth profile usually means WhatsApp invalidated the link.
    // Do not wipe here — show QR so the clerk can re-link the same profile folder.
    console.log('WhatsApp QR received');
    try {
      const dataUrl = await qrcode.toDataURL(qr);
      lastQrDataUrl = dataUrl;
      io.emit('wa:qr', dataUrl);
    } catch (err) {
      console.error('Failed to generate QR data URL:', err);
    }
  });

  c.on('authenticated', () => {
    if (generation !== clientGeneration) return;
    currentState = 'authenticating';
    lastQrDataUrl = null;
    _clearInitTimer();
    _startSessionReadyTimer(io, generation);
    io.emit('wa:authenticated');
    console.log('WhatsApp authenticated, loading session...');
  });

  c.on('ready', () => {
    if (generation !== clientGeneration) return;
    currentState = 'ready';
    lastQrDataUrl = null;
    _lastInitWasLock = false;
    _sessionReadySoftCount = 0;
    _bootInProgress = false;
    _clearInitTimer();
    _clearSessionReadyTimer();
    _releaseSoftRestartMutex(generation);
    currentInfo = {
      name: c.info.pushname,
      phone: c.info.wid.user,
    };
    _startHeartbeat(io);
    io.emit('wa:ready', currentInfo);
    console.log(`WhatsApp ready — ${currentInfo.name} (${currentInfo.phone})`);
  });

  c.on('auth_failure', (msg) => {
    if (generation !== clientGeneration) return;
    currentState = 'disconnected';
    currentInfo = null;
    lastQrDataUrl = null;
    _clearInitTimer();
    _clearSessionReadyTimer();
    _clearHeartbeat();
    _markBootTerminal(generation);
    io.emit('wa:auth_failure', msg);
    console.error('WhatsApp auth failure:', msg);
  });

  c.on('disconnected', (reason) => {
    if (generation !== clientGeneration) return;
    currentState = 'disconnected';
    currentInfo = null;
    lastQrDataUrl = null;
    _clearInitTimer();
    _clearSessionReadyTimer();
    _clearHeartbeat();
    _markBootTerminal(generation);
    io.emit('wa:disconnected', reason);
    console.log('WhatsApp disconnected:', reason);

    const isLogout = reason === 'logged_out'
      || String(reason).toUpperCase() === 'LOGOUT';
    if (isLogout) {
      // Real unlink from phone — wipe and restart so a fresh QR can be scanned.
      _scheduleHardReset(io, 'logout');
    } else {
      softRestart(io, `disconnected:${reason}`).catch((err) => {
        console.error('[whatsapp] Soft restart after disconnect failed:', err.message);
      });
    }
  });
}

function _scheduleHardReset(io, reason) {
  if (restartTimer) return;
  restartTimer = setTimeout(async () => {
    restartTimer = null;
    console.log(`[whatsapp] Hard reset after ${reason} (session wipe intentional)...`);
    await recover(io);
  }, 1500);
}

function _startInitTimer(io, generation) {
  _clearInitTimer();
  initTimer = setTimeout(() => {
    if (generation !== clientGeneration) return;
    if (currentState !== 'disconnected' && currentState !== 'reconnecting') return;
    console.error('[whatsapp] Timed out waiting for QR / startup');
    _markBootTerminal(generation);
    io.emit('wa:auth_failure', MSG_NEEDS_QR);
  }, QR_INIT_TIMEOUT_MS);
}

function _startSessionReadyTimer(io, generation) {
  _clearSessionReadyTimer();
  sessionReadyTimer = setTimeout(async () => {
    if (generation !== clientGeneration) return;
    if (currentState !== 'authenticating') return;
    console.error('[whatsapp] Timed out waiting for ready after authenticated — soft restart (keeping session)');
    io.emit('wa:reconnecting', { reason: 'session_ready_timeout' });

    _sessionReadySoftCount += 1;
    if (_sessionReadySoftCount > SESSION_READY_SOFT_ATTEMPTS) {
      console.error('[whatsapp] Session ready soft attempts exhausted — staying reconnecting, NOT wiping session');
      currentState = 'reconnecting';
      _markBootTerminal(generation);
      io.emit('wa:reconnecting', { reason: 'session_ready_exhausted' });
      return;
    }

    await softRestart(io, `session_ready_timeout:${_sessionReadySoftCount}`);
  }, SESSION_READY_TIMEOUT_MS);
}

async function _handleInitFailure(io, generation, err, lockAttempt, softAttempt = 0) {
  if (generation !== clientGeneration) return;
  _clearInitTimer();
  console.error('[whatsapp] Initialize failed:', err.message);

  const failed = client;
  client = null;

  if (isSessionLockError(err)) {
    _lastInitWasLock = true;
    currentState = 'reconnecting';
    io.emit('wa:reconnecting', { reason: 'browser_lock' });
    console.warn(`[whatsapp] Browser lock detected (attempt ${lockAttempt + 1}/${LOCK_RETRY_ATTEMPTS})`);

    await _forceCloseBrowser(failed);

    if (lockAttempt + 1 < LOCK_RETRY_ATTEMPTS) {
      await _delay(LOCK_RETRY_BACKOFF_MS * (lockAttempt + 1));
      if (generation !== clientGeneration) return;
      const nextGen = ++clientGeneration;
      _bootClient(io, nextGen, { lockAttempt: lockAttempt + 1, force: true });
      return;
    }

    console.error('[whatsapp] Browser lock persisted after retries — NOT wiping session');
    currentState = 'reconnecting';
    io.emit('wa:reconnecting', { reason: 'browser_lock_exhausted' });
    _markBootTerminal(generation);
    return;
  }

  _lastInitWasLock = false;
  await _forceCloseBrowser(failed);

  // Stale / unclassified: soft retry WITHOUT wiping LocalAuth profile.
  if (softAttempt + 1 < INIT_SOFT_RETRY_ATTEMPTS) {
    currentState = 'reconnecting';
    io.emit('wa:reconnecting', { reason: isStaleSessionError(err) ? 'stale_init' : 'init_retry' });
    console.warn(`[whatsapp] Init soft retry ${softAttempt + 1}/${INIT_SOFT_RETRY_ATTEMPTS} (keeping session)`);
    await _delay(LOCK_RETRY_BACKOFF_MS);
    if (generation !== clientGeneration) return;
    const nextGen = ++clientGeneration;
    _bootClient(io, nextGen, { lockAttempt: 0, softAttempt: softAttempt + 1, force: true });
    return;
  }

  console.error('[whatsapp] Init retries exhausted — staying reconnecting, NOT wiping session');
  currentState = 'reconnecting';
  io.emit('wa:reconnecting', { reason: 'init_exhausted' });
  _markBootTerminal(generation);
}

function _bootClient(io, generation, opts = {}) {
  const lockAttempt = opts.lockAttempt || 0;
  const softAttempt = opts.softAttempt || 0;
  const force = !!opts.force;

  if (_bootInProgress && !force && lockAttempt === 0 && softAttempt === 0) {
    console.warn('[whatsapp] Boot already in progress — skipping parallel boot');
    return;
  }

  _bootInProgress = true;
  if (lockAttempt > 0 || softAttempt > 0 || currentState === 'ready') {
    currentState = 'reconnecting';
  }

  client = new Client({
    authStrategy: new LocalAuth({ rmMaxRetries: 15 }),
    puppeteer: {
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-features=IsolateOrigins,site-per-process,MemorySaverMode',
        '--disable-site-isolation-trials',
        '--memory-pressure-off',
      ],
    },
  });

  _attachHandlers(client, io, generation);
  _startInitTimer(io, generation);

  client.initialize()
    .then(() => {
      // initialize resolved; ready event may still be pending — keep boot flag until ready/terminal
      if (generation === clientGeneration) {
        // leave _bootInProgress true until ready / failure
      }
    })
    .catch(async (err) => {
      _bootInProgress = false;
      await _handleInitFailure(io, generation, err, lockAttempt, softAttempt);
    });

  console.log('WhatsApp client initializing...');
}

function _startClient(io) {
  const generation = ++clientGeneration;
  currentState = 'disconnected';
  currentInfo = null;
  lastQrDataUrl = null;
  _lastInitWasLock = false;
  _bootInProgress = false;
  _sessionReadySoftCount = 0;
  _clearSessionReadyTimer();
  _clearHeartbeat();
  _bootClient(io, generation, { lockAttempt: 0, force: true });
}

async function softRestart(io, reason) {
  const socketIo = io || _io;
  if (!socketIo) return;
  if (_softRestartInProgress) {
    console.warn(`[whatsapp] Soft restart skipped (already in progress): ${reason}`);
    return;
  }

  _softRestartInProgress = true;
  const generation = ++clientGeneration;
  _softRestartGeneration = generation;

  try {
    console.warn(`[whatsapp] Reconnecting (${reason})…`);
    socketIo.emit('wa:reconnecting', { reason });
    currentState = 'reconnecting';
    currentInfo = null;
    _clearHeartbeat();

    if (restartTimer) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }

    const active = client;
    client = null;
    _bootInProgress = false;
    _clearInitTimer();
    _clearSessionReadyTimer();
    await _forceCloseBrowser(active);
    _bootClient(socketIo, generation, { lockAttempt: 0, force: true });
    // Mutex stays held until ready / terminal failure for this generation.
  } catch (err) {
    console.error('[whatsapp] Soft restart failed:', err.message);
    _releaseSoftRestartMutex(generation);
  }
}

async function _waitForHealthyReady(deadlineMs) {
  const deadline = Date.now() + deadlineMs;
  while (Date.now() < deadline) {
    if (currentState === 'ready' && await isClientHealthy()) return true;
    if (lastQrDataUrl && currentState !== 'ready' && !_lastInitWasLock) return false;
    await _delay(500);
  }
  return currentState === 'ready' && await isClientHealthy();
}

async function ensureReady(io) {
  if (_ensureReadyChain) return _ensureReadyChain;

  _ensureReadyChain = (async () => {
    const socketIo = io || _io;

    if (currentState === 'ready' && await isClientHealthy()) {
      return { ok: true };
    }

    for (let attempt = 0; attempt < ENSURE_READY_SOFT_ATTEMPTS; attempt++) {
      await softRestart(socketIo, `ensureReady:${attempt + 1}`);
      const ready = await _waitForHealthyReady(ENSURE_READY_WAIT_MS);
      if (ready) return { ok: true };

      if (_lastInitWasLock || currentState === 'reconnecting') {
        continue;
      }
    }

    if (lastQrDataUrl && !_lastInitWasLock) {
      return { ok: false, needsQr: true, error: MSG_NEEDS_QR };
    }

    return { ok: false, error: MSG_RECONNECTING };
  })();

  try {
    return await _ensureReadyChain;
  } finally {
    _ensureReadyChain = null;
  }
}

function init(io) {
  _io = io;
  _startClient(io);
}

/** Hard reset: wipe LocalAuth. Only for LOGOUT / explicit Sign out. */
async function recover(io) {
  const socketIo = io || _io;
  if (!socketIo) return;

  if (restartTimer) {
    clearTimeout(restartTimer);
    restartTimer = null;
  }

  _clearHeartbeat();
  clientGeneration++;
  const active = client;
  client = null;
  currentState = 'disconnected';
  currentInfo = null;
  lastQrDataUrl = null;
  _lastInitWasLock = false;
  _sessionReadySoftCount = 0;
  _softRestartInProgress = false;
  _clearInitTimer();
  _clearSessionReadyTimer();

  await _forceCloseBrowser(active);
  await _clearSessionDir();
  _startClient(socketIo);
}

/** Explicit Sign out from UI — wipe session so next link is a clean QR. */
async function disconnect(io) {
  const socketIo = io || _io;
  _clearHeartbeat();
  clientGeneration++;
  const active = client;
  client = null;
  currentState = 'disconnected';
  currentInfo = null;
  lastQrDataUrl = null;
  _lastInitWasLock = false;
  _sessionReadySoftCount = 0;
  _softRestartInProgress = false;
  _clearInitTimer();
  _clearSessionReadyTimer();

  await _forceCloseBrowser(active);
  await _clearSessionDir();

  if (socketIo) _startClient(socketIo);
}

async function shutdown() {
  _clearHeartbeat();
  _clearInitTimer();
  _clearSessionReadyTimer();
  if (restartTimer) {
    clearTimeout(restartTimer);
    restartTimer = null;
  }
  clientGeneration++;
  const active = client;
  client = null;
  currentState = 'disconnected';
  currentInfo = null;
  _softRestartInProgress = false;
  await _forceCloseBrowser(active);
}

function getClient() {
  return client;
}

module.exports = {
  init,
  disconnect,
  recover, // hard wipe — LOGOUT / Sign out only
  softRestart,
  ensureReady,
  shutdown,
  getClient,
  getStatus,
  getLastQr,
  isClientHealthy,
  isStaleSessionError,
  isSessionLockError,
  MSG_NOT_READY,
  MSG_RECONNECTING,
  MSG_NEEDS_QR,
  buildOrphanKillScript,
};
