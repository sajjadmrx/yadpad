(() => {
  'use strict';

  // The JSON block: a note block {json: text}. The text is kept exactly as typed, and the parser keeps
  // every literal as written, so long numbers and duplicate keys survive formatting.
  const MAX_DEPTH = 500;
  const PAGE = 500;

  const SPACE = /[ \t\r\n]*/y;
  const STRING = /"[^"\\\x00-\x1f]*(?:\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4})[^"\\\x00-\x1f]*)*"/y;
  const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
  const WORD = /true|false|null/y;

  // {ok: true, node} or {ok: false, line, column}. A node is {type, raw} or {type, children: [{key, value}]}.
  function parse(text) {
    let at = 0;

    const match = pattern => {
      pattern.lastIndex = at;
      const found = pattern.exec(text);

      if (!found) return null;

      at = pattern.lastIndex;
      return found[0];
    };

    const take = char => {
      match(SPACE);

      if (text[at] !== char) return false;

      at++;
      return true;
    };

    const fail = () => {
      throw at;
    };

    function container(type, close, depth) {
      const children = [];

      if (depth >= MAX_DEPTH) fail();
      if (take(close)) return { type, children };

      do {
        let key = null;

        if (type === 'object') {
          match(SPACE);
          key = match(STRING) ?? fail();

          if (!take(':')) fail();
        }

        children.push({ key, value: value(depth + 1) });
      } while (take(','));

      if (!take(close)) fail();

      return { type, children };
    }

    function value(depth) {
      if (take('{')) return container('object', '}', depth);
      if (take('[')) return container('array', ']', depth);

      let raw = match(STRING);
      if (raw !== null) return { type: 'string', raw };

      raw = match(NUMBER);
      if (raw !== null) return { type: 'number', raw };

      raw = match(WORD) ?? fail();

      return { type: raw === 'null' ? 'null' : 'boolean', raw };
    }

    try {
      const node = value(0);
      match(SPACE);

      if (at < text.length) fail();

      return { ok: true, node };
    } catch (position) {
      if (typeof position !== 'number') throw position;

      const before = text.slice(0, position).split('\n');

      return { ok: false, line: before.length, column: before.at(-1).length + 1 };
    }
  }

  const brackets = node => (node.type === 'object' ? ['{', '}'] : ['[', ']']);

  function format(node, indent = '') {
    if (!node.children) return node.raw;

    const [open, close] = brackets(node);
    if (!node.children.length) return open + close;

    const inner = indent + '  ';

    const rows = node.children.map(({ key, value }) => inner + (key === null ? '' : key + ': ') + format(value, inner));

    return open + '\n' + rows.join(',\n') + '\n' + indent + close;
  }

  // The text to keep when a paste is clearly a JSON document, else null. Bare values, empty brackets and
  // short lists such as a "[1]" footnote stay ordinary text.
  function detect(pasted) {
    const text = pasted.replace(/\r\n?/g, '\n').trim();
    if (text[0] !== '{' && text[0] !== '[') return null;

    const { ok, node } = parse(text);
    if (!ok || !node.children.length) return null;

    const list = node.type === 'array' && node.children.length === 1 && !node.children[0].value.children;

    return list ? null : text;
  }

  // The parts to open so that about `limit` rows show, the outer levels first. A path is the place of each
  // step among its siblings: "/1/0".
  function expansion(root, limit) {
    const open = [];
    const queue = [{ node: root, path: '' }];
    let rows = 1;

    for (const { node, path } of queue) {
      const shown = Math.min(node.children?.length ?? 0, PAGE);

      if (!shown || (path && rows + shown > limit)) continue;

      rows += shown;
      open.push(path);
      node.children.slice(0, shown).forEach((child, i) => queue.push({ node: child.value, path: `${path}/${i}` }));
    }

    return open;
  }

  // Every key and value whose text passes the test, from top to bottom.
  function search(root, test) {
    const found = [];

    const visit = (node, path) => {
      if (!node.children) {
        if (test(node.raw)) found.push({ path, key: false });

        return;
      }

      node.children.forEach((child, i) => {
        const here = `${path}/${i}`;

        if (child.key !== null && test(child.key)) found.push({ path: here, key: true });

        visit(child.value, here);
      });
    };

    visit(root, '');

    return found;
  }

  const api = { parse, format, detect, expansion, search };

  if (typeof document === 'undefined') {
    module.exports = api;
    return;
  }

  // What the person was looking at survives redraws, and is never saved with the note.
  const seen = new WeakMap();

  function element(tag, className, text) {
    const el = document.createElement(tag);

    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;

    return el;
  }

  function button(className, key, run) {
    const el = element('button', className, key && tr(key));

    el.type = 'button';
    el.onclick = run;

    return el;
  }

  const count = node => tr(node.type === 'object' ? 'json.keys' : 'json.items', { n: yadNumber(node.children.length) });

  // One value and, when it is an open object or array, everything under it.
  function branch(node, key, path, state, last) {
    const item = element('div', 'jnode');
    item.dataset.path = path;

    const label = key === null ? [] : [element('bdi', 'jkey', key), element('span', 'jp', ': ')];
    const comma = () => (last ? [] : [element('span', 'jp', ',')]);

    if (!node.children?.length) {
      const text = node.children ? brackets(node).join('') : node.raw;
      const row = element('div', 'jrow');

      row.append(...label, element('bdi', 'j-' + node.type, text), ...comma());
      item.append(row);

      return item;
    }

    const [open, close] = brackets(node);

    const paint = () => {
      const isOpen = state.open.get(path) ?? path === '';

      const toggle = button('jrow jtoggle', null, () => {
        state.open.set(path, !isOpen);
        paint();
        item.querySelector('button').focus();
      });

      toggle.setAttribute('aria-expanded', String(isOpen));
      toggle.append(...label, element('span', 'jp', open));

      if (!isOpen) {
        toggle.append(element('bdi', 'jsum', count(node)), element('span', 'jp', close), ...comma());
        item.replaceChildren(toggle);
        return;
      }

      const list = element('div', 'jkids');
      const limit = state.limits.get(path) ?? PAGE;

      node.children.slice(0, limit).forEach((child, i) => {
        const isLast = i === node.children.length - 1;

        list.append(branch(child.value, child.key, path + '/' + i, state, isLast));
      });

      if (node.children.length > limit) {
        const more = button('jmore', null, () => {
          state.limits.set(path, limit + PAGE);
          paint();
        });

        more.dir = yadDir();
        more.textContent = tr('json.more', { n: yadNumber(node.children.length - limit) });
        list.append(more);
      }

      const end = element('div', 'jrow');

      end.append(element('span', 'jp', close), ...comma());
      item.replaceChildren(toggle, list, end);
    };

    paint();

    return item;
  }

  // How many rows a file shows when it opens, and at most after "Expand all".
  const FIRST_ROWS = 200;
  const ALL_ROWS = 5000;

  // focused, changed, remove and leave(-1 | 1) are how the block talks to the note around it. A file fills its
  // whole tab: it opens unfolded and can unfold or fold everything.
  function render(block, { focused, changed, remove, leave, full = false }) {
    const state = seen.get(block) ?? { view: null, open: new Map(), limits: new Map() };

    const wrap = element('div', 'jsonblock');
    wrap.dir = 'ltr';
    wrap.addEventListener('focusin', focused);

    const bar = element('div', 'jbar');
    const tree = element('div', 'jtree');
    const input = element('textarea', 'jtext');
    const error = element('p', 'jerror');

    input.dir = 'ltr';
    input.spellcheck = false;
    input.value = block.json;
    input.placeholder = tr('json.placeholder');
    input.setAttribute('aria-label', 'JSON');
    tree.tabIndex = 0;
    error.setAttribute('role', 'status');
    error.dir = yadDir();

    let result;

    const unfold = limit => {
      state.open.clear();
      state.limits.clear();

      if (full && result.ok) for (const path of expansion(result.node, limit)) state.open.set(path, true);
    };

    const check = () => {
      result = parse(input.value);
      treeTab.disabled = format_.disabled = !result.ok;
      error.hidden = result.ok || !input.value.trim();

      if (!error.hidden) {
        const at = { line: yadNumber(result.line), column: yadNumber(result.column) };
        error.textContent = tr('json.error', at);
      }
    };

    // In a file the box is as tall as its text. Older web views need help with that.
    const grow = () => {
      if (full && input.isConnected) fit(input);
    };

    const show = view => {
      state.view = view;

      const asTree = view === 'tree' && result.ok;
      tree.hidden = expand.hidden = collapse.hidden = !asTree;
      input.hidden = asTree;
      if (!full) expand.hidden = collapse.hidden = true;

      treeTab.setAttribute('aria-pressed', String(asTree));
      textTab.setAttribute('aria-pressed', String(!asTree));
      tree.replaceChildren();

      if (asTree) tree.append(branch(result.node, null, '', state, true));
      else grow();

      window.yadFind?.refresh();
    };

    const edit = text => {
      input.value = block.json = text;
      changed();
      check();
      unfold(FIRST_ROWS);
    };

    const treeTab = button('jtab', 'json.tree', () => show('tree'));

    const textTab = button('jtab', 'json.text', () => {
      show('text');
      input.focus();
    });

    const refold = limit => () => {
      unfold(limit);
      show('tree');
    };

    const expand = button('jact', 'json.expand', refold(ALL_ROWS));
    const collapse = button('jact', 'json.collapse', refold(0));

    const format_ = button('jact', 'json.format', () => {
      edit(format(result.node));
      show(state.view);
    });

    const copy = button('jact', 'json.copy', () => {
      navigator.clipboard.writeText(block.json).then(() => (copy.textContent = tr('json.copied')));
    });

    const drop = button('jact rm', 'json.delete', remove);
    drop.hidden = !remove;

    // Find and replace can change the text while the tree is showing.
    input.oninput = () => {
      edit(input.value);

      if (!tree.hidden) show('tree');
      else grow();
    };

    input.onkeydown = e => {
      if (e.isComposing || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (input.selectionStart !== input.selectionEnd) return;

      const up = e.key === 'ArrowUp' && input.selectionStart === 0;
      const down = e.key === 'ArrowDown' && input.selectionStart === input.value.length;

      if ((up || down) && leave(up ? -1 : 1)) e.preventDefault();
    };

    tree.onkeydown = e => {
      const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];

      if (step && leave(step)) e.preventDefault();
    };

    bar.append(element('span', 'jname', 'JSON'), treeTab, textTab, expand, collapse, format_, copy, drop);
    wrap.append(bar, tree, input, error);

    check();

    if (!seen.has(block)) unfold(FIRST_ROWS);

    seen.set(block, state);
    show(state.view ?? (result.ok ? 'tree' : 'text'));

    const enter = dir => {
      if (input.hidden) {
        tree.focus({ preventScroll: full });
        return;
      }

      input.focus({ preventScroll: full });

      const at = dir > 0 ? 0 : input.value.length;
      input.setSelectionRange(at, at);
    };

    const clearMarks = () => {
      for (const el of tree.querySelectorAll('.jhit')) el.classList.remove('jhit', 'now');
    };

    // What find.js uses while the tree covers the text.
    input.yadTree = {
      element: tree,
      showText: () => show('text'),
      search: test => search(result.node, test),
      clear: clearMarks,

      // Marks the matches and, on request, opens whatever hides the current one. Returns that one's element.
      mark(hits, now, reveal) {
        if (now && reveal) {
          const steps = now.path.split('/').slice(1);

          steps.forEach((step, i) => {
            const parent = steps
              .slice(0, i)
              .map(s => '/' + s)
              .join('');

            state.open.set(parent, true);

            const page = Math.ceil((Number(step) + 1) / PAGE) * PAGE;
            state.limits.set(parent, Math.max(page, state.limits.get(parent) ?? PAGE));
          });

          if (!tree.querySelector(`[data-path="${now.path}"]`))
            tree.replaceChildren(branch(result.node, null, '', state, true));
        }

        clearMarks();

        const items = new Map([...tree.querySelectorAll('.jnode')].map(item => [item.dataset.path, item]));
        let current = null;

        for (const hit of hits) {
          const row = items.get(hit.path)?.firstElementChild;
          const el = row?.querySelector(hit.key ? '.jkey' : 'bdi:not(.jkey, .jsum)');

          el?.classList.add('jhit');

          if (hit === now) current = el;
        }

        current?.classList.add('now');

        return current;
      },
    };

    return { element: wrap, enter, grow };
  }

  window.yadJson = Object.assign(api, { render });
})();
