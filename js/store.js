// 여행 데이터 저장소
// - Firebase Realtime Database 주소가 있으면: 가족 모두 실시간 공유 (REST + 스트리밍, SDK 불필요)
// - 없으면: 이 기기(localStorage)에 저장, 공유 링크에 데이터를 담아 전달
const Store = (() => {
  let state = null, tripId = null, es = null, mode = 'local', status = '';
  const listeners = [];
  const COLL = ['members', 'hotels', 'places', 'plans', 'dayPlans', 'expenses', 'flights', 'tabelog'];

  function cfg() {
    let local = {};
    try { local = JSON.parse(localStorage.getItem('tp_cfg') || '{}'); } catch (e) { }
    const base = window.TRIP_CONFIG || {};
    const out = { ...base };
    for (const k of Object.keys(local)) if (local[k]) out[k] = local[k];
    return out;
  }
  const dbUrl = () => (cfg().firebaseDbUrl || '').trim().replace(/\/+$/, '');

  function empty(id) {
    return {
      id, name: '우리 가족 여행', destination: null, startDate: '', endDate: '', currency: 'KRW',
      members: {}, hotels: {}, places: {}, plans: {}, dayPlans: {}, expenses: {}, flights: {}, tabelog: {}, finalPlanId: null, ownerId: null,
      createdAt: Date.now()
    };
  }
  function normalize(s, id) {
    s = s && typeof s === 'object' ? s : {};
    const e = empty(id);
    for (const k of Object.keys(e)) if (s[k] === undefined || s[k] === null) s[k] = e[k];
    for (const c of COLL) if (typeof s[c] !== 'object' || Array.isArray(s[c])) s[c] = {};
    for (const p of Object.values(s.places)) if (!p.votes) p.votes = {};
    for (const p of Object.values(s.plans)) {
      if (!p.votes) p.votes = {};
      if (!Array.isArray(p.days)) p.days = [];
      p.days.forEach(d => { if (!Array.isArray(d.items)) d.items = []; d.items.forEach(it => { if (!it.memberIds) it.memberIds = []; }); });
    }
    for (const p of Object.values(s.dayPlans)) { if (!Array.isArray(p.items)) p.items = []; p.items.forEach(it => { if (!it.memberIds) it.memberIds = []; }); }
    for (const x of Object.values(s.expenses)) if (!Array.isArray(x.split)) x.split = [];
    s.id = id;
    return s;
  }

  function setAt(obj, parts, val) {
    parts = parts.filter(Boolean);
    if (!parts.length) return;
    let o = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      if (typeof o[parts[i]] !== 'object' || o[parts[i]] === null) o[parts[i]] = {};
      o = o[parts[i]];
    }
    const last = parts[parts.length - 1];
    if (val === null || val === undefined) delete o[last]; else o[last] = val;
  }

  function saveLocal() {
    try { localStorage.setItem('tp_trip_' + tripId, JSON.stringify(state)); } catch (e) { }
    const list = trips();
    list[tripId] = { name: state.name, updatedAt: Date.now() };
    localStorage.setItem('tp_trips', JSON.stringify(list));
  }
  function trips() {
    try { return JSON.parse(localStorage.getItem('tp_trips') || '{}'); } catch (e) { return {}; }
  }
  const emitSoon = (() => { let t; return () => { clearTimeout(t); t = setTimeout(() => listeners.forEach(f => f(state)), 30); }; })();
  function setStatus(s) { status = s; listeners.forEach(f => f(state, 'status')); }

  async function remote(method, path, body) {
    const url = `${dbUrl()}/trips/${tripId}${path ? '/' + path : ''}.json`;
    const r = await fetch(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!r.ok) throw new Error('DB ' + r.status);
    return r.json();
  }

  async function open(id) {
    if (es) { es.close(); es = null; }
    tripId = id;
    let local = null;
    try { local = JSON.parse(localStorage.getItem('tp_trip_' + id) || 'null'); } catch (e) { }
    state = normalize(local || empty(id), id);
    mode = dbUrl() ? 'remote' : 'local';
    emitSoon();
    if (mode === 'remote') {
      setStatus('연결 중…');
      try {
        const r = await remote('GET', '');
        if (r && r.deleted) { remove(id); state = normalize(empty(id), id); deletedTrip = true; setStatus('삭제된 여행'); return state; }
        if (r) state = normalize(r, id);
        else await remote('PUT', '', state);
        saveLocal();
        emitSoon();
        listen();
      } catch (e) {
        console.warn(e);
        setStatus('⚠️ 오프라인(이 기기에만 저장)');
      }
    } else setStatus('이 기기에 저장');
    return state;
  }

  function listen() {
    es = new EventSource(`${dbUrl()}/trips/${tripId}.json`);
    const apply = (ev, isPatch) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (!msg) return;
      const parts = String(msg.path || '/').split('/').filter(Boolean);
      if (isPatch) {
        for (const [k, v] of Object.entries(msg.data || {})) setAt(state, [...parts, ...k.split('/')], v);
      } else if (!parts.length) {
        if (msg.data && msg.data.deleted) { es.close(); remove(tripId); location.reload(); return; }
        if (msg.data) state = normalize(msg.data, tripId);
      } else setAt(state, parts, msg.data);
      state = normalize(state, tripId);
      saveLocal();
      emitSoon();
    };
    es.addEventListener('put', ev => apply(ev, false));
    es.addEventListener('patch', ev => apply(ev, true));
    es.onopen = () => setStatus('🟢 실시간 공유 중');
    es.onerror = () => setStatus('🟡 재연결 중…');
  }

  // path 예: "places/abc/votes/m1"
  function set(path, val) {
    setAt(state, path.split('/'), val);
    state = normalize(state, tripId);
    saveLocal();
    emitSoon();
    if (mode === 'remote') {
      remote(val === null ? 'DELETE' : 'PUT', path, val === null ? undefined : val)
        .catch(e => { console.warn(e); setStatus('⚠️ 저장 실패 - 네트워크 확인'); });
    }
  }
  function patch(obj) { // {path: value, ...} 여러 개를 한 번에
    for (const [p, v] of Object.entries(obj)) setAt(state, p.split('/'), v);
    state = normalize(state, tripId);
    saveLocal();
    emitSoon();
    if (mode === 'remote') {
      remote('PATCH', '', obj).catch(e => { console.warn(e); setStatus('⚠️ 저장 실패 - 네트워크 확인'); });
    }
  }

  // 링크로 받은 데이터 합치기(로컬 모드용). 내 데이터는 유지하고 새 항목/투표를 더함
  function mergeIn(other) {
    other = normalize(other, tripId);
    if (!Object.keys(state.members).length && !Object.keys(state.places).length) { replaceAll(other); return; }
    const merged = state;
    for (const k of ['name', 'destination', 'startDate', 'endDate', 'currency', 'ownerId']) {
      if (!merged[k] && other[k]) merged[k] = other[k];
    }
    for (const c of COLL) {
      for (const [id, v] of Object.entries(other[c])) {
        if (!merged[c][id]) merged[c][id] = v;
        else if (v.votes) merged[c][id].votes = { ...v.votes, ...merged[c][id].votes };
      }
    }
    if (!merged.finalPlanId && other.finalPlanId) merged.finalPlanId = other.finalPlanId;
    state = normalize(merged, tripId);
    saveLocal();
    emitSoon();
  }

  function replaceAll(s) {
    state = normalize(s, tripId);
    saveLocal();
    emitSoon();
    if (mode === 'remote') remote('PUT', '', state).catch(e => console.warn(e));
  }

  let deletedTrip = false;
  // 모두에게서 삭제: 데이터 대신 '삭제됨' 표시를 남겨, 다른 기기의 옛 사본이 다시 올라오지 않게 함
  async function removeEverywhere(id) {
    if (dbUrl()) {
      const r = await fetch(`${dbUrl()}/trips/${id}.json`, { method: 'PUT', body: JSON.stringify({ deleted: true, deletedAt: Date.now() }) });
      if (!r.ok) throw new Error('DB ' + r.status);
    }
    if (id === tripId && es) { es.close(); es = null; }
    remove(id);
  }
  function remove(id) {
    localStorage.removeItem('tp_trip_' + id);
    const l = trips(); delete l[id];
    localStorage.setItem('tp_trips', JSON.stringify(l));
  }

  return {
    open, set, patch, mergeIn, replaceAll, trips, remove, removeEverywhere, cfg, get deletedTrip() { return deletedTrip; },
    get state() { return state; }, get tripId() { return tripId; }, get mode() { return mode; }, get status() { return status; },
    onChange(f) { listeners.push(f); },
    saveCfg(c) { localStorage.setItem('tp_cfg', JSON.stringify(c)); }
  };
})();
