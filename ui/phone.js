(() => {
  'use strict';

  // What a phone needs that a style sheet cannot do: the flag, the keyboard's height and the back button.
  const root = document.documentElement;
  const media = window.matchMedia('(max-width: 640px), (pointer: coarse) and (max-width: 1000px)');

  const api = {
    get on() {
      return media.matches;
    },
  };

  window.yadPhone = api;

  // The room left above the on-screen keyboard.
  function measure() {
    const view = window.visualViewport;
    root.classList.toggle('phone', media.matches);
    root.style.setProperty('--view', `${Math.round(view ? view.height : innerHeight)}px`);
  }

  measure();
  media.addEventListener('change', measure);
  window.visualViewport?.addEventListener('resize', measure);

  const $ = id => document.getElementById(id);

  // Popups that close on Escape are told the same way.
  const escape = target => target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

  // What "back" closes, the one on top first.
  function layers() {
    // The list of notes is the home screen, so it is not one of the things to close.
    const found = [...document.querySelectorAll('dialog[open]:not(#list)')].map(dialog => () => dialog.close());

    for (const id of ['slashpop', 'emojisug']) {
      if ($(id) && !$(id).hidden) found.push(() => escape(document.activeElement));
    }

    const card = document.querySelector('.aicard');

    if (card) found.push(() => escape(card));

    if ($('emojipop') && !$('emojipop').hidden) found.push(() => $('emoji').click());

    if (document.querySelector('.popmenu.open')) found.push(() => document.body.click());

    if (!$('findbar').hidden) found.push(() => $('findclose').click());

    if (!document.querySelector('aside').hidden) found.push(() => $('chat').click());

    return found;
  }

  // Android's back button asks here first. It closes what is open, then goes from a note to the list.
  // False means the list is already showing and there is nothing left to leave but the app.
  api.back = () => {
    const top = layers()[0];

    if (top) {
      top();

      return true;
    }

    if ($('list').open) return Boolean(window.yadLibrary?.back());

    window.yadLibrary?.open();

    return Boolean(window.yadLibrary);
  };
})();
