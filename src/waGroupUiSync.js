'use strict';

function catalogEntryForSheetGroup(catalog, sheetGroup) {
  return (catalog || []).find((e) => e.sheetGroup === sheetGroup) || null;
}

function matchStatusForEntry(entry, statusByKey) {
  if (!entry?.groupId) return null;
  return statusByKey.get(entry.key)?.matchStatus || null;
}

function pruneStatusMapForCatalog(statusByKey, catalog) {
  const valid = new Set((catalog || []).map((e) => e.key));
  const next = new Map();
  for (const [key, value] of (statusByKey || new Map())) {
    if (valid.has(key)) next.set(key, value);
  }
  return next;
}

function buildStatusMap(entries) {
  return new Map((entries || []).map((e) => [e.key, e]));
}

function shouldRefreshWaStatusBeforeRender({ waReady, catalogLength }) {
  return !!waReady && catalogLength > 0;
}

const waGroupUiSyncApi = {
  catalogEntryForSheetGroup,
  matchStatusForEntry,
  pruneStatusMapForCatalog,
  buildStatusMap,
  shouldRefreshWaStatusBeforeRender,
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = waGroupUiSyncApi;
} else if (typeof window !== 'undefined') {
  window.WaGroupUiSync = waGroupUiSyncApi;
}
