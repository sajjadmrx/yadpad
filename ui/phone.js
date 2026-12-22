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
    const found = [...document.querySelectorAll('dialog[open]')].map(dialog => () => dialog.close());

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

  // Android's back button asks here first. False means there was nothing left to close.
  api.back = () => {
    const top = layers()[0];
    top?.();

    return Boolean(top);
  };

  // A full-screen list has no outside to tap, so it needs its own way out.
  window.addEventListener('DOMContentLoaded', () => {
    $('lclose').onclick = () => $('list').close();
  });
})();
