// 여행 기록: 방문 체크·코멘트, 사진 촬영·사진 지도, 사진 보정·꾸미기
// - 방문 기록과 사진 정보(위치·시간·메모)는 여행 데이터(visits, photos)에 저장되어 가족과 공유
// - 사진 파일은 긴 변 1280px JPEG로 줄여 이 기기(IndexedDB)에 두고,
//   실시간 공유 중이면 trips/{여행ID}-photos/{사진ID} 에 올려 다른 가족이 필요할 때 내려받음
const Media = (() => {
  const mem = new Map(), miss = new Map();
  let dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(res => {
      try {
        const r = indexedDB.open('pinple-media', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('img');
        r.onsuccess = () => res(r.result);
        r.onerror = () => res(null);
      } catch (e) { res(null); }
    });
    return dbp;
  }
  async function idb(mode, fn) {
    const d = await db();
    if (!d) return null;
    return new Promise(res => {
      try {
        const tx = d.transaction('img', mode);
        const rq = fn(tx.objectStore('img'));
        tx.oncomplete = () => res(rq ? rq.result : null);
        tx.onerror = tx.onabort = () => res(null);
      } catch (e) { res(null); }
    });
  }
  // k: t(작은 그림) / f(큰 그림) / o(보정 전 원본). v: 보정할 때마다 바뀌는 버전
  const key = (id, k, v) => `${Store.tripId}:${id}:${k}:${k === 'o' ? 0 : v || 0}`;
  const url = (id, k) => `${Store.dbUrl()}/trips/${Store.tripId}-photos/${id}${k ? '/' + k : ''}.json`;
  const pendKey = () => 'tp_ph_pending_' + Store.tripId;
  const pending = () => { try { return JSON.parse(localStorage.getItem(pendKey()) || '[]'); } catch (e) { return []; } };
  const setPending = a => localStorage.setItem(pendKey(), JSON.stringify([...new Set(a)]));

  const peek = (id, k, v) => mem.get(key(id, k, v));
  async function get(id, k, v) {
    const kk = key(id, k, v);
    if (mem.has(kk)) return mem.get(kk);
    let d = await idb('readonly', s => s.get(kk));
    if (!d && Store.dbUrl() && !(Date.now() - (miss.get(kk) || 0) < 30000)) {
      try {
        const r = await fetch(url(id, k));
        d = r.ok ? await r.json() : null;
        if (typeof d !== 'string') d = null;
        if (d) idb('readwrite', s => s.put(d, kk));
      } catch (e) { d = null; }
      if (!d) miss.set(kk, Date.now());
    }
    if (d) mem.set(kk, d);
    return d || null;
  }
  async function upload(id, data) {
    if (!Store.dbUrl()) return true;
    try {
      const r = await fetch(url(id), { method: 'PATCH', body: JSON.stringify(data) });
      if (!r.ok) throw new Error('DB ' + r.status);
      setPending(pending().filter(x => x !== id));
      return true;
    } catch (e) {
      console.warn(e);
      setPending([...pending(), id]);
      return false;
    }
  }
  // data: {t, f, o?}
  async function put(id, data, v) {
    for (const [k, d] of Object.entries(data)) {
      mem.set(key(id, k, v), d);
      await idb('readwrite', s => s.put(d, key(id, k, v)));
    }
    return upload(id, data);
  }
  async function del(id) {
    for (const kk of [...mem.keys()]) if (kk.startsWith(`${Store.tripId}:${id}:`)) mem.delete(kk);
    await idb('readwrite', s => s.delete(IDBKeyRange.bound(`${Store.tripId}:${id}:`, `${Store.tripId}:${id}:￿`)));
    if (Store.dbUrl()) fetch(url(id), { method: 'DELETE' }).catch(() => { });
    setPending(pending().filter(x => x !== id));
  }
  // 오프라인에서 찍은 사진을 연결되면 올림
  async function flush() {
    const photos = Store.state?.photos || {};
    for (const id of pending()) {
      const p = photos[id];
      if (!p) { setPending(pending().filter(x => x !== id)); continue; }
      const data = {};
      for (const k of ['t', 'f', 'o']) { const d = await idb('readonly', s => s.get(key(id, k, p.ed))); if (d) data[k] = d; }
      if (data.f) await upload(id, data);
    }
  }
  return { peek, get, put, del, flush, pending };
})();

