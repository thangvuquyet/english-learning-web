const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadApp } = require('../tools/lib.cjs');

const ROOT = path.resolve(__dirname, '..');
const app = loadApp(ROOT, f => /^js\/data\//.test(f) || /^js\/core\/(util|store|srs|data|voices|phon)\.js$/.test(f) || f === 'js/ui/pron.js');
const Pron = app.get('Pron');
const ev = (t, h, alts) => Pron.evaluate(t, { text: h, alts: alts || [h] }, null);

test('pron en: a clean read scores 100, numbers and contractions included', () => {
  assert.equal(ev('I think three trees are enough.', 'I think three trees are enough').overall, 100);
  assert.equal(ev('The meeting starts at 9:30.', 'the meeting starts at nine thirty').overall, 100);
  assert.equal(ev("I'm going to the office.", 'I am going to the office').overall, 100);
  assert.equal(ev('The price increased by 15%.', 'the price increased by fifteen percent').overall, 100);
});

test('pron en: money with a scale word matches however it is written', () => {
  assert.equal(ev('Our sales rose $2.5 million.', 'our sales rose 2.5 million dollars').overall, 100);
  assert.equal(ev('Our sales rose 2.5 million dollars.', 'our sales rose $2.5 million').overall, 100);
});

test('pron en: only the top hypothesis counts, so alternatives cannot hide errors', () => {
  const r = ev('I think three trees are enough.', 'I sink tree trees are enough', ['I sink tree trees are enough', 'I think three trees are enough']);
  assert.ok(r.overall < 85, 'got ' + r.overall);
  assert.equal(r.words.find(w => w.d === 'think').st, 'near');
});

test('pron en: content-word errors cap at 89, dropped endings and repeats cost real points', () => {
  assert.ok(ev('I want to ship it.', 'I want to sheep it').overall <= 89);
  assert.ok(ev('She works in sales.', 'she work in sale').overall < 75);
  assert.ok(ev('Please send the report by Friday.', 'please send the report by Friday please send the report by Friday').overall < 70);
  assert.ok(ev('Please send the report by Friday.', 'please send the report').overall <= 70);
});

test('pron en: enough() waits for every word', () => {
  const e = Pron.enough('Please send the report by Friday.');
  assert.equal(e('please send the report'), false);
  assert.equal(e('please send the report by Friday'), true);
});
