const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('../ui/history.js');

function setup() {
  let now = 0;
  const history = H.create({ clock: () => now });
  const note = { id: 'n', blocks: [''], cursor: [0, 0] };
  history.record(note);

  const write = (text, wait = 100, block = 0) => {
    now += wait;
    note.blocks[block] = text;
    history.record(note);
  };

  return { history, note, write };
}

const type = (write, from, text) => {
  for (let i = 1; i <= text.length; i += 1) write(from + text.slice(0, i));
};

test('typing is undone a word at a time, and redone', () => {
  const { history, note, write } = setup();

  type(write, '', 'hello world');
  assert.equal(history.undo(note), true);
  assert.equal(note.blocks[0], 'hello ');
  assert.deepEqual(note.cursor, [0, 6]);
  history.undo(note);
  assert.equal(note.blocks[0], '');
  assert.equal(history.undo(note), false);
  history.redo(note);
  history.redo(note);
  assert.equal(note.blocks[0], 'hello world');
  assert.deepEqual(note.cursor, [0, 11]);
});

test('a pause, a paste and a deletion are steps of their own', () => {
  const { history, note, write } = setup();

  type(write, '', 'ab');
  write('abc', 5000);
  write('abc pasted text');
  write('abc pasted tex');
  write('abc pasted te');
  history.undo(note);
  assert.equal(note.blocks[0], 'abc pasted text');
  history.undo(note);
  assert.equal(note.blocks[0], 'abc');
  history.undo(note);
  assert.equal(note.blocks[0], 'ab');
});

test('a new edit drops what could be redone', () => {
  const { history, note, write } = setup();

  write('one', 5000);
  history.undo(note);
  write('two', 5000);
  assert.equal(history.redo(note), false);
  assert.equal(note.blocks[0], 'two');
});

test('formatting, block kinds and tables come back, and a file counts as changed', () => {
  const { history, note } = setup();

  note.file = { dirty: false };
  note.blocks = ['title', { table: [['a']] }];
  history.record(note);
  note.kinds = ['h1'];
  note.marks = [[[0, 5, 1]]];
  note.blocks[1].table[0][0] = 'b';
  history.record(note);
  history.undo(note);

  assert.equal(note.kinds, undefined);
  assert.equal(note.marks, undefined);
  assert.equal(note.blocks[1].table[0][0], 'a');
  assert.equal(note.file.dirty, true);
});

test('a batch is one step, amend replaces the last one and forget clears', () => {
  const { history, note, write } = setup();

  history.batch(() => {
    write('x');
    write('xy');
  });

  history.record(note);
  history.undo(note);
  assert.equal(note.blocks[0], '');

  write('json', 5000);
  note.blocks[0] = 'plain';
  history.amend(note);
  history.undo(note);
  assert.equal(note.blocks[0], '');

  history.forget(note.id);
  assert.equal(history.undo(note), false);
});
