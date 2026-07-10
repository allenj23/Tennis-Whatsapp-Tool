const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const CD = require('../src/campaignDelivery');

describe('campaignDelivery mode normalization', () => {
  test('wa_groups preserved', () => {
    assert.equal(CD.normalizeDeliveryMode('wa_groups'), 'wa_groups');
  });

  test('unknown mode falls back to individuals', () => {
    assert.equal(CD.normalizeDeliveryMode('anything'), 'individuals');
  });
});

describe('campaignDelivery behavior after catalog change', () => {
  test('keeps wa_groups when catalog exists', () => {
    const r = CD.resolveDeliveryModeAfterCatalogChange('wa_groups', [{ key: 'id:100' }]);
    assert.equal(r.mode, 'wa_groups');
    assert.equal(r.resetReason, null);
  });

  test('resets to individuals when catalog empty', () => {
    const r = CD.resolveDeliveryModeAfterCatalogChange('wa_groups', []);
    assert.equal(r.mode, 'individuals');
    assert.equal(r.resetReason, 'no_group_catalog');
  });
});

describe('campaignDelivery group checkbox policy', () => {
  test('individuals uses selectable-members rule', () => {
    assert.equal(CD.isGroupCheckboxEnabledForMode('individuals', null, true), true);
    assert.equal(CD.isGroupCheckboxEnabledForMode('individuals', null, false), false);
  });

  test('wa_groups requires matched status', () => {
    assert.equal(CD.isGroupCheckboxEnabledForMode('wa_groups', 'matched', true), true);
    assert.equal(CD.isGroupCheckboxEnabledForMode('wa_groups', 'missing', true), false);
  });
});

describe('campaignDelivery selected-group reconciliation', () => {
  test('drops stale keys after tab switch', () => {
    const next = CD.reconcileGroupKeys(new Set(['id:100', 'id:999']), [{ key: 'id:100' }]);
    assert.deepEqual([...next], ['id:100']);
  });
});

describe('campaignDelivery selection-key reconciliation', () => {
  test('keeps only keys still present after sheet sync', () => {
    const prev = new Set(['a:1', 'b:2', 'c:3']);
    const next = CD.reconcileKeys(prev, new Set(['a:1', 'c:3']));
    assert.deepEqual([...next].sort(), ['a:1', 'c:3']);
  });

  test('empty previous yields empty set', () => {
    assert.deepEqual([...CD.reconcileKeys(new Set(), new Set(['a:1']))], []);
  });
});
