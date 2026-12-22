// 화면 & 동작
(() => {
  const $ = s => document.querySelector(s);
  const esc = U.esc;
  const ui = { rOpen: {}, transit: {}, routeMode: 'all', drDate: 0, manualSel: [], manualOpt: true,
    tab: localStorage.getItem('tp_tab') || 'trip',
    q: {}, results: {}, busy: {},
    foodBase: null, foodRadius: 900, foodResults: [], foodFilter: 'all',
    wishFilter: 'all', foodWho: 'all', planId: null, dayIdx: 0, memberFilter: 'all',
    pace: 0, startTime: '09:30', lastFit: '', pendingRender: false,
    bookings: [], minGoogle: 3.8, minReviews: 300, minGoogleOn: true, minTabelog: 3.4, minTabelogOn: true, socFilter: 'all', socOpen: null, socShowOld: false
  };
  const DAY_COLORS = ['#2563eb', '#db2777', '#16a34a', '#ea580c', '#7c3aed', '#0891b2', '#ca8a04', '#dc2626'];
  const EXP_CATS = { 숙소: '🏨', 식비: '🍽️', 교통: '🚌', 입장료: '🎟️', 쇼핑: '🛍️', 기타: '📦' };

  // ---------- 상태 도우미 ----------
  const S = () => Store.state;
  const members = () => Object.values(S().members).sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
  const meId = () => localStorage.getItem('tp_me_' + Store.tripId);
  const me = () => S().members[meId()];
  const mem = id => S().members[id];
  const dot = (m, small) => m ? `<span class="dot" style="background:${m.color}" title="${esc(m.name)}">${esc((m.emoji || m.name || '?').slice(0, small ? 1 : 2))}</span>` : '';
  const avatars = ids => `<span class="avatars">${ids.map(mem).filter(Boolean).map(m => dot(m, true)).join('')}</span>`;
  const placesOf = kind => Object.values(S().places).filter(p => p.kind === kind);
  const cur = () => S().currency || 'KRW';
  const toast = (msg, ms = 2200) => { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, ms); };
  const isOwner = () => !S().ownerId || S().ownerId === meId();

  function showModal(html) { $('#modal').innerHTML = html; $('#modalBack').hidden = false; }
  function closeModal() { $('#modalBack').hidden = true; $('#modal').innerHTML = ''; render(); }
  $('#modalBack').addEventListener('click', e => { if (e.target.id === 'modalBack' && !$('#modal').dataset.lock) closeModal(); });

  // ---------- 공통 조각 ----------
  function searchBox(ctx, ph) {
    const res = ui.results[ctx];
    return `<div class="row"><input class="grow" type="text" id="q_${ctx}" placeholder="${esc(ph)}" value="${esc(ui.q[ctx] || '')}" data-enter="search" data-ctx="${ctx}">
      <button class="btn pri" data-action="search" data-ctx="${ctx}">${ui.busy[ctx] ? '…' : '검색'}</button></div>
      ${res ? `<div class="results list mt">${res.length ? res.map((r, i) => `
        <div class="item"><div class="body"><div class="name">${esc(r.name)}</div><div class="meta">${esc(r.address || '')}</div></div>
        <button class="btn sm pri" data-action="pick" data-ctx="${ctx}" data-i="${i}">선택</button></div>`).join('') : '<div class="empty">검색 결과가 없어요. 다른 이름이나 영어로 검색해 보세요.</div>'}
        <button class="btn sm ghost" data-action="clearResults" data-ctx="${ctx}">결과 닫기</button></div>` : ''}`;
  }
  function voteBox(p) {
    const v = p.votes || {};
    const mine = v[meId()];
    const ups = Object.keys(v).filter(k => v[k] > 0), downs = Object.keys(v).filter(k => v[k] < 0);
    return `<div class="vote">
      <button class="${mine > 0 ? 'on' : ''}" data-action="vote" data-id="${p.id}" data-v="1">👍 ${ups.length || ''}</button>
      <button class="${mine < 0 ? 'on' : ''}" data-action="vote" data-id="${p.id}" data-v="-1">👎 ${downs.length || ''}</button>
      <span class="score" title="점수">${Planner.score(p, S())}</span>
    </div>${ups.length ? `<div class="small muted">좋아요 ${avatars(ups)}</div>` : ''}`;
  }
  function placeLinks(p) { return `<a class="btn sm" href="${U.gmapsLink(p)}" target="_blank" rel="noopener">구글맵</a>`; }

  // ---------- 탭 1: 여행 ----------
  function stepStatus() {
    const s = S();
    return [
      ['여행 이름·목적지·날짜', !!(s.destination && s.startDate)],
      ['숙소 정하기', Object.keys(s.hotels).length > 0],
      ['숙소 근처 맛집 후보', placesOf('food').length > 0],
      ['각자 가고 싶은 곳 + 투표', placesOf('spot').length > 0],
      ['추천 루트 만들기', Object.keys(s.plans).length > 0],
      ['일정 수정 후 확정', !!s.finalPlanId],
      ['비용 기록·정산', Object.keys(s.expenses).length > 0]
    ];
  }
  function tabTrip() {
    const s = S();
    const ms = members();
    const tl = Store.trips();
    if (!tl[Store.tripId]) tl[Store.tripId] = { name: s.name, updatedAt: Date.now() };
    const allTrips = Object.entries(tl).sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));
    return `
    <div class="card"><h2>진행 순서</h2><ol class="steps">${stepStatus().map(([t, d], i) => `<li class="${d ? 'done' : ''}"><a href="#" data-action="tab" data-tab="${['trip', 'hotel', 'food', 'wish', 'route', 'plan', 'cost'][i]}">${t}</a></li>`).join('')}</ol></div>
    <div class="card"><h2>여행 기본 정보</h2>
      <label class="f">여행 이름</label><input type="text" data-set="name" value="${esc(s.name)}">
      <label class="f">목적지 ${s.destination ? `<span class="badge pri">📍 ${esc(s.destination.name)}</span>` : ''}</label>
      ${searchBox('dest', '도시나 지역 검색 (예: 오사카, 제주)')}
      <div class="row mt"><div class="grow"><label class="f">출발일</label><input type="date" data-set="startDate" value="${esc(s.startDate)}"></div>
      <div class="grow"><label class="f">도착일</label><input type="date" data-set="endDate" value="${esc(s.endDate)}"></div></div>
      <label class="f">통화</label><select data-set="currency">${['KRW', 'JPY', 'USD', 'EUR', 'CNY', 'TWD', 'THB', 'VND'].map(c => `<option ${c === cur() ? 'selected' : ''}>${c}</option>`).join('')}</select>
    </div>
    <div class="card"><h2>구성원 <span class="muted small">${ms.length}명</span></h2>
      <p class="hint">사람마다 여행 날짜가 다르면 날짜를 따로 적어 두세요. 일정에서 그 사람이 없는 날은 표시돼요.</p>
      ${ms.map(m => `<div class="member-row">${dot(m)}<div class="grow"><b>${esc(m.name)}</b> ${m.id === s.ownerId ? '<span class="badge">만든 사람</span>' : ''} ${m.id === meId() ? '<span class="badge pri">나</span>' : ''}
        <div class="small muted">${m.startDate || m.endDate ? `📅 ${esc(m.startDate || s.startDate || '?')} ~ ${esc(m.endDate || s.endDate || '?')}` : '전체 일정 함께'}</div></div>
        <button class="btn sm" data-action="editMember" data-id="${m.id}">편집</button></div>`).join('')}
      <div class="row mt"><button class="btn" data-action="addMember">+ 구성원 추가</button><button class="btn pri" data-action="share">카톡으로 초대하기</button></div>
    </div>
    <div class="card"><h2>📩 예약 메일에서 불러오기</h2>
      <p class="hint">호텔·항공권·박물관·미술관·공연·식당 예약 메일을 읽어서 숙소, 항공편, 시간이 정해진 일정으로 넣어 드려요. 넣기 전에 한 번 확인할 수 있어요.</p>
      <div class="row"><button class="btn pri" data-action="gmailImport">${ui.busy.gmail ? esc(ui.busy.gmail) : 'Gmail에서 찾기'}</button>
      <button class="btn" data-action="pasteImport">메일 내용 붙여넣기</button><button class="btn" data-action="emlImport">메일 파일(.eml)</button></div>
    </div>
    <div class="card"><h2>✈️ 항공편</h2>
      <p class="hint">도착편이 있는 날은 공항에서 일정이 시작되고, 출발편이 있는 날은 출발 2시간 30분 전에 공항에 도착하도록 일정이 끝나요.</p>
      ${flightList()}
      <button class="btn mt" data-action="addFlight">+ 항공편 직접 입력</button>
    </div>
    <div class="card"><h2>내 여행 목록</h2>
      ${allTrips.map(([id, t]) => `<div class="member-row"><div class="grow">${esc(t.name || id)} ${id === Store.tripId ? '<span class="badge pri">지금 보는 중</span>' : ''}</div>
        ${id === Store.tripId ? '' : `<button class="btn sm" data-action="openTrip" data-id="${id}">열기</button>`}
        <button class="btn sm bad" data-action="askDelTrip" data-id="${id}">삭제</button></div>`).join('') || '<p class="hint">여행이 없어요.</p>'}
      <button class="btn mt" data-action="newTrip">+ 새 여행 만들기</button>
    </div>`;
  }

  function flightList() {
    const fs = Object.values(S().flights).sort((a, b) => (a.dep || a.arr || '').localeCompare(b.dep || b.arr || ''));
    if (!fs.length) return '<p class="hint">아직 항공편이 없어요.</p>';
    return fs.map(f => `<div class="member-row"><span class="dot" style="background:${f.dir === 'in' ? '#0891b2' : f.dir === 'out' ? '#7c3aed' : '#9ca3af'}">✈</span>
      <div class="grow"><b>${esc(f.no || '')}</b> ${esc(f.from || '')} → ${esc(f.to || '')} <span class="badge ${f.dir === 'in' ? 'pri' : f.dir === 'out' ? 'warn' : ''}">${f.dir === 'in' ? '여행지 도착편' : f.dir === 'out' ? '여행지 출발편' : '기타'}</span>
      <div class="small muted">출발 ${esc((f.dep || '').replace('T', ' '))} · 도착 ${esc((f.arr || '').replace('T', ' '))}${f.airport?.lat ? '' : ' · ⚠️ 공항 위치 없음'}${f.confirmation ? ' · 예약 ' + esc(f.confirmation) : ''}</div></div>
      <button class="btn sm" data-action="editFlight" data-id="${f.id}">편집</button></div>`).join('');
  }
  // 메모 버튼 마우스오버 미리보기 (data-tip → CSS 말풍선)
  const memoTip = (p, kind) => {
    const lines = [];
    if (p.memo) lines.push('📝 ' + p.memo); else lines.push('메모 없음 · 눌러서 추가');
    if (kind === 'spot') lines.push('⏱ 머무는 시간 ' + (p.durationMin || 90) + '분');
    if (p.booking && p.booking.date) lines.push('🎫 예약 ' + p.booking.date + (p.booking.time ? ' ' + p.booking.time : ''));
    return `data-tip="${esc(lines.join('\n'))}"`;
  };
  const bookingBadge = p => p.booking && p.booking.date ? `<span class="badge ok">🎫 예약 ${esc(p.booking.date.slice(5).replace('-', '/'))} ${esc(p.booking.time || '')}</span>` : '';

  // ---------- 탭 2: 숙소 ----------
  function tabHotel() {
    const hs = Object.values(S().hotels).sort((a, b) => (a.checkIn || '').localeCompare(b.checkIn || ''));
    return `<h2>🏨 숙소</h2>
    <p class="hint">호텔 이름으로 검색해서 고르세요. 숙소를 여러 곳 쓰면 체크인·체크아웃 날짜로 날짜별 출발지가 정해져요.</p>
    <div class="card">${searchBox('hotel', '호텔 이름 검색 (예: 난바 오리엔탈 호텔)')}</div>
    <div class="list">${hs.length ? hs.map(h => `<div class="item"><div class="dot" style="background:#0f766e">🏨</div><div class="body">
      <div class="name">${esc(h.name)}</div><div class="meta">${esc(h.address || '')}</div>
      <div class="meta">📅 ${esc(h.checkIn || '?')} → ${esc(h.checkOut || '?')} ${h.price ? ' · 💰 ' + U.money(h.price, cur()) : ''}</div>
      ${h.memo ? `<div class="meta">📝 ${esc(h.memo)}</div>` : ''}
      <div class="tools"><button class="btn sm" data-action="editHotel" data-id="${h.id}">편집</button>
      <button class="btn sm" data-action="foodNear" data-id="${h.id}">🍽️ 근처 맛집</button>${placeLinks(h)}
      <button class="btn sm bad" data-action="delHotel" data-id="${h.id}">삭제</button></div></div></div>`).join('') : '<div class="empty">아직 숙소가 없어요.</div>'}</div>`;
  }
  function hotelModal(h, isNew) {
    const s = S();
    showModal(`<h2>${esc(h.name)}</h2><p class="hint">${esc(h.address || '')}</p>
      <div class="row"><div class="grow"><label class="f">체크인</label><input type="date" id="h_in" value="${esc(h.checkIn || s.startDate || '')}"></div>
      <div class="grow"><label class="f">체크아웃</label><input type="date" id="h_out" value="${esc(h.checkOut || s.endDate || '')}"></div></div>
      <div class="row"><div class="grow"><label class="f">체크인 시각</label><input type="time" id="h_cit" value="${esc(h.checkInTime || '15:00')}"></div>
      <div class="grow"><label class="f">체크아웃 시각</label><input type="time" id="h_cot" value="${esc(h.checkOutTime || '11:00')}"></div></div>
      <label class="f">이전 호텔에서 옮겨 오는 날의 동선</label><select id="h_mo"><option value="drop" ${h.moveOpt !== 'stay' ? 'selected' : ''}>🧳 체크아웃 후 이 호텔에 먼저 짐 맡기고 바로 일정</option><option value="stay" ${h.moveOpt === 'stay' ? 'selected' : ''}>🚶 이전 호텔에 짐 맡기고 다니다가 체크인 시각에 이동</option></select>
      <label class="f">숙박비 합계 (${cur()}) — 비용 탭에 자동으로 들어가요</label><input type="number" id="h_price" inputmode="decimal" value="${esc(h.price || '')}">
      <label class="f">결제한 사람</label><select id="h_payer">${members().map(m => `<option value="${m.id}" ${m.id === (h.payer || meId()) ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>
      <label class="f">메모 (예약번호, 조식 포함 등)</label><input type="text" id="h_memo" value="${esc(h.memo || '')}">
      <div class="actions"><button class="btn" data-action="closeModal">취소</button><button class="btn pri" data-action="saveHotel" data-id="${h.id}" data-new="${isNew ? 1 : ''}">저장</button></div>`);
    ui.editingHotel = h;
  }

  // ---------- 탭 3: 맛집 ----------
  // 타베로그: 공개 API가 없고 자동 수집이 약관상 금지라, 링크로 확인하고 점수를 적어 두면 걸러 줌
  const tbKey = r => String(r.placeId || r.name || '').replace(/[.#$\[\]\/]/g, '_');
  const tbScore = r => { const v = S().tabelog?.[tbKey(r)]; return v === undefined || v === null || v === '' ? null : Number(v); };
  const isJapan = r => /일본|japan|日本/i.test(r?.address || '') || /일본|japan|日本/i.test(S().destination?.address || S().destination?.name || '');
  const tbLink = r => 'https://www.google.com/search?q=' + encodeURIComponent(r.name + ' 食べログ');
  function tbBox(r) {
    if (!isJapan(r)) return '';
    const sc = tbScore(r);
    return `<span class="tb ${sc === null ? '' : sc >= ui.minTabelog ? 'ok' : 'bad'}"><a href="${tbLink(r)}" target="_blank" rel="noopener" title="타베로그 점수 확인">타베로그</a>
      <input type="number" step="0.01" min="1" max="5" placeholder="?" value="${sc === null ? '' : sc}" data-tabelog="${esc(tbKey(r))}" title="타베로그 점수를 적으면 ${ui.minTabelog} 미만은 숨겨져요"></span>`;
  }
  function passFood(r) {
    if (ui.minGoogleOn && MapView.kind === 'google' && !(Number(r.rating) >= ui.minGoogle && Number(r.ratingCount) >= ui.minReviews)) return false;
    const sc = tbScore(r);
    if (ui.minTabelogOn && sc !== null && sc < ui.minTabelog) return false;
    return true;
  }
  // ---------- 후보 목록: 카테고리 골라 보기·접기 ----------
  const SPOT_CATS = [
    ['museum', '🏛️ 박물관·미술관', /museum|art_gallery|gallery|박물관|미술관|기념관|과학관|아쿠아리움|aquarium/i],
    ['shop', '🛍️ 쇼핑', /shopping|store|mall|market|department|outlet|쇼핑|백화점|시장|마켓|아울렛|상점가|돈키호테/i],
    ['nature', '🌳 자연·공원', /park|garden|natural|beach|mountain|hiking|lake|공원|정원|해변|산|호수|숲|폭포/i],
    ['fun', '🎢 놀이·체험', /amusement|theme_park|zoo|aquarium|bowling|spa|onsen|activity|experience|유니버설|디즈니|테마파크|동물원|온천|체험|놀이/i],
    ['history', '⛩️ 역사·사찰', /temple|shrine|church|place_of_worship|castle|historic|monument|절|사찰|신사|성당|교회|성$|궁|유적|tower/i],
    ['sight', '📸 관광명소', /tourist_attraction|attraction|viewpoint|landmark|observation|전망|타워|거리|야경|명소/i]
  ];
  function spotCat(p) {
    const hay = (p.types || []).join(' ') + ' ' + (p.name || '');
    for (const [k, , re] of SPOT_CATS) if (re.test(hay)) return k;
    return 'etc';
  }
  const SPOT_LABEL = k => (SPOT_CATS.find(c => c[0] === k) || [k, '📌 기타'])[1];
  ui.collapsed = new Set(JSON.parse(localStorage.getItem('tp_collapsed') || '[]'));
  const saveCollapsed = () => localStorage.setItem('tp_collapsed', JSON.stringify([...ui.collapsed]));
  // groups: [{key, title(html), count, body(html)}]
  function catBlocks(tab, groups, filterKey) {
    // 여러 분류를 골라 선택한 것만 볼 수 있음 (비어 있으면 전체)
    const sel = (Array.isArray(ui[filterKey]) ? ui[filterKey] : []).filter(k => groups.some(g => g.key === k));
    const on = k => sel.includes(k);
    const shown = groups.filter(g => !sel.length || on(g.key));
    const allCollapsed = shown.length && shown.every(g => ui.collapsed.has(tab + ':' + g.key));
    return `<div class="chips catbar"><button class="chip ${!sel.length ? 'on' : ''}" data-action="catSel" data-f="${filterKey}" data-v="all">전체</button>
      ${groups.map(g => `<button class="chip ${on(g.key) ? 'on' : ''}" data-action="catSel" data-f="${filterKey}" data-v="${esc(g.key)}">${g.chip} ${g.count}</button>`).join('')}
      ${groups.length > 1 ? `<button class="chip ghost" data-action="catAll" data-tab="${tab}" data-keys="${esc(shown.map(g => g.key).join('|'))}" data-c="${allCollapsed ? '' : '1'}">${allCollapsed ? '모두 펼치기 ▾' : '모두 접기 ▸'}</button>` : ''}</div>
      ${shown.map(g => { const c = ui.collapsed.has(tab + ':' + g.key); return `<div class="group-title clickable" data-action="catToggle" data-k="${esc(tab + ':' + g.key)}"><span class="caret">${c ? '▸' : '▾'}</span>${g.title} <span class="badge">${g.count}</span></div>
        ${c ? '' : `<div class="list">${g.body}</div>`}`; }).join('')}`;
  }

  function tabFood() {
    const hs = Object.values(S().hotels);
    if (!ui.foodBase && hs[0]) ui.foodBase = hs[0].id;
    backfillPrices();
    const base = S().hotels[ui.foodBase];
    const allCands = placesOf('food');
    if (ui.foodWho !== 'all' && !members().some(m => m.id === ui.foodWho)) ui.foodWho = 'all';
    const cands = ui.foodWho === 'all' ? allCands : allCands.filter(p => p.addedBy === ui.foodWho);
    const groups = FOOD.group(cands);
    const existing = new Set(allCands.map(p => p.placeId));
    const passed = ui.foodResults.filter(passFood);
    const hidden = ui.foodResults.length - passed.length;
    const res = passed.filter(r => ui.foodFilter === 'all' || r.foodMain === ui.foodFilter);
    const mainsInRes = [...new Set(passed.map(r => r.foodMain))];
    const jp = isJapan(S().hotels[ui.foodBase]);
    return `<h2>🍽️ 맛집 후보</h2>
    <p class="hint">숙소 근처 식당을 추천받아 후보에 담고, 가족끼리 👍 투표하세요. 같은 종류(예: 스시집 2곳)를 고르면 자동으로 묶여요.</p>
    <div class="card"><b>숙소 근처 추천</b>
      ${hs.length ? `<div class="chips">${hs.map(h => `<button class="chip ${h.id === ui.foodBase ? 'on' : ''}" data-action="foodBase" data-id="${h.id}">🏨 ${esc(h.name)}</button>`).join('')}</div>
      <div class="row"><select class="grow" id="foodRadius">${[[500, '걸어서 5분 (500m)'], [900, '걸어서 10분 (900m)'], [1500, '1.5km'], [3000, '3km']].map(([v, t]) => `<option value="${v}" ${v == ui.foodRadius ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <button class="btn pri" data-action="findFood" ${base ? '' : 'disabled'}>${ui.busy.food ? '찾는 중…' : '근처 맛집 찾기'}</button></div>` : '<p class="hint">먼저 <a href="#" data-action="tab" data-tab="hotel">숙소</a>를 정하면 근처 식당을 추천해 드려요.</p>'}
      <div class="chips mt">${MapView.kind === 'google' ? `<button class="chip ${ui.minGoogleOn ? 'on' : ''}" data-action="toggleMin" data-k="minGoogleOn">구글 ⭐${ui.minGoogle.toFixed(1)} 이상 · 리뷰 ${ui.minReviews}개 이상</button>` : ''}
        ${jp ? `<button class="chip ${ui.minTabelogOn ? 'on' : ''}" data-action="toggleMin" data-k="minTabelogOn">타베로그 ${ui.minTabelog.toFixed(2)} 이상</button>` : ''}</div>
      ${jp ? `<p class="hint small">타베로그는 공개 API가 없어 점수를 자동으로 못 가져와요. 식당 옆 "타베로그"를 눌러 점수를 보고 칸에 적으면, ${ui.minTabelog} 미만은 바로 숨겨지고 가족 모두에게 공유돼요.</p>` : ''}
      ${ui.foodResults.length ? `${hidden ? `<p class="small muted">기준 미달 ${hidden}곳은 숨겼어요. 더 보려면 범위를 넓혀 보세요.</p>` : ''}<div class="chips mt"><button class="chip ${ui.foodFilter === 'all' ? 'on' : ''}" data-action="foodFilter" data-v="all">전체 ${passed.length}</button>
        ${mainsInRes.map(m => `<button class="chip ${ui.foodFilter === m ? 'on' : ''}" data-action="foodFilter" data-v="${m}">${FOOD.MAINS[m].icon} ${FOOD.MAINS[m].label}</button>`).join('')}</div>
        <div class="results list">${res.map(r => `<div class="item ${ui.focus?.key === 'r:' + r.placeId ? 'sel' : ''}"><div class="body"><div class="name pick" data-action="foodShow" data-src="res" data-i="${ui.foodResults.indexOf(r)}">📍 ${esc(r.name)}</div>
          <div class="meta"><span class="badge">${FOOD.MAINS[r.foodMain].icon} ${FOOD.MAINS[r.foodMain].label}${r.foodSub ? ' · ' + esc(r.foodSub) : ''}</span> ${r.dist ? Math.round(r.dist * 1000) + 'm' : ''} ${r.rating ? '<b>⭐' + r.rating + '</b>' + (r.ratingCount ? ` <span class="muted">(${r.ratingCount})</span>` : '') : '<span class="muted">평점 없음</span>'}${priceTag(r)} ${tbBox(r)}</div></div>
          ${existing.has(r.placeId) ? '<span class="badge ok">담음</span>' : `<button class="btn sm pri" data-action="addFood" data-i="${ui.foodResults.indexOf(r)}">+ 후보</button>`}</div>`).join('')}</div>` : ''}
    </div>
    <div class="card"><b>직접 검색해서 추가</b>${searchBox('food', '식당 이름 검색')}</div>
    <h3>후보 ${cands.length}곳</h3>
    <div class="chips"><button class="chip ${ui.foodWho === 'all' ? 'on' : ''}" data-action="foodWho" data-v="all">전체 ${allCands.length}</button>
      ${members().map(m => `<button class="chip ${ui.foodWho === m.id ? 'on' : ''}" data-action="foodWho" data-v="${m.id}">${esc(m.name)} ${allCands.filter(p => p.addedBy === m.id).length}</button>`).join('')}</div>
    ${groups.length ? catBlocks('food', groups.map(g => ({ key: g.key, chip: `${g.icon} ${esc(g.label)}`, count: g.items.length,
      title: `${g.icon} ${esc(g.label)} ${g.parent ? `<span class="small muted">${esc(g.parent)}</span>` : ''}`,
      body: g.items.sort((a, b) => Planner.score(b, S()) - Planner.score(a, S())).map(p => foodItem(p)).join('') })), 'foodCat') : '<div class="empty">아직 후보가 없어요.</div>'}`;
  }
  function foodItem(p) {
    const by = mem(p.addedBy);
    return `<div class="item ${ui.focus?.key === 'p:' + p.id ? 'sel' : ''}"><div class="body"><div class="name pick" data-action="foodShow" data-src="cand" data-id="${p.id}">📍 ${esc(p.name)} ${bookingBadge(p)}</div>
      <div class="meta">${by ? dot(by, true) + ' ' + esc(by.name) + ' 추천' : ''} ${p.rating ? '⭐' + p.rating + (p.ratingCount ? ` <span class="muted">(${p.ratingCount})</span>` : '') : ''}${priceTag(p)} ${tbBox(p)} ${p.memo ? '· ' + esc(p.memo) : ''}${paidTag(p) ? '<br>' + paidTag(p) : ''}</div>
      <div class="tools"><select class="btn sm" data-catfor="${p.id}">${Object.entries(FOOD.MAINS).map(([k, m]) => `<option value="${k}" ${k === p.foodMain ? 'selected' : ''}>${m.icon} ${m.label}</option>`).join('')}</select>
      <select class="btn sm" data-subfor="${p.id}"><option value="">세부 종류 없음</option>${FOOD.subsOf(p.foodMain).map(s => `<option ${s === p.foodSub ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
      ${placeLinks(p)}<button class="btn sm" data-action="payFood" data-id="${p.id}">🧾 결제 기록</button><button class="btn sm tip" data-action="editPlace" data-id="${p.id}" ${memoTip(p, 'food')}>${p.memo ? '📝 ' : ''}메모</button><button class="btn sm bad" data-action="delPlace" data-id="${p.id}">삭제</button></div></div>
      ${voteBox(p)}</div>`;
  }

  // ---------- 탭 4: 가고 싶은 곳 ----------
  function tabWish() {
    let ps = placesOf('spot');
    if (ui.wishFilter !== 'all') ps = ps.filter(p => p.addedBy === ui.wishFilter);
    ps.sort((a, b) => (b.mustGo ? 1 : 0) - (a.mustGo ? 1 : 0) || Planner.score(b, S()) - Planner.score(a, S()));
    const myUnvoted = placesOf('spot').concat(placesOf('food')).filter(p => (p.votes || {})[meId()] === undefined && p.addedBy !== meId()).length;
    return `<h2>📍 가고 싶은 곳</h2>
    <p class="hint">각자 가고 싶은 곳을 마음껏 넣고, 다른 사람이 넣은 곳에 👍/👎 투표하세요. ⭐는 "꼭 가야 하는 곳"이에요. 넣은 사람은 자동으로 찬성으로 쳐요.</p>
    ${myUnvoted ? `<div class="card" style="background:#fffbeb;border-color:#fde68a">🗳️ 아직 투표 안 한 곳이 <b>${myUnvoted}곳</b> 있어요.</div>` : ''}
    <div class="card">${searchBox('wish', '관광지·쇼핑·체험 장소 검색')}</div>
    <div class="chips"><button class="chip ${ui.wishFilter === 'all' ? 'on' : ''}" data-action="wishFilter" data-v="all">전체 ${placesOf('spot').length}</button>
      ${members().map(m => `<button class="chip ${ui.wishFilter === m.id ? 'on' : ''}" data-action="wishFilter" data-v="${m.id}">${esc(m.name)} ${placesOf('spot').filter(p => p.addedBy === m.id).length}</button>`).join('')}</div>
    ${ps.length ? (() => {
      const by = {}; ps.forEach(p => { const k = spotCat(p); (by[k] = by[k] || []).push(p); });
      const order = [...SPOT_CATS.map(c => c[0]), 'etc'].filter(k => by[k]);
      return catBlocks('wish', order.map(k => ({ key: k, chip: SPOT_LABEL(k), count: by[k].length, title: SPOT_LABEL(k), body: by[k].map(wishItem).join('') })), 'wishCat');
    })() : '<div class="empty">아직 장소가 없어요. 위에서 검색해서 추가하세요.</div>'}`;
  }
  function wishItem(p) {
      const by = mem(p.addedBy);
      return `<div class="item ${ui.focus?.key === 'p:' + p.id ? 'sel' : ''}"><div class="body"><div class="name pick" data-action="foodShow" data-src="cand" data-id="${p.id}">📍 ${p.mustGo ? '⭐ ' : ''}${esc(p.name)} ${bookingBadge(p)}</div>
        <div class="meta">${by ? dot(by, true) + ' ' + esc(by.name) : ''} · 머무는 시간 ${p.durationMin || 90}분 ${p.memo ? '· ' + esc(p.memo) : ''}</div>
        <div class="tools"><button class="btn sm ${p.mustGo ? 'on' : ''}" data-action="must" data-id="${p.id}">⭐ 꼭 가기</button>
        <button class="btn sm tip" data-action="editPlace" data-id="${p.id}" ${memoTip(p, 'spot')}>${p.memo ? '📝 ' : ''}메모·시간</button>${placeLinks(p)}
        <button class="btn sm bad" data-action="delPlace" data-id="${p.id}">삭제</button></div></div>${voteBox(p)}</div>`;
  }

  // ---------- 탭 5: 추천 루트 ----------
  // 숙소 옮기는 날: 짐 맡기기 / 체크인 이동 옵션 선택
  function moveDayCard(date, ctx) {
    if (!date) return '';
    const fr = Planner.dayFrame(S(), date, '09:30');
    if (!fr.moveDay || !fr.moveTo || fr.outF) return '';
    const h = fr.moveTo, from = fr.moveFrom;
    return `<div class="card"><b>🧳 숙소 이동일 (${esc(from.name)} → ${esc(h.name)})</b>
      <label class="f">동선</label><select id="mv_opt_${ctx}_${h.id}"><option value="drop" ${fr.moveOpt !== 'stay' ? 'selected' : ''}>체크아웃(${esc(from.checkOutTime || '11:00')}) 후 ${esc(h.name)}에 먼저 짐 맡기고 바로 일정</option><option value="stay" ${fr.moveOpt === 'stay' ? 'selected' : ''}>${esc(from.name)}에 짐 맡기고 다니다가 체크인 시각에 이동</option></select>
      <label class="f">${esc(h.name)} 체크인 시각</label><input type="time" id="mv_cit_${ctx}_${h.id}" value="${esc(h.checkInTime || '15:00')}">
      <button class="btn pri wide mt" data-action="moveOptApply" data-hid="${h.id}" data-date="${esc(date)}" data-ctx="${ctx}">이 옵션으로 이 날 다시 짜기</button></div>`;
  }

  // ---------- 일별 일정 만들기 / 합치기 ----------
  function pickedPieces(s) {
    const by = {};
    Object.values(s.dayPlans).forEach(p => {
      const c = by[p.date];
      if (!c || (p.picked && !c.picked) || (p.picked === c.picked && p.createdAt > c.createdAt)) by[p.date] = p;
    });
    return by;
  }
  function dayModeHtml(s) {
    const ds = Planner.days(s);
    const picks = pickedPieces(s);
    const all = Object.values(s.dayPlans);
    const ready = placesOf('spot').length;
    const di = Math.min(+ui.drDate || 0, ds.length - 1);
    const have = ds.filter(d => d && picks[d]).length;
    return `<p class="hint">날짜를 골라 그 날만 추천 루트를 만들어요. 마음에 안 들면 같은 날을 다시 만들어 비교하고, 쓸 것을 ✅로 고르세요. 여러 날이 쌓이면 아래에서 하나의 전체 일정으로 합칠 수 있어요. 다른 날에 고른 장소는 자동으로 빠져요.</p>
    <div class="card">
      <div class="row"><div class="grow"><label class="f">날짜</label><select id="dr_date">${ds.map((d, i) => `<option value="${i}" ${i === di ? 'selected' : ''}>${U.dayLabel(d, i)}${d && picks[d] ? ' ✅' : ''}</option>`).join('')}</select></div>
      <div class="grow"><label class="f">스타일</label><select id="dr_k2">${Object.entries(Planner.STRATEGIES).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join('')}</select></div></div>
      <div class="row"><div class="grow"><label class="f">장소 수</label><select id="dr_n2"><option value="0">스타일 기본</option>${[1, 2, 3, 4, 5, 6].map(x => `<option value="${x}">${x}곳</option>`).join('')}</select></div>
      <div class="grow"><label class="f">출발 시각</label><input type="time" id="dr_t2" value="${esc(ui.startTime || '09:30')}"></div></div>
      <button class="btn pri wide mt" data-action="dayPieceMake" ${ready ? '' : 'disabled'}>✨ 이 날 추천 루트 만들기</button>
      ${ready ? '' : '<p class="hint">먼저 <a href="#" data-action="tab" data-tab="wish">가고 싶은 곳</a>을 넣어 주세요.</p>'}
    </div>
    ${ui.pieceView && s.dayPlans[ui.pieceView] ? `<div class="card"><span class="small">지도에 선택한 날만 보여요.</span> <button class="btn sm" data-action="dayPieceView" data-id="${ui.pieceView}">🗺️ 모든 날 함께 보기</button></div>` : ''}
    <div class="card"><b>✍️ 직접 골라 만들기</b>
      <p class="hint">가고 싶은 곳에서 이 날 갈 곳을 직접 고르면 그 날 일정을 만들어요. 위에서 고른 날짜·출발 시각을 써요.</p>
      ${placesOf('spot').length ? `<div class="chips" style="flex-wrap:wrap">${placesOf('spot').map(p => {
        const k = ui.manualSel.indexOf(p.id), bk = p.booking && p.booking.date ? ` 🎫${esc(p.booking.date.slice(5))}` : '';
        return `<button class="chip ${k >= 0 ? 'on' : ''}" data-action="manualToggle" data-id="${p.id}">${k >= 0 ? (k + 1) + '. ' : ''}${esc(p.name)}${bk}</button>`;
      }).join('')}</div>` : '<div class="empty small">가고 싶은 곳이 없어요.</div>'}
      <label class="f" style="display:flex;gap:6px;align-items:center;margin-top:8px"><input type="checkbox" id="manual_opt" ${ui.manualOpt === false ? '' : 'checked'} data-manualopt="1"> 이동이 짧도록 순서 자동 정리 (끄면 고른 순서대로)</label>
      <button class="btn pri wide mt" data-action="manualMake" ${ui.manualSel.length ? '' : 'disabled'}>✍️ 고른 ${ui.manualSel.length}곳으로 이 날 일정 만들기</button></div>
    ${ds.map(d => moveDayCard(d, 'day')).join('')}
    ${ds.map((d, i) => {
      const list = all.filter(p => p.date === d).sort((a, b) => b.createdAt - a.createdAt);
      if (!list.length) return '';
      return `<div class="card"><b style="color:${DAY_COLORS[i % 8]}">${U.dayLabel(d, i)}</b>
        ${list.map(p => {
          const on = picks[d] && picks[d].id === p.id;
          const sch = Planner.schedule(s, { startTime: p.startTime }, p, i);
          const nm = it => it.placeId ? esc(s.places[it.placeId]?.name || '?') : esc(it.free || '자유');
          return `<div class="rday ${on ? 'open' : ''}" style="border-left-color:${DAY_COLORS[i % 8]}"><div class="row"><b class="grow">${p.strategy === 'manual' ? '✍️ 직접 선택' : esc(Planner.STRATEGIES[p.strategy]?.name || '추천')} ${on ? '<span class="badge ok">✅ 합치기에 사용</span>' : ''}</b>
            <span class="small muted">🚶 ${sch.km.toFixed(1)}km</span></div>
            ${p.items.map((it, j) => {
              const r = sch.rows[j], pl = it.placeId && s.places[it.placeId];
              return `${r && r.travelKm > 0.05 ? `<div class="rleg">${U.travelLabel(r.travelKm)}</div>` : ''}<div class="ritem"><span class="time">${r ? U.hm(r.arrive) : ''}</span>
                <span class="grow">${it.meal ? `<span class="badge warn">${esc(it.meal)}</span> ` : ''}${pl && pl.kind === 'food' ? (FOOD.MAINS[pl.foodMain]?.icon || '🍴') + ' ' : ''}${nm(it)}</span>
                <span class="rtools"><button class="btn sm" data-action="pieceMv" data-piece="${p.id}" data-i="${j}" data-d="-1" ${j === 0 ? 'disabled' : ''}>↑</button><button class="btn sm" data-action="pieceMv" data-piece="${p.id}" data-i="${j}" data-d="1" ${j === p.items.length - 1 ? 'disabled' : ''}>↓</button><button class="btn sm bad" data-action="pieceItemDel" data-piece="${p.id}" data-i="${j}">✕</button></span></div>`;
            }).join('') || '<div class="empty small">비어 있어요</div>'}
            <div class="tools"><button class="btn sm pri" data-action="pieceAdd" data-piece="${p.id}">+ 장소 추가</button><button class="btn sm ${ui.pieceView === p.id ? 'on' : ''}" data-action="dayPieceView" data-id="${p.id}">🗺️ 지도에서 경로 보기</button><button class="btn sm" data-action="dayFoods" data-piece="${p.id}">🍽️ 근처 맛집</button>${on ? '' : `<button class="btn sm pri" data-action="dayPiecePick" data-id="${p.id}">✅ 이 안 쓰기</button>`}<button class="btn sm bad" data-action="dayPieceDel" data-id="${p.id}">삭제</button></div></div>`;
        }).join('')}</div>`;
    }).join('')}
    <div class="card"><b>🧩 일정 합치기</b>
      <p class="hint">${have ? `${ds.length}일 중 ${have}일이 준비됐어요.${have < ds.length ? ' 없는 날은 "자유 일정"으로 비워 둬요.' : ''} 합친 일정은 전체 일정 목록에 새 안으로 들어가요.` : '일별 일정을 먼저 만들어 주세요.'}</p>
      <button class="btn pri wide" data-action="dayMerge" ${have ? '' : 'disabled'}>🧩 선택한 일별 일정 합치기</button></div>`;
  }

  function tabRoute() {
    const s = S();
    const plans = Object.values(s.plans).sort((a, b) => (b.id === s.finalPlanId) - (a.id === s.finalPlanId) || Object.keys(b.votes || {}).length - Object.keys(a.votes || {}).length || b.createdAt - a.createdAt);
    const ready = placesOf('spot').length;
    const modeBar = `<div class="chips"><button class="chip ${ui.routeMode === 'all' ? 'on' : ''}" data-action="routeMode" data-v="all">📅 전체 일정 만들기</button><button class="chip ${ui.routeMode === 'day' ? 'on' : ''}" data-action="routeMode" data-v="day">🗓️ 일별 일정 만들기</button></div>`;
    if (ui.routeMode === 'day') return `<h2>🧭 추천 루트</h2>${modeBar}${dayModeHtml(s)}`;
    return `<h2>🧭 추천 루트</h2>${modeBar}
    <p class="hint">투표 점수와 위치를 보고 날짜별 동선을 자동으로 짜요. 가까운 곳끼리 같은 날로 묶고, 숙소에서 출발해 돌아오는 순서로 정렬한 뒤, 동선 근처 맛집을 점심·카페·저녁에 넣어요. 3가지 안을 만들어 가족 투표로 고르세요. 이동은 걸어서 20분 이내면 도보, 그보다 멀면 지하철 기준이에요 (버스·택시 제외).</p>
    <div class="card">
      <div class="row"><div class="grow"><label class="f">하루 장소 수</label><select id="pace"><option value="0">안마다 다르게 (기본)</option>${[2, 3, 4, 5, 6].map(n => `<option value="${n}" ${ui.pace == n ? 'selected' : ''}>${n}곳</option>`).join('')}</select></div>
      <div class="grow"><label class="f">매일 출발 시각</label><input type="time" id="startTime" value="${esc(ui.startTime)}"></div></div>
      <button class="btn pri wide mt" data-action="generate" ${ready ? '' : 'disabled'}>✨ 추천 루트 3가지 만들기</button>
      ${ready ? '' : '<p class="hint">먼저 <a href="#" data-action="tab" data-tab="wish">가고 싶은 곳</a>을 넣어 주세요.</p>'}
      ${!s.startDate ? '<p class="hint">⚠️ 여행 날짜가 없어서 3일 일정으로 만들어요.</p>' : ''}
    </div>
    ${plans.length ? `<div class="card"><b>✨ 날짜별로 추천받기</b>
      <p class="hint">일정이 길면 하루씩 만들 수 있어요. 안과 날짜를 고르면 그 날만 새로 짜요.</p>
      <div class="row"><div class="grow"><label class="f">안</label><select id="dr_plan">${plans.map(p => `<option value="${p.id}" ${p.id === (ui.planId || plans[0].id) ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
      <div class="grow"><label class="f">날짜</label><select id="dr_day">${plans[0].days.map((d, i) => `<option value="${i}">${U.dayLabel(d.date, i)}</option>`).join('')}</select></div></div>
      <button class="btn pri wide mt" data-action="dayRecommendPick">✨ 이 날 추천 루트 만들기</button></div>` : '<p class="hint">3가지 안을 만들면 날짜별로 하루씩 다시 추천받을 수도 있어요.</p>'}
    ${plans.map(p => {
      const st = Planner.stats(s, p);
      const vs = Object.keys(p.votes || {});
      const fin = p.id === s.finalPlanId;
      return `<div class="card plan-card ${fin ? 'final' : ''}"><div class="row"><b class="grow">${esc(p.name)} ${fin ? '<span class="badge ok">✅ 확정</span>' : ''} ${p.edited ? '<span class="badge warn">수정됨</span>' : ''}</b></div>
        <div class="small muted">${esc(p.desc || '')}</div>
        <div class="stats"><span>📍 ${st.spots}곳</span><span>🚶 총 ${st.km.toFixed(1)}km</span><span>👍 점수 ${st.sc}</span></div>
        <div class="rdays">${p.days.map((d, i) => routeDay(s, p, d, i)).join('')}</div>
        <div class="small muted">일차를 누르면 그 날만 펼쳐서 순서 바꾸기·빼기·다른 날로 옮기기·추가를 할 수 있어요.</div>
        <div class="row mt"><button class="btn sm ${(p.votes || {})[meId()] ? 'on' : ''}" data-action="votePlan" data-id="${p.id}">👍 이 안이 좋아요 ${vs.length || ''}</button> ${avatars(vs)}</div>
        <div class="tools"><button class="btn sm" data-action="viewPlan" data-id="${p.id}">지도·상세 보기</button>
        <button class="btn sm" data-action="copyPlan" data-id="${p.id}">복사해서 수정</button>
        ${isOwner() ? `<button class="btn sm ${fin ? '' : 'pri'}" data-action="finalize" data-id="${p.id}">${fin ? '확정 취소' : '이 일정으로 확정'}</button>` : ''}
        <button class="btn sm bad" data-action="delPlan" data-id="${p.id}">삭제</button></div></div>`;
    }).join('')}`;
  }

  function legSum(sch) {
    const ls = [...sch.rows.map(r => r.travelKm), sch.back].filter(k => k > 0.05).map(k => U.leg(k));
    const w = ls.filter(l => l.mode === 'walk'), t = ls.filter(l => l.mode !== 'walk');
    return [w.length ? `🚶 도보 ${w.reduce((a, l) => a + l.min, 0)}분` : '', t.length ? `🚇 지하철 ${t.length}번 ${t.reduce((a, l) => a + l.min, 0)}분` : ''].filter(Boolean).join(' · ') || '이동 없음';
  }
  function routeDay(s, p, d, i) {
    const key = p.id + '_' + i, open = !!ui.rOpen[key], col = DAY_COLORS[i % 8];
    const nm = it => it.placeId ? esc(s.places[it.placeId]?.name || '?') : esc(it.free || '자유');
    const head = `<div class="rday-head" data-action="rDay" data-k="${key}"><b style="color:${col}">${U.dayLabel(d.date, i)}</b>
      <span class="grow">${open ? `<span class="small muted">${d.items.length}곳</span>` : (d.items.map(nm).join(' → ') || '<span class="muted">비어 있음</span>')}</span>
      <span class="caret">${open ? '▾' : '✏️'}</span></div>`;
    if (!open) return `<div class="rday" style="border-left-color:${col}">${head}</div>`;
    const sch = Planner.schedule(s, p, d, i);
    const at = {}; sch.rows.forEach(r => at[r.i] = r);
    const ctx = `data-pid="${p.id}" data-di="${i}"`;
    return `<div class="rday open" style="border-left-color:${col}">${head}
      ${d.items.map((it, j) => {
        const r = at[j], pl = s.places[it.placeId];
        const lg = r && r.travelKm > 0.05 ? `<div class="rleg">${U.travelLabel(r.travelKm)}</div>` : '';
        return `${lg}<div class="ritem"><span class="time">${r ? U.hm(r.arrive) : ''}</span>
          <span class="grow">${it.meal ? `<span class="badge warn">${esc(it.meal)}</span> ` : ''}${pl && pl.kind === 'food' ? (FOOD.MAINS[pl.foodMain]?.icon || '🍴') + ' ' : ''}${nm(it)}</span>
          <span class="rtools"><button class="btn sm" data-action="mv" ${ctx} data-i="${j}" data-d="-1" ${j === 0 ? 'disabled' : ''}>↑</button><button class="btn sm" data-action="mv" ${ctx} data-i="${j}" data-d="1" ${j === d.items.length - 1 ? 'disabled' : ''}>↓</button>
          <select class="btn sm" data-moveday="${j}" ${ctx}><option value="">다른 날로</option>${p.days.map((dd, k) => k === i ? '' : `<option value="${k}">${U.dayLabel(dd.date, k)}</option>`).join('')}</select>
          <button class="btn sm bad" data-action="itemDel" ${ctx} data-i="${j}">✕</button></span></div>`;
      }).join('') || '<div class="empty small">이 날은 비어 있어요</div>'}
      ${sch.tooLate ? '<div class="small" style="color:#b91c1c">⚠️ 공항 가는 시간보다 늦어요. 장소를 빼거나 옮겨 주세요.</div>' : ''}
      <div class="tools"><button class="btn sm" data-action="itemAdd" ${ctx}>+ 장소 추가</button><button class="btn sm" data-action="reoptimize" ${ctx}>🔀 순서 최적화</button><button class="btn sm pri" data-action="dayRecommend" ${ctx}>✨ 이 날 추천</button><button class="btn sm" data-action="dayFoods" ${ctx}>🍽️ 근처 맛집</button>
      <button class="btn sm" data-action="viewDay" ${ctx}>🗓️ 시간표·지도</button><span class="small muted right">하루 이동 ${sch.km.toFixed(1)}km · ${legSum(sch)}</span></div></div>`;
  }

  // ---------- 탭 6: 일정 ----------
  function currentPlan() {
    const s = S();
    return s.plans[ui.planId] || s.plans[s.finalPlanId] || Object.values(s.plans)[0] || null;
  }
  function presentOn(m, date) {
    if (!date) return true;
    const st = m.startDate || S().startDate, en = m.endDate || S().endDate;
    return (!st || st <= date) && (!en || date <= en);
  }
  function tabPlan() {
    const s = S();
    const plan = currentPlan();
    if (!plan) return `<h2>🗓️ 일정</h2><div class="empty">아직 일정이 없어요.<br><a href="#" data-action="tab" data-tab="route">추천 루트 만들기</a>에서 시작하세요.</div>`;
    ui.planId = plan.id;
    if (ui.dayIdx >= plan.days.length) ui.dayIdx = 0;
    const plans = Object.values(s.plans);
    const fin = plan.id === s.finalPlanId;
    const di = ui.dayIdx;
    const day = plan.days[di];
    const sch = Planner.schedule(s, plan, day, di);
    const mf = ui.memberFilter;
    const visible = r => mf === 'all' || !r.it.memberIds.length || r.it.memberIds.includes(mf);
    const absent = members().filter(m => !presentOn(m, day.date));
    const dayPts = [sch.start, ...sch.rows.filter(r => r.pos).map(r => r.pos), sch.endPt].filter(Boolean);
    return `<div class="row"><h2 class="grow">🗓️ ${fin ? '확정 일정' : '일정 (후보)'}</h2>
      <select class="btn sm" id="planSel">${plans.map(p => `<option value="${p.id}" ${p.id === plan.id ? 'selected' : ''}>${p.id === s.finalPlanId ? '✅ ' : ''}${esc(p.name)}</option>`).join('')}</select></div>
    ${fin ? '' : `<p class="hint">후보 일정이에요. 고친 뒤 ${isOwner() ? '<a href="#" data-action="finalize" data-id="' + plan.id + '">이 일정으로 확정</a>하세요.' : '만든 사람이 확정해요.'}</p>`}
    <div class="chips"><span class="small muted">누구 일정:</span><button class="chip ${mf === 'all' ? 'on' : ''}" data-action="memberFilter" data-v="all">모두</button>
      ${members().map(m => `<button class="chip ${mf === m.id ? 'on' : ''}" data-action="memberFilter" data-v="${m.id}">${esc(m.name)}</button>`).join('')}</div>
    <div class="day-tabs">${plan.days.map((d, i) => `<button class="chip ${i === di ? 'on' : ''}" style="${i === di ? `background:${DAY_COLORS[i % 8]};border-color:${DAY_COLORS[i % 8]}` : ''}" data-action="day" data-i="${i}">${U.dayLabel(d.date, i)}</button>`).join('')}</div>
    ${mf !== 'all' && mem(mf) && !presentOn(mem(mf), day.date) ? `<div class="card" style="background:#fef2f2">${esc(mem(mf).name)}님은 이 날 여행에 없어요.</div>` : ''}
    ${absent.length && mf === 'all' ? `<div class="small muted">이 날 없는 사람: ${absent.map(m => esc(m.name)).join(', ')}</div>` : ''}
    ${moveDayCard(day.date, 'plan')}
    ${!day.items.length ? `<div class="card empty">이 날은 비어 있어요.<br><span class="small muted">아래 + 장소 추가로 넣거나, 추천 루트에서 새로 만들어 보세요.</span></div>` : `<div class="card tl">
      <div class="row"><span class="time">${U.hm(sch.t0)}</span><b class="grow">${sch.start?.airport ? '' : '🏨 '}${esc(sch.start?.name || '출발')}</b>
        <input type="time" class="btn sm" style="width:110px" data-daystart="${di}" value="${esc(day.startTime || plan.startTime || '09:30')}"></div>
      ${sch.rows.map(r => {
      if (!visible(r)) return '';
      const p = r.p;
      const fm = p && p.kind === 'food' ? FOOD.MAINS[p.foodMain] : null;
      const who = r.it.memberIds.length ? avatars(r.it.memberIds) : '<span class="small muted">모두</span>';
      return `${r.travelKm > 0.05 ? legRow(r.from, r.pos || p, r.travelKm, day.date, r.arrive - U.travelMin(r.travelKm)) : ''}
        <div class="item" style="margin:6px 0"><span class="time">${U.hm(r.arrive)}</span><div class="body">
          <div class="name">${r.it.meal ? `<span class="badge warn">${esc(r.it.meal)}</span> ` : ''}${r.fixed !== null && r.fixed !== undefined ? `<span class="badge ok">🎫 예약 ${U.hm(r.fixed)}</span> ` : ''}${p ? esc(p.name) : esc(r.it.free || '자유')}${r.late ? ' <span class="badge" style="background:#fee2e2;color:#991b1b">예약 시간보다 늦어요</span>' : ''}</div>
          <div class="meta">${fm ? fm.icon + ' ' + fm.label + (p.foodSub ? '·' + esc(p.foodSub) : '') + (p.price ? ' · 💴 ' + esc(p.price) : '') + ' · ' : ''}~${U.hm(r.leave)} (${r.leave - r.arrive}분) · ${who} ${r.it.note ? '· ' + esc(r.it.note) : ''}</div>
          <div class="tools">
            <button class="btn sm" data-action="mv" data-i="${r.i}" data-d="-1" ${r.i === 0 ? 'disabled' : ''}>↑</button>
            <button class="btn sm" data-action="mv" data-i="${r.i}" data-d="1" ${r.i === day.items.length - 1 ? 'disabled' : ''}>↓</button>
            <select class="btn sm" data-moveday="${r.i}"><option value="">다른 날로</option>${plan.days.map((d, j) => j === di ? '' : `<option value="${j}">${U.dayLabel(d.date, j)}</option>`).join('')}</select>
            <button class="btn sm" data-action="itemEdit" data-i="${r.i}">👥 ⏱ 편집</button>
            ${p ? `<button class="btn sm" data-action="itemCost" data-i="${r.i}">💰</button>${placeLinks(p)}` : ''}
            <button class="btn sm bad" data-action="itemDel" data-i="${r.i}">✕</button></div></div></div>`;
    }).join('')}
      ${sch.back > 0.05 ? legRow(sch.backFrom, sch.endPt, sch.back, day.date, sch.end - U.travelMin(sch.back)) : ''}
      <div class="row"><span class="time">${U.hm(sch.end)}</span><b>${sch.outF ? '✈️ ' + esc(sch.outF.airport?.name || '공항') + ' 도착' + ((sch.outF.dep || '').length >= 16 || sch.outF.no ? ' (출발 ' + esc([(sch.outF.dep || '').slice(11, 16), sch.outF.no || ''].filter(Boolean).join(' ')) + ')' : '') : '🏨 숙소 도착'}</b> <span class="small muted right">하루 이동 ${sch.km.toFixed(1)}km · ${legSum(sch)}</span></div>
      ${sch.tooLate ? `<div class="card" style="background:#fef2f2;margin-top:8px">⚠️ 공항에 ${U.hm(sch.limit)}까지 가야 하는데 늦어요. 장소를 빼거나 다른 날로 옮겨 주세요.</div>` : ''}
    </div>`}
    <div class="row"><button class="btn" data-action="itemAdd">+ 장소 추가</button><button class="btn" data-action="reoptimize">🔀 이 날 순서 최적화</button><button class="btn pri" data-action="dayRecommend">✨ 이 날 추천 루트</button><button class="btn" data-action="dayFoods">🍽️ 경로 근처 맛집</button>
      <a class="btn" target="_blank" rel="noopener" href="${U.gmapsDirLink(dayPts)}">구글맵 길찾기</a></div>
    <div class="row mt"><button class="btn" data-action="shareText">📋 일정 텍스트 복사 (카톡 붙여넣기용)</button>
      <button class="btn bad" data-action="askClearPlan">🗑️ 일정 비우기</button></div>`;
  }
  // 구간 이동: 앱 추정 + 구글 교통편(누르면 불러오기) + 구글맵 링크
  const tKey = (a, b) => [a.lat, a.lng, b.lat, b.lng].map(v => (+v).toFixed(5)).join(',');
  function legRow(a, b, km, date, depMin) {
    if (!a || !b) return '';
    const k = tKey(a, b), tr = ui.transit[k];
    const walk = U.leg(km).mode === 'walk';
    return `<div class="move">${U.travelLabel(km)} <a class="small" target="_blank" rel="noopener" href="${U.legLink(a, b, km)}">경로 보기</a>
      ${walk || MapView.kind !== 'google' ? '' : `<button class="btn sm ghost" data-action="gTransit" data-k="${k}" data-a="${a.lat},${a.lng}" data-b="${b.lat},${b.lng}" data-when="${esc(date || '')}|${depMin || 0}">${tr && tr.open ? '▾ 구글 교통편 닫기' : '🚇 구글 교통편'}</button>`}
      ${tr && tr.open ? transitBox(tr) : ''}</div>`;
  }
  // 구글 지도 길찾기(대중교통)를 앱 안에 띄움. 일본은 Routes API로 대중교통을 안 주므로 Maps Embed API 사용
  function transitBox(tr) {
    const key = (window.TRIP_CONFIG || {}).googleMapsApiKey;
    const src = `https://www.google.com/maps/embed/v1/directions?key=${encodeURIComponent(key)}&origin=${tr.a}&destination=${tr.b}&mode=transit&language=ko`;
    return `<div class="gtr"><iframe loading="lazy" referrerpolicy="no-referrer-when-downgrade" allowfullscreen src="${esc(src)}"></iframe>
      <div class="small muted">지도 왼쪽 위 상자에서 노선·소요시간을 보고, "옵션 더보기"를 누르면 다른 경로와 시간대도 볼 수 있어요.</div></div>`;
  }
  function planEdit(fn) {
    const plan = JSON.parse(JSON.stringify(currentPlan()));
    fn(plan);
    plan.edited = true;
    plan.editedBy = meId();
    Store.set('plans/' + plan.id, plan);
  }

  // ---------- 탭 7: 비용 ----------
  function settle() {
    const s = S(), ms = members();
    const bal = {}; ms.forEach(m => bal[m.id] = 0);
    const per = {}; ms.forEach(m => per[m.id] = 0);
    const cats = {};
    let total = 0;
    for (const x of Object.values(s.expenses)) {
      const amt = Number(x.amount) || 0;
      total += amt;
      cats[x.category || '기타'] = (cats[x.category || '기타'] || 0) + amt;
      const split = (x.split && x.split.length ? x.split : ms.map(m => m.id)).filter(id => s.members[id]);
      if (s.members[x.payer]) bal[x.payer] += amt;
      split.forEach(id => { bal[id] -= amt / split.length; per[id] += amt / split.length; });
    }
    const debt = Object.entries(bal).map(([id, v]) => ({ id, v })).filter(x => Math.abs(x.v) > 0.5);
    const pos = debt.filter(x => x.v > 0).sort((a, b) => b.v - a.v), neg = debt.filter(x => x.v < 0).sort((a, b) => a.v - b.v);
    const tx = [];
    let i = 0, j = 0;
    while (i < neg.length && j < pos.length) {
      const amt = Math.min(-neg[i].v, pos[j].v);
      tx.push({ from: neg[i].id, to: pos[j].id, amt });
      neg[i].v += amt; pos[j].v -= amt;
      if (Math.abs(neg[i].v) < 0.5) i++;
      if (Math.abs(pos[j].v) < 0.5) j++;
    }
    return { total, cats, per, tx };
  }
  function tabCost() {
    const s = S();
    const xs = Object.values(s.expenses).sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.createdAt - a.createdAt);
    const r = settle();
    const maxCat = Math.max(1, ...Object.values(r.cats));
    return `<h2>💰 비용</h2>
    <div class="card"><div class="row"><b class="grow">총 비용</b><b style="font-size:20px">${U.money(r.total, cur())}</b></div>
      ${(() => { const by = { card: 0, cash: 0, '': 0 }; Object.values(s.expenses).forEach(x => by[x.method === 'card' || x.method === 'cash' ? x.method : ''] += Number(x.amount) || 0); return by.card || by.cash ? `<div class="small mt">💳 카드 <b>${U.money(by.card, cur())}</b> · 💵 현금 <b>${U.money(by.cash, cur())}</b>${by[''] ? ` · 안 정함 ${U.money(by[''], cur())}` : ''}</div>` : ''; })()}
      ${Object.entries(r.cats).sort((a, b) => b[1] - a[1]).map(([c, v]) => `<div class="mt small">${EXP_CATS[c] || '📦'} ${esc(c)} <span class="right" style="float:right">${U.money(v, cur())}</span><div class="bar" style="width:${v / maxCat * 100}%"></div></div>`).join('')}
    </div>
    <div class="card"><b>1인당 부담</b><div class="sum-grid mt">${members().map(m => `<span class="t">${dot(m, true)} ${esc(m.name)}</span><span>${U.money(r.per[m.id] || 0, cur())}</span>`).join('')}</div>
      <h3>정산하기</h3>${r.tx.length ? r.tx.map(t => `<div>${esc(mem(t.from)?.name)} → ${esc(mem(t.to)?.name)} <b>${U.money(Math.round(t.amt), cur())}</b></div>`).join('') : '<p class="hint">정산할 금액이 없어요.</p>'}
    </div>
    <div class="card"><b>비용 추가</b>${expenseForm({})}</div>
    <div class="list">${xs.map(x => `<div class="item"><div class="body"><div class="name">${EXP_CATS[x.category] || '📦'} ${esc(x.title)}</div>
      <div class="meta">${esc(x.date || '')} · ${esc(mem(x.payer)?.name || '?')} 결제${PAY_LABEL[x.method] ? ' (' + PAY_LABEL[x.method] + ')' : ''} · ${x.split && x.split.length ? avatars(x.split) + ' 나눔' : '모두 나눔'}</div></div>
      <b>${U.money(x.amount, cur())}</b><button class="btn sm" data-action="editExp" data-id="${x.id}">편집</button></div>`).join('')}</div>`;
  }
  const PAY = [['card', '💳 카드'], ['cash', '💵 현금'], ['', '안 정함']];
  const PAY_LABEL = { card: '💳 카드', cash: '💵 현금' };
  const paidFor = id => Object.values(S().expenses || {}).filter(x => x.ref === 'place:' + id);
  function paidTag(p) {
    const xs = paidFor(p.id); if (!xs.length) return '';
    const by = {}; xs.forEach(x => { const k = x.method || ''; by[k] = (by[k] || 0) + (Number(x.amount) || 0); });
    return `<span class="paid">🧾 낸 금액 ${Object.entries(by).map(([k, v]) => `${U.money(v, cur())}${PAY_LABEL[k] ? ' ' + PAY_LABEL[k] : ''}`).join(' + ')}</span>`;
  }
  function tripToday() { const t = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10), s = S(); return s.startDate && s.endDate && t >= s.startDate && t <= s.endDate ? t : (s.startDate || t); }
  function expenseForm(x, prefix = 'e') {
    const split = x.split && x.split.length ? x.split : members().map(m => m.id);
    return `<div class="row"><input class="grow" type="text" id="${prefix}_title" placeholder="내용 (예: 유니버설 입장권)" value="${esc(x.title || '')}">
      <input style="width:130px" type="number" inputmode="decimal" id="${prefix}_amount" placeholder="금액" value="${esc(x.amount || '')}"></div>
      <div class="row mt"><select class="grow" id="${prefix}_cat">${Object.keys(EXP_CATS).map(c => `<option ${c === (x.category || '기타') ? 'selected' : ''}>${c}</option>`).join('')}</select>
      <select class="grow" id="${prefix}_payer">${members().map(m => `<option value="${m.id}" ${m.id === (x.payer || meId()) ? 'selected' : ''}>${esc(m.name)} 결제</option>`).join('')}</select>
      <input class="grow" type="date" id="${prefix}_date" value="${esc(x.date || S().startDate || '')}"></div>
      <div class="small muted mt">결제 방법</div><div class="chips" id="${prefix}_method">${PAY.map(([k, t]) => `<button class="chip ${(x.method || '') === k ? 'on' : ''}" data-action="pickMethod" data-v="${k}">${t}</button>`).join('')}</div>
      <div class="small muted mt">누가 나눠 내나요?</div><div class="chips" id="${prefix}_split">${members().map(m => `<button class="chip ${split.includes(m.id) ? 'on' : ''}" data-action="toggleChip" data-id="${m.id}">${esc(m.name)}</button>`).join('')}</div>
      <div class="row"><button class="btn pri" data-action="saveExp" data-id="${x.id || ''}" data-prefix="${prefix}" data-ref="${esc(x.ref || '')}">${x.id ? '저장' : '추가'}</button>
      ${x.id ? `<button class="btn bad" data-action="delExp" data-id="${x.id}">삭제</button><button class="btn" data-action="closeModal">취소</button>` : ''}</div>`;
  }

  // 경로 근처 맛집 마커 (누르면 팝업)
  function foodTipMk(x) {
    const p = x.p;
    return { lat: p.lat, lng: p.lng, label: FOOD.MAINS[p.foodMain]?.icon || '🍴', color: '#fb923c', title: '🍽️ ' + p.name, sub: `${x.near}에서 ${x.m}m${p.rating ? ' · ⭐' + p.rating : ''}`, place: p, z: 10 };
  }

  // ---------- 지도 ----------
  function drawMap() {
    const s = S();
    const markers = [], lines = [];
    let fit = [];
    const hotelMk = h => ({ lat: h.lat, lng: h.lng, label: 'H', color: '#0f766e', title: '🏨 ' + h.name, sub: `${h.checkIn || ''} ~ ${h.checkOut || ''}`, place: h, z: 50 });
    const hs = Object.values(s.hotels).filter(h => h.lat);
    Object.values(s.flights || {}).forEach(f => { if (f.airport?.lat && ['trip', 'route', 'plan'].includes(ui.tab)) markers.push({ lat: f.airport.lat, lng: f.airport.lng, label: '✈', color: f.dir === 'out' ? '#7c3aed' : '#0891b2', title: '✈️ ' + f.airport.name, sub: `${f.no} ${f.dir === 'in' ? '도착 ' + (f.arr || '').slice(11) : '출발 ' + (f.dep || '').slice(11)}`, place: f.airport, z: 40 }); });
    const resMk = (arr) => arr.forEach((r, i) => markers.push({ lat: r.lat, lng: r.lng, label: String(i + 1), color: '#9ca3af', title: r.name, sub: r.address, place: r }));
    switch (ui.tab) {
      case 'trip':
        if (s.destination) { markers.push({ ...s.destination, label: '★', color: '#dc2626', title: s.destination.name }); fit.push(s.destination); }
        hs.forEach(h => { markers.push(hotelMk(h)); fit.push(h); });
        if (ui.results.dest) { resMk(ui.results.dest); fit = ui.results.dest.slice(); }
        break;
      case 'hotel':
        hs.forEach(h => { markers.push(hotelMk(h)); fit.push(h); });
        if (ui.results.hotel) { resMk(ui.results.hotel); fit = ui.results.hotel.slice(); }
        if (!fit.length && s.destination) fit.push(s.destination);
        break;
      case 'food': {
        hs.forEach(h => markers.push(hotelMk(h)));
        const base = s.hotels[ui.foodBase];
        if (base) fit.push(base);
        ui.foodResults.filter(r => ui.foodFilter === 'all' || r.foodMain === ui.foodFilter).forEach(r => { const f = ui.focus?.key === 'r:' + r.placeId; markers.push({ lat: r.lat, lng: r.lng, label: FOOD.MAINS[r.foodMain].icon, color: f ? '#dc2626' : '#cbd5e1', ...(f ? { z: 60 } : {}), html: () => placeInfoHtml(r, 'res', ui.foodResults.indexOf(r)), title: r.name, sub: FOOD.MAINS[r.foodMain].label, place: r }); fit.push(r); });
        placesOf('food').forEach(p => { const f = ui.focus?.key === 'p:' + p.id; markers.push({ lat: p.lat, lng: p.lng, label: FOOD.MAINS[p.foodMain]?.icon || '🍴', color: f ? '#dc2626' : '#ea580c', html: () => placeInfoHtml(p, 'cand'), title: p.name, sub: (p.foodSub || FOOD.MAINS[p.foodMain]?.label) + ' · 점수 ' + Planner.score(p, s), place: p, z: f ? 60 : 20 }); fit.push(p); });
        if (ui.results.food) { resMk(ui.results.food); fit = ui.results.food.slice(); }
        break;
      }
      case 'wish':
        hs.forEach(h => markers.push(hotelMk(h)));
        placesOf('spot').forEach(p => { const m = mem(p.addedBy), f = ui.focus?.key === 'p:' + p.id; markers.push({ lat: p.lat, lng: p.lng, label: p.mustGo ? '★' : String(Planner.score(p, s)), color: f ? '#dc2626' : m?.color || '#2563eb', ...(f ? { z: 60 } : {}), html: () => placeInfoHtml(p, 'cand'), title: p.name, sub: (m ? m.name + ' 추천 · ' : '') + '점수 ' + Planner.score(p, s), place: p }); fit.push(p); });
        if (ui.results.wish) { resMk(ui.results.wish); fit = ui.results.wish.slice(); }
        if (!fit.length && s.destination) fit.push(s.destination);
        break;
      case 'route': case 'plan': {
        const plan = currentPlan();
        hs.forEach(h => markers.push(hotelMk(h)));
        if (ui.tab === 'route' && ui.routeMode === 'day') {
          const ds = Planner.days(s), picks = pickedPieces(s);
          const vp = s.dayPlans[ui.pieceView];
          ds.forEach((date, i) => {
            if (vp && vp.date !== date) return; // 경로 보기를 누른 안만 표시
            const pc = vp && vp.date === date ? vp : picks[date];
            if (!pc || !pc.items.length) return;
            const sch = Planner.schedule(s, { startTime: pc.startTime }, pc, i);
            const pts = [sch.start, ...sch.rows.filter(r => r.pos).map(r => r.pos), sch.endPt].filter(Boolean);
            lines.push({ points: pts, color: DAY_COLORS[i % 8], tag: U.dayLabel(date, i) });
            let n = 0;
            sch.rows.forEach(r => {
              if (!r.p) return;
              n++;
              markers.push({ lat: r.p.lat, lng: r.p.lng, label: String(n), color: r.p.kind === 'food' ? '#ea580c' : DAY_COLORS[i % 8], title: `${U.dayLabel(date, i)} ${U.hm(r.arrive)} ${r.p.name}`, sub: r.it.meal || '', place: r.p, z: 30 });
              fit.push(r.p);
            });
            if (sch.start) fit.push(sch.start); if (sch.endPt) fit.push(sch.endPt);
            if (vp) Planner.nearbyFoods(s, { startTime: pc.startTime }, pc, 6).forEach(x => markers.push(foodTipMk(x)));
          });
        } else if (plan) {
          plan.days.forEach((d, i) => {
            if (ui.tab === 'plan' && i !== ui.dayIdx) return;
            const sch = Planner.schedule(s, plan, d, i);
            if (!d.items.length) return;
            const pts = [sch.start, ...sch.rows.filter(r => r.pos).map(r => r.pos), sch.endPt].filter(Boolean);
            lines.push({ points: pts, color: DAY_COLORS[i % 8], ...(ui.tab === 'route' ? { tag: U.dayLabel(d.date, i) } : {}) });
            let n = 0;
            sch.rows.forEach(r => {
              if (!r.p) return;
              n++;
              markers.push({ lat: r.p.lat, lng: r.p.lng, label: ui.tab === 'plan' ? String(n) : `${i + 1}`, color: r.p.kind === 'food' ? '#ea580c' : DAY_COLORS[i % 8], title: `${U.dayLabel(d.date, i)} ${U.hm(r.arrive)} ${r.p.name}`, sub: r.it.meal || '', place: r.p, z: 30 });
              fit.push(r.p);
            });
            if (sch.start) fit.push(sch.start); if (sch.endPt) fit.push(sch.endPt);
            if (ui.tab === 'plan') Planner.nearbyFoods(s, plan, d, 6).forEach(x => markers.push(foodTipMk(x)));
          });
        }
        break;
      }
      case 'social':
        Object.values(Social.posts).filter(p => p.place?.lat).forEach(p => { markers.push({ lat: p.place.lat, lng: p.place.lng, label: { companion: '동', raid: '레', group: '단' }[p.type] || '•', color: { companion: '#16a34a', raid: '#ea580c', group: '#7c3aed' }[p.type] || '#2563eb', title: p.title, sub: `${p.date || ''} ${p.time || ''} · ${Social.count(p)}명`, place: p.place }); fit.push(p.place); });
        break;
      case 'cost':
        hs.forEach(h => { markers.push(hotelMk(h)); fit.push(h); });
        break;
    }
    // 날짜 말풍선: 각 날 경로의 길이 기준 중간 지점에 표시
    const tags = lines.filter(l => l.tag && l.points.length > 1).map(l => {
      const d = [0];
      for (let k = 1; k < l.points.length; k++) d.push(d[k - 1] + U.dist(l.points[k - 1], l.points[k]));
      const half = d[d.length - 1] / 2;
      let k = 1; while (k < d.length - 1 && d[k] < half) k++;
      const a = l.points[k - 1], b = l.points[k], seg = d[k] - d[k - 1] || 1, f = Math.min(1, Math.max(0, (half - d[k - 1]) / seg));
      return { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f, text: l.tag, color: l.color };
    });
    MapView.draw({ markers, lines, tags });
    const key = ui.tab + '|' + ui.planId + '|' + ui.dayIdx + '|' + fit.length + '|' + (ui.results[ui.tab] || []).length + '|' + ui.foodResults.length + ui.foodFilter;
    if (key !== ui.lastFit) { ui.lastFit = key; MapView.fit(fit.filter(p => p && p.lat)); }
  }

  // ---------- 렌더 ----------
  function render() {
    const s = S();
    if (!s) return;
    const a = document.activeElement;
    if (a && a.closest && a.closest('#panel') && /INPUT|TEXTAREA/.test(a.tagName) && a.type !== 'button') { ui.pendingRender = true; return; }
    ui.pendingRender = false;
    $('#tripTitle').textContent = s.name || '여행';
    document.title = (s.name || '여행') + ' · 여행 플래너';
    $('#syncBadge').textContent = Store.status;
    const m = me();
    $('#meBtn').textContent = m ? (m.emoji || m.name.slice(0, 1)) : '?';
    $('#meBtn').style.background = m ? m.color : '#9ca3af';
    $('#meBtn').title = m ? m.name + ' (나)' : '나는 누구?';
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === ui.tab));
    const scroll = $('#panel').scrollTop;
    const f = { trip: tabTrip, hotel: tabHotel, food: tabFood, wish: tabWish, route: tabRoute, plan: tabPlan, cost: tabCost, social: tabSocial }[ui.tab] || tabTrip;
    $('#panel').innerHTML = f();
    $('#panel').scrollTop = scroll;
    drawMap();
  }
  document.addEventListener('focusout', () => setTimeout(() => { if (ui.pendingRender) render(); }, 50));

  // ---------- 지도에서 장소 눌러 담기 ----------
  const FOOD_RE = /restaurant|cafe|coffee|bakery|bar|pub|food|meal|dessert|ice_cream|pastry|confectionery|fast_food|steak|sushi|ramen|izakaya/i;
  function mapPickHtml(r) {
    const food = (r.types || []).some(t => FOOD_RE.test(t));
    const c = food ? FOOD.classify(r.name, r.types || []) : null;
    const ex = Object.values(S().places).find(p => p.placeId && p.placeId === r.placeId);
    return `<div class="mappick"><b style="font-size:15px">${esc(r.name)}</b>${r.rating ? ` <span class="small">⭐ ${r.rating}${r.ratingCount ? ' (' + r.ratingCount + ')' : ''}</span>` : ''}${priceTag(r)}
      <div class="small muted" style="margin:2px 0 8px">${esc((r.address || '').slice(0, 70))}${c ? ` · ${FOOD.MAINS[c.main].icon || ''} ${FOOD.MAINS[c.main].label}${c.sub ? ' · ' + esc(c.sub) : ''}` : ''}</div>
      ${ex ? `<div class="small" style="margin-bottom:6px">✅ 이미 <b>${ex.kind === 'food' ? '맛집 후보' : '가고 싶은 곳'}</b>에 있어요</div>` : ''}
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button class="btn sm ${food ? 'pri' : ''}" data-action="mapAdd" data-kind="food">🍽️ 맛집 후보</button>
        <button class="btn sm ${food ? '' : 'pri'}" data-action="mapAdd" data-kind="spot">📍 가고 싶은 곳</button>
        <button class="btn sm" data-action="mapAdd" data-kind="hotel">🏨 숙소</button>
        <a class="btn sm" href="${U.gmapsLink(r)}" target="_blank" rel="noopener">구글맵</a></div></div>`;
  }
  MapView.onPlaceClick(r => { ui.mapPick = r; MapView.popup(r, mapPickHtml(r)); });

  function setPanel(hidden) {
    document.body.classList.toggle('panel-hidden', hidden);
    localStorage.setItem('tp_panel_hidden', hidden ? '1' : '');
    setTimeout(() => { MapView.invalidate(); window.dispatchEvent(new Event('resize')); }, 60);
  }
  if (localStorage.getItem('tp_panel_hidden')) document.body.classList.add('panel-hidden');

  const priceTag = x => x && x.price ? ` <span class="price" title="구글 가격대 (1인 기준)">💴 ${esc(x.price)}</span>` : '';
  const priceTried = new Set();
  function backfillPrices() {
    if (MapView.kind !== 'google') return;
    placesOf('food').filter(p => p.placeId && (p.price === undefined || p.ratingCount === undefined) && !priceTried.has(p.id)).slice(0, 15).forEach(p => {
      priceTried.add(p.id);
      MapView.price(p.placeId).then(v => {
        const up = { [`places/${p.id}/price`]: v.price || '', [`places/${p.id}/ratingCount`]: v.ratingCount || 0 };
        if (v.rating) up[`places/${p.id}/rating`] = v.rating;
        Store.patch(up);
      }).catch(e => console.warn(e));
    });
  }

  // 지도 정보창: 목록 카드와 같은 정보 (타베로그 칸만 제외)
  function placeInfoHtml(src, kind, i) {
    const s = S();
    const food = src.kind === 'food' || kind === 'res';
    const fm = food ? FOOD.MAINS[src.foodMain] : null;
    const by = kind === 'cand' ? mem(src.addedBy) : null;
    const have = kind === 'res' && Object.values(s.places).some(p => p.placeId && p.placeId === src.placeId);
    const hotel = s.hotels[ui.foodBase] || Object.values(s.hotels)[0];
    const dist = src.dist || (hotel && hotel.lat && src.lat ? U.dist(hotel, src) : 0);
    const v = src.votes || {};
    const up = Object.values(v).filter(x => x > 0).length, down = Object.values(v).filter(x => x < 0).length;
    return `<div class="mappick"><b style="font-size:15px">${esc(src.name)}</b> ${src.booking ? bookingBadge(src) : ''}
      <div class="small" style="margin:4px 0;display:flex;gap:6px;flex-wrap:wrap;align-items:center">
        ${fm ? `<span class="badge">${fm.icon} ${fm.label}${src.foodSub ? ' · ' + esc(src.foodSub) : ''}</span>` : ''}
        ${dist ? `<span class="muted">${dist < 1 ? Math.round(dist * 1000) + 'm' : dist.toFixed(1) + 'km'}${kind !== 'res' && hotel ? ' (숙소에서)' : ''}</span>` : ''}
        ${src.rating ? `<b>⭐${src.rating}</b>${src.ratingCount ? `<span class="muted">(${src.ratingCount})</span>` : ''}` : (food ? '<span class="muted">평점 없음</span>' : '')}
        ${src.price ? `<span class="price">💴 ${esc(src.price)}</span>` : ''}
</div>
      ${kind === 'cand' && food && paidTag(src) ? `<div class="small" style="margin-bottom:4px">${paidTag(src)}</div>` : ''}
      ${kind === 'cand' ? `<div class="small muted" style="margin-bottom:4px">${by ? esc(by.name) + ' 추천 · ' : ''}👍 ${up}${down ? ' 👎 ' + down : ''} · 점수 ${Planner.score(src, s)}${src.memo ? ' · ' + esc(src.memo) : ''}</div>` : ''}
      ${src.address ? `<div class="small muted" style="margin-bottom:6px">${esc(String(src.address).slice(0, 70))}</div>` : ''}
      <div style="display:flex;gap:6px;flex-wrap:wrap">${kind === 'res' ? (have ? '<span class="badge ok">후보에 담음</span>' : `<button class="btn sm pri" data-action="addFood" data-i="${i}">+ 후보</button>`) : ''}
      ${kind === 'cand' && food ? `<button class="btn sm" data-action="payFood" data-id="${src.id}">🧾 결제 기록</button>` : ''}<a class="btn sm" href="${U.gmapsLink(src)}" target="_blank" rel="noopener">구글맵</a></div></div>`;
  }

  // ---------- 장소 추가 ----------
  function newPlace(r, kind) {
    const exists = Object.values(S().places).find(p => p.placeId && p.placeId === r.placeId && p.kind === kind);
    if (exists) { toast('이미 들어 있어요'); return null; }
    const p = { id: U.id(8), kind, name: r.name, address: r.address || '', lat: r.lat, lng: r.lng, placeId: r.placeId || '', types: (r.types || []).slice(0, 6), addedBy: meId() || '', createdAt: Date.now() };
    if (r.rating) p.rating = r.rating;
    if (r.ratingCount) p.ratingCount = r.ratingCount;
    if (r.price !== undefined && kind === 'food') p.price = r.price || '';
    if (kind === 'food') { const c = FOOD.classify(r.name, r.types || []); p.foodMain = c.main; p.foodSub = c.sub; }
    if (kind === 'spot') p.durationMin = 90;
    if (meId()) p.votes = { [meId()]: 1 };
    Store.set('places/' + p.id, p);
    return p;
  }

  // ---------- 동작 ----------
  const A = {
    tab(d) { if (document.body.classList.contains('panel-hidden')) setPanel(false); ui.tab = d.tab; localStorage.setItem('tp_tab', ui.tab); $('#panel').scrollTop = 0; render(); setTimeout(() => MapView.invalidate(), 50); },
    closeModal,
    catSel(d) {
      if (d.v === 'all') ui[d.f] = [];
      else { const cur = Array.isArray(ui[d.f]) ? ui[d.f] : []; ui[d.f] = cur.includes(d.v) ? cur.filter(k => k !== d.v) : cur.concat(d.v); }
      render();
    },
    catToggle(d) { ui.collapsed.has(d.k) ? ui.collapsed.delete(d.k) : ui.collapsed.add(d.k); saveCollapsed(); render(); },
    catAll(d) { d.keys.split('|').filter(Boolean).forEach(k => d.c ? ui.collapsed.add(d.tab + ':' + k) : ui.collapsed.delete(d.tab + ':' + k)); saveCollapsed(); render(); },
    togglePanel() { setPanel(!document.body.classList.contains('panel-hidden')); },
    async gSearch() {
      const q = $('#gq').value.trim(), box = $('#gresults');
      if (!q) { box.hidden = true; return; }
      box.hidden = false; box.innerHTML = '<div class="small muted" style="padding:10px">찾는 중…</div>';
      try {
        const near = MapView.center();
        ui.gResults = await MapView.search(q, near);
        box.innerHTML = ui.gResults.length ? ui.gResults.map((r, i) => `<button type="button" data-action="gPick" data-i="${i}"><b>${esc(r.name)}</b>${r.rating ? ` <span class="small" style="display:inline">⭐${r.rating}</span>` : ''}<span class="small">${esc(r.address || '')}</span></button>`).join('')
          : '<div class="small muted" style="padding:10px">결과가 없어요</div>';
      } catch (e) { console.warn(e); box.innerHTML = '<div class="small muted" style="padding:10px">검색에 실패했어요</div>'; }
    },
    foodShow(d) {
      const src = d.src === 'res' ? ui.foodResults[+d.i] : S().places[d.id];
      if (!src || !src.lat) return toast('위치 정보가 없어요');
      const key = d.src === 'res' ? 'r:' + src.placeId : 'p:' + src.id;
      ui.focus = { key };
      render();
      MapView.setCenter(src, 17);
      const html = placeInfoHtml(src, d.src, d.i);
      setTimeout(() => MapView.popup(src, html), 150);
      if (innerWidth < 800) { const m = $('#map'); if (m && m.getBoundingClientRect().bottom < 60) m.scrollIntoView({ behavior: 'smooth' }); }
    },
    gPick(d) {
      const r = ui.gResults[+d.i]; if (!r) return;
      $('#gresults').hidden = true; $('#gq').blur();
      MapView.setCenter(r, 16);
      ui.mapPick = r;
      setTimeout(() => MapView.popup(r, mapPickHtml(r)), 150);
    },
    mapAdd(d) {
      const r = ui.mapPick; if (!r) return;
      if (d.kind === 'hotel') { MapView.closePopup(); hotelModal({ id: U.id(8), name: r.name, address: r.address || '', lat: r.lat, lng: r.lng, placeId: r.placeId || '' }, true); return; }
      const p = newPlace(r, d.kind);
      MapView.closePopup();
      if (p) toast(d.kind === 'food' ? `맛집 후보에 추가: ${FOOD.MAINS[p.foodMain].label}${p.foodSub ? ' · ' + p.foodSub : ''}` : '가고 싶은 곳에 추가했어요');
      render();
    },
    async search(d) {
      const ctx = d.ctx;
      const q = ($('#q_' + ctx)?.value || '').trim();
      ui.q[ctx] = q;
      if (!q) return;
      ui.busy[ctx] = true; render();
      try {
        const near = ctx === 'dest' ? null : (S().destination || Object.values(S().hotels)[0] || MapView.center());
        ui.results[ctx] = await MapView.search(q, near);
      } catch (e) { console.warn(e); toast('검색에 실패했어요. 잠시 후 다시 해 주세요.'); }
      ui.busy[ctx] = false; render();
    },
    clearResults(d) { delete ui.results[d.ctx]; render(); },
    pick(d) {
      const r = ui.results[d.ctx][+d.i];
      delete ui.results[d.ctx];
      ui.q[d.ctx] = '';
      if (d.ctx === 'dest') { Store.set('destination', { name: r.name, lat: r.lat, lng: r.lng, address: r.address || '', placeId: r.placeId || '' }); MapView.setCenter(r, 12); }
      else if (d.ctx === 'hotel') { hotelModal({ id: U.id(8), name: r.name, address: r.address || '', lat: r.lat, lng: r.lng, placeId: r.placeId || '' }, true); return; }
      else if (d.ctx === 'wish') { if (newPlace(r, 'spot')) toast('가고 싶은 곳에 추가했어요'); }
      else if (d.ctx === 'food') { const p = newPlace(r, 'food'); if (p) toast(`후보에 추가: ${FOOD.MAINS[p.foodMain].label}${p.foodSub ? ' · ' + p.foodSub : ''}`); }
      render();
    },
    saveHotel(d) {
      const h = { ...ui.editingHotel };
      h.checkIn = $('#h_in').value; h.checkOut = $('#h_out').value;
      h.checkInTime = $('#h_cit').value || '15:00'; h.checkOutTime = $('#h_cot').value || '11:00'; h.moveOpt = $('#h_mo').value || 'drop';
      h.price = Number($('#h_price').value) || 0; h.memo = $('#h_memo').value.trim(); h.payer = $('#h_payer').value;
      if (h.checkIn && h.checkOut && h.checkOut < h.checkIn) return toast('체크아웃이 체크인보다 빨라요');
      const up = { ['hotels/' + h.id]: h };
      const exId = 'hotel_' + h.id;
      if (h.price) {
        const old = S().expenses[exId] || {};
        up['expenses/' + exId] = { ...old, id: exId, ref: 'hotel:' + h.id, title: '숙박 · ' + h.name, amount: h.price, category: '숙소', payer: h.payer, split: old.split || [], date: h.checkIn || '', createdAt: old.createdAt || Date.now() };
      } else up['expenses/' + exId] = null;
      const s = S();
      if (!s.startDate && h.checkIn) up.startDate = h.checkIn;
      if (!s.endDate && h.checkOut) up.endDate = h.checkOut;
      Store.patch(up);
      if (!ui.foodBase) ui.foodBase = h.id;
      closeModal();
      if (d.new) toast('숙소 저장! 3단계에서 근처 맛집을 찾아보세요');
    },
    editHotel(d) { hotelModal(S().hotels[d.id], false); },
    delHotel(d) { if (confirm('숙소를 삭제할까요?')) Store.patch({ ['hotels/' + d.id]: null, ['expenses/hotel_' + d.id]: null }); },
    foodNear(d) { ui.foodBase = d.id; A.tab({ tab: 'food' }); A.findFood(); },
    foodBase(d) { ui.foodBase = d.id; ui.foodResults = []; render(); },
    async findFood() {
      const base = S().hotels[ui.foodBase];
      if (!base) return;
      ui.foodRadius = +($('#foodRadius')?.value || ui.foodRadius);
      ui.busy.food = true; render();
      try {
        const rs = await MapView.nearbyFood(base, ui.foodRadius);
        ui.foodResults = rs.map(r => { const c = FOOD.classify(r.name, r.types); return { ...r, foodMain: c.main, foodSub: c.sub, dist: U.dist(base, r) }; })
          .sort((a, b) => (b.rating || 0) - (a.rating || 0) || a.dist - b.dist);
        ui.foodFilter = 'all';
        if (!rs.length) toast('근처에서 식당을 못 찾았어요. 범위를 넓혀 보세요.');
      } catch (e) { console.warn(e); toast('맛집 검색에 실패했어요. 잠시 후 다시 해 주세요.'); }
      ui.busy.food = false; render();
    },
    foodFilter(d) { ui.foodFilter = d.v; render(); },
    toggleMin(d) { ui[d.k] = !ui[d.k]; render(); },
    addFood(d) { const p = newPlace(ui.foodResults[+d.i], 'food'); if (p) toast(`후보에 추가: ${FOOD.MAINS[p.foodMain].label}${p.foodSub ? ' · ' + p.foodSub : ''}`); },
    vote(d) {
      if (!meId()) return A.whoami();
      const p = S().places[d.id];
      const curV = (p.votes || {})[meId()];
      Store.set(`places/${d.id}/votes/${meId()}`, curV == d.v ? null : Number(d.v));
    },
    must(d) { const p = S().places[d.id]; Store.set(`places/${d.id}/mustGo`, !p.mustGo); },
    editPlace(d) {
      const p = S().places[d.id];
      showModal(`<h2>${esc(p.name)}</h2>
        <label class="f">메모 (꼭 먹을 메뉴, 예약 필요 등)</label><input type="text" id="p_memo" value="${esc(p.memo || '')}">
        <label class="f">머무는 시간 (분)</label><input type="number" id="p_dur" value="${esc(p.durationMin || (p.kind === 'food' ? (Planner.isSnack(p) ? 40 : 70) : 90))}">
        <div class="actions"><button class="btn" data-action="closeModal">취소</button><button class="btn pri" data-action="savePlace" data-id="${p.id}">저장</button></div>`);
    },
    savePlace(d) { Store.patch({ [`places/${d.id}/memo`]: $('#p_memo').value.trim(), [`places/${d.id}/durationMin`]: Number($('#p_dur').value) || 60 }); closeModal(); },
    delPlace(d) { if (confirm('삭제할까요? 일정에서도 빠져요.')) Store.set('places/' + d.id, null); },
    wishFilter(d) { ui.wishFilter = d.v; render(); },
    foodWho(d) { ui.foodWho = d.v; render(); },

    generate() {
      ui.pace = +($('#pace')?.value || 0);
      ui.startTime = $('#startTime')?.value || '09:30';
      const s = S();
      const up = {};
      // 아직 아무도 투표·수정하지 않은 이전 추천안은 정리
      Object.values(s.plans).forEach(p => { if (p.id !== s.finalPlanId && !p.edited && !Object.keys(p.votes || {}).length) up['plans/' + p.id] = null; });
      const sig = p => JSON.stringify(p.days.map(d => d.items.map(it => it.placeId || it.free)));
      const made = [];
      ['votes', 'compact', 'relaxed'].forEach(k => {
        const p = Planner.generate(s, k, { pace: ui.pace || null, startTime: ui.startTime, by: meId() });
        if (!made.some(m => sig(m) === sig(p))) made.push(p);
      });
      made.forEach(p => up['plans/' + p.id] = p);
      Store.patch(up);
      ui.planId = made[0].id;
      toast(made.length === 3 ? '추천 루트 3가지를 만들었어요. 마음에 드는 안에 👍 해 주세요' : `겹치는 안을 빼고 ${made.length}가지를 만들었어요`);
    },
    votePlan(d) {
      if (!meId()) return A.whoami();
      const v = (S().plans[d.id].votes || {})[meId()];
      Store.set(`plans/${d.id}/votes/${meId()}`, v ? null : true);
    },
    rDay(d) { ui.rOpen[d.k] = !ui.rOpen[d.k]; render(); },
    viewDay(d) { A.tab({ tab: 'plan' }); },
    viewPlan(d) { ui.planId = d.id; ui.dayIdx = 0; A.tab({ tab: 'plan' }); },
    copyPlan(d) {
      const p = JSON.parse(JSON.stringify(S().plans[d.id]));
      p.id = U.id(8); p.name = p.name.replace(/ \(사본.*\)$/, '') + ` (사본·${me()?.name || ''})`; p.votes = {}; p.createdAt = Date.now(); p.edited = true; p.createdBy = meId();
      Store.set('plans/' + p.id, p);
      ui.planId = p.id; ui.dayIdx = 0; A.tab({ tab: 'plan' });
    },
    finalize(d) { Store.set('finalPlanId', S().finalPlanId === d.id ? null : d.id); toast(S().finalPlanId ? '일정을 확정했어요 ✅' : '확정을 취소했어요'); },
    delPlan(d) { if (confirm('이 안을 삭제할까요?')) { const up = { ['plans/' + d.id]: null }; if (S().finalPlanId === d.id) up.finalPlanId = null; Store.patch(up); } },
    day(d) { ui.dayIdx = +d.i; render(); },
    memberFilter(d) { ui.memberFilter = d.v; render(); },
    mv(d) {
      const i = +d.i, j = i + +d.d;
      planEdit(p => { const it = p.days[ui.dayIdx].items; [it[i], it[j]] = [it[j], it[i]]; });
    },
    itemDel(d) { planEdit(p => p.days[ui.dayIdx].items.splice(+d.i, 1)); },
    routeMode(d) { ui.routeMode = d.v; render(); },
    dayPieceMake() {
      const s = S(), ds = Planner.days(s);
      const di = +$('#dr_date').value, k = $('#dr_k2').value, pace = +$('#dr_n2').value || 0, t = $('#dr_t2').value || '09:30';
      ui.drDate = di; ui.startTime = t;
      const picks = pickedPieces(s);
      const stub = { startTime: t, days: ds.map((d, i) => ({ date: d, items: i !== di && d && picks[d] ? picks[d].items : [] })) };
      const items = Planner.generateDay(s, stub, di, k, { pace, startTime: t });
      const id = U.id(8), date = ds[di];
      const up = { ['dayPlans/' + id]: { id, date, strategy: k, startTime: t, items, createdAt: Date.now(), createdBy: meId(), picked: !picks[date] } };
      ui.pieceView = id; // 방금 만든 안의 경로를 지도에 바로 표시
      Store.patch(up);
      toast('이 날 추천 루트를 만들었어요. 지도에 이 날 경로만 보여요');
    },
    dayPieceView(d) { ui.pieceView = ui.pieceView === d.id ? null : d.id; render(); },
    dayPiecePick(d) {
      const s = S(), p = s.dayPlans[d.id], up = {};
      Object.values(s.dayPlans).forEach(x => { if (x.date === p.date) up[`dayPlans/${x.id}/picked`] = x.id === p.id; });
      Store.patch(up);
    },
    dayPieceDel(d) {
      const s = S(), p = s.dayPlans[d.id], up = { ['dayPlans/' + d.id]: null };
      const rest = Object.values(s.dayPlans).filter(x => x.date === p.date && x.id !== d.id);
      if (p.picked && rest.length) up[`dayPlans/${rest.sort((a, b) => b.createdAt - a.createdAt)[0].id}/picked`] = true;
      Store.patch(up);
    },
    dayMerge() {
      const s = S(), ds = Planner.days(s), picks = pickedPieces(s);
      const missing = ds.filter(d => !(d && picks[d])).length;
      if (missing && !confirm(`일별 일정이 없는 ${missing}일은 "자유 일정"으로 비워 둘게요. 합칠까요?`)) return;
      const id = U.id(8);
      const days = ds.map(d => {
        const pc = d && picks[d];
        return { date: d, hotelId: Planner.hotelFor(s, d)?.id || null, ...(pc ? { startTime: pc.startTime } : {}),
          items: pc ? JSON.parse(JSON.stringify(pc.items)) : [{ free: '자유 일정', memberIds: [] }] };
      });
      const plan = { id, strategy: 'merged', name: '🧩 합친 일정', desc: '일별로 만든 추천 루트를 합친 일정', createdAt: Date.now(), createdBy: meId(), votes: {}, startTime: ui.startTime || '09:30', edited: true, days };
      Store.set('plans/' + id, plan);
      ui.planId = id; ui.routeMode = 'all';
      toast('일별 일정을 합쳐 전체 일정 안을 만들었어요');
    },
    moveOptApply(d) {
      const opt = $(`#mv_opt_${d.ctx}_${d.hid}`).value, cit = $(`#mv_cit_${d.ctx}_${d.hid}`).value || '15:00';
      Store.patch({ [`hotels/${d.hid}/moveOpt`]: opt, [`hotels/${d.hid}/checkInTime`]: cit });
      const s = S();
      if (d.ctx === 'plan') {
        const plan = currentPlan(), di = plan.days.findIndex(x => x.date === d.date);
        if (di < 0) return;
        planEdit(p => { p.days[di].items = Planner.generateDay(S(), p, di, Planner.STRATEGIES[p.strategy] ? p.strategy : 'votes', { startTime: p.days[di].startTime || p.startTime }); });
      } else {
        const ds = Planner.days(s), di = ds.indexOf(d.date);
        if (di < 0) return;
        const picks = pickedPieces(S()), t = ui.startTime || '09:30';
        const stub = { startTime: t, days: ds.map((x, i) => ({ date: x, items: i !== di && x && picks[x] ? picks[x].items : [] })) };
        const items = Planner.generateDay(S(), stub, di, 'votes', { startTime: t });
        const id = U.id(8);
        ui.pieceView = id;
        Store.patch({ ['dayPlans/' + id]: { id, date: d.date, strategy: 'votes', startTime: t, items, createdAt: Date.now(), createdBy: meId(), picked: true }, ...Object.fromEntries(Object.values(S().dayPlans).filter(x => x.date === d.date && x.picked).map(x => [`dayPlans/${x.id}/picked`, false])) });
      }
      toast(opt === 'stay' ? '짐 맡기고 다니다가 체크인 시각에 이동하도록 다시 짰어요' : '새 숙소에 먼저 짐 맡기고 바로 일정이 이어지도록 다시 짰어요');
    },
    dayFoods(d) {
      const s = S();
      let day, plan, label, ctx;
      if (d.piece) { day = s.dayPlans[d.piece]; plan = { startTime: day.startTime }; ctx = 'piece'; label = U.dayLabel(day.date, Planner.days(s).indexOf(day.date)); }
      else { plan = currentPlan(); day = plan.days[ui.dayIdx]; ctx = 'plan'; label = U.dayLabel(day.date, ui.dayIdx); }
      const list = Planner.nearbyFoods(s, plan, day, 8);
      showModal(`<h2>🍽️ ${label} 경로 근처 맛집</h2>
        <p class="hint">식사는 추천 경로에 넣지 않았어요. 동선에서 가까운(1km 안) 맛집 후보예요. 마음에 들면 해당 위치에 식사로 넣을 수 있어요.</p>
        ${list.length ? list.map(x => `<div class="item"><div class="body"><div class="name">${FOOD.MAINS[x.p.foodMain]?.icon || '🍴'} ${esc(x.p.name)}</div>
          <div class="meta">${x.p.rating ? '⭐' + x.p.rating + ' · ' : ''}${esc(x.near)}에서 ${x.m}m · 점수 ${x.score} ${x.p.foodSub ? '· ' + esc(x.p.foodSub) : ''}</div>
          <div class="tools"><button class="btn sm pri" data-action="addMeal" data-ctx="${ctx}" data-piece="${d.piece || ''}" data-id="${x.p.id}" data-at="${x.at}" data-meal="${x.meal}">${x.meal}으로 넣기</button>${placeLinks(x.p)}</div></div></div>`).join('') : '<div class="empty">경로 1km 안에 맛집 후보가 없어요. 맛집 탭에서 근처 맛집을 먼저 후보에 담아 보세요.</div>'}
        <div class="actions"><button class="btn" data-action="closeModal">닫기</button></div>`);
    },
    addMeal(d) {
      const it = { placeId: d.id, meal: d.meal, memberIds: [] }, at = +d.at;
      if (d.ctx === 'piece') {
        const items = JSON.parse(JSON.stringify(S().dayPlans[d.piece].items));
        items.splice(at, 0, it);
        Store.set(`dayPlans/${d.piece}/items`, items);
      } else planEdit(p => { p.days[ui.dayIdx].items.splice(at, 0, it); });
      closeModal();
      toast('식사를 일정에 넣었어요');
    },
    manualToggle(d) {
      if ($('#dr_date')) ui.drDate = +$('#dr_date').value;
      if ($('#dr_t2')) ui.startTime = $('#dr_t2').value;
      const i = ui.manualSel.indexOf(d.id);
      if (i >= 0) ui.manualSel.splice(i, 1); else ui.manualSel.push(d.id);
      render();
    },
    manualMake() {
      const s = S(), ds = Planner.days(s);
      const di = +$('#dr_date').value, date = ds[di], t = $('#dr_t2').value || '09:30';
      const optimize = $('#manual_opt').checked;
      const skipped = ui.manualSel.filter(id => { const b = s.places[id]?.booking; return b && b.date && b.date !== date; });
      const ids = ui.manualSel.filter(id => !skipped.includes(id));
      if (!ids.length) return toast('이 날에 넣을 수 있는 곳이 없어요 (다른 날 예약)');
      ui.drDate = di; ui.startTime = t; ui.manualOpt = optimize;
      const picks = pickedPieces(s);
      const items = Planner.fromPlaces(s, date, ids, { startTime: t, optimize });
      const id = U.id(8);
      ui.pieceView = id; ui.manualSel = [];
      Store.patch({ ['dayPlans/' + id]: { id, date, strategy: 'manual', startTime: t, items, createdAt: Date.now(), createdBy: meId(), picked: !picks[date] } });
      toast(skipped.length ? `직접 고른 곳으로 만들었어요 (다른 날 예약 ${skipped.length}곳은 뺐어요)` : '직접 고른 곳으로 이 날 일정을 만들었어요');
    },
    pieceMv(d) {
      const pc = S().dayPlans[d.piece], i = +d.i, j = i + +d.d;
      if (!pc || j < 0 || j >= pc.items.length) return;
      const items = JSON.parse(JSON.stringify(pc.items));
      [items[i], items[j]] = [items[j], items[i]];
      Store.set(`dayPlans/${d.piece}/items`, items);
    },
    pieceItemDel(d) {
      const pc = S().dayPlans[d.piece];
      if (!pc) return;
      const items = JSON.parse(JSON.stringify(pc.items));
      items.splice(+d.i, 1);
      Store.set(`dayPlans/${d.piece}/items`, items);
    },
    pieceAdd(d) {
      const s = S(), pc = s.dayPlans[d.piece];
      if (!pc) return;
      const here = new Set(pc.items.map(it => it.placeId).filter(Boolean));
      const other = new Set(Object.values(pickedPieces(s)).filter(x => x.id !== pc.id).flatMap(x => x.items.map(it => it.placeId).filter(Boolean)));
      const ps = Object.values(s.places).filter(p => !here.has(p.id)).sort((a, b) => other.has(a.id) - other.has(b.id) || Planner.score(b, s) - Planner.score(a, s));
      ui.addCtx = { ctx: 'piece', piece: pc.id };
      showModal(`<h2>${U.dayLabel(pc.date, Planner.days(s).indexOf(pc.date))}에 추가</h2>
        <div class="row"><input class="grow" type="text" id="freeText" placeholder="자유 일정 (예: 호텔 휴식, 쇼핑)"><button class="btn" data-action="pieceAddFree" data-piece="${pc.id}">추가</button></div>
        <div class="row mt"><input class="grow" type="text" id="addq" placeholder="🔎 호텔·공항·역 등 장소 검색" data-enter="addSearch"><button class="btn" data-action="addSearch">검색</button></div><div id="addres" class="list"></div>
                <div class="list mt">${ps.map(p => `<div class="item addrow"><div class="body"><div class="name">${p.kind === 'food' ? FOOD.MAINS[p.foodMain]?.icon || '🍴' : '📍'} ${esc(p.name)}</div>
          <div class="meta">점수 ${Planner.score(p, s)} ${other.has(p.id) ? '· <span class="badge">다른 날 일정에 있음</span>' : ''}${p.booking && p.booking.date && p.booking.date !== pc.date ? ' · <span class="badge warn">' + esc(p.booking.date) + ' 예약</span>' : ''}</div></div>
          ${p.kind === 'food' ? `<select class="btn sm" id="meal_${p.id}"><option value="">식사구분</option><option>아침</option><option>점심</option><option>카페</option><option>저녁</option></select>` : ''}
          <button class="btn sm pri" data-action="pieceAddTo" data-piece="${pc.id}" data-id="${p.id}">추가</button></div>`).join('') || '<div class="empty">장소 후보가 없어요</div>'}</div>
        <div class="actions"><button class="btn" data-action="closeModal">닫기</button></div>`);
    },
    pieceAddTo(d) {
      const pc = S().dayPlans[d.piece];
      if (!pc) return;
      const meal = $('#meal_' + d.id)?.value || '';
      const items = JSON.parse(JSON.stringify(pc.items));
      items.push({ placeId: d.id, memberIds: [], ...(meal ? { meal } : {}) });
      Store.set(`dayPlans/${d.piece}/items`, items);
      toast('추가했어요');
    },
    pieceAddFree(d) {
      const t = $('#freeText').value.trim(), pc = S().dayPlans[d.piece];
      if (!t || !pc) return;
      const items = JSON.parse(JSON.stringify(pc.items));
      items.push({ free: t, memberIds: [] });
      Store.set(`dayPlans/${d.piece}/items`, items);
      closeModal();
    },
    async addSearch() {
      const q = $('#addq')?.value.trim(), box = $('#addres');
      if (!q || !box) return;
      box.innerHTML = '<div class="empty small">검색 중…</div>';
      try {
        const s = S(), near = s.destination || Object.values(s.hotels)[0] || MapView.center();
        ui.addResults = await MapView.search(q, near);
      } catch (e) { console.warn(e); ui.addResults = []; box.innerHTML = '<div class="empty small">검색에 실패했어요. 잠시 후 다시 해 주세요.</div>'; return; }
      box.innerHTML = ui.addResults.length ? ui.addResults.map((r, i) => `<div class="item addrow"><div class="body"><div class="name">🔎 ${esc(r.name)}</div><div class="meta">${esc((r.address || '').slice(0, 60))}${r.rating ? ' · ⭐' + r.rating : ''}</div></div>
        <button class="btn sm pri" data-action="addFound" data-i="${i}">일정에 추가</button></div>`).join('') : '<div class="empty small">검색 결과가 없어요.</div>';
    },
    addFound(d) {
      const r = (ui.addResults || [])[+d.i], c = ui.addCtx || { ctx: 'plan' };
      if (!r) return;
      const s = S();
      let pl = r.placeId && Object.values(s.places).find(p => p.placeId === r.placeId);
      if (!pl) {
        pl = { id: U.id(8), kind: 'stop', name: r.name, address: r.address || '', lat: r.lat, lng: r.lng, placeId: r.placeId || '', types: (r.types || []).slice(0, 6), addedBy: meId() || '', createdAt: Date.now(), votes: {} };
        if (r.rating) pl.rating = r.rating;
        Store.set('places/' + pl.id, pl);
      }
      const it = { placeId: pl.id, memberIds: [] };
      if (c.ctx === 'piece') {
        const pc = S().dayPlans[c.piece];
        if (!pc) return;
        const items = JSON.parse(JSON.stringify(pc.items));
        items.push(it);
        Store.set(`dayPlans/${c.piece}/items`, items);
      } else planEdit(p => p.days[ui.dayIdx].items.push(it));
      toast(`${r.name}을(를) 일정에 추가했어요`);
    },
    dayRecommend() {
      const plan = currentPlan(), day = plan.days[ui.dayIdx];
      const n = day.items.filter(it => it.placeId).length;
      showModal(`<h2>✨ ${U.dayLabel(day.date, ui.dayIdx)} 추천 루트</h2>
        <p class="hint">이 날만 새로 짜요. 이 안의 다른 날에 들어간 곳은 빼고, 그 날 숙소·공항 근처의 투표 높은 곳으로 채워요.${n ? ' 지금 일정은 바뀌어요.' : ''}</p>
        <label class="f">스타일</label><select id="dr_k">${Object.entries(Planner.STRATEGIES).map(([k, v]) => `<option value="${k}">${esc(v.name)} — ${esc(v.desc)}</option>`).join('')}</select>
        <div class="row"><div class="grow"><label class="f">장소 수</label><select id="dr_n"><option value="0">스타일 기본</option>${[1, 2, 3, 4, 5, 6].map(x => `<option value="${x}">${x}곳</option>`).join('')}</select></div>
        <div class="grow"><label class="f">출발 시각</label><input type="time" id="dr_t" value="${esc(day.startTime || plan.startTime || '09:30')}"></div></div>
        <div class="tools mt"><button class="btn pri" data-action="dayRecommendGo">만들기</button><button class="btn" data-action="closeModal">취소</button></div>`);
    },
    dayRecommendPick() {
      const id = $('#dr_plan').value, di = +$('#dr_day').value;
      if (!S().plans[id]) return;
      ui.planId = id; ui.dayIdx = di;
      A.dayRecommend();
    },
    dayRecommendGo() {
      const k = $('#dr_k').value, pace = +$('#dr_n').value || 0, t = $('#dr_t').value || '09:30', di = ui.dayIdx;
      planEdit(p => {
        p.days[di].startTime = t;
        p.days[di].items = Planner.generateDay(S(), p, di, k, { pace, startTime: t });
      });
      closeModal();
      toast('이 날 추천 루트를 새로 만들었어요');
    },
    reoptimize() {
      if (currentPlan().days[ui.dayIdx].items.some(it => it.hotelStop)) return toast('숙소 이동일은 순서 최적화 대신 "이 날 추천 루트"를 다시 눌러 주세요');
      planEdit(p => {
        const day = p.days[ui.dayIdx];
        const fr = Planner.dayFrame(S(), day.date, day.startTime || p.startTime);
        const base = fr.start;
        const fixedIts = day.items.filter(it => it.booked);
        const spots = day.items.filter(it => it.placeId && !it.meal && !it.booked).map(it => ({ ...S().places[it.placeId], _it: it })).filter(x => x.lat);
        const ordered = Planner.orderRoute(base, spots, fr.end).map(x => x._it);
        const meals = day.items.filter(it => (!it.placeId || it.meal) && !it.booked);
        const lunch = meals.filter(m => /점심|카페/.test(m.meal || m.free || '')), rest = meals.filter(m => !lunch.includes(m));
        const half = Math.ceil(ordered.length / 2);
        day.items = [...ordered.slice(0, half), ...lunch, ...ordered.slice(half), ...rest];
        fixedIts.forEach(fi => {
          const fx = U.parseHm(S().places[fi.placeId]?.booking?.time);
          const rows = Planner.schedule(S(), p, day, ui.dayIdx).rows;
          let at = rows.findIndex(r => r.arrive + 20 > fx);
          day.items.splice(at < 0 ? day.items.length : at, 0, fi);
        });
      });
      toast('이동 거리가 짧은 순서로 바꿨어요');
    },
    itemAdd() {
      const plan = currentPlan();
      const used = new Set(plan.days.flatMap(d => d.items.map(it => it.placeId)));
      const ps = Object.values(S().places).sort((a, b) => used.has(a.id) - used.has(b.id) || Planner.score(b, S()) - Planner.score(a, S()));
      ui.addCtx = { ctx: 'plan' };
      showModal(`<h2>${U.dayLabel(plan.days[ui.dayIdx].date, ui.dayIdx)}에 추가</h2>
        <div class="row"><input class="grow" type="text" id="freeText" placeholder="자유 일정 (예: 호텔 휴식, 쇼핑)"><button class="btn" data-action="addFree">추가</button></div>
        <div class="row mt"><input class="grow" type="text" id="addq" placeholder="🔎 호텔·공항·역 등 장소 검색" data-enter="addSearch"><button class="btn" data-action="addSearch">검색</button></div><div id="addres" class="list"></div>
                <div class="list mt">${ps.map(p => `<div class="item addrow"><div class="body"><div class="name">${p.kind === 'food' ? FOOD.MAINS[p.foodMain]?.icon || '🍴' : '📍'} ${esc(p.name)}</div>
          <div class="meta">점수 ${Planner.score(p, S())} ${used.has(p.id) ? '· <span class="badge">다른 일정에 있음</span>' : ''}</div></div>
          ${p.kind === 'food' ? `<select class="btn sm" id="meal_${p.id}"><option value="">식사구분</option><option>아침</option><option>점심</option><option>카페</option><option>저녁</option></select>` : ''}
          <button class="btn sm pri" data-action="addToDay" data-id="${p.id}">추가</button></div>`).join('') || '<div class="empty">장소 후보가 없어요</div>'}</div>
        <div class="actions"><button class="btn" data-action="closeModal">닫기</button></div>`);
    },
    addToDay(d) {
      const meal = $('#meal_' + d.id)?.value || '';
      planEdit(p => p.days[ui.dayIdx].items.push({ placeId: d.id, memberIds: [], ...(meal ? { meal } : {}) }));
      toast('추가했어요');
    },
    addFree() {
      const t = $('#freeText').value.trim();
      if (!t) return;
      planEdit(p => p.days[ui.dayIdx].items.push({ free: t, memberIds: [] }));
      closeModal();
    },
    itemEdit(d) {
      const it = currentPlan().days[ui.dayIdx].items[+d.i];
      const p = S().places[it.placeId];
      showModal(`<h2>${esc(p?.name || it.free)}</h2>
        <label class="f">누가 가나요? (아무도 안 고르면 모두)</label>
        <div class="chips" id="it_members">${members().map(m => `<button class="chip ${it.memberIds.includes(m.id) ? 'on' : ''}" data-action="toggleChip" data-id="${m.id}">${esc(m.name)}</button>`).join('')}</div>
        <p class="hint">예: 아빠·엄마는 쇼핑, 아이들은 수영장 → 같은 시간대에 각자 항목을 넣고 참여자를 나눠 지정하세요.</p>
        <label class="f">머무는 시간 (분)</label><input type="number" id="it_stay" value="${esc(it.stay || '')}" placeholder="기본값 사용">
        ${p ? '' : `<label class="f">이름</label><input type="text" id="it_free" value="${esc(it.free || '')}">`}
        <label class="f">메모</label><input type="text" id="it_note" value="${esc(it.note || '')}">
        <div class="actions"><button class="btn" data-action="closeModal">취소</button><button class="btn pri" data-action="itemSave" data-i="${d.i}">저장</button></div>`);
    },
    itemSave(d) {
      const ids = [...document.querySelectorAll('#it_members .chip.on')].map(b => b.dataset.id);
      const stay = Number($('#it_stay').value) || null, note = $('#it_note').value.trim(), free = $('#it_free')?.value.trim();
      planEdit(p => {
        const it = p.days[ui.dayIdx].items[+d.i];
        it.memberIds = ids.length === members().length ? [] : ids;
        if (stay) it.stay = stay; else delete it.stay;
        it.note = note;
        if (free !== undefined && free) it.free = free;
      });
      closeModal();
    },
    itemCost(d) {
      const it = currentPlan().days[ui.dayIdx].items[+d.i];
      const p = S().places[it.placeId];
      const date = currentPlan().days[ui.dayIdx].date || '';
      showModal(`<h2>💰 ${esc(p.name)} 비용</h2>${expenseForm({ title: p.name, category: p.kind === 'food' ? '식비' : '입장료', date, ref: 'place:' + p.id, split: it.memberIds }, 'm')}
        <div class="actions"><button class="btn" data-action="closeModal">닫기</button></div>`);
    },
    toggleChip(d, el) { el.classList.toggle('on'); },
    saveExp(d) {
      const pf = d.prefix;
      const title = $(`#${pf}_title`).value.trim(), amount = Number($(`#${pf}_amount`).value);
      if (!title || !amount) return toast('내용과 금액을 적어 주세요');
      const split = [...document.querySelectorAll(`#${pf}_split .chip.on`)].map(b => b.dataset.id);
      const id = d.id || U.id(8);
      const old = S().expenses[id] || {};
      const method = document.querySelector(`#${pf}_method .chip.on`)?.dataset.v || '';
      Store.set('expenses/' + id, { ...old, id, title, amount, method, category: $(`#${pf}_cat`).value, payer: $(`#${pf}_payer`).value, date: $(`#${pf}_date`).value, split: split.length === members().length ? [] : split, ref: d.ref || old.ref || '', createdAt: old.createdAt || Date.now() });
      toast('저장했어요');
      if (!$('#modalBack').hidden) closeModal(); else render();
    },
    gTransit(d) {
      const cur = ui.transit[d.k];
      ui.transit[d.k] = cur ? { ...cur, open: !cur.open } : { open: true, a: d.a, b: d.b };
      render();
    },
    askClearPlan() {
      const plan = currentPlan(); if (!plan) return;
      const di = ui.dayIdx, n = plan.days.reduce((a, d) => a + d.items.length, 0), nd = plan.days[di]?.items.length || 0;
      showModal(`<h2>🗑️ 일정 비우기</h2>
        <p class="hint">"${esc(plan.name)}" 일정에 담긴 장소만 빼요. 맛집 후보·가고 싶은 곳 목록과 비용 기록은 그대로 남아요.</p>
        <div class="list">
          <button class="btn wide" data-action="clearPlan" data-all="" ${nd ? '' : 'disabled'}>${U.dayLabel(plan.days[di]?.date, di)}만 비우기 (${nd}곳)</button>
          <button class="btn bad wide mt" data-action="clearPlan" data-all="1" ${n ? '' : 'disabled'}>전체 일정 비우기 (${plan.days.length}일 · ${n}곳)</button>
        </div>
        <p class="small muted mt">비운 뒤 다시 채우려면 추천 루트에서 새로 만들거나 + 장소 추가로 넣으면 돼요.</p>
        <div class="actions"><button class="btn" data-action="closeModal">취소</button></div>`);
    },
    clearPlan(d) {
      const di = ui.dayIdx;
      planEdit(p => p.days.forEach((day, i) => { if (d.all || i === di) day.items = []; }));
      closeModal();
      toast(d.all ? '전체 일정을 비웠어요' : '이 날 일정을 비웠어요');
    },
    pickMethod(d, el) { el.parentElement.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === el)); },
    payFood(d) {
      const p = S().places[d.id]; if (!p) return;
      const xs = paidFor(p.id);
      showModal(`<h2>🧾 ${esc(p.name)} 결제 기록</h2>
        ${xs.length ? `<div class="list">${xs.map(x => `<div class="item"><div class="body"><div class="name">${U.money(x.amount, cur())} ${PAY_LABEL[x.method] || ''}</div><div class="meta">${esc(x.date || '')} · ${esc(mem(x.payer)?.name || '?')} 결제</div></div><button class="btn sm" data-action="editExp" data-id="${x.id}">편집</button></div>`).join('')}</div><h3>추가로 기록</h3>` : '<p class="hint">다녀온 뒤 실제로 낸 금액을 적어 두면 비용 탭 정산에도 들어가요.</p>'}
        ${expenseForm({ title: p.name, category: '식비', date: tripToday(), ref: 'place:' + p.id, method: 'card' }, 'pf')}
        <div class="actions"><button class="btn" data-action="closeModal">닫기</button></div>`);
    },
    editExp(d) { showModal(`<h2>비용 편집</h2>${expenseForm(S().expenses[d.id], 'x')}`); },
    delExp(d) {
      if (!confirm('삭제할까요?')) return;
      const up = { ['expenses/' + d.id]: null };
      const x = S().expenses[d.id];
      if (x?.ref?.startsWith('hotel:')) up[`hotels/${x.ref.slice(6)}/price`] = 0;
      Store.patch(up); closeModal();
    },

    // 구성원
    addMember() { memberModal({}); },
    editMember(d) { memberModal(S().members[d.id]); },
    saveMember(d) {
      const name = $('#m_name').value.trim();
      if (!name) return toast('이름을 적어 주세요');
      const color = $('#m_colors .on')?.dataset.c || U.COLORS[members().length % U.COLORS.length];
      const id = d.id || U.id(6);
      const old = S().members[id] || {};
      const m = { ...old, id, name, color, emoji: $('#m_emoji').value.trim(), startDate: $('#m_start').value, endDate: $('#m_end').value, joinedAt: old.joinedAt || Date.now() };
      const up = { ['members/' + id]: m };
      if (d.self) { localStorage.setItem('tp_me_' + Store.tripId, id); if (!S().ownerId) up.ownerId = id; }
      Store.patch(up);
      $('#modal').dataset.lock = '';
      closeModal();
      if (d.self) toast(`${name}님, 환영해요!`);
    },
    delMember(d) {
      if (!confirm('이 구성원을 뺄까요? (넣은 장소는 남아요)')) return;
      Store.set('members/' + d.id, null);
      if (d.id === meId()) localStorage.removeItem('tp_me_' + Store.tripId);
      closeModal();
    },
    pickColor(d, el) { document.querySelectorAll('#m_colors button').forEach(b => b.classList.remove('on')); el.classList.add('on'); },
    whoami() {
      const ms = members();
      showModal(`<h2>나는 누구인가요?</h2><p class="hint">이 기기에서 투표·추천할 때 쓸 이름이에요.</p>
        <div class="list">${ms.map(m => `<button class="item" data-action="iam" data-id="${m.id}">${dot(m)}<div class="body name">${esc(m.name)}</div>${m.id === meId() ? '<span class="badge pri">지금</span>' : ''}</button>`).join('')}</div>
        <button class="btn pri wide mt" data-action="joinNew">+ 처음 왔어요 (새로 참여)</button>`);
    },
    iam(d) { localStorage.setItem('tp_me_' + Store.tripId, d.id); $('#modal').dataset.lock = ''; closeModal(); },
    joinNew() { memberModal({}, true); },

    // 공유·초대
    async share() {
      const local = Store.mode !== 'remote';
      let link = location.origin + location.pathname + '#trip=' + Store.tripId;
      if (local) link = location.origin + location.pathname + '#trip=' + Store.tripId + '&import=' + await U.b64urlFromJson(S());
      ui.shareLink = link;
      showModal(`<h2>👨‍👩‍👧 가족 초대하기</h2>
        <p class="hint">링크를 받은 사람이 열면 이름을 고르고 바로 가고 싶은 곳을 넣고 투표할 수 있어요.</p>
        ${local ? `<div class="card" style="background:#fffbeb;border-color:#fde68a;font-size:13px">지금은 <b>이 기기에만 저장</b>되는 모드라, 링크에 현재 내용이 담겨 가요. 받은 사람이 고친 내용은 다시 링크로 보내 줘야 합쳐져요. 실시간으로 함께 고치려면 ⚙️ 설정에서 Firebase 주소를 넣으세요.</div>` : ''}
        <button class="btn pri wide" data-action="kakao">💬 카카오톡으로 보내기</button>
        <button class="btn wide mt" data-action="copyLink">🔗 링크 복사</button>
        <input type="text" class="mt" readonly value="${esc(link)}" onclick="this.select()">
        <div class="actions"><button class="btn" data-action="closeModal">닫기</button></div>`);
    },
    async kakao() {
      const text = `[${S().name}] 여행 일정 같이 짜요! 가고 싶은 곳을 넣고 투표해 주세요 🙌`;
      const key = Store.cfg().kakaoJsKey;
      if (key) {
        try {
          if (!window.Kakao) await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'https://t1.kakaocdn.net/kakao_js_sdk/2.7.4/kakao.min.js'; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc); });
          if (!Kakao.isInitialized()) Kakao.init(key);
          Kakao.Share.sendDefault({ objectType: 'text', text, link: { mobileWebUrl: ui.shareLink, webUrl: ui.shareLink }, buttonTitle: '일정 열기' });
          return;
        } catch (e) { console.warn('Kakao 실패', e); }
      }
      if (navigator.share) {
        try { await navigator.share({ title: S().name, text, url: ui.shareLink }); return; } catch (e) { if (e.name === 'AbortError') return; }
      }
      await A.copyLink(null, null, text);
      toast('링크를 복사했어요. 카카오톡 대화방에 붙여넣기 하세요');
    },
    async copyLink(d, el, prefix) {
      if (d && d.prefix) prefix = ui.shareText;
      const t = (prefix ? prefix + '\n' : '') + ui.shareLink;
      try { await navigator.clipboard.writeText(t); toast('복사했어요'); } catch (e) { prompt('아래 링크를 복사하세요', t); }
    },
    async shareText() {
      const s = S(), plan = currentPlan();
      let t = `📌 ${s.name}${s.destination ? ' · ' + s.destination.name : ''}\n`;
      plan.days.forEach((d, i) => {
        const sch = Planner.schedule(s, plan, d, i);
        t += `\n[${U.dayLabel(d.date, i)}] ${sch.start?.name || ''}\n`;
        sch.rows.forEach(r => { t += `${U.hm(r.arrive)} ${r.it.meal ? '(' + r.it.meal + ') ' : ''}${r.p ? r.p.name : r.it.free}${r.it.memberIds.length ? ' - ' + r.it.memberIds.map(id => mem(id)?.name).join(',') : ''}\n`; });
      });
      t += `\n${location.origin + location.pathname}#trip=${Store.tripId}`;
      try { await navigator.clipboard.writeText(t); toast('일정을 복사했어요. 카톡에 붙여넣기 하세요'); } catch (e) { prompt('복사하세요', t); }
    },

    // 설정
    settings() {
      const c = Store.cfg();
      showModal(`<h2>⚙️ 설정</h2>
        <p class="hint">여기 넣은 값은 이 기기에만 저장돼요. 가족 모두 같은 설정을 쓰려면 <b>config.js</b>에 넣어 배포하세요 (README 참고).</p>
        <label class="f">Google Maps API 키 ${MapView.kind === 'google' ? '<span class="badge ok">사용 중</span>' : '<span class="badge">없음 → OpenStreetMap 사용</span>'}</label>
        <input type="password" id="c_g" value="${esc(c.googleMapsApiKey || '')}" placeholder="AIza...">
        <label class="f">Firebase Realtime Database 주소 ${Store.mode === 'remote' ? '<span class="badge ok">실시간 공유 중</span>' : '<span class="badge">없음 → 이 기기에만 저장</span>'}</label>
        <input type="url" id="c_f" value="${esc(c.firebaseDbUrl || '')}" placeholder="https://xxxx-default-rtdb.firebaseio.com">
        <label class="f">카카오 JavaScript 키 (선택)</label>
        <input type="password" id="c_k" value="${esc(c.kakaoJsKey || '')}">
        <label class="f">Firebase 웹 API 키 (소셜 모집 로그인용)</label><input type="password" id="c_fa" value="${esc(c.firebaseApiKey || '')}">
        <label class="f">Google OAuth 클라이언트 ID (Gmail 예약 불러오기용)</label><input type="text" id="c_gc" value="${esc(c.googleClientId || '')}">
        <div class="actions"><button class="btn" data-action="closeModal">취소</button><button class="btn pri" data-action="saveSettings">저장 후 새로고침</button></div>
        <h3>데이터</h3><div class="row"><button class="btn" data-action="exportJson">백업 파일 받기</button><button class="btn" data-action="importJson">백업 불러오기</button>
        ${isOwner() ? '<button class="btn bad" data-action="deleteTrip">이 여행 삭제(이 기기)</button>' : ''}</div>`);
    },
    saveSettings() {
      Store.saveCfg({ googleMapsApiKey: $('#c_g').value.trim(), firebaseDbUrl: $('#c_f').value.trim(), kakaoJsKey: $('#c_k').value.trim(), firebaseApiKey: $('#c_fa').value.trim(), googleClientId: $('#c_gc').value.trim() });
      location.reload();
    },
    exportJson() {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(S(), null, 1)], { type: 'application/json' }));
      a.download = (S().name || 'trip') + '.json';
      a.click();
    },
    importJson() {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = '.json,application/json';
      inp.onchange = async () => {
        try { const j = JSON.parse(await inp.files[0].text()); if (confirm('지금 여행 내용을 백업 파일 내용으로 바꿀까요?')) { Store.replaceAll(j); closeModal(); } }
        catch (e) { toast('파일을 읽지 못했어요'); }
      };
      inp.click();
    },
    askDelTrip(d) {
      const id = d.id, cur = id === Store.tripId;
      let t = null; try { t = cur ? S() : JSON.parse(localStorage.getItem('tp_trip_' + id) || 'null'); } catch (e) { }
      const name = (t && t.name) || Store.trips()[id]?.name || id;
      const me_ = localStorage.getItem('tp_me_' + id);
      const owner = !t || !t.ownerId || t.ownerId === me_;
      const shared = Store.mode === 'remote' || !!Store.cfg().firebaseDbUrl;
      showModal(`<h2>🗑️ "${esc(name)}" 삭제</h2>
        <button class="btn wide" data-action="delTrip" data-id="${id}" data-all="">이 기기 목록에서만 빼기</button>
        <p class="hint">다른 가족의 일정은 그대로예요. 초대 링크로 다시 열 수 있어요.</p>
        ${shared ? (owner ? `<button class="btn bad wide mt" data-action="delTrip" data-id="${id}" data-all="1">모두에게서 완전히 삭제</button>
        <p class="hint">함께 쓰는 모든 사람에게서 장소·투표·일정·비용이 지워지고 되돌릴 수 없어요.</p>` : '<p class="hint">완전 삭제는 여행을 만든 사람만 할 수 있어요.</p>') : ''}
        <div class="actions"><button class="btn" data-action="closeModal">취소</button></div>`);
    },
    async delTrip(d) {
      const id = d.id;
      try {
        if (d.all) await Store.removeEverywhere(id); else Store.remove(id);
        localStorage.removeItem('tp_me_' + id);
      } catch (e) { console.warn(e); return toast('삭제하지 못했어요. 인터넷 연결을 확인해 주세요'); }
      if (id === Store.tripId) {
        const next = Object.entries(Store.trips()).sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0))[0]?.[0] || U.id(10);
        location.hash = 'trip=' + next; location.reload(); return;
      }
      closeModal(); toast(d.all ? '모두에게서 삭제했어요' : '목록에서 뺐어요');
    },
    deleteTrip() {
      if (!confirm('이 기기에서 이 여행을 지울까요?')) return;
      Store.remove(Store.tripId);
      location.hash = '';
      location.reload();
    },
    // ---------- 예약 메일 불러오기 ----------
    async gmailImport() {
      const cid = Store.cfg().googleClientId;
      if (!cid) return showModal(`<h2>Gmail 연결이 아직 안 돼 있어요</h2><p class="hint">⚙️ 설정에 Google OAuth 클라이언트 ID가 있어야 Gmail에서 바로 찾을 수 있어요. 대신 예약 메일 내용을 복사해서 붙여넣거나, 메일 앱에서 .eml 파일로 저장해 올리면 똑같이 불러올 수 있어요.</p>
        <div class="actions"><button class="btn" data-action="closeModal">닫기</button><button class="btn pri" data-action="pasteImport">붙여넣기로 하기</button></div>`);
      ui.busy.gmail = 'Gmail 연결 중…'; render();
      try {
        const s = S();
        const bs = await Mail.gmailSearch(cid, { from: s.startDate, to: s.endDate, dest: s.destination?.name }, (i, n) => { ui.busy.gmail = `메일 읽는 중 ${i}/${n}`; render(); });
        ui.busy.gmail = null;
        reviewBookings(bs, 'Gmail');
      } catch (e) { console.warn(e); ui.busy.gmail = null; render(); toast('Gmail을 읽지 못했어요: ' + e.message, 4000); }
    },
    pasteImport() {
      showModal(`<h2>📋 예약 메일 붙여넣기</h2>
        <p class="hint">예약 확인 메일을 열어 전체 선택(⌘A / Ctrl+A) → 복사한 뒤 아래에 붙여넣으세요. 여러 통을 이어 붙여도 돼요.</p>
        <label class="f">메일 제목 (선택)</label><input type="text" id="mail_subj" placeholder="예: [예약확정] 루브르 박물관 입장권">
        <label class="f">메일 내용</label><textarea id="mail_body" rows="9" placeholder="여기에 붙여넣기"></textarea>
        <div class="actions"><button class="btn" data-action="closeModal">취소</button><button class="btn pri" data-action="analyzePaste">분석하기</button></div>`);
      setTimeout(() => $('#mail_body')?.focus(), 50);
    },
    analyzePaste() {
      const body = $('#mail_body').value, subject = $('#mail_subj').value.trim();
      if (!body.trim()) return toast('메일 내용을 붙여넣어 주세요');
      const html = /<\/?(html|div|table|script|p|span)[\s>]/i.test(body) ? body : '';
      reviewBookings(Mail.analyze({ html, text: html ? '' : body, subject }), '붙여넣은 메일');
    },
    emlImport() {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.multiple = true; inp.accept = '.eml,message/rfc822,.html,.htm,.txt';
      inp.onchange = async () => {
        const out = [];
        for (const f of inp.files) {
          try {
            const raw = await f.text();
            const m = /\.eml$/i.test(f.name) || /^(from|received|subject|mime-version):/im.test(raw.slice(0, 3000)) ? Mail.parseEml(raw) : (/\.html?$/i.test(f.name) ? { html: raw, subject: f.name } : { text: raw, subject: f.name });
            Mail.analyze(m).forEach(b => out.push(b));
          } catch (e) { console.warn(e); }
        }
        reviewBookings(out, '메일 파일');
      };
      inp.click();
    },
    async applyBookings() {
      document.querySelectorAll('[data-bksel]').forEach(c => { ui.bookings[+c.dataset.bksel].sel = c.checked; });
      document.querySelectorAll('[data-bkfield]').forEach(inp => { const [i, k] = inp.dataset.bkfield.split(':'); ui.bookings[+i][k] = inp.value; });
      const sel = ui.bookings.filter(b => b.sel);
      if (!sel.length) return toast('넣을 항목을 골라 주세요');
      const btn = $('#bkApply'); if (btn) { btn.disabled = true; btn.textContent = '넣는 중…'; }
      const done = [], miss = [];
      for (const b of sel) {
        try { (await applyBooking(b)) ? done.push(b) : miss.push(b); } catch (e) { console.warn(e); miss.push(b); }
      }
      ui.bookings = [];
      $('#modal').dataset.lock = '';
      closeModal();
      toast(`${done.length}개를 일정에 넣었어요${miss.length ? ` · 위치를 못 찾은 ${miss.length}개는 빠졌어요 (${miss.map(b => b.name || b.flight?.no).join(', ')})` : ''}`, 4500);
    },
    // ---------- 항공편 ----------
    addFlight() { flightModal({ id: U.id(8) }, true); },
    editFlight(d) { flightModal(S().flights[d.id], false); },
    async saveFlight(d) {
      const f = { ...S().flights[d.id], id: d.id };
      f.no = $('#f_no').value.trim().toUpperCase(); f.from = $('#f_from').value.trim().toUpperCase(); f.to = $('#f_to').value.trim().toUpperCase();
      f.dep = $('#f_dep').value; f.arr = $('#f_arr').value; f.confirmation = $('#f_conf').value.trim();
      const dirSel = $('#f_dir').value;
      if (!f.dep && !f.arr) return toast('출발 또는 도착 시각을 적어 주세요');
      if (!f.from && !f.to) return toast('공항 코드를 적어 주세요 (예: ICN, KIX)');
      $('#f_save').disabled = true; $('#f_save').textContent = '공항 찾는 중…';
      const ok = await placeFlight(f, dirSel === 'auto' ? null : dirSel);
      if (!ok) { $('#f_save').disabled = false; $('#f_save').textContent = '저장'; return toast('공항 위치를 못 찾았어요. 공항 코드를 확인해 주세요'); }
      closeModal(); toast('항공편을 저장했어요');
    },
    delFlight(d) { if (confirm('항공편을 지울까요?')) { Store.set('flights/' + d.id, null); closeModal(); } },
    // ---------- 소셜 여행 ----------
    socFilter(d) { ui.socFilter = d.f; render(); },
    socOld(d, el) { ui.socShowOld = el.checked; render(); },
    socNew(d) { socialModal({ type: d.type || 'companion' }); },
    socEdit(d) { socialModal(Social.posts[d.id]); },
    socType(d) { socialModal({ ...readSocialForm(), type: d.type }); },
    async socSave(d) {
      const p = readSocialForm();
      if (!p.title) return toast('제목을 적어 주세요');
      if (!p.placeName) return toast('만나는 장소를 적어 주세요');
      if (!p.date) return toast('날짜를 정해 주세요');
      if (p.type === 'group' && !(p.min > 0)) return toast('단체 최소 인원을 적어 주세요');
      const btn = $('#soc_save'); btn.disabled = true; btn.textContent = '올리는 중…';
      try {
        const old = d.id ? Social.posts[d.id] : null;
        if (!old || old.place?.name !== p.placeName) {
          const near = S().destination || Object.values(S().hotels)[0] || MapView.center();
          const rs = await MapView.search(p.placeName, near).catch(() => []);
          const r = rs[0];
          p.place = r ? { name: r.name, lat: r.lat, lng: r.lng, placeId: r.placeId || '', address: r.address || '' } : { name: p.placeName };
        } else p.place = old.place;
        delete p.placeName;
        if (old) { await Social.update(d.id, p); ui.socOpen = d.id; }
        else { p.members = {}; const id = await Social.create(p); ui.socOpen = id; await Social.join(id, p.ownerName, p.myCount || 1).catch(() => {}); }
        closeModal(); toast(old ? '수정했어요' : '모집 글을 올렸어요! 공유해서 사람을 모아 보세요');
      } catch (e) { console.warn(e); btn.disabled = false; btn.textContent = '올리기'; toast(e.message, 4000); }
    },
    socOpen(d) { ui.socOpen = ui.socOpen === d.id ? null : d.id; render(); const p = Social.posts[d.id]; if (p?.place?.lat && ui.socOpen) MapView.setCenter(p.place, 15); },
    async socJoin(d) {
      const p = Social.posts[d.id];
      const name = ($('#sj_name_' + d.id)?.value || '').trim() || me()?.name || '';
      const cnt = Math.max(1, +($('#sj_cnt_' + d.id)?.value || 1));
      if (!name) return toast('이름(닉네임)을 적어 주세요');
      if (p.max && Social.count(p) - (p.members?.[Social.uid()]?.count || 0) + cnt > p.max) return toast('남은 자리보다 많아요');
      localStorage.setItem('tp_nick', name);
      try { await Social.join(d.id, name, cnt); toast('참여했어요! 🙌'); } catch (e) { toast(e.message, 4000); }
    },
    async socLeave(d) { try { await Social.leave(d.id); toast('참여를 취소했어요'); } catch (e) { toast(e.message, 4000); } },
    async socClose(d) { const p = Social.posts[d.id]; try { await Social.update(d.id, { closed: !p.closed }); toast(p.closed ? '다시 모집해요' : '모집을 마감했어요'); } catch (e) { toast(e.message, 4000); } },
    async socDel(d) { if (!confirm('모집 글을 지울까요?')) return; try { await Social.remove(d.id); ui.socOpen = null; toast('지웠어요'); } catch (e) { toast(e.message, 4000); } },
    socShare(d) {
      const p = Social.posts[d.id];
      const url = location.origin + location.pathname + '#social=' + d.id;
      const text = socialText(p);
      ui.shareLink = url;
      const enc = encodeURIComponent;
      showModal(`<h2>📣 모집 알리기</h2><p class="hint">${esc(text)}</p>
        <button class="btn pri wide" data-action="socKakao" data-id="${d.id}">💬 카카오톡 / 공유하기</button>
        <div class="row mt">
          <a class="btn grow" target="_blank" rel="noopener" href="https://twitter.com/intent/tweet?text=${enc(text)}&url=${enc(url)}">X</a>
          <a class="btn grow" target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u=${enc(url)}">페이스북</a>
          <a class="btn grow" target="_blank" rel="noopener" href="https://band.us/plugin/share?body=${enc(text + '\n' + url)}&route=${enc(location.host)}">밴드</a>
          <a class="btn grow" target="_blank" rel="noopener" href="https://www.threads.net/intent/post?text=${enc(text + ' ' + url)}">스레드</a>
        </div>
        <button class="btn wide mt" data-action="copyLink" data-prefix="1">🔗 글과 링크 복사 (인스타·오픈채팅용)</button>
        <input type="text" class="mt" readonly value="${esc(url)}" onclick="this.select()">
        <div class="actions"><button class="btn" data-action="closeModal">닫기</button></div>`);
      ui.shareText = text;
    },
    async socKakao(d) {
      const p = Social.posts[d.id], text = socialText(p), key = Store.cfg().kakaoJsKey;
      if (key) {
        try {
          if (!window.Kakao) await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'https://t1.kakaocdn.net/kakao_js_sdk/2.7.4/kakao.min.js'; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc); });
          if (!Kakao.isInitialized()) Kakao.init(key);
          Kakao.Share.sendDefault({ objectType: 'text', text, link: { mobileWebUrl: ui.shareLink, webUrl: ui.shareLink }, buttonTitle: '모집 보기' });
          return;
        } catch (e) { console.warn(e); }
      }
      if (navigator.share) { try { await navigator.share({ title: p.title, text, url: ui.shareLink }); return; } catch (e) { if (e.name === 'AbortError') return; } }
      await A.copyLink(null, null, text);
    },
    socToPlan(d) {
      const p = Social.posts[d.id];
      if (!p.place?.lat) return toast('위치가 없는 글이라 일정에 넣을 수 없어요');
      const pl = { id: U.id(8), kind: 'spot', name: p.place.name + (p.type === 'group' ? ' (단체)' : ' (동행)'), address: p.place.address || '', lat: p.place.lat, lng: p.place.lng, placeId: p.place.placeId || '', types: [], addedBy: meId() || '', createdAt: Date.now(), durationMin: 120, mustGo: true, social: d.id,
        booking: { date: p.date, time: p.time || '', confirmation: '' } };
      if (meId()) pl.votes = { [meId()]: 1 };
      Store.set('places/' + pl.id, pl);
      toast('가고 싶은 곳에 ⭐ 예약 일정으로 넣었어요. 추천 루트를 다시 만들면 그 시간에 들어가요', 4000);
    },
    openTrip(d) { location.hash = 'trip=' + d.id; location.reload(); },
    newTrip() { location.hash = 'trip=' + U.id(10); location.reload(); }
  };

  // ---------- 예약 확인 ----------
  const KIND_LABEL = { hotel: '🏨 숙소', flight: '✈️ 항공', event: '🎫 관람·입장', food: '🍽️ 식당' };
  function reviewBookings(bs, src) {
    // 같은 예약 메일 중복 제거
    const seen = new Set();
    bs = (bs || []).filter(b => { const k = [b.kind, b.confirmation || '', b.name || b.flight?.no || '', b.date || b.flight?.dep || ''].join('|'); if (seen.has(k)) return false; seen.add(k); return true; });
    const s = S();
    ui.bookings = bs.map(b => ({ ...b, sel: !inTripAlready(b) && (!s.startDate || !(b.date || b.flight?.dep) || inRange(b, s)) }));
    if (!bs.length) return showModal(`<h2>예약을 찾지 못했어요</h2><p class="hint">${esc(src)}에서 호텔·항공·입장권 예약을 못 찾았어요. 메일 본문 전체(날짜·시간이 있는 부분 포함)를 붙여넣어 보세요.</p><div class="actions"><button class="btn" data-action="closeModal">닫기</button><button class="btn pri" data-action="pasteImport">다시 붙여넣기</button></div>`);
    showModal(`<h2>📩 찾은 예약 ${bs.length}개</h2>
      <p class="hint">넣을 것만 체크하세요. 날짜·시간이 틀리면 여기서 고칠 수 있어요. 시간이 정해진 예약은 추천 루트에서 그 시간에 맞춰 들어가요.</p>
      <div class="list">${ui.bookings.map((b, i) => `<label class="item" style="align-items:flex-start">
        <input type="checkbox" data-bksel="${i}" ${b.sel ? 'checked' : ''} style="width:auto;margin-top:4px">
        <div class="body"><div class="name"><span class="badge pri">${KIND_LABEL[b.kind] || b.kind}</span> ${esc(b.kind === 'flight' ? `${b.flight?.no || ''} ${b.flight?.from || ''}→${b.flight?.to || ''}` : b.name || '(이름 없음)')}${b.guessed ? ' <span class="badge warn">추정</span>' : ''}${inTripAlready(b) ? ' <span class="badge">이미 있음</span>' : ''}</div>
        ${b.kind === 'flight'
          ? `<div class="row small"><span>출발</span><input type="datetime-local" data-bkfield="${i}:fdep" value="${esc(b.flight?.dep || '')}"><span>도착</span><input type="datetime-local" data-bkfield="${i}:farr" value="${esc(b.flight?.arr || '')}"></div>`
          : `<div class="row small"><input type="date" data-bkfield="${i}:date" value="${esc(b.date || '')}">${b.kind === 'hotel' ? `<span>~</span><input type="date" data-bkfield="${i}:endDate" value="${esc(b.endDate || '')}">` : `<input type="time" data-bkfield="${i}:time" value="${esc(b.time || '')}">`}</div>`}
        <div class="meta">${b.address ? esc(b.address) + ' · ' : ''}${b.confirmation ? '예약번호 ' + esc(b.confirmation) + ' · ' : ''}${b.price ? U.money(b.price, b.currency || cur()) + ' · ' : ''}${esc((b.subject || '').slice(0, 50))}</div></div></label>`).join('')}</div>
      <div class="actions"><button class="btn" data-action="closeModal">취소</button><button class="btn pri" id="bkApply" data-action="applyBookings">선택한 것 넣기</button></div>`);
    $('#modal').dataset.lock = '1';
  }
  function inRange(b, s) {
    const d = (b.date || b.flight?.dep || b.flight?.arr || '').slice(0, 10);
    if (!d) return true;
    const t = new Date(d).getTime(), st = new Date(s.startDate).getTime() - 2 * 864e5, en = new Date(s.endDate || s.startDate).getTime() + 2 * 864e5;
    return t >= st && t <= en;
  }
  function inTripAlready(b) {
    const s = S();
    if (b.kind === 'flight') return Object.values(s.flights).some(f => f.no && f.no === b.flight?.no && (f.dep || '').slice(0, 10) === (b.flight?.dep || '').slice(0, 10));
    if (b.kind === 'hotel') return Object.values(s.hotels).some(h => (b.confirmation && h.confirmation === b.confirmation) || (h.name === b.name && h.checkIn === b.date));
    return Object.values(s.places).some(p => p.booking && ((b.confirmation && p.booking.confirmation === b.confirmation) || (p.name === b.name && p.booking.date === b.date)));
  }
  async function locate(q, near) {
    if (!q) return null;
    const rs = await MapView.search(q, near).catch(() => []);
    return rs[0] || null;
  }
  async function applyBooking(b) {
    const s = S();
    const near = s.destination || Object.values(s.hotels)[0] || null;
    if (b.fdep !== undefined || b.farr !== undefined) b.flight = { ...b.flight, dep: b.fdep ?? b.flight?.dep, arr: b.farr ?? b.flight?.arr };
    if (b.kind === 'flight') {
      const f = { id: U.id(8), no: b.flight?.no || '', airline: b.flight?.airline || '', from: b.flight?.from || '', to: b.flight?.to || '', fromName: b.flight?.fromName || '', toName: b.flight?.toName || '', dep: b.flight?.dep || '', arr: b.flight?.arr || '', confirmation: b.confirmation || '', fromMail: true };
      const ok = await placeFlight(f, null);
      if (ok && b.price) addExpense('flight_' + f.id, `항공 · ${f.no}`, b.price, '교통', (f.dep || '').slice(0, 10));
      return ok;
    }
    const r = await locate([b.name, b.address].filter(Boolean).join(' '), near) || await locate(b.name, near) || (b.address ? await locate(b.address, near) : null);
    if (!r) return false;
    if (b.kind === 'hotel') {
      const h = { id: U.id(8), name: b.name || r.name, address: b.address || r.address || '', lat: r.lat, lng: r.lng, placeId: r.placeId || '', checkIn: b.date || '', checkOut: b.endDate || '', price: Number(b.price) || 0, memo: b.confirmation ? '예약번호 ' + b.confirmation : '', confirmation: b.confirmation || '', payer: meId() || '', fromMail: true };
      const up = { ['hotels/' + h.id]: h };
      if (!S().startDate && h.checkIn) up.startDate = h.checkIn;
      if (!S().endDate && h.checkOut) up.endDate = h.checkOut;
      Store.patch(up);
      if (h.price) addExpense('hotel_' + h.id, '숙박 · ' + h.name, h.price, '숙소', h.checkIn, 'hotel:' + h.id);
      if (!ui.foodBase) ui.foodBase = h.id;
      return true;
    }
    const kind = b.kind === 'food' ? 'food' : 'spot';
    const p = { id: U.id(8), kind, name: b.name || r.name, address: b.address || r.address || '', lat: r.lat, lng: r.lng, placeId: r.placeId || '', types: (r.types || []).slice(0, 6), addedBy: meId() || '', createdAt: Date.now(), mustGo: true,
      booking: { date: b.date || '', time: b.time || '', confirmation: b.confirmation || '', durationMin: kind === 'food' ? 75 : 120 } };
    if (kind === 'food') { const c = FOOD.classify(p.name, p.types); p.foodMain = c.main; p.foodSub = c.sub; }
    else p.durationMin = 120;
    if (meId()) p.votes = { [meId()]: 1 };
    Store.set('places/' + p.id, p);
    if (b.price) addExpense('book_' + p.id, (kind === 'food' ? '식당 · ' : '입장 · ') + p.name, b.price, kind === 'food' ? '식비' : '입장료', b.date);
    return true;
  }
  function addExpense(id, title, amount, category, date, ref) {
    const old = S().expenses[id] || {};
    Store.set('expenses/' + id, { ...old, id, ref: ref || '', title, amount: Number(amount) || 0, category, payer: old.payer || meId() || '', split: old.split || [], date: date || '', createdAt: old.createdAt || Date.now() });
  }
  // 항공편: 공항 위치 찾고, 여행지 도착편/출발편 판단
  async function placeFlight(f, dir) {
    const s = S();
    const dest = s.destination || Object.values(s.hotels)[0] || null;
    const ap = async (code, name) => {
      const q = (name || '') + ' ' + (code ? code + ' airport' : '');
      let r = await locate(q.trim(), dest);
      if (!r && code) r = await locate(code + ' 공항', dest);
      return r ? { name: r.name, lat: r.lat, lng: r.lng, placeId: r.placeId || '', airport: true } : null;
    };
    const [aFrom, aTo] = await Promise.all([f.from || f.fromName ? ap(f.from, f.fromName) : null, f.to || f.toName ? ap(f.to, f.toName) : null]);
    if (!dir) {
      if (dest && aTo && U.dist(dest, aTo) < 150) dir = 'in';
      else if (dest && aFrom && U.dist(dest, aFrom) < 150) dir = 'out';
      else if (s.startDate && (f.arr || f.dep)) dir = ((f.arr || f.dep).slice(0, 10) <= s.startDate) ? 'in' : 'out';
      else dir = Object.values(s.flights).some(x => x.dir === 'in') ? 'out' : 'in';
    }
    f.dir = dir;
    f.airport = dir === 'in' ? aTo : aFrom;
    if (!f.airport) return false;
    f.airport.name = f.airport.name.includes('공항') || /airport/i.test(f.airport.name) ? f.airport.name : f.airport.name + ' 공항';
    const up = { ['flights/' + f.id]: f };
    if (dir === 'in' && f.arr && (!s.startDate || f.arr.slice(0, 10) < s.startDate)) up.startDate = f.arr.slice(0, 10);
    if (dir === 'out' && f.dep && (!s.endDate || f.dep.slice(0, 10) > s.endDate)) up.endDate = f.dep.slice(0, 10);
    if (!s.destination && dir === 'in') up.destination = { name: f.toName || f.airport.name, lat: f.airport.lat, lng: f.airport.lng, address: '' };
    Store.patch(up);
    return true;
  }
  function flightModal(f, isNew) {
    showModal(`<h2>✈️ 항공편 ${isNew ? '추가' : '편집'}</h2>
      <div class="row"><div class="grow"><label class="f">편명</label><input type="text" id="f_no" value="${esc(f.no || '')}" placeholder="KE723"></div>
      <div class="grow"><label class="f">예약번호</label><input type="text" id="f_conf" value="${esc(f.confirmation || '')}"></div></div>
      <div class="row"><div class="grow"><label class="f">출발 공항 코드</label><input type="text" id="f_from" value="${esc(f.from || '')}" placeholder="ICN" maxlength="4"></div>
      <div class="grow"><label class="f">도착 공항 코드</label><input type="text" id="f_to" value="${esc(f.to || '')}" placeholder="KIX" maxlength="4"></div></div>
      <label class="f">출발 시각 (현지)</label><input type="datetime-local" id="f_dep" value="${esc(f.dep || '')}">
      <label class="f">도착 시각 (현지)</label><input type="datetime-local" id="f_arr" value="${esc(f.arr || '')}">
      <label class="f">이 비행기는</label><select id="f_dir"><option value="auto">자동 판단</option><option value="in" ${f.dir === 'in' ? 'selected' : ''}>여행지에 도착하는 편 (첫날 공항에서 시작)</option><option value="out" ${f.dir === 'out' ? 'selected' : ''}>여행지에서 떠나는 편 (마지막 날 공항에서 끝)</option></select>
      <div class="actions">${isNew ? '' : `<button class="btn bad" data-action="delFlight" data-id="${f.id}">삭제</button>`}<button class="btn" data-action="closeModal">취소</button><button class="btn pri" id="f_save" data-action="saveFlight" data-id="${f.id}">저장</button></div>`);
  }

  // ---------- 탭 8: 소셜 여행 ----------
  const SOC_TYPES = { companion: { label: '동행 구해요', icon: '🧑‍🤝‍🧑', color: '#16a34a', hint: '같은 날 같은 곳을 함께 다닐 사람을 찾아요' }, raid: { label: '레이드 모집', icon: '⚔️', color: '#ea580c', hint: '정한 시간·장소에서 만나 같이 가요 (야경 투어, 등산, 줄서기 등)' }, group: { label: '단체 모집', icon: '🎟️', color: '#7c3aed', hint: '단체 할인 인원을 실시간으로 모아요 (박물관·공연·투어)' } };
  const leftText = ms => { if (ms <= 0) return '마감'; const h = Math.floor(ms / 36e5), m = Math.floor(ms % 36e5 / 6e4); return h >= 48 ? `${Math.floor(h / 24)}일 남음` : h ? `${h}시간 ${m}분 남음` : `${m}분 남음`; };
  function socialText(p) {
    const t = SOC_TYPES[p.type] || SOC_TYPES.companion;
    let s = `${t.icon} [${t.label}] ${p.title}\n📍 ${p.place?.name || ''} · ${p.date || ''} ${p.time || ''}`;
    if (p.type === 'group') s += `\n👥 ${Social.count(p)}/${p.min}명 모이면 1인 ${U.money(p.groupPrice || 0, p.currency || 'KRW')} (정가 ${U.money(p.price || 0, p.currency || 'KRW')})`;
    else s += `\n👥 ${Social.count(p)}${p.max ? '/' + p.max : ''}명 참여 중`;
    if (p.deadline) s += `\n⏰ ${new Date(p.deadline).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} 마감`;
    return s;
  }
  function tabSocial() {
    const c = Store.cfg();
    if (!c.firebaseDbUrl) return `<div class="card"><h2>🌏 소셜 여행</h2><p class="hint">소셜 여행은 모든 사람이 함께 보는 게시판이라 Firebase 주소가 필요해요. ⚙️ 설정을 확인해 주세요.</p></div>`;
    Social.start();
    const now = Date.now();
    const s = S();
    const all = Object.values(Social.posts || {}).filter(p => p && p.id);
    const f = ui.socFilter || 'all';
    let list = all.filter(p => f === 'all' || (f === 'mine' ? (p.owner === Social.uid() || p.members?.[Social.uid()]) : p.type === f));
    if (!ui.socShowOld) list = list.filter(p => Social.isOpen(p) || p.owner === Social.uid() || p.members?.[Social.uid()]);
    const dest = s.destination;
    list.sort((a, b) => {
      const da = dest && a.place?.lat ? U.dist(dest, a.place) : 9e9, db = dest && b.place?.lat ? U.dist(dest, b.place) : 9e9;
      return (Social.isOpen(b) - Social.isOpen(a)) || ((da < 80) === (db < 80) ? 0 : da < 80 ? -1 : 1) || (a.date || '').localeCompare(b.date || '');
    });
    const noAuth = !c.firebaseApiKey;
    return `
    <div class="card"><h2>🌏 소셜 여행 <span class="badge">가족이 아닌 여행자와 함께</span></h2>
      <p class="hint">${dest ? `📍 ${esc(dest.name)} 근처 글이 먼저 보여요. ` : ''}글은 이 앱을 쓰는 모든 사람에게 보여요. 연락처는 카카오 오픈채팅 링크처럼 공개해도 되는 것만 적어 주세요.</p>
      ${noAuth ? '<div class="card" style="background:#fffbeb">글쓰기·참여는 관리자가 ⚙️ 설정에 Firebase 웹 API 키를 넣어야 돼요. 지금은 보기만 할 수 있어요.</div>' : ''}
      <div class="row">${Object.entries(SOC_TYPES).map(([k, t]) => `<button class="btn grow" data-action="socNew" data-type="${k}" ${noAuth ? 'disabled' : ''}>${t.icon} ${t.label}</button>`).join('')}</div>
    </div>
    <div class="chips">${[['all', '전체'], ['companion', '동행'], ['raid', '레이드'], ['group', '단체'], ['mine', '내가 쓴·참여한']].map(([k, l]) => `<button class="chip ${f === k ? 'on' : ''}" data-action="socFilter" data-f="${k}">${l}</button>`).join('')}
      <label class="small muted" style="margin-left:auto"><input type="checkbox" style="width:auto" ${ui.socShowOld ? 'checked' : ''} id="socOld"> 마감 포함</label></div>
    ${list.length ? list.map(p => socialCard(p, now)).join('') : `<div class="card"><p class="hint">아직 모집 글이 없어요. 첫 글을 올려 보세요!</p></div>`}`;
  }
  function socialCard(p, now) {
    const t = SOC_TYPES[p.type] || SOC_TYPES.companion;
    const cnt = Social.count(p), open = Social.isOpen(p), mine = p.owner === Social.uid(), joined = p.members?.[Social.uid()];
    const isGroup = p.type === 'group';
    const goal = isGroup ? (p.min || 1) : (p.max || 0);
    const pct = goal ? Math.min(100, Math.round(cnt / goal * 100)) : 0;
    const expanded = ui.socOpen === p.id;
    const cr = p.currency || 'KRW';
    const save = isGroup && p.price && p.groupPrice ? p.price - p.groupPrice : 0;
    return `<div class="card soc ${open ? '' : 'closed'}" id="soc_${p.id}" style="border-left:4px solid ${t.color}">
      <div class="row" style="align-items:flex-start"><div class="grow" data-action="socOpen" data-id="${p.id}" style="cursor:pointer">
        <div><span class="badge" style="background:${t.color};color:#fff">${t.icon} ${t.label}</span>${open ? (p.deadline ? `<span class="badge warn">⏰ ${leftText(p.deadline - now)}</span>` : '') : '<span class="badge">마감</span>'}${mine ? '<span class="badge pri">내 글</span>' : ''}${joined && !mine ? '<span class="badge ok">참여 중</span>' : ''}</div>
        <b>${esc(p.title)}</b>
        <div class="small muted">📍 ${esc(p.place?.name || '')} · 📅 ${esc(p.date || '')} ${esc(p.time || '')}${p.city ? ' · ' + esc(p.city) : ''}</div></div>
        <div style="text-align:right"><b style="font-size:20px">${cnt}</b><span class="muted">${goal ? '/' + goal : ''}명</span></div></div>
      ${goal ? `<div style="background:#eef2f7;border-radius:4px;margin-top:6px"><div class="bar" style="width:${pct}%;background:${isGroup && cnt >= goal ? '#16a34a' : t.color}"></div></div>` : ''}
      ${isGroup ? `<div class="small mt">${cnt >= goal ? `✅ <b>단체 성립!</b> 1인 ${U.money(p.groupPrice || 0, cr)}` : `<b>${goal - cnt}명</b> 더 모이면 단체 요금 1인 ${U.money(p.groupPrice || 0, cr)}`}${save ? ` <span class="badge ok">1인 ${U.money(save, cr)} 절약</span>` : ''} <span class="muted">(정가 ${U.money(p.price || 0, cr)}${p.max ? ` · 최대 ${p.max}명` : ''})</span></div>` : ''}
      ${expanded ? `<div class="mt">
        ${p.meet ? `<div class="small">🤝 만나는 곳: ${esc(p.meet)}</div>` : ''}
        ${p.desc ? `<p class="small" style="white-space:pre-wrap">${esc(p.desc)}</p>` : ''}
        ${p.contact ? `<div class="small">📞 연락: ${/^https?:\/\//.test(p.contact) ? `<a href="${esc(p.contact)}" target="_blank" rel="noopener">${esc(p.contact)}</a>` : esc(p.contact)}</div>` : ''}
        <div class="small muted mt">참여자: ${Object.values(p.members || {}).map(m => esc(m.name) + (m.count > 1 ? ` +${m.count - 1}` : '')).join(', ') || '없음'} · 글쓴이 ${esc(p.ownerName || '')}</div>
        ${open && !joined ? `<div class="row mt"><input class="grow" type="text" id="sj_name_${p.id}" placeholder="닉네임" value="${esc(localStorage.getItem('tp_nick') || me()?.name || '')}" maxlength="12"><select id="sj_cnt_${p.id}" style="width:auto">${[1, 2, 3, 4, 5, 6].map(n => `<option value="${n}">${n}명</option>`).join('')}</select><button class="btn pri" data-action="socJoin" data-id="${p.id}">참여하기</button></div>` : ''}
        <div class="row mt">
          ${joined && !mine ? `<button class="btn sm" data-action="socLeave" data-id="${p.id}">참여 취소</button>` : ''}
          <button class="btn sm" data-action="socShare" data-id="${p.id}">📣 알리기</button>
          <button class="btn sm" data-action="socToPlan" data-id="${p.id}">📅 내 일정에 넣기</button>
          ${p.place?.lat ? `<a class="btn sm" href="${U.gmapsLink(p.place)}" target="_blank" rel="noopener">구글맵</a>` : ''}
          ${mine ? `<button class="btn sm" data-action="socEdit" data-id="${p.id}">편집</button><button class="btn sm" data-action="socClose" data-id="${p.id}">${p.closed ? '다시 열기' : '마감하기'}</button><button class="btn sm bad" data-action="socDel" data-id="${p.id}">삭제</button>` : ''}
        </div></div>` : `<div class="small muted mt" data-action="socOpen" data-id="${p.id}" style="cursor:pointer">자세히 보기 · 참여하기 ›</div>`}
    </div>`;
  }
  function readSocialForm() {
    const v = id => ($('#' + id)?.value || '').trim();
    const dl = v('soc_deadline');
    return {
      type: $('#soc_type')?.value || 'companion', title: v('soc_title'), placeName: v('soc_place'), city: v('soc_city'), date: v('soc_date'), time: v('soc_time'), meet: v('soc_meet'),
      max: +v('soc_max') || 0, min: +v('soc_min') || 0, price: +v('soc_price') || 0, groupPrice: +v('soc_gprice') || 0, currency: v('soc_cur') || cur(),
      deadline: dl ? new Date(dl).getTime() : 0, contact: v('soc_contact'), desc: v('soc_desc'), ownerName: v('soc_owner'), myCount: +v('soc_mycnt') || 1
    };
  }
  function socialModal(p) {
    const t = p.type || 'companion', isGroup = t === 'group', s = S();
    const editing = !!p.id && !!p.owner;
    const dl = p.deadline ? new Date(p.deadline - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : '';
    showModal(`<h2>${editing ? '모집 글 고치기' : '모집 글 쓰기'}</h2>
      <input type="hidden" id="soc_type" value="${t}">
      <div class="chips">${Object.entries(SOC_TYPES).map(([k, x]) => `<button class="chip ${k === t ? 'on' : ''}" data-action="socType" data-type="${k}">${x.icon} ${x.label}</button>`).join('')}</div>
      <p class="hint">${SOC_TYPES[t].hint}</p>
      <label class="f">제목</label><input type="text" id="soc_title" maxlength="60" value="${esc(p.title || '')}" placeholder="${isGroup ? '루브르 박물관 단체 입장 같이해요' : t === 'raid' ? '토요일 저녁 몽마르트 야경 같이 가요' : '12/20 교토 하루 동행 구해요'}">
      <label class="f">장소 (지도에서 찾아요)</label><input type="text" id="soc_place" value="${esc(p.place?.name || p.placeName || '')}" placeholder="예: 루브르 박물관">
      <div class="row"><div class="grow"><label class="f">날짜</label><input type="date" id="soc_date" value="${esc(p.date || s.startDate || '')}"></div><div class="grow"><label class="f">시간</label><input type="time" id="soc_time" value="${esc(p.time || '')}"></div></div>
      <label class="f">만나는 곳 (자세히)</label><input type="text" id="soc_meet" value="${esc(p.meet || '')}" placeholder="예: 피라미드 입구 앞 분수">
      ${isGroup ? `<div class="row"><div class="grow"><label class="f">단체 최소 인원</label><input type="number" id="soc_min" min="2" value="${esc(p.min || 10)}"></div><div class="grow"><label class="f">최대 인원</label><input type="number" id="soc_max" min="0" value="${esc(p.max || '')}" placeholder="제한 없음"></div></div>
      <div class="row"><div class="grow"><label class="f">1인 정가</label><input type="number" id="soc_price" value="${esc(p.price || '')}"></div><div class="grow"><label class="f">1인 단체가</label><input type="number" id="soc_gprice" value="${esc(p.groupPrice || '')}"></div><div style="width:90px"><label class="f">통화</label><select id="soc_cur">${['KRW', 'EUR', 'USD', 'JPY', 'GBP', 'CNY', 'TWD', 'THB', 'VND'].map(c => `<option ${c === (p.currency || cur()) ? 'selected' : ''}>${c}</option>`).join('')}</select></div></div>`
      : `<label class="f">최대 인원 (나 포함)</label><input type="number" id="soc_max" min="2" value="${esc(p.max || 4)}">`}
      <label class="f">모집 마감</label><input type="datetime-local" id="soc_deadline" value="${esc(dl)}">
      <label class="f">연락 방법 (오픈채팅 링크 등, 공개돼요)</label><input type="text" id="soc_contact" value="${esc(p.contact || '')}" placeholder="https://open.kakao.com/o/...">
      <label class="f">소개</label><textarea id="soc_desc" rows="3" maxlength="500">${esc(p.desc || '')}</textarea>
      <div class="row"><div class="grow"><label class="f">내 닉네임</label><input type="text" id="soc_owner" maxlength="12" value="${esc(p.ownerName || localStorage.getItem('tp_nick') || me()?.name || '')}"></div>
      ${editing ? '' : `<div style="width:110px"><label class="f">우리 일행</label><select id="soc_mycnt">${[1, 2, 3, 4, 5, 6].map(n => `<option value="${n}">${n}명</option>`).join('')}</select></div>`}</div>
      <input type="hidden" id="soc_city" value="${esc(p.city || s.destination?.name || '')}">
      <div class="actions"><button class="btn" data-action="closeModal">취소</button><button class="btn pri" id="soc_save" data-action="socSave" data-id="${editing ? p.id : ''}">${editing ? '저장' : '올리기'}</button></div>`);
  }

  function memberModal(m, self) {
    const color = m.color || U.COLORS[members().length % U.COLORS.length];
    showModal(`<h2>${self ? '여행에 참여하기' : m.id ? '구성원 편집' : '구성원 추가'}</h2>
      <label class="f">이름 (예: 아빠, 엄마, 지우)</label><input type="text" id="m_name" value="${esc(m.name || '')}" maxlength="12">
      <label class="f">이모지 (선택)</label><input type="text" id="m_emoji" value="${esc(m.emoji || '')}" maxlength="2" placeholder="🐻">
      <label class="f">색깔</label><div class="colors" id="m_colors">${U.COLORS.map(c => `<button style="background:${c}" class="${c === color ? 'on' : ''}" data-c="${c}" data-action="pickColor"></button>`).join('')}</div>
      <label class="f">여행 날짜가 다르면 (비우면 전체 일정)</label>
      <div class="row"><input class="grow" type="date" id="m_start" value="${esc(m.startDate || '')}"><input class="grow" type="date" id="m_end" value="${esc(m.endDate || '')}"></div>
      <div class="actions">${m.id && !self ? `<button class="btn bad" data-action="delMember" data-id="${m.id}">빼기</button>` : ''}
      ${self && members().length ? '' : ''}<button class="btn pri" data-action="saveMember" data-id="${m.id || ''}" data-self="${self ? 1 : ''}">${self ? '참여하기' : '저장'}</button></div>`);
    if (self) $('#modal').dataset.lock = '1';
    if (!self) $('#modal').insertAdjacentHTML('beforeend', '');
    setTimeout(() => $('#m_name')?.focus(), 50);
  }

  // ---------- 이벤트 연결 ----------
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    if (el.tagName === 'A' && !el.getAttribute('target')) e.preventDefault();
    const fn = A[el.dataset.action];
    if (el.dataset.pid) { ui.planId = el.dataset.pid; ui.dayIdx = +el.dataset.di || 0; }
    if (fn) { e.preventDefault(); fn({ ...el.dataset }, el, e); }
  });
  document.addEventListener('click', e => { if (!e.target.closest('#gsearch')) { const b = $('#gresults'); if (b) b.hidden = true; } });
  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.dataset?.enter) { e.preventDefault(); A[e.target.dataset.enter]({ ...e.target.dataset }); }
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.set) {
      const path = t.dataset.set;
      let v = t.value;
      if (path === 'name' && !v.trim()) return;
      const up = { [path]: v };
      if (path === 'startDate' && (!S().endDate || S().endDate < v)) up.endDate = v;
      Store.patch(up);
    } else if (t.dataset.catfor) {
      Store.patch({ [`places/${t.dataset.catfor}/foodMain`]: t.value, [`places/${t.dataset.catfor}/foodSub`]: '' });
    } else if (t.dataset.subfor) {
      Store.set(`places/${t.dataset.subfor}/foodSub`, t.value);
    } else if (t.dataset.moveday) {
      const from = +t.dataset.moveday, to = +t.value;
      if (isNaN(to) || t.value === '') return;
      if (t.dataset.pid) { ui.planId = t.dataset.pid; ui.dayIdx = +t.dataset.di || 0; ui.rOpen[t.dataset.pid + '_' + to] = true; }
      planEdit(p => { const [it] = p.days[ui.dayIdx].items.splice(from, 1); p.days[to].items.push(it); });
      toast(`${to + 1}일차로 옮겼어요`);
    } else if (t.dataset.manualopt) {
      ui.manualOpt = t.checked;
    } else if (t.dataset.daystart) {
      planEdit(p => { p.days[+t.dataset.daystart].startTime = t.value; });
    } else if (t.id === 'planSel') { ui.planId = t.value; ui.dayIdx = 0; render(); }
    else if (t.id === 'foodRadius') ui.foodRadius = +t.value;
    else if (t.dataset.tabelog !== undefined) {
      const v = t.value.trim() === '' ? null : Math.round(Number(t.value) * 100) / 100;
      if (v !== null && !(v >= 1 && v <= 5)) { toast('타베로그 점수는 1~5 사이예요'); return; }
      Store.set('tabelog/' + t.dataset.tabelog, v);
      if (v !== null && v < ui.minTabelog) toast(`타베로그 ${v}점이라 기준(${ui.minTabelog}) 미만으로 숨겼어요`);
    }
    else if (t.id === 'socOld') { ui.socShowOld = t.checked; render(); }
  });
  Social.onChange(() => { if (ui.tab === 'social' && !document.querySelector('#modalBack:not([hidden])') && !(document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && document.activeElement.closest('#panel'))) render(); });
  setInterval(() => { if (ui.tab === 'social' && document.querySelector('#modalBack[hidden]') && !(document.activeElement && document.activeElement.closest && document.activeElement.closest('#panel input,#panel select'))) render(); }, 60000);
  Store.onChange((s, what) => { if (what === 'status') $('#syncBadge').textContent = Store.status; else render(); });

  // ---------- 시작 ----------
  async function boot() {
    const h = new URLSearchParams(location.hash.slice(1));
    let id = h.get('trip');
    const imp = h.get('import');
    const soc = h.get('social');
    if (soc) { ui.tab = 'social'; ui.socOpen = soc; }
    if (!id) {
      const list = Object.entries(Store.trips()).sort((a, b) => b[1].updatedAt - a[1].updatedAt);
      id = list[0]?.[0] || U.id(10);
    }
    history.replaceState(null, '', '#trip=' + id);
    await MapView.init($('#map'), null);
    await Store.open(id);
    if (Store.deletedTrip) { toast('이 여행은 만든 사람이 삭제했어요', 3500); location.hash = 'trip=' + U.id(10); setTimeout(() => location.reload(), 1500); return; }
    if (imp) {
      try { Store.mergeIn(await U.jsonFromB64url(imp)); toast('받은 여행 내용을 합쳤어요'); }
      catch (e) { console.warn(e); toast('링크 내용을 읽지 못했어요'); }
    }
    const s = S();
    if (s.destination) MapView.setCenter(s.destination, 12);
    render();
    if (soc) return; // 모집 링크로 온 사람은 가족 여행 참여 창을 띄우지 않음
    if (!me()) {
      if (!members().length) memberModal({}, true);
      else A.whoami();
    }
  }
  window.addEventListener('hashchange', () => {
    const id = new URLSearchParams(location.hash.slice(1)).get('trip');
    if (id && id !== Store.tripId) location.reload();
  });
  window.__app = { ui, A, render };
  boot();
})();
