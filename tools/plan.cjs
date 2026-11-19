const path = require('path');
const { loadApp } = require('./lib.cjs');

const ROOT = path.resolve(__dirname, '..');
const pick = f => /^js\/data\//.test(f) || /^js\/core\/(util|store|srs|phon|data|bank|voices)\.js$/.test(f) || f === 'js/ui/items.js';

function buildPlan(root = ROOT) {
  const app = loadApp(root, pick);
  const [Voices, Bank, Items, D, SPEAK, SOUNDS, GRAMMAR] = ['Voices', 'Bank', 'Items', 'D', 'SPEAK', 'SOUNDS', 'GRAMMAR'].map(app.get);
  const out = new Map();
  const letterKeys = new Set();

  function unit(key, text, tier) {
    const t = Voices.norm(text);
    if (!t) return;
    const id = Voices.clipId(key, t);
    const cur = out.get(id);
    if (!cur) out.set(id, { id, key, text: t, tier });
    else if (cur.key !== key || cur.text !== t) throw new Error('clip id collision: ' + id);
    else if (tier < cur.tier) cur.tier = tier;
  }
  function add(key, text, tier) {
    const s = Voices.split(text);
    if (s.letter) { letterKeys.add(key); unit(key, s.body, tier); } else unit(key, s.body, tier);
  }
  const plain = (text, tier) => add(Voices.defaultKey(text), text, tier);
  const clean = s => String(s).replace(/\*+/g, '');

  for (let n = 1; n <= 100; n++) add('NAR', 'Number ' + n + '.', 1);
  for (let n = 1; n <= 6; n++) add('NAR', 'Number ' + n + '. Look at the picture marked number ' + n + ' in your test book.', 1);

  for (const it of Bank.singles[1]) {
    letterKeys.add('NAR');
    for (const s of it.st) add('NAR', s[0], 1);
  }
  for (const q of Bank.singles[2]) {
    const [a, b] = Items.roleOfP2(q);
    add(Voices.key(a, q.id), q.q, 1);
    q.opts.forEach(o => { letterKeys.add(Voices.key(b, q.id)); add(Voices.key(b, q.id), o, 1); });
  }
  for (const part of [3, 4]) {
    const starts = part === 3 ? Array.from({ length: 13 }, (_, i) => 32 + i * 3) : Array.from({ length: 10 }, (_, i) => 71 + i * 3);
    for (const st of Bank.sets[part]) {
      for (const [who, text] of st.lines) {
        add(Voices.key(who, st.id), text, 1);
        for (const s of Voices.sentences(text)) add(Voices.key(who, st.id), s, 2);
      }
      for (const q of st.qs) add('NAR', q.q, 1);
      for (const a of starts) add('NAR', Items.intro(st, [a, a + 1, a + 2]), 1);
    }
  }
  for (const k of letterKeys) for (const L of ['A', 'B', 'C', 'D']) unit(k, '(' + L + ')', 1);

  for (const w of D.words) {
    plain(w.w, 2);
    if (w.ex) plain(w.ex, 2);
    for (const acc of ['UK', 'AU', 'CA']) add(acc + '-F', w.w, 3);
  }
  for (const g of GRAMMAR) for (const b of g.body || []) if (/^ex:/.test(b)) plain(clean(b.slice(3).split('|')[0]), 2);
  for (const p of SPEAK.passages) { plain(p.text, 2); for (const s of Voices.sentences(p.text)) plain(s, 2); }
  for (const p of SPEAK.prompts) { plain(p.q, 2); if (p.sample) plain(p.sample, 2); }
  for (const s of SOUNDS) {
    (s.ex || []).forEach(w => plain(w, 2));
    (s.pairs || []).forEach(pr => pr.forEach(w => plain(w, 2)));
  }

  const list = [...out.values()].sort((x, y) => x.tier - y.tier || x.id.localeCompare(y.id));
  return list;
}

function summarize(list) {
  const by = {};
  for (const c of list) {
    const t = by[c.tier] || (by[c.tier] = { clips: 0, chars: 0 });
    t.clips++;
    t.chars += c.text.length;
  }
  return by;
}

module.exports = { buildPlan, summarize, ROOT };
