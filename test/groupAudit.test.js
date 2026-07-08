const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const {
  participantPhoneFromId,
  auditGroupMembership,
  buildEnrollmentSlots,
  groupContactsByEnrollment,
} = require('../src/groupAudit');

const entry = {
  key: 'id:100',
  sheetGroup: "רהב א' ד' 16:30",
  waName: '100 רהב קבוצה',
  waChatId: '111@g.us',
};

function makeContact({ client, role, phone, clientId = 'r1', group = entry.sheetGroup }) {
  return {
    client,
    clientId,
    role,
    phone,
    chatId: phone ? `${phone}@c.us` : '',
    name: role ? `${client} – ${role}` : client,
    group,
  };
}

describe('groupAudit.participantPhoneFromId', () => {
  test('extracts phone from @c.us', () => {
    assert.equal(participantPhoneFromId('972501234567@c.us'), '972501234567');
  });

  test('returns null for @lid', () => {
    assert.equal(participantPhoneFromId('12345@lid'), null);
  });
});

describe('groupAudit.auditGroupMembership', () => {
  test('all expected phones present', () => {
    const contacts = [
      makeContact({ client: 'יוסי', role: 'שחקן', phone: '972501111111', clientId: 'r1' }),
      makeContact({ client: 'יוסי', role: 'אמא', phone: '972502222222', clientId: 'r1' }),
      makeContact({ client: 'דנה', role: 'שחקן', phone: '972503333333', clientId: 'r2' }),
    ];
    const participants = [
      { chatId: '972501111111@c.us', phone: '972501111111' },
      { chatId: '972502222222@c.us', phone: '972502222222' },
      { chatId: '972503333333@c.us', phone: '972503333333' },
    ];

    const report = auditGroupMembership({ entry, contacts, participants });
    assert.equal(report.summary.expected, 3);
    assert.equal(report.summary.present, 3);
    assert.equal(report.summary.missing, 0);
    assert.equal(report.extras.length, 0);
  });

  test('reports missing player and parent', () => {
    const contacts = [
      makeContact({ client: 'יוסי', role: 'שחקן', phone: '972501111111', clientId: 'r1' }),
      makeContact({ client: 'יוסי', role: 'אמא', phone: '972502222222', clientId: 'r1' }),
    ];
    const participants = [{ chatId: '972501111111@c.us', phone: '972501111111' }];

    const report = auditGroupMembership({ entry, contacts, participants });
    assert.equal(report.summary.present, 1);
    assert.equal(report.summary.missing, 1);
    assert.equal(report.missing[0].role, 'אמא');
  });

  test('no_phone slots are not counted in expected', () => {
    const contacts = [
      makeContact({ client: 'יוסי', role: 'שחקן', phone: '972501111111', clientId: 'r1' }),
    ];
    const enrollments = groupContactsByEnrollment(contacts);
    const slots = buildEnrollmentSlots(enrollments[0]);
    assert.equal(slots.filter((s) => s.status === 'no_phone').length, 2);

    const report = auditGroupMembership({ entry, contacts, participants: [] });
    assert.equal(report.summary.expected, 1);
    assert.equal(report.summary.noPhone, 2);
  });

  test('extras are participants not in sheet for this group', () => {
    const contacts = [
      makeContact({ client: 'יוסי', role: 'שחקן', phone: '972501111111', clientId: 'r1' }),
    ];
    const participants = [
      { chatId: '972501111111@c.us', phone: '972501111111' },
      { chatId: '972509999999@c.us', phone: '972509999999' },
    ];

    const report = auditGroupMembership({ entry, contacts, participants });
    assert.equal(report.extras.length, 1);
    assert.equal(report.extras[0].phone, '972509999999');
  });

  test('self phone is excluded from extras', () => {
    const contacts = [
      makeContact({ client: 'יוסי', role: 'שחקן', phone: '972501111111', clientId: 'r1' }),
    ];
    const participants = [
      { chatId: '972501111111@c.us', phone: '972501111111' },
      { chatId: '972500000000@c.us', phone: '972500000000' },
    ];

    const report = auditGroupMembership({
      entry,
      contacts,
      participants,
      selfPhone: '0500000000',
    });
    assert.equal(report.extras.length, 0);
  });

  test('unidentified LID participants are listed separately', () => {
    const contacts = [
      makeContact({ client: 'יוסי', role: 'שחקן', phone: '972501111111', clientId: 'r1' }),
    ];
    const participants = [
      { chatId: '972501111111@c.us', phone: '972501111111' },
      { chatId: '99999@lid', phone: null },
    ];

    const report = auditGroupMembership({ entry, contacts, participants });
    assert.equal(report.unidentified.length, 1);
    assert.equal(report.unidentified[0].hint, 'LID');
  });
});
