// 소셜 여행: 동행·레이드·단체 모집 (모든 사용자가 함께 보는 게시판)
// Firebase 익명 로그인으로 "글쓴이만 수정, 참여는 본인 것만" 규칙을 지킴
const Social = (() => {
  let posts = {}, es = null, status = '';
  const listeners = [];
  const cfg = () => Store.cfg();
  const db = () => (cfg().firebaseDbUrl || '').trim().replace(/\/+$/, '');
  const emit = () => listeners.forEach(f => f(posts));

  function getAuth() { try { return JSON.parse(localStorage.getItem('tp_auth') || 'null'); } catch (e) { return null; } }
  async function ensureAuth() {
    const key = cfg().firebaseApiKey;
    if (!key) throw new Error('Firebase API 키가 설정되지 않았어요');
    let a = getAuth();
    if (a && a.exp > Date.now() + 60000) return a;
    let r;
    if (a && a.refresh) {
      r = await fetch('https://securetoken.googleapis.com/v1/token?key=' + key, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(a.refresh)
      }).then(x => x.json());
      if (r.id_token) a = { uid: r.user_id, idToken: r.id_token, refresh: r.refresh_token, exp: Date.now() + r.expires_in * 1000 };
      else a = null;
    }
    if (!a) {
      r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=' + key, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true })
      }).then(x => x.json());
      if (!r.idToken) throw new Error('로그인 실패: ' + (r.error?.message || ''));
      a = { uid: r.localId, idToken: r.idToken, refresh: r.refreshToken, exp: Date.now() + r.expiresIn * 1000 };
    }
    localStorage.setItem('tp_auth', JSON.stringify(a));
    return a;
  }
  async function write(path, val, method = 'PUT') {
    const a = await ensureAuth();
    const r = await fetch(`${db()}/social/${path}.json?auth=${a.idToken}`, { method, body: val === undefined ? undefined : JSON.stringify(val) });
    if (!r.ok) throw new Error(r.status === 401 ? '권한이 없어요 (마감됐거나 내 글이 아니에요)' : '저장 실패 ' + r.status);
    return r.json();
  }
  function setAt(parts, v) {
    let o = posts;
    for (let i = 0; i < parts.length - 1; i++) { if (typeof o[parts[i]] !== 'object' || !o[parts[i]]) o[parts[i]] = {}; o = o[parts[i]]; }
    const k = parts[parts.length - 1];
    if (v === null) delete o[k]; else o[k] = v;
  }
  function start() {
    if (es || !db()) return;
    es = new EventSource(`${db()}/social/posts.json`);
    const apply = (ev, patch) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (!m) return;
      const parts = String(m.path || '/').split('/').filter(Boolean);
      if (patch) for (const [k, v] of Object.entries(m.data || {})) setAt([...parts, ...k.split('/')], v);
      else if (!parts.length) posts = m.data || {};
      else setAt(parts, m.data);
      emit();
    };
    es.addEventListener('put', e => apply(e, false));
    es.addEventListener('patch', e => apply(e, true));
    es.onopen = () => { status = 'ok'; };
    es.onerror = () => { status = 'retry'; };
    ensureAuth().then(emit).catch(e => console.warn(e));
  }

  const uid = () => getAuth()?.uid || null;
  const count = p => Object.values(p.members || {}).reduce((a, m) => a + (Number(m.count) || 1), 0);
  const isOpen = p => !p.closed && (!p.deadline || p.deadline > Date.now());

  async function create(p) {
    const a = await ensureAuth();
    const id = U.id(10);
    const post = { ...p, id, owner: a.uid, createdAt: Date.now() };
    await write('posts/' + id, post);
    return id;
  }
  const update = (id, patch) => write('posts/' + id, patch, 'PATCH');
  const remove = id => write('posts/' + id, null, 'DELETE');
  async function join(id, name, cnt = 1) {
    const a = await ensureAuth();
    return write(`posts/${id}/members/${a.uid}`, { name, count: Number(cnt) || 1, at: Date.now() });
  }
  async function leave(id) { const a = await ensureAuth(); return write(`posts/${id}/members/${a.uid}`, null, 'DELETE'); }

  return {
    start, create, update, remove, join, leave, uid, count, isOpen, ensureAuth,
    get posts() { return posts; }, get status() { return status; },
    onChange(f) { listeners.push(f); }
  };
})();
