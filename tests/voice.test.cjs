const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../ui/voice.js');

const tone = (seconds, level) => new Float32Array(Math.round(seconds * 16000)).fill(level);

// Feeds audio the way the microphone does, in small blocks.
function feed(segmenter, audio) {
  const pieces = [];

  for (let at = 0; at < audio.length; at += 128) pieces.push(...segmenter.push(audio.subarray(at, at + 128)));

  return pieces;
}

test('a piece ends at a pause and keeps the start of the first word', () => {
  const s = V.segmenter();

  assert.equal(feed(s, tone(1, 0.001)).length, 0);
  assert.equal(feed(s, tone(1, 0.1)).length, 0);

  const [piece] = feed(s, tone(1, 0.001));

  assert.ok(piece.length > 16000 * 1.5 && piece.length < 16000 * 2.2);
  assert.equal(s.flush(), null);
});

test('silence and clicks produce nothing', () => {
  const s = V.segmenter();

  assert.equal(feed(s, tone(3, 0)).length, 0);
  assert.equal(feed(s, tone(0.06, 0.2)).length, 0);
  assert.equal(feed(s, tone(2, 0)).length, 0);
  assert.equal(s.flush(), null);
});

test('speech that goes on is cut into pieces, so text does not wait for the end', () => {
  const s = V.segmenter();
  const pieces = feed(s, tone(30, 0.1));

  assert.equal(pieces.length, 2);
  assert.ok(pieces.every(p => p.length <= 16000 * 12));
  assert.ok(s.flush().length > 16000 * 5);
});

test('after a few seconds a short breath is enough to send a piece', () => {
  const s = V.segmenter();

  assert.equal(feed(s, tone(2, 0.1)).length, 0);
  assert.equal(feed(s, tone(0.3, 0.001)).length, 0);
  assert.equal(feed(s, tone(4, 0.1)).length, 0);
  assert.equal(feed(s, tone(0.3, 0.001)).length, 1);
});

test('a pause is noticed over steady background noise', () => {
  const s = V.segmenter();

  feed(s, tone(1, 0.2));

  assert.equal(feed(s, tone(1, 0.02)).length, 1);
});

test('the spoken language follows the app unless one is chosen', () => {
  assert.equal(V.language(undefined, 'fa'), 'fa');
  assert.equal(V.language('auto', 'tr'), 'en');
  assert.equal(V.language('en', 'fa'), 'en');
});

test('pieces that piled up are recognised together, within the model limit', () => {
  const waiting = [tone(10, 1), tone(12, 1), tone(9, 1)];
  const first = V.batch(waiting);

  assert.equal(first.length, 22 * 16000);
  assert.equal(waiting.length, 1);
  assert.equal(V.batch(waiting).length, 9 * 16000);
  assert.equal(V.batch(waiting), null);
});

test('a started download shows as running before the app has registered it', () => {
  const started = new Set(['fa']);

  assert.equal(V.view({ lang: 'fa', state: 'none' }, started), 'downloading');
  assert.equal(V.view({ lang: 'fa', state: 'partial' }, started), 'downloading');
  assert.equal(V.view({ lang: 'fa', state: 'ready' }, started), 'ready');
  assert.equal(V.view({ lang: 'en', state: 'none' }, started), 'none');
});

// A listener over a real segmenter, with recognition that reports how much audio it was given.
function ears({ took = 100, ready, recognise } = {}) {
  const log = [];
  const speed = { took };
  let now = 0;

  const listener = V.listener({
    cutter: V.segmenter(),
    ready,
    recognise: async audio => {
      now += speed.took;
      if (recognise) await recognise();

      return Math.round(audio.length / 16000);
    },
    insert: text => log.push(['insert', text]),
    preview: text => log.push(['preview', text]),
    clock: () => now,
  });

  const push = (seconds, level) => {
    const audio = tone(seconds, level);
    const runs = [];

    for (let at = 0; at < audio.length; at += 1600) runs.push(listener.push(audio.subarray(at, at + 1600)));

    return Promise.all(runs);
  };

  const say = async (seconds, level) => {
    for (let i = 0; i < Math.round(seconds * 10); i++) await push(0.1, level);
  };

  const count = wanted => log.filter(([kind, text]) => kind === wanted && text !== '').length;

  return { listener, push, say, log, count, speed };
}

test('words show up while the person is still talking, then land in the note', async () => {
  const { say, log, count } = ears();

  await say(3, 0.1);
  assert.ok(count('preview') >= 3);
  assert.equal(count('insert'), 0);

  await say(1, 0.001);
  assert.equal(count('insert'), 1);
  assert.deepEqual(log.at(-1), ['preview', '']);
});

test('stopping writes what was said so far', async () => {
  const { listener, say, count } = ears();

  await say(1, 0.1);
  await listener.finish();

  assert.equal(count('insert'), 1);
});

test('a computer too slow for previews only writes finished pieces, in the next session too', async () => {
  const { listener, say, count } = ears({ took: 5000 });

  await say(6, 0.1);
  await listener.finish();
  await say(6, 0.1);

  assert.equal(count('preview'), 1);
  assert.equal(listener.state().slow, true);
});

test('previews come back once recognition is quick again', async () => {
  const { say, count, speed } = ears({ took: 5000 });

  await say(2, 0.1);
  speed.took = 100;
  await say(1, 0.001);
  await say(2, 0.1);

  assert.ok(count('preview') >= 3);
});

test('speech heard while the engine gets ready is kept and written once it is', async () => {
  let open;
  const { push, listener, count } = ears({ ready: () => new Promise(resolve => (open = resolve)) });

  const first = push(2, 0.1);
  const second = push(1, 0.001);
  await Promise.resolve();

  assert.equal(count('preview') + count('insert'), 0);
  assert.equal(listener.state().pending, true);

  open();
  await Promise.all([first, second]);

  assert.equal(count('insert'), 1);
  assert.equal(listener.state().pending, false);
});

test('a dropped phrase is never written, even when its recognition was already running', async () => {
  let done;
  const { push, listener, say, log, count } = ears({ recognise: () => new Promise(resolve => (done = resolve)) });

  const phrase = push(1, 0.1);
  await new Promise(setImmediate);
  assert.equal(listener.state().speaking, true);

  listener.drop();
  done();
  await phrase;
  await listener.finish();

  assert.equal(listener.state().speaking, false);
  assert.equal(count('insert') + count('preview'), 0);
  assert.deepEqual(log, [['preview', '']]);

  const next = say(1, 0.1);
  await new Promise(setImmediate);
  done();
  await Promise.race([next, new Promise(setImmediate)]);

  assert.equal(count('preview'), 1);
});

test('the bar says what is going on', () => {
  const live = { live: true, ready: true };

  assert.equal(V.status({}), 'opening');
  assert.equal(V.status(live), 'listening');
  assert.equal(V.status({ live: true, ready: false }), 'listening');
  assert.equal(V.status({ live: true, ready: false, late: true }), 'warming');
  assert.equal(V.status({ ...live, slow: true }), 'slow');
  assert.equal(V.status({ ...live, slow: true, silent: true }), 'silent');
  assert.equal(V.status({ pending: true, ready: true }), 'writing');
});
