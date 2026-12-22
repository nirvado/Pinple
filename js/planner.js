// 추천 루트 생성기
// 1) 투표 점수로 장소를 고르고 2) 가까운 장소끼리 날짜별로 묶은 뒤(용량 제한 k-means)
// 3) 숙소에서 출발해 돌아오는 최단 순서로 정렬(최근접 + 2-opt) 4) 점심·카페·저녁을 동선 근처 맛집으로 끼워 넣음
const Planner = (() => {
  const isFood = p => p && p.kind === 'food';
  const isSnack = p => isFood(p) && (p.foodMain === 'coffee' || p.foodMain === 'dessert');

  function score(p, st) {
    let s = 0;
    const votes = p.votes || {};
    for (const v of Object.values(votes)) s += Number(v) || 0;
    if (p.addedBy && votes[p.addedBy] === undefined && st.members[p.addedBy]) s += 1; // 등록한 사람은 기본 찬성
    if (p.mustGo) s += 3;
    return s;
  }

  function days(st) {
    const ds = U.dates(st.startDate, st.endDate);
    return ds.length ? ds : [null, null, null];
  }

  function hotelFor(st, date) {
    const hs = Object.values(st.hotels).filter(h => h.lat);
    if (!hs.length) return null;
    if (!date) return hs[0];
    return hs.find(h => h.checkIn && h.checkOut && h.checkIn <= date && date < h.checkOut)
      || hs.find(h => h.checkOut === date)
      || hs.slice().sort((a, b) => Math.abs(new Date(a.checkIn || 0) - new Date(date)) - Math.abs(new Date(b.checkIn || 0) - new Date(date)))[0];
  }
  function baseFor(st, date) {
    return hotelFor(st, date) || st.destination || null;
  }

  function centroid(pts) {
    if (!pts.length) return null;
    return { lat: pts.reduce((a, p) => a + p.lat, 0) / pts.length, lng: pts.reduce((a, p) => a + p.lng, 0) / pts.length };
  }

  // 용량 제한이 있는 k-means
  function cluster(spots, caps) {
    const k = caps.length;
    if (!spots.length) return caps.map(() => []);
    // 초기 중심: 가장 먼 점 선택 방식
    const centers = [spots[0]];
    while (centers.length < Math.min(k, spots.length)) {
      let best = null, bd = -1;
      for (const s of spots) {
        const d = Math.min(...centers.map(c => U.dist(c, s)));
        if (d > bd) { bd = d; best = s; }
      }
      centers.push(best);
    }
    while (centers.length < k) centers.push(centers[centers.length - 1]);
    let groups = [];
    for (let it = 0; it < 10; it++) {
      groups = caps.map(() => []);
      // 중심에서 확실히 가까운 것부터 배정 (선호 차이가 큰 순)
      const order = spots.map(s => {
        const ds = centers.map(c => U.dist(c, s)).sort((a, b) => a - b);
        return { s, gap: (ds[1] ?? 0) - ds[0] };
      }).sort((a, b) => (b.s._must - a.s._must) || (b.gap - a.gap));
      for (const { s } of order) {
        const ranked = centers.map((c, i) => [i, U.dist(c, s)]).sort((a, b) => a[1] - b[1]);
        const slot = ranked.find(([i]) => groups[i].length < caps[i]);
        if (slot) groups[slot[0]].push(s);
      }
      groups.forEach((g, i) => { const c = centroid(g); if (c) centers[i] = c; });
    }
    return groups;
  }

  // 날짜 사이에서 장소를 옮기거나 맞바꿔 같은 날 장소끼리 더 가깝게
  function refine(gs, caps) {
    const cost = g => { const c = centroid(g); return c ? g.reduce((a, p) => a + U.dist(c, p), 0) : 0; };
    for (let round = 0; round < 6; round++) {
      let changed = false;
      for (let a = 0; a < gs.length; a++) for (let b = 0; b < gs.length; b++) {
        if (a === b) continue;
        for (let i = 0; i < gs[a].length; i++) {
          const before = cost(gs[a]) + cost(gs[b]);
          // 옮기기
          if (gs[b].length < caps[b]) {
            const na = gs[a].filter((_, k) => k !== i), nb = gs[b].concat([gs[a][i]]);
            if (na.length && cost(na) + cost(nb) < before - 0.3) { gs[a] = na; gs[b] = nb; changed = true; break; }
          }
          // 맞바꾸기
          for (let j = 0; j < gs[b].length; j++) {
            const na = gs[a].slice(), nb = gs[b].slice();
            [na[i], nb[j]] = [nb[j], na[i]];
            if (cost(na) + cost(nb) < before - 0.3) { gs[a] = na; gs[b] = nb; changed = true; break; }
          }
        }
      }
      if (!changed) break;
    }
  }

  // 숙소에서 출발→돌아오는 순서 최적화
  function orderRoute_(base, pts, endPt) {
    if (pts.length < 2) return pts.slice();
    const start = base || pts[0];
    const fin = endPt === undefined ? base : endPt;
    const left = pts.slice(), out = [];
    let cur = start;
    while (left.length) {
      let bi = 0, bd = Infinity;
      left.forEach((p, i) => { const d = U.dist(cur, p); if (d < bd) { bd = d; bi = i; } });
      cur = left.splice(bi, 1)[0];
      out.push(cur);
    }
    const len = arr => {
      let s = U.dist(start, arr[0]);
      for (let i = 1; i < arr.length; i++) s += U.dist(arr[i - 1], arr[i]);
      return s + (fin ? U.dist(arr[arr.length - 1], fin) : 0);
    };
    let improved = true, guard = 0;
    while (improved && guard++ < 50) {
      improved = false;
      for (let i = 0; i < out.length - 1; i++) for (let j = i + 1; j < out.length; j++) {
        const cand = out.slice(0, i).concat(out.slice(i, j + 1).reverse(), out.slice(j + 1));
        if (len(cand) + 1e-9 < len(out)) { out.splice(0, out.length, ...cand); improved = true; }
      }
    }
    return out;
  }

  function pickFood(foods, used, a, b, wantSnack, scoreW) {
    let best = null, bc = Infinity;
    for (const f of foods) {
      if (used.has(f.id) || isSnack(f) !== wantSnack) continue;
      const detour = U.dist(a, f) + (b ? U.dist(f, b) : 0) - (b ? U.dist(a, b) : 0);
      const c = detour - f._score * scoreW;
      if (c < bc) { bc = c; best = f; }
    }
    if (best && bc > 8) return null; // 너무 멀면 생략
    return best;
  }

  // 그날 항공편: 도착편이면 공항에서 시작, 출발편이면 공항에서 끝
  // 그 날의 입국·출국 항공편. 첫날은 도착 공항에서 시작, 마지막 날은 출발 공항에서 끝 (항공편 날짜가 안 맞거나 도착 시각이 비어 있어도)
  function flightsOn(st, date) {
    if (!date) return { inF: null, outF: null };
    const fs = Object.values(st.flights || {}).filter(f => f.airport && f.airport.lat);
    const ins = fs.filter(f => f.dir === 'in'), outs = fs.filter(f => f.dir === 'out');
    const dayOf = f => (f.arr || f.dep || '').slice(0, 10);
    let inF = ins.find(f => dayOf(f) === date) || null;
    let outF = outs.find(f => (f.dep || '').slice(0, 10) === date) || null;
    if (!inF && date === st.startDate && fs.length) { const f = ins[0] || outs[0]; inF = { ...f, dir: 'in', arr: '', dep: '', guess: true }; }
    if (!outF && date === st.endDate && date !== st.startDate && fs.length) { const f = outs[0] || ins[0]; outF = { ...f, dir: 'out', dep: '', guess: true }; }
    return { inF, outF };
  }
  const hmOf = iso => (iso || '').length >= 16 ? U.parseHm(iso.slice(11, 16)) : null;
  // 도착 시각: 도착 시각이 있으면 그 값, 없고 출발 시각만 같은 날이면 출발+2시간 30분으로 추정
  const arrOf = (f, date) => { const a = hmOf(f.arr); if (a !== null) return a; const d = hmOf(f.dep); return d !== null && (f.dep || '').slice(0, 10) === date ? d + 150 : null; };
  function dayFrame(st, date, startTime) {
    const hotel = baseFor(st, date);
    const { inF, outF } = flightsOn(st, date);
    const nm = (f, w) => '✈️ ' + f.airport.name + ' ' + w + (f.no ? ' (' + f.no + ')' : '');
    // 숙소를 옮기는 날: 전날 숙소에서 체크아웃(기본 11:00)하고 새 숙소로 이어짐
    const hs = date ? Object.values(st.hotels || {}).filter(h => h.lat) : [];
    const outH = hs.find(h => h.checkOut === date);
    const inH = hs.find(h => h.checkIn && h.checkIn <= date && h.checkOut && date < h.checkOut && (!outH || h.id !== outH.id));
    const moveDay = !!(outH && inH);
    const coMin = U.parseHm((outH && outH.checkOutTime) || '11:00');
    // 옵션: drop = 체크아웃 후 새 숙소에 먼저 짐 맡기고 일정 / stay = 기존 숙소에 짐 맡기고 다니다가 체크인 시각에 새 숙소로
    const moveOpt = moveDay && !outF ? (inH.moveOpt === 'stay' && !inF ? 'stay' : 'drop') : null;
    const checkInMin = U.parseHm(inH && inH.checkInTime || '15:00');
    const hotelStart = moveDay ? { ...outH, name: outH.name + ' (체크아웃)' } : hotel;
    const hotelEnd = moveDay ? { ...inH, name: inH.name + ' (체크인)' } : hotel;
    const start = inF ? { ...inF.airport, name: nm(inF, '도착'), airport: true } : hotelStart;
    const end = outF ? { ...outF.airport, name: nm(outF, '출발'), airport: true } : hotelEnd;
    let t0 = U.parseHm(startTime || '09:30');
    if (moveOpt === 'drop' && !inF) t0 = Math.max(t0, coMin);
    const ia = inF ? arrOf(inF, date) : null;
    if (ia !== null) t0 = Math.max(t0, ia + 60); // 입국·짐 찾기 1시간
    const od = outF ? hmOf(outF.dep) : null;
    const limit = od !== null ? od - 150 : 21 * 60; // 출국 2시간 30분 전 공항 도착
    return { hotel, start, end, t0, limit, inF, outF, moveDay, moveOpt, moveFrom: outH || null, moveTo: inH || null, checkInMin };
  }
  // 예약 날짜가 정해진 곳은 그 날 일정에만 들어가고, 다른 날 추천 후보에서는 빠짐
  const bookedOn = p => (p && p.booking && p.booking.date) || null;
  const fixedOf = (p, date) => p && p.booking && p.booking.date && p.booking.date === date && p.booking.time ? U.parseHm(p.booking.time) : null;

  // 항목 목록의 도착 시각 계산
  function timeline(st, date, items, startTime) {
    const fr = dayFrame(st, date, startTime);
    let t = fr.t0, prev = fr.start, km = 0;
    const rows = items.map((it, i) => {
      const p = it.placeId ? st.places[it.placeId] : null;
      const hp = !p && it.hotelId ? st.hotels[it.hotelId] : null; // 짐 맡기기·체크인 이동 같은 숙소 방문 항목
      const pos = p || (hp && hp.lat ? hp : null);
      const d = pos && prev ? U.dist(prev, pos) : 0;
      if (pos) { km += d; t += U.travelMin(d); }
      if (it.hotelStop === 'checkin' && it.notBefore) t = Math.max(t, U.parseHm(it.notBefore));
      const ml = it.meal || (it.free || '').slice(0, 2);
      if (ml === '점심' && t < 11 * 60 + 30) t = 11 * 60 + 30;
      if (ml === '저녁' && t < 17 * 60 + 30) t = 17 * 60 + 30;
      const fx = fixedOf(p, date);
      const early = fx !== null && t < fx;
      if (early) t = fx;
      const stay = Number(it.stay) || Number(p?.booking?.durationMin) || Number(p?.durationMin) || (it.hotelStop ? 15 : isSnack(p) ? 40 : isFood(p) ? 70 : it.free ? 60 : 90);
      const row = { it, i, p, pos, from: pos ? prev : null, arrive: t, leave: t + stay, travelKm: pos ? d : 0, fixed: fx, late: fx !== null && t > fx + 5 };
      t += stay;
      if (pos) prev = pos;
      return row;
    });
    const back = prev && fr.end && (prev.lat !== fr.end.lat || prev.lng !== fr.end.lng) ? U.dist(prev, fr.end) : 0;
    km += back;
    const end = t + U.travelMin(back);
    return { ...fr, base: fr.start, endPt: fr.end, rows, km, back, backFrom: prev, end, tooLate: fr.outF ? end > fr.limit : false };
  }

  const STRATEGIES = {
    votes: { name: '👍 투표 우선', desc: '많이 찬성한 곳을 최대한 넣은 일정', pace: 4, minScore: 1, scoreW: 1.2, distW: 0 },
    compact: { name: '🧭 이동 최소', desc: '가까운 곳끼리 묶어 이동을 줄인 일정', pace: 4, minScore: 0, scoreW: 0.3, distW: 0.25 },
    relaxed: { name: '🌿 여유롭게', desc: '하루 3곳 정도, 쉬엄쉬엄 다니는 일정', pace: 3, minScore: 1, scoreW: 1, distW: 0.1 }
  };

  // 하루치 항목 만들기: 장소 순서 최적화 + 점심·카페·저녁 + 예약 시간 장소 끼워 넣기
  function buildDay(st, S, fr, date, group, foods, used, fixedList, startTime, keepOrder) {
    const base = fr.start, endPt = fr.end;
    const orderRoute = keepOrder ? (b, g) => g.slice() : orderRoute_;
    let route, stopAt = -1, stopItem = null;
    if (fr.moveOpt === 'drop') {
      // 체크아웃 → 새 숙소에 짐 맡기기 → 일정 → 새 숙소
      route = orderRoute(fr.moveTo, group, endPt);
      stopAt = 0;
      stopItem = { free: '🧳 ' + fr.moveTo.name + '에 짐 맡기기', hotelId: fr.moveTo.id, hotelStop: 'drop', stay: 15 };
    } else if (fr.moveOpt === 'stay') {
      // 기존 숙소 근처 → 체크인 시각에 새 숙소로 이동 → 이후 일정
      const nBefore = Math.max(0, Math.min(group.length, Math.round((fr.checkInMin - 30 - fr.t0) / 150)));
      const sorted = keepOrder ? group.slice() : group.slice().sort((a, b) => (U.dist(fr.moveFrom, a) - U.dist(fr.moveTo, a)) - (U.dist(fr.moveFrom, b) - U.dist(fr.moveTo, b)));
      const morning = orderRoute(base, sorted.slice(0, nBefore), fr.moveTo), after = orderRoute(fr.moveTo, sorted.slice(nBefore), endPt);
      route = morning.concat(after);
      stopAt = morning.length;
      stopItem = { free: '🏨 ' + fr.moveTo.name + '으로 이동·체크인 (짐 찾기)', hotelId: fr.moveTo.id, hotelStop: 'checkin', notBefore: U.hm(fr.checkInMin), stay: 20 };
    } else route = orderRoute(base, group, endPt);
    const items = [];
    // 식사는 추천 경로에 넣지 않음 (동선이 꼬임). 대신 경로 근처 맛집을 nearbyFoods()로 팝업에 보여 줌
    route.forEach((p, i) => {
      if (i === stopAt && stopItem) items.push({ ...stopItem });
      items.push({ placeId: p.id });
    });
    if (stopItem && stopAt >= route.length) items.push({ ...stopItem });
    fixedList.slice().sort((a, b) => (fixedOf(a, date) ?? 1e9) - (fixedOf(b, date) ?? 1e9)).forEach(p => {
      const fx = fixedOf(p, date);
      if (fx === null) { items.splice(items.length, 0, { placeId: p.id, booked: true, ...(isFood(p) ? { meal: '예약' } : {}) }); return; }
      const rows = timeline(st, date, items, startTime).rows;
      let at = rows.findIndex(r => r.arrive + 20 > fx);
      if (at < 0) at = items.length;
      items.splice(at, 0, { placeId: p.id, booked: true, ...(isFood(p) ? { meal: '예약' } : {}) });
    });
    if (!items.length) items.push({ free: fr.inF || fr.outF ? '공항 이동' : '자유 일정' });
    items.forEach(it => { it.memberIds = []; });
    return items;
  }

  // 직접 고른 장소로 하루 일정 만들기 (optimize=false면 고른 순서 그대로)
  function fromPlaces(st, date, ids, opts = {}) {
    const startTime = opts.startTime || '09:30';
    const fr = dayFrame(st, date, startTime);
    const ps = ids.map(id => st.places[id]).filter(p => p && p.lat && (!p.booking || !p.booking.date || p.booking.date === date));
    const fixed = ps.filter(p => date && p.booking && p.booking.date === date && (fixedOf(p, date) !== null || isFood(p)));
    const fixedIds = new Set(fixed.map(p => p.id));
    const group = ps.filter(p => !fixedIds.has(p.id));
    return buildDay(st, { pace: 4 }, fr, date, group, [], new Set(), fixed, startTime, opts.optimize === false);
  }

  function generate(st, strategyKey, opts = {}) {
    const S = { ...STRATEGIES[strategyKey] };
    if (opts.pace) S.pace = opts.pace;
    const dlist = days(st);
    const all = Object.values(st.places).filter(p => p.lat && p.kind !== 'stop'); // stop = 검색해서 직접 넣은 곳(자동 추천 후보 아님)
    all.forEach(p => { p._score = score(p, st); p._must = p.mustGo ? 1 : 0; });
    const bases = dlist.map(d => baseFor(st, d));
    const center = centroid(bases.filter(Boolean)) || centroid(all) || { lat: 0, lng: 0 };

    // 예약된(시간 고정) 장소는 그 날짜에 미리 배정
    const fixedByDay = dlist.map(d => all.filter(p => d && bookedOn(p) === d && (fixedOf(p, d) !== null || isFood(p))));
    const untimedByDay = dlist.map(d => all.filter(p => d && bookedOn(p) === d && fixedOf(p, d) === null && !isFood(p)));
    const fixedIds = new Set(all.filter(p => bookedOn(p)).map(p => p.id)); // 예약 날짜가 있는 곳은 자유 배정에서 제외
    const frames = dlist.map(d => dayFrame(st, d, opts.startTime));
    const hasFlights = Object.keys(st.flights || {}).length > 0;
    const caps = dlist.map((d, i) => {
      let c = S.pace;
      const fr = frames[i];
      if (fr.inF || fr.outF || fr.moveDay) c = Math.min(c, Math.max(0, Math.floor((fr.limit - fr.t0) / 150)));
      else if (!hasFlights && dlist.length > 2 && (i === 0 || i === dlist.length - 1)) c = Math.max(1, c - 2); // 도착·출발일은 가볍게
      c -= fixedByDay[i].filter(p => !isFood(p)).length + untimedByDay[i].length;
      return Math.max(0, c);
    });
    const total = caps.reduce((a, b) => a + b, 0);

    let spots = all.filter(p => !isFood(p) && !fixedIds.has(p.id) && (p.mustGo || p._score >= S.minScore));
    if (spots.length < Math.min(total, all.filter(p => !isFood(p)).length) && S.minScore > 0) {
      // 투표가 적으면 0점짜리도 후보로
      spots = all.filter(p => !isFood(p) && !fixedIds.has(p.id) && p._score >= 0);
    }
    if (strategyKey === 'compact' && spots.length > 3) {
      // 멀리 떨어져 있고 점수가 평범한 곳은 빼서 이동을 줄임
      const ds = spots.map(p => U.dist(center, p)).sort((a, b) => a - b);
      const sc = spots.map(p => p._score).sort((a, b) => a - b);
      const medD = ds[Math.floor(ds.length / 2)], medS = sc[Math.floor(sc.length / 2)];
      spots = spots.filter(p => p.mustGo || p._score > medS || U.dist(center, p) <= Math.max(3, medD * 3));
    }
    spots.sort((a, b) => (b._must - a._must) || ((b._score - S.distW * U.dist(center, b)) - (a._score - S.distW * U.dist(center, a))));
    const chosen = spots.slice(0, total);
    const groups = cluster(chosen, caps);

    // 그룹을 숙소와 가까운 날짜에 배정
    const gc = groups.map(g => centroid(g));
    const assign = new Array(dlist.length).fill(-1);
    const usedG = new Set();
    const pairs = [];
    gc.forEach((c, gi) => bases.forEach((b, di) => pairs.push([gi, di, c && b ? U.dist(c, b) : 0, groups[gi].length])));
    pairs.sort((a, b) => a[2] - b[2]);
    for (const [gi, di, , n] of pairs) {
      if (assign[di] !== -1 || usedG.has(gi)) continue;
      if (n > caps[di]) continue;
      assign[di] = gi; usedG.add(gi);
    }
    groups.forEach((g, gi) => { if (!usedG.has(gi)) { const di = assign.indexOf(-1); if (di >= 0) { assign[di] = gi; usedG.add(gi); } } });
    // 날짜별 용량을 넘친 장소는 여유 있는 날 중 가장 가까운 곳으로 옮김
    const dayGroups = dlist.map((d, di) => assign[di] >= 0 ? groups[assign[di]].slice() : []);
    dayGroups.forEach((g, di) => {
      while (g.length > caps[di]) {
        const c = centroid(g);
        g.sort((a, b) => U.dist(c, a) - U.dist(c, b));
        const p = g.pop();
        let best = -1, bd = Infinity;
        dayGroups.forEach((h, dj) => {
          if (dj === di || h.length >= caps[dj]) return;
          const d = U.dist(centroid(h) || bases[dj] || center, p);
          if (d < bd) { bd = d; best = dj; }
        });
        if (best < 0) break;
        dayGroups[best].push(p);
      }
    });

    refine(dayGroups, caps);
    untimedByDay.forEach((u, di) => dayGroups[di].push(...u));
    const foods = all.filter(isFood).filter(f => f._score >= 0 && !fixedIds.has(f.id)).sort((a, b) => b._score - a._score);
    const used = new Set();
    const planDays = dlist.map((date, di) => {
      const items = buildDay(st, S, frames[di], date, dayGroups[di], foods, used, fixedByDay[di], opts.startTime);
      return { date, hotelId: hotelFor(st, date)?.id || null, items };
    });

    all.forEach(p => { delete p._score; delete p._must; });
    return {
      id: U.id(8), strategy: strategyKey, name: S.name, desc: S.desc,
      createdAt: Date.now(), createdBy: opts.by || null, votes: {}, startTime: opts.startTime || '09:30', days: planDays
    };
  }

  // 한 날짜만 새로 추천: 이 안의 다른 날에 이미 들어간 곳은 빼고, 그 날 숙소·공항 근처의 인기 장소로 채움
  function generateDay(st, plan, di, strategyKey, opts = {}) {
    const S = { ...STRATEGIES[strategyKey || 'votes'] };
    if (opts.pace) S.pace = opts.pace;
    const day = plan.days[di], date = day.date;
    const startTime = opts.startTime || day.startTime || plan.startTime;
    const all = Object.values(st.places).filter(p => p.lat && p.kind !== 'stop'); // stop = 검색해서 직접 넣은 곳(자동 추천 후보 아님)
    const otherUsed = new Set(plan.days.flatMap((d, k) => k === di ? [] : d.items.map(it => it.placeId).filter(Boolean)));
    const sc = p => score(p, st);
    const fr = dayFrame(st, date, startTime);
    const fixed = all.filter(p => date && bookedOn(p) === date && (fixedOf(p, date) !== null || isFood(p)) && !otherUsed.has(p.id));
    const untimed = all.filter(p => date && bookedOn(p) === date && fixedOf(p, date) === null && !isFood(p) && !otherUsed.has(p.id));
    const fixedIds = new Set(all.filter(p => bookedOn(p)).map(p => p.id));
    let cap = S.pace;
    if (fr.inF || fr.outF || fr.moveDay) cap = Math.min(cap, Math.max(0, Math.floor((fr.limit - fr.t0) / 150)));
    cap = Math.max(0, cap - fixed.filter(p => !isFood(p)).length - untimed.length);
    const ctr = fr.start || fr.end || centroid(all);
    const w = S.distW || 0.15;
    let cands = all.filter(p => !isFood(p) && !otherUsed.has(p.id) && !fixedIds.has(p.id) && (p.mustGo || sc(p) >= S.minScore));
    if (cands.length < cap) cands = all.filter(p => !isFood(p) && !otherUsed.has(p.id) && !fixedIds.has(p.id) && sc(p) >= 0);
    const val = p => (p.mustGo ? 3 : 0) + sc(p) - w * (ctr ? U.dist(ctr, p) : 0);
    cands.sort((a, b) => val(b) - val(a));
    // 가장 좋은 곳을 중심 삼아 가까운 곳 위주로 채워 하루 이동을 줄임
    const chosen = [];
    if (cands.length && cap) {
      chosen.push(cands.shift());
      while (chosen.length < cap && cands.length) {
        const c = centroid(chosen);
        let bi = 0, bv = -Infinity;
        cands.forEach((p, i) => { const v = val(p) - 0.5 * U.dist(c, p); if (v > bv) { bv = v; bi = i; } });
        chosen.push(cands.splice(bi, 1)[0]);
      }
    }
    const foods = all.filter(f => isFood(f) && sc(f) >= 0 && !otherUsed.has(f.id) && !fixedIds.has(f.id)).sort((a, b) => sc(b) - sc(a));
    foods.forEach(f => { f._score = sc(f); });
    const items = buildDay(st, S, fr, date, chosen.concat(untimed), foods, new Set(), fixed, startTime);
    foods.forEach(f => { delete f._score; });
    return items;
  }

  // 그 날 경로 근처의 맛집 후보 (식사는 추천 경로에 넣지 않고 팝업으로 보여 줌)
  // day: { date, items, startTime? }. 반환: [{ p, m(경로에서 가장 가까운 거리 m), near(가까운 지점 이름), at(넣을 위치=항목 번호), meal }]
  function nearbyFoods(st, plan, day, limit = 6) {
    const sch = timeline(st, day.date, day.items, day.startTime || plan.startTime || '09:30');
    const stops = [];
    if (sch.start && sch.start.lat) stops.push({ pt: sch.start, at: 0, name: sch.start.name, t: sch.t0 });
    sch.rows.forEach(r => { if (r.pos) stops.push({ pt: r.pos, at: r.i + 1, name: r.pos.name, t: r.leave }); });
    if (sch.endPt && sch.endPt.lat) stops.push({ pt: sch.endPt, at: day.items.length, name: sch.endPt.name, t: sch.end });
    const inDay = new Set(day.items.map(it => it.placeId).filter(Boolean));
    const out = [];
    Object.values(st.places).filter(f => isFood(f) && f.lat && !inDay.has(f.id)).forEach(f => {
      const sc = score(f, st);
      if (sc < 0) return;
      let best = null;
      stops.forEach(sp => { const d = U.dist(sp.pt, f); if (!best || d < best.d) best = { d, sp }; });
      if (!best || best.d > 1.0) return;
      const t = best.sp.t;
      out.push({ p: f, m: Math.round(best.d * 1000), km: best.d, near: best.sp.name, at: best.sp.at, score: sc, snack: isSnack(f), meal: isSnack(f) ? '카페' : t < 15 * 60 ? '점심' : '저녁' });
    });
    out.sort((a, b) => (a.km - 0.25 * a.score) - (b.km - 0.25 * b.score));
    return out.slice(0, limit);
  }

  // 일정표 시간 계산
  function schedule(st, plan, day, di) {
    return timeline(st, day.date, day.items, day.startTime || plan.startTime || '09:30');
  }

  function stats(st, plan) {
    let km = 0, spots = 0, sc = 0;
    plan.days.forEach((d, i) => {
      km += schedule(st, plan, d, i).km;
      d.items.forEach(it => { const p = st.places[it.placeId]; if (p && !isFood(p)) { spots++; sc += score(p, st); } });
    });
    return { km, spots, sc };
  }

  return { generate, generateDay, nearbyFoods, schedule, stats, score, days, hotelFor, baseFor, STRATEGIES, isFood, isSnack, orderRoute: orderRoute_, dayFrame, flightsOn, fromPlaces };
})();
