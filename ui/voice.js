(() => {
  'use strict';

  const RATE = 16000;
  const FRAME = 480;
  // Frames are 30 ms. A pause ends a piece; in a long piece, a mere breath does.
  const PAUSE_FRAMES = 17;
  const BREATH_FRAMES = 7;
  const LONG_FRAMES = Math.floor((5 * RATE) / FRAME);
  const LEAD_FRAMES = 10;
  const MIN_SPOKEN_FRAMES = 8;
  // How much new speech is worth another preview.
  const STEP = 0.6 * RATE;
  // A recognition that takes longer than this, in milliseconds, cannot keep a preview current.
  const SLOW = 1500;
  const MAX_FRAMES = Math.floor((12 * RATE) / FRAME);

  const join = frames => {
    const all = new Float32Array(frames.length * FRAME);
    frames.forEach((frame, i) => all.set(frame, i * FRAME));

    return all;
  };

  // Cuts a live microphone stream into pieces at pauses, following the room's noise level.
  function segmenter() {
    let frame = new Float32Array(FRAME);
    let filled = 0;
    let lead = [];
    let speech = [];
    let spoken = 0;
    let quiet = 0;
    let floor = 0.003;
    let peak = 0;
    let loudness = 0;

    function flush() {
      const piece = spoken >= MIN_SPOKEN_FRAMES ? join(speech) : null;
      speech = [];
      spoken = 0;
      quiet = 0;
      peak = 0;

      return piece;
    }

    function take(current) {
      const level = Math.sqrt(current.reduce((sum, v) => sum + v * v, 0) / FRAME);
      loudness = level;

      // Far below the voice just heard counts as a pause, even if the room itself is noisy.
      const loud = level > Math.max(0.008, floor * 3, peak * 0.15);

      if (!speech.length) {
        lead.push(current);
        if (lead.length > LEAD_FRAMES) lead.shift();

        if (!loud) {
          floor = floor * 0.95 + level * 0.05;
          return null;
        }

        speech = lead;
        lead = [];
      } else {
        speech.push(current);
      }

      if (loud) {
        peak = Math.max(peak, level);
        spoken += 1;
        quiet = 0;
      } else {
        quiet += 1;
      }

      const pause = speech.length >= LONG_FRAMES ? BREATH_FRAMES : PAUSE_FRAMES;

      return quiet >= pause || speech.length >= MAX_FRAMES ? flush() : null;
    }

    function push(samples) {
      const pieces = [];

      for (const value of samples) {
        frame[filled] = value;
        filled += 1;

        if (filled < FRAME) continue;

        const piece = take(frame);
        if (piece) pieces.push(piece);

        frame = new Float32Array(FRAME);
        filled = 0;
      }

      return pieces;
    }

    // The piece still being spoken, once it holds at least `length` samples.
    const peek = length => (spoken >= MIN_SPOKEN_FRAMES && speech.length * FRAME >= length ? join(speech) : null);

    return { push, flush, peek, speaking: () => spoken >= MIN_SPOKEN_FRAMES, level: () => loudness };
  }

  // A recognition costs about the same for a short piece as a long one, so waiting pieces share one.
  function batch(pieces) {
    if (!pieces.length) return null;

    const taken = [pieces.shift()];
    let length = taken[0].length;

    while (pieces.length && length + pieces[0].length <= 28 * RATE) {
      length += pieces[0].length;
      taken.push(pieces.shift());
    }

    const all = new Float32Array(length);
    let at = 0;

    for (const piece of taken) {
      all.set(piece, at);
      at += piece.length;
    }

    return all;
  }

  // Decides what to recognise next: finished pieces first, otherwise a preview of the one being spoken.
  // Nothing is recognised before `ready` settles; what is said until then waits.
  function listener({ cutter, recognise, insert, preview, ready, clock = () => performance.now() }) {
    const finished = [];
    let cut = 0;
    let seen = 0;
    let dropped = 0;
    let slow = false;
    let landing = null;
    let working = false;

    async function timed(audio) {
      const began = clock();
      const text = await recognise(audio);

      return { text, took: clock() - began };
    }

    async function land() {
      const turn = dropped;
      landing = turn;

      try {
        const { text, took } = await timed(batch(finished));
        landing = null;

        if (took <= SLOW) slow = false;
        if (turn !== dropped) return;

        insert(text);
        preview('');
      } finally {
        landing = null;
      }
    }

    async function run() {
      if (working) return;

      working = true;

      try {
        await ready?.();

        for (;;) {
          if (finished.length) {
            await land();
            continue;
          }

          // A computer too slow to keep a preview current only transcribes finished pieces.
          const piece = slow ? null : cutter.peek(seen + STEP);

          if (!piece) break;

          seen = piece.length;

          const id = cut;
          const { text, took } = await timed(piece);
          slow = took > SLOW;

          // Speech that has since been cut off is written by its own run.
          if (id === cut) preview(text);
        }
      } catch (error) {
        finished.length = 0;
        throw error;
      } finally {
        working = false;
      }
    }

    function add(piece) {
      if (!piece) return;

      finished.push(piece);
      cut += 1;
      seen = 0;
    }

    return {
      push(samples) {
        cutter.push(samples).forEach(add);

        return run();
      },
      finish() {
        add(cutter.flush());

        return run();
      },
      // Forgets everything said that has not been written yet.
      drop() {
        cutter.flush();
        finished.length = 0;
        cut += 1;
        dropped += 1;
        seen = 0;
        preview('');
      },
      state: () => ({
        slow,
        speaking: cutter.speaking(),
        pending: finished.length > 0 || landing === dropped,
      }),
    };
  }

  // Which sentence the bar shows.
  function status({ live, ready, late, slow, silent, pending }) {
    if (!live) return pending ? 'writing' : 'opening';
    if (silent) return 'silent';
    if (!ready && late) return 'warming';

    return slow ? 'slow' : 'listening';
  }

  const language = (chosen, app) => (chosen === 'fa' || chosen === 'en' ? chosen : app === 'fa' ? 'fa' : 'en');
  // A download counts as running from the click, not from when the app gets around to registering it.
  const view = (model, started) => (model.state !== 'ready' && started.has(model.lang) ? 'downloading' : model.state);

  const api = { segmenter, batch, listener, status, language, view };

  if (typeof document === 'undefined') {
    module.exports = api;
    return;
  }

  const $ = id => document.getElementById(id);
  const current = () => language(state.voiceLang, yadLang);

  // The microphone session, while one is running.
  let session = null;
  let opening = false;
  let models = [];
  let poll = null;
  let asked = 0;
  const started = new Set();

  // The words of the phrase being spoken, and how many of them have stopped changing.
  let heard = '';
  let firm = 0;

  // Where they will land. It follows the caret, and holds still from the first word of a phrase to the last.
  let place = null;
  let writing = false;

  // The engine: which language it is ready for, and the promise of it.
  let warm = null;
  let warming = null;

  const cutter = segmenter();

  // What this session has written, so punctuation can be offered for it afterwards.
  let run = null;
  let punctuating = false;
  let problem = '';

  const ears = listener({
    cutter,
    recognise: audio => invoke('voice_transcribe', new Uint8Array(audio.buffer), { headers: { lang: current() } }),
    insert,
    preview,
    ready: () => warming,
  });

  // The graphics card needs a while to get ready the first time, so it starts while the person is
  // still talking. The result of this silent piece is thrown away.
  function warmUp() {
    const lang = current();
    const began = performance.now();

    if (warm === lang) return;

    warm = null;

    const turn = invoke('voice_transcribe', new Uint8Array(4), { headers: { lang } })
      .then(() => {
        if (warming === turn) warm = lang;
      })
      .catch(() => {})
      .finally(() => {
        if (warming === turn) warming = null;

        paint();
      });

    warming = turn;
    turn.began = began;
  }

  const inPhrase = () => {
    const { speaking, pending } = ears.state();

    return speaking || pending || !!heard;
  };

  const FIELDS = '.writing-block textarea, .filetext, .tblwrap textarea';

  function target() {
    const focused = document.activeElement;

    if (focused?.matches(FIELDS)) return focused;
    if (active?.isConnected) return active;

    return [...document.querySelectorAll('.writing-block textarea')].at(-1);
  }

  function followCaret() {
    if (writing) return;
    // Mid-phrase, only a note that was drawn again gives up its place; another note waits for its words.
    if (place && inPhrase() && (place.field.isConnected || place.note !== note())) return;

    const field = target();

    place = field
      ? {
          field,
          note: note(),
          block: field.closest('.tblwrap') ? -1 : field.matches('.filetext') ? 0 : note().cursor[0],
          start: field.selectionStart,
          end: field.selectionEnd,
          text: field.value,
        }
      : null;
  }

  function edited(e) {
    if (writing) return;

    // Typing after dictation means the person has moved on.
    if (run && !session && !inPhrase() && e.target === run.field) {
      run = null;
      paint();
    }

    if (e.target !== place?.field) return;

    const { field, text } = place;
    const now = field.value;
    place.start = window.yadGhost.moved(place.start, text, now, field.selectionEnd);
    place.end = window.yadGhost.moved(place.end, text, now, field.selectionEnd);
    place.text = now;
    paint();
  }

  // Shows what Yad is doing beside the toolbar, and the words themselves in the note.
  function paint() {
    const { slow, speaking, pending } = ears.state();
    const live = !!session;
    const on = live || opening || pending;
    const wait = warming ? performance.now() - warming.began : 0;

    const key = status({
      live,
      slow,
      pending,
      ready: !warming,
      late: wait > 1000,
      silent: live && !session.heard && performance.now() - session.began > 6000,
    });

    // Once everything has landed, the bar stays to offer punctuation.
    const offer = !on && !!run?.field.isConnected;

    document.body.classList.toggle('dictating', on);
    $('voicebar').hidden = !on && !offer;
    $('voicebar').classList.toggle('offer', offer);
    $('voicepunct').hidden = !offer;
    $('voicepunct').disabled = punctuating;
    $('voicepunct').textContent = tr(punctuating ? 'voice.punct.busy' : 'voice.punct');
    $('voicebar').classList.toggle('idle', !live);
    $('mic').classList.toggle('on', live);
    $('mic').classList.toggle('busy', !live && on);
    $('mic').setAttribute('aria-pressed', live);

    const words = offer ? (problem ? tr(problem) : '') : tr('voice.' + key);
    if ($('voicetext').textContent !== words) $('voicetext').textContent = words;

    $('voicestop').hidden = !live && !pending && !offer;
    $('voicestop').textContent = tr(offer ? 'close' : live ? 'voice.stop' : 'voice.cancel');

    if ((!live && !pending && !heard) || !place?.field.isConnected) return window.yadGhost.hide();

    window.yadGhost.show(place, {
      spoken: heard,
      firm,
      dots: pending || (speaking && (slow || !!warming)),
      hint: tr('voice.listening'),
      rtl: current() === 'fa',
    });
  }

  function preview(text) {
    firm = text ? window.yadGhost.settled(heard, text) : 0;
    heard = text;
    if (!text) followCaret();

    paint();
  }

  // Words whose note is no longer on screen go straight into it.
  function writeAway(spoken) {
    const { note: n, block, start, end } = place;

    if (!state.notes[n.id]) return true;
    if (typeof n.blocks[block] !== 'string') return false;

    const old = n.blocks[block];
    const { text, caret } = window.yadGhost.fitted(old.slice(0, start), spoken, old.slice(end));
    n.blocks[block] = old.slice(0, start) + text + old.slice(end);
    if (n.marks?.[block]) n.marks[block] = window.maksSelection.replace(n.marks[block], start, end, text.length);
    if (n.file) n.file.dirty = true;

    place.start = place.end = start + caret;
    n.cursor = [block, place.end];
    n.updated = Date.now();
    tabs();
    save();

    return true;
  }

  function type(field, text) {
    // execCommand keeps Ctrl+Z working, but it types wherever the focus is.
    if (!document.querySelector('dialog[open]')) field.focus({ preventScroll: true });
    field.setSelectionRange(place.start, place.end);
    if (document.activeElement === field && document.execCommand('insertText', false, text)) return;

    field.setRangeText(text, place.start, place.end, 'end');
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }

  const marked = text => (state.spokenMarks === false ? text : window.yadMarks.spoken(text, current()));

  function insert(heardWords) {
    if (!heardWords) return;

    const spoken = marked(heardWords);

    if (!place?.field.isConnected) {
      const written = place && place.note !== note() && writeAway(spoken);
      place = null;
      followCaret();

      if (written) return;
    }

    if (!place) return;

    const { field, start, end } = place;
    const old = field.value;
    const { text, caret } = window.yadGhost.fitted(old.slice(0, start), spoken, old.slice(end));
    const focused = document.activeElement;
    const own = [field.selectionStart, field.selectionEnd];
    const following = own[0] === start && own[1] === end;

    writing = true;

    // The words go in first, so one Ctrl+Z turns a wrong mark back into them.
    if (spoken !== heardWords) {
      const said = window.yadGhost.fitted(old.slice(0, start), heardWords, old.slice(end)).text;
      type(field, said);
      place.end = start + said.length;
    }

    type(field, text);
    writing = false;

    const at = start + caret;
    const joined = run?.field === field;
    run = { field, start: joined ? Math.min(run.start, start) : start, end: at };
    problem = '';
    Object.assign(place, { start: at, end: at, text: field.value });

    // Someone fixing a word elsewhere keeps their caret, and their focus.
    const shift = old.length && !following ? own.map(p => (p >= end ? p + text.length - (end - start) : p)) : [at, at];
    field.setSelectionRange(...shift);
    if (focused !== field && focused !== document.body && focused?.isConnected) focused.focus({ preventScroll: true });

    // Typing by hand fades the toolbar; doing it at every phrase would make it blink.
    wake();
  }

  function failed(error) {
    // What was already on screen is kept.
    insert(heard);
    ears.drop();
    warm = null;
    stop();
    alert(tr('voice.err.failed', { error: String(error) }));
  }

  // Punctuation for what was just dictated, from the assistant. Words it changed are refused.
  async function punctuate() {
    if (!run || punctuating) return;

    if (!state.model) return window.maksUI.preferences('intelligence');

    const { field, start, end } = run;
    const before = field.value.slice(start, end);
    punctuating = true;
    problem = '';
    paint();

    try {
      const after = await window.yadAI.punctuate(before);

      if (field.value.slice(start, end) !== before || !field.isConnected) problem = 'voice.punct.changed';
      else if (!window.yadMarks.sameWords(before, after)) problem = 'voice.punct.words';
      else {
        writing = true;
        field.focus({ preventScroll: true });
        field.setSelectionRange(start, end);

        if (!document.execCommand('insertText', false, after)) {
          field.setRangeText(after, start, end, 'end');
          field.dispatchEvent(new Event('input', { bubbles: true }));
        }

        writing = false;
        run = null;
      }
    } catch (error) {
      problem = 'voice.punct.failed';
      console.error(error);
    } finally {
      writing = false;
      punctuating = false;
      paint();
    }
  }

  function dismiss() {
    run = null;
    paint();
  }

  function stop() {
    if (!session) return;

    const { stream, context } = session;
    session = null;
    stream.getTracks().forEach(track => track.stop());
    context.close();
    level(0);
    ears.finish().catch(failed);
    paint();
  }

  function level(value) {
    const shown = Math.min(1, value * 9).toFixed(2);
    $('voicebar').style.setProperty('--level', shown);
    window.yadGhost.level(shown);
  }

  async function start() {
    if (opening || session) return;

    opening = true;
    run = null;
    paint();
    let stream;

    try {
      stream = await window.yadMic.open(state.micId);

      const context = new AudioContext({ sampleRate: RATE });
      await context.audioWorklet.addModule('voice-worklet.js');

      const node = new AudioWorkletNode(context, 'yad-capture');
      const mine = { stream, context, began: performance.now(), heard: false };
      let frame = 0;

      node.port.onmessage = e => {
        if (session !== mine) return;

        ears.push(e.data).catch(failed);
        mine.heard ||= cutter.speaking();

        // Sound arrives far more often than the screen is drawn.
        frame ||= requestAnimationFrame(() => {
          frame = 0;
          if (session !== mine) return;

          level(cutter.level());
          refreshBar();
        });
      };

      // An unplugged microphone would otherwise look like silence.
      stream.getAudioTracks()[0].onended = () => {
        if (session !== mine) return;

        stop();
        alert(tr('voice.err.nomic'));
      };

      context.createMediaStreamSource(stream).connect(node);
      node.connect(context.destination);
      session = mine;
      followCaret();
      warmUp();
    } catch (error) {
      stream?.getTracks().forEach(track => track.stop());

      const reason = { NotAllowedError: 'blocked', NotFoundError: 'nomic' }[error.name];
      alert(tr('voice.err.' + (reason || 'failed'), { error: String(error) }));
    } finally {
      opening = false;
      paint();
    }
  }

  // Repaints only when something the person can see has changed.
  let shown = '';

  function refreshBar() {
    const { slow, speaking, pending } = ears.state();
    const now = performance.now();
    const late = !!warming && now - warming.began > 1000;
    const silent = !session.heard && now - session.began > 6000;
    const key = [slow, speaking, pending, late, silent, !!warming].join();

    if (key === shown) return;

    shown = key;
    paint();
  }

  async function toggle() {
    if (session) return stop();

    models = await invoke('voice_models');

    if (models.find(m => m.lang === current())?.state !== 'ready') return window.maksUI.preferences('voice');

    start();
  }

  // Stop while listening keeps the words; once stopped, the same button gives up on the rest.
  const finish = () => {
    if (session) return stop();

    if (ears.state().pending) return ears.drop();

    dismiss();
  };

  const OVERLAYS =
    'dialog[open], .popmenu.open, #selection-tools:not([hidden]), #emojipop:not([hidden]), #emojisug:not([hidden]), #slashpop:not([hidden])';

  function shortcut(e) {
    if (e.isComposing || document.querySelector(OVERLAYS)) return;

    // Undo takes back what is on screen: first the words that have not landed yet.
    const undo = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.code === 'KeyZ' && heard;
    const leave = e.key === 'Escape' && (session || ears.state().pending);

    if (!undo && !leave) return;

    e.preventDefault();
    e.stopPropagation();

    if (undo) ears.drop();
    else finish();
  }

  const megabytes = bytes => yadNumber(Math.round(bytes / 1e6));

  async function download(lang) {
    const wasCurrent = current() === lang;
    started.add(lang);
    paintModels();

    const done = invoke('voice_download', { lang });
    refresh();

    try {
      await done;
    } catch (error) {
      const reason = String(error);

      if (reason !== 'cancelled' && reason !== 'busy') {
        const known = reason === 'network' || reason === 'checksum' ? reason : 'failed';
        alert(tr('voice.err.' + known, { error: reason }));
      }

      started.delete(lang);

      return refresh();
    }

    started.delete(lang);
    await refresh();

    // One click means ready to talk, as long as the person is still waiting on this page.
    if (!$('prefs').open || $('voice').hidden) return;

    if (!wasCurrent) {
      state.voiceLang = lang;
      save();
    }

    $('closePrefs').click();
    start();
  }

  function element(tag, className, text) {
    const el = document.createElement(tag);
    el.className = className;
    if (text !== undefined) el.textContent = text;

    return el;
  }

  function button(className, label, run) {
    const el = element('button', className, label);
    el.type = 'button';
    el.onclick = run;

    return el;
  }

  async function remove(lang) {
    stop();
    warm = null;
    await invoke('voice_delete', { lang });
    refresh();
  }

  function card(model, shown) {
    const el = element('div', 'line vmodel');
    const info = element('div', 'vinfo');
    const note = element('div', 'vnote');
    el.dataset.key = [model.lang, shown, yadLang].join(':');
    note.append(element('span', ''));

    if (shown === 'downloading' || shown === 'partial') {
      const bar = element('div', shown === 'partial' ? 'vbar paused' : 'vbar');
      bar.setAttribute('role', 'progressbar');
      bar.setAttribute('aria-label', tr('voice.' + model.lang));
      bar.append(element('i', ''));
      note.append(element('output', ''));
      info.append(bar);
    }

    info.append(note);
    el.append(element('span', 'vname', tr('voice.' + model.lang)), info);

    if (shown === 'ready') {
      // The same icon as the button this sentence tells people to press.
      window.maksUI.decorate(note, 'mic');
      el.append(button('vbtn quiet delete', tr('voice.delete'), () => remove(model.lang)));
    } else if (shown === 'downloading') {
      el.append(button('vbtn quiet', tr('voice.cancel'), () => invoke('voice_cancel', { lang: model.lang })));
    } else {
      const label = tr(shown === 'partial' ? 'voice.resume' : 'voice.get');
      el.append(button('vbtn get', label, () => download(model.lang)));
    }

    return el;
  }

  function sentence(model, shown) {
    if (shown === 'partial') return 'voice.paused';
    if (shown !== 'downloading') return `voice.${shown}${model.lang === current() ? '' : '.other'}`;
    if (!model.received) return 'voice.starting';

    return model.received < model.size ? 'voice.progress' : 'voice.checking';
  }

  // Changes only the words and the bar, so a button stays in place while it is being clicked.
  function fill(el, model, shown) {
    const key = sentence(model, shown);
    const bar = el.querySelector('.vbar');

    el.classList.toggle('current', model.lang === current());

    el.querySelector('.vnote span').textContent = tr(key, {
      done: megabytes(model.received),
      size: megabytes(model.size),
      lang: tr('voice.' + model.lang),
    });

    if (!bar) return;

    const percent = Math.floor((model.received / model.size) * 100);

    bar.setAttribute('aria-valuenow', percent);
    bar.classList.toggle('waiting', key === 'voice.starting' || key === 'voice.checking');
    bar.firstChild.style.width = percent + '%';

    el.querySelector('output').textContent =
      key === 'voice.progress' ? yadNumber(percent / 100, { style: 'percent' }) : '';
  }

  function paintModels() {
    const box = $('voiceModels');

    models.forEach((model, i) => {
      const shown = view(model, started);
      let el = box.querySelector(`[data-key="${model.lang}:${shown}:${yadLang}"]`);

      if (!el) {
        box.querySelector(`[data-key^="${model.lang}:"]`)?.remove();
        el = card(model, shown);
      }

      if (box.children[i] !== el) box.insertBefore(el, box.children[i] ?? null);

      fill(el, model, shown);
    });
  }

  function paintLanguages() {
    const chosen = state.voiceLang || 'auto';

    $('voiceHint').textContent = tr(chosen === 'auto' ? 'voice.auto' : 'voice.fixed', {
      lang: tr('voice.' + current()),
    });

    $('voiceLang').replaceChildren(
      ...['auto', 'fa', 'en'].map(code => {
        const chip = button(code === chosen ? 'on' : '', tr(code === 'auto' ? 'lang.auto' : 'voice.' + code), () => {
          stop();
          state.voiceLang = code;
          save();
          paintLanguages();
          refresh();
        });

        chip.setAttribute('aria-pressed', code === chosen);

        return chip;
      }),
    );
  }

  // Only the newest request paints and schedules the next one, so there is a single polling chain.
  async function refresh() {
    const turn = ++asked;
    const latest = await invoke('voice_models');

    if (turn !== asked) return;

    models = latest;
    clearTimeout(poll);
    paintModels();

    const busy = models.some(m => view(m, started) === 'downloading');
    if (busy && $('prefs').open) poll = setTimeout(refresh, 500);
  }

  function paintSettings() {
    $('voiceMarks').checked = state.spokenMarks !== false;
    paintLanguages();
    refresh();
  }

  function init() {
    const mic = $('mic');

    // Keeps the caret in the note while the button is pressed.
    mic.onmousedown = e => e.preventDefault();
    mic.onclick = toggle;
    $('voicestop').onmousedown = e => e.preventDefault();
    $('voicestop').onclick = finish;
    $('voicetext').onmousedown = e => e.preventDefault();
    $('voicepunct').onmousedown = e => e.preventDefault();
    $('voicepunct').onclick = punctuate;

    $('voiceMarks').onchange = () => {
      state.spokenMarks = $('voiceMarks').checked;
      save();
    };

    document.addEventListener('keydown', shortcut, true);
    document.addEventListener('input', edited, true);
    window.addEventListener('resize', () => session && paint());

    document.addEventListener('selectionchange', () => {
      // A note drawn again or left behind takes the offer with it.
      if (run && !run.field.isConnected) {
        run = null;
        paint();
      }

      if (!session && !inPhrase()) return;

      followCaret();
      paint();
    });
  }

  window.yadVoice = Object.assign(api, { init, stop, paintSettings });
})();
