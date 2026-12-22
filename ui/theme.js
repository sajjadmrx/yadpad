(() => {
  'use strict';

  const THEMES = ['dark', 'light', 'snow', 'batman', 'github'];
  const REMEMBERED = 'yad-theme';

  const resolve = id => (THEMES.includes(id) ? id : THEMES[0]);

  if (typeof document === 'undefined') {
    module.exports = { THEMES, resolve };
    return;
  }

  function apply(id) {
    const theme = resolve(id);

    document.documentElement.dataset.theme = theme;
    localStorage.setItem(REMEMBERED, theme);
  }

  // One button per theme, each showing its own colours.
  function picker(box, current, choose) {
    box.replaceChildren();

    for (const id of THEMES) {
      const button = document.createElement('button');
      const swatch = document.createElement('span');
      const on = id === resolve(current);

      button.type = 'button';
      button.classList.toggle('on', on);
      button.setAttribute('aria-pressed', String(on));
      button.onclick = () => choose(id);
      swatch.className = 'swatch';
      swatch.dataset.theme = id;
      button.append(swatch, tr('theme.' + id));
      box.append(button);
    }
  }

  window.yadTheme = { THEMES, resolve, apply, picker };

  // The last theme is applied before the notes load, so the window does not flash dark first.
  apply(localStorage.getItem(REMEMBERED));
})();
