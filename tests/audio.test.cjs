const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadApp } = require('../tools/lib.cjs');
const { buildPlan, summarize, ROOT } = require('../tools/plan.cjs');
const az = require('../tools/azure.cjs');
const mock = require('../tools/mock-azure.cjs');
const { run } = require('../tools/make-audio.cjs');

const app = loadApp(ROOT, f => /^js\/data\//.test(f) || /^js\/core\/(util|store|srs|phon|data|bank|voices)\.js$/.test(f) || f === 'js/ui/items.js');
const Voices = app.get('Voices');
const Bank = app.get('Bank');
const Items = app.get('Items');
const plan = buildPlan(ROOT);
const byId = new Map(plan.map(c => [c.id, c]));
const plainOf = x => JSON.parse(JSON.stringify(x));

test('Voices: keys are deterministic and the four roles never share an accent', () => {
  for (const seed of ['p3-01', 'p4-09', 'p2-017', 'x']) {
    const keys = ['W', 'M', 'W2', 'M2'].map(r => Voices.key(r, seed));
    assert.deepEqual(keys, ['W', 'M', 'W2', 'M2'].map(r => Voices.key(r, seed)));
    assert.equal(new Set(keys.map(k => k.split('-')[0])).size, 4);
    assert.deepEqual(keys.map(k => k.split('-')[1]), ['F', 'M', 'F', 'M']);
  }
  assert.equal(Voices.key('N', 'anything'), 'NAR');
  assert.equal(Voices.key(undefined, 'anything'), 'NAR');
});

test('Voices: default key sends single words to the US voice and splits long sentences', () => {
  assert.equal(Voices.defaultKey('assign'), 'US-F');
  const keys = new Set(app.get('D').words.map(w => Voices.defaultKey(w.ex)));
  assert.deepEqual([...keys].sort(), ['UK-F', 'US-F']);
});

test('Voices: letter prefixes are split off and ids ignore markup and spacing', () => {
  assert.deepEqual(plainOf(Voices.split('(B) Next to the copy machine.')), { letter: '(B)', body: 'Next to the copy machine.' });
  assert.deepEqual(plainOf(Voices.split('Plain text')), { letter: null, body: 'Plain text' });
  assert.equal(Voices.clipId('US-F', 'The  *quick*\nfox'), Voices.clipId('US-F', 'The quick fox'));
  assert.notEqual(Voices.clipId('US-F', 'fox'), Voices.clipId('UK-F', 'fox'));
  assert.notEqual(Voices.clipId('US-F', 'fox'), Voices.clipId('US-F', 'fax'));
});

test('Plan: no two different clips share an id and every tier has content', () => {
  assert.equal(byId.size, plan.length);
  const sum = summarize(plan);
  for (const t of [1, 2, 3]) assert.ok(sum[t].clips > 0, 'tier ' + t + ' is empty');
  const total = Object.values(sum).reduce((s, x) => s + x.chars, 0);
  assert.ok(total < 400000, 'plan needs ' + total + ' characters, over the free monthly allowance with margin');
});

test('Plan: every listening line a learner can hear has a clip in the right voice', () => {
  const need = (key, text) => {
    const s = Voices.split(text);
    assert.ok(byId.has(Voices.clipId(key, s.body)), 'missing ' + key + ' ' + s.body);
    if (s.letter) assert.ok(byId.has(Voices.clipId(key, s.letter)), 'missing letter ' + s.letter + ' for ' + key);
  };
  for (const q of Bank.singles[2]) {
    const lines = Items.linesOf(Object.assign({ part: 2 }, q));
    const [a, b] = Items.roleOfP2(q);
    need(Voices.key(a, q.id), lines[0].text);
    lines.slice(1).forEach(l => need(Voices.key(b, q.id), l.text));
  }
  for (const part of [3, 4]) {
    for (const st of Bank.sets[part]) {
      for (const [who, text] of st.lines) {
        need(Voices.key(who, st.id), text);
        Voices.sentences(text).forEach(s => need(Voices.key(who, st.id), s));
      }
      st.qs.forEach(q => need('NAR', q.q));
    }
  }
  for (let n = 1; n <= 100; n++) need('NAR', 'Number ' + n + '.');
});

test('Plan: question group introductions exist for every position in the exam', () => {
  const st = Bank.sets[3][0];
  for (let a = 32; a <= 68; a += 3) {
    const text = Items.intro(st, [a, a + 1, a + 2]);
    assert.ok(byId.has(Voices.clipId('NAR', text)), 'missing intro ' + text);
  }
});

test('Azure client: SSML escapes markup and spells out answer letters', () => {
  const x = az.ssml('en-US-JennyNeural', 'Tom & Jerry <meet> at "five"');
  assert.match(x, /Tom &amp; Jerry &lt;meet&gt; at &quot;five&quot;/);
  assert.match(x, /xml:lang="en-US"/);
  assert.match(az.ssml('en-GB-SoniaNeural', '(C)'), /<say-as interpret-as="characters">C<\/say-as>/);
  assert.match(az.ssml('en-GB-SoniaNeural', 'x'), /xml:lang="en-GB"/);
});

function sandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clips-'));
  const keyFile = path.join(dir, 'key.json');
  fs.writeFileSync(keyFile, JSON.stringify({ key: 'test-key', region: 'local' }));
  return { dir, keyFile, out: path.join(dir, 'audio'), usageFile: path.join(dir, 'usage.json') };
}
const quiet = () => {};

