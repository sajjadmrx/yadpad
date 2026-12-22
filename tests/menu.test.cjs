const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../ui/menu.js');

const ids = context => M.items(context).map(item => item && item.id);

const off = context =>
  M.items(context)
    .filter(item => item?.disabled)
    .map(item => item.id);

test('note text offers editing, the block menu, and formatting once something is selected', () => {
  assert.deepEqual(ids({ type: 'note' }), ['cut', 'copy', 'paste', 'plain', 'all', null, 'style']);
  assert.deepEqual(off({ type: 'note' }), ['cut', 'copy']);

  assert.deepEqual(ids({ type: 'note', selection: true }), [
    ...['cut', 'copy', 'paste', 'plain', 'all', null],
    ...['bold', 'underline', 'strike', 'highlight', null, 'style'],
  ]);
});

test('other fields offer editing only, and a secret cannot be copied out', () => {
  assert.deepEqual(ids({ type: 'field', selection: true }), ['cut', 'copy', 'paste', 'all']);
  assert.deepEqual(off({ type: 'field', selection: true, secret: true }), ['cut', 'copy']);
});

test('tabs, selected page text and empty space have their own menus', () => {
  assert.deepEqual(ids({ type: 'tab', tabs: 2 }), ['new', 'close', 'others']);
  assert.deepEqual(off({ type: 'tab', tabs: 1 }), ['others']);
  assert.deepEqual(ids({ type: 'text' }), ['copy']);
  assert.deepEqual(ids({ type: 'blank' }), ['new', 'library', 'settings']);
  assert.deepEqual(ids({ type: 'none' }), []);
});
