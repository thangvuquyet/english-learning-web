const App = (() => {
  const views = {};
  const TITLES = { home: 'Hôm nay', path: 'Lộ trình 900', vocab: 'Từ vựng', topic: 'Từ vựng', learn: 'Học từ mới', review: 'Ôn tập', words: 'Kho từ', grammar: 'Ngữ pháp', gram: 'Ngữ pháp', listen: 'Listening', read: 'Reading', train: 'Luyện tập', practice: 'Luyện tập', dictation: 'Chép chính tả', speak: 'Phát âm & Nói', mistakes: 'Sổ lỗi sai', tests: 'Thi thử', result: 'Kết quả thi', couple: 'Cùng nhau', stats: 'Thống kê', settings: 'Cài đặt', strat: 'Chiến thuật', redo: 'Làm lại câu sai', exam: 'Phòng thi' };
  let current = null, cleanup = null, lastAct = Date.now();

  function register(name, view) { views[name] = view; }
  function parse() {
    const raw = location.hash.replace(/^#\/?/, '');
    const [path, qs] = raw.split('?');
    const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
    const query = {};
    (qs || '').split('&').filter(Boolean).forEach(kv => { const i = kv.indexOf('='); query[i < 0 ? kv : kv.slice(0, i)] = decodeURIComponent(i < 0 ? '' : kv.slice(i + 1)); });
    return { name: parts[0] || 'home', params: parts.slice(1), query };
  }
  function go(name, ...params) {
    const hash = '#/' + [name, ...params].map(x => { const t = String(x); const i = t.indexOf('?'); return i < 0 ? encodeURIComponent(t) : encodeURIComponent(t.slice(0, i)) + t.slice(i); }).join('/');
    if (location.hash === hash) render(); else location.hash = hash;
  }
  function chrome(r) {
    UI.side(r.name);
    UI.topbar(TITLES[r.name] || 'Pawlish');
    UI.tabbar(r.name);
  }
  let leaveGuard = null, shownHash = '', asking = false;
  function guard(active, commit) { leaveGuard = { active, commit }; }
  const guarded = () => !!(leaveGuard && leaveGuard.active());
  async function onHashChange() {
    if (!guarded() || location.hash === shownHash) return render();
    const target = location.hash;
    history.pushState(null, '', shownHash || '#/');
    if (asking) return;
    asking = true;
    const ok = await FX.confirm('Rời bài đang làm?', 'Câu đã kiểm tra được lưu. Lựa chọn chưa kiểm tra sẽ mất.', 'Rời bài', 'Ở lại');
    asking = false;
    if (!ok || !guarded()) return;
    leaveGuard.commit && leaveGuard.commit();
    leaveGuard = null;
    location.hash = target;
  }
  async function render() {
    leaveGuard = null;
    Speech.stop();
    Speech.release();
    FX.closeAll();
    if (cleanup) { try { cleanup(); } catch (e) {} cleanup = null; }
    document.body.classList.remove('exam-mode', 'focus-mode', 'welcome-mode');
    document.querySelectorAll('body > .q-foot').forEach(x => x.remove());
    const root = document.getElementById('view');
    U.clear(root);
    const r = parse();
    if (r.name === 'sync' && r.params[0]) {
      try {
        const res = await Store.importCode(r.params[0]);
        FX.toast(res.stale ? 'Link này cũ hơn dữ liệu đang có' : 'Đã cập nhật tiến độ của ' + res.name + (res.notes ? ' · ' + res.notes + ' lời nhắn mới' : ''));
      } catch (e) { FX.toast('Không đọc được link tiến độ'); }
      if (Store.db.setup) { history.replaceState(null, '', '#/couple'); return render(); }
      history.replaceState(null, '', '#/'); return render();
    }
    if (!Store.db.setup || !Store.P()) {
      ['side', 'topbar', 'tabbar'].forEach(id => U.clear(document.getElementById(id)));
      document.body.classList.add('focus-mode');
      const c = views.welcome.render(root);
      if (typeof c === 'function') cleanup = c;
      return;
    }
    const v = views[r.name] || views.home;
    current = r;
    chrome(r);
    const box = U.h('div.view-root.page-enter');
    root.appendChild(box);
    try {
      const c = v.render(box, r.params, r.query);
      if (typeof c === 'function') cleanup = c;
    } catch (e) {
      console.error(e);
      box.appendChild(UI.empty('Có lỗi khi mở trang này: ' + e.message, 'sad'));
    }
    shownHash = location.hash;
    root.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
  const refreshChrome = U.debounce(() => { if (current && Store.P() && Store.db.setup) { UI.topbar(TITLES[current.name] || 'Pawlish'); UI.side(current.name); UI.tabbar(current.name); } }, 350);
  function applyTheme() {
    const t = Store.settings().theme || 'auto';
    const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const m = document.querySelector('meta[name=theme-color]');
    if (m) m.content = dark ? '#0A0F20' : '#0D1433';
    return dark;
  }
  const LIVE = ['home', 'path', 'vocab', 'topic', 'listen', 'read', 'train', 'tests', 'couple', 'stats', 'mistakes', 'grammar', 'settings'];
  function syncRefresh() {
    applyTheme();
    if (!current || !Store.db.setup || !Store.P() || !LIVE.includes(current.name) || FX.busy()) return;
    if (['exam-mode', 'focus-mode', 'welcome-mode'].some(c => document.body.classList.contains(c))) return;
    if (/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '')) return;
    const y = window.scrollY;
    render();
    const box = document.querySelector('#view > .view-root');
    if (box) box.classList.add('still');
    window.scrollTo(0, y);
  }
  const look = () => Sync.stable(JSON.parse(JSON.stringify(Store.portable(), (k, v) => k === 'mins' || k === 'updated' ? undefined : v)));
  function received(data) {
    const before = look();
    Store.adopt(data);
    if (look() !== before) syncRefresh();
  }
  function boot() {
    applyTheme();
    try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if ((Store.settings().theme || 'auto') === 'auto') applyTheme(); }); } catch (e) {}
    addEventListener('keydown', e => {
      const tag = ((document.activeElement || {}).tagName || '');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); Palette.open(); }
      else if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(tag) && !document.body.classList.contains('exam-mode')) { e.preventDefault(); Palette.open(); }
    });
    document.body.classList.toggle('reduce-motion', !Store.settings().motion);
    document.body.classList.toggle('nav-mini', !!Store.settings().navMini);
    addEventListener('hashchange', onHashChange);
    addEventListener('beforeunload', e => { if (guarded()) { e.preventDefault(); e.returnValue = ''; } });
    const pressed = U.debounce(() => document.querySelectorAll('.seg > button, .target-opts > button, button.who-card, button.prof-card').forEach(b => b.setAttribute('aria-pressed', String(b.classList.contains('on')))), 60);
    new MutationObserver(pressed).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    Store.onChange(() => { if (!document.body.classList.contains('exam-mode')) refreshChrome(); });
    ['pointerdown', 'keydown', 'scroll'].forEach(ev => addEventListener(ev, () => { lastAct = Date.now(); }, { passive: true }));
    setInterval(() => {
      if (document.visibilityState === 'visible' && Date.now() - lastAct < 90000 && Store.P() && Store.db.setup && current && current.name !== 'settings') Store.addMinutes(.5);
    }, 30000);
    Store.onChange(() => Sync.changed());
    Sync.start({
      name: 'toeic',
      adapter: FirebaseSync.create(SYNC_CONFIG, 'pawlish'),
      hooks: { read: Store.portable, merge: (local, remote) => Merge.db(local, remote, Store.defaults()), write: received }
    });
    render();
    if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  return { register, go, render, refresh: render, boot, applyTheme, guard, TITLES, get current() { return current; } };
})();
document.addEventListener('DOMContentLoaded', () => App.boot());
