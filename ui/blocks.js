(() => {
'use strict';
// Block kinds. A note's blocks are text strings, media {id} or tables {table:[[cell]]}.
// n.kinds is an optional array parallel to n.blocks. For a text block it holds '' (plain, may span lines)
// or one of the kinds below, each of which is a single item that Enter splits into the next one.
const KINDS = ['h1', 'h2', 'bullet', 'number', 'todo', 'todo-done', 'quote'];
const sel = () => (typeof module !== 'undefined' ? require('./selection.js') : window.maksSelection);

const kindOf = (n, i) => (typeof n.blocks[i] === 'string' && n.kinds?.[i]) || '';
function setKind(n, i, kind) {
  if (!n.kinds && !kind) return;
  n.kinds ??= n.blocks.map(() => null);
  n.kinds[i] = kind || null;
}
// What Enter at the end of an item of this kind creates.
const nextKind = k => ({ bullet: 'bullet', number: 'number', todo: 'todo', 'todo-done': 'todo' })[k] || '';

// "# ", "## ", "- ", "1. ", "[] ", "> " typed at the start of a line, with the caret right after the space.
function shortcut(text, pos) {
  const start = text.lastIndexOf('\n', pos - 1) + 1;
  const head = text.slice(start, pos);
  let kind = '';
  if (head === '# ') kind = 'h1';
  else if (head === '## ') kind = 'h2';
  else if (head === '- ' || head === '* ' || head === '• ') kind = 'bullet';
  else if (/^\d{1,3}\. $/.test(head)) kind = 'number';
  else if (head === '[] ' || head === '[ ] ') kind = 'todo';
  else if (head === '[x] ' || head === '[X] ') kind = 'todo-done';
  else if (head === '> ') kind = 'quote';
  return kind ? { kind, start, length: head.length } : null;
}
// 1-based position of block i inside a run of numbered items.
function numberFor(n, i) {
  let count = 1;
  for (let j = i - 1; j >= 0 && kindOf(n, j) === 'number'; j--) count++;
  return count;
}
// Delete characters a..b of text block i, keeping its formatting runs in step.
function remove(n, i, a, b) {
  if (a >= b) return;
  const s = n.blocks[i];
  n.blocks[i] = s.slice(0, a) + s.slice(b);
  if (n.marks?.[i]?.length) n.marks[i] = sel().replace(n.marks[i], a, b, 0);
}
// Split text block i at pos into blocks i and i+1; the right one gets rightKind.
function cut(n, i, pos, rightKind = '') {
  const s = n.blocks[i];
  sel().cut(n, i, pos);
  if (n.kinds || rightKind) n.kinds ??= n.blocks.map(() => null);
  n.blocks.splice(i, 1, s.slice(0, pos), s.slice(pos));
  n.kinds?.splice(i, 1, n.kinds[i] ?? null, rightKind || null);
  return i + 1;
}
// Make the line holding the caret its own block of the given kind (after removing prefix characters before the caret).
function convertLine(n, i, pos, prefix, kind) {
  let start = n.blocks[i].lastIndexOf('\n', pos - 1) + 1;
  remove(n, i, pos - prefix, pos);
  pos -= prefix;
  const s = n.blocks[i];
  let end = s.indexOf('\n', pos);
  if (end < 0) end = s.length;
  if (end < s.length) {
    cut(n, i, end);
    remove(n, i + 1, 0, 1);
  }
  let at = i;
  if (start > 0) {
    at = cut(n, i, start);
    remove(n, i, start - 1, start);
  }
  setKind(n, at, kind);
  return { index: at, offset: Math.min(pos - start, n.blocks[at].length) };
}
// Enter inside a styled block: an empty item leaves the list, otherwise the text after the caret becomes the next item.
function enter(n, i, pos) {
  const kind = kindOf(n, i);
  if (!kind) return null;
  if (n.blocks[i] === '') {
    setKind(n, i, '');
    return { index: i, offset: 0 };
  }
  return { index: cut(n, i, pos, nextKind(kind)), offset: 0 };
}
// Put a block where the caret is: text before it, the block, then the text after it.
function insertBlock(n, i, pos, block) {
  sel().split(n, i, pos);
  const s = n.blocks[i];
  if (n.kinds) n.kinds.splice(i, 1, n.kinds[i] ?? null, null, null);
  n.blocks.splice(i, 1, s.slice(0, pos), block, s.slice(pos));
  return i + 1;
}

const insertTable = (n, i, pos, rows = 3, cols = 3) =>
  insertBlock(n, i, pos, { table: Array.from({ length: rows }, () => Array(cols).fill('')) });

const insertJson = (n, i, pos) => insertBlock(n, i, pos, { json: '' });
// Row and column edits. Returns the cell that should keep focus.
function tableOp(grid, op, r, c) {
  const width = grid[0].length;
  if (op === 'row') { grid.splice(r + 1, 0, Array(width).fill('')); r++; }
  else if (op === 'col') { for (const row of grid) row.splice(c + 1, 0, ''); c++; }
  else if (op === 'delrow' && grid.length > 1) grid.splice(r, 1);
  else if (op === 'delcol' && width > 1) for (const row of grid) row.splice(c, 1);
  return { r: Math.min(r, grid.length - 1), c: Math.min(c, grid[0].length - 1) };
}
// The direction a block reads in: the note's setting, else its first strong letter, else the app's direction.
const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/, LTR = /[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF]/;
function dirOf(setting, text, fallback = 'ltr') {
  if (setting === 'rtl' || setting === 'ltr') return setting;
  for (const ch of text) {
    if (RTL.test(ch)) return 'rtl';
    if (LTR.test(ch)) return 'ltr';
  }
  return fallback;
}
const tableText = grid => grid.map(row => row.join(' ')).join('\n');

const api = { KINDS, kindOf, setKind, nextKind, shortcut, numberFor, remove, cut, convertLine, enter, insertTable, insertJson, tableOp, tableText, dirOf };
if (typeof document === 'undefined') {
  module.exports = api;
  return;
}

// ---- the style menu (opened from the selection bar and the footer) ----
const ITEMS = [
  ['', 'Aa', 'blk.text', ''],
  ['h1', 'H1', 'blk.h1', '#'],
  ['h2', 'H2', 'blk.h2', '##'],
  null,
  ['bullet', '•', 'blk.bullet', '-'],
  ['number', '1.', 'blk.number', '1.'],
  ['todo', '☐', 'blk.todo', '[]'],
  ['quote', '”', 'blk.quote', '>'],
  null,
  ['table', '▦', 'blk.table', ''],
  ['json', '{}', 'blk.json', '']
];
let host, choose = () => {};
function menu() {
  host ??= document.getElementById('blockpop');
  return host;
}
function openMenu(anchor, current, apply, byKeyboard = false) {
  const pop = menu();
  choose = apply;
  pop.replaceChildren();
  for (const item of ITEMS) {
    if (!item) { pop.append(document.createElement('hr')); continue; }
    const [kind, glyph, key, hint] = item;
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    b.classList.toggle('on', kind === (current === 'todo-done' ? 'todo' : current) && kind !== 'table');
    const g = document.createElement('span');
    g.className = 'g';
    g.textContent = glyph;
    const label = document.createElement('span');
    label.textContent = tr(key);
    b.append(g, label);
    if (hint) { const k = document.createElement('kbd'); k.textContent = hint; b.append(k); }
    b.onmousedown = e => e.preventDefault();
    b.onclick = () => { window.maksUI?.closeMenus(); choose(kind); };
    pop.append(b);
  }
  window.maksUI?.closeMenus();
  const r = anchor.getBoundingClientRect(), w = 230, h = 40 + ITEMS.length * 32;
  pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
  pop.style.top = (r.top > h + 16 ? r.top - h - 8 : Math.min(innerHeight - h - 8, r.bottom + 8)) + 'px';
  pop.classList.add('open');
  if (byKeyboard) {
    returnTo = document.activeElement;
    (pop.querySelector('button.on') || pop.querySelector('button')).focus();
  }
}
// Arrow keys move through the menu, Enter picks, Escape gives the caret back to the note.
let returnTo = null;
document.addEventListener('keydown', e => {
  const pop = host;
  if (!pop?.classList.contains('open') || !pop.contains(document.activeElement)) return;
  const items = [...pop.querySelectorAll('button')], at = items.indexOf(document.activeElement);
  if (e.key === 'ArrowDown') items[(at + 1) % items.length].focus();
  else if (e.key === 'ArrowUp') items[(at - 1 + items.length) % items.length].focus();
  else if (e.key === 'Home') items[0].focus();
  else if (e.key === 'End') items.at(-1).focus();
  else if (e.key === 'Escape') returnTo?.focus?.();
  else return;
  e.preventDefault();
});
window.yadBlocks = Object.assign(api, { openMenu });
})();
