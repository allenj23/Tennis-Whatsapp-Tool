'use strict';

function normalizeDeliveryMode(mode) {
  return mode === 'wa_groups' ? 'wa_groups' : 'individuals';
}

function resolveDeliveryModeAfterCatalogChange(currentMode, groupCatalog) {
  const mode = normalizeDeliveryMode(currentMode);
  const hasCatalog = Array.isArray(groupCatalog) && groupCatalog.length > 0;
  if (mode === 'wa_groups' && !hasCatalog) {
    return { mode: 'individuals', resetReason: 'no_group_catalog' };
  }
  return { mode, resetReason: null };
}

function isGroupCheckboxEnabledForMode(deliveryMode, matchStatus, groupHasSelectable) {
  if (normalizeDeliveryMode(deliveryMode) === 'individuals') {
    return !!groupHasSelectable;
  }
  return matchStatus === 'matched';
}

/** Keep only keys that still exist in `validKeys` (order not preserved). */
function reconcileKeys(previousKeys, validKeys) {
  const valid = validKeys instanceof Set ? validKeys : new Set(validKeys || []);
  const next = new Set();
  for (const key of previousKeys || []) {
    if (valid.has(key)) next.add(key);
  }
  return next;
}

function reconcileGroupKeys(previousGroupKeys, groupCatalog) {
  const valid = new Set((groupCatalog || []).map((e) => e.key));
  return reconcileKeys(previousGroupKeys, valid);
}

function radioValueForMode(deliveryMode) {
  return normalizeDeliveryMode(deliveryMode);
}

const campaignDeliveryApi = {
  normalizeDeliveryMode,
  resolveDeliveryModeAfterCatalogChange,
  isGroupCheckboxEnabledForMode,
  reconcileKeys,
  reconcileGroupKeys,
  radioValueForMode,
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = campaignDeliveryApi;
} else if (typeof window !== 'undefined') {
  window.CampaignDelivery = campaignDeliveryApi;
}
