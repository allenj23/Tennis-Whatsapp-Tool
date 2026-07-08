const { parseTrainingDays } = require('./days');

/**
 * Strip bidi/zero-width marks and collapse whitespace (display-safe).
 */
function normalizeWaName(s) {
  return String(s ?? '')
    .replace(/[\u200b-\u200f\u202a-\u202e\u00a0\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * True when the WhatsApp group name contains the catalog group id.
 * Accepts id at start ("100 ...") or as a standalone token anywhere in the name.
 */
function nameContainsGroupId(waName, groupId) {
  const id = String(groupId ?? '').trim();
  if (!id) return false;

  const norm = normalizeWaName(waName);
  if (norm === id || norm.startsWith(`${id} `)) return true;

  const re = new RegExp(`(^|\\s)${escapeRegex(id)}(\\s|$)`);
  return re.test(norm);
}

/**
 * Extract HH:MM from a group label (e.g. "רהב א' ד' 16:30" → "16:30").
 */
function extractTime(groupName) {
  const m = String(groupName ?? '').match(/\b(\d{1,2}:\d{2})\b/);
  return m ? m[1] : '';
}

/**
 * Hebrew day labels for suggested WhatsApp group names (space-separated).
 */
function formatDaysForWaName(days) {
  const labels = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
  return (days || []).map((d) => labels[d] || '').filter(Boolean).join(' ');
}

/**
 * Build the standard WhatsApp group name: {מזהה} {מאמן} {ימים} {שעה}
 */
function buildSuggestedWaName({ groupId, coach, days, time }) {
  const parts = [];
  const id = String(groupId ?? '').trim();
  const coachName = String(coach ?? '').trim();
  const daysLabel = formatDaysForWaName(days);
  const timeStr = String(time ?? '').trim();

  if (id) parts.push(id);
  if (coachName) parts.push(coachName);
  if (daysLabel) parts.push(daysLabel);
  if (timeStr) parts.push(timeStr);

  return parts.join(' ').trim();
}

/**
 * Parse training days from the ימים column, falling back to tokens in the group name.
 */
function resolveTrainingDays(daysRaw, sheetGroup) {
  const fromColumn = parseTrainingDays(daysRaw);
  if (fromColumn.length > 0) return fromColumn;

  const out = new Set();
  for (const token of String(sheetGroup ?? '').split(/\s+/)) {
    parseTrainingDays(token).forEach((d) => out.add(d));
  }
  return [...out].sort((a, b) => a - b);
}

/**
 * Match a catalog entry to WhatsApp groups by group id only.
 *
 * @returns {{ status: 'matched'|'missing'|'ambiguous', chatId?: string, waName?: string, matches?: object[] }}
 */
function matchWaGroup(catalogEntry, waGroups) {
  const groupId = String(catalogEntry?.groupId ?? '').trim();
  if (!groupId) return { status: 'missing' };

  const candidates = (waGroups || []).filter((g) => nameContainsGroupId(g.name, groupId));
  if (candidates.length === 0) return { status: 'missing' };
  if (candidates.length === 1) {
    return { status: 'matched', chatId: candidates[0].chatId, waName: candidates[0].name };
  }

  return {
    status:  'ambiguous',
    matches: candidates.map((g) => ({ name: g.name, chatId: g.chatId })),
  };
}

module.exports = {
  normalizeWaName,
  nameContainsGroupId,
  extractTime,
  buildSuggestedWaName,
  formatDaysForWaName,
  matchWaGroup,
  resolveTrainingDays,
};
