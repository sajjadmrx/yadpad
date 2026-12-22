const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../ui/voice-ghost.js');

const written = (before, spoken, after = '') => {
  const { text, caret } = G.fitted(before, spoken, after);

  return `${before + text.slice(0, caret)}|${text.slice(caret)}${after}`;
};

test('spoken text is spaced from what surrounds it', () => {
  assert.equal(written('', 'hi'), 'hi|');
  assert.equal(written('hello', 'there'), 'hello there|');
  assert.equal(written('hello ', 'there'), 'hello there|');
  assert.equal(written('line\n', 'next'), 'line\nnext|');
  assert.equal(written('one ', 'two', 'three'), 'one two| three');
  assert.equal(written('one', 'two', ' three'), 'one two| three');
  assert.equal(written('سلام', 'خوبی', '؟'), 'سلام خوبی|؟');
  assert.equal(written('(', 'aside', ')'), '(aside|)');
});

test('the place for the words follows edits made elsewhere in the text', () => {
  // Typing before it, after it, and exactly at it.
  assert.equal(G.moved(5, 'hello', 'oh hello', 3), 8);
  assert.equal(G.moved(5, 'hello you', 'hello you too', 13), 5);
  assert.equal(G.moved(5, 'hello', 'hello!', 6), 6);
  // A repeated letter is told apart by where the caret is.
  assert.equal(G.moved(1, 'aaa', 'aaaa', 1), 2);
  // Deleting before it, and deleting the text around it.
  assert.equal(G.moved(5, 'hello', 'hell', 4), 4);
  assert.equal(G.moved(5, 'one two three', 'one three', 4), 4);
});

test('words two readings agree on count as settled', () => {
  assert.equal(G.settled('', 'today'), 0);
  assert.equal(G.settled('today I', 'today I want to'), 2);
  assert.equal(G.settled('to day', 'today I want'), 0);
  assert.equal(G.settled('today I went', 'today I want to'), 2);
});

test('a punctuation mark or a new line joins without a space before it', () => {
  for (const mark of ['.', '، بعد', '؟', '!', ':', '\n']) {
    assert.equal(require('../ui/voice-ghost.js').fitted('سلام', mark).text, mark);
  }
});
