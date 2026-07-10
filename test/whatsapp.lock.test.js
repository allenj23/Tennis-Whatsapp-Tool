const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { EventEmitter } = require('events');
const fs = require('fs');

const realSetTimeout = global.setTimeout;

const LOCK_ERR = new Error(
  'The browser is already running for C:\\Users\\allen\\Projects\\Tennis-Whatsapp-Tool\\.wwebjs_auth\\session. Use a different \'userDataDir\' or stop the running browser first.'
);

function createFakeTimers() {
  const originalSetTimeout = global.setTimeout;
  const originalClearTimeout = global.clearTimeout;
  const originalSetInterval = global.setInterval;
  const originalClearInterval = global.clearInterval;
  let idSeq = 1;
  const timers = new Map();
  const intervals = new Map();

  global.setTimeout = (fn, ms = 0) => {
    const id = idSeq++;
    timers.set(id, { id, fn, ms, cleared: false });
    return id;
  };

  global.clearTimeout = (id) => {
    const t = timers.get(id);
    if (t) t.cleared = true;
  };

  global.setInterval = (fn, ms = 0) => {
    const id = idSeq++;
    intervals.set(id, { id, fn, ms, cleared: false });
    return id;
  };

  global.clearInterval = (id) => {
    const t = intervals.get(id);
    if (t) t.cleared = true;
  };

  function runByDelay(ms) {
    [...timers.values()].filter((t) => !t.cleared && t.ms === ms).forEach((t) => {
      t.cleared = true;
      t.fn();
    });
    [...intervals.values()].filter((t) => !t.cleared && t.ms === ms).forEach((t) => {
      t.fn();
    });
  }

  function flushTimeouts() {
    const pending = [...timers.values()]
      .filter((t) => !t.cleared)
      .sort((a, b) => a.ms - b.ms);
    pending.forEach((t) => {
      t.cleared = true;
      t.fn();
    });
  }

  function restore() {
    global.setTimeout = originalSetTimeout;
    global.clearTimeout = originalClearTimeout;
    global.setInterval = originalSetInterval;
    global.clearInterval = originalClearInterval;
  }

  return { runByDelay, flushTimeouts, restore, timers };
}

function flushMicrotasks() {
  return Promise.resolve().then(() => Promise.resolve()).then(() => Promise.resolve());
}

async function drain(timers, rounds = 20) {
  // Only advance short recovery delays — never fire QR/session watchdogs (60s/90s).
  const shortDelays = [50, 100, 200, 400, 500, 800, 1500, 3000, 4500];
  for (let i = 0; i < rounds; i++) {
    await flushMicrotasks();
    for (const ms of shortDelays) {
      timers.runByDelay(ms);
    }
  }
  await flushMicrotasks();
}

function loadWhatsappWithMocks({ initializeImpl } = {}) {
  process.env.WA_ENSURE_READY_WAIT_MS = '1500';
  process.env.WA_LOCK_RETRY_BACKOFF_MS = '100';
  process.env.WA_STOP_SETTLE_MS = '50';
  process.env.WA_LOCK_RETRY_ATTEMPTS = '3';
  process.env.WA_SKIP_ORPHAN_KILL = '1';

  const srcDir = path.join(__dirname, '..', 'src');
  const whatsappPath = require.resolve(path.join(srcDir, 'whatsapp.js'));
  const waWebPath = require.resolve('whatsapp-web.js', { paths: [srcDir] });
  const qrPath = require.resolve('qrcode', { paths: [srcDir] });

  const instances = [];
  let initCall = 0;

  class FakeClient extends EventEmitter {
    constructor() {
      super();
      this.info = { pushname: 'Tester', wid: { user: '972501234567' } };
      this.pupPage = { isClosed: () => false };
      this.pupBrowser = {
        closeCalls: 0,
        close: async function close() { this.closeCalls++; },
      };
      this.destroyCalls = 0;
    }
    async initialize() {
      initCall++;
      if (typeof initializeImpl === 'function') {
        return initializeImpl(this, initCall);
      }
      return undefined;
    }
    async destroy() {
      this.destroyCalls++;
      return undefined;
    }
    async getState() { return 'CONNECTED'; }
  }

  require.cache[waWebPath] = {
    id: waWebPath,
    filename: waWebPath,
    loaded: true,
    exports: {
      Client: function ClientMock() {
        const c = new FakeClient();
        instances.push(c);
        return c;
      },
      LocalAuth: class LocalAuthMock {},
    },
  };

  require.cache[qrPath] = {
    id: qrPath,
    filename: qrPath,
    loaded: true,
    exports: { toDataURL: async () => 'data:image/png;base64,test' },
  };

  delete require.cache[whatsappPath];
  const mod = require(whatsappPath);
  return { mod, instances, getInitCall: () => initCall };
}

