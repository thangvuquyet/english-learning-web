const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { loadApp } = require('../tools/lib.cjs');

const ROOT = path.resolve(__dirname, '..');
const pick = f => /^js\/data\//.test(f) || /^js\/core\/(util|sync|merge|store|srs|score)\.js$/.test(f);
const plain = x => JSON.parse(JSON.stringify(x));
const flush = () => new Promise(r => setImmediate(r));
const tick = () => new Promise(r => setTimeout(r, 3));

function cloud() {
  const watchers = new Set();
  const box = { json: null, writes: 0 };
  box.adapter = () => {
    let userCb = null;
    const waiting = new Set();
    const api = {
      online: true,
      denied: false,
      onUser(cb) { userCb = cb; cb(null); return Promise.resolve(); },
      signIn() { userCb({ id: 'u1', email: 'tester@example.test' }); return Promise.resolve(); },
      signOut() { userCb(null); return Promise.resolve(); },
      watch(id, next, fail) {
        const w = () => { if (api.online) next(box.json); else waiting.add(w); };
        if (api.denied) queueMicrotask(() => fail({ code: 'permission-denied' }));
        else { watchers.add(w); queueMicrotask(w); }
        return () => { watchers.delete(w); waiting.delete(w); };
      },
      async update(id, change) {
        if (!api.online) throw { code: 'unavailable' };
        if (api.denied) throw { code: 'permission-denied' };
        const next = change(box.json);
        if (next == null) return;
        box.json = next;
        box.writes++;
        watchers.forEach(w => queueMicrotask(w));
      },
      reconnect() { api.online = true; const list = [...waiting]; waiting.clear(); list.forEach(w => w()); }
    };
    return api;
  };
  return box;
}

function device(server) {
  const app = loadApp(ROOT, pick);
  const [Store, Sync, Merge, SRS, U] = ['Store', 'Sync', 'Merge', 'SRS', 'U'].map(n => app.get(n));
  let queue = [], id = 0;
  app.sandbox.setTimeout = fn => { queue.push({ id: ++id, fn }); return id; };
  app.sandbox.clearTimeout = i => { queue = queue.filter(t => t.id !== i); };
  const d = { Store, Sync, Merge, SRS, U, get busy() { return queue.length; }, run() { const t = queue.shift(); if (t) t.fn(); } };
  d.connect = () => {
    d.net = server.adapter();
    Store.onChange(() => Sync.changed());
    Sync.start({ name: 'toeic', adapter: d.net, hooks: { read: Store.portable, merge: (a, b) => Merge.db(a, b, Store.defaults()), write: Store.adopt } });
  };
  d.me = () => Store.P();
  return d;
}

async function settle(...devices) {
  for (let round = 0; round < 60; round++) {
    await flush();
    if (!devices.some(d => d.busy)) return;
    devices.forEach(d => d.run());
  }
  assert.fail('devices keep writing and never settle');
}

const same = (a, b) => assert.equal(a.Sync.stable(a.Store.portable()), b.Sync.stable(b.Store.portable()));

async function study(d, ids, xp) {
  await tick();
  const p = d.me();
  ids.forEach(w => { p.cards[w] = d.SRS.grade(d.SRS.newCard(), 3); });
  d.Store.addXP(xp);
}

async function pair() {
  const server = cloud();
  const a = device(server), b = device(server);
  a.Store.finishSetup({ me: 'meo', target: 900 });
  await study(a, ['w1', 'w2'], 40);
  a.connect();
  await a.Sync.signIn();
  await settle(a);
  b.connect();
  await b.Sync.signIn();
  await settle(a, b);
  b.Store.chooseMe('meo');
  await settle(a, b);
  return { server, a, b };
}

test('Sync: a new machine receives the progress and then stops writing', async () => {
  const { server, a, b } = await pair();
  assert.deepEqual(Object.keys(b.me().cards).sort(), ['w1', 'w2']);
  assert.equal(b.me().target, 900);
  assert.equal(b.me().xp, a.me().xp);
  assert.equal(b.Store.db.setup, true);
  same(a, b);
  const before = server.writes;
  a.Sync.changed();
  b.Sync.changed();
  await settle(a, b);
  assert.equal(server.writes, before);
  assert.equal(a.Sync.state.status, 'synced');
});

