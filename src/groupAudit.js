const { normalizePhone } = require('./phone');

const ROLE_ORDER = ['שחקן', 'אמא', 'אבא'];

/**
 * Extract normalized phone digits from a WhatsApp participant id, or null for @lid / unknown.
 */
function participantPhoneFromId(chatId) {
  const id = String(chatId ?? '').trim();
  if (!id || id.endsWith('@lid') || id.endsWith('@g.us')) return null;
  if (id.endsWith('@c.us')) {
    const raw = id.slice(0, -5);
    return normalizePhone(raw) || raw.replace(/\D/g, '') || null;
  }
  return null;
}

function contactsForEntry(contacts, sheetGroup) {
  return (contacts || []).filter((c) => c.group === sheetGroup);
}

function groupContactsByEnrollment(contacts) {
  const map = new Map();

  for (const c of contacts) {
    const key = c.clientId || c.client;
    if (!map.has(key)) {
      map.set(key, { client: c.client, clientId: c.clientId, contacts: [] });
    }
    const bucket = map.get(key);
    if (!bucket.contacts.some((x) => x === c)) bucket.contacts.push(c);
  }

  return [...map.values()].sort((a, b) => a.client.localeCompare(b.client, 'he'));
}

function buildEnrollmentSlots(enrollment) {
  const slots = [];

  for (const role of ROLE_ORDER) {
    const c = enrollment.contacts.find((x) => x.role === role);
    if (c?.phone) {
      slots.push({
        role,
        phone:  c.phone,
        chatId: c.chatId,
        name:   c.name,
        status: 'pending',
      });
    } else {
      slots.push({
        role,
        phone:  '',
        chatId: '',
        name:   enrollment.client,
        status: 'no_phone',
      });
    }
  }

  for (const c of enrollment.contacts) {
    if (!c.phone || ROLE_ORDER.includes(c.role)) continue;
    slots.push({
      role:   c.role || 'טלפון',
      phone:  c.phone,
      chatId: c.chatId,
      name:   c.name,
      status: 'pending',
    });
  }

  return slots;
}

function normalizeSelfPhone(selfPhone) {
  if (!selfPhone) return null;
  return normalizePhone(selfPhone) || String(selfPhone).replace(/\D/g, '') || null;
}

/**
 * Compare expected sheet phones against live WhatsApp group participants.
 */
function auditGroupMembership({ entry, contacts, participants, selfPhone = null }) {
  const groupContacts = contactsForEntry(contacts, entry.sheetGroup);
  const enrollments = groupContactsByEnrollment(groupContacts);

  const participantPhones = new Set();
  const unidentified = [];
  const participantRows = [];

  for (const p of participants || []) {
    const chatId = p.chatId || p.id?._serialized || p.id || '';
    const phone = p.phone ?? participantPhoneFromId(chatId);
    participantRows.push({ chatId, phone });
    if (phone) participantPhones.add(phone);
    else if (chatId) unidentified.push({ chatId, hint: chatId.endsWith('@lid') ? 'LID' : chatId });
  }

  const self = normalizeSelfPhone(selfPhone);
  const expectedPhones = new Set();
  const missing = [];

  const enrollmentReports = enrollments.map((enrollment) => {
    const slots = buildEnrollmentSlots(enrollment);

    for (const slot of slots) {
      if (slot.status === 'no_phone') continue;
      expectedPhones.add(slot.phone);
      if (participantPhones.has(slot.phone)) {
        slot.status = 'present';
      } else {
        slot.status = 'missing';
        missing.push({
          client: enrollment.client,
          role:   slot.role,
          phone:  slot.phone,
          name:   slot.name,
        });
      }
    }

    return { client: enrollment.client, slots };
  });

  const extras = [];
  for (const row of participantRows) {
    if (!row.phone) continue;
    if (self && row.phone === self) continue;
    if (!expectedPhones.has(row.phone)) {
      extras.push({ phone: row.phone, chatId: row.chatId });
    }
  }

  const expected = expectedPhones.size;
  const present = enrollmentReports.reduce(
    (n, e) => n + e.slots.filter((s) => s.status === 'present').length,
    0
  );
  const missingCount = enrollmentReports.reduce(
    (n, e) => n + e.slots.filter((s) => s.status === 'missing').length,
    0
  );
  const noPhone = enrollmentReports.reduce(
    (n, e) => n + e.slots.filter((s) => s.status === 'no_phone').length,
    0
  );

  return {
    key:        entry.key,
    sheetGroup: entry.sheetGroup,
    waName:     entry.waName || null,
    waChatId:   entry.waChatId || null,
    summary: {
      expected,
      present,
      missing:      missingCount,
      noPhone,
      extras:       extras.length,
      unidentified: unidentified.length,
    },
    enrollments: enrollmentReports,
    missing,
    extras,
    unidentified,
  };
}

module.exports = {
  ROLE_ORDER,
  participantPhoneFromId,
  contactsForEntry,
  groupContactsByEnrollment,
  buildEnrollmentSlots,
  auditGroupMembership,
};
