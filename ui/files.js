(() => {
  'use strict';

  // File tabs: a note with a `file` field holds one plain string and is written back only on request.
  const name = path => path.split(/[\\/]/).pop();
  // Files that are JSON inside, whatever they are called. Variants with comments or one value per line stay text.
  const isJson = path => /\.(json|geojson|topojson|jsonld|webmanifest|har|ipynb)$/i.test(path);
  const label = n => (n.file.dirty ? '• ' : '') + name(n.file.path);

  const fileNote = (data, base) => ({
    ...base,
    blocks: [data.text],
    focus: false,
    file: { path: data.path, encoding: data.encoding, eol: data.eol, stamp: data.stamp, dirty: false },
  });

  const isPlain = n =>
    n.blocks.length === 1 &&
    typeof n.blocks[0] === 'string' &&
    !n.marks?.some(runs => runs?.length) &&
    !n.kinds?.some(Boolean);

  // What gets written. A file goes back exactly as it is. A note's copy drops custom emoji, which are private
  // characters that mean nothing outside Yad, and media, which has no text form.
  const exportText = n => {
    if (n.file) return n.blocks[0];

    return n.blocks
      .map(b => (typeof b === 'string' ? b : (b.table?.map(row => row.join('\t')).join('\n') ?? b.json ?? null)))
      .filter(text => text !== null)
      .join('\n')
      .replace(/[\uE000-\uE3FF]/g, '');
  };

  const api = { name, isJson, label, fileNote, isPlain, exportText };

  if (typeof document === 'undefined') {
    module.exports = api;
    return;
  }

  // Android reaches documents through its own side.
  const call = (command, args) => (window.yadDroid ? window.yadDroid.call(command, args) : invoke(command, args));

  const newEol = navigator.platform.startsWith('Win') ? 'crlf' : 'lf';

  // Stands in for a JSON block, so the viewer edits the file's text directly.
  const viewers = new WeakMap();

  function viewer(n) {
    if (!viewers.has(n)) {
      viewers.set(n, {
        get json() {
          return n.blocks[0];
        },
        set json(text) {
          n.blocks[0] = text;
        },
      });
    }

    return viewers.get(n);
  }

  function fail(error, path) {
    const known = ['big', 'encoding', 'binary', 'missing', 'readonly'];
    const reason = known.includes(String(error)) ? String(error) : 'other';

    alert(tr('file.err.' + reason, { name: name(path), error: String(error) }));
  }

  function edited(n) {
    n.file.dirty = true;
    n.updated = Date.now();
    tabs();
    save();
  }

  const focused = n => () => {
    const was = state.current;
    claim(n);

    if (state.current !== was) {
      tabs();
      tools();
      save();
    }
  };

  function render(article, n, isCurrent) {
    if (isJson(n.file.path)) {
      const view = window.yadJson.render(viewer(n), {
        focused: () => {
          focused(n)();
          active = null;
        },
        changed: () => edited(n),
        leave: () => false,
        full: true,
      });

      article.classList.add('viewer');
      article.append(view.element);
      view.grow();
      if (isCurrent) view.enter(1);
      return;
    }

    const field = document.createElement('textarea');
    article.append(field);
    field.className = 'filetext';
    field.dir = n.dir;
    field.value = n.blocks[0];
    field.spellcheck = false;
    field.rows = 1;
    fit(field);

    field.onfocus = () => {
      focused(n)();
      active = field;
    };

    field.oninput = () => {
      n.blocks[0] = field.value;
      fit(field);
      edited(n);
    };

    field.onclick = field.onkeyup = () => {
      n.cursor = [0, field.selectionEnd];
    };

    field.onkeydown = e => {
      if (e.key !== 'Tab' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;

      e.preventDefault();
      document.execCommand('insertText', false, '\t');
    };

    field.setSelectionRange(n.cursor[1], n.cursor[1]);

    if (isCurrent) {
      active = field;
      field.focus({ preventScroll: true });
    }
  }

  // An untouched new note makes way for the first file, as an empty Notepad window would.
  function dropBlank() {
    const n = note();

    if (!n || n.file || !isPlain(n) || n.blocks[0] || n.chat?.length) return;

    delete state.notes[n.id];
    state.tabs.splice(state.current, 1);
    state.other = null;
    state.current = Math.max(0, state.current - 1);
  }

  async function openPath(path) {
    const open = Object.values(state.notes).find(n => n.file?.path === path);

    if (open?.file.dirty) return openNote(open.id);

    let data;

    try {
      data = await call('read_file', { path });
    } catch (error) {
      return fail(error, path);
    }

    if (open) {
      Object.assign(open, fileNote(data, open), { cursor: [0, 0] });
      window.yadHistory.forget(open.id);
      return openNote(open.id);
    }

    dropBlank();

    const id = crypto.randomUUID();
    state.notes[id] = fileNote(data, { ...blank(), id });
    openNote(id);
  }

  async function openPaths(paths) {
    for (const path of paths) await openPath(path);
  }

  const pickOpen = async () => openPaths(await call('pick_open'));

  async function write(n, path, stamp) {
    const text = exportText(n);
    const { encoding = 'utf-8', eol = newEol } = n.file ?? {};
    const args = { path, text, encoding, eol, stamp };

    try {
      return { text, encoding, eol, stamp: await call('write_file', args) };
    } catch (error) {
      if (error === 'changed' && confirm(tr('file.changed', { name: name(path) }))) return write(n, path, null);
      if (error !== 'changed') fail(error, path);

      return null;
    }
  }

  // True once the content is on disk.
  async function saveNote(n, asNew) {
    let path = n.file?.path;
    let stamp = n.file?.stamp ?? null;

    if (!path || asNew) {
      const suggested = path ? name(path) : title(n).replace(/[\\/:*?"<>|]/g, ' ') + '.txt';
      path = await call('pick_save', { name: suggested });
      stamp = null;

      if (!path) return false;
    }

    const done = await write(n, path, stamp);
    if (!done) return false;

    // A note with styles, tables or media keeps them; the file is only a text copy of it.
    if (!n.file && !isPlain(n)) return true;

    // Typing may have gone on while the file was being written.
    const dirty = exportText(n) !== done.text;
    const becameFile = n.file?.path !== path;

    n.file = { path, encoding: done.encoding, eol: done.eol, stamp: done.stamp, dirty };
    delete n.marks;
    delete n.kinds;

    if (becameFile) draw();
    else {
      tabs();
      save();
    }

    return !dirty;
  }

  const saveCurrent = asNew => saveNote(note(), asNew);

  // Save, don't save or cancel, as Notepad asks. A clean file closes without a question.
  function askSave(n) {
    const dialog = document.getElementById('closeask');
    document.getElementById('closetext').textContent = tr('file.close.ask', { name: name(n.file.path) });
    dialog.returnValue = '';
    dialog.showModal();

    return new Promise(done => dialog.addEventListener('close', () => done(dialog.returnValue), { once: true }));
  }

  // Answers at once for a clean file, otherwise once the person has chosen.
  function mayClose(n) {
    if (!n.file.dirty) return true;

    if (document.getElementById('closeask').open) return false;

    return askSave(n).then(choice => (choice === 'save' ? saveNote(n, false) : choice === 'discard'));
  }

  // Clean file tabs show what is on disk now; a missing file keeps its text and counts as unsaved.
  async function refresh() {
    let changed = false;

    for (const n of Object.values(state.notes)) {
      if (!n.file || n.file.dirty) continue;

      try {
        const data = await call('read_file', { path: n.file.path });

        if (data.stamp === n.file.stamp) continue;

        Object.assign(n, fileNote(data, n), { cursor: [0, 0] });
        window.yadHistory.forget(n.id);
      } catch {
        n.file.dirty = true;
      }

      changed = true;
    }

    if (changed) draw();
  }

  const launched = async () => openPaths(await call('launch_files'));

  async function init() {
    document.getElementById('openfile').onclick = pickOpen;
    document.getElementById('savefile').onclick = () => saveCurrent(false);
    const share = document.getElementById('sharenote');
    share.hidden = !window.yadDroid;
    share.onclick = () => window.yadDroid.share(exportText(note()));
    document.getElementById('defaultapp').onclick = () => invoke('open_default_apps');

    await window.__TAURI__.event?.listen('open-files', launched);
    await refresh();
    await launched();
  }

  document.addEventListener(
    'keydown',
    e => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || document.querySelector('dialog[open]')) return;

      if (e.code === 'KeyS') saveCurrent(e.shiftKey);
      else if (e.code === 'KeyO' && !e.shiftKey) pickOpen();
      else return;

      e.preventDefault();
    },
    true,
  );

  window.yadFiles = Object.assign(api, { render, mayClose, init, launched });
})();
