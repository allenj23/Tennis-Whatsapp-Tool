const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const {
  extractTime,
  buildSuggestedWaName,
  normalizeWaName,
  nameContainsGroupId,
  matchWaGroup,
  resolveTrainingDays,
} = require('../src/groupNaming');

describe('groupNaming — id-only matching', () => {
  test('extractTime parses HH:MM', () => {
    assert.equal(extractTime("רהב א' ד' 16:30"), '16:30');
  });

  test('buildSuggestedWaName', () => {
    assert.equal(
      buildSuggestedWaName({ groupId: '100', coach: 'רהב', days: [0, 3], time: '16:30' }),
      '100 רהב א׳ ד׳ 16:30'
    );
  });

  test('nameContainsGroupId accepts id at start', () => {
    assert.equal(nameContainsGroupId('100 רהב א׳ ד׳ 16:30', '100'), true);
    assert.equal(nameContainsGroupId('100', '100'), true);
  });

  test('nameContainsGroupId accepts id as word in name', () => {
    assert.equal(nameContainsGroupId('קבוצת הורים 205 אבי', '205'), true);
  });

  test('nameContainsGroupId rejects wrong id', () => {
    assert.equal(nameContainsGroupId('1000 רהב', '100'), false);
    assert.equal(nameContainsGroupId('רהב בלבד', '100'), false);
  });

  test('matchWaGroup matched by id only', () => {
    const entry = { groupId: '100', suggestedWaName: '100 רהב' };
    const result = matchWaGroup(entry, [
      { name: '100 רהב א,ד 16:30', chatId: 'a@g.us' },
      { name: 'other', chatId: 'b@g.us' },
    ]);
    assert.equal(result.status, 'matched');
    assert.equal(result.chatId, 'a@g.us');
  });

  test('matchWaGroup ambiguous when multiple groups share id', () => {
    const entry = { groupId: '100' };
    const result = matchWaGroup(entry, [
      { name: '100 רהב', chatId: 'a@g.us' },
      { name: '100 אבי', chatId: 'b@g.us' },
    ]);
    assert.equal(result.status, 'ambiguous');
  });

  test('matchWaGroup missing without groupId', () => {
    assert.equal(matchWaGroup({ groupId: '' }, []).status, 'missing');
  });

  test('normalizeWaName strips bidi', () => {
    assert.equal(normalizeWaName('  100\u200f '), '100');
  });

  test('resolveTrainingDays from group name tokens', () => {
    assert.deepEqual(resolveTrainingDays('', "רהב א' ד' 16:30"), [0, 3]);
  });
});
