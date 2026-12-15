// 화면 & 동작
(() => {
  const $ = s => document.querySelector(s);
  const esc = U.esc;
  const ui = {
    tab: localStorage.getItem('tp_tab') || 'trip',
    q: {}, results: {}, busy: {},
    foodBase: null, foodRadius: 900, foodResults: [], foodFilter: 'all',
    wishFilter: 'all', planId: null, dayIdx: 0, memberFilter: 'all',
    pace: 0, startTime: '09:30', lastFit: '', pendingRender: false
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
    const tripsList = Object.entries(Store.trips()).filter(([id]) => id !== Store.tripId);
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
    <div class="card"><h2>내 여행 목록</h2>
      ${tripsList.length ? tripsList.map(([id, t]) => `<div class="member-row"><div class="grow">${esc(t.name || id)}</div><button class="btn sm" data-action="openTrip" data-id="${id}">열기</button></div>`).join('') : '<p class="hint">다른 여행이 없어요.</p>'}
      <button class="btn mt" data-action="newTrip">+ 새 여행 만들기</button>
    </div>`;
  }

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
      <label class="f">숙박비 합계 (${cur()}) — 비용 탭에 자동으로 들어가요</label><input type="number" id="h_price" inputmode="decimal" value="${esc(h.price || '')}">
      <label class="f">결제한 사람</label><select id="h_payer">${members().map(m => `<option value="${m.id}" ${m.id === (h.payer || meId()) ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>
      <label class="f">메모 (예약번호, 조식 포함 등)</label><input type="text" id="h_memo" value="${esc(h.memo || '')}">
      <div class="actions"><button class="btn" data-action="closeModal">취소</button><button class="btn pri" data-action="saveHotel" data-id="${h.id}" data-new="${isNew ? 1 : ''}">저장</button></div>`);
    ui.editingHotel = h;
  }

  // ---------- 탭 3: 맛집 ----------
  function tabFood() {
    const hs = Object.values(S().hotels);
    if (!ui.foodBase && hs[0]) ui.foodBase = hs[0].id;
    const base = S().hotels[ui.foodBase];
    const cands = placesOf('food');
    const groups = FOOD.group(cands);
    const existing = new Set(cands.map(p => p.placeId));
    const res = ui.foodResults.filter(r => ui.foodFilter === 'all' || r.foodMain === ui.foodFilter);
    const mainsInRes = [...new Set(ui.foodResults.map(r => r.foodMain))];
    return `<h2>🍽️ 맛집 후보</h2>
    <p class="hint">숙소 근처 식당을 추천받아 후보에 담고, 가족끼리 👍 투표하세요. 같은 종류(예: 스시집 2곳)를 고르면 자동으로 묶여요.</p>
    <div class="card"><b>숙소 근처 추천</b>
      ${hs.length ? `<div class="chips">${hs.map(h => `<button class="chip ${h.id === ui.foodBase ? 'on' : ''}" data-action="foodBase" data-id="${h.id}">🏨 ${esc(h.name)}</button>`).join('')}</div>
      <div class="row"><select class="grow" id="foodRadius">${[[500, '걸어서 5분 (500m)'], [900, '걸어서 10분 (900m)'], [1500, '1.5km'], [3000, '3km']].map(([v, t]) => `<option value="${v}" ${v == ui.foodRadius ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <button class="btn pri" data-action="findFood" ${base ? '' : 'disabled'}>${ui.busy.food ? '찾는 중…' : '근처 맛집 찾기'}</button></div>` : '<p class="hint">먼저 <a href="#" data-action="tab" data-tab="hotel">숙소</a>를 정하면 근처 식당을 추천해 드려요.</p>'}
      ${ui.foodResults.length ? `<div class="chips mt"><button class="chip ${ui.foodFilter === 'all' ? 'on' : ''}" data-action="foodFilter" data-v="all">전체 ${ui.foodResults.length}</button>
        ${mainsInRes.map(m => `<button class="chip ${ui.foodFilter === m ? 'on' : ''}" data-action="foodFilter" data-v="${m}">${FOOD.MAINS[m].icon} ${FOOD.MAINS[m].label}</button>`).join('')}</div>
        <div class="results list">${res.map(r => `<div class="item"><div class="body"><div class="name">${esc(r.name)}</div>
          <div class="meta"><span class="badge">${FOOD.MAINS[r.foodMain].icon} ${FOOD.MAINS[r.foodMain].label}${r.foodSub ? ' · ' + esc(r.foodSub) : ''}</span> ${r.dist ? Math.round(r.dist * 1000) + 'm' : ''} ${r.rating ? '⭐' + r.rating : ''}</div></div>
          ${existing.has(r.placeId) ? '<span class="badge ok">담음</span>' : `<button class="btn sm pri" data-action="addFood" data-i="${ui.foodResults.indexOf(r)}">+ 후보</button>`}</div>`).join('')}</div>` : ''}
    </div>
    <div class="card"><b>직접 검색해서 추가</b>${searchBox('food', '식당 이름 검색')}</div>
    <h3>후보 ${cands.length}곳</h3>
    ${groups.length ? groups.map(g => `<div class="group-title">${g.icon} ${esc(g.label)} <span class="badge">${g.items.length}</span> ${g.parent ? `<span class="small muted">${esc(g.parent)}</span>` : ''}</div>
      <div class="list">${g.items.sort((a, b) => Planner.score(b, S()) - Planner.score(a, S())).map(p => foodItem(p)).join('')}</div>`).join('') : '<div class="empty">아직 후보가 없어요.</div>'}`;
  }
  function foodItem(p) {
    const by = mem(p.addedBy);
    return `<div class="item"><div class="body"><div class="name">${esc(p.name)}</div>
      <div class="meta">${by ? dot(by, true) + ' ' + esc(by.name) + ' 추천' : ''} ${p.memo ? '· ' + esc(p.memo) : ''}</div>
      <div class="tools"><select class="btn sm" data-catfor="${p.id}">${Object.entries(FOOD.MAINS).map(([k, m]) => `<option value="${k}" ${k === p.foodMain ? 'selected' : ''}>${m.icon} ${m.label}</option>`).join('')}</select>
      <select class="btn sm" data-subfor="${p.id}"><option value="">세부 종류 없음</option>${FOOD.subsOf(p.foodMain).map(s => `<option ${s === p.foodSub ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
      ${placeLinks(p)}<button class="btn sm" data-action="editPlace" data-id="${p.id}">메모</button><button class="btn sm bad" data-action="delPlace" data-id="${p.id}">삭제</button></div></div>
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
    <div class="list">${ps.length ? ps.map(p => {
      const by = mem(p.addedBy);
      return `<div class="item"><div class="body"><div class="name">${p.mustGo ? '⭐ ' : ''}${esc(p.name)}</div>
        <div class="meta">${by ? dot(by, true) + ' ' + esc(by.name) : ''} · 머무는 시간 ${p.durationMin || 90}분 ${p.memo ? '· ' + esc(p.memo) : ''}</div>
        <div class="tools"><button class="btn sm ${p.mustGo ? 'on' : ''}" data-action="must" data-id="${p.id}">⭐ 꼭 가기</button>
        <button class="btn sm" data-action="editPlace" data-id="${p.id}">메모·시간</button>${placeLinks(p)}
        <button class="btn sm bad" data-action="delPlace" data-id="${p.id}">삭제</button></div></div>${voteBox(p)}</div>`;
    }).join('') : '<div class="empty">아직 장소가 없어요. 위에서 검색해서 추가하세요.</div>'}</div>`;
  }

  // ---------- 탭 5: 추천 루트 ----------
  function tabRoute() {
    const s = S();
    const plans = Object.values(s.plans).sort((a, b) => (b.id === s.finalPlanId) - (a.id === s.finalPlanId) || Object.keys(b.votes || {}).length - Object.keys(a.votes || {}).length || b.createdAt - a.createdAt);
    const ready = placesOf('spot').length;
    return `<h2>🧭 추천 루트</h2>
    <p class="hint">투표 점수와 위치를 보고 날짜별 동선을 자동으로 짜요. 가까운 곳끼리 같은 날로 묶고, 숙소에서 출발해 돌아오는 순서로 정렬한 뒤, 동선 근처 맛집을 점심·카페·저녁에 넣어요. 3가지 안을 만들어 가족 투표로 고르세요.</p>
    <div class="card">
      <div class="row"><div class="grow"><label class="f">하루 장소 수</label><select id="pace"><option value="0">안마다 다르게 (기본)</option>${[2, 3, 4, 5, 6].map(n => `<option value="${n}" ${ui.pace == n ? 'selected' : ''}>${n}곳</option>`).join('')}</select></div>
      <div class="grow"><label class="f">매일 출발 시각</label><input type="time" id="startTime" value="${esc(ui.startTime)}"></div></div>
      <button class="btn pri wide mt" data-action="generate" ${ready ? '' : 'disabled'}>✨ 추천 루트 3가지 만들기</button>
      ${ready ? '' : '<p class="hint">먼저 <a href="#" data-action="tab" data-tab="wish">가고 싶은 곳</a>을 넣어 주세요.</p>'}
      ${!s.startDate ? '<p class="hint">⚠️ 여행 날짜가 없어서 3일 일정으로 만들어요.</p>' : ''}
    </div>
    ${plans.map(p => {
      const st = Planner.stats(s, p);
      const vs = Object.keys(p.votes || {});
      const fin = p.id === s.finalPlanId;
      return `<div class="card plan-card ${fin ? 'final' : ''}"><div class="row"><b class="grow">${esc(p.name)} ${fin ? '<span class="badge ok">✅ 확정</span>' : ''} ${p.edited ? '<span class="badge warn">수정됨</span>' : ''}</b></div>
        <div class="small muted">${esc(p.desc || '')}</div>
        <div class="stats"><span>📍 ${st.spots}곳</span><span>🚶 총 ${st.km.toFixed(1)}km</span><span>👍 점수 ${st.sc}</span></div>
        <div class="small">${p.days.map((d, i) => `<div><b style="color:${DAY_COLORS[i % 8]}">${U.dayLabel(d.date, i)}</b> ${d.items.map(it => it.placeId ? esc(s.places[it.placeId]?.name || '?') : esc(it.free)).join(' → ')}</div>`).join('')}</div>
        <div class="row mt"><button class="btn sm ${(p.votes || {})[meId()] ? 'on' : ''}" data-action="votePlan" data-id="${p.id}">👍 이 안이 좋아요 ${vs.length || ''}</button> ${avatars(vs)}</div>
        <div class="tools"><button class="btn sm" data-action="viewPlan" data-id="${p.id}">지도·상세 보기</button>
        <button class="btn sm" data-action="copyPlan" data-id="${p.id}">복사해서 수정</button>
        ${isOwner() ? `<button class="btn sm ${fin ? '' : 'pri'}" data-action="finalize" data-id="${p.id}">${fin ? '확정 취소' : '이 일정으로 확정'}</button>` : ''}
        <button class="btn sm bad" data-action="delPlan" data-id="${p.id}">삭제</button></div></div>`;
    }).join('')}`;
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
    const dayPts = [sch.base, ...sch.rows.filter(r => r.p).map(r => r.p), sch.base].filter(Boolean);
    return `<div class="row"><h2 class="grow">🗓️ ${fin ? '확정 일정' : '일정 (후보)'}</h2>
      <select class="btn sm" id="planSel">${plans.map(p => `<option value="${p.id}" ${p.id === plan.id ? 'selected' : ''}>${p.id === s.finalPlanId ? '✅ ' : ''}${esc(p.name)}</option>`).join('')}</select></div>
    ${fin ? '' : `<p class="hint">후보 일정이에요. 고친 뒤 ${isOwner() ? '<a href="#" data-action="finalize" data-id="' + plan.id + '">이 일정으로 확정</a>하세요.' : '만든 사람이 확정해요.'}</p>`}
    <div class="chips"><span class="small muted">누구 일정:</span><button class="chip ${mf === 'all' ? 'on' : ''}" data-action="memberFilter" data-v="all">모두</button>
      ${members().map(m => `<button class="chip ${mf === m.id ? 'on' : ''}" data-action="memberFilter" data-v="${m.id}">${esc(m.name)}</button>`).join('')}</div>
    <div class="day-tabs">${plan.days.map((d, i) => `<button class="chip ${i === di ? 'on' : ''}" style="${i === di ? `background:${DAY_COLORS[i % 8]};border-color:${DAY_COLORS[i % 8]}` : ''}" data-action="day" data-i="${i}">${U.dayLabel(d.date, i)}</button>`).join('')}</div>
    ${mf !== 'all' && mem(mf) && !presentOn(mem(mf), day.date) ? `<div class="card" style="background:#fef2f2">${esc(mem(mf).name)}님은 이 날 여행에 없어요.</div>` : ''}
    ${absent.length && mf === 'all' ? `<div class="small muted">이 날 없는 사람: ${absent.map(m => esc(m.name)).join(', ')}</div>` : ''}
    <div class="card tl">
      <div class="row"><span class="time">${U.hm(U.parseHm(day.startTime || plan.startTime))}</span><b class="grow">🏨 ${esc(sch.base?.name || '출발')}</b>
        <input type="time" class="btn sm" style="width:110px" data-daystart="${di}" value="${esc(day.startTime || plan.startTime || '09:30')}"></div>
      ${sch.rows.map(r => {
      if (!visible(r)) return '';
      const p = r.p;
      const fm = p && p.kind === 'food' ? FOOD.MAINS[p.foodMain] : null;
      const who = r.it.memberIds.length ? avatars(r.it.memberIds) : '<span class="small muted">모두</span>';
      return `${r.travelKm ? `<div class="move">${U.travelLabel(r.travelKm)}</div>` : ''}
        <div class="item" style="margin:6px 0"><span class="time">${U.hm(r.arrive)}</span><div class="body">
          <div class="name">${r.it.meal ? `<span class="badge warn">${esc(r.it.meal)}</span> ` : ''}${p ? esc(p.name) : esc(r.it.free || '자유')}</div>
          <div class="meta">${fm ? fm.icon + ' ' + fm.label + (p.foodSub ? '·' + esc(p.foodSub) : '') + ' · ' : ''}~${U.hm(r.leave)} (${r.leave - r.arrive}분) · ${who} ${r.it.note ? '· ' + esc(r.it.note) : ''}</div>
          <div class="tools">
            <button class="btn sm" data-action="mv" data-i="${r.i}" data-d="-1" ${r.i === 0 ? 'disabled' : ''}>↑</button>
            <button class="btn sm" data-action="mv" data-i="${r.i}" data-d="1" ${r.i === day.items.length - 1 ? 'disabled' : ''}>↓</button>
            <select class="btn sm" data-moveday="${r.i}"><option value="">다른 날로</option>${plan.days.map((d, j) => j === di ? '' : `<option value="${j}">${U.dayLabel(d.date, j)}</option>`).join('')}</select>
            <button class="btn sm" data-action="itemEdit" data-i="${r.i}">👥 ⏱ 편집</button>
            ${p ? `<button class="btn sm" data-action="itemCost" data-i="${r.i}">💰</button>${placeLinks(p)}` : ''}
            <button class="btn sm bad" data-action="itemDel" data-i="${r.i}">✕</button></div></div></div>`;
    }).join('')}
      ${sch.back ? `<div class="move">${U.travelLabel(sch.back)}</div>` : ''}
      <div class="row"><span class="time">${U.hm(sch.end)}</span><b>🏨 숙소 도착</b> <span class="small muted right">하루 이동 ${sch.km.toFixed(1)}km</span></div>
    </div>
    <div class="row"><button class="btn" data-action="itemAdd">+ 장소 추가</button><button class="btn" data-action="reoptimize">🔀 이 날 순서 최적화</button>
      <a class="btn" target="_blank" rel="noopener" href="${U.gmapsDirLink(dayPts)}">구글맵 길찾기</a></div>
    <div class="row mt"><button class="btn" data-action="shareText">📋 일정 텍스트 복사 (카톡 붙여넣기용)</button></div>`;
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
      ${Object.entries(r.cats).sort((a, b) => b[1] - a[1]).map(([c, v]) => `<div class="mt small">${EXP_CATS[c] || '📦'} ${esc(c)} <span class="right" style="float:right">${U.money(v, cur())}</span><div class="bar" style="width:${v / maxCat * 100}%"></div></div>`).join('')}
    </div>
    <div class="card"><b>1인당 부담</b><div class="sum-grid mt">${members().map(m => `<span class="t">${dot(m, true)} ${esc(m.name)}</span><span>${U.money(r.per[m.id] || 0, cur())}</span>`).join('')}</div>
      <h3>정산하기</h3>${r.tx.length ? r.tx.map(t => `<div>${esc(mem(t.from)?.name)} → ${esc(mem(t.to)?.name)} <b>${U.money(Math.round(t.amt), cur())}</b></div>`).join('') : '<p class="hint">정산할 금액이 없어요.</p>'}
    </div>
    <div class="card"><b>비용 추가</b>${expenseForm({})}</div>
    <div class="list">${xs.map(x => `<div class="item"><div class="body"><div class="name">${EXP_CATS[x.category] || '📦'} ${esc(x.title)}</div>
      <div class="meta">${esc(x.date || '')} · ${esc(mem(x.payer)?.name || '?')} 결제 · ${x.split && x.split.length ? avatars(x.split) + ' 나눔' : '모두 나눔'}</div></div>
      <b>${U.money(x.amount, cur())}</b><button class="btn sm" data-action="editExp" data-id="${x.id}">편집</button></div>`).join('')}</div>`;
  }
  function expenseForm(x, prefix = 'e') {
    const split = x.split && x.split.length ? x.split : members().map(m => m.id);
    return `<div class="row"><input class="grow" type="text" id="${prefix}_title" placeholder="내용 (예: 유니버설 입장권)" value="${esc(x.title || '')}">
      <input style="width:130px" type="number" inputmode="decimal" id="${prefix}_amount" placeholder="금액" value="${esc(x.amount || '')}"></div>
      <div class="row mt"><select class="grow" id="${prefix}_cat">${Object.keys(EXP_CATS).map(c => `<option ${c === (x.category || '기타') ? 'selected' : ''}>${c}</option>`).join('')}</select>
      <select class="grow" id="${prefix}_payer">${members().map(m => `<option value="${m.id}" ${m.id === (x.payer || meId()) ? 'selected' : ''}>${esc(m.name)} 결제</option>`).join('')}</select>
      <input class="grow" type="date" id="${prefix}_date" value="${esc(x.date || S().startDate || '')}"></div>
      <div class="small muted mt">누가 나눠 내나요?</div><div class="chips" id="${prefix}_split">${members().map(m => `<button class="chip ${split.includes(m.id) ? 'on' : ''}" data-action="toggleChip" data-id="${m.id}">${esc(m.name)}</button>`).join('')}</div>
      <div class="row"><button class="btn pri" data-action="saveExp" data-id="${x.id || ''}" data-prefix="${prefix}" data-ref="${esc(x.ref || '')}">${x.id ? '저장' : '추가'}</button>
      ${x.id ? `<button class="btn bad" data-action="delExp" data-id="${x.id}">삭제</button><button class="btn" data-action="closeModal">취소</button>` : ''}</div>`;
  }

  // ---------- 지도 ----------
  function drawMap() {
    const s = S();
    const markers = [], lines = [];
    let fit = [];
    const hotelMk = h => ({ lat: h.lat, lng: h.lng, label: 'H', color: '#0f766e', title: '🏨 ' + h.name, sub: `${h.checkIn || ''} ~ ${h.checkOut || ''}`, place: h, z: 50 });
    const hs = Object.values(s.hotels).filter(h => h.lat);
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
        ui.foodResults.filter(r => ui.foodFilter === 'all' || r.foodMain === ui.foodFilter).forEach(r => { markers.push({ lat: r.lat, lng: r.lng, label: FOOD.MAINS[r.foodMain].icon, color: '#cbd5e1', title: r.name, sub: FOOD.MAINS[r.foodMain].label, place: r }); fit.push(r); });
        placesOf('food').forEach(p => { markers.push({ lat: p.lat, lng: p.lng, label: FOOD.MAINS[p.foodMain]?.icon || '🍴', color: '#ea580c', title: p.name, sub: (p.foodSub || FOOD.MAINS[p.foodMain]?.label) + ' · 점수 ' + Planner.score(p, s), place: p, z: 20 }); fit.push(p); });
        if (ui.results.food) { resMk(ui.results.food); fit = ui.results.food.slice(); }
        break;
      }
      case 'wish':
        hs.forEach(h => markers.push(hotelMk(h)));
        placesOf('spot').forEach(p => { const m = mem(p.addedBy); markers.push({ lat: p.lat, lng: p.lng, label: p.mustGo ? '★' : String(Planner.score(p, s)), color: m?.color || '#2563eb', title: p.name, sub: (m ? m.name + ' 추천 · ' : '') + '점수 ' + Planner.score(p, s), place: p }); fit.push(p); });
        if (ui.results.wish) { resMk(ui.results.wish); fit = ui.results.wish.slice(); }
        if (!fit.length && s.destination) fit.push(s.destination);
        break;
      case 'route': case 'plan': {
        const plan = currentPlan();
        hs.forEach(h => markers.push(hotelMk(h)));
        if (plan) {
          plan.days.forEach((d, i) => {
            if (ui.tab === 'plan' && i !== ui.dayIdx) return;
            const sch = Planner.schedule(s, plan, d, i);
            const pts = [sch.base, ...sch.rows.filter(r => r.p).map(r => r.p), sch.base].filter(Boolean);
            lines.push({ points: pts, color: DAY_COLORS[i % 8] });
            let n = 0;
            sch.rows.forEach(r => {
              if (!r.p) return;
              n++;
              markers.push({ lat: r.p.lat, lng: r.p.lng, label: ui.tab === 'plan' ? String(n) : `${i + 1}`, color: r.p.kind === 'food' ? '#ea580c' : DAY_COLORS[i % 8], title: `${U.dayLabel(d.date, i)} ${U.hm(r.arrive)} ${r.p.name}`, sub: r.it.meal || '', place: r.p, z: 30 });
              fit.push(r.p);
            });
            if (sch.base) fit.push(sch.base);
          });
        }
        break;
      }
      case 'cost':
        hs.forEach(h => { markers.push(hotelMk(h)); fit.push(h); });
        break;
    }
    MapView.draw({ markers, lines });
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
    const f = { trip: tabTrip, hotel: tabHotel, food: tabFood, wish: tabWish, route: tabRoute, plan: tabPlan, cost: tabCost }[ui.tab] || tabTrip;
    $('#panel').innerHTML = f();
    $('#panel').scrollTop = scroll;
    drawMap();
  }
  document.addEventListener('focusout', () => setTimeout(() => { if (ui.pendingRender) render(); }, 50));

  // ---------- 장소 추가 ----------
  function newPlace(r, kind) {
    const exists = Object.values(S().places).find(p => p.placeId && p.placeId === r.placeId && p.kind === kind);
    if (exists) { toast('이미 들어 있어요'); return null; }
    const p = { id: U.id(8), kind, name: r.name, address: r.address || '', lat: r.lat, lng: r.lng, placeId: r.placeId || '', types: (r.types || []).slice(0, 6), addedBy: meId() || '', createdAt: Date.now() };
    if (kind === 'food') { const c = FOOD.classify(r.name, r.types || []); p.foodMain = c.main; p.foodSub = c.sub; }
    if (kind === 'spot') p.durationMin = 90;
    if (meId()) p.votes = { [meId()]: 1 };
    Store.set('places/' + p.id, p);
    return p;
  }

  // ---------- 동작 ----------
  const A = {
    tab(d) { ui.tab = d.tab; localStorage.setItem('tp_tab', ui.tab); $('#panel').scrollTop = 0; render(); setTimeout(() => MapView.invalidate(), 50); },
    closeModal,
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
    reoptimize() {
      planEdit(p => {
        const day = p.days[ui.dayIdx];
        const base = Planner.baseFor(S(), day.date);
        const spots = day.items.filter(it => it.placeId && !it.meal).map(it => ({ ...S().places[it.placeId], _it: it })).filter(x => x.lat);
        const ordered = Planner.orderRoute(base, spots).map(x => x._it);
        const meals = day.items.filter(it => !it.placeId || it.meal);
        const lunch = meals.filter(m => /점심|카페/.test(m.meal || m.free || '')), rest = meals.filter(m => !lunch.includes(m));
        const half = Math.ceil(ordered.length / 2);
        day.items = [...ordered.slice(0, half), ...lunch, ...ordered.slice(half), ...rest];
      });
      toast('이동 거리가 짧은 순서로 바꿨어요');
    },
    itemAdd() {
      const plan = currentPlan();
      const used = new Set(plan.days.flatMap(d => d.items.map(it => it.placeId)));
      const ps = Object.values(S().places).sort((a, b) => used.has(a.id) - used.has(b.id) || Planner.score(b, S()) - Planner.score(a, S()));
      showModal(`<h2>${U.dayLabel(plan.days[ui.dayIdx].date, ui.dayIdx)}에 추가</h2>
        <div class="row"><input class="grow" type="text" id="freeText" placeholder="자유 일정 (예: 호텔 휴식, 쇼핑)"><button class="btn" data-action="addFree">추가</button></div>
        <div class="list mt">${ps.map(p => `<div class="item"><div class="body"><div class="name">${p.kind === 'food' ? FOOD.MAINS[p.foodMain]?.icon || '🍴' : '📍'} ${esc(p.name)}</div>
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
      Store.set('expenses/' + id, { ...old, id, title, amount, category: $(`#${pf}_cat`).value, payer: $(`#${pf}_payer`).value, date: $(`#${pf}_date`).value, split: split.length === members().length ? [] : split, ref: d.ref || old.ref || '', createdAt: old.createdAt || Date.now() });
      toast('저장했어요');
      if (!$('#modalBack').hidden) closeModal(); else render();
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
      const t = (prefix ? prefix + '\n' : '') + ui.shareLink;
      try { await navigator.clipboard.writeText(t); toast('복사했어요'); } catch (e) { prompt('아래 링크를 복사하세요', t); }
    },
    async shareText() {
      const s = S(), plan = currentPlan();
      let t = `📌 ${s.name}${s.destination ? ' · ' + s.destination.name : ''}\n`;
      plan.days.forEach((d, i) => {
        const sch = Planner.schedule(s, plan, d, i);
        t += `\n[${U.dayLabel(d.date, i)}] 🏨 ${sch.base?.name || ''}\n`;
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
        <div class="actions"><button class="btn" data-action="closeModal">취소</button><button class="btn pri" data-action="saveSettings">저장 후 새로고침</button></div>
        <h3>데이터</h3><div class="row"><button class="btn" data-action="exportJson">백업 파일 받기</button><button class="btn" data-action="importJson">백업 불러오기</button>
        ${isOwner() ? '<button class="btn bad" data-action="deleteTrip">이 여행 삭제(이 기기)</button>' : ''}</div>`);
    },
    saveSettings() {
      Store.saveCfg({ googleMapsApiKey: $('#c_g').value.trim(), firebaseDbUrl: $('#c_f').value.trim(), kakaoJsKey: $('#c_k').value.trim() });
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
    deleteTrip() {
      if (!confirm('이 기기에서 이 여행을 지울까요?')) return;
      Store.remove(Store.tripId);
      location.hash = '';
      location.reload();
    },
    openTrip(d) { location.hash = 'trip=' + d.id; location.reload(); },
    newTrip() { location.hash = 'trip=' + U.id(10); location.reload(); }
  };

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
    if (fn) { e.preventDefault(); fn({ ...el.dataset }, el, e); }
  });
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
      planEdit(p => { const [it] = p.days[ui.dayIdx].items.splice(from, 1); p.days[to].items.push(it); });
      toast(`${to + 1}일차로 옮겼어요`);
    } else if (t.dataset.daystart) {
      planEdit(p => { p.days[+t.dataset.daystart].startTime = t.value; });
    } else if (t.id === 'planSel') { ui.planId = t.value; ui.dayIdx = 0; render(); }
    else if (t.id === 'foodRadius') ui.foodRadius = +t.value;
  });
  Store.onChange((s, what) => { if (what === 'status') $('#syncBadge').textContent = Store.status; else render(); });

  // ---------- 시작 ----------
  async function boot() {
    const h = new URLSearchParams(location.hash.slice(1));
    let id = h.get('trip');
    const imp = h.get('import');
    if (!id) {
      const list = Object.entries(Store.trips()).sort((a, b) => b[1].updatedAt - a[1].updatedAt);
      id = list[0]?.[0] || U.id(10);
    }
    history.replaceState(null, '', '#trip=' + id);
    await MapView.init($('#map'), null);
    await Store.open(id);
    if (imp) {
      try { Store.mergeIn(await U.jsonFromB64url(imp)); toast('받은 여행 내용을 합쳤어요'); }
      catch (e) { console.warn(e); toast('링크 내용을 읽지 못했어요'); }
    }
    const s = S();
    if (s.destination) MapView.setCenter(s.destination, 12);
    render();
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
