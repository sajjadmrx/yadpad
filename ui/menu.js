(() => {
  'use strict';

  // Yad's own right-click menu, in place of the browser's.
  const entry = (id, key, kbd, disabled = false) => ({ id, key, kbd, disabled });

  // What the menu holds for a place: note text, another field, a tab, selected page text or empty space.
  function items({ type, selection = false, secret = false, tabs = 1 }) {
    if (type === 'none') return [];

    if (type === 'text') return [entry('copy', 'ctx.copy', 'Ctrl+C')];

    if (type === 'tab') {
      return [
        entry('new', 'note.new', 'Ctrl+N'),
        entry('close', 'tab.close', 'Ctrl+W'),
        entry('others', 'ctx.others', '', tabs < 2),
      ];
    }

    if (type === 'blank') {
      return [
        entry('new', 'note.new', 'Ctrl+N'),
        entry('library', 'menu.library', 'Ctrl+K'),
        entry('settings', 'menu.settings', 'Ctrl+,'),
      ];
    }

    const locked = secret || !selection;

    const edit = [
      entry('cut', 'ctx.cut', 'Ctrl+X', locked),
      entry('copy', 'ctx.copy', 'Ctrl+C', locked),
      entry('paste', 'ctx.paste', 'Ctrl+V'),
    ];

    const all = entry('all', 'ctx.all', 'Ctrl+A');

    if (type !== 'note') return [...edit, all];

    const marks = [
      entry('bold', 'sel.bold', 'Ctrl+B'),
      entry('underline', 'sel.underline', 'Ctrl+U'),
      entry('strike', 'sel.strike', 'Ctrl+Shift+X'),
      entry('highlight', 'sel.highlight', 'Ctrl+Shift+H'),
      null,
    ];

    return [
      ...edit,
      entry('plain', 'ctx.plain', ''),
      all,
      null,
      ...(selection ? marks : []),
      entry('style', 'blk.menu', 'Ctrl+/'),
    ];
  }

  if (typeof document === 'undefined') {
    module.exports = { items };
    return;
  }

  const MARKS = { bold: 1, underline: 2, strike: 4, highlight: 8 };
  const pop = document.getElementById('ctxpop');
  let returnTo = null;

  // Where the click landed: what kind of menu it gets and what the menu acts on.
  function place(target) {
    const field = target.closest('textarea, input:not([type=checkbox]):not([type=range]):not([type=file])');

    if (field) {
      const { selectionStart: start, selectionEnd: end } = field;

      return {
        type: field.closest('.writing-block') ? 'note' : 'field',
        selection: start !== end,
        secret: field.type === 'password',
        field,
        start,
        end,
      };
    }

    const tab = target.closest('.tab');
    if (tab) return { type: 'tab', index: Number(tab.dataset.i), tabs: state.tabs.length };

    const picked = String(getSelection());
    if (picked) return { type: 'text', picked };

    // Behind an open dialog there is no note to act on.
    return { type: target.closest('dialog') ? 'none' : 'blank' };
  }

  async function paste(at, plain) {
    const text = await navigator.clipboard.readText();
    if (!text) return;

    // Pasted JSON becomes a block here too, unless plain text was asked for.
    if (!plain && at.field.yadPasteJson?.(text)) return;

    document.execCommand('insertText', false, text);
  }

  function run(id, at, point) {
    const { field } = at;

    if (field) {
      field.focus({ preventScroll: true });
      // Number and email inputs have no selection to restore.
      if (at.start !== null) field.setSelectionRange(at.start, at.end);
    }

    if (id === 'cut') document.execCommand('cut');
    else if (id === 'copy') field ? document.execCommand('copy') : navigator.clipboard.writeText(at.picked);
    else if (id === 'paste' || id === 'plain') paste(at, id === 'plain');
    else if (id === 'all') field.select();
    else if (id in MARKS) window.maksSelection.mark(field, MARKS[id]);
    else if (id === 'style') window.yadBlocksOpen({ getBoundingClientRect: () => point }, false);
    else if (id === 'new') add();
    else if (id === 'close') closeTab(at.index);
    else if (id === 'others') closeOtherTabs(at.index);
    else document.getElementById(id).click();
  }

  function open(x, y, at) {
    const point = { left: x, top: y, bottom: y, width: 0, height: 0 };

    window.maksUI?.closeMenus();
    window.maksSelection?.hide();
    pop.replaceChildren();

    if (!items(at).length) return;

    for (const item of items(at)) {
      if (!item) {
        pop.append(document.createElement('hr'));
        continue;
      }

      const button = document.createElement('button');
      const label = document.createElement('span');

      button.type = 'button';
      button.disabled = item.disabled;
      button.setAttribute('role', 'menuitem');
      label.textContent = tr(item.key);
      button.append(label);

      if (item.kbd) {
        const keys = document.createElement('kbd');
        keys.textContent = item.kbd;
        button.append(keys);
      }

      button.onmousedown = e => e.preventDefault();

      button.onclick = e => {
        e.stopPropagation();
        window.maksUI?.closeMenus();
        run(item.id, at, point);
      };

      pop.append(button);
    }

    // A modal dialog sits above the page, so the menu has to move inside it.
    (document.querySelector('dialog[open]') ?? document.body).append(pop);
    pop.style.left = Math.max(8, Math.min(innerWidth - pop.offsetWidth - 8, x)) + 'px';
    pop.style.top = Math.max(8, Math.min(innerHeight - pop.offsetHeight - 8, y)) + 'px';
    pop.classList.add('open');
  }

  document.addEventListener('contextmenu', e => {
    // On a phone a long press belongs to the system's copy and paste.
    if (window.yadPhone?.on) return;

    e.preventDefault();

    if (pop.contains(e.target)) return;

    const byKeyboard = e.button !== 2;
    const box = e.target.getBoundingClientRect();

    returnTo = document.activeElement;
    open(byKeyboard ? box.left + 24 : e.clientX, byKeyboard ? box.top + 24 : e.clientY, place(e.target));

    if (byKeyboard) pop.querySelector('button:not(:disabled)')?.focus();
  });

  // Arrow keys move through the menu and Escape hands focus back.
  pop.addEventListener('keydown', e => {
    const buttons = [...pop.querySelectorAll('button:not(:disabled)')];
    const at = buttons.indexOf(document.activeElement);
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];

    if (e.key === 'Escape') returnTo?.focus();
    if (!step) return;

    e.preventDefault();
    buttons[(at + step + buttons.length) % buttons.length].focus();
  });

  window.addEventListener('blur', () => pop.classList.remove('open'));
  document.addEventListener('wheel', () => pop.classList.remove('open'), { passive: true });

  window.yadMenu = { items };
})();
