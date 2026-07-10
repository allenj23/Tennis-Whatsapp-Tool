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

  function flushShort() {
    for (const ms of [50, 100, 200, 400, 500, 800, 1500, 3000]) runByDelay(ms);
  }

  function restore() {
    global.setTimeout = originalSetTimeout;
    global.clearTimeout = originalClearTimeout;
    global.setInterval = originalSetInterval;
    global.clearInterval = originalClearInterval;
  }

  return { runByDelay, flushShort, restore };
}

function flushMicrotasks() {
  return Promise.resolve()
    .then(() => Promise.resolve())
    .then(() => Promise.resolve())
    .then(() => Promise.resolve());
}

async function drain(timers, rounds = 25) {
  for (let i = 0; i < rounds; i++) {
    await flushMicrotasks();
    timers.flushShort();
  }
  await flushMicrotasks();
}

function sessionRecursiveRm(rmCalls) {
  return rmCalls.filter((c) => {
    const t = String(c.target).replace(/\\/g, '/');
    return t.includes('.wwebjs_auth') && t.includes('session') && c.opts?.recursive;
  });
}

function loadWhatsappWithMocks({ initializeImpl } = {}) {
  process.env.WA_STOP_SETTLE_MS = '50';
  process.env.WA_LOCK_RETRY_BACKOFF_MS = '100';
  process.env.WA_ENSURE_READY_WAIT_MS = '1500';
  process.env.WA_SKIP_ORPHAN_KILL = '1';
  process.env.WA_SESSION_READY_SOFT_ATTEMPTS = '3';
  process.env.WA_INIT_SOFT_RETRY_ATTEMPTS = '2';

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

describe('whatsapp session wipe invariant', () => {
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
    delete process.env.WA_STOP_SETTLE_MS;
    delete process.env.WA_LOCK_RETRY_BACKOFF_MS;
    delete process.env.WA_ENSURE_READY_WAIT_MS;
    delete process.env.WA_SKIP_ORPHAN_KILL;
    delete process.env.WA_SESSION_READY_SOFT_ATTEMPTS;
    delete process.env.WA_INIT_SOFT_RETRY_ATTEMPTS;
  });

  test('authenticated hang soft-restarts without wiping session dir', async () => {
    const { mod, instances } = loadWhatsappWithMocks();
    const io = { events: [], emit(event, payload) { this.events.push({ event, payload }); } };

    mod.init(io);
    instances[0].emit('authenticated');
    timers.runByDelay(60_000);
    await drain(timers, 30);

    assert.ok(io.events.some((e) => e.event === 'wa:reconnecting'));
    assert.ok(instances.length >= 2, 'expected softRestart to boot a new client');
    assert.equal(sessionRecursiveRm(rmCalls).length, 0, 'must NOT wipe session on authenticated hang');
  });

  test('unclassified initialize failure retries without wiping session', async () => {
    const { mod, instances } = loadWhatsappWithMocks({
      initializeImpl: async (_c, n) => {
        if (n <= 2) throw new Error('net::ERR_CONNECTION_RESET');
        return undefined;
      },
    });
    const io = { events: [], emit(event, payload) { this.events.push({ event, payload }); } };

    mod.init(io);
    await drain(timers, 40);

    assert.ok(instances.length >= 2);
    assert.equal(sessionRecursiveRm(rmCalls).length, 0, 'must NOT wipe session on init failure');
    assert.equal(io.events.some((e) => e.event === 'wa:auth_failure'), false);
  });

  test('softRestart after ready does not wipe session', async () => {
    const { mod, instances } = loadWhatsappWithMocks();
    const io = { events: [], emit(event, payload) { this.events.push({ event, payload }); } };
    mod.init(io);
    instances[0].emit('ready');
    await flushMicrotasks();

    mod.softRestart(io, 'sleep_sim');
    await drain(timers, 15);

    assert.ok(instances.length >= 2);
    assert.equal(sessionRecursiveRm(rmCalls).length, 0);
  });

  test('disconnect (Sign out) DOES wipe session dir', async () => {
    const { mod, instances } = loadWhatsappWithMocks();
    const io = { events: [], emit() {} };
    mod.init(io);
    instances[0].emit('ready');
    await flushMicrotasks();

    mod.disconnect(io);
    await drain(timers, 20);

    assert.ok(sessionRecursiveRm(rmCalls).length >= 1, 'Sign out must wipe session');
  });

  test('recover (logout hard reset) DOES wipe session dir', async () => {
    const { mod, instances } = loadWhatsappWithMocks();
    const io = { events: [], emit() {} };
    mod.init(io);
    instances[0].emit('ready');
    await flushMicrotasks();

    mod.recover(io);
    await drain(timers, 20);

    assert.ok(sessionRecursiveRm(rmCalls).length >= 1, 'recover/logout must wipe session');
  });

  test('second softRestart is ignored while first has not reached ready', async () => {
    const { mod, instances } = loadWhatsappWithMocks();
    const io = { events: [], emit(event, payload) { this.events.push({ event, payload }); } };
    mod.init(io);
    instances[0].emit('ready');
    await flushMicrotasks();

    mod.softRestart(io, 'first');
    await drain(timers, 10);
    const before = instances.length;

    await mod.softRestart(io, 'second');
    await flushMicrotasks();
    assert.equal(instances.length, before, 'second softRestart must not boot another client');

    // Release mutex
    instances[instances.length - 1].emit('ready');
    await flushMicrotasks();
  });
});
