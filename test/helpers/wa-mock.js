const path = require('path');

/**
 * Loads src/sender.js with its two external dependencies replaced by fakes,
 * by pre-seeding the CommonJS require cache. This lets us exercise the real
 * send loop logic without launching Puppeteer or hitting WhatsApp.
 *
 * Returns { sendCampaign, getFakeClient, setFakeClient, MessageMediaCalls }.
 */
function loadSenderWithMocks() {
  const srcDir = path.join(__dirname, '..', '..', 'src');
  const waWebPath = require.resolve('whatsapp-web.js', { paths: [srcDir] });
  const waPath = require.resolve(path.join(srcDir, 'whatsapp.js'));
  const senderPath = require.resolve(path.join(srcDir, 'sender.js'));

  const MessageMediaCalls = [];
  class FakeMessageMedia {
    constructor(mimetype, data, filename) {
      this.mimetype = mimetype;
      this.data = data;
      this.filename = filename;
      MessageMediaCalls.push({ mimetype, data, filename });
    }
  }

  let fakeClient = null;
  let ensureReadyCalls = 0;
  let healthy = true;
  const setFakeClient = (c) => { fakeClient = c; };
  const getFakeClient = () => fakeClient;
  const setHealthy = (v) => { healthy = !!v; };

  // Seed the cache so sender.js picks up the fakes on require.
  require.cache[waWebPath] = {
    id: waWebPath, filename: waWebPath, loaded: true,
    exports: { MessageMedia: FakeMessageMedia },
  };
  require.cache[waPath] = {
    id: waPath, filename: waPath, loaded: true,
    exports: {
      getClient: () => fakeClient,
      init: () => {},
      getStatus: () => ({ state: 'ready', info: null }),
      isClientHealthy: async () => healthy,
      isStaleSessionError: (err) => {
        const msg = String(err?.message || err || '').toLowerCase();
        return /detached frame|target closed|session closed|protocol error/i.test(msg);
      },
      ensureReady: async () => {
        ensureReadyCalls++;
        return { ok: true };
      },
    },
  };

  delete require.cache[senderPath];
  const {
    sendCampaign,
    dedupeChatIds,
    STALE_ABORT_MSG,
    friendlySendError,
    isNumberUnresolvedError,
    isDeliveryUnconfirmedError,
    MSG_NUMBER_NOT_ON_WA,
    MSG_DELIVERY_UNCONFIRMED,
    MSG_SESSION_UNHEALTHY,
    DELAY_MIN_MS,
    DELAY_MAX_MS,
  } = require(senderPath);

  return {
    sendCampaign,
    dedupeChatIds,
    STALE_ABORT_MSG,
    friendlySendError,
    isNumberUnresolvedError,
    isDeliveryUnconfirmedError,
    MSG_NUMBER_NOT_ON_WA,
    MSG_DELIVERY_UNCONFIRMED,
    MSG_SESSION_UNHEALTHY,
    setFakeClient,
    getFakeClient,
    setHealthy,
    MessageMediaCalls,
    getEnsureReadyCalls: () => ensureReadyCalls,
    resetEnsureReadyCalls: () => { ensureReadyCalls = 0; },
    DELAY_MIN_MS,
    DELAY_MAX_MS,
  };
}

/** A fake WhatsApp client that records sends and can be told which chatIds fail. */
function makeFakeClient({ failChatIds = [], failError = null, hangChatIds = [], resolveWithoutId = false, ack = 1 } = {}) {
  const failSet = new Set(failChatIds);
  const hangSet = new Set(hangChatIds);
  const sent = [];
  const listeners = new Map();
  return {
    sent,
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(fn);
    },
    off(event, fn) {
      listeners.get(event)?.delete(fn);
    },
    removeListener(event, fn) {
      listeners.get(event)?.delete(fn);
    },
    async sendMessage(chatId, content, options) {
      sent.push({ chatId, content, options });
      if (failSet.has(chatId)) {
        throw failError || new Error(`send failed for ${chatId}`);
      }
      if (hangSet.has(chatId)) {
        await new Promise(() => {});
      }
      if (resolveWithoutId) return {};
      return { id: { _serialized: `${chatId}_msg` }, ack };
    },
  };
}

/** Collects socket.io emit() calls for assertions. */
function makeFakeIo() {
  const events = [];
  return {
    events,
    emit(event, payload) { events.push({ event, payload }); },
    byType(type) { return events.filter((e) => e.event === type); },
    progressFor(chatId) {
      return events.filter((e) => e.event === 'send:progress' && e.payload.chatId === chatId);
    },
  };
}

/**
 * Collapse only the sender's inter-message throttle (2–5s). Keep short timers
 * (ACK timeout in tests) on the real clock so Promise.race still works.
 */
function patchInstantTimers() {
  const original = global.setTimeout;
  global.setTimeout = (fn, ms, ...args) => {
    if (typeof ms === 'number' && ms >= 2000 && ms <= 5000) {
      Promise.resolve().then(() => fn(...args));
      return 0;
    }
    return original(fn, ms, ...args);
  };
  return () => { global.setTimeout = original; };
}

module.exports = { loadSenderWithMocks, makeFakeClient, makeFakeIo, patchInstantTimers };
