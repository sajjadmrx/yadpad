(() => {
  'use strict';

  // Punctuation said aloud. The Persian model was trained on text without any, so the marks have names.

  // `end` marks a name that is also an ordinary word: it counts only where the person stopped.
  const MARKS = {
    fa: [
      { say: 'نقطه ویرگول', mark: '؛' },
      { say: 'دو نقطه', mark: ':' },
      { say: 'علامت سوال', mark: '؟' },
      { say: 'علامت سؤال', mark: '؟' },
      { say: 'علامت پرسش', mark: '؟' },
      { say: 'علامت تعجب', mark: '!' },
      { say: 'خط بعد', mark: '\n' },
      { say: 'سر خط', mark: '\n' },
      { say: 'ویرگول', mark: '،' },
      { say: 'نقطه', mark: '.', end: true },
    ],
    en: [
      { say: 'question mark', mark: '?' },
      { say: 'exclamation mark', mark: '!' },
      { say: 'exclamation point', mark: '!' },
      { say: 'full stop', mark: '.', end: true },
      { say: 'new line', mark: '\n' },
      { say: 'semicolon', mark: ';' },
      { say: 'colon', mark: ':' },
      { say: 'comma', mark: ',' },
      { say: 'period', mark: '.', end: true },
    ],
  };

  // Said before a name, these write the name itself.
  const LITERAL = { fa: ['کلمه‌ی', 'کلمهٔ', 'کلمه ی', 'کلمه'], en: ['the word'] };

  const bare = word => word.replace(/^[.,!?،؟;؛:]+|[.,!?،؟;؛:]+$/g, '').toLowerCase();

  // How many words from `at` spell the phrase, written apart or as one. Zero when they do not.
  function length(words, at, phrase) {
    const parts = phrase.split(' ');

    if (parts.every((part, i) => bare(words[at + i] ?? '') === part)) return parts.length;

    return parts.length > 1 && bare(words[at] ?? '').replace(/‌/g, '') === parts.join('') ? 1 : 0;
  }

  function find(words, at, marks) {
    for (const item of marks) {
      const taken = length(words, at, item.say);

      if (taken) return { ...item, taken };
    }

    return null;
  }

  function spoken(text, lang) {
    const marks = MARKS[lang];

    if (!marks) return text;

    const words = text.split(' ').filter(Boolean);
    let out = '';
    let changed = false;

    const add = word => {
      out += out && !out.endsWith('\n') ? ' ' + word : word;
    };

    for (let at = 0; at < words.length; ) {
      const literal = LITERAL[lang].map(say => length(words, at, say)).find(Boolean);
      const named = literal ? find(words, at + literal, marks) : null;

      if (named) {
        add(words.slice(at + literal, at + literal + named.taken).join(' '));
        at += literal + named.taken;
        changed = true;
        continue;
      }

      const item = find(words, at, marks);
      const next = item && at + item.taken;

      if (!item || (item.end && next < words.length && find(words, next, marks)?.mark !== '\n')) {
        add(words[at]);
        at += 1;
        continue;
      }

      // The model may have written its own comma or full stop beside the name.
      out = item.mark === '\n' ? out.replace(/ +$/, '') : out.replace(/[ ,.،]+$/, '');
      out += item.mark;
      at = next;
      changed = true;
    }

    return changed ? out : text;
  }

  const letters = text =>
    text
      .toLowerCase()
      .replace(/ي/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/[^\p{L}\p{M}\p{N}]/gu, '');

  // Whether two texts differ only in punctuation, spacing and letter case.
  const sameWords = (before, after) => letters(before) === letters(after);

  const api = { spoken, sameWords };

  if (typeof document === 'undefined') module.exports = api;
  else window.yadMarks = api;
})();
