const Merge = (() => {
  const copy = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
  const keys = (a, b) => [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])];
  const num = x => +x || 0;
  const max = (x, y) => Math.max(num(x), num(y));
  const text = x => Sync.stable(x === undefined ? null : x);
  function prefer(x, y, rank) {
    if (x === undefined || x === null) return copy(y);
    if (y === undefined || y === null) return copy(x);
    const rx = rank(x), ry = rank(y);
    for (let i = 0; i < rx.length; i++) {
      if (rx[i] > ry[i]) return copy(x);
      if (ry[i] > rx[i]) return copy(y);
    }
    return copy(text(x) >= text(y) ? x : y);
  }
  function record(a, b, join) {
    const out = {};
    keys(a, b).forEach(k => {
      const x = a ? a[k] : undefined, y = b ? b[k] : undefined;
      out[k] = x === undefined ? copy(y) : y === undefined ? copy(x) : join(x, y);
    });
    return out;
  }
  const highest = (a, b) => record(a, b, max);
  const earliest = (a, b) => record(a, b, (x, y) => Math.min(x, y));
  const newest = (o, limit) => Object.fromEntries(Object.keys(o).sort().slice(-limit).map(k => [k, o[k]]));
  const KEEP_MAX = ['at', 'c', 'p', 'best'];
  function entry(x, y) {
    if (typeof x === 'number' && typeof y === 'number') return Math.max(x, y);
    if (!x || !y || typeof x !== 'object' || typeof y !== 'object') return prefer(x, y, () => []);
    const latest = prefer(x, y, e => [num(e.at || e.c), num(e.p), num(e.best)]);
    const rest = text(latest) === text(x) ? y : x;
    const out = Object.assign({}, copy(rest), latest);
    KEEP_MAX.forEach(k => { if (typeof x[k] === 'number' && typeof y[k] === 'number') out[k] = Math.max(x[k], y[k]); });
    return out;
  }
  function day(x, y) {
    const out = {};
    keys(x, y).forEach(k => {
      const a = x[k], b = y[k];
      if (a === undefined) out[k] = copy(b);
      else if (b === undefined) out[k] = copy(a);
      else if (k === 'claimed') out[k] = earliest(a, b);
      else if (typeof a === 'number' && typeof b === 'number') out[k] = Math.max(a, b);
      else out[k] = prefer(a, b, () => []);
    });
    return out;
  }
  function mistakes(a, b, fixed) {
    const all = record(a, b, (x, y) => prefer(x, y, m => [num(m.t || m.at), num(m.n)]));
    Object.keys(all).forEach(k => { if (num(fixed[k]) >= num(all[k].t || all[k].at)) delete all[k]; });
    return all;
  }
  function tests(a, b) {
    const byId = {};
    [...(a || []), ...(b || [])].forEach(t => { byId[t.id] = prefer(byId[t.id], t, x => [num(x.at)]); });
    return Object.values(byId).sort((x, y) => x.at - y.at || (x.id < y.id ? -1 : 1)).slice(-60);
  }
  function run(days, last) {
    let n = 0;
    for (let k = last; k && num(days[k]) > 0; k = U.addDays(k, -1)) n++;
    return n;
  }
  function words(o) {
    const list = Object.keys(o);
    if (list.length <= 400) return o;
    return Object.fromEntries(list.sort((x, y) => num(o[y].n) - num(o[x].n) || (x < y ? -1 : 1)).slice(0, 400).map(k => [k, o[k]]));
  }
  function profile(a, b, defaults) {
    if (!a) return copy(b);
    if (!b) return copy(a);
    if (num(a.resetAt) > num(b.updated) && num(a.resetAt) > num(b.resetAt)) return copy(a);
    if (num(b.resetAt) > num(a.updated) && num(b.resetAt) > num(a.resetAt)) return copy(b);
    const out = {};
    keys(a, b).forEach(k => { out[k] = prefer(a[k], b[k], () => []); });
    ['name', 'target', 'examDate', 'goal'].forEach(k => {
      const ea = num(a.edited), eb = num(b.edited);
      if (ea !== eb) out[k] = copy(ea > eb ? a[k] : b[k]);
      else if (defaults && a[k] === defaults[k]) out[k] = copy(b[k]);
      else if (defaults && b[k] === defaults[k]) out[k] = copy(a[k]);
    });
    out.created = Math.min(num(a.created) || Infinity, num(b.created) || Infinity);
    if (!isFinite(out.created)) out.created = 0;
    out.updated = max(a.updated, b.updated);
    if (a.edited || b.edited) out.edited = max(a.edited, b.edited);
    if (a.resetAt || b.resetAt) out.resetAt = max(a.resetAt, b.resetAt);
    out.days = highest(a.days, b.days);
    out.mins = highest(a.mins, b.mins);
    out.xp = Math.max(num(a.xp), num(b.xp), Object.values(out.days).reduce((n, v) => n + num(v), 0));
    const streak = prefer(a.streak, b.streak, s => [s.last || '', num(s.n), -num(s.freeze)]);
    if (streak) {
      streak.n = max(streak.n, run(out.days, streak.last));
      streak.best = Math.max(max(a.streak && a.streak.best, b.streak && b.streak.best), streak.n);
    }
    out.streak = streak;
    out.cards = record(a.cards, b.cards, (x, y) => prefer(x, y, c => [num(c.last), num(c.reps)]));
    ['topics', 'grammar', 'units', 'strat'].forEach(k => { out[k] = record(a[k], b[k], entry); });
    out.parts = record(a.parts, b.parts, (x, y) => prefer(x, y, r => [num(r.n), (r.h || []).length]));
    out.tags = record(a.tags, b.tags, (x, y) => prefer(x, y, r => [num(r.n)]));
    out.seen = highest(a.seen, b.seen);
    out.fixed = highest(a.fixed, b.fixed);
    out.miss = mistakes(a.miss, b.miss, out.fixed);
    out.tests = tests(a.tests, b.tests);
    out.level0 = prefer(a.level0, b.level0, l => [num(l.at)]) || null;
    const speak = prefer(a.speak, b.speak, s => [num(s.n), num(s.sum)]);
    if (speak) {
      speak.best = max(a.speak && a.speak.best, b.speak && b.speak.best);
      speak.sounds = record(a.speak && a.speak.sounds, b.speak && b.speak.sounds, (x, y) => prefer(x, y, r => [num(r.err), num(r.at)]));
      speak.words = words(record(a.speak && a.speak.words, b.speak && b.speak.words, (x, y) => prefer(x, y, r => [num(r.n), num(r.ok)])));
    }
    out.speak = speak;
    out.stats = highest(a.stats, b.stats);
    out.badges = earliest(a.badges, b.badges);
    out.daily = newest(record(a.daily, b.daily, day), 30);
    const ahead = num(a.updated) - num(b.updated);
    out.predHist = newest(record(a.predHist, b.predHist, (x, y) => ahead > 0 ? x : ahead < 0 ? y : max(x, y)), 120);
    return out;
  }
  function notes(a, b) {
    const byKey = {};
    [...(a || []), ...(b || [])].forEach(n => {
      const key = n.from + ':' + n.at;
      const old = byKey[key];
      byKey[key] = old ? Object.assign({}, prefer(old, n, () => []), { read: !!(old.read || n.read), sent: max(old.sent, n.sent) }) : copy(n);
    });
    return Object.values(byKey).sort((x, y) => x.at - y.at || (x.from < y.from ? -1 : 1)).slice(-80);
  }
  function db(a, b, defaults = {}) {
    const profiles = {};
    keys(a.profiles, b.profiles).forEach(id => { profiles[id] = profile(a.profiles && a.profiles[id], b.profiles && b.profiles[id], defaults[id]); });
    return {
      v: 1,
      setup: !!(a.setup || b.setup),
      profiles,
      notes: notes(a.notes, b.notes),
      snaps: record(a.snaps, b.snaps, (x, y) => prefer(x, y, s => [num(s && s.at)]))
    };
  }
  return { db, profile };
})();
