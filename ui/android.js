(() => {
  'use strict';

  // The Android side of the app: documents, sharing, links and the colour of the system bars.
  const host = window.YadHost;

  if (!host) return;

  document.documentElement.classList.add('droid');

  const waiting = new Map();
  let next = 1;

  const pick = start =>
    new Promise(resolve => {
      const id = next++;
      waiting.set(id, resolve);
      start(id);
    });

  // Errors are thrown as the same words the computer's side uses.
  const unwrap = reply => {
    const { ok, error } = JSON.parse(reply);

    if (error) throw error;

    return ok;
  };

  const commands = {
    pick_open: () => pick(id => host.pickOpen(id)),

    pick_save: async ({ name }) => (await pick(id => host.pickSave(id, name)))[0] ?? null,

    launch_files: async () => {
      // Shared text becomes a note of its own.
      for (const text of JSON.parse(host.sharedTexts())) {
        const id = crypto.randomUUID();
        state.notes[id] = { ...blank(), id, blocks: [text] };
        openNote(id);
      }

      return JSON.parse(host.launched());
    },

    read_file: async ({ path }) => {
      const data = await invoke('decode_file', { data: unwrap(host.read(path)) });

      return { ...data, path };
    },

    write_file: async ({ path, text, encoding, eol, stamp }) => {
      const current = stamp ? unwrap(host.read(path)) : '';
      const file = await invoke('encode_file', { text, encoding, eol, current, expected: stamp });

      unwrap(host.write(path, file.data));

      return file.stamp;
    },
  };

  commands.remind_sync = async ({ items, words }) => host.syncReminders(JSON.stringify(items), JSON.stringify(words));
  commands.remind_tapped = async () => JSON.parse(host.tappedReminders());
  // The phone shows its own notification.
  commands.remind_show = async () => {};

  function colour() {
    const rgb = getComputedStyle(document.body).backgroundColor.match(/\d+/g);

    if (!rgb) return;

    const [r, g, b] = rgb.map(Number);
    const hex = `#${[r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')}`;

    host.bars(hex, r * 0.299 + g * 0.587 + b * 0.114 > 150);
  }

  window.yadDroid = {
    call: (command, args) => (commands[command] ? commands[command](args) : invoke(command, args)),

    done(id, paths) {
      waiting.get(id)?.(paths);
      waiting.delete(id);
    },

    opened() {
      window.yadFiles?.launched();
      window.yadRemind?.tapped();
    },

    reminded: () => JSON.parse(host.reminderEvents()),
    allowReminders: async () => (await pick(id => host.allowReminders(id)))[0],
    notificationSettings: () => host.notificationSettings(),
    addToCalendar: (name, at) => host.addToCalendar(name, String(at)),
    openKeys: service => host.openKeys(service),
    share: text => host.share(text),
  };

  window.addEventListener('DOMContentLoaded', () => {
    colour();
    new MutationObserver(colour).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  });
})();
