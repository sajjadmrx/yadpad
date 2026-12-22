const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../ui/remind.js');

const at = (...parts) => new Date(...parts).getTime();
const noon = new Date(2026, 11, 22, 12, 30, 20);

test('the quick times are the next hour, tonight and tomorrow morning', () => {
  assert.deepEqual(R.presets(noon), [
    { id: 'hour', at: at(2026, 11, 22, 13, 30) },
    { id: 'tonight', at: at(2026, 11, 22, 20, 0) },
    { id: 'tomorrow', at: at(2026, 11, 23, 9, 0) },
  ]);
});

test('tonight is not offered once the evening has come', () => {
  const ids = R.presets(new Date(2026, 11, 31, 19, 40)).map(p => p.id);

  assert.deepEqual(ids, ['hour', 'tomorrow']);
  assert.equal(R.presets(new Date(2026, 11, 31, 19, 40))[1].at, at(2027, 0, 1, 9, 0));
});

test('a Jalali month starts on its own first day and has its own length', () => {
  const dey = R.month(noon, 'fa', 6);

  assert.equal(dey.days.length, 30);
  assert.deepEqual([dey.days[0].getMonth(), dey.days[0].getDate()], [11, 22]);
  // 1 Dey 1405 is a Tuesday, three days after Saturday.
  assert.equal(dey.lead, 3);
  assert.match(dey.title, /دی.*۱۴۰۵/);
});

test('a Gregorian month in English', () => {
  const december = R.month(noon, 'en', 1);

  assert.equal(december.days.length, 31);
  assert.equal(december.lead, 1);
  assert.match(december.title, /December 2026/);
});

test('moving by a month lands in the neighbouring month of the same calendar', () => {
  assert.match(R.month(R.shift(noon, 'fa', 1), 'fa', 6).title, /بهمن/);
  assert.match(R.month(R.shift(noon, 'fa', -1), 'fa', 6).title, /آذر/);
  assert.match(R.month(R.shift(new Date(2027, 0, 31), 'en', 1), 'en', 1).title, /February 2027/);
  assert.match(R.month(R.shift(new Date(2027, 0, 31), 'en', -1), 'en', 1).title, /December 2026/);
});

test('a time is written as today, tomorrow or a date', () => {
  assert.match(R.when(at(2026, 11, 22, 20, 0), noon, 'en'), /today.*8:00|today.*20:00/i);
  assert.match(R.when(at(2026, 11, 23, 9, 0), noon, 'en'), /tomorrow.*9:00/i);
  assert.match(R.when(at(2026, 11, 23, 9, 0), noon, 'fa'), /فردا.*۹:۰۰/);
  assert.match(R.when(at(2027, 0, 5, 9, 0), noon, 'fa'), /۱۵ دی.*۹:۰۰/);
  assert.match(R.when(at(2027, 0, 5, 9, 0), noon, 'en'), /5/);
  assert.match(R.when(at(2028, 0, 5, 9, 0), noon, 'en'), /2028/);
});

test('only live notes with a reminder reach the system', () => {
  const notes = {
    a: { id: 'a', remind: 5 },
    b: { id: 'b' },
    c: { id: 'c', remind: 7, deletedAt: 1 },
    d: { id: 'd', remind: 9, file: {} },
  };

  assert.deepEqual(
    R.wanted(notes, n => 'note ' + n.id),
    [{ id: 'a', title: 'note a', at: 5 }],
  );
});

test('what happened on the phone reaches the note, unless the reminder was changed since', () => {
  const notes = { a: { remind: 5 }, b: { remind: 50 }, c: { remind: 5 } };

  const changed = R.apply(notes, [
    { id: 'a', was: 5, at: 0 },
    { id: 'b', was: 5, at: 0 },
    { id: 'c', was: 5, at: 99 },
    { id: 'gone', was: 5, at: 0 },
  ]);

  assert.equal(changed, true);
  assert.deepEqual(notes, { a: {}, b: { remind: 50 }, c: { remind: 99 } });
});

test('a snooze after the delivery brings the reminder back', () => {
  const notes = { a: { remind: 5 } };

  R.apply(notes, [
    { id: 'a', was: 5, at: 0 },
    { id: 'a', was: 0, at: 60 },
  ]);

  assert.deepEqual(notes, { a: { remind: 60 } });
});

test('due reminders come oldest first', () => {
  const notes = { a: { id: 'a', remind: 9 }, b: { id: 'b', remind: 3 }, c: { id: 'c', remind: 30 } };

  assert.deepEqual(
    R.due(notes, 10).map(n => n.id),
    ['b', 'a'],
  );
});

test('a notification is named after the first written line', () => {
  assert.equal(R.name({ blocks: ['', { table: [['x']] }, '\n  خرید نون \uE001\nشیر'] }), 'خرید نون');
  assert.equal(R.name({ blocks: ['a'.repeat(100)] }), 'a'.repeat(79) + '…');
  assert.equal(R.name({ blocks: [{ json: '{}' }] }), '');
});

test('the picker starts later today, at a round time', () => {
  const at = (h, m) => new Date(2026, 11, 22, h, m);

  assert.equal(R.soon(at(22, 7)), at(22, 15).getTime());
  assert.equal(R.soon(at(22, 10)), at(22, 15).getTime());
  assert.equal(R.soon(at(23, 57)), at(23, 59).getTime());
});

test('a time that has passed today means tomorrow, and any later time stays today', () => {
  const now = new Date(2026, 11, 31, 22, 7);
  const tomorrow = new Date(2027, 0, 1);

  assert.equal(R.moment(now, 22, 8, now), new Date(2026, 11, 31, 22, 8).getTime());
  assert.equal(R.moment(now, 9, 0, now), new Date(2027, 0, 1, 9).getTime());
  assert.equal(R.moment(now, 22, 7, now), new Date(2027, 0, 1, 22, 7).getTime());
  assert.equal(R.moment(tomorrow, 9, 0, now), new Date(2027, 0, 1, 9).getTime());
});
