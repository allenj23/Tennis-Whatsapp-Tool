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
    const runnable = [...timers.values()].filter((t) => !t.cleared && t.ms === ms);
    runnable.forEach((t) => {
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
  return Promise.resolve().then(() => Promise.resolve());
}

function loadWhatsappWithMocks() {
  process.env.WA_STOP_SETTLE_MS = '50';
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
      this.pupPage = { isClosed: () => false };
      this.pupBrowser = { close: async () => {} };
    }
    async initialize() { return undefined; }
    async destroy() { return undefined; }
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
  return { mod, instances };
}

describe('whatsapp lifecycle watchdogs', () => {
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
    delete process.env.WA_SKIP_ORPHAN_KILL;
  });

  test('restarts client when stuck after authenticated WITHOUT wiping session', async () => {
    const { mod, instances } = loadWhatsappWithMocks();
    const io = { events: [], emit(event, payload) { this.events.push({ event, payload }); } };
    const rmCalls = [];
    const originalRm = fs.promises.rm;
    fs.promises.rm = async (target, opts) => {
      rmCalls.push({ target: String(target), opts });
    };

    try {
      mod.init(io);
      assert.equal(instances.length, 1);

      instances[0].emit('authenticated');
      timers.runByDelay(60_000);
      for (let i = 0; i < 20; i++) {
        await flushMicrotasks();
        timers.flushAll();
      }

      assert.ok(io.events.some((e) => e.event === 'wa:authenticated'));
      assert.ok(io.events.some((e) => e.event === 'wa:reconnecting'));
      assert.ok(instances.length >= 2);
      const wiped = rmCalls.some((c) =>
        String(c.target).includes('session') && c.opts?.recursive
      );
      assert.equal(wiped, false, 'authenticated hang must not wipe LocalAuth session');
    } finally {
      fs.promises.rm = originalRm;
    }
  });

  test('does not restart when ready arrives before watchdog', async () => {
    const { mod, instances } = loadWhatsappWithMocks();
    const io = { events: [], emit(event, payload) { this.events.push({ event, payload }); } };

    mod.init(io);
    instances[0].emit('authenticated');
    instances[0].emit('ready');

    timers.runByDelay(60_000);
    await flushMicrotasks();

    assert.equal(instances.length, 1);
    assert.ok(io.events.some((e) => e.event === 'wa:ready'));
  });

  test('keeps QR watchdog behavior for no-response startup', async () => {
    const { mod } = loadWhatsappWithMocks();
    const io = { events: [], emit(event, payload) { this.events.push({ event, payload }); } };

    mod.init(io);
    timers.runByDelay(90_000);
    await flushMicrotasks();

    assert.ok(
      io.events.some(
        (e) => e.event === 'wa:auth_failure'
          && String(e.payload).includes('נדרש לסרוק QR')
      )
    );
  });
});

