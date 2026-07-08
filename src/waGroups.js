const { getClient } = require('./whatsapp');
const { matchWaGroup } = require('./groupNaming');
const { participantPhoneFromId, auditGroupMembership } = require('./groupAudit');

/**
 * Fetch all WhatsApp group chats from the connected client.
 * @returns {Promise<{ name: string, chatId: string }[]>}
 */
async function listWaGroups() {
  const client = getClient();
  if (!client) throw new Error('WhatsApp is not connected.');

  const chats = await client.getChats();
  return chats
    .filter((c) => c.isGroup)
    .map((c) => ({
      name:   c.name || '',
      chatId: c.id._serialized,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'he'));
}

/**
 * Match catalog entries against live WhatsApp groups.
 */
async function matchCatalogToWaGroups(catalog, waGroups) {
  const groups = waGroups ?? await listWaGroups();
  return (catalog || []).map((entry) => {
    const match = matchWaGroup(entry, groups);
    return {
      ...entry,
      matchStatus: match.status,
      waChatId:    match.chatId || null,
      waName:      match.waName || null,
      waMatches:   match.matches || null,
    };
  });
}

/**
 * Resolve catalog keys to WhatsApp group chat IDs for sending.
 */
async function resolveGroupKeys(groupKeys, catalog, waGroups) {
  const groups = waGroups ?? await listWaGroups();
  const byKey = new Map((catalog || []).map((e) => [e.key, e]));
  const chatIds = [];
  const names   = [];
  const errors  = [];

  for (const key of groupKeys) {
    const entry = byKey.get(key);
    if (!entry) {
      errors.push({ key, reason: 'Group not found in catalog.' });
      continue;
    }

    const match = matchWaGroup(entry, groups);
    if (match.status === 'matched') {
      chatIds.push(match.chatId);
      names.push(match.waName || entry.suggestedWaName);
    } else if (match.status === 'ambiguous') {
      errors.push({
        key,
        reason:          'Multiple WhatsApp groups match this id.',
        matches:         match.matches,
        suggestedWaName: entry.suggestedWaName,
        sheetGroup:      entry.sheetGroup,
      });
    } else {
      errors.push({
        key,
        reason:          'No WhatsApp group found with this id in the name.',
        suggestedWaName: entry.suggestedWaName,
        sheetGroup:      entry.sheetGroup,
        groupId:         entry.groupId,
      });
    }
  }

  return { chatIds, names, errors };
}

/**
 * Fetch normalized participants for a WhatsApp group chat.
 */
async function getGroupParticipants(chatId) {
  const client = getClient();
  if (!client) throw new Error('WhatsApp is not connected.');

  const chat = await client.getChatById(chatId);
  if (!chat || !chat.isGroup) {
    throw new Error('Group chat not found or not accessible.');
  }

  return (chat.participants || []).map((p) => {
    const id = p.id?._serialized || String(p.id ?? '');
    return {
      chatId:  id,
      phone:   participantPhoneFromId(id),
      isLid:   id.endsWith('@lid'),
      isAdmin: !!p.isAdmin,
    };
  });
}

/**
 * Audit sheet phones vs live group participants for one catalog entry.
 */
async function auditCatalogEntry(key, catalog, contacts, { selfPhone = null, waGroups = null } = {}) {
  const entry = (catalog || []).find((e) => e.key === key);
  if (!entry) throw new Error('Group not found in catalog.');

  const groups = waGroups ?? await listWaGroups();
  const match = matchWaGroup(entry, groups);

  if (match.status === 'ambiguous') {
    const err = new Error('Multiple WhatsApp groups match this id.');
    err.code = 'ambiguous';
    err.matches = match.matches;
    throw err;
  }
  if (match.status !== 'matched') {
    const err = new Error('No matched WhatsApp group for audit.');
    err.code = 'not_matched';
    throw err;
  }

  const participants = await getGroupParticipants(match.chatId);
  return auditGroupMembership({
    entry: {
      ...entry,
      waChatId: match.chatId,
      waName:   match.waName,
    },
    contacts,
    participants,
    selfPhone,
  });
}

module.exports = {
  listWaGroups,
  matchCatalogToWaGroups,
  resolveGroupKeys,
  getGroupParticipants,
  auditCatalogEntry,
};
