'use strict';

/**
 * Tri-state checkbox from selectable-child counts.
 * total=0 must stay unchecked (do not treat 0===0 as "all selected").
 */
function triStateCheckbox(total, checked) {
  const t = Number(total) || 0;
  const c = Number(checked) || 0;
  if (t <= 0) return { checked: false, indeterminate: false };
  return {
    checked: c === t,
    indeterminate: c > 0 && c < t,
  };
}

/**
 * Find an element by dataset value without building a CSS attribute selector.
 * Required for group names that contain quotes (e.g. אבי א' 19:00) — those
 * make querySelector('[data-group="..."]') throw and abort selection sync.
 */
function findByDataset(elements, datasetKey, value) {
  const list = elements?.length != null ? [...elements] : [];
  return list.find((el) => el?.dataset?.[datasetKey] === value) || null;
}

/**
 * Prove a raw attribute selector is unsafe for values containing `"`.
 * Used in tests; app code must use findByDataset instead.
 */
function unsafeDataAttrSelector(cssClass, attr, value) {
  return `.${cssClass}[data-${attr}="${value}"]`;
}

function isUnsafeDataAttrSelector(cssClass, attr, value) {
  const selector = unsafeDataAttrSelector(cssClass, attr, value);
  // A quoted attribute value that itself contains `"` yields a broken selector.
  return value.includes('"') || selector.split('"').length !== 3;
}

const recipientSelectionUiApi = {
  triStateCheckbox,
  findByDataset,
  unsafeDataAttrSelector,
  isUnsafeDataAttrSelector,
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = recipientSelectionUiApi;
} else if (typeof window !== 'undefined') {
  window.RecipientSelectionUi = recipientSelectionUiApi;
}
