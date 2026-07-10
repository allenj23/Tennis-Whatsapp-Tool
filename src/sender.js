const { MessageMedia } = require('whatsapp-web.js');
const whatsapp = require('./whatsapp');

/** Random delay in ms between MIN and MAX to reduce spam detection risk. */
const DELAY_MIN_MS = 2000;
const DELAY_MAX_MS = 5000;

const STALE_ABORT_MSG = 'החיבור לוואטסאפ התנתק. המערכת מנסה להתחבר מחדש.';

const MSG_NUMBER_NOT_ON_WA =
  'וואטסאפ לא מזהה את המספר. בדקו בגיליון שהמספר נכון ושיש עליו וואטסאפ, ' +
  'או פתחו שיחה ידנית פעם אחת מהטלפון של המשרד ואז נסו שוב («נסה שוב את שנכשלו»).';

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

/**
 * Emit to the authenticated browser target (or all sockets in non-OAuth mode).
 */
function _emit(io, event, data) {
  const { broadcastTarget } = require('./google-auth/socketAuth');
  broadcastTarget(io).emit(event, data);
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

function friendlySendError(err) {
  if (whatsapp.isStaleSessionError(err)) return STALE_ABORT_MSG;
  if (isNumberUnresolvedError(err)) return MSG_NUMBER_NOT_ON_WA;
  return err?.message || 'שגיאה לא ידועה';
}

async function sendCampaign({ chatIds, message, media, io, contacts }) {
  const client = whatsapp.getClient();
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
      if (!client) throw new Error(STALE_ABORT_MSG);

      if (media) {
        const mediaObj = new MessageMedia(media.mimetype, media.buffer.toString('base64'), media.filename);
        await client.sendMessage(chatId, mediaObj, { caption: message });
      } else {
        await client.sendMessage(chatId, message);
      }

      sentCount++;
      _emit(io, 'send:progress', { chatId, name, status: 'sent', index: i, total: uniqueChatIds.length });
      console.log(`Sent [${i + 1}/${uniqueChatIds.length}] ${name}`);
    } catch (err) {
      const error = friendlySendError(err);
      failedCount++;
      _emit(io, 'send:progress', {
        chatId, name, status: 'failed', error, index: i, total: uniqueChatIds.length,
      });
      console.error(`Failed [${i + 1}/${uniqueChatIds.length}] ${name}:`, err.message || error);

      if (whatsapp.isStaleSessionError(err)) {
        abortedStale = true;
        _emit(io, 'send:aborted', { reason: 'stale_session', message: STALE_ABORT_MSG });
        whatsapp.ensureReady(io).catch((e) => {
          console.error('[sender] ensureReady after stale session failed:', e.message);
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
  console.log(`Campaign done — ${sentCount} sent, ${failedCount} failed${abortedStale ? ' (aborted: stale session)' : ''}`);
}

module.exports = {
  sendCampaign,
  dedupeChatIds,
  friendlySendError,
  isNumberUnresolvedError,
  STALE_ABORT_MSG,
  MSG_NUMBER_NOT_ON_WA,
};
