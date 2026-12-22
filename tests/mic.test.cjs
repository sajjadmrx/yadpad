const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../ui/voice-mic.js');

const device = (deviceId, label, kind = 'audioinput') => ({ deviceId, label, kind });

test('the list offers the system default first, then each real microphone', () => {
  const devices = [
    device('default', 'Default - USB mic'),
    device('communications', 'Communications - USB mic'),
    device('a', 'USB mic'),
    device('b', ''),
    device('s', 'Speakers', 'audiooutput'),
  ];

  assert.deepEqual(M.options(devices), [
    { id: '', label: null },
    { id: 'a', label: 'USB mic' },
    { id: 'b', label: null },
  ]);
});

function media(missing) {
  const asked = [];

  return {
    asked,
    getUserMedia: async ({ audio }) => {
      asked.push(audio.deviceId?.exact ?? '');

      if (audio.deviceId && missing) throw Object.assign(new Error('gone'), { name: missing });

      return 'stream';
    },
  };
}

test('the chosen microphone is used, and the default when it has been unplugged', async () => {
  const present = media();
  assert.equal(await M.open('a', present), 'stream');
  assert.deepEqual(present.asked, ['a']);

  const unplugged = media('OverconstrainedError');
  assert.equal(await M.open('a', unplugged), 'stream');
  assert.deepEqual(unplugged.asked, ['a', '']);
});

test('a refused permission is not retried', async () => {
  const refused = media('NotAllowedError');

  await assert.rejects(M.open('a', refused), { name: 'NotAllowedError' });
  assert.deepEqual(refused.asked, ['a']);
});
