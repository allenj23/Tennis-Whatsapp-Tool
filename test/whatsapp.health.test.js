const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { EventEmitter } = require('events');
const fs = require('fs');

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

  function flushAll() {
    const pending = [...timers.values()].filter((t) => !t.cleared);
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

  return { runByDelay, flushAll, restore };
}

function flushMicrotasks() {
  return Promise.resolve()
    .then(() => Promise.resolve())
    .then(() => Promise.resolve())
    .then(() => Promise.resolve());
}

async function drainTimers(timers, rounds = 8) {
  for (let i = 0; i < rounds; i++) {
    await flushMicrotasks();
    timers.flushAll();
  }
  await flushMicrotasks();
}

function loadWhatsappWithMocks({ healthy = true, getStateImpl } = {}) {
  process.env.WA_STOP_SETTLE_MS = '50';
  process.env.WA_LOCK_RETRY_BACKOFF_MS = '100';
  process.env.WA_ENSURE_READY_WAIT_MS = '1500';
  process.env.WA_SKIP_ORPHAN_KILL = '1';

  const srcDir = path.join(__dirname, '..', 'src');
  const whatsappPath = require.resolve(path.join(srcDir, 'whatsapp.js'));
  const waWebPath = require.resolve('whatsapp-web.js', { paths: [srcDir] });
  const qrPath = require.resolve('qrcode', { paths: [srcDir] });

  const instances = [];
  class FakeClient extends EventEmitter {
    constructor() {
      super();
      this.info = { pushname: 'Tester', wid: { user: '972501234567' } };
      this.pupPage = {
        isClosed: () => !healthy,
      };
      this.pupBrowser = {
        closeCalls: 0,
        close: async function close() { this.closeCalls++; },
      };
    }
    async initialize() { return undefined; }
    async destroy() { return undefined; }
    async getState() {
      if (getStateImpl) return getStateImpl();
      if (!healthy) throw new Error('attempted to use detached Frame');
      return 'CONNECTED';
    }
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
  return { mod, instances, setHealthy: (v) => { healthy = v; } };
}

describe('whatsapp health layer', () => {
  let timers;
  let originalRm;

  beforeEach(() => {
    timers = createFakeTimers();
    originalRm = fs.promises.rm;
    fs.promises.rm = async () => {};
  });

  afterEach(() => {
    timers.restore();
    fs.promises.rm = originalRm;
    delete process.env.WA_STOP_SETTLE_MS;
    delete process.env.WA_LOCK_RETRY_BACKOFF_MS;
    delete process.env.WA_ENSURE_READY_WAIT_MS;
    delete process.env.WA_SKIP_ORPHAN_KILL;
  });

  test('isStaleSessionError detects detached and related failures', () => {
    const { mod } = loadWhatsappWithMocks();
    assert.equal(mod.isStaleSessionError(new Error('attempted to use detached Frame')), true);
    assert.equal(mod.isStaleSessionError(new Error('Target closed')), true);
    assert.equal(mod.isStaleSessionError(new Error('random failure')), false);
  });

  test('isClientHealthy returns true when ready and page responds', async () => {
    const { mod, instances } = loadWhatsappWithMocks({ healthy: true });
    const io = { events: [], emit(event, payload) { this.events.push({ event, payload }); } };
    mod.init(io);
    instances[0].emit('ready');
    assert.equal(await mod.isClientHealthy(), true);
  });

  test('isClientHealthy returns false when getState throws stale error', async () => {
    const { mod, instances } = loadWhatsappWithMocks({
      healthy: true,
      getStateImpl: async () => { throw new Error('Protocol error'); },
    });
    const io = { events: [], emit() {} };
    mod.init(io);
    instances[0].emit('ready');
    assert.equal(await mod.isClientHealthy(), false);
  });

  test('isClientHealthy returns false when getState is not CONNECTED', async () => {
    const { mod, instances } = loadWhatsappWithMocks({
      healthy: true,
      getStateImpl: async () => 'TIMEOUT',
    });
    const io = { events: [], emit() {} };
    mod.init(io);
    instances[0].emit('ready');
    assert.equal(await mod.isClientHealthy(), false);
  });

  test('softRestart emits wa:reconnecting and boots a new client', async () => {
    const { mod, instances } = loadWhatsappWithMocks();
    const io = { events: [], emit(event, payload) { this.events.push({ event, payload }); } };
    mod.init(io);
    instances[0].emit('ready');

    const restartPromise = mod.softRestart(io, 'test');
    await drainTimers(timers, 12);
    await restartPromise;

    assert.ok(io.events.some((e) => e.event === 'wa:reconnecting'));
    assert.equal(instances.length, 2);
  });

  test('ensureReady returns ok immediately for healthy ready client', async () => {
    const { mod, instances } = loadWhatsappWithMocks({ healthy: true });
    const io = { events: [], emit() {} };
    mod.init(io);
    instances[0].emit('ready');

    const result = await mod.ensureReady(io);
    assert.deepEqual(result, { ok: true });
  });

  test('heartbeat triggers soft restart when client becomes unhealthy', async () => {
    const ctx = loadWhatsappWithMocks({ healthy: true });
    const { mod, instances } = ctx;
    const io = { events: [], emit(event, payload) { this.events.push({ event, payload }); } };
    mod.init(io);
    instances[0].emit('ready');

    ctx.setHealthy(false);
    timers.runByDelay(50_000);
    await drainTimers(timers, 12);

    assert.ok(io.events.some((e) => e.event === 'wa:reconnecting'));
    assert.equal(instances.length, 2);
  });
});
