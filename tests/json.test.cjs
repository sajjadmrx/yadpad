const test = require('node:test');
const assert = require('node:assert/strict');
const J = require('../ui/json.js');
const B = require('../ui/blocks.js');

const format = text => J.format(J.parse(text).node);

test('formatting re-indents without rewriting any value', () => {
  const text = '{"id":12345678901234567890,"a":1.50,"a":"\\u0041","e":[],"o":{},"ok":[true,null]}';

  assert.equal(
    format(text),
    [
      '{',
      '  "id": 12345678901234567890,',
      '  "a": 1.50,',
      '  "a": "\\u0041",',
      '  "e": [],',
      '  "o": {},',
      '  "ok": [',
      '    true,',
      '    null',
      '  ]',
      '}',
    ].join('\n'),
  );
});

test('invalid JSON reports the line and column of the first error', () => {
  assert.deepEqual(J.parse('{\n  "a": 1,\n}'), { ok: false, line: 3, column: 1 });
  assert.deepEqual(J.parse('[1 2]'), { ok: false, line: 1, column: 4 });
  assert.deepEqual(J.parse(''), { ok: false, line: 1, column: 1 });
  assert.equal(J.parse('{"a":01}').ok, false);
  assert.equal(J.parse('"a\nb"').ok, false);
  assert.equal(J.parse('{} x').ok, false);
});

test('accepts what JSON.parse accepts', () => {
  for (const text of ['0', '-1.5e+3', '"سلام"', ' [ ] ', '{"a":{"b":[1,{"c":"\\""}]}}']) {
    assert.equal(J.parse(text).ok, true, text);
    assert.deepEqual(JSON.parse(format(text)), JSON.parse(text), text);
  }
});

test('very deep nesting is an error, not a crash', () => {
  assert.equal(J.parse('['.repeat(100000) + ']'.repeat(100000)).ok, false);
});

test('a JSON block sits between text and keeps kinds and marks in step', () => {
  const n = { blocks: ['before after'], kinds: ['quote'] };

  assert.equal(B.insertJson(n, 0, 7), 1);
  assert.deepEqual(n.blocks, ['before ', { json: '' }, 'after']);
  assert.deepEqual(n.kinds, ['quote', null, null]);
});

test('library search and the assistant see the JSON text', () => {
  const L = require('../ui/library.js');
  const A = require('../ui/ai.js');
  const n = { id: 'j', updated: 1, blocks: ['Config', { json: '{"retries":3}' }, ''] };

  assert.equal(L.search([n], 'retries').length, 1);
  assert.match(A.noteText(n), /\{"retries":3\}/);
});

test('the formatted files keep their blank lines', () => {
  const style = require('../scripts/style/cli.cjs');

  assert.deepEqual(style.violations(), []);
});

test('a paste is taken as JSON only when it is clearly a document', () => {
  for (const text of ['{"a":1}', '  [{"id":1}]\n', '[1,2]', '{\n  "a": []\n}', '\uFEFF{"a":1}']) {
    assert.equal(J.detect(text) !== null, true, text);
  }

  for (const text of ['', 'hello', '12', '"quoted"', 'true', '[1]', '{}', '[]', '{a: 1}', 'see {"a":1}']) {
    assert.equal(J.detect(text), null, text);
  }

  assert.equal(J.detect('\r\n{\r\n"a":1\r\n}\r\n'), '{\n"a":1\n}');
});

test('a small document opens fully and a large one only as far as fits', () => {
  const small = J.parse('{"a":{"b":[1,2]},"c":{}}').node;

  assert.deepEqual(J.expansion(small, 200), ['', '/0', '/0/0']);

  const wide = J.parse(JSON.stringify({ big: Array(300).fill(0), little: { x: 1 } })).node;

  assert.deepEqual(J.expansion(wide, 200), ['', '/1']);
  assert.deepEqual(J.expansion(J.parse('5').node, 200), []);
});

test('searching a tree finds keys and values in reading order, closed parts included', () => {
  const { node } = J.parse('{"name":"Ada","list":[{"name":"x"},"named"],"n":12}');

  assert.deepEqual(
    J.search(node, text => text.includes('name')),
    [
      { path: '/0', key: true },
      { path: '/1/0/0', key: true },
      { path: '/1/1', key: false },
    ],
  );

  assert.deepEqual(
    J.search(node, text => text.includes('12')),
    [{ path: '/2', key: false }],
  );
});