const Journal = (() => {
  let C = null; // app.js가 넘겨 주는 도우미
  const esc = U.esc;
  const st = { myPos: null, watch: null, showTodo: false, photoFor: '', pins: new Map(), rating: 0, cur: null };
  const S = () => Store.state;
  const NEAR_KM = 0.15;

  // ---------- 공통 ----------
  const places = () => Object.values(S().places || {}).filter(p => p.lat);
  const photos = () => Object.values(S().photos || {}).sort((a, b) => (b.at || 0) - (a.at || 0));
  const visit = id => { const v = (S().visits || {})[id]; return v && v.at ? v : null; };
  const linked = p => p.placeId && S().places[p.placeId] ? S().places[p.placeId] : null;
  const pad = n => String(n).padStart(2, '0');
  const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const dateOf = t => U.ymd(new Date(t));
  function dayTitle(date) {
    const i = U.dates(S().startDate, S().endDate).indexOf(date);
    if (i >= 0) return U.dayLabel(date, i);
    const d = new Date(date + 'T00:00:00');
    return `${d.getMonth() + 1}/${d.getDate()}(${'일월화수목금토'[d.getDay()]})`;
  }
  const localInput = t => { const d = new Date(t); return `${U.ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const distLabel = km => km < 1 ? Math.round(km * 1000) + 'm' : km.toFixed(1) + 'km';
  function nearest(pos, onlyUnvisited) {
    return places().filter(p => !onlyUnvisited || !visit(p.id)).map(p => ({ p, km: U.dist(pos, p) })).sort((a, b) => a.km - b.km);
  }
  function getPos() {
    return new Promise((res, rej) => {
      if (!navigator.geolocation) return rej(new Error('위치를 쓸 수 없는 기기예요'));
      navigator.geolocation.getCurrentPosition(
        g => { st.myPos = { lat: g.coords.latitude, lng: g.coords.longitude, acc: g.coords.accuracy }; res(st.myPos); },
        e => rej(new Error(e.code === 1 ? '위치 권한을 허용해 주세요' : '현재 위치를 찾지 못했어요')),
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 15000 });
    });
  }
  function needMe() {
    if (C.meId()) return true;
    C.toast('먼저 "나"를 골라 주세요');
    C.whoami();
    return false;
  }

  // ---------- 그림 ----------
  function imgTag(p, k, cls) {
    const d = Media.peek(p.id, k, p.ed);
    return `<img class="${cls}" alt="" ${d ? `src="${d}"` : `data-ph="${p.id}" data-k="${k}"`} data-action="jPhoto" data-id="${p.id}">`;
  }
  // 아직 못 불러온 그림을 채움 (렌더 뒤마다 호출)
  function hydrate() {
    document.querySelectorAll('img[data-ph]').forEach(async el => {
      const p = S().photos[el.dataset.ph];
      if (!p || el.dataset.loading) return;
      el.dataset.loading = '1';
      const d = await Media.get(p.id, el.dataset.k, p.ed);
      delete el.dataset.loading;
      if (d && el.isConnected) { el.src = d; el.removeAttribute('data-ph'); }
    });
  }
  function loadImg(src) {
    return new Promise((res, rej) => {
      const im = new Image();
      const u = typeof src === 'string' ? src : URL.createObjectURL(src);
      im.onload = () => { if (typeof src !== 'string') URL.revokeObjectURL(u); res(im); };
      im.onerror = () => rej(new Error('사진을 열지 못했어요'));
      im.src = u;
    });
  }
  function scaled(im, max, q) {
    const w0 = im.naturalWidth || im.width, h0 = im.naturalHeight || im.height;
    const sc = Math.min(1, max / Math.max(w0, h0));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w0 * sc)); c.height = Math.max(1, Math.round(h0 * sc));
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(im, 0, 0, c.width, c.height);
    return { data: c.toDataURL('image/jpeg', q), w: c.width, h: c.height };
  }
  // 사진 파일 안의 촬영 위치·시간 읽기 (JPEG EXIF)
  async function exif(file) {
    const out = {};
    const v = new DataView(await file.slice(0, 262144).arrayBuffer());
    if (v.byteLength < 12 || v.getUint16(0) !== 0xFFD8) return out;
    let o = 2;
    while (o + 4 < v.byteLength) {
      const mk = v.getUint16(o), len = v.getUint16(o + 2);
      if (mk === 0xFFE1 && v.getUint32(o + 4) === 0x45786966) { parse(o + 10); break; }
      if ((mk & 0xFF00) !== 0xFF00) break;
      o += 2 + len;
    }
    function parse(t) {
      const le = v.getUint16(t) === 0x4949;
      const u16 = p => v.getUint16(p, le), u32 = p => v.getUint32(p, le);
      const ifd = (off, cb) => { const n = u16(t + off); for (let i = 0; i < n; i++) { const e = t + off + 2 + i * 12; if (e + 12 > v.byteLength) return; cb(u16(e), e); } };
      const rat = (p, n) => Array.from({ length: n }, (_, i) => u32(p + i * 8) / (u32(p + i * 8 + 4) || 1));
      const str = (p, n) => { let s = ''; for (let i = 0; i < n && p + i < v.byteLength; i++) { const ch = v.getUint8(p + i); if (!ch) break; s += String.fromCharCode(ch); } return s; };
      let gps = 0, sub = 0, dt = '';
      ifd(u32(t + 4), (tag, e) => { if (tag === 0x8825) gps = u32(e + 8); if (tag === 0x8769) sub = u32(e + 8); if (tag === 0x0132) dt = dt || str(t + u32(e + 8), 19); });
      if (sub) ifd(sub, (tag, e) => { if (tag === 0x9003) dt = str(t + u32(e + 8), 19); });
      if (gps) {
        const g = {};
        ifd(gps, (tag, e) => {
          if (tag === 1 || tag === 3) g[tag] = String.fromCharCode(v.getUint8(e + 8));
          if (tag === 2 || tag === 4) g[tag] = rat(t + u32(e + 8), 3);
        });
        if (g[2] && g[4]) {
          const dec = a => a[0] + a[1] / 60 + a[2] / 3600;
          const lat = dec(g[2]) * (g[1] === 'S' ? -1 : 1), lng = dec(g[4]) * (g[3] === 'W' ? -1 : 1);
          if (isFinite(lat) && isFinite(lng) && (lat || lng)) { out.lat = lat; out.lng = lng; }
        }
      }
      const m = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/.exec(dt);
      if (m) { const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]); if (!isNaN(d)) out.time = d.getTime(); }
    }
    return out;
  }

  // ---------- 사진 추가 ----------
  async function addFiles(files, viaCamera) {
    files = [...files].filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic)$/i.test(f.name));
    if (!files.length) return;
    C.toast(`사진 ${files.length}장 넣는 중…`, 60000);
    let here = null;
    if (viaCamera) here = await getPos().catch(() => null);
    const forPlace = st.photoFor; st.photoFor = '';
    let ok = 0, offline = false, last = null;
    for (const file of files) {
      try {
        const ex = await exif(file).catch(() => ({}));
        const im = await loadImg(file);
        const f = scaled(im, 1280, .82), t = scaled(im, 240, .72);
        const id = U.id(10);
        const meta = { id, by: C.meId() || '', at: ex.time || (viaCamera ? Date.now() : file.lastModified || Date.now()), addedAt: Date.now(), caption: '', w: f.w, h: f.h };
        const loc = ex.lat !== undefined ? { lat: ex.lat, lng: ex.lng } : here;
        if (loc) { meta.lat = loc.lat; meta.lng = loc.lng; }
        let place = forPlace && S().places[forPlace];
        if (!place && loc) { const n = nearest(loc)[0]; if (n && n.km <= NEAR_KM) place = n.p; }
        const up = {};
        if (place) {
          meta.placeId = place.id;
          if (!loc) { meta.lat = place.lat; meta.lng = place.lng; }
          if (!visit(place.id)) up['visits/' + place.id] = { at: meta.at, by: meta.by, auto: true };
        }
        if (!(await Media.put(id, { t: t.data, f: f.data }))) offline = true;
        up['photos/' + id] = meta;
        Store.patch(up);
        ok++; last = id;
      } catch (e) { console.warn(e); }
    }
    C.toast(!ok ? '사진을 넣지 못했어요' : offline ? `사진 ${ok}장을 이 기기에 저장했어요. 연결되면 가족에게 올라가요` : `사진 ${ok}장을 넣었어요`, 3000);
    if (ok === 1 && last) photoModal(last);
    else C.render();
  }

  // ---------- 탭 화면 ----------
  function noteHtml(v) {
    return Object.entries(v.notes || {}).map(([mid, n]) => {
      const m = C.mem(mid);
      return `<div class="jnote">${m ? C.dot(m, true) : ''} <b>${esc(m?.name || '')}</b> ${n.rating ? `<span class="stars">${'★'.repeat(n.rating)}</span>` : ''} ${esc(n.text || '')}</div>`;
    }).join('');
  }
  function visitCard(p, v) {
    const ph = photos().filter(x => x.placeId === p.id).reverse();
    const by = C.mem(v.by);
    return `<div class="card jvisit"><div class="row"><div class="grow"><div class="name">✅ ${esc(p.name)}</div>
      <div class="small muted">${hm(v.at)} 방문${by ? ' · ' + esc(by.name) : ''}${v.auto ? ' · 자동 체크' : ''}</div></div>
      <button class="btn sm" data-action="jNote" data-id="${p.id}">💬 코멘트</button>
      <button class="btn sm" data-action="jCam" data-id="${p.id}">📷</button></div>
      ${noteHtml(v)}${ph.length ? `<div class="jgrid">${ph.map(x => imgTag(x, 't', 'jthumb')).join('')}</div>` : ''}</div>`;
  }
  function tab() {
    const s = S(), ps = places(), vs = {};
    ps.forEach(p => { const v = visit(p.id); if (v) vs[p.id] = v; });
    const done = ps.filter(p => vs[p.id]);
    const todo = ps.filter(p => !vs[p.id]);
    const days = {};
    const day = d => days[d] = days[d] || { visits: [], loose: [] };
    done.forEach(p => day(dateOf(vs[p.id].at)).visits.push(p));
    photos().filter(x => !(x.placeId && s.places[x.placeId] && vs[x.placeId])).forEach(x => day(dateOf(x.at)).loose.push(x));
    const dates = Object.keys(days).sort().reverse();
    const auto = !!localStorage.getItem('tp_autovisit');
    const nPend = Media.pending().length;
    return `<h2>📷 여행 기록</h2>
    <p class="hint">다녀온 곳을 체크하고 한 줄 코멘트와 사진을 남겨요. 사진은 찍은 위치에 지도 핀으로 보이고, 가족 모두에게 공유돼요.</p>
    <div class="card"><div class="row">
      <button class="btn pri grow" data-action="jCam">📷 사진 찍기</button>
      <button class="btn grow" data-action="jAlbum">🖼️ 앨범에서</button></div>
      <button class="btn wide mt" data-action="jHere">📍 지금 있는 곳 방문 체크</button>
      <button class="btn sm ${auto ? 'on' : ''} mt" data-action="jAuto">${auto ? '✓ ' : ''}근처에 가면 자동으로 방문 체크 (앱을 열어 둔 동안)</button>
      ${ps.length ? `<div class="jprog mt"><div class="small muted">가 본 곳 <b>${done.length}</b> / ${ps.length}</div><div class="jbar"><div class="bar" style="width:${Math.round(done.length / ps.length * 100)}%"></div></div></div>` : ''}
      ${nPend ? `<div class="small muted mt">⏳ 아직 못 올린 사진 ${nPend}장 · <a href="#" data-action="jFlush">지금 올리기</a></div>` : ''}</div>
    ${dates.length ? dates.map(d => `<div class="group-title">${esc(dayTitle(d))}</div>
      ${days[d].visits.sort((a, b) => vs[a.id].at - vs[b.id].at).map(p => visitCard(p, vs[p.id])).join('')}
      ${days[d].loose.length ? `<div class="card"><div class="small muted">장소에 연결 안 된 사진</div><div class="jgrid">${days[d].loose.slice().reverse().map(x => imgTag(x, 't', 'jthumb')).join('')}</div></div>` : ''}`).join('')
      : '<div class="empty">아직 기록이 없어요. 사진을 찍거나 방문 체크를 해 보세요.</div>'}
    ${todo.length ? `<div class="group-title clickable" data-action="jTodo"><span class="caret">${st.showTodo ? '▼' : '▶'}</span> 아직 안 가 본 곳 ${todo.length}</div>
      ${st.showTodo ? `<div class="list">${todo.map(p => `<div class="item"><div class="body"><div class="name">${p.kind === 'food' ? '🍽️' : '📍'} ${esc(p.name)}</div>
        ${st.myPos ? `<div class="meta">여기서 ${distLabel(U.dist(st.myPos, p))}</div>` : ''}</div>
        <button class="btn sm" data-action="jVisit" data-id="${p.id}">방문 완료</button></div>`).join('')}</div>` : ''}` : ''}`;
  }
  // 다른 탭(맛집·가고 싶은 곳) 항목에 붙는 방문 버튼
  function visitBtn(p) {
    const v = visit(p.id);
    return v ? `<button class="btn sm on" data-action="jNote" data-id="${p.id}">✅ 방문 ${hm(v.at)}</button>`
      : `<button class="btn sm" data-action="jVisit" data-id="${p.id}">방문 완료</button>`;
  }

  // ---------- 지도 ----------
  function ensurePins() {
    let made = false;
    const jobs = photos().filter(p => p.lat && !st.pins.has(p.id + ':' + (p.ed || 0))).map(async p => {
      const d = await Media.get(p.id, 't', p.ed);
      if (!d) return;
      const im = await loadImg(d).catch(() => null);
      if (!im) return;
      const c = document.createElement('canvas'); c.width = c.height = 88;
      const g = c.getContext('2d');
      g.beginPath(); g.arc(44, 44, 42, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
      g.save(); g.beginPath(); g.arc(44, 44, 37, 0, Math.PI * 2); g.clip();
      const sc = Math.max(88 / im.naturalWidth, 88 / im.naturalHeight);
      g.drawImage(im, 44 - im.naturalWidth * sc / 2, 44 - im.naturalHeight * sc / 2, im.naturalWidth * sc, im.naturalHeight * sc);
      g.restore();
      g.lineWidth = 2; g.strokeStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.arc(44, 44, 42, 0, Math.PI * 2); g.stroke();
      st.pins.set(p.id + ':' + (p.ed || 0), c.toDataURL('image/png'));
      made = true;
    });
    if (jobs.length) Promise.all(jobs).then(() => { if (made && C.ui.tab === 'log') C.render(); });
  }
  function markers(out, fit) {
    places().forEach(p => {
      const v = visit(p.id);
      out.push({ lat: p.lat, lng: p.lng, label: v ? '✓' : p.kind === 'food' ? '🍴' : '•', color: v ? '#16a34a' : '#9ca3af', title: p.name, sub: v ? hm(v.at) + ' 방문' : '아직 안 가 봄', place: p, z: v ? 20 : 0, onClick: () => noteOrVisit(p.id) });
      if (v) fit.push(p);
    });
    // 같은 자리에 겹치는 사진은 살짝 흩어 놓음
    const seen = {};
    photos().filter(p => p.lat).forEach(p => {
      const k = p.lat.toFixed(4) + ',' + p.lng.toFixed(4), n = seen[k] = (seen[k] || 0) + 1;
      const a = n * 2.4, r = 0.00012 * Math.sqrt(n - 1);
      const pos = { lat: p.lat + Math.sin(a) * r, lng: p.lng + Math.cos(a) * r * 1.25 };
      out.push({ ...pos, img: st.pins.get(p.id + ':' + (p.ed || 0)), label: '📷', color: '#7c3aed', title: p.caption || '사진', z: 40, onClick: () => photoModal(p.id) });
      fit.push(pos);
    });
    if (st.myPos) out.push({ lat: st.myPos.lat, lng: st.myPos.lng, label: '나', color: '#2563eb', title: '내 위치', z: 70, onClick: () => { } });
    if (!fit.length && S().destination) fit.push(S().destination);
    ensurePins();
  }

  // ---------- 방문 기록 ----------
  function markVisit(id, auto) {
    const v = { at: Date.now(), by: C.meId() || '' };
    if (auto) v.auto = true;
    Store.set('visits/' + id, v);
  }
  function noteOrVisit(id) {
    if (visit(id)) noteModal(id);
    else { const p = S().places[id]; C.showModal(`<h2>${esc(p.name)}</h2><p class="hint">아직 방문 체크를 하지 않은 곳이에요.</p>
      <div class="actions"><button class="btn" data-action="closeModal">닫기</button><button class="btn pri" data-action="jVisit" data-id="${id}">방문 완료</button></div>`); }
  }
  function noteModal(id) {
    const p = S().places[id], v = visit(id);
    if (!p || !v) return;
    const mine = (v.notes || {})[C.meId()] || {};
    st.rating = mine.rating || 0;
    const others = Object.entries(v.notes || {}).filter(([k]) => k !== C.meId());
    C.showModal(`<h2>✅ ${esc(p.name)}</h2>
      <label class="f">방문한 시각</label><input type="datetime-local" id="jv_at" value="${localInput(v.at)}">
      <label class="f">내 별점</label><div class="jstars" id="jv_stars">${[1, 2, 3, 4, 5].map(n => `<button data-action="jRate" data-n="${n}" class="${n <= st.rating ? 'on' : ''}">★</button>`).join('')}</div>
      <label class="f">내 코멘트</label><textarea id="jv_text" maxlength="300" placeholder="어땠나요? 다음에 올 사람을 위한 한 줄">${esc(mine.text || '')}</textarea>
      ${others.length ? `<label class="f">가족 코멘트</label>${noteHtml({ notes: Object.fromEntries(others) })}` : ''}
      <div class="actions"><button class="btn bad" data-action="jUnvisit" data-id="${id}">방문 취소</button><span class="grow"></span>
      <button class="btn" data-action="closeModal">닫기</button><button class="btn pri" data-action="jSaveNote" data-id="${id}">저장</button></div>`);
  }
  function checkNear(pos, silent) {
    const hit = nearest(pos, true).filter(x => x.km <= NEAR_KM);
    hit.forEach(x => markVisit(x.p.id, true));
    if (hit.length) C.toast(`✅ ${hit.map(x => x.p.name).join(', ')} 방문 체크`, 3500);
    else if (!silent) {
      const near = nearest(pos, false).slice(0, 6);
      C.showModal(`<h2>📍 여기 방문 체크</h2><p class="hint">${Math.round(NEAR_KM * 1000)}m 안에 아직 안 가 본 후보 장소가 없어요. 가까운 순서예요.</p>
        <div class="list">${near.length ? near.map(x => `<div class="item"><div class="body"><div class="name">${esc(x.p.name)}</div><div class="meta">여기서 ${distLabel(x.km)}</div></div>
          ${visitBtn(x.p)}</div>`).join('') : '<div class="empty">먼저 가고 싶은 곳이나 맛집 후보를 넣어 주세요.</div>'}</div>
        <div class="actions"><button class="btn" data-action="closeModal">닫기</button></div>`);
    }
    return hit.length;
  }
  function watch(on) {
    if (st.watch !== null) { navigator.geolocation.clearWatch(st.watch); st.watch = null; }
    if (!on || !navigator.geolocation) return;
    st.watch = navigator.geolocation.watchPosition(g => {
      st.myPos = { lat: g.coords.latitude, lng: g.coords.longitude, acc: g.coords.accuracy };
      if (g.coords.accuracy <= 100 && S()) checkNear(st.myPos, true);
    }, () => { }, { enableHighAccuracy: true, maximumAge: 30000 });
  }

  // ---------- 사진 보기 ----------
  function photoModal(id) {
    const p = S().photos[id];
    if (!p) return;
    st.cur = id;
    const by = C.mem(p.by), d = new Date(p.at);
    const opts = (p.lat ? nearest(p) : places().map(x => ({ p: x, km: null }))).slice(0, 40);
    C.showModal(`<div class="jview">${imgTag(p, 'f', 'jfull').replace('data-action="jPhoto"', '')}</div>
      <div class="small muted mt">${d.getMonth() + 1}/${d.getDate()} ${hm(p.at)}${by ? ' · ' + esc(by.name) : ''} · ${p.lat ? '📍 위치 있음' : '위치 없음'}
        <a href="#" data-action="jLocHere" data-id="${id}">현재 위치로</a> · <a href="#" data-action="jLocMap" data-id="${id}">지도 가운데로</a></div>
      <label class="f">사진 설명</label><input type="text" id="ph_cap" maxlength="120" value="${esc(p.caption || '')}" placeholder="이 순간을 한 줄로">
      <label class="f">장소</label><select id="ph_place"><option value="">연결 안 함</option>
        ${opts.map(x => `<option value="${x.p.id}" ${x.p.id === p.placeId ? 'selected' : ''}>${esc(x.p.name)}${x.km !== null ? ' · ' + distLabel(x.km) : ''}</option>`).join('')}</select>
      <div class="tools mt"><button class="btn pri" data-action="jEdit" data-id="${id}">✨ 보정·꾸미기</button>
        <button class="btn" data-action="jDownload" data-id="${id}">⬇️ 저장</button>
        <button class="btn" data-action="jShare" data-id="${id}">공유</button>
        <button class="btn bad" data-action="jDelPhoto" data-id="${id}">삭제</button></div>
      <div class="actions"><button class="btn" data-action="closeModal">닫기</button><button class="btn pri" data-action="jSavePhoto" data-id="${id}">저장</button></div>`);
    hydrate();
  }
  function savePhotoFields(id) {
    const p = S().photos[id];
    if (!p || !document.getElementById('ph_cap')) return;
    const cap = document.getElementById('ph_cap').value.trim(), pl = document.getElementById('ph_place').value;
    const up = {};
    if (cap !== (p.caption || '')) up[`photos/${id}/caption`] = cap;
    if (pl !== (p.placeId || '')) {
      up[`photos/${id}/placeId`] = pl || null;
      if (pl && !visit(pl)) up['visits/' + pl] = { at: p.at, by: p.by || C.meId() || '', auto: true };
      if (pl && !p.lat) { up[`photos/${id}/lat`] = S().places[pl].lat; up[`photos/${id}/lng`] = S().places[pl].lng; }
    }
    if (Object.keys(up).length) Store.patch(up);
  }
  async function fileOf(id) {
    const p = S().photos[id];
    const d = await Media.get(id, 'f', p.ed);
    if (!d) throw new Error('사진을 아직 내려받지 못했어요');
    const blob = await (await fetch(d)).blob();
    const t = new Date(p.at);
    return new File([blob], `pinple-${U.ymd(t)}-${pad(t.getHours())}${pad(t.getMinutes())}.jpg`, { type: 'image/jpeg' });
  }

  // ---------- 동작 ----------
  const A = {
    jCam(d) { st.photoFor = d.id || ''; const el = document.getElementById('camIn'); el.value = ''; el.click(); },
    jAlbum(d) { st.photoFor = d.id || ''; const el = document.getElementById('albIn'); el.value = ''; el.click(); },
    async jHere() {
      C.toast('현재 위치 확인 중…', 12000);
      try { const pos = await getPos(); C.toast('위치를 확인했어요', 800); checkNear(pos, false); C.render(); }
      catch (e) { C.toast(e.message, 3000); }
    },
    jAuto() {
      const on = !localStorage.getItem('tp_autovisit');
      localStorage.setItem('tp_autovisit', on ? '1' : '');
      watch(on);
      C.toast(on ? '후보 장소 150m 안에 들어가면 자동으로 체크해요' : '자동 방문 체크를 껐어요', 2600);
      C.render();
    },
    jTodo() { st.showTodo = !st.showTodo; C.render(); },
    jVisit(d) { if (!needMe()) return; markVisit(d.id); noteModal(d.id); },
    jNote(d) { noteModal(d.id); },
    jRate(d) { st.rating = st.rating === +d.n ? 0 : +d.n; document.querySelectorAll('#jv_stars button').forEach((b, i) => b.classList.toggle('on', i < st.rating)); },
    jSaveNote(d) {
      if (!needMe()) return;
      const v = visit(d.id);
      if (!v) return C.closeModal();
      const text = document.getElementById('jv_text').value.trim();
      const at = new Date(document.getElementById('jv_at').value).getTime();
      const up = {};
      if (at && Math.abs(at - v.at) > 59999) up[`visits/${d.id}/at`] = at;
      up[`visits/${d.id}/notes/${C.meId()}`] = text || st.rating ? { text, rating: st.rating, at: Date.now() } : null;
      Store.patch(up);
      C.closeModal();
      C.toast('기록했어요');
    },
    jUnvisit(d) { if (confirm('방문 기록과 코멘트를 지울까요? 사진은 남아요.')) { Store.set('visits/' + d.id, null); C.closeModal(); } },
    jPhoto(d) { photoModal(d.id); },
    jSavePhoto(d) { savePhotoFields(d.id); C.closeModal(); },
    async jLocHere(d) {
      try { const pos = await getPos(); savePhotoFields(d.id); Store.patch({ [`photos/${d.id}/lat`]: pos.lat, [`photos/${d.id}/lng`]: pos.lng }); C.toast('현재 위치로 지정했어요'); photoModal(d.id); }
      catch (e) { C.toast(e.message, 3000); }
    },
    jLocMap(d) { const c = MapView.center(); savePhotoFields(d.id); Store.patch({ [`photos/${d.id}/lat`]: c.lat, [`photos/${d.id}/lng`]: c.lng }); C.toast('지도 가운데 위치로 지정했어요'); photoModal(d.id); },
    jDelPhoto(d) {
      if (!confirm('이 사진을 지울까요? 가족 화면에서도 사라져요.')) return;
      Store.set('photos/' + d.id, null);
      Media.del(d.id);
      C.closeModal();
    },
    async jDownload(d) {
      try { const f = await fileOf(d.id); const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
      catch (e) { C.toast(e.message); }
    },
    async jShare(d) {
      try {
        const f = await fileOf(d.id);
        if (navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f], text: S().photos[d.id]?.caption || '' });
        else C.toast('이 브라우저는 사진 공유를 지원하지 않아요. "저장"을 써 주세요', 3000);
      } catch (e) { if (e.name !== 'AbortError') C.toast(e.message); }
    },
    async jEdit(d) { savePhotoFields(d.id); try { await PhotoEditor.open(d.id); } catch (e) { C.toast(e.message, 3000); } },
    async jFlush() { C.toast('올리는 중…', 20000); await Media.flush(); C.toast(Media.pending().length ? '아직 연결이 안 돼요' : '모두 올렸어요'); C.render(); }
  };

  function init(ctx) {
    C = ctx;
    document.getElementById('camIn').addEventListener('change', e => addFiles(e.target.files, true));
    document.getElementById('albIn').addEventListener('change', e => addFiles(e.target.files, false));
    window.addEventListener('online', () => Media.flush().then(() => C.ui.tab === 'log' && C.render()));
    return A;
  }
  function start() {
    if (localStorage.getItem('tp_autovisit')) watch(true);
    Media.flush();
  }

  return { init, start, tab, markers, hydrate, visitBtn, photoModal, loadImg, get ctx() { return C; }, st };
})();
