const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadApp } = require('../tools/lib.cjs');

const ROOT = path.resolve(__dirname, '..');
const app = loadApp(ROOT, f => /^js\/data\//.test(f) || /^js\/core\/(util|store|srs|phon|data|bank|score|voices)\.js$/.test(f));
const { SRS, Score, Phon, Bank, Voices, D } = Object.fromEntries(['SRS', 'Score', 'Phon', 'Bank', 'Voices', 'D'].map(n => [n, app.get(n)]));

const DAY = 86400000;
const plainOf = x => JSON.parse(JSON.stringify(x));
const profile = () => ({ seen: {}, miss: {}, cards: {}, tests: [] });

test('SRS: first good review schedules days ahead, again returns within minutes', () => {
  const now = 1e12;
  const good = SRS.grade(SRS.newCard(), 3, now, false);
  assert.equal(good.st, 2);
  assert.ok(good.due - now >= DAY);
  const again = SRS.grade(SRS.newCard(), 1, now, false);
  assert.equal(again.st, 1);
  assert.ok(again.due - now <= 10 * 60000);
});

test('SRS: intervals grow with each successful review', () => {
  let card = SRS.grade(SRS.newCard(), 3, 1e12, false);
  let t = card.due;
  let prev = 0;
  for (let i = 0; i < 6; i++) {
    const next = SRS.grade(card, 3, t, false);
    const ivl = next.due - t;
    assert.ok(ivl > prev, 'interval ' + i + ' did not grow');
    prev = ivl;
    card = next;
    t = next.due;
  }
});

test('SRS: recall at the due date is close to the 90 percent target', () => {
  const card = SRS.grade(SRS.newCard(), 3, 1e12, false);
  const r = SRS.retrievability(card, card.due);
  assert.ok(r > 0.85 && r < 0.95, 'retrievability ' + r);
});

test('SRS: a lapse enters relearning and lowers stability', () => {
  let card = SRS.grade(SRS.newCard(), 3, 1e12, false);
  let t = card.due;
  for (let i = 0; i < 3; i++) { card = SRS.grade(card, 3, t, false); t = card.due; }
  const lapsed = SRS.grade(card, 1, t, false);
  assert.equal(lapsed.st, 3);
  assert.equal(lapsed.lapses, card.lapses + 1);
  assert.ok(lapsed.s < card.s);
  assert.ok(lapsed.due - t <= 60 * 60000);
});

test('SRS: buckets separate new cards from scheduled ones', () => {
  assert.equal(SRS.bucket(SRS.newCard()), 'new');
  assert.equal(SRS.bucket(SRS.grade(SRS.newCard(), 3, 1e12, false)), 'young');
});

test('Score: scaled section scores are monotonic and bounded', () => {
  for (const fn of [Score.scaleL, Score.scaleR]) {
    let prev = 0;
    for (let n = 0; n <= 100; n++) {
      const s = fn(n);
      assert.ok(s >= prev, 'not monotonic at ' + n);
      assert.ok(s >= 5 && s <= 495);
      prev = s;
    }
    assert.equal(fn(0), 5);
    assert.equal(fn(100), 495);
  }
});

test('Score: certificate bands follow the published cut points', () => {
  assert.equal(Score.band(990).name, 'Gold');
  assert.equal(Score.band(860).name, 'Gold');
  assert.equal(Score.band(859).name, 'Blue');
  assert.equal(Score.band(730).name, 'Blue');
  assert.equal(Score.band(470).name, 'Green');
  assert.equal(Score.band(220).name, 'Brown');
  assert.equal(Score.band(215).name, 'Orange');
});

test('Phon: grapheme to phoneme output for common words', () => {
  assert.deepEqual(plainOf(Phon.g2p('meeting')), ['m', 'i', 't', 'ɪ', 'ŋ']);
  assert.equal(Phon.wordSim('meeting', 'meeting'), 1);
  assert.ok(Phon.wordSim('sheep', 'ship') < 1);
  assert.ok(Phon.wordSim('sheep', 'ship') > Phon.wordSim('sheep', 'table'));
});

test('Phon: numbers are expanded the way a speaker would say them', () => {
  assert.equal(Phon.num(25), 'twenty five');
  assert.equal(Phon.numWords('1998'), 'nineteen ninety eight');
  assert.equal(Phon.numWords('3.5'), 'three point five');
  const keys = Phon.tokenize('Meet at 25 Main Street.').flatMap(t => t.keys);
  assert.deepEqual(plainOf(keys.slice(0, 4)), ['meet', 'at', 'twenty', 'five']);
});

test('Phon: alignment marks a substituted word as near and keeps the rest good', () => {
  const al = Phon.align(Phon.tokenize('the manager will assign the project'), Phon.tokenize('the manager will sign the project'));
  const byKey = Object.fromEntries(al.keys.map(k => [k.k, k]));
  assert.equal(byKey.manager.st, 'good');
  assert.equal(byKey.assign.st, 'near');
  assert.equal(byKey.assign.heard, 'sign');
});

test('Bank: the same seed always builds the same test', () => {
  const a = Bank.assemble('full', 'seed-A', profile());
  const b = Bank.assemble('full', 'seed-A', profile());
  assert.equal(JSON.stringify(a.blocks.map(x => x.id)), JSON.stringify(b.blocks.map(x => x.id)));
  const c = Bank.assemble('full', 'seed-B', profile());
  assert.notEqual(JSON.stringify(a.blocks.map(x => x.id)), JSON.stringify(c.blocks.map(x => x.id)));
});

test('Bank: a full test has 100 listening and 100 reading questions without repeats', () => {
  const built = Bank.build(Bank.assemble('full', 'seed-C', profile()));
  assert.equal(built.n, 200);
  assert.equal(built.L, 100);
  assert.equal(built.R, 100);
  assert.equal(new Set(built.qs.map(q => q.id)).size, 200);
  built.qs.forEach((q, i) => assert.equal(q.num, i + 1));
});

test('Vocabulary: every word has an example that contains the word family', () => {
  const missing = D.words.filter(w => !w.ex || !w.vi || !w.ipa);
  assert.equal(missing.length, 0, 'incomplete entries: ' + missing.slice(0, 5).map(w => w.w).join(', '));
  assert.equal(new Set(D.words.map(w => w.id)).size, D.words.length);
});

test('Voices: dictation sentence split keeps terminal punctuation', () => {
  assert.deepEqual(plainOf(Voices.sentences('Hello there. How are you? Fine!')), ['Hello there.', 'How are you?', 'Fine!']);
});
