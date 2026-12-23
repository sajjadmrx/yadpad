(() => {
  'use strict';

  // Find and replace inside the current note or file. It works on the text boxes on screen, so every change
  // goes through the same input path as typing.

  // One character in, one character out, so offsets found here are offsets in the text.
  function fold(text) {
    let out = '';

    for (let i = 0; i < text.length; i += 1) {
      const c = text[i];

      if (c === 'ي' || c === 'ى') out += 'ی';
      else if (c === 'ك') out += 'ک';
      else {
        const low = c.toLowerCase();
        out += low.length === 1 ? low : c;
      }
    }

    return out;
  }

  function matches(text, query) {
    const found = [];

    if (!query) return found;

    const hay = fold(text);
    const needle = fold(query);

    for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + needle.length))
      found.push([at, at + needle.length]);

    return found;
  }

  function replaced(text, ranges, by) {
    let out = '';
    let last = 0;

    for (const [a, b] of ranges) {
      out += text.slice(last, a) + by;
      last = b;
    }

    return out + text.slice(last);
  }

  const api = { matches, replaced };

  if (typeof document === 'undefined') {
    module.exports = api;
    return;
  }

  // More marks than this would slow typing in a large file. Counting and replacing still cover every match.
  const PAINTED = 500;

  const el = id => document.getElementById(id);
  let hits = [];
  let at = -1;
  let replacing = false;
  let queued = 0;

  const isOpen = () => !el('findbar').hidden;

  const fields = () => [...document.querySelectorAll('main section[data-note="' + note().id + '"] article textarea')];

  // A JSON block that shows its tree is searched there, since its text box is out of sight.
  const treeOf = t => (t.hidden ? t.yadTree : undefined);

  function search(from) {
    const query = el('findtext').value;
    const has = text => matches(text, query).length > 0;

    hits = fields().flatMap(t => {
      const inTree = treeOf(t)?.search(has);

      if (inTree) return inTree.map(hit => ({ ...hit, t, a: 0, b: 0 }));

      return matches(t.value, query).map(([a, b]) => ({ t, a, b }));
    });

    at = hits.length ? Math.max(0, from ? hits.findIndex(from) : Math.min(at, hits.length - 1)) : -1;
  }

  function clear() {
    for (const layer of document.querySelectorAll('.findlayer')) layer.remove();

    for (const t of document.querySelectorAll('textarea.jtext')) t.yadTree?.clear();
  }

  // A copy of each matching box's text, drawn over it, with only the marks visible.
  function paint(reveal) {
    clear();

    const painted = hits.slice(Math.max(0, at - PAINTED / 2), Math.max(0, at - PAINTED / 2) + PAINTED);
    let shown;

    for (const t of new Set(painted.map(h => h.t))) {
      if (treeOf(t)) {
        const mine = painted.filter(h => h.t === t);
        shown = treeOf(t).mark(mine, mine.includes(hits[at]) ? hits[at] : null, reveal) ?? shown;
        continue;
      }

      const style = getComputedStyle(t);
      const layer = document.createElement('div');
      layer.className = 'findlayer';
      layer.dir = t.dir;
      layer.setAttribute('aria-hidden', 'true');

      for (const key of ['font', 'letterSpacing', 'lineHeight', 'textAlign', 'padding', 'unicodeBidi', 'tabSize'])
        layer.style[key] = style[key];

      t.parentElement.classList.add('findhost');
      Object.assign(layer.style, { top: t.offsetTop + 'px', left: t.offsetLeft + 'px', width: t.offsetWidth + 'px' });

      let last = 0;

      for (const hit of painted.filter(h => h.t === t)) {
        const mark = document.createElement('mark');
        mark.textContent = t.value.slice(hit.a, hit.b);

        if (hit === hits[at]) {
          mark.className = 'now';
          shown = mark;
        }

        layer.append(t.value.slice(last, hit.a), mark);
        last = hit.b;
      }

      layer.append(t.value.slice(last));
      t.parentElement.append(layer);
    }

    if (reveal) shown?.scrollIntoView({ block: 'center' });

    const query = el('findtext').value;
    const count = tr('find.count', { i: yadNumber(at + 1), n: yadNumber(hits.length) });
    el('findcount').textContent = !query ? '' : hits.length ? count : tr('find.none');
  }

  function show(reveal) {
    search();
    paint(reveal);
  }

  // The first match at or after a place in the text, or the first one when there is none.
  const after = (t, offset) => {
    const order = fields();

    return hit => order.indexOf(hit.t) > order.indexOf(t) || (hit.t === t && hit.a >= offset);
  };

  function start() {
    const t = active?.isConnected ? active : fields()[0];
    search(t && after(t, t.selectionStart));
    paint(true);
  }

  function step(by) {
    if (!hits.length) return;

    at = (at + by + hits.length) % hits.length;
    paint(true);
  }

  function write(t, value) {
    t.value = value;
    t.dispatchEvent(new Event('input', { bubbles: true }));
  }

  // All the changes of one call are a single undo step.
  function change(work) {
    replacing = true;

    try {
      window.yadHistory.batch(work);
    } finally {
      replacing = false;
    }

    save();
  }

  // Replacing works on text, so trees make way for it.
  function leaveTrees() {
    const trees = fields().map(treeOf).filter(Boolean);
    for (const tree of trees) tree.showText();

    return trees.length > 0;
  }

  function replaceOne() {
    if (leaveTrees()) return show(true);

    const hit = hits[at];

    if (!hit) return;

    const by = el('replacetext').value;
    change(() => write(hit.t, replaced(hit.t.value, [[hit.a, hit.b]], by)));
    search(after(hit.t, hit.a + by.length));
    paint(true);
  }

  function replaceAll() {
    leaveTrees();

    const query = el('findtext').value;
    const by = el('replacetext').value;
    const formatted = note().marks?.some(runs => runs?.length);

    change(() => {
      for (const t of fields()) {
        const ranges = matches(t.value, query);

        if (!ranges.length) continue;

        // Formatting follows the text only when each change is made on its own, last one first.
        if (formatted) for (const range of ranges.reverse()) write(t, replaced(t.value, [range], by));
        else write(t, replaced(t.value, ranges, by));
      }
    });

    show(false);
  }

  function open(withReplace) {
    const picked = active?.isConnected ? active.value.slice(active.selectionStart, active.selectionEnd) : '';

    el('findbar').hidden = false;
    el('replacerow').hidden = !withReplace && el('replacerow').hidden;
    el('findtoggle').setAttribute('aria-expanded', String(!el('replacerow').hidden));

    if (!el('replacerow').hidden) leaveTrees();

    if (picked && !picked.includes('\n')) el('findtext').value = picked;

    el('findtext').focus();
    el('findtext').select();
    start();
  }

  function close() {
    const hit = hits[at];

    el('findbar').hidden = true;
    el('replacerow').hidden = true;
    clear();
    hits = [];
    at = -1;

    if (hit?.t.isConnected && treeOf(hit.t)) treeOf(hit.t).element.focus({ preventScroll: true });
    else if (hit?.t.isConnected) {
      hit.t.focus({ preventScroll: true });
      hit.t.setSelectionRange(hit.a, hit.b);
    } else active?.focus({ preventScroll: true });
  }

  // Keeps the marks in step with typing, redraws and resizing.
  function refresh() {
    if (!isOpen() || replacing || queued) return;

    queued = requestAnimationFrame(() => {
      queued = 0;

      if (isOpen()) show(false);
    });
  }

  function init() {
    el('findtext').oninput = start;
    el('findprev').onclick = () => step(-1);
    el('findnext').onclick = () => step(1);
    el('findclose').onclick = close;
    el('replaceone').onclick = replaceOne;
    el('replaceall').onclick = replaceAll;
    el('findmenu').onclick = () => open(false);

    el('findtoggle').onclick = () => {
      el('replacerow').hidden = !el('replacerow').hidden;
      el('findtoggle').setAttribute('aria-expanded', String(!el('replacerow').hidden));

      if (!el('replacerow').hidden && leaveTrees()) show(true);
    };

    el('findbar').onkeydown = e => {
      if (e.isComposing) return;

      if (e.key === 'Escape') close();
      else if (e.key === 'Enter' && e.target === el('findtext')) step(e.shiftKey ? -1 : 1);
      else if (e.key === 'Enter' && e.target === el('replacetext')) replaceOne();
      else return;

      e.preventDefault();
      e.stopPropagation();
    };

    document.addEventListener(
      'keydown',
      e => {
        if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || document.querySelector('dialog[open]')) return;

        if (e.code !== 'KeyF' && e.code !== 'KeyH') return;

        e.preventDefault();
        open(e.code === 'KeyH');
      },
      true,
    );

    document.querySelector('main').addEventListener('input', refresh);
    window.addEventListener('resize', refresh);
  }

  window.yadFind = Object.assign(api, { open, close, refresh });
  init();
})();
