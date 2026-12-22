const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const T = require('../ui/theme.js');

const css = file => fs.readFileSync(`ui/${file}`, 'utf8');

// Tokens per theme: the defaults on :root, then what the theme overrides.
function tokens(id) {
  const blocks = [
    ...css('themes.css').matchAll(/^:root(?:\[data-theme="(\w+)"\])?,\s+\.swatch\[data-theme="\w+"\] \{([^}]*)\}/gm),
  ];

  const read = body =>
    Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(match => [match[1], match[2]]));

  const own = blocks.find(match => match[1] === id);

  return { ...read(blocks.find(match => !match[1])[2]), ...(own && read(own[2])) };
}

function contrast(a, b) {
  const light = hex => {
    const [r, g, blue] = [1, 3, 5].map(at => {
      const channel = parseInt(hex.slice(at, at + 2), 16) / 255;

      return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });

    return 0.2126 * r + 0.7152 * g + 0.0722 * blue;
  };

  const [high, low] = [light(a), light(b)].sort((x, y) => y - x);

  return (high + 0.05) / (low + 0.05);
}

test('an unknown or missing theme falls back to dark', () => {
  assert.equal(T.resolve('batman'), 'batman');
  assert.equal(T.resolve('nope'), 'dark');
  assert.equal(T.resolve(undefined), 'dark');
});

test('every theme is readable', () => {
  assert.deepEqual(T.THEMES, ['dark', 'light', 'snow', 'batman', 'github']);

  for (const id of T.THEMES) {
    const t = tokens(id);

    for (const [ink, paper, least] of [
      ['fg', 'bg', 7],
      ['dim', 'bg', 4.5],
      ['faint', 'bg', 3],
      ['fg', 'desk', 7],
      ['dim', 'desk', 4.5],
      ['faint', 'desk', 3],
      ['accent', 'bg', 4.5],
      ['on-accent', 'accent', 4.5],
      ['danger', 'bg', 4.5],
      ['j-key', 'bg', 4.5],
      ['j-number', 'bg', 4.5],
      ['j-bool', 'bg', 4.5],
    ]) {
      assert.ok(contrast(t[ink], t[paper]) >= least, `${id}: ${ink} on ${paper}`);
    }
  }
});

test('stylesheets take their colours from the theme', () => {
  // Shadows, the fade mask, the red close button, image overlays and the highlighter are the same everywhere.
  const fixed = /^#(000.?|0002|0003|0005|0006|0008|0009|05060899|c4314b|fff|e5ba4d[45]0)$/i;

  for (const file of fs.readdirSync('ui').filter(name => name.endsWith('.css') && name !== 'themes.css')) {
    // Only declaration bodies are read, so an id selector such as #add is not taken for a colour.
    const bodies = css(file).match(/\{[^{}]*\}/g) ?? [];
    const stray = (bodies.join('').match(/#[0-9a-f]{3,8}\b/gi) ?? []).filter(hex => !fixed.test(hex));

    assert.deepEqual(stray, [], file);
  }
});
