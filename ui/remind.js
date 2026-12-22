(() => {
  'use strict';

  // Reminders: the times to choose from, the picker, the bell, and what is handed to the system.
  const DAY = 86400000;
  const calendar = lang => (lang === 'fa' ? 'persian' : 'gregory');
  const locale = lang => `${lang === 'fa' ? 'fa-IR' : lang}-u-ca-${calendar(lang)}`;
  const minute = date => Math.floor(date.getTime() / 60000) * 60000;

  // Noon is never skipped by a clock change.
  const noonOf = (date, days = 0) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 12);
  const clock = (date, days, hour) => noonOf(date, days).setHours(hour, 0, 0, 0);

  function presets(now) {
    return [
      { id: 'hour', at: minute(now) + 3600000 },
      ...(now.getHours() < 19 ? [{ id: 'tonight', at: clock(now, 0, 20) }] : []),
      { id: 'tomorrow', at: clock(now, 1, 9) },
    ];
  }

  const FIVE = 300000;

  // A time to start from: a few minutes ahead, on a round number, and still today.
  const soon = now => Math.min(Math.ceil((now.getTime() + FIVE) / FIVE) * FIVE, noonOf(now).setHours(23, 59, 0, 0));

  // The moment a day and a time stand for. A time that has passed today means tomorrow, as on an alarm clock.
  function moment(day, hours, minutes, now) {
    const at = noonOf(day).setHours(hours, minutes, 0, 0);
    const today = noonOf(day).getTime() === noonOf(now).getTime();

    return today && at <= now.getTime() ? noonOf(now, 1).setHours(hours, minutes, 0, 0) : at;
  }

  function dayOf(date, lang) {
    const parts = new Intl.DateTimeFormat(`en-u-ca-${calendar(lang)}`, { day: 'numeric' }).formatToParts(date);

    return Number(parts.find(part => part.type === 'day').value);
  }

  const first = (date, lang) => noonOf(date, 1 - dayOf(date, lang));

  // A day inside the month before or after.
  function shift(date, lang, by) {
    const start = first(date, lang);

    return by > 0 ? first(noonOf(start, 32), lang) : first(noonOf(start, -1), lang);
  }

  // One page of the calendar. `week` is the first day of the week, 0 for Sunday.
  function month(date, lang, week) {
    const start = first(date, lang);
    const days = [start];

    while (dayOf(noonOf(start, days.length), lang) !== 1) days.push(noonOf(start, days.length));

    const part = options => new Intl.DateTimeFormat(locale(lang), options).format(start);

    return {
      days,
      lead: (start.getDay() - week + 7) % 7,
      // Browsers put the Persian year before the month.
      title:
        lang === 'fa'
          ? `${part({ month: 'long' })} ${part({ year: 'numeric' }).replace(/[^۰-۹]/g, '')}`
          : part({ month: 'long', year: 'numeric' }),
    };
  }

  const timeOf = (at, lang) => new Intl.DateTimeFormat(locale(lang), { hour: 'numeric', minute: '2-digit' }).format(at);

  // The first written line, without the app's own emoji, which other programs cannot draw.
  function name(note) {
    const text = note.blocks.filter(block => typeof block === 'string').join('\n');

    const line = text
      .replace(/[\uE000-\uE3FF]/g, '')
      .split('\n')
      .map(part => part.trim())
      .find(Boolean);

    return line && line.length > 80 ? `${line.slice(0, 79)}…` : line || '';
  }

  function when(at, now, lang) {
    const date = new Date(at);
    const days = Math.round((noonOf(date) - noonOf(now)) / DAY);
    const far = date.getFullYear() !== now.getFullYear() && days > 180;

    const day =
      Math.abs(days) < 2
        ? new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(days, 'day')
        : new Intl.DateTimeFormat(locale(lang), {
            day: 'numeric',
            month: 'long',
            ...(far ? { year: 'numeric' } : {}),
          }).format(date);

    return `${day} ${timeOf(at, lang)}`;
  }

  const live = note => note.remind && !note.deletedAt && !note.file;

  const wanted = (notes, title) =>
    Object.values(notes)
      .filter(live)
      .map(note => ({ id: note.id, title: title(note), at: note.remind }));

  const due = (notes, now) =>
    Object.values(notes)
      .filter(note => live(note) && note.remind <= now)
      .sort((a, b) => a.remind - b.remind);

  // Events say what the reminder was, so one that was moved in the meantime is left alone.
  function apply(notes, events) {
    let changed = false;

    for (const { id, was, at } of events) {
      const note = notes[id];

      if (!note || (note.remind || 0) !== was) continue;

      if (at) note.remind = at;
      else delete note.remind;

      changed = true;
    }

    return changed;
  }

  const api = { presets, soon, moment, month, shift, when, name, wanted, due, apply };

  if (typeof document === 'undefined') {
    module.exports = api;
    return;
  }

  const el = id => document.getElementById(id);
  const call = (command, args) => (window.yadDroid ? window.yadDroid.call(command, args) : invoke(command, args));
  const written = at => when(at, new Date(), yadLang);
  const words = () => ({ heading: tr('remind.heading'), snooze: tr('remind.snooze'), done: tr('remind.done') });
  const titled = note => name(note) || tr('untitled');
  const shown = new Set();
  let target = null;
  let page = null;
  let day = null;
  let sent = '';
  let timer = 0;
  let hiding = 0;

  function make(tag, cls, text) {
    const element = document.createElement(tag);

    if (tag === 'button') element.type = 'button';
    if (cls) element.className = cls;
    if (text) element.textContent = text;

    return element;
  }

  // The system gets the whole list, but only when it differs from the last one.
  async function sync() {
    clearTimeout(timer);

    if (pull()) refresh();

    const items = wanted(state.notes, titled);
    const next = JSON.stringify([items, words()]);

    if (next === sent) return;

    sent = next;

    try {
      await call('remind_sync', { items, words: words() });
    } catch (error) {
      sent = '';
      say(tr('remind.failed', { error: String(error) }));
    }
  }

  function changed() {
    clearTimeout(timer);
    timer = setTimeout(sync, 800);
  }

  // What the phone did with reminders while the page was asleep.
  const pull = () => apply(state.notes, window.yadDroid?.reminded() || []);

  function refresh() {
    paint();
    window.yadLibrary?.relocalize();
    q.push(JSON.stringify(state));
  }

  // The bell of the open note.
  function paint() {
    const now = note();
    const on = Boolean(now && live(now));
    const text = on ? `${tr('remind.title')}  ${written(now.remind)}` : tr('remind.title');

    for (const id of ['remind', 'remindmenu']) {
      const button = el(id);
      button.hidden = Boolean(now?.file);
      button.classList.toggle('on', on);
    }

    el('remind').title = text;
    el('remind').setAttribute('aria-label', text);
    el('remindmenu').querySelector('kbd').textContent = on ? written(now.remind) : '';
  }

  // A modal dialog covers the page, so the bar has to be inside the one on top.
  const host = () => [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body;

  // One line at the bottom of the window, with what can be done about it. `stay` keeps it until it is
  // answered: the id of the due note, or true.
  function say(text, actions = [], stay = '') {
    const bar = el('notice');
    const line = make('p', '', text);
    line.dir = 'auto';
    clearTimeout(hiding);

    bar.replaceChildren(
      line,
      ...actions.map(([label, run]) => {
        const button = make('button', '', label);

        button.onclick = () => {
          bar.hidden = true;
          run();
        };

        return button;
      }),
    );

    bar.dataset.stay = String(stay);
    host().append(bar);
    bar.hidden = false;
    hiding = stay ? 0 : setTimeout(() => (bar.hidden = true), 7000);
  }

  function clear(note) {
    delete note.remind;
    shown.delete(note.id);
    refresh();
    sync();
  }

  async function set(note, at) {
    note.remind = at;
    shown.delete(note.id);
    el('reminder').close();
    refresh();

    const phone = window.yadDroid;
    const allowed = phone ? await phone.allowReminders() : true;
    await sync();

    if (!allowed) {
      say(tr('remind.blocked'), [[tr('remind.allow'), () => phone.notificationSettings()]], true);

      return;
    }

    say(
      tr('remind.set', { when: written(at) }),
      phone
        ? [[tr('remind.calendar'), () => phone.addToCalendar(titled(note), at) || say(tr('remind.nocalendar'))]]
        : [[tr('remind.undo'), () => clear(note)]],
    );
  }

  // Due reminders wait in the bar until they are opened or put away.
  function tick() {
    if (pull()) refresh();

    const bar = el('notice');
    const waiting = due(state.notes, Date.now());
    const [next] = waiting;

    // The one it shows was opened, moved or deleted somewhere else.
    if (state.notes[bar.dataset.stay] && !waiting.some(note => note.id === bar.dataset.stay)) bar.hidden = true;

    // The phone shows its own notification.
    if (!next || window.yadDroid || (!bar.hidden && bar.parentElement === host() && bar.dataset.stay)) return;

    if (!shown.has(next.id)) {
      shown.add(next.id);
      call('remind_show', { title: titled(next), words: words() }).catch(() => {});
    }

    say(
      `${tr('remind.heading')}: ${titled(next)}`,
      [
        [tr('lib.open'), () => reveal(next.id)],
        [tr('remind.snooze'), () => later(next)],
        [tr('remind.done'), () => settle(next)],
      ],
      next.id,
    );
  }

  function settle(note) {
    clear(note);
    tick();
  }

  function later(note) {
    note.remind = minute(new Date()) + 600000;
    shown.delete(note.id);
    refresh();
    sync();
    tick();
  }

  // From a notification or the bar: the note opens and the reminder is over.
  function reveal(id) {
    const note = state.notes[id];

    if (!note || note.deletedAt) return;

    if (note.remind <= Date.now()) clear(note);

    for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();

    openNote(id);
    paint();
    tick();
  }

  async function tapped() {
    for (const id of await call('remind_tapped')) reveal(id);
  }

  const weekStart = () =>
    ['fa', 'ar'].includes(yadLang) ? 6 : (new Intl.Locale(yadLang).getWeekInfo?.().firstDay ?? 1) % 7;

  const chosen = () => {
    const [hours, minutes] = el('remindtime').value.split(':').map(Number);

    return hours >= 0 && minutes >= 0 ? moment(day, hours, minutes, new Date()) : 0;
  };

  function showTime(at) {
    const date = new Date(at);
    const two = n => String(n).padStart(2, '0');
    el('remindtime').value = `${two(date.getHours())}:${two(date.getMinutes())}`;
  }

  function drawSet() {
    const at = chosen();
    const missing = at <= Date.now();
    el('remindset').disabled = missing;
    el('remindset').textContent = missing ? tr('remind.past') : tr('remind.at', { when: written(at) });
  }

  function drawDays() {
    const week = weekStart();
    const { days, lead, title } = month(page, yadLang, week);
    const today = noonOf(new Date());
    const narrow = new Intl.DateTimeFormat(yadLang, { weekday: 'narrow' });
    const lit = noonOf(new Date(chosen() || day)).getTime();
    const long = new Intl.DateTimeFormat(locale(yadLang), { weekday: 'long', day: 'numeric', month: 'long' });

    el('remindmonth').textContent = title;
    el('remindprev').disabled = days[0] <= today;

    el('reminddays').replaceChildren(
      // 1 January 2023 was a Sunday.
      ...Array.from({ length: 7 }, (_, i) => make('span', '', narrow.format(new Date(2023, 0, 1 + week + i)))),
      ...days.map((date, i) => {
        const button = make('button', '', yadNumber(i + 1));
        const on = date.getTime() === lit;
        button.disabled = date < today;
        button.classList.toggle('today', date.getTime() === today.getTime());
        button.setAttribute('aria-pressed', String(on));
        button.setAttribute('aria-label', long.format(date));

        if (!i) button.style.gridColumnStart = lead + 1;

        button.onclick = () => {
          day = date;

          // Today was tapped, so a time that has passed gives way instead of the day.
          if (chosen() && noonOf(new Date(chosen())).getTime() !== date.getTime()) showTime(soon(new Date()));

          drawDays();
          el('reminddays').querySelector('[aria-pressed=true]').focus();
        };

        return button;
      }),
    );

    drawSet();
  }

  function turn(by) {
    page = shift(page, yadLang, by);
    drawDays();
  }

  function open(note) {
    if (!note || note.file) return;

    const now = new Date();
    const at = live(note) && note.remind > now ? new Date(note.remind) : new Date(soon(now));

    target = note;
    day = noonOf(at);
    page = day;
    showTime(at);
    el('remindnow').hidden = !live(note);
    el('remindwhen').textContent = live(note) ? written(note.remind) : '';

    el('remindquick').replaceChildren(
      ...presets(now).map(preset => {
        const button = make('button');
        const time = make('small', '', timeOf(preset.at, yadLang));
        button.append(make('span', '', tr('remind.' + preset.id)), time);
        button.onclick = () => set(target, preset.at);

        return button;
      }),
    );

    drawDays();
    el('reminder').showModal();
  }

  el('remind').onmousedown = e => e.preventDefault();
  el('remind').onclick = () => open(note());
  el('remindmenu').onclick = () => open(note());
  el('remindprev').onclick = () => turn(-1);
  el('remindnext').onclick = () => turn(1);

  el('remindtime').oninput = () => {
    // The calendar follows when the time moves the day, also into the next month.
    page = noonOf(new Date(chosen() || day));
    drawDays();
  };

  el('remindset').onclick = () => set(target, chosen());
  el('remindclose').onclick = () => el('reminder').close();

  el('remindoff').onclick = () => {
    el('reminder').close();
    clear(target);
  };

  el('reminder').onclick = e => {
    if (e.target === el('reminder')) el('reminder').close();
  };

  el('reminder').onclose = () => resumeEditing();

  async function init() {
    await window.__TAURI__.event?.listen('remind-tapped', tapped);
    await sync();
    await tapped();
    tick();
    paint();
    setInterval(tick, 10000);

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) tick();
    });
  }

  window.yadRemind = Object.assign(api, { init, open, changed, paint, tapped, written, live });
})();
