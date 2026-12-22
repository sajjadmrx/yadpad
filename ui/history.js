(() => {
  'use strict';

  // Undo and redo per note. The browser's own history dies with the text box, and the boxes are rebuilt on
  // every tab switch, so each note keeps snapshots of its content for as long as the app runs.

  // Typing that carries on within this long joins the step before it.
  const PAUSE = 1000;

  const snapshot = n => JSON.stringify([n.blocks, n.marks ?? null, n.kinds ?? null]);

  // The one stretch of text that differs: it starts at `at`, loses `removed` and gains `added`.
  function change(from, to) {
    let at = 0;
    let end = 0;
    while (at < from.length && at < to.length && from[at] === to[at]) at += 1;

    while (end < from.length - at && end < to.length - at && from.at(-1 - end) === to.at(-1 - end)) end += 1;

    return { at, removed: from.slice(at, from.length - end), added: to.slice(at, to.length - end) };
  }

  // Where two snapshots differ, when it is the text of a single block.
  function diff(before, after) {
    const [from, fromMarks, fromKinds] = JSON.parse(before);
    const [to, toMarks, toKinds] = JSON.parse(after);

    if (from.length !== to.length || JSON.stringify(fromKinds) !== JSON.stringify(toKinds)) return null;

    const changed = to.map((block, i) => i).filter(i => JSON.stringify(from[i]) !== JSON.stringify(to[i]));
    const block = changed[0];

    if (changed.length > 1 || (block === undefined && JSON.stringify(fromMarks) !== JSON.stringify(toMarks)))
      return null;

    if (typeof from[block] !== 'string' || typeof to[block] !== 'string') return null;

    return { block, ...change(from[block], to[block]) };
  }

  // A single typed or erased character that continues the one before it. A new word starts a new step.
  function continues(last, next) {
    if (!last || !next || last.block !== next.block) return false;

    if (next.added.length === 1 && !next.removed) {
      const newWord = /\s$/.test(last.added) && !/\s/.test(next.added);

      return !newWord && !!last.added && next.at === last.at + last.added.length;
    }

    if (next.removed.length === 1 && !next.added)
      return !last.added && (next.at === last.at - 1 || next.at === last.at);

    return false;
  }

  function create({ limit = 200, budget = 20_000_000, clock = () => Date.now() } = {}) {
    const notes = new Map();
    let held = false;

    function entry(n) {
      if (!notes.has(n.id)) notes.set(n.id, { past: [], future: [], now: snapshot(n), typed: null, time: 0 });

      return notes.get(n.id);
    }

    // Keeps the newest steps within the limits.
    function trim(past) {
      let size = past.reduce((sum, text) => sum + text.length, 0);

      while (past.length > limit || (past.length > 1 && size > budget)) size -= past.shift().length;
    }

    function record(n) {
      if (held) return;

      const known = notes.has(n.id);
      const item = entry(n);
      const next = snapshot(n);

      if (!known || next === item.now) return;

      const step = diff(item.now, next);
      const time = clock();

      // Typing is told apart from a paste by its size.
      const typed = step && step.added.length + step.removed.length === 1 ? step : null;

      if (!(time - item.time < PAUSE && continues(item.typed, typed))) {
        item.past.push(item.now);
        trim(item.past);
      }

      item.now = next;
      item.future = [];
      item.typed = typed;
      item.time = time;
    }

    function restore(n, item, text) {
      const step = diff(item.now, text);
      const [blocks, marks, kinds] = JSON.parse(text);
      item.now = text;
      item.typed = null;
      n.blocks = blocks;

      if (marks) n.marks = marks;
      else delete n.marks;

      if (kinds) n.kinds = kinds;
      else delete n.kinds;

      const block =
        step?.block ??
        Math.max(
          0,
          blocks.findLastIndex(b => typeof b === 'string'),
        );

      const end = step?.block === undefined ? String(blocks[block] ?? '').length : step.at + step.added.length;
      n.cursor = [block, end];
      n.updated = Date.now();

      if (n.file) n.file.dirty = true;
    }

    function move(n, from, to) {
      const item = entry(n);

      if (!item[from].length) return false;

      item[to].push(item.now);
      restore(n, item, item[from].pop());

      return true;
    }

    return {
      record,
      undo: n => move(n, 'past', 'future'),
      redo: n => move(n, 'future', 'past'),
      // Changes made inside are recorded together by the next record().
      batch(work) {
        held = true;

        try {
          work();
        } finally {
          held = false;
        }
      },
      // Replaces the latest state without adding a step.
      amend(n) {
        const item = entry(n);
        item.now = snapshot(n);
        item.typed = null;
      },
      forget: id => notes.delete(id),
    };
  }

  const api = { create };

  if (typeof document === 'undefined') module.exports = api;
  else window.yadHistory = create();
})();