test('Generator: writes clips, manifest and resumes without repeating work', async () => {
  const s = sandbox();
  const srv = await mock.start();
  try {
    const opts = { tiers: [1], rpm: 100000, maxChars: 400000, concurrency: 2, keyFile: s.keyFile, endpoint: srv.url, out: s.out, usageFile: s.usageFile, limit: 60, backoff: 0 };
    const first = await run(opts, quiet);
    assert.equal(first.done, 60);
    assert.equal(first.failed.length, 0);
    const manifest = JSON.parse(fs.readFileSync(path.join(s.out, 'manifest.json'), 'utf8'));
    assert.equal(manifest.ids.length, 60);
    for (const id of manifest.ids) assert.ok(fs.existsSync(path.join(s.out, id + '.mp3')));
    const sent = srv.log.requests.length;
    assert.equal(sent, 60);
    srv.log.requests.forEach(r => { assert.equal(r.format, az.FORMAT); assert.equal(r.type, 'application/ssml+xml'); });
    const second = await run(opts, quiet);
    assert.equal(second.done, 0);
    assert.equal(srv.log.requests.length, sent);
  } finally { await srv.close(); fs.rmSync(s.dir, { recursive: true, force: true }); }
});

test('Generator: uses the planned voice for each clip', async () => {
  const s = sandbox();
  const srv = await mock.start();
  try {
    await run({ tiers: [1], rpm: 100000, maxChars: 400000, concurrency: 1, keyFile: s.keyFile, endpoint: srv.url, out: s.out, usageFile: s.usageFile, limit: 40, backoff: 0 }, quiet);
    const planned = plan.filter(c => c.tier === 1).slice(0, 40);
    const voices = new Set(srv.log.requests.map(r => r.voice));
    for (const c of planned) assert.ok(voices.has(az.VOICES[c.key]));
  } finally { await srv.close(); fs.rmSync(s.dir, { recursive: true, force: true }); }
});

test('Generator: rate limit responses are retried and not counted as failures', async () => {
  const s = sandbox();
  const srv = await mock.start({ rateLimitFirst: 3 });
  try {
    const r = await run({ tiers: [1], rpm: 100000, maxChars: 400000, concurrency: 1, keyFile: s.keyFile, endpoint: srv.url, out: s.out, usageFile: s.usageFile, limit: 5, backoff: 0 }, quiet);
    assert.equal(r.done, 5);
    assert.equal(r.failed.length, 0);
    assert.ok(srv.log.requests.length > 5);
  } finally { await srv.close(); fs.rmSync(s.dir, { recursive: true, force: true }); }
});

test('Generator: a rejected key stops the run at once and writes nothing', async () => {
  const s = sandbox();
  fs.writeFileSync(s.keyFile, JSON.stringify({ key: 'wrong', region: 'local' }));
  const srv = await mock.start();
  try {
    await assert.rejects(run({ tiers: [1], rpm: 100000, maxChars: 400000, concurrency: 1, keyFile: s.keyFile, endpoint: srv.url, out: s.out, usageFile: s.usageFile, limit: 5, backoff: 0 }, quiet), /auth rejected/);
    assert.equal(srv.log.requests.length, 0);
    assert.equal(fs.readdirSync(s.out).filter(f => f.endsWith('.mp3')).length, 0);
  } finally { await srv.close(); fs.rmSync(s.dir, { recursive: true, force: true }); }
});

test('Generator: the character budget caps a run and is remembered between runs', async () => {
  const s = sandbox();
  const srv = await mock.start();
  try {
    const base = { tiers: [1], rpm: 100000, concurrency: 1, keyFile: s.keyFile, endpoint: srv.url, out: s.out, usageFile: s.usageFile, limit: 200, backoff: 0 };
    const r = await run(Object.assign({ maxChars: 300 }, base), quiet);
    assert.ok(r.done > 0 && r.done < 200);
    const usage = JSON.parse(fs.readFileSync(s.usageFile, 'utf8'));
    const counted = Object.values(usage)[0];
    assert.ok(counted > 0 && counted <= 300, 'counted ' + counted);
    const second = await run(Object.assign({ maxChars: 300 }, base), quiet);
    const after = Object.values(JSON.parse(fs.readFileSync(s.usageFile, 'utf8')))[0];
    assert.ok(after >= counted);
    assert.ok(second.done >= 0);
  } finally { await srv.close(); fs.rmSync(s.dir, { recursive: true, force: true }); }
});

test('Generator: plan mode makes no requests and reports the cost', async () => {
  const s = sandbox();
  const srv = await mock.start();
  try {
    const r = await run({ plan: true, tiers: [1, 2, 3], keyFile: s.keyFile, endpoint: srv.url, out: s.out, usageFile: s.usageFile }, quiet);
    assert.equal(r.planned, plan.length);
    assert.equal(r.done, 0);
    assert.equal(srv.log.requests.length, 0);
    assert.ok(r.chars > 100000);
  } finally { await srv.close(); fs.rmSync(s.dir, { recursive: true, force: true }); }
});
