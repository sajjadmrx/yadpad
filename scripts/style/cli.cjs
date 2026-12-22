// Spacing rule: a blank line between class members, and between a multi-line statement and its neighbours.
// `node scripts/style/cli.cjs` checks, `node scripts/style/cli.cjs fix` repairs.
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const root = path.join(__dirname, '..', '..');

// The files the formatter covers. Older files join this list, and biome.json, when they are reformatted.
const FILES = [
  'ui/json.js',
  'json.test.cjs',
  'ui/history.js',
  'history.test.cjs',
  'ui/find.js',
  'ui/slash.js',
  'slash.test.cjs',
  'aifree.test.cjs',
  'post.test.cjs',
  'remind.test.cjs',
  'ui/remind.js',
  'ui/post.js',
  'ui/phone.js',
  'ui/android.js',
  'ui/snippets.js',
  'ui/voice-marks.js',
  'marks.test.cjs',
  'find.test.cjs',
  'ui/theme.js',
  'theme.test.cjs',
  'ui/menu.js',
  'menu.test.cjs',
  'ui/files.js',
  'files.test.cjs',
  'ui/voice.js',
  'ui/voice-worklet.js',
  'voice.test.cjs',
  'ui/voice-mic.js',
  'mic.test.cjs',
  'ui/voice-ghost.js',
  'ghost.test.cjs',
  'scripts/style/cli.cjs',
];

// Offsets where a blank line is missing.
function findGaps(text) {
  const source = ts.createSourceFile('file.js', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const lineOf = position => source.getLineAndCharacterOfPosition(position).line;
  const isMultiLine = node => lineOf(node.getStart(source)) !== lineOf(node.getEnd());
  const gaps = [];

  const topOf = node => ts.getLeadingCommentRanges(text, node.getFullStart())?.[0].pos ?? node.getStart(source);

  const visit = node => {
    const isList = ts.isSourceFile(node) || ts.isBlock(node) || ts.isCaseClause(node) || ts.isDefaultClause(node);
    const list = isList ? node.statements : ts.isClassLike(node) ? node.members : [];

    for (let i = 1; i < list.length; i++) {
      const [previous, next] = [list[i - 1], list[i]];
      if (!isMultiLine(previous) && !isMultiLine(next)) continue;

      const top = topOf(next);
      if (lineOf(top) - lineOf(previous.getEnd()) >= 2) continue;

      gaps.push(text.lastIndexOf('\n', top) + 1);
    }

    ts.forEachChild(node, visit);
  };

  visit(source);

  return gaps.sort((a, b) => a - b);
}

function violations() {
  return FILES.flatMap(file => {
    const text = fs.readFileSync(path.join(root, file), 'utf8');

    return findGaps(text).map(at => `${file}:${text.slice(0, at).split('\n').length}`);
  });
}

function fix() {
  for (const file of FILES) {
    const target = path.join(root, file);
    let text = fs.readFileSync(target, 'utf8');
    const newline = text.includes('\r\n') ? '\r\n' : '\n';

    for (const at of findGaps(text).reverse()) text = text.slice(0, at) + newline + text.slice(at);

    fs.writeFileSync(target, text);
  }
}

module.exports = { findGaps, violations };

if (require.main === module) {
  if (process.argv[2] === 'fix') fix();

  const found = violations();

  if (found.length) {
    console.error(`Missing blank lines:\n${found.join('\n')}`);
    process.exit(1);
  }

  console.log('Style ok');
}
