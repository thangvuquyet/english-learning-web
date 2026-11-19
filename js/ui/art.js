const Art = (() => {
  const { h } = U;
  const OPT = {
    cat: { collar: '#3048E0', tag: '#F2B705' },
    dog: { collar: '#7B5CE6', tag: '#F2B705' }
  };
  function mascot(kind = 'cat', mood = 'happy', size = '') {
    const k = kind === 'dog' ? 'dog' : 'cat';
    const el = h('div.mascot' + (size ? '.' + size : '') + '.' + k, { dataset: { mood } });
    el.innerHTML = Mascot.svg(k, OPT[k]);
    return el;
  }
  const kindOf = id => (Store.member(id) || {}).animal === 'dog' ? 'dog' : 'cat';
  function avatar(id, size = 'md', opts = {}) {
    const m = Store.member(id);
    const k = m.animal === 'dog' ? 'dog' : 'cat';
    const el = h('span.avatar.' + size + (opts.ring ? '.ringed' : ''), { style: { '--c': m.color, '--cs': m.soft }, title: opts.title || '', dataset: { mood: 'happy' } });
    el.innerHTML = Mascot.svg(k, OPT[k]).replace('viewBox="0 0 200 200"', 'viewBox="' + Mascot.headBox + '"').replace(/<ellipse class="shadow"[^>]*\/>/, '');
    if (opts.dot) el.appendChild(h('i.dot'));
    return el;
  }
  function brandMark(size = 36) {
    const el = h('span.brand-mark');
    el.style.width = el.style.height = size + 'px';
    el.innerHTML = `<svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true"><defs><linearGradient id="bmg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4C64FF"/><stop offset="1" stop-color="#2133B8"/></linearGradient></defs><rect width="64" height="64" rx="17" fill="url(#bmg)"/><circle cx="16.5" cy="25" r="5.2" fill="#fff"/><circle cx="26.5" cy="16.5" r="5.2" fill="#fff"/><circle cx="37.5" cy="16.5" r="5.2" fill="#fff"/><circle cx="47.5" cy="25" r="5.2" fill="#C6F36B"/><path d="M22 30.5h20a8 8 0 0 1 8 8v3a8 8 0 0 1-8 8h-9l-6.5 5.5v-5.5H22a8 8 0 0 1-8-8v-3a8 8 0 0 1 8-8Z" fill="#fff"/><path d="M23.5 38.5h17M23.5 43h11" stroke="#2D45D6" stroke-width="2.6" stroke-linecap="round"/></svg>`;
    return el;
  }
  function duo(opts = {}) {
    return h('div.duo' + (opts.size ? '.' + opts.size : ''), mascot('cat', opts.catMood || 'happy'), mascot('dog', opts.dogMood || 'happy'));
  }
  function medal(icon, tone = 'gold') {
    return h('div.medal-x.' + tone, h('div.mx-ring'), h('div.mx-core', Icon.svg(icon)));
  }
  return { mascot, avatar, brandMark, duo, medal, kindOf };
})();
