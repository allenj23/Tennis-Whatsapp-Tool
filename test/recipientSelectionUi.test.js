const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const RSU = require('../src/recipientSelectionUi');
const CD = require('../src/campaignDelivery');

describe('recipientSelectionUi triStateCheckbox', () => {
  test('all selected → checked', () => {
    assert.deepEqual(RSU.triStateCheckbox(3, 3), { checked: true, indeterminate: false });
  });

  test('partial selection → indeterminate', () => {
    assert.deepEqual(RSU.triStateCheckbox(5, 2), { checked: false, indeterminate: true });
  });

  test('none selected → unchecked', () => {
    assert.deepEqual(RSU.triStateCheckbox(4, 0), { checked: false, indeterminate: false });
  });

  test('zero selectable children must NOT look selected (0===0 trap)', () => {
    assert.deepEqual(RSU.triStateCheckbox(0, 0), { checked: false, indeterminate: false });
  });
});

describe('recipientSelectionUi findByDataset (apostrophe-safe)', () => {
  test('matches group names that contain a single quote', () => {
    const group = "אבי א' 19:00, ב' 17:30";
    const nodes = [
      { dataset: { group: 'other' } },
      { dataset: { group } },
    ];
    const found = RSU.findByDataset(nodes, 'group', group);
    assert.equal(found.dataset.group, group);
  });

  test('raw CSS attribute selector is unsafe for apostrophe group names', () => {
    const group = "אבי א' 19:00";
    // Browser querySelector with this string throws / fails — app must not build it.
    const selector = RSU.unsafeDataAttrSelector('group-checkbox', 'group', group);
    assert.ok(selector.includes("'"));
    assert.equal(selector.split('"').length, 3);
    // Double-quote in the value is definitely unsafe:
    assert.equal(RSU.isUnsafeDataAttrSelector('group-checkbox', 'group', 'foo"bar'), true);
  });
});

describe('selection preserve across sheet sync (counts stay aligned)', () => {
  function selectionKey(clientId, chatId) {
    return `${clientId}:${chatId || '__none__'}`;
  }

  function countsFrom(contacts, selectedKeys) {
    const selected = contacts.filter(
      (c) => !c.unavailable && c.chatId && selectedKeys.has(selectionKey(c.clientId, c.chatId))
    );
    const enrollments = new Set(selected.map((c) => c.clientId)).size;
    const recipients = new Set(selected.map((c) => c.chatId)).size;
    return { enrollments, recipients };
  }

  function parentStateForGroup(contacts, selectedKeys, group) {
    const members = contacts.filter(
      (c) => c.group === group && !c.unavailable && c.chatId
    );
    const checked = members.filter((c) =>
      selectedKeys.has(selectionKey(c.clientId, c.chatId))
    ).length;
    return RSU.triStateCheckbox(members.length, checked);
  }

  test('reconcile keeps keys and send-count matches recipient count', () => {
    const before = [
      { clientId: 'r1', chatId: '972501111111@c.us', group: "אבי א' 19:00" },
      { clientId: 'r2', chatId: '972502222222@c.us', group: "אבי א' 19:00" },
      { clientId: 'r3', chatId: '972503333333@c.us', group: 'other' },
    ];
    const selectedBefore = new Set([
      selectionKey('r1', '972501111111@c.us'),
      selectionKey('r2', '972502222222@c.us'),
    ]);

    const after = before.map((c) => ({ ...c }));
    const validKeys = new Set(after.map((c) => selectionKey(c.clientId, c.chatId)));
    const selectedAfter = CD.reconcileKeys(selectedBefore, validKeys);

    const { enrollments, recipients } = countsFrom(after, selectedAfter);
    assert.equal(selectedAfter.size, 2);
    assert.equal(enrollments, 2);
    assert.equal(recipients, 2);
    assert.ok(recipients > 0);
  });

  test('partial selection marks parent indeterminate (apostrophe group name)', () => {
    const group = "אבי א' 19:00, ב' 17:30";
    const contacts = [
      { clientId: 'r1', chatId: '972501111111@c.us', group },
      { clientId: 'r2', chatId: '972502222222@c.us', group },
      { clientId: 'r3', chatId: '972503333333@c.us', group },
    ];
    const selectedKeys = new Set([
      selectionKey('r1', '972501111111@c.us'),
      selectionKey('r3', '972503333333@c.us'),
    ]);
    const state = parentStateForGroup(contacts, selectedKeys, group);
    assert.equal(state.checked, false);
    assert.equal(state.indeterminate, true);
  });

  test('full group selection marks parent checked', () => {
    const group = "אבי א' 19:00";
    const contacts = [
      { clientId: 'r1', chatId: '972501111111@c.us', group },
      { clientId: 'r2', chatId: '972502222222@c.us', group },
    ];
    const selectedKeys = new Set([
      selectionKey('r1', '972501111111@c.us'),
      selectionKey('r2', '972502222222@c.us'),
    ]);
    assert.deepEqual(parentStateForGroup(contacts, selectedKeys, group), {
      checked: true,
      indeterminate: false,
    });
  });

  test('reconcile drops only rows removed from the sheet', () => {
    const prev = new Set(['r1:a', 'r2:b', 'r3:c']);
    const next = CD.reconcileKeys(prev, new Set(['r1:a', 'r3:c']));
    assert.deepEqual([...next].sort(), ['r1:a', 'r3:c']);
  });
});
