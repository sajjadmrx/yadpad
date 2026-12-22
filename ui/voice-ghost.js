(() => {
  'use strict';

  // Words still being recognised are drawn in the note where they will land, on a copy of the text laid
  // over the field. The field itself, its undo history and the saved note do not change until they land.

  // Text as it goes between what is already there. `caret` is where the next words go.
  function fitted(before, spoken, after = '') {
    const joins = !before || /[\s([{«“"'\u200c]$/.test(before) || /^[.,،!?؟:;؛\n]/.test(spoken);
    const text = (joins ? '' : ' ') + spoken;

    return { text: text + (/^[\p{L}\p{N}]/u.test(after) ? ' ' : ''), caret: text.length };
  }

  // Where a position ends up after an edit that left the caret at `caret`.
  function moved(at, before, after, caret) {
    let start = 0;
    let end = before.length;
    let until = after.length;
    const limit = Math.min(end, until, caret);

    while (start < limit && before[start] === after[start]) start += 1;

    while (end > start && until > start && before[end - 1] === after[until - 1]) {
      end -= 1;
      until -= 1;
    }

    if (at >= end) return at + until - end;

    return at > start ? until : at;
  }

  // How many words from the start two readings of the same speech agree on.
  function settled(previous, next) {
    const old = previous.split(' ');
    const words = next.split(' ');
    const at = words.findIndex((word, i) => word !== old[i]);

    return at < 0 ? words.length : at;
  }

  const api = { fitted, moved, settled };

  if (typeof document === 'undefined') {
    module.exports = api;
    return;
  }

  // Everything that decides where a line breaks or how it looks.
  const LOOK = [
    'fontFamily',
    'fontSize',
    'fontWeight',
    'fontStyle',
    'lineHeight',
    'letterSpacing',
    'textAlign',
    'textDecorationLine',
    'direction',
    'unicodeBidi',
    'whiteSpace',
    'overflowWrap',
    'wordBreak',
    'tabSize',
    'padding',
    'opacity',
  ];

  const make = className => {
    const el = document.createElement('span');
    el.className = className;

    return el;
  };

  const layer = document.createElement('div');
  layer.className = 'voice-layer';
  layer.setAttribute('aria-hidden', 'true');

  const ghost = make('voice-ghost');
  const lead = document.createTextNode('');
  const words = make('voice-words');
  const mark = make('voice-caret');
  const extra = make('voice-extra');
  const trail = document.createTextNode('');
  mark.append(document.createElement('b'));
  ghost.append(lead, words, mark, extra, trail);

  let field = null;
  let spot = 0;
  let line = null;

  function hide() {
    if (!field) return;

    layer.remove();
    field.classList.remove('dictating', 'away');
    field.style.minHeight = '';
    field = null;
    line = null;
    words.replaceChildren();
  }

  // The note's text as it is shown now, formatting included, with a gap for the ghost.
  function copyText() {
    const ink = field.parentElement.classList.contains('has-ink') && field.parentElement.querySelector('.ink-layer');
    const parts = ink ? [...ink.childNodes].map(node => node.cloneNode(true)) : [field.value];
    layer.replaceChildren(...parts, '\u200b');

    const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
    let left = spot;

    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const inside = node.parentNode !== layer;

      if (left < node.length || (left === node.length && !inside)) {
        node.splitText(left).before(ghost);
        return;
      }

      // Text added at the end of a formatted run is not formatted.
      if (left === node.length) {
        node.parentNode.after(ghost);
        return;
      }

      left -= node.length;
    }

    layer.append(ghost);
  }

  function paintWords(list, firm) {
    let fresh = 0;

    list.forEach((word, i) => {
      const text = (i ? ' ' : '') + word;
      let el = words.children[i];

      if (!el) {
        el = make('');
        words.append(el);
        el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay: fresh * 30, fill: 'backwards' });
        fresh += 1;
      }

      if (el.textContent !== text) el.textContent = text;

      el.classList.toggle('firm', i < firm);
    });

    while (words.children.length > list.length) words.lastChild.remove();
  }

  // Keeps the newest word in view, but only when it moves to another line, so scrolling away stays possible.
  function follow() {
    const box = mark.getBoundingClientRect();
    const top = Math.round(box.top - layer.getBoundingClientRect().top);

    if (line !== null && Math.abs(top - line) > 2) {
      const pane = field.closest('section');
      const bar = document.getElementById('voicebar').getBoundingClientRect();
      const view = pane.getBoundingClientRect();
      const hidden = bar.top < view.bottom && box.left < bar.right && box.right > bar.left ? box.bottom - bar.top : 0;

      // In a narrow window the bar sits over the end of the page.
      if (hidden > 0 && box.top < view.bottom) pane.scrollTop += hidden + 12;
      else center(field, true, box.top + box.height / 2 - view.top);
    }

    line = top;
  }

  // An empty line has no direction yet, so it takes that of the language being spoken.
  function direction(place, rtl) {
    const { value } = place.field;
    const around = value.slice(0, place.end).split('\n').at(-1) + value.slice(place.end).split('\n', 1)[0];

    return around.trim() ? '' : rtl ? '\u200f' : '\u200e';
  }

  // `hint` is shown in an empty note instead of its placeholder; `dots` stand for words that are on their way.
  function show(place, { spoken = '', firm = 0, dots = false, hint = '', rtl = false }) {
    const focused = document.activeElement === place.field;

    // A caret past the ghost would be drawn where the text is without it, so the ghost steps aside.
    if (focused && place.field.selectionEnd > place.end) return hide();
    if (field !== place.field) hide();

    if (!field) {
      field = place.field;
      field.after(layer);
      field.classList.add('dictating');
    }

    const look = getComputedStyle(field);
    for (const name of LOOK) layer.style[name] = look[name];

    layer.dir = field.dir;
    layer.style.width = look.width;
    field.classList.toggle('away', focused && field.selectionEnd !== place.end);

    const { text, caret } = spoken
      ? fitted(field.value.slice(0, place.start), spoken, field.value.slice(place.end))
      : { text: '', caret: 0 };

    lead.data = spoken ? text.slice(0, caret - spoken.length) : direction(place, rtl);
    trail.data = text.slice(caret);
    paintWords(spoken ? spoken.split(' ') : [], firm);
    extra.className = dots && !spoken ? 'voice-extra dots' : 'voice-extra';
    extra.textContent = !dots && !spoken && !field.value ? hint : '';

    spot = place.end;
    copyText();

    const [at, wanted] = [layer.getBoundingClientRect(), field.getBoundingClientRect()];
    layer.style.left = (parseFloat(layer.style.left) || 0) + wanted.left - at.left + 'px';
    layer.style.top = (parseFloat(layer.style.top) || 0) + wanted.top - at.top + 'px';
    field.style.minHeight = layer.offsetHeight + 'px';

    if (!focused || field.selectionEnd === place.end) follow();
  }

  const level = value => mark.style.setProperty('--level', value);

  // A click after the ghost lands on text the field has somewhere else, so it is looked up in the copy.
  document.addEventListener(
    'pointerdown',
    e => {
      if (e.target !== field || e.button || (!words.firstChild && !extra.className.includes('dots'))) return;

      const clicked = field;
      layer.style.pointerEvents = 'auto';
      const found = document.caretRangeFromPoint(e.clientX, e.clientY);
      layer.style.pointerEvents = '';

      if (!found || !layer.contains(found.startContainer) || ghost.contains(found.startContainer)) return;

      const before = document.createRange();
      before.setStartAfter(ghost);

      if (before.comparePoint(found.startContainer, found.startOffset) < 0) return;

      before.setEnd(found.startContainer, found.startOffset);
      const at = Math.min(clicked.value.length, spot + before.toString().length);
      setTimeout(() => clicked.isConnected && clicked.setSelectionRange(at, at));
    },
    true,
  );

  window.yadGhost = Object.assign(api, { show, hide, level });
})();
