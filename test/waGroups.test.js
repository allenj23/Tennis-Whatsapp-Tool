const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { resolveGroupKeys } = require('../src/waGroups');

const catalog = [
  {
    key: 'id:100',
    groupId: '100',
    sheetGroup: "רהב א' ד' 16:30",
    suggestedWaName: '100 רהב א׳ ד׳ 16:30',
  },
  {
    key: 'id:200',
    groupId: '200',
    sheetGroup: 'אבי',
    suggestedWaName: '200 אבי',
  },
];

const waGroups = [
  { name: '100 רהב קבוצה', chatId: '111@g.us' },
  { name: '200 אבי הורים', chatId: '222@g.us' },
];

describe('waGroups.resolveGroupKeys', () => {
  test('resolves matched keys to chat ids', async () => {
    const { chatIds, names, errors } = await resolveGroupKeys(['id:100'], catalog, waGroups);
    assert.equal(errors.length, 0);
    assert.deepEqual(chatIds, ['111@g.us']);
    assert.equal(names[0], '100 רהב קבוצה');
  });

  test('reports missing group', async () => {
    const { chatIds, errors } = await resolveGroupKeys(['id:999'], catalog, waGroups);
    assert.equal(chatIds.length, 0);
    assert.equal(errors.length, 1);
  });

  test('reports ambiguous group', async () => {
    const ambiguousWa = [
      { name: '200 אבי א', chatId: 'a@g.us' },
      { name: '200 אבי ב', chatId: 'b@g.us' },
    ];
    const { chatIds, errors } = await resolveGroupKeys(['id:200'], catalog, ambiguousWa);
    assert.equal(chatIds.length, 0);
    assert.equal(errors[0].reason, 'Multiple WhatsApp groups match this id.');
  });
});