describe('whatsapp browser lock recovery', () => {
  let timers;
  let originalRm;
  let rmCalls;

  beforeEach(() => {
    timers = createFakeTimers();
    originalRm = fs.promises.rm;
    rmCalls = [];
    fs.promises.rm = async (target, opts) => {
      rmCalls.push({ target: String(target), opts });
    };
  });

  afterEach(() => {
    timers.restore();
    fs.promises.rm = originalRm;
    delete process.env.WA_ENSURE_READY_WAIT_MS;
    delete process.env.WA_LOCK_RETRY_BACKOFF_MS;
    delete process.env.WA_STOP_SETTLE_MS;
    delete process.env.WA_LOCK_RETRY_ATTEMPTS;
    delete process.env.WA_SKIP_ORPHAN_KILL;
  });

  test('isSessionLockError detects browser already running and related messages', () => {
    const { mod } = loadWhatsappWithMocks();
    assert.equal(mod.isSessionLockError(LOCK_ERR), true);
    assert.equal(mod.isSessionLockError(new Error('userDataDir is locked')), true);
    assert.equal(mod.isSessionLockError(new Error('SingletonLock held')), true);
    assert.equal(mod.isSessionLockError(new Error('profile appears to be in use')), true);
    assert.equal(mod.isSessionLockError(new Error('EBUSY: resource busy, unlink \'.wwebjs_auth/session\'')), true);
    assert.equal(mod.isSessionLockError(new Error('random failure')), false);
  });

  test('initialize lock failure retries without clearing session dir', async () => {
    let failCount = 0;
    const { mod, instances } = loadWhatsappWithMocks({
      initializeImpl: async (_c, n) => {
        if (n <= 2) {
          failCount++;
          throw LOCK_ERR;
        }
        return undefined;
      },
    });
    const io = { events: [], emit(event, payload) { this.events.push({ event, payload }); } };

    mod.init(io);
    await drain(timers, 40);

    assert.ok(instances.length >= 3, `expected >=3 clients, got ${instances.length}`);
    instances[instances.length - 1].emit('ready');
    await flushMicrotasks();

    const sessionRm = rmCalls.filter((c) => c.target.includes('session') && c.opts?.recursive);
    assert.equal(sessionRm.length, 0, 'must not wipe session on browser lock');
    assert.ok(io.events.some((e) => e.event === 'wa:reconnecting'));
    assert.ok(io.events.some((e) => e.event === 'wa:ready'));
    assert.equal(io.events.some((e) => e.event === 'wa:auth_failure'), false);
    assert.ok(failCount >= 2);
  });

  test('exhausted lock retries emit reconnecting, not English auth_failure', async () => {
    const { mod } = loadWhatsappWithMocks({
      initializeImpl: async () => { throw LOCK_ERR; },
    });
    const io = { events: [], emit(event, payload) { this.events.push({ event, payload }); } };

    mod.init(io);
    await drain(timers, 50);

    assert.ok(io.events.some((e) => e.event === 'wa:reconnecting'));
    assert.equal(
      io.events.some((e) => e.event === 'wa:auth_failure'
        && String(e.payload).toLowerCase().includes('browser is already running')),
      false
    );
    const sessionRm = rmCalls.filter((c) => c.target.includes('session') && c.opts?.recursive);
    assert.equal(sessionRm.length, 0);
    assert.equal(mod.getStatus().state, 'reconnecting');
  });

  test('softRestart force-closes pupBrowser', async () => {
    const { mod, instances } = loadWhatsappWithMocks();
    const io = { events: [], emit(event, payload) { this.events.push({ event, payload }); } };

    mod.init(io);
    instances[0].emit('ready');
    await flushMicrotasks();

    const first = instances[0];
    const restartPromise = mod.softRestart(io, 'test');
    await drain(timers, 10);
    await restartPromise;

    assert.ok(first.destroyCalls >= 1);
    assert.ok(first.pupBrowser.closeCalls >= 1);
    assert.ok(io.events.some((e) => e.event === 'wa:reconnecting'));
    assert.ok(instances.length >= 2);
  });

  test('ensureReady during lock returns MSG_RECONNECTING not MSG_NEEDS_QR', async () => {
    const { mod } = loadWhatsappWithMocks({
      initializeImpl: async () => { throw LOCK_ERR; },
    });
    const io = { events: [], emit(event, payload) { this.events.push({ event, payload }); } };

    mod.init(io);
    await drain(timers, 30);

    const ensurePromise = mod.ensureReady(io);
    // Real-time wait is short (1500ms * 2) because of env override; keep draining fake timers
    const start = Date.now();
    while (Date.now() - start < 5000) {
      await drain(timers, 5);
      // Check if settled without awaiting forever
      const raced = await Promise.race([
        ensurePromise.then((r) => ({ done: true, r })),
        new Promise((resolve) => realSetTimeout(() => resolve({ done: false }), 50)),
      ]);
      if (raced && raced.done) {
        assert.equal(raced.r.ok, false);
        assert.equal(raced.r.needsQr, undefined);
        assert.equal(raced.r.error, mod.MSG_RECONNECTING);
        return;
      }
    }
    const result = await ensurePromise;
    assert.equal(result.ok, false);
    assert.equal(result.error, mod.MSG_RECONNECTING);
  });

  test('shutdown closes browser without wiping session', async () => {
    const { mod, instances } = loadWhatsappWithMocks();
    const io = { events: [], emit() {} };
    mod.init(io);
    instances[0].emit('ready');
    await flushMicrotasks();

    const shutdownPromise = mod.shutdown();
    await drain(timers, 10);
    await shutdownPromise;

    assert.ok(instances[0].destroyCalls >= 1);
    assert.equal(mod.getClient(), null);
    const sessionRm = rmCalls.filter((c) => c.target.includes('session') && c.opts?.recursive);
    assert.equal(sessionRm.length, 0);
  });

  test('buildOrphanKillScript separates assignment from Get-CimInstance with newlines', () => {
    const { mod } = loadWhatsappWithMocks();
    const script = mod.buildOrphanKillScript('C:\\Users\\allen\\Projects\\Tennis-Whatsapp-Tool\\.wwebjs_auth\\session');
    assert.ok(script.includes('\nGet-CimInstance'), 'Get-CimInstance must start on its own line');
    assert.ok(script.includes("$marker = @'"), 'must use PowerShell here-string');
    assert.equal(script.includes('Get-CimInstance') && !/\$marker = '.+' Get-CimInstance/.test(script), true);
  });
});
