const Voices = (() => {
  const ACC = ['US', 'UK', 'AU', 'CA'];
  const SLOT = { W: [0, 'F'], M: [1, 'M'], W2: [2, 'F'], M2: [3, 'M'] };
  const SENT = /[^.!?]+[.!?]+["')\]]*/g;
  const norm = t => String(t).replace(/\*/g, '').replace(/\s+/g, ' ').trim();
  const accents = seed => U.shuffle(ACC, U.rng('vc:' + seed));
  function key(role, seed) {
    if (!role || role === 'N') return 'NAR';
    const s = SLOT[role] || SLOT.W;
    return accents(seed)[s[0]] + '-' + s[1];
  }
  function defaultKey(text) {
    const t = norm(text);
    if (!/\s/.test(t) || t.length < 14) return 'US-F';
    return U.hash('dk:' + t) % 2 ? 'UK-F' : 'US-F';
  }
  function split(text) {
    const m = /^\(([A-D])\)\s+([\s\S]+)$/.exec(String(text));
    return m ? { letter: '(' + m[1] + ')', body: norm(m[2]) } : { letter: null, body: norm(text) };
  }
  function sentences(text) {
    const t = norm(text);
    return (t.match(SENT) || [t]).map(s => s.trim()).filter(Boolean);
  }
  function clipId(k, text) {
    const t = norm(text);
    return U.hash(k + '|' + t).toString(36) + U.hash(t + '|' + k + '#').toString(36);
  }
  return { ACC, key, defaultKey, norm, split, sentences, clipId };
})();
