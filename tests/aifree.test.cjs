const test = require('node:test');
const assert = require('node:assert/strict');
const AI = require('../ui/ai.js');

const at = (text, caret) => {
  const range = AI.paragraphAt(text, caret);

  return range && text.slice(range.a, range.b);
};

test('a quick command works on the paragraph at the caret', () => {
  const text = 'one\ntwo \n\nthree\n\n';

  assert.equal(at(text, 2), 'one\ntwo');
  assert.equal(at(text, 12), 'three');
  assert.equal(at(text, text.length), 'three');
  assert.equal(at('\n\n', 1), null);
});

test('only free or chat models are listed for the free services', () => {
  assert.deepEqual(AI.usableModels('OpenRouter', ['a/paid', 'b/x:free']), ['openrouter/free', 'b/x:free']);

  assert.deepEqual(
    AI.usableModels('Gemini', [
      'models/gemini-2-flash',
      'models/gemini-3-pro',
      'models/gemini-3-flash',
      'models/text-embedding-004',
    ]),
    ['gemini-3-flash', 'gemini-2-flash', 'gemini-3-pro'],
  );

  assert.deepEqual(AI.usableModels('Groq', ['allam-2', 'llama-3.3-70b', 'whisper-large-v3']), [
    'llama-3.3-70b',
    'allam-2',
  ]);

  assert.deepEqual(AI.usableModels('OpenAI', ['b', 'a']), ['b', 'a']);
});

test('limit and country errors are recognised', () => {
  assert.equal(AI.errorKey('Rate limit exceeded: free-models-per-day'), 'ai.err.limit');
  assert.equal(AI.errorKey('You exceeded your current quota'), 'ai.err.limit');
  assert.equal(AI.errorKey('User location is not supported for the API use.'), 'ai.err.region');
  assert.equal(AI.errorKey('Invalid API key'), null);
});
