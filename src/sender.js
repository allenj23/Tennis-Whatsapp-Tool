const { MessageMedia } = require('whatsapp-web.js');
const whatsapp = require('./whatsapp');

/** Random delay in ms between MIN and MAX to reduce spam detection risk. */
const DELAY_MIN_MS = 2000;
const DELAY_MAX_MS = 5000;

/** How long to wait for WhatsApp server ACK before treating the send as failed. */
const SEND_ACK_TIMEOUT_MS = 25000;

/** WhatsApp MessageAck: 1 = server has the message (not yet on recipient device). */
const ACK_SERVER = 1;

const STALE_ABORT_MSG = 'החיבור לוואטסאפ התנתק. המערכת מנסה להתחבר מחדש.';

const MSG_NUMBER_NOT_ON_WA =
  'וואטסאפ לא מזהה את המספר. בדקו בגיליון שהמספר נכון ושיש עליו וואטסאפ, ' +
  'או פתחו שיחה ידנית פעם אחת מהטלפון של המשרד ואז נסו שוב («נסה שוב את שנכשלו»).';

const MSG_DELIVERY_UNCONFIRMED =
  'השליחה לא אושרה על ידי וואטסאפ (החיבור כנראה נותק בשקט). ' +
  'המערכת מתחברת מחדש — בדקו בצ׳אטים בוואטסאפ ואז שלחו שוב את שנכשלו.';

const MSG_SESSION_UNHEALTHY =
  'החיבור לוואטסאפ לא תקין כרגע. המערכת מתחברת מחדש — המתינו ואז שלחו שוב.';

function randomDelay() {
  return new Promise((resolve) =>
    setTimeout(resolve, DELAY_MIN_MS + Math.random() * (DELAY_MAX_MS - DELAY_MIN_MS))
  );
}

/** Preserve first-seen order; drop duplicate chatIds (shared phones across enrollments). */
function dedupeChatIds(chatIds) {
  const seen = new Set();
  const out  = [];
  for (const id of chatIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function _emit(io, event, data) {
  const { broadcastTarget } = require('./google-auth/socketAuth');
  broadcastTarget(io).emit(event, data);
}

function messageIdOf(message) {
  if (!message?.id) return null;
  return message.id._serialized || String(message.id);
}

function isNumberUnresolvedError(err) {
  const msg = String(err?.message || err || '').toLowerCase();
  return msg.includes('no lid')
    || msg.includes('lid for user')
    || msg.includes('not registered')
    || msg.includes('invalid wid')
    || msg.includes('no wid')
    || (msg.includes('lid') && (msg.includes('not found') || msg.includes('undefined')));
}

function isDeliveryUnconfirmedError(err) {
  const msg = String(err?.message || err || '');
  return msg === 'SEND_ACK_TIMEOUT'
    || msg === 'SEND_NO_MESSAGE_ID'
    || msg === 'SEND_SESSION_UNHEALTHY'
    || /send.?ack.?timeout/i.test(msg);
}

function friendlySendError(err) {
  if (whatsapp.isStaleSessionError(err)) return STALE_ABORT_MSG;
  if (isDeliveryUnconfirmedError(err)) {
    return String(err?.message) === 'SEND_SESSION_UNHEALTHY'
      ? MSG_SESSION_UNHEALTHY
      : MSG_DELIVERY_UNCONFIRMED;
  }
  if (isNumberUnresolvedError(err)) return MSG_NUMBER_NOT_ON_WA;
  return err?.message || 'שגיאה לא ידועה';
}

/**
 * Wait until WhatsApp reports MessageAck >= minAck for this message.
 * ack 1 = server accepted (visible in sender chat with one check).
 * ack 2 = recipient device received.
 */
function waitForMessageAck(client, message, minAck, timeoutMs) {
  const serialized = messageIdOf(message);
  if (!serialized) return Promise.reject(new Error('SEND_NO_MESSAGE_ID'));

  if (typeof message.ack === 'number' && message.ack >= minAck) {
    return Promise.resolve({ ack: message.ack });
  }

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('SEND_ACK_TIMEOUT'));
    }, timeoutMs);

    function onAck(msg, ack) {
      if (messageIdOf(msg) !== serialized) return;
      if (ack < minAck) return;
      cleanup();
      resolve({ ack });
    }

    function cleanup() {
      clearTimeout(timer);
      if (typeof client.off === 'function') client.off('message_ack', onAck);
      else if (typeof client.removeListener === 'function') client.removeListener('message_ack', onAck);
    }

    client.on('message_ack', onAck);
  });
}

/**
 * sendMessage() resolves on local store write unless waitUntilMsgSent is set.
 * We also require message_ack >= ACK_SERVER so "Sent" in our UI means WhatsApp
 * servers actually accepted the message — not a ghost local write.
 */