test('Sync: study on one machine shows up on the other, both people stay separate', async () => {
  const { a, b } = await pair();
  b.Store.setActive('cho');
  await study(b, ['w9'], 15);
  await study(a, ['w3'], 20);
  await settle(a, b);
  same(a, b);
  assert.deepEqual(Object.keys(a.Store.get('meo').cards).sort(), ['w1', 'w2', 'w3']);
  assert.deepEqual(Object.keys(a.Store.get('cho').cards), ['w9']);
  assert.equal(a.Store.db.active, 'meo');
  assert.equal(b.Store.db.active, 'cho');
});

test('Sync: offline study on both machines is combined after reconnecting', async () => {
  const { a, b } = await pair();
  b.net.online = false;
  await study(b, ['off1'], 10);
  b.Store.record(5, false, 'qb', 'vocab');
  await study(a, ['on1'], 25);
  a.Store.record(5, false, 'qa', 'vocab');
  await settle(a, b);
  assert.equal(b.Sync.state.status, 'error');
  b.net.reconnect();
  await b.Sync.push();
  await settle(a, b);
  same(a, b);
  assert.deepEqual(Object.keys(a.me().cards).sort(), ['off1', 'on1', 'w1', 'w2']);
  assert.deepEqual(Object.keys(a.me().miss).sort(), ['qa', 'qb']);
  assert.equal(b.Sync.state.status, 'synced');
});

test('Sync: a mistake fixed on one machine does not come back from a stale one', async () => {
  const { a, b } = await pair();
  a.Store.record(5, false, 'q1', 'vocab');
  await settle(a, b);
  assert.equal(b.me().miss.q1.n, 1);
  b.net.online = false;
  await tick();
  a.Store.record(5, true, 'q1', 'vocab');
  await settle(a, b);
  b.net.reconnect();
  await b.Sync.push();
  await settle(a, b);
  assert.equal(a.me().miss.q1, undefined);
  assert.equal(b.me().miss.q1, undefined);
});

test('Sync: resetting a profile reaches the other machine', async () => {
  const { a, b } = await pair();
  await tick();
  a.Store.resetProfile('meo');
  await settle(a, b);
  same(a, b);
  assert.equal(b.Store.get('meo').xp, 0);
  assert.deepEqual(Object.keys(b.Store.get('meo').cards), []);
  assert.equal(b.Store.get('meo').target, 900);
});

test('Sync: resetting test data before signing in never wipes the shared progress', async () => {
  const { server, a } = await pair();
  const c = device(server);
  c.Store.finishSetup({ me: 'meo' });
  c.connect();
  await study(c, ['trial'], 5);
  await tick();
  c.Store.resetProfile('meo');
  await c.Sync.signIn();
  await settle(a, c);
  same(a, c);
  assert.deepEqual(Object.keys(a.Store.get('meo').cards).sort(), ['w1', 'w2']);
  assert.equal(c.Store.get('meo').xp, a.Store.get('meo').xp);
  assert.ok(a.Store.get('meo').xp >= 40);
});

test('Sync: a refused account reports the reason and recovers once allowed', async () => {
  const server = cloud();
  const a = device(server);
  a.Store.finishSetup({ me: 'meo' });
  a.connect();
  a.net.denied = true;
  await a.Sync.signIn();
  await settle(a);
  assert.equal(a.Sync.state.status, 'error');
  assert.match(a.Sync.state.error, /chưa được phép/);
  assert.equal(server.json, null);
  a.net.denied = false;
  await a.Sync.push();
  await settle(a);
  assert.equal(a.Sync.state.status, 'synced');
  assert.equal(a.Sync.state.error, '');
  const b = device(server);
  b.connect();
  await b.Sync.signIn();
  await settle(a, b);
  b.Store.chooseMe('meo');
  await study(b, ['late'], 5);
  await settle(a, b);
  assert.ok(a.me().cards.late);
});

