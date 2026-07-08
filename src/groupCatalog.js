const { formatTrainingDaysHe } = require('./days');
const { extractTime, buildSuggestedWaName, resolveTrainingDays } = require('./groupNaming');
const {
  getField,
  NAME_HEADERS,
  GROUP_HEADERS,
  GROUP_ID_HEADERS,
  COACH_HEADERS,
  DAYS_HEADERS,
} = require('./excel');

/**
 * Stable key for deduplicating training groups from sheet rows.
 */
function catalogKey({ groupId, coach, daysLabel, time, sheetGroup }) {
  const id = String(groupId ?? '').trim();
  if (id) return `id:${id}`;
  return `fb:${coach}|${daysLabel}|${time}|${sheetGroup}`;
}

/**
 * Build a deduplicated catalog of training groups from raw sheet rows.
 * @param {object[]} rows
 * @returns {object[]}
 */
function buildGroupCatalog(rows) {
  const map = new Map();

  rows.forEach((row) => {
    const client = getField(row, NAME_HEADERS);
    if (!client) return;

    const sheetGroup = getField(row, GROUP_HEADERS) || 'Ungrouped';
    const groupId    = getField(row, GROUP_ID_HEADERS);
    const coach      = getField(row, COACH_HEADERS);
    const daysRaw    = getField(row, DAYS_HEADERS);
    const days       = resolveTrainingDays(daysRaw, sheetGroup);
    const daysLabel  = formatTrainingDaysHe(days);
    const time       = extractTime(sheetGroup);

    const key = catalogKey({ groupId, coach, daysLabel, time, sheetGroup });

    if (!map.has(key)) {
      map.set(key, {
        key,
        groupId:         groupId || '',
        coach:           coach || '',
        days,
        daysLabel,
        time,
        sheetGroup,
        suggestedWaName: buildSuggestedWaName({ groupId, coach, days, time }),
        memberCount:     0,
      });
    }

    map.get(key).memberCount += 1;
  });

  return [...map.values()].sort((a, b) => {
    const coachCmp = a.coach.localeCompare(b.coach, 'he');
    if (coachCmp !== 0) return coachCmp;
    return a.suggestedWaName.localeCompare(b.suggestedWaName, 'he');
  });
}

module.exports = { buildGroupCatalog, catalogKey };
