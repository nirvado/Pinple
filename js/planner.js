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
  function orderRoute(base, pts) {
    if (pts.length < 2) return pts.slice();
    const start = base || pts[0];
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
      return s + (base ? U.dist(arr[arr.length - 1], start) : 0);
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

  const STRATEGIES = {
    votes: { name: '👍 투표 우선', desc: '많이 찬성한 곳을 최대한 넣은 일정', pace: 4, minScore: 1, scoreW: 1.2, distW: 0 },
    compact: { name: '🧭 이동 최소', desc: '가까운 곳끼리 묶어 이동을 줄인 일정', pace: 4, minScore: 0, scoreW: 0.3, distW: 0.25 },
    relaxed: { name: '🌿 여유롭게', desc: '하루 3곳 정도, 쉬엄쉬엄 다니는 일정', pace: 3, minScore: 1, scoreW: 1, distW: 0.1 }
  };

  function generate(st, strategyKey, opts = {}) {
    const S = { ...STRATEGIES[strategyKey] };
    if (opts.pace) S.pace = opts.pace;
    const dlist = days(st);
    const all = Object.values(st.places).filter(p => p.lat);
    all.forEach(p => { p._score = score(p, st); p._must = p.mustGo ? 1 : 0; });
    const bases = dlist.map(d => baseFor(st, d));
    const center = centroid(bases.filter(Boolean)) || centroid(all) || { lat: 0, lng: 0 };

    const caps = dlist.map((d, i) => {
      let c = S.pace;
      if (dlist.length > 2 && (i === 0 || i === dlist.length - 1)) c = Math.max(1, c - 2); // 도착·출발일은 가볍게
      return c;
    });
    const total = caps.reduce((a, b) => a + b, 0);

    let spots = all.filter(p => !isFood(p) && (p.mustGo || p._score >= S.minScore));
    if (spots.length < Math.min(total, all.filter(p => !isFood(p)).length) && S.minScore > 0) {
      // 투표가 적으면 0점짜리도 후보로
      spots = all.filter(p => !isFood(p) && p._score >= 0);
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
    const foods = all.filter(isFood).filter(f => f._score >= 0).sort((a, b) => b._score - a._score);
    const used = new Set();
    const planDays = dlist.map((date, di) => {
      const base = bases[di];
      const g = dayGroups[di];
      const route = orderRoute(base, g);
      const items = [];
      const lunchAt = Math.ceil(route.length / 2);
      route.forEach((p, i) => {
        if (i === lunchAt && route.length) {
          const prev = route[i - 1] || base, next = p;
          const f = prev ? pickFood(foods, used, prev, next, false, S.scoreW) : null;
          if (f) { used.add(f.id); items.push({ placeId: f.id, meal: '점심' }); }
          else items.push({ free: '점심 (자유식)' });
          const c = prev ? pickFood(foods, used, f || prev, next, true, S.scoreW) : null;
          if (c && S.pace >= 3) { used.add(c.id); items.push({ placeId: c.id, meal: '카페' }); }
        }
        items.push({ placeId: p.id });
      });
      const last = route[route.length - 1] || base;
      if (last) {
        const f = pickFood(foods, used, last, base, false, S.scoreW);
        if (f) { used.add(f.id); items.push({ placeId: f.id, meal: '저녁' }); }
        else if (route.length) items.push({ free: '저녁 (자유식)' });
      }
      if (!route.length && !items.length) items.push({ free: '자유 일정' });
      items.forEach(it => { it.memberIds = []; });
      return { date, hotelId: hotelFor(st, date)?.id || null, items };
    });

    all.forEach(p => { delete p._score; delete p._must; });
    return {
      id: U.id(8), strategy: strategyKey, name: S.name, desc: S.desc,
      createdAt: Date.now(), createdBy: opts.by || null, votes: {}, startTime: opts.startTime || '09:30', days: planDays
    };
  }

  // 일정표 시간 계산
  function schedule(st, plan, day, di) {
    const base = baseFor(st, day.date);
    let t = U.parseHm(day.startTime || plan.startTime || '09:30');
    let prev = base;
    let km = 0;
    const rows = day.items.map((it, i) => {
      const p = it.placeId ? st.places[it.placeId] : null;
      const d = p && prev ? U.dist(prev, p) : 0;
      if (p) { km += d; t += U.travelMin(d); }
      if (it.meal === '점심' && t < 11 * 60 + 30) t = 11 * 60 + 30;
      if (it.meal === '저녁' && t < 17 * 60 + 30) t = 17 * 60 + 30;
      const stay = Number(it.stay) || Number(p?.durationMin) || (isSnack(p) ? 40 : isFood(p) ? 70 : it.free ? 60 : 90);
      const row = { it, i, p, arrive: t, leave: t + stay, travelKm: p ? d : 0, fromStart: i === 0 };
      t += stay;
      if (p) prev = p;
      return row;
    });
    const back = prev && base && prev !== base ? U.dist(prev, base) : 0;
    km += back;
    return { base, rows, km, end: t + U.travelMin(back), back };
  }

  function stats(st, plan) {
    let km = 0, spots = 0, sc = 0;
    plan.days.forEach((d, i) => {
      km += schedule(st, plan, d, i).km;
      d.items.forEach(it => { const p = st.places[it.placeId]; if (p && !isFood(p)) { spots++; sc += score(p, st); } });
    });
    return { km, spots, sc };
  }

  return { generate, schedule, stats, score, days, hotelFor, baseFor, STRATEGIES, isFood, isSnack, orderRoute };
})();
