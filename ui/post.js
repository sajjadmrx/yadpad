(() => {
  'use strict';

  // Gets a note ready for a social network: you pick the network, it applies that network's limits.
  const NETWORKS = {
    x: { name: 'X', limit: 280, premium: 25000, thread: true, weighted: true },
    threads: { name: 'Threads', limit: 500, thread: true },
    bluesky: { name: 'Bluesky', limit: 300, thread: true },
    telegram: { name: 'Telegram', limit: 4096, thread: true },
    linkedin: { name: 'LinkedIn', limit: 3000, fold: 210 },
    instagram: { name: 'Instagram', limit: 2200, fold: 125, tags: 5 },
  };

  const segmenter = new Intl.Segmenter();
  const graphemes = text => [...segmenter.segment(text)].map(s => s.segment);

  // X's own weights: Latin, Persian and Arabic letters count 1, most other scripts and emoji 2.
  function weight(char) {
    if (/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(char)) return 2;

    let total = 0;

    for (const c of char) {
      const code = c.codePointAt(0);

      const light =
        code <= 4351 ||
        (code >= 8192 && code <= 8205) ||
        (code >= 8208 && code <= 8223) ||
        (code >= 8242 && code <= 8247);

      total += light ? 1 : 2;
    }

    return total;
  }

  function count(text, network) {
    if (!network.weighted) return graphemes(text).length;

    let links = 0;

    const rest = text.replace(/https?:\/\/\S+/g, () => {
      links++;

      return '';
    });

    return graphemes(rest).reduce((sum, c) => sum + weight(c), links * 23);
  }

  // Smaller and smaller pieces: paragraphs, sentences, words, then single characters.
  const CUTS = [/(?<=\n)/, /(?<=[.!?؟…]\s)/, /(?<=\s)/];

  function pieces(text, network, room, depth = 0) {
    if (count(text.trim(), network) <= room) return [text];

    if (depth === CUTS.length) return graphemes(text);

    return text.split(CUTS[depth]).flatMap(part => pieces(part, network, room, depth + 1));
  }

  function pack(text, network, room) {
    const posts = [];
    let post = '';
    let used = 0;

    for (const piece of pieces(text, network, room)) {
      const size = count(piece, network);

      // The exact count is slow, so it is only taken near the limit. A link cut in pieces can add up to 23.
      if (post && used + size + 23 > room && count((post + piece).trim(), network) > room) {
        posts.push(post.trim());
        post = '';
        used = 0;
      }

      post += piece;
      used += size;
    }

    posts.push(post.trim());

    return posts.filter(Boolean);
  }

  function split(text, network, { number = false, limit = network.limit } = {}) {
    const clean = String(text).replace(/\r/g, '').trim();

    if (!clean) return [];

    if (!network.thread) return [clean];

    // "---" on its own line is a break the writer chose.
    const chosen = clean
      .split(/^\s*---\s*$/m)
      .map(s => s.trim())
      .filter(Boolean);

    let posts = chosen.flatMap(s => pack(s, network, limit));

    if (!number || posts.length < 2) return posts;

    // The "3/12" takes room too, so split again until the total stops growing.
    let total = 0;

    while (posts.length > total) {
      total = posts.length;
      const room = limit - `\n\n${total}/${total}`.length;
      posts = chosen.flatMap(s => pack(s, network, room));
    }

    return posts.map((p, i) => `${p}\n\n${i + 1}/${posts.length}`);
  }

  // Where the part that does not fit starts and ends in what the person typed, or null when it all fits.
  function excess(text, network, limit = network.limit) {
    const body = text.trim();
    const all = graphemes(body);

    if (network.thread || all.length <= limit) return null;

    const from = text.length - text.trimStart().length;

    return { over: all.length - limit, from: from + all.slice(0, limit).join('').length, to: from + body.length };
  }

  const hashtags = text => (String(text).match(/(?<![\p{L}\p{N}_])#[\p{L}\p{M}\p{N}_‌]+/gu) || []).length;

  // The note as plain text, keeping the list markers a reader needs.
  function fromNote(note) {
    let n = 0;

    return (note?.blocks || [])
      .map((block, i) => {
        const kind = note.kinds?.[i];
        n = kind === 'number' ? n + 1 : 0;

        if (block?.table) return block.table.map(row => row.join(' | ')).join('\n');

        const text = typeof block === 'string' ? block : (block?.json ?? '');

        if (kind === 'number') return `${n}. ${text}`;

        return kind === 'bullet' || kind === 'todo' ? `• ${text}` : text;
      })
      .join('\n')
      .replace(/[\uE000-\uE3FF]/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  const api = { NETWORKS, count, split, excess, hashtags, fromNote };

  if (typeof document === 'undefined') {
    module.exports = api;
    return;
  }

  const el = id => document.getElementById(id);
  const REMEMBERED = 'yad-post';
  const copied = new Set();
  let chosen = '';
  let posts = [];
  let railTimer;

  function make(tag, className, text) {
    const node = document.createElement(tag);

    if (className) node.className = className;

    if (text !== undefined) node.textContent = text;

    return node;
  }

  // The network and the account type rarely change, so the next post starts from them.
  function recall() {
    try {
      const saved = JSON.parse(localStorage.getItem(REMEMBERED)) || {};
      chosen = Object.hasOwn(NETWORKS, saved.net) ? saved.net : '';
      el('postnumber').checked = saved.number !== false;
      el('postpremium').checked = saved.premium === true;
    } catch {
      chosen = '';
    }
  }

  function remember() {
    localStorage.setItem(
      REMEMBERED,
      JSON.stringify({ net: chosen, number: el('postnumber').checked, premium: el('postpremium').checked }),
    );
  }

  const limitOf = network => (network.premium && el('postpremium').checked ? network.premium : network.limit);

  const splitFor = network =>
    split(el('postsource').value, network, { number: el('postnumber').checked, limit: limitOf(network) });

  // The same words can appear in two posts, so the place counts too.
  const keyOf = i => `${i}|${posts[i]}`;

  // Links, hashtags and mentions stand out, as they will after posting.
  function inked(text) {
    return text
      .split(/(https?:\/\/\S+|(?<![\p{L}\p{N}_])[#@][\p{L}\p{M}\p{N}_‌]+)/u)
      .map((part, i) => (i % 2 ? make('span', 'postlink', part) : part));
  }

  function words(text, network) {
    const body = make('p');
    body.dir = 'auto';

    if (network.thread) {
      body.append(...inked(text));

      return body;
    }

    const all = graphemes(text);
    const limit = limitOf(network);
    body.append(...inked(all.slice(0, network.fold).join('')));

    // The part a reader sees before "more", what opens after it, and what the network will not take.
    if (all.length > network.fold) {
      const rest = make('span', 'postrest');
      rest.append(...inked(all.slice(network.fold, limit).join('')));
      body.append(make('span', 'postfold', tr('post.fold')), rest);
    }

    if (all.length > limit) body.append(make('span', 'postextra', all.slice(limit).join('')));

    return body;
  }

  async function copy(i) {
    try {
      await navigator.clipboard.writeText(posts[i]);
      copied.add(keyOf(i));
      paint({ fresh: i });

      return true;
    } catch {
      say(tr('post.copyfail'), true);

      return false;
    }
  }

  function card(text, i, network, fresh) {
    const box = make('div', 'postcard');
    const done = copied.has(keyOf(i));
    const limit = limitOf(network);
    const used = count(text, network);
    const foot = make('div', 'postmeta');
    const ring = make('i', 'postring');
    const meter = make('small', '', `${yadNumber(used)} / ${yadNumber(limit)}`);
    const button = make('button', '', tr(done ? 'ai.copied' : 'ai.copy'));
    ring.style.setProperty('--used', Math.min(1, used / limit));
    meter.dir = 'ltr';
    button.type = 'button';
    button.onclick = () => copy(i);
    foot.append(ring, meter, button);
    box.classList.toggle('done', done);
    box.classList.toggle('fresh', fresh === i);
    box.classList.toggle('over', used > limit);
    box.classList.toggle('near', !network.thread && used > limit * 0.9);

    if (posts.length > 1) {
      const mark = make('span', 'postmark', done ? '' : yadNumber(i + 1));

      if (done) decorate(mark, 'check');

      box.append(mark);
    }

    box.append(words(text, network), foot);

    return box;
  }

  function say(text, bad = false) {
    const info = el('postinfo');
    info.classList.toggle('bad', bad);

    if (info.textContent !== text) info.textContent = text;
  }

  const nextPost = () => posts.findIndex((_, i) => !copied.has(keyOf(i)));

  // One button for the next step: copy, copy the next one, or find what has to go.
  function paintGo(network, over) {
    const go = el('postgo');
    const next = nextPost();
    let label = tr(next < 0 ? 'ai.copied' : 'ai.copy');

    if (over) label = tr('post.trim');
    else if (posts.length > 1)
      label = next < 0 ? tr('post.again') : tr('post.next', { n: yadNumber(next + 1), total: yadNumber(posts.length) });

    go.hidden = !network || !posts.length;
    go.firstElementChild.textContent = label;
  }

  function paintInfo(network, over) {
    if (!network || !posts.length) return say('');

    if (over) return say(tr('post.over', { n: yadNumber(over.over) }), true);

    if (posts.length > 1 && copied.size) return say(tr(nextPost() < 0 ? 'post.done' : 'post.paste'));

    if (!network.tags) return say(network.thread ? tr('post.count', { n: yadNumber(posts.length) }) : '');

    const used = hashtags(posts[0]);
    const many = used > network.tags;

    say(tr(many ? 'post.tags.over' : 'post.tags', { n: yadNumber(used), max: yadNumber(network.tags) }), many);
  }

  // Every network says how this text would do there, so the choice is an informed one.
  function paintRail() {
    const text = el('postsource').value;

    for (const row of el('postnets').children) {
      const network = NETWORKS[row.dataset.net];
      const over = excess(text, network, limitOf(network));
      const fit = row.querySelector('small');
      let label = tr('post.fits');

      if (!text.trim()) label = yadNumber(limitOf(network));
      else if (over) label = tr('post.over', { n: yadNumber(over.over) });
      else if (network.thread) label = tr('post.count', { n: yadNumber(splitFor(network).length) });

      fit.textContent = label;
      fit.classList.toggle('over', Boolean(over));
    }
  }

  function paint({ fresh = -1, turn = false, typing = false } = {}) {
    const network = NETWORKS[chosen];
    const list = el('postlist');
    const held = [...list.querySelectorAll('button')].indexOf(document.activeElement);
    const over = network && excess(el('postsource').value, network, limitOf(network));
    posts = network ? splitFor(network) : [];
    el('postname').textContent = network ? network.name : '';

    el('postlead').textContent = network
      ? tr(network.thread ? 'post.kind.thread' : 'post.kind.single', { n: yadNumber(limitOf(network)) })
      : '';

    el('postnumberrow').hidden = !network?.thread;
    el('postpremiumrow').hidden = !network?.premium;
    el('postcut').hidden = !network?.thread;
    list.dataset.net = chosen;
    list.classList.toggle('turn', turn);
    list.classList.toggle('many', posts.length > 1);

    list.replaceChildren(
      ...(posts.length
        ? posts.map((text, i) => card(text, i, network, fresh))
        : [make('p', 'none', tr(network ? 'post.empty' : 'post.pick'))]),
    );

    // The cards are new, so the pressed copy button gets its focus back.
    list.querySelectorAll('button')[held]?.focus({ preventScroll: true });
    paintGo(network, over);
    paintInfo(network, over);
    clearTimeout(railTimer);

    // Six networks to work out: while typing, that waits for a pause.
    if (typing) railTimer = setTimeout(paintRail, 150);
    else paintRail();
  }

  function choose(id) {
    chosen = id;
    copied.clear();
    remember();
    el('postlist').scrollTop = 0;
    paint({ turn: true });
  }

  function row(id) {
    const label = make('label');
    const radio = make('input');
    const text = make('span');
    radio.type = 'radio';
    radio.name = 'postnet';
    radio.checked = id === chosen;
    radio.onchange = () => choose(id);
    label.dataset.net = id;
    text.append(make('b', '', NETWORKS[id].name), make('small'));
    label.append(radio, text);
    decorate(label, `net${id}`);

    // Enter takes the network and moves on to the text.
    radio.onkeydown = e => {
      if (e.key !== 'Enter' || e.ctrlKey || e.metaKey) return;

      e.preventDefault();
      radio.click();
      el('postsource').focus();
    };

    return label;
  }

  // Focusing a text box scrolls to its caret, so the caret goes to the start of the extra part first.
  function selectExtra({ from, to }) {
    const source = el('postsource');
    source.blur();
    source.setSelectionRange(from, from);
    source.focus();
    source.setSelectionRange(from, to);
  }

  async function go() {
    const network = NETWORKS[chosen];

    if (!network || !posts.length) return;

    const over = excess(el('postsource').value, network, limitOf(network));

    if (over) return selectExtra(over);

    const next = nextPost();

    if (next < 0 && posts.length > 1) {
      copied.clear();
      el('postlist').scrollTop = 0;

      return paint();
    }

    if (!(await copy(Math.max(next, 0)))) return;

    // The post after the copied one comes into view.
    el('postlist').children[nextPost()]?.scrollIntoView({ block: 'nearest' });
  }

  // Goes through the same path as typing, so Ctrl+Z takes it back.
  function cut() {
    const source = el('postsource');
    const { selectionEnd: at, value } = source;
    const before = /(^|\n)$/.test(value.slice(0, at)) ? '' : '\n';
    const after = value[at] === '\n' ? '' : '\n';
    source.focus();
    source.setSelectionRange(at, at);
    document.execCommand('insertText', false, `${before}---${after}`);
  }

  // Takes the selected text, or the whole note. Editing here never changes the note.
  function open() {
    const picked = window.maksSelection?.context()?.text;
    const field = document.querySelector('section article .filetext');
    const current = note();
    const source = el('postsource');
    source.value = picked || (current?.file ? (field?.value ?? '') : fromNote(current));
    copied.clear();
    recall();
    el('postnets').replaceChildren(...Object.keys(NETWORKS).map(row));
    paint();
    el('post').showModal();
    source.setSelectionRange(0, 0);
    source.scrollTop = 0;
    el('postlist').scrollTop = 0;

    // The network comes first. With one already chosen and no text, writing is the next step.
    if (chosen && !source.value) source.focus();
    else (el('postnets').querySelector(':checked') || el('postnets').querySelector('input')).focus();
  }

  function option() {
    remember();
    paint();
  }

  el('sharepost').onclick = open;
  el('postclose').onclick = () => el('post').close();
  el('postsource').oninput = () => paint({ typing: true });
  el('postnumber').onchange = option;
  el('postpremium').onchange = option;
  el('postcut').onclick = cut;
  el('postgo').onclick = go;

  el('post').addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || e.isComposing) return;

    e.preventDefault();

    if (!e.repeat) go();
  });

  window.yadPost = Object.assign(api, { open });
})();
