(() => {
  'use strict';

  // The settings page for your own snippets, inserted by typing "/" and part of the name.
  const el = id => document.getElementById(id);

  function field(tag, className, value, label) {
    const input = document.createElement(tag);
    input.className = className;
    input.value = value;
    input.dir = 'auto';
    input.setAttribute('aria-label', tr(label));

    return input;
  }

  function row(snippet) {
    const box = document.createElement('div');
    const name = field('input', 'snipname', snippet.name, 'snippet.name');
    const text = field('textarea', 'sniptext', snippet.text, 'snippet.text');
    const remove = document.createElement('button');
    box.className = 'snippet';
    name.maxLength = 40;
    text.maxLength = 4000;
    text.rows = 2;
    name.placeholder = tr('snippet.name');
    text.placeholder = tr('snippet.text');
    remove.type = 'button';
    remove.textContent = tr('item.remove');

    name.oninput = () => {
      snippet.name = name.value.trim();
      save();
    };

    text.oninput = () => {
      snippet.text = text.value;
      save();
    };

    remove.onclick = () => {
      state.snippets.splice(state.snippets.indexOf(snippet), 1);
      save();
      paint();
    };

    box.append(name, remove, text);

    return box;
  }

  function paint() {
    state.snippets ??= [];
    el('snippetlist').replaceChildren(...state.snippets.map(row));
  }

  el('snippetadd').onclick = () => {
    state.snippets ??= [];
    state.snippets.push({ name: '', text: '' });
    paint();
    el('snippetlist').lastElementChild.querySelector('input').focus();
  };

  window.yadSnippets = { paint };
})();
