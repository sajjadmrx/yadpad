const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../ui/voice-marks.js');

const fa = (said, written) => assert.equal(M.spoken(said, 'fa'), written, said);

test('a named mark is written as the mark', () => {
  fa('سلام ویرگول خوبی علامت سوال', 'سلام، خوبی؟');
  fa('عالی بود علامت تعجب', 'عالی بود!');
  fa('لیست دو نقطه نان', 'لیست: نان');
  fa('اول خط بعد دوم', 'اول\nدوم');
  fa('تموم شد نقطه', 'تموم شد.');
  fa('تموم شد نقطه خط بعد بعدی', 'تموم شد.\nبعدی');
});

test('نقطه stays a word in the middle of what was said', () => {
  fa('نقطه ضعف من اینه', 'نقطه ضعف من اینه');
  fa('یه نقطه‌ضعف', 'یه نقطه‌ضعف');
});

test('کلمه‌ی before a mark writes its name', () => {
  fa('بنویس کلمه‌ی نقطه', 'بنویس نقطه');
  fa('کلمه ی ویرگول و کلمه علامت سوال', 'ویرگول و علامت سوال');
  fa('کلمه‌ی عشق', 'کلمه‌ی عشق');
});

test('English marks, without doubling the ones the model already wrote', () => {
  assert.equal(M.spoken('Hello, comma, world period.', 'en'), 'Hello, world.');
  assert.equal(M.spoken('Really question mark', 'en'), 'Really?');
  assert.equal(M.spoken('a period of time', 'en'), 'a period of time');
  assert.equal(M.spoken('type the word comma', 'en'), 'type comma');
});

test('punctuated text is accepted only when its words are unchanged', () => {
  assert.equal(M.sameWords('سلام خوبي كجايي', 'سلام، خوبی؟ کجایی؟'), true);
  assert.equal(M.sameWords('i am here', 'I am here.'), true);
  assert.equal(M.sameWords('i am here', 'I am over here.'), false);
});
