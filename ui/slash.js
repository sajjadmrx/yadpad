(() => {
  'use strict';

  // Type "/" to insert a date, a writing block or one of your own snippets.

  // The "/word" right before the caret, or null. It has to start a line or follow a space.
  function query(text, caret) {
    const found = /(?:^|\s)\/([\p{L}\p{M}\p{N}_‌-]{0,30})$/u.exec(text.slice(0, caret));

    return found ? { from: caret - found[1].length - 1, word: found[1] } : null;
  }

  const two = n => String(n).padStart(2, '0');

  function numericJalali(date, lang) {
    const parts = new Intl.DateTimeFormat('en-u-ca-persian', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);

    const part = type => parts.find(p => p.type === type).value;
    const text = `${part('year')}/${part('month')}/${part('day')}`;

    return lang === 'fa' ? text.replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]) : text;
  }

  function longJalali(date, lang) {
    const locale = lang === 'fa' ? 'fa-IR-u-ca-persian' : 'en-u-ca-persian';

    const parts = new Intl.DateTimeFormat(locale, {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).formatToParts(date);

    const part = type => parts.find(p => p.type === type).value;
    const rest = `${part('day')} ${part('month')} ${part('year')}`;

    return lang === 'fa' ? `${part('weekday')} ${rest}` : `${part('weekday')}, ${rest}`;
  }

  // The date and time entries for one moment, written for the app's language.
  function hooks(date, lang) {
    const format = (locale, options) => new Intl.DateTimeFormat(locale, options).format(date);
    const gregorian = lang === 'fa' ? 'fa-IR-u-ca-gregory' : lang;
    const long = { year: 'numeric', month: 'long', day: 'numeric' };
    const english = format('en-GB', long);

    return [
      { id: 'jalali', text: numericJalali(date, lang), words: 'date jalali shamsi تاریخ شمسی' },
      { id: 'jalali-long', text: longJalali(date, lang), words: 'date jalali today امروز تاریخ شمسی' },
      {
        id: 'gregory',
        text: `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`,
        words: 'date gregorian miladi تاریخ میلادی',
      },
      { id: 'gregory-long', text: format(gregorian, long), words: 'date gregorian miladi تاریخ میلادی' },
      { id: 'both', text: `${longJalali(date, lang)} (${english})`, words: 'date both تاریخ هر دو' },
      { id: 'time', text: `${two(date.getHours())}:${two(date.getMinutes())}`, words: 'time now ساعت زمان' },
      { id: 'weekday', text: format(lang, { weekday: 'long' }), words: 'day weekday روز هفته چندشنبه' },
    ];
  }

  const fold = text => String(text).toLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[‌ _-]/g, '');

  // Items whose name or words hold what was typed; a word that starts with it comes first.
  function match(items, word) {
    const wanted = fold(word);

    const rank = item => {
      const all = [item.name, ...item.words.split(' ')].map(fold);

      if (!wanted || all.some(w => w.startsWith(wanted))) return 0;

      return all.some(w => w.includes(wanted)) ? 1 : 2;
    };

    return items
      .map(item => ({ item, rank: rank(item) }))
      .filter(found => found.rank < 2)
      .sort((a, b) => a.rank - b.rank)
      .map(found => found.item);
  }

  const api = { query, hooks, match };

  if (typeof document === 'undefined') {
    module.exports = api;
    return;
  }

  const BLOCKS = [
    { id: 'todo', key: 'blk.todo', words: 'checklist todo task چک‌لیست کار' },
    { id: 'bullet', key: 'blk.bullet', words: 'bullet list فهرست لیست' },
    { id: 'number', key: 'blk.number', words: 'number list شماره' },
    { id: 'h1', key: 'blk.h1', words: 'heading title عنوان تیتر' },
    { id: 'h2', key: 'blk.h2', words: 'subheading زیرعنوان' },
    { id: 'quote', key: 'blk.quote', words: 'quote نقل قول' },
    { id: 'table', key: 'blk.table', words: 'table جدول' },
    { id: 'divider', key: 'slash.divider', words: 'divider line separator خط جداکننده', text: '———\n' },
  ];

  const pop = document.createElement('div');
  pop.id = 'slashpop';
  pop.setAttribute('role', 'listbox');
  pop.hidden = true;
  document.body.append(pop);

  let range = null;
  let items = [];
  let at = 0;

  function close() {
    pop.hidden = true;
    range = null;
  }

  const AI = [
    { id: 'fix', key: 'act.fix', words: 'fix' },
    { id: 'rewrite', key: 'act.rewrite', words: 'rewrite' },
    { id: 'shorter', key: 'act.shorter', words: 'shorter' },
    { id: 'translate', key: 'act.translate', words: 'translate' },
    { id: 'continue', key: 'act.continue', words: 'continue' },
    { id: 'summary', key: 'act.summary', words: 'summary خلاصه', notes: true },
    { id: 'ai', key: 'slash.ai', words: 'ai ask هوش' },
  ];

  // Everything that can go here. Blocks need a text block of a note: not a file, not a table cell.
  function offered(t) {
    const snippets = (state.snippets || [])
      .filter(s => s.name && s.text)
      .map(s => ({ name: s.name, words: 'snippet متن آماده', text: s.text }));

    const dates = hooks(new Date(), yadLang).map(h => ({ ...h, name: tr('slash.' + h.id) }));

    const blocks = t.closest('.writing-block') ? BLOCKS.map(b => ({ ...b, name: tr(b.key), block: !b.text })) : [];

    // Table cells take text only.
    const ai =
      t.matches('.filetext') || t.closest('.writing-block')
        ? AI.filter(a => !a.notes || t.closest('.writing-block')).map(a => ({ ...a, name: tr(a.key), ai: a.id }))
        : [];

    const post = { name: tr('post.title'), words: 'post tweet thread x توییت رشته پست', post: true };

    const remind = t.closest('.writing-block')
      ? [{ name: tr('remind.title'), words: 'remind reminder alarm یادآور یادآوری', remind: true }]
      : [];

    return [...snippets, ...dates, ...remind, ...ai, post, ...blocks];
  }

  // Where the caret is on screen, measured on a copy of the text before it.
  function caretRect(t) {
    const style = getComputedStyle(t);
    const copy = document.createElement('div');
    const mark = document.createElement('span');
    copy.className = 'slashmeasure';
    copy.dir = t.dir;

    for (const key of ['font', 'letterSpacing', 'lineHeight', 'textAlign', 'padding', 'unicodeBidi'])
      copy.style[key] = style[key];

    copy.style.width = t.offsetWidth + 'px';
    mark.textContent = '​';
    copy.append(t.value.slice(0, t.selectionStart), mark);
    document.body.append(copy);

    const from = copy.getBoundingClientRect();
    const spot = mark.getBoundingClientRect();
    const field = t.getBoundingClientRect();
    copy.remove();

    return {
      x: field.left + spot.left - from.left,
      top: field.top + spot.top - from.top,
      bottom: field.top + spot.bottom - from.top,
    };
  }

  function draw() {
    pop.replaceChildren(
      ...items.map((item, i) => {
        const row = document.createElement('button');
        const name = document.createElement('bdi');
        const preview = document.createElement('small');
        row.type = 'button';
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', String(i === at));
        name.textContent = item.name;
        preview.dir = 'auto';

        preview.textContent = item.ai
          ? 'AI'
          : item.block || item.post || item.remind
            ? ''
            : String(item.text).replace(/\n/g, ' ').slice(0, 40);

        row.append(name, preview);
        row.onmousedown = e => e.preventDefault();
        row.onclick = () => accept(item);

        return row;
      }),
    );

    pop.children[at]?.scrollIntoView({ block: 'nearest' });
  }

  function open(t) {
    const found = t.selectionStart === t.selectionEnd ? query(t.value, t.selectionStart) : null;

    // In a file a bare slash is ordinary text, so the list waits for a letter.
    if (!found || (!found.word && t.matches('.filetext'))) return close();

    items = match(offered(t), found.word);

    if (!items.length) return close();

    at = 0;
    range = { t, from: found.from, to: t.selectionStart };
    pop.dir = document.documentElement.dir;
    pop.hidden = false;
    draw();

    const caret = caretRect(t);
    const width = pop.offsetWidth;
    const height = pop.offsetHeight;
    const left = pop.dir === 'rtl' ? caret.x - width : caret.x;
    const below = caret.bottom + 8 + height < innerHeight;
    pop.style.left = Math.max(8, Math.min(innerWidth - width - 8, left)) + 'px';
    pop.style.top = (below ? caret.bottom + 8 : Math.max(8, caret.top - height - 8)) + 'px';
  }

  // Goes through the same path as typing, so it is saved and can be undone.
  function replace(t, from, to, text) {
    t.focus({ preventScroll: true });
    t.setSelectionRange(from, to);

    if (document.execCommand(text ? 'insertText' : 'delete', false, text)) return;

    t.setRangeText(text, from, to, 'end');
    t.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function accept(item) {
    if (!range) return;

    const { t, from, to } = range;
    close();

    if (item.post) {
      replace(t, t.value[from - 1] === ' ' ? from - 1 : from, to, '');
      window.yadPost.open();

      return;
    }

    if (item.remind) {
      const own = note();
      replace(t, t.value[from - 1] === ' ' ? from - 1 : from, to, '');
      window.yadRemind.open(own);

      return;
    }

    if (item.ai) {
      // Take the command out, with the space before it.
      replace(t, t.value[from - 1] === ' ' ? from - 1 : from, to, '');
      window.yadAI.quick(t, item.ai);

      return;
    }

    replace(t, from, to, item.block ? '' : item.text);

    if (item.block) applyBlock(item.id);
  }

  function keys(e) {
    if (pop.hidden || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      at = (at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length;
      draw();
    } else if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') accept(items[at]);
    else if (e.key === 'Escape') close();
    else return;

    e.preventDefault();
    e.stopImmediatePropagation();
  }

  window.addEventListener('keydown', keys, true);

  document.querySelector('main').addEventListener('input', e => {
    // Pasted or restored text does not open the list.
    const typed = /^(insert(Composition)?Text|deleteContent)/.test(e.inputType || '');

    if (typed && e.target.matches('textarea') && e.target.isConnected) open(e.target);
    else close();
  });

  document.addEventListener('pointerdown', e => {
    if (!pop.contains(e.target)) close();
  });

  document.addEventListener('focusout', e => {
    if (e.target === range?.t) close();
  });

  document.addEventListener('scroll', e => e.target !== pop && close(), true);

  window.yadSlash = Object.assign(api, { close });
})();
