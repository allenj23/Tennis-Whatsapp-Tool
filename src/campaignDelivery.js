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

function reconcileGroupKeys(previousGroupKeys, groupCatalog) {
  const valid = new Set((groupCatalog || []).map((e) => e.key));
  const next = new Set();
  for (const key of previousGroupKeys || []) {
    if (valid.has(key)) next.add(key);
  }
  return next;
}

function radioValueForMode(deliveryMode) {
  return normalizeDeliveryMode(deliveryMode);
}

const campaignDeliveryApi = {
  normalizeDeliveryMode,
  resolveDeliveryModeAfterCatalogChange,
  isGroupCheckboxEnabledForMode,
  reconcileGroupKeys,
  radioValueForMode,
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = campaignDeliveryApi;
} else if (typeof window !== 'undefined') {
  window.CampaignDelivery = campaignDeliveryApi;
}
