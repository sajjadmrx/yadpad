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

  const api = { parse, format, detect };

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

  // focused, changed, remove and leave(-1 | 1) are how the block talks to the note around it.
  function render(block, { focused, changed, remove, leave }) {
    const state = seen.get(block) ?? { view: null, open: new Map(), limits: new Map() };
    seen.set(block, state);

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

    const check = () => {
      result = parse(input.value);
      treeTab.disabled = format_.disabled = !result.ok;
      error.hidden = result.ok || !input.value.trim();

      if (!error.hidden) {
        const at = { line: yadNumber(result.line), column: yadNumber(result.column) };
        error.textContent = tr('json.error', at);
      }
    };

    const show = view => {
      state.view = view;

      const asTree = view === 'tree' && result.ok;
      tree.hidden = !asTree;
      input.hidden = asTree;

      treeTab.setAttribute('aria-pressed', String(asTree));
      textTab.setAttribute('aria-pressed', String(!asTree));
      tree.replaceChildren();

      if (asTree) tree.append(branch(result.node, null, '', state, true));
    };

    const edit = text => {
      input.value = block.json = text;
      state.open.clear();
      state.limits.clear();
      changed();
      check();
    };

    const treeTab = button('jtab', 'json.tree', () => show('tree'));

    const textTab = button('jtab', 'json.text', () => {
      show('text');
      input.focus();
    });

    const format_ = button('jact', 'json.format', () => {
      edit(format(result.node));
      show(state.view);
    });

    const copy = button('jact', 'json.copy', () => {
      navigator.clipboard.writeText(block.json).then(() => (copy.textContent = tr('json.copied')));
    });

    const drop = button('jact rm', 'json.delete', remove);
    drop.hidden = !remove;

    input.oninput = () => edit(input.value);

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

    bar.append(element('span', 'jname', 'JSON'), treeTab, textTab, format_, copy, drop);
    wrap.append(bar, tree, input, error);

    check();
    show(state.view ?? (result.ok ? 'tree' : 'text'));

    const enter = dir => {
      if (input.hidden) {
        tree.focus();
        return;
      }

      input.focus();

      const at = dir > 0 ? 0 : input.value.length;
      input.setSelectionRange(at, at);
    };

    return { element: wrap, enter };
  }

  window.yadJson = Object.assign(api, { render });
})();