test('Sync: nothing is sent before signing in', async () => {
  const server = cloud();
  const a = device(server);
  a.Store.finishSetup({ me: 'meo' });
  a.connect();
  await study(a, ['w1'], 5);
  await settle(a);
  assert.equal(server.writes, 0);
  assert.equal(a.Sync.state.status, 'signedOut');
});

function dbs() {
  const x = device(cloud()), y = device(cloud());
  x.Store.finishSetup({ me: 'meo' });
  y.Store.finishSetup({ me: 'cho' });
  const p = x.Store.get('meo'), q = y.Store.get('meo');
  p.updated = 100; q.updated = 200;
  p.cards.a = { st: 2, last: 50, reps: 3, due: 90 };
  q.cards.a = { st: 3, last: 80, reps: 4, due: 95 };
  p.topics.t = { at: 10, acc: .9 };
  q.topics.t = { at: 20, acc: .6 };
  p.grammar.g = { at: 20, best: .9 };
  q.grammar.g = { at: 30, best: .5 };
  p.units.u = { p: 40 };
  q.units.u = { c: 30, acc: .8 };
  p.predHist = { '2026-01-01': 700 };
  q.predHist = { '2026-01-01': 650 };
  p.tests.push({ id: 't1', at: 5, T: 600 });
  q.tests.push({ id: 't2', at: 6, T: 640 });
  p.badges.first = 9; q.badges.first = 4;
  x.Store.addNote('xin chao');
  y.Store.db.notes.push(Object.assign({}, plain(x.Store.db.notes[0]), { read: true }));
  for (let i = 1; i <= 25; i++) { p.daily['2026-01-' + String(i).padStart(2, '0')] = { claimed: {}, ok: i }; q.daily['2026-02-' + String(i).padStart(2, '0')] = { claimed: {}, ok: i }; }
  const m = (a, b) => x.Merge.db(a, b, x.Store.defaults());
  return { x, m, a: x.Store.portable(), b: y.Store.portable() };
}

test('Merge: order does not matter and repeating it changes nothing', () => {
  const { x, m, a, b } = dbs();
  const one = x.Sync.stable(m(a, b));
  assert.equal(x.Sync.stable(m(b, a)), one);
  assert.equal(x.Sync.stable(m(m(a, b), a)), one);
  assert.equal(x.Sync.stable(m(m(a, b), b)), one);
  assert.equal(x.Sync.stable(m(m(a, b), m(a, b))), one);
});

test('Merge: newest results win, best scores stay, history stays bounded', () => {
  const { m, a, b } = dbs();
  const p = plain(m(a, b)).profiles.meo;
  assert.equal(p.cards.a.reps, 4);
  assert.equal(p.topics.t.acc, .6);
  assert.deepEqual(p.grammar.g, { at: 30, best: .9 });
  assert.deepEqual(p.units.u, { c: 30, acc: .8, p: 40 });
  assert.equal(p.predHist['2026-01-01'], 650);
  assert.deepEqual(p.tests.map(t => t.id), ['t1', 't2']);
  assert.equal(p.badges.first, 4);
  assert.equal(plain(m(a, b)).notes.length, 1);
  assert.equal(plain(m(a, b)).notes[0].read, true);
  assert.equal(Object.keys(p.daily).length, 30);
  assert.ok(p.daily['2026-02-25']);
});

test('Merge: studying on a fresh machine before syncing keeps the long streak', () => {
  const old = device(cloud()), fresh = device(cloud());
  old.Store.finishSetup({ me: 'meo' });
  fresh.Store.finishSetup({ me: 'meo' });
  const today = old.U.dayKey();
  const p = old.Store.get('meo');
  for (let i = 1; i <= 10; i++) p.days[old.U.addDays(today, -i)] = 20;
  p.streak = { n: 10, last: old.U.addDays(today, -1), best: 10, freeze: 1 };
  p.xp = 200; p.updated = 1;
  fresh.Store.addXP(15);
  const merged = plain(old.Merge.db(fresh.Store.portable(), old.Store.portable(), old.Store.defaults())).profiles.meo;
  assert.equal(merged.streak.n, 11);
  assert.equal(merged.streak.best, 11);
  assert.equal(merged.streak.last, today);
  assert.equal(merged.xp, 215);
});
