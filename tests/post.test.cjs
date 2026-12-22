const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../ui/post.js');

const x = P.NETWORKS.x;

test('X counts links as 23, emoji as 2 and Persian letters as 1', () => {
  assert.equal(P.count('سلام\u200cها', x), 7);
  assert.equal(P.count('👨‍👩‍👧', x), 2);
  assert.equal(P.count('中文', x), 4);
  assert.equal(P.count('see https://example.com/a/very/long/path/indeed', x), 27);
  assert.equal(P.count('👨‍👩‍👧', P.NETWORKS.bluesky), 1);
});

test('a long text is split at paragraphs, then sentences, then words', () => {
  const sentence = 'این یک جمله است که چند کلمه دارد؟ ';
  const parts = P.split(sentence.repeat(30), x, { number: true });

  assert.ok(parts.length > 1);
  assert.ok(parts.every(p => P.count(p, x) <= 280));
  assert.ok(parts.every(p => p.split('\n\n')[0].endsWith('؟')));
  assert.ok(parts[0].endsWith(`\n\n1/${parts.length}`));
});

test('nothing is lost, even a word longer than a post', () => {
  const long = 'a'.repeat(700);
  const parts = P.split(long, x, { number: false });

  assert.equal(parts.join(''), long);
  assert.ok(parts.every(p => p.length <= 280));
});

test('a line of three dashes starts a new post, and one post is not numbered', () => {
  assert.deepEqual(P.split('one\n---\ntwo', x, { number: false }), ['one', 'two']);
  assert.deepEqual(P.split('one', x, { number: true }), ['one']);
  assert.deepEqual(P.split('  \n ', x, { number: true }), []);
});

test('single-post networks keep the text whole', () => {
  const text = 'a '.repeat(3000);

  assert.deepEqual(P.split(text, P.NETWORKS.linkedin, {}), [text.trim()]);
  assert.equal(P.hashtags('#یک #two text #three'), 3);
});

test('a note becomes text with its list markers', () => {
  const note = { blocks: ['Title', 'a', 'b', { table: [['x', 'y']] }], kinds: ['h1', 'number', 'number', null] };

  assert.equal(P.fromNote(note), 'Title\n1. a\n2. b\nx | y');
});

test('the part that does not fit is found where the person typed it', () => {
  const text = `  ${'👍'.repeat(2200)}extra \n`;
  const { over, from, to } = P.excess(text, P.NETWORKS.instagram);

  assert.equal(over, 5);
  assert.equal(text.slice(from, to), 'extra');
  assert.equal(P.excess('short', P.NETWORKS.instagram), null);
  assert.equal(P.excess(text, x), null);
});

test('a long note is split fast enough to follow typing', () => {
  const text = 'این یک جمله است که چند کلمه دارد؟ '.repeat(1000);
  const parts = P.split(text, x, { number: true, limit: 25000 });

  assert.ok(parts.every(p => P.count(p, x) <= 25000));

  // Compared with counting the text once, so a slow computer does not fail it. An exact count for every
  // word would take over 500 times as long.
  const fastest = run =>
    Math.min(
      ...[1, 2, 3].map(() => {
        const start = performance.now();
        run();

        return performance.now() - start;
      }),
    );

  const once = fastest(() => P.count(text, x));
  const split = fastest(() => P.split(text, x, { number: true, limit: 25000 }));

  assert.ok(split < once * 100, `${split.toFixed()} ms, against ${once.toFixed(1)} ms for one count`);
});
