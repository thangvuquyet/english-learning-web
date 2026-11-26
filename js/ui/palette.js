const Palette = (() => {
  const { h } = U;
  const ic = n => Icon.svg(n);
  const PAGES = [['home', 'home', 'Hôm nay'], ['path', 'route', 'Lộ trình 900'], ['vocab', 'cards', 'Từ vựng'], ['review', 'repeat', 'Ôn thẻ đến hạn'], ['grammar', 'blocks', 'Ngữ pháp'], ['strat', 'bulb', 'Chiến thuật làm bài'], ['listen', 'headphones', 'Luyện Listening'], ['read', 'book', 'Luyện Reading'], ['speak', 'mic', 'Phát âm và Nói'], ['dictation', 'edit', 'Nghe chép chính tả'], ['mistakes', 'target', 'Sổ lỗi sai'], ['tests', 'exam', 'Thi thử'], ['couple', 'users', 'Cùng nhau'], ['stats', 'chart', 'Thống kê'], ['settings', 'sliders', 'Cài đặt']];
  const fold = U.fold;
  function items(raw) {
    const q = fold(raw.trim());
    const out = [];
    PAGES.forEach(([r, i, t]) => { if (!q || fold(t).includes(q) || r.includes(q)) out.push({ icon: i, t, d: 'Trang', go: () => App.go(r) }); });
    if (q.length >= 2) {
      D.topics.filter(t => fold(t.t + ' ' + t.en).includes(q)).slice(0, 3).forEach(t => out.push({ icon: t.icon || 'cards', t: t.t, d: 'Chủ đề từ vựng · ' + t.en, go: () => App.go('topic', t.id) }));
      (typeof GRAMMAR !== 'undefined' ? GRAMMAR : []).filter(g => fold(g.t + ' ' + g.en).includes(q)).slice(0, 4).forEach(g => out.push({ icon: 'blocks', t: g.t, d: 'Ngữ pháp', go: () => App.go('gram', g.id) }));
      D.search(raw.trim()).filter((w, i, a) => a.findIndex(x => x.w.toLowerCase() === w.w.toLowerCase()) === i).slice(0, 7).forEach(w => out.push({ icon: 'cards', t: w.w, d: w.vi, sub: w.ipa, go: () => UI.openWord(w) }));
    }
    return out.slice(0, 12);
  }
  let openNow = false;
  function open() {
    if (openNow || !Store.P()) return;
    openNow = true;
    let list = [], sel = 0;
    const inp = h('input', { placeholder: 'Tìm trang, từ vựng, bài ngữ pháp…', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Tìm nhanh' });
    const box = h('div.pal-list');
    let close = () => {};
    function draw() {
      U.clear(box);
      if (!list.length) { box.appendChild(h('div.pal-empty', 'Không có kết quả. Kho từ gồm ' + D.words.length.toLocaleString('vi-VN') + ' từ công sở hay gặp trong TOEIC, chưa gồm nhiều từ cơ bản.')); return; }
      list.forEach((it, i) => box.appendChild(h('div.pal-item' + (i === sel ? '.on' : ''), { onclick: () => run(it), onmousemove: () => { if (sel !== i) { sel = i; mark(); } } },
        h('span.tile-ic.sm', ic(it.icon)), h('div.grow', h('div.t', it.t, it.sub ? h('span.ipa.small', { style: { marginLeft: '8px' } }, it.sub) : null), h('div.d', it.d)), i === sel ? h('kbd', 'Enter') : null)));
    }
    function mark() {
      [...box.children].forEach((c, i) => { c.classList.toggle('on', i === sel); const k = c.querySelector('kbd'); if (k) k.remove(); if (i === sel) c.appendChild(h('kbd', 'Enter')); });
      const cur = box.children[sel];
      if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
    }
    function run(it) { close(); setTimeout(() => it.go(), 60); }
    inp.addEventListener('input', () => { list = items(inp.value); sel = 0; draw(); });
    inp.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(list.length - 1, sel + 1); mark(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); mark(); }
      else if (e.key === 'Enter' && list[sel]) { e.preventDefault(); run(list[sel]); }
    });
    list = items('');
    draw();
    close = FX.modal(h('div', h('div.pal-in', ic('search'), inp, h('kbd', 'Esc')), box), { cls: 'palette', onClose: () => { openNow = false; } });
    setTimeout(() => inp.focus(), 40);
  }
  return { open };
})();
