const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadApp } = require('../tools/lib.cjs');

const ROOT = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const pick = f => /^js\/data\//.test(f) || /^js\/core\/(util|store|srs|phon|data|bank|score|voices)\.js$/.test(f) || f === 'js/ui/mascot.js';
const load = () => {
  const app = loadApp(ROOT, pick);
  return Object.fromEntries(['U', 'SRS', 'Score', 'Store', 'D', 'Mascot'].map(n => [n, app.get(n)]));
};
const plainOf = x => JSON.parse(JSON.stringify(x));
const walk = dir => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(dir + '/' + e.name) : [dir + '/' + e.name]);

test('Names: greetings use the given name, not the full three-part name', () => {
  const { U } = load();
  assert.equal(U.short('Huyền Anh Hoàng'), 'Huyền Anh');
  assert.equal(U.short('Quyết Thắng Vũ'), 'Quyết Thắng');
  assert.equal(U.short('  Anh   Vũ '), 'Anh Vũ');
  assert.equal(U.short('Susan'), 'Susan');
});

test('Lesson: leaving early only records the words that were answered', () => {
  const { SRS } = load();
  const cards = {};
  assert.equal(SRS.applyLesson(cards, ['a', 'b', 'c'], {}, false, 1e12), 0);
  assert.deepEqual(Object.keys(cards), []);
  assert.equal(SRS.applyLesson(cards, ['a', 'b', 'c'], { a: true, b: false }, false, 1e12), 2);
  assert.deepEqual(Object.keys(cards), ['a', 'b']);
  assert.equal(cards.a.st, 2);
  assert.equal(cards.b.st, 1);
});

test('Lesson: review mode regrades only answered cards', () => {
  const { SRS } = load();
  const cards = {};
  SRS.applyLesson(cards, ['a', 'b'], { a: true, b: true }, false, 1e12);
  const before = plainOf(cards.b);
  SRS.applyLesson(cards, ['a', 'b'], { a: false }, true, 1e12 + 5 * SRS.DAY);
  assert.equal(cards.a.st, 3);
  assert.deepEqual(plainOf(cards.b), before);
});

const questions = Array.from({ length: 10 }, (_, i) => ({ num: i + 1, id: 'q' + (i + 1), part: 5, ans: 0, tag: 'vocab' }));
const ready = () => {
  const app = load();
  app.Store.finishSetup({ me: 'meo' });
  return app;
};

test('Exam: a blank paper is not scored and leaves no mistakes, streak or XP', () => {
  const { Store, Score } = ready();
  assert.equal(Score.countable(0, 40), false);
  assert.equal(Score.countable(19, 40), false);
  assert.equal(Score.countable(20, 40), true);
  const r = Store.recordTest(questions, {});
  assert.deepEqual(plainOf(r), { answered: 0, counted: false });
  const p = Store.P();
  assert.equal(Object.keys(p.miss).length, 0);
  assert.equal(p.parts[5].h.length, 0);
  assert.equal(p.xp, 0);
  assert.equal(p.streak.last, null);
});

test('Exam: in a scored paper blanks lower accuracy but stay out of the mistake book', () => {
  const { Store } = ready();
  const answers = { 1: 0, 2: 0, 3: 1, 4: 1, 5: 0, 6: 0 };
  const r = Store.recordTest(questions, answers);
  assert.deepEqual(plainOf(r), { answered: 6, counted: true });
  const p = Store.P();
  assert.deepEqual(Object.keys(p.miss).sort(), ['q3', 'q4']);
  assert.equal(p.parts[5].h.length, 10);
  assert.equal(p.parts[5].h.filter(Boolean).length, 4);
  assert.equal(p.parts[5].n, 6);
});

test('Search: Vietnamese meanings match with or without diacritics', () => {
  const { D } = load();
  const names = q => D.search(q).map(w => w.w);
  assert.ok(names('hợp đồng').includes('contract'));
  assert.ok(names('hop dong').includes('contract'));
  assert.equal(names('invoice')[0], 'invoice');
  assert.deepEqual(plainOf(names('zzzz')), []);
});

test('Mascots: the dog and the cat have clearly different silhouettes and details', () => {
  const { Mascot } = load();
  const cat = Mascot.svg('cat'), dog = Mascot.svg('dog');
  assert.ok(/flop/.test(dog) && !/flop/.test(cat));
  assert.ok(dog.includes(Mascot.PAL.dog.saddle) && !cat.includes(Mascot.PAL.dog.saddle));
  assert.ok(cat.includes(Mascot.PAL.cat.iris) && !dog.includes(Mascot.PAL.cat.iris));
  assert.notEqual(Mascot.PAL.cat.fur, Mascot.PAL.dog.ear);
});

test('Theme: dark overrides cannot hide selected, correct or wrong states', () => {
  const css = read('css/app.css');
  assert.ok(!/(^|[},])\s*html\[data-theme=dark\] /m.test(css), 'dark selectors must be wrapped in :where()');
  const track = css.match(/^\.seg\{[^}]*background:([^;}]+)/m)[1];
  const selected = css.match(/^:where\(html\[data-theme=dark\]\) \.seg button\.on\{[^}]*background:([^;}]+)/m)[1];
  assert.notEqual(selected, track);
  assert.match(css, /^\.ex-sec span\.on\{background:#fff;color:#0D1433\}/m);
});

test('Wording: one name for the shared page and for the progress link', () => {
  for (const f of walk('js').filter(x => x.endsWith('.js'))) {
    const s = read(f);
    assert.ok(!/Đôi ta|mã tiến độ/.test(s), 'old wording in ' + f);
  }
});