async function sendWithServerAck(client, chatId, content, options, ackTimeoutMs) {
  const sendPromise = client.sendMessage(chatId, content, {
    ...options,
    waitUntilMsgSent: true,
  });

  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('SEND_ACK_TIMEOUT')), ackTimeoutMs);
  });

  let result;
  try {
    result = await Promise.race([sendPromise, timeoutPromise]);
  } finally {
    clearTimeout(timer);
  }

  if (!result || !result.id) throw new Error('SEND_NO_MESSAGE_ID');

  // Remaining time budget for message_ack (at least 5s).
  const ackWaitMs = Math.max(5000, ackTimeoutMs);
  const { ack } = await waitForMessageAck(client, result, ACK_SERVER, ackWaitMs);
  return { message: result, ack };
}

function shouldAbortCampaign(err) {
  return whatsapp.isStaleSessionError(err) || isDeliveryUnconfirmedError(err);
}

/**
 * Send a message to a list of recipients one by one.
 * Only marks "sent" after WhatsApp server ACK (or fails closed on timeout).
 */
async function sendCampaign({
  chatIds,
  message,
  media,
  io,
  contacts,
  ackTimeoutMs = SEND_ACK_TIMEOUT_MS,
}) {
  const uniqueChatIds = dedupeChatIds(chatIds);
  const nameMap = {};
  for (const c of contacts) {
    if (!nameMap[c.chatId]) nameMap[c.chatId] = c.name;
  }

  let sentCount = 0;
  let failedCount = 0;
  let abortedStale = false;

  for (let i = 0; i < uniqueChatIds.length; i++) {
    const chatId = uniqueChatIds[i];
    const name = nameMap[chatId] || chatId;

    _emit(io, 'send:progress', { chatId, name, status: 'sending', index: i, total: uniqueChatIds.length });

    try {
      const client = whatsapp.getClient();
      if (!client) throw new Error('SEND_SESSION_UNHEALTHY');

      if (typeof whatsapp.isClientHealthy === 'function') {
        const healthy = await whatsapp.isClientHealthy();
        if (!healthy) throw new Error('SEND_SESSION_UNHEALTHY');
      }

      _emit(io, 'send:progress', {
        chatId, name, status: 'confirming', index: i, total: uniqueChatIds.length,
      });

      let ack;
      if (media) {
        const mediaObj = new MessageMedia(media.mimetype, media.buffer.toString('base64'), media.filename);
        ({ ack } = await sendWithServerAck(client, chatId, mediaObj, { caption: message }, ackTimeoutMs));
      } else {
        ({ ack } = await sendWithServerAck(client, chatId, message, {}, ackTimeoutMs));
      }

      sentCount++;
      _emit(io, 'send:progress', {
        chatId, name, status: 'sent', ack, index: i, total: uniqueChatIds.length,
      });
      console.log(`Sent [${i + 1}/${uniqueChatIds.length}] ${name} (ack=${ack})`);
    } catch (err) {
      const error = friendlySendError(err);
      failedCount++;
      _emit(io, 'send:progress', {
        chatId, name, status: 'failed', error, index: i, total: uniqueChatIds.length,
      });
      console.error(`Failed [${i + 1}/${uniqueChatIds.length}] ${name}:`, err.message || error);

      if (shouldAbortCampaign(err)) {
        abortedStale = true;
        _emit(io, 'send:aborted', {
          reason: isDeliveryUnconfirmedError(err) ? 'delivery_unconfirmed' : 'stale_session',
          message: error,
        });
        whatsapp.ensureReady(io).catch((e) => {
          console.error('[sender] ensureReady after delivery failure:', e.message);
        });
        break;
      }
    }

    if (i < uniqueChatIds.length - 1) {
      await randomDelay();
    }
  }

  _emit(io, 'send:done', {
    total: uniqueChatIds.length,
    sent: sentCount,
    failed: failedCount,
    aborted: abortedStale,
  });
  console.log(`Campaign done — ${sentCount} sent, ${failedCount} failed${abortedStale ? ' (aborted: delivery/session)' : ''}`);
}

module.exports = {
  sendCampaign,
  dedupeChatIds,
  friendlySendError,
  isNumberUnresolvedError,
  isDeliveryUnconfirmedError,
  sendWithServerAck,
  waitForMessageAck,
  messageIdOf,
  STALE_ABORT_MSG,
  MSG_NUMBER_NOT_ON_WA,
  MSG_DELIVERY_UNCONFIRMED,
  MSG_SESSION_UNHEALTHY,
  SEND_ACK_TIMEOUT_MS,
  ACK_SERVER,
  DELAY_MIN_MS,
  DELAY_MAX_MS,
};
