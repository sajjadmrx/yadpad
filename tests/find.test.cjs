const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../ui/find.js');

test('finds every match, whatever the case or the Arabic form of a letter', () => {
  assert.deepEqual(F.matches('Note, note, NOTE', 'note'), [
    [0, 4],
    [6, 10],
    [12, 16],
  ]);

  assert.deepEqual(F.matches('کتاب يک', 'یك'), [[5, 7]]);

  assert.deepEqual(F.matches('aaaa', 'aa'), [
    [0, 2],
    [2, 4],
  ]);

  assert.deepEqual(F.matches('text', ''), []);
});

test('offsets stay true when lowercasing would change a length', () => {
  assert.deepEqual(F.matches('İİ end', 'end'), [[3, 6]]);
});

test('replaces the matches it was given and nothing else', () => {
  assert.equal(F.replaced('a-b-c', F.matches('a-b-c', '-'), '$& '), 'a$& b$& c');
});
