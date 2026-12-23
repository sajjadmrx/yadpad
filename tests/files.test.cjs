const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../ui/files.js');

const data = { path: 'C:\\docs\\config.JSON', text: '{}', encoding: 'utf-8', eol: 'crlf', stamp: '1-2' };

test('a file tab keeps what is needed to write the file back unchanged', () => {
  const n = F.fileNote(data, { id: 'f', blocks: [''] });

  assert.deepEqual(n.blocks, ['{}']);
  assert.deepEqual(n.file, { path: data.path, encoding: 'utf-8', eol: 'crlf', stamp: '1-2', dirty: false });
  assert.equal(F.label(n), 'config.JSON');
  n.file.dirty = true;
  assert.equal(F.label(n), '• config.JSON');
  assert.equal(F.isJson(data.path), true);
  assert.equal(F.isJson('/home/a.json.txt'), false);
  assert.equal(F.isJson('content://x/1#/map.geojson'), true);
  assert.equal(F.isJson('a.jsonl'), false);
  assert.equal(F.name('/home/x/a.txt'), 'a.txt');
});

test('only a note of plain text turns into a file tab when saved', () => {
  assert.equal(F.isPlain({ blocks: ['a\nb'] }), true);
  assert.equal(F.isPlain({ blocks: ['a'], marks: [null], kinds: [null] }), true);
  assert.equal(F.isPlain({ blocks: ['a'], marks: [[[0, 1, 1]]] }), false);
  assert.equal(F.isPlain({ blocks: ['a'], kinds: ['h1'] }), false);
  assert.equal(F.isPlain({ blocks: ['a', { json: '{}' }, ''] }), false);
});

test('a file is written back exactly, private characters included', () => {
  assert.equal(F.exportText({ file: {}, blocks: ['icon \uE0B0 here'] }), 'icon \uE0B0 here');
});

test('the text copy of a note carries no custom emoji characters', () => {
  assert.equal(
    F.exportText({ blocks: ['a', { table: [['x', 'y']] }, { json: '{}' }, { id: 1 }, 'b'] }),
    'a\nx\ty\n{}\nb',
  );

  assert.equal(F.exportText({ blocks: ['hi \uE001'] }), 'hi ');
});
