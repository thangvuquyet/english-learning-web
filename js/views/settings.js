App.register('settings', {
  render(root) {
    const { h } = U;
    const ic = n => Icon.svg(n);
    const p = Store.P();
    const s = Store.settings();
    const sw = (key, onChange) => { const b = h('button.switch' + (s[key] ? '.on' : ''), { type: 'button', 'aria-pressed': String(!!s[key]), onclick: () => { s[key] = !s[key]; b.classList.toggle('on', s[key]); Store.save(true); onChange && onChange(); } }); return b; };
    const row = (t, d, ctl) => {
      const target = ctl.matches('input,select,button.switch') ? ctl : ctl.querySelector('input:not([type=file]),select');
      if (target) target.setAttribute('aria-label', t);
      if (ctl.matches('.seg')) { ctl.setAttribute('role', 'group'); ctl.setAttribute('aria-label', t); }
      return h('div.set-row', h('div.grow', h('div.t', t), d ? h('div.d', d) : null), ctl);
    };
    root.appendChild(UI.pageHead('Cài đặt', 'Áp dụng cho ' + U.short(p.name) + ' trên máy này.'));
    let offSync = null;
    if (Sync.enabled) {
      const box = h('div.card.mb.sync-card');
      const draw = () => {
        const st = Sync.state;
        const label = { loading: 'Đang kết nối', signedOut: 'Chưa đăng nhập', syncing: 'Đang đồng bộ', synced: 'Đã đồng bộ', error: 'Lỗi đồng bộ' }[st.status] || '';
        U.clear(box);
        box.append(...[
          h('div.card-h', h('span.tile-ic.sm', ic('repeat')), h('div.grow', h('h3', 'Đồng bộ nhiều máy'), h('div.small.muted', st.user ? st.user.email + (st.at ? ' · cập nhật ' + U.ago(st.at) : '') : 'Đăng nhập cùng một tài khoản Google trên mỗi máy để tiến độ tự cập nhật.')), h('span.pill' + (st.status === 'synced' ? '.ok' : st.status === 'error' ? '.bad' : ''), { role: 'status' }, label)),
          st.error ? h('div.callout.warn', ic('alert'), h('div', st.error)) : null,
          h('div.row.wrap.mt', st.user ? [h('button.btn.secondary', { onclick: () => Sync.push() }, ic('repeat'), 'Đồng bộ ngay'), h('button.btn.ghost', { onclick: () => Sync.signOut() }, 'Đăng xuất')] : h('button.btn', { onclick: () => Sync.signIn() }, ic('users'), 'Đăng nhập Google'))
        ].filter(Boolean));
      };
      draw();
      offSync = Sync.on(draw);
      root.appendChild(box);
    }

    const nameInp = h('input.input', { value: p.name, maxlength: 28, style: { maxWidth: '260px' }, onchange: e => { if (e.target.value.trim()) { p.name = e.target.value.trim(); p.edited = Date.now(); Store.save(true); FX.toast('Đã đổi tên'); } } });
    const tgt = h('div.seg', [800, 850, 900, 950].map(v => h('button' + (p.target === v ? '.on' : ''), { onclick: e => { p.target = v; p.edited = Date.now(); Store.save(true); [...tgt.children].forEach(x => x.classList.toggle('on', x === e.currentTarget)); } }, v)));
    const goal = h('div.seg', [[30, '15p'], [60, '30p'], [90, '45p'], [120, '60p']].map(([v, t]) => h('button' + (p.goal === v ? '.on' : ''), { onclick: e => { p.goal = v; p.edited = Date.now(); Store.save(true); [...goal.children].forEach(x => x.classList.toggle('on', x === e.currentTarget)); } }, t)));
    const dateErr = h('div.who-err', { role: 'alert' }, p.examDate && p.examDate < U.dayKey() ? 'Ngày thi đã qua, hãy chọn ngày mới.' : null);
    const date = h('input.input', { type: 'date', value: p.examDate || '', min: U.dayKey(), style: { maxWidth: '200px' }, onchange: e => { const v = e.target.value; if (v && v < U.dayKey()) { dateErr.textContent = 'Ngày thi phải từ hôm nay trở đi.'; e.target.value = p.examDate || ''; return; } dateErr.textContent = ''; p.examDate = v; p.edited = Date.now(); Store.save(true); } });
    root.appendChild(h('div.card', h('div.card-h', Art.avatar(p.id, 'md', { ring: true }), h('h3', 'Hồ sơ học')),
      row('Tên hiển thị', null, nameInp),
      row('Điểm mục tiêu', 'Cần đúng khoảng ' + Math.round(Score.needAcc(p.target) * 100) + '% số câu', tgt),
      row('Mục tiêu mỗi ngày', 'XP mỗi ngày (khoảng thời gian học)', goal),
      row('Ngày thi dự kiến', 'Hiện đếm ngược trên trang chủ', h('div.col.g4', date, dateErr))));

    const theme = h('div.seg', [['auto', 'Tự động'], ['light', 'Sáng'], ['dark', 'Tối']].map(([k, t]) => h('button' + ((s.theme || 'auto') === k ? '.on' : ''), { onclick: e => { s.theme = k; Store.save(true); App.applyTheme(); UI.topbar(App.TITLES.settings); [...theme.children].forEach(x => x.classList.toggle('on', x === e.currentTarget)); } }, t)));
    root.appendChild(h('div.card.mt', h('div.card-h', h('span.tile-ic.sm', ic('moon')), h('h3', 'Giao diện')), row('Chế độ màu', 'Tự động theo cài đặt của máy, hoặc chọn sáng, tối', theme)));
    const voices = Speech.enVoices();
    const vsel = h('select.select', { style: { maxWidth: '300px' }, onchange: e => { s.voice = e.target.value; Store.save(true); Speech.speak('The quarterly report is due on Friday afternoon.'); } }, h('option', { value: '' }, 'Tự chọn giọng tốt nhất'), voices.map(m => h('option', { value: m.v.name, selected: s.voice === m.v.name }, m.v.name + ' · ' + (Speech.ACC_VI[m.accent] || m.accent) + (m.gender ? (m.gender === 'f' ? ' · nữ' : ' · nam') : ''))));
    const acc = h('div.seg', [['mix', 'Trộn 4 giọng'], ['us', 'Mỹ'], ['uk', 'Anh, Úc']].map(([k, t]) => h('button' + (s.accent === k ? '.on' : ''), { onclick: e => { s.accent = k; Store.save(true); [...acc.children].forEach(x => x.classList.toggle('on', x === e.currentTarget)); } }, t)));
    const rate = h('input', { type: 'range', min: '0.7', max: '1.2', step: '0.05', value: s.rate, style: { width: '180px' }, oninput: e => { s.rate = +e.target.value; rateV.textContent = s.rate.toFixed(2) + '×'; }, onchange: () => { Store.save(true); Speech.speak('Please submit your expense report by the end of the month.'); } });
    const rateV = h('span.small.muted', (+s.rate).toFixed(2) + '×');
    const accCount = U.uniq(voices.map(v => v.accent)).length;
    root.appendChild(h('div.card.mt', h('div.card-h', h('span.tile-ic.sm', ic('headphones')), h('h3', 'Giọng đọc')),
      Clips.size ? row('Giọng chuẩn có sẵn', 'Bản thu cố định, nghe giống nhau trên mọi máy và không cần cài giọng. Tắt để dùng giọng của trình duyệt.', sw('clips')) : null,
      voices.length || Clips.size ? null : h('div.callout.warn', ic('alert'), h('div', 'Chưa tìm thấy giọng tiếng Anh. Hãy dùng Chrome hoặc Edge, hoặc cài thêm giọng tiếng Anh trong Windows.')),
      row('Giọng trong bài nghe', 'Đề TOEIC dùng 4 giọng: Mỹ, Anh, Canada, Úc. Máy này có ' + voices.length + ' giọng, ' + accCount + ' kiểu giọng.', acc),
      row('Giọng đọc từ, câu ví dụ', null, vsel),
      row('Tốc độ đọc', null, h('div.row', rate, rateV)),
      voices.length < 4 ? h('div.callout.mt', ic('info'), h('div', 'Mẹo: Microsoft Edge có nhiều giọng thần kinh (Aria, Guy, Sonia, Natasha…) nghe rất tự nhiên. Chrome có giọng Google Mỹ và Anh.')) : null));

    root.appendChild(h('div.card.mt', h('div.card-h', h('span.tile-ic.sm', ic('sliders')), h('h3', 'Học tập')),
      row('Bài nói trong bài học', 'Có câu đọc to (AI chấm) trong bài từ vựng', sw('speakOn')),
      row('Đồng hồ 20 giây Part 5', 'Giúp luyện tốc độ như khi thi', sw('p5timer')),
      row('Âm thanh hiệu ứng', null, sw('sound')),
      row('Hiệu ứng chuyển động', 'Pháo giấy, màn hình chúc mừng', sw('motion', () => document.body.classList.toggle('reduce-motion', !s.motion)))));

    const keyInp = h('input.input', { type: 'password', 'aria-label': 'API key Claude', value: s.aiKey || '', placeholder: 'sk-ant-…', autocomplete: 'off', spellcheck: 'false', style: { maxWidth: '360px' } });
    root.appendChild(h('div.card.mt', h('div.card-h', h('span.tile-ic.sm.ai', ic('ai')), h('div', h('h3', 'AI nhận xét bài nói (tùy chọn)'), h('div.small.muted', 'Dùng Claude của Anthropic để sửa ngữ pháp và viết lại câu trả lời ở mục Trả lời câu hỏi'))),
      h('p.small', 'Chấm phát âm không cần mục này. Chỉ phần nhận xét nội dung bài nói mới cần API key Claude của riêng bạn (tạo tại console.anthropic.com, tính phí theo lượt dùng, mỗi lượt chỉ vài trăm đồng). Key chỉ lưu trong trình duyệt máy này và được gửi thẳng tới Anthropic khi bạn bấm chấm. Lời nói của bạn (dạng chữ) cũng được gửi tới Anthropic để nhận xét.'),
      h('div.row.wrap.mt', keyInp,
        h('button.btn', { onclick: () => { s.aiKey = keyInp.value.trim(); Store.save(true); FX.toast(s.aiKey ? 'Đã lưu key' : 'Đã xóa key'); } }, 'Lưu'),
        h('button.btn.ghost', { 'aria-label': 'Hiện hoặc ẩn key', title: 'Hiện hoặc ẩn key', onclick: () => { keyInp.type = keyInp.type === 'password' ? 'text' : 'password'; } }, ic('eye')),
        s.aiKey ? h('button.btn.ghost', { onclick: () => { s.aiKey = ''; keyInp.value = ''; Store.save(true); FX.toast('Đã xóa key'); } }, ic('trash'), 'Xóa') : null)));

    const fileInp = h('input', { type: 'file', accept: '.json,application/json', style: { display: 'none' }, onchange: async e => {
      const f = e.target.files[0]; if (!f) return;
      try { const txt = await f.text(); if (!(await FX.confirm('Khôi phục từ file?', 'Dữ liệu hiện tại của cả hai người trên máy này sẽ được thay bằng file sao lưu.', 'Khôi phục', 'Thôi'))) return; Store.importJSON(txt); FX.toast('Đã khôi phục'); App.refresh(); } catch (err) { FX.toast('File không hợp lệ'); }
    } });
    root.appendChild(h('div.card.mt', h('div.card-h', h('span.tile-ic.sm', ic('save')), h('h3', 'Dữ liệu')),
      row('Sao lưu', 'Tải file chứa tiến độ của cả hai người. Dùng để chuyển sang máy khác.', h('button.btn.secondary', { onclick: () => { const blob = new Blob([Store.exportJSON()], { type: 'application/json' }); const a = h('a', { href: URL.createObjectURL(blob), download: 'pawlish-toeic-' + U.dayKey() + '.json' }); document.body.appendChild(a); a.click(); a.remove(); } }, ic('download'), 'Tải file')),
      row('Khôi phục', 'Nạp lại file sao lưu', h('div', fileInp, h('button.btn.secondary', { onclick: () => fileInp.click() }, ic('upload'), 'Chọn file'))),
      Sync.state.user ? null : row('Gửi tiến độ cho người kia', 'Khi hai người học trên hai máy', h('button.btn.secondary', { onclick: () => App.go('couple') }, ic('link'), 'Mở Cùng nhau')),
      row('Học lại từ đầu (' + U.short(p.name) + ')', 'Xóa tiến độ của riêng ' + U.short(p.name) + ', giữ tên và mục tiêu', h('button.btn.secondary', { style: { color: 'var(--bad-d)' }, onclick: async () => { if (await FX.confirm('Xóa tiến độ của ' + U.short(p.name) + '?', Sync.state.user ? 'Việc xóa áp dụng cho mọi máy đang đồng bộ và không thể hoàn tác. Nên tải file sao lưu trước.' : Sync.enabled ? 'Chỉ xóa trên máy này. Khi đăng nhập đồng bộ, tiến độ đã lưu trên Google sẽ được tải về lại.' : 'Không thể hoàn tác. Nên tải file sao lưu trước.', 'Xóa tiến độ', 'Thôi')) { Store.resetProfile(p.id); ExamDB.clearRun(); FX.toast('Đã đặt lại'); App.refresh(); } } }, ic('trash'), 'Đặt lại'))));
    root.appendChild(h('p.center.xs.muted.mt2', 'Pawlish · TOEIC Listening & Reading · ' + (Sync.enabled ? 'dữ liệu lưu trên máy, đồng bộ qua Google khi đăng nhập' : 'dữ liệu lưu cục bộ trên trình duyệt')));
    return offSync;
  }
});
