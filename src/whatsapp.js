const fs = require('fs');
const path = require('path');
const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode');

const SESSION_DIR = path.join(process.cwd(), '.wwebjs_auth', 'session');
const QR_INIT_TIMEOUT_MS = 90_000;
const SESSION_READY_TIMEOUT_MS = 60_000;

let client = null;
let clientGeneration = 0;
let currentState = 'disconnected'; // disconnected | authenticating | ready
let currentInfo = null;            // { name, phone } when ready
let lastQrDataUrl = null;
let initTimer = null;              // waiting for first QR/auth progress
let sessionReadyTimer = null;      // waiting for ready after authenticated
let restartTimer = null;
let _io = null;

function getStatus() {
  return { state: currentState, info: currentInfo };
}

function getLastQr() {
  return lastQrDataUrl;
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

function _delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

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

function _attachHandlers(c, io, generation) {
  c.on('qr', async (qr) => {
    if (generation !== clientGeneration) return;
    currentState = 'authenticating';
    currentInfo = null;
    _clearInitTimer();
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
    _clearInitTimer();
    _clearSessionReadyTimer();
    currentInfo = {
      name: c.info.pushname,
      phone: c.info.wid.user,
    };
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
    io.emit('wa:disconnected', reason);
    console.log('WhatsApp disconnected:', reason);

    const isLogout = reason === 'logged_out'
      || String(reason).toUpperCase() === 'LOGOUT';
    if (isLogout) {
      _scheduleRestart(io, 'logout');
    }
  });
}

function _scheduleRestart(io, reason) {
  if (restartTimer) return;
  restartTimer = setTimeout(async () => {
    restartTimer = null;
    console.log(`[whatsapp] Restarting client after ${reason}...`);
    await recover(io);
  }, 1500);
}

function _startInitTimer(io, generation) {
  _clearInitTimer();
  initTimer = setTimeout(() => {
    if (generation !== clientGeneration) return;
    if (currentState !== 'disconnected') return;
    console.error('[whatsapp] Timed out waiting for QR code');
    io.emit('wa:auth_failure', 'WhatsApp did not respond. Try closing the app, wait a few seconds, and start again.');
  }, QR_INIT_TIMEOUT_MS);
}

function _startSessionReadyTimer(io, generation) {
  _clearSessionReadyTimer();
  sessionReadyTimer = setTimeout(async () => {
    if (generation !== clientGeneration) return;
    if (currentState !== 'authenticating') return;
    console.error('[whatsapp] Timed out waiting for ready after authenticated');
    io.emit('wa:auth_failure', 'WhatsApp session is taking too long to load. Restarting client...');
    await recover(io);
  }, SESSION_READY_TIMEOUT_MS);
}

function _startClient(io, isRetry = false) {
  const generation = ++clientGeneration;
  currentState = 'disconnected';
  currentInfo = null;
  lastQrDataUrl = null;
  _clearSessionReadyTimer();

  client = new Client({
    authStrategy: new LocalAuth({ rmMaxRetries: 15 }),
    puppeteer: {
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    },
  });

  _attachHandlers(client, io, generation);
  _startInitTimer(io, generation);

  client.initialize().catch(async (err) => {
    if (generation !== clientGeneration) return;
    _clearInitTimer();
    currentState = 'disconnected';
    console.error('[whatsapp] Initialize failed:', err.message);

    if (!isRetry) {
      console.log('[whatsapp] Retrying with a clean session...');
      clientGeneration++;
      await _stopClient(client);
      client = null;
      await _clearSessionDir();
      _startClient(io, true);
      return;
    }

    io.emit('wa:auth_failure', err.message || 'WhatsApp failed to start.');
  });

  console.log('WhatsApp client initializing...');
}

function init(io) {
  _io = io;
  _startClient(io);
}

async function _stopClient(active) {
  if (!active) return;
  try {
    await active.destroy();
  } catch (err) {
    console.warn('[whatsapp] Destroy:', err.message);
  }
  await _delay(800);
}

async function recover(io) {
  const socketIo = io || _io;
  if (!socketIo) return;

  if (restartTimer) {
    clearTimeout(restartTimer);
    restartTimer = null;
  }

  clientGeneration++;
  const active = client;
  client = null;
  currentState = 'disconnected';
  currentInfo = null;
  lastQrDataUrl = null;
  _clearInitTimer();
  _clearSessionReadyTimer();

  await _stopClient(active);
  await _clearSessionDir();
  _startClient(socketIo);
}

async function disconnect(io) {
  const socketIo = io || _io;
  clientGeneration++;
  const active = client;
  client = null;
  currentState = 'disconnected';
  currentInfo = null;
  lastQrDataUrl = null;
  _clearInitTimer();
  _clearSessionReadyTimer();

  await _stopClient(active);
  await _clearSessionDir();

  if (socketIo) _startClient(socketIo);
}

function getClient() {
  return client;
}

function isSessionLockError(err) {
  const msg = err?.message || String(err || '');
  return msg.includes('EBUSY') && msg.includes('wwebjs_auth');
}

module.exports = {
  init,
  disconnect,
  recover,
  getClient,
  getStatus,
  getLastQr,
  isSessionLockError,
};
