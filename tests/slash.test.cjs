const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../ui/slash.js');

const day = new Date(2026, 11, 22, 9, 5);
const value = (id, lang) => S.hooks(day, lang).find(h => h.id === id).text;

test('a slash opens the list only where a command can start', () => {
  assert.deepEqual(S.query('/', 1), { from: 0, word: '' });
  assert.deepEqual(S.query('امروز /تاریخ', 12), { from: 6, word: 'تاریخ' });
  assert.deepEqual(S.query('a\n/da', 5), { from: 2, word: 'da' });
  assert.equal(S.query('و/یا', 4), null);
  assert.equal(S.query('//note', 6), null);
  assert.equal(S.query('/ then', 6), null);
});

test('the Jalali and Gregorian dates of a day', () => {
  assert.equal(value('jalali', 'fa'), '۱۴۰۵/۱۰/۰۱');
  assert.equal(value('jalali', 'en'), '1405/10/01');
  assert.equal(value('gregory', 'fa'), '2026-12-22');
  assert.equal(value('jalali-long', 'fa'), 'سه‌شنبه ۱ دی ۱۴۰۵');
  assert.equal(value('jalali-long', 'en'), 'Tuesday, 1 Dey 1405');
  assert.match(value('gregory-long', 'en'), /December 22, 2026/);
  assert.match(value('both', 'fa'), /۱ دی ۱۴۰۵ \(22 December 2026\)/);
  assert.equal(value('time', 'en'), '09:05');
  assert.equal(value('weekday', 'fa'), 'سه‌شنبه');
});

test('hooks are found by Persian or English words, in either Arabic form', () => {
  const items = [
    { id: 'a', name: 'تاریخ شمسی', words: 'date jalali' },
    { id: 'b', name: 'Checklist', words: 'todo چک‌لیست' },
  ];

  const ids = word => S.match(items, word).map(i => i.id);

  assert.deepEqual(ids(''), ['a', 'b']);
  assert.deepEqual(ids('تاريخ'), ['a']);
  assert.deepEqual(ids('jal'), ['a']);
  assert.deepEqual(ids('چکلیست'), ['b']);
  assert.deepEqual(ids('zzz'), []);
});
