const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { buildGroupCatalog, catalogKey } = require('../src/groupCatalog');

describe('groupCatalog', () => {
  test('deduplicates by group id', () => {
    const catalog = buildGroupCatalog([
      {
        'שם הילד': 'א',
        'שם הקבוצה': "רהב א' ד' 16:30",
        'מזהה קבוצה': '100',
        'מאמן': 'רהב',
        'ימים': 'א,ד',
      },
      {
        'שם הילד': 'ב',
        'שם הקבוצה': "רהב א' ד' 16:30",
        'מזהה קבוצה': '100',
        'מאמן': 'רהב',
        'ימים': 'א,ד',
      },
    ]);
    assert.equal(catalog.length, 1);
    assert.equal(catalog[0].memberCount, 2);
    assert.equal(catalog[0].groupId, '100');
  });

  test('catalogKey fallback without id', () => {
    assert.match(catalogKey({
      groupId: '', coach: 'x', daysLabel: 'א׳', time: '16:00', sheetGroup: 'g',
    }), /^fb:/);
  });
});
