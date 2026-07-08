const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const WGS = require('../src/waGroupUiSync');

describe('waGroupUiSync basic helpers', () => {
  test('finds catalog entry by sheet group', () => {
    const entry = WGS.catalogEntryForSheetGroup(
      [{ key: 'id:100', sheetGroup: 'רהב', groupId: '100' }],
      'רהב'
    );
    assert.equal(entry.key, 'id:100');
  });

  test('resolves match status from status map', () => {
    const status = WGS.matchStatusForEntry(
      { key: 'id:100', groupId: '100' },
      new Map([['id:100', { matchStatus: 'matched' }]])
    );
    assert.equal(status, 'matched');
  });

  test('prunes stale keys after tab switch', () => {
    const pruned = WGS.pruneStatusMapForCatalog(
      new Map([
        ['id:100', { matchStatus: 'matched' }],
        ['id:200', { matchStatus: 'missing' }],
      ]),
      [{ key: 'id:200' }]
    );
    assert.equal(pruned.size, 1);
    assert.equal(pruned.has('id:200'), true);
  });

  test('buildStatusMap creates map by key', () => {
    const m = WGS.buildStatusMap([{ key: 'id:100', matchStatus: 'matched' }]);
    assert.equal(m.get('id:100').matchStatus, 'matched');
  });

  test('refresh-before-render rule', () => {
    assert.equal(
      WGS.shouldRefreshWaStatusBeforeRender({ waReady: true, catalogLength: 1 }),
      true
    );
    assert.equal(
      WGS.shouldRefreshWaStatusBeforeRender({ waReady: false, catalogLength: 1 }),
      false
    );
  });
});
