// 공용 도우미
const U = {
  id(n = 10) {
    const a = 'abcdefghijkmnpqrstuvwxyz23456789';
    let s = '';
    const r = crypto.getRandomValues(new Uint8Array(n));
    for (const b of r) s += a[b % a.length];
    return s;
  },
  esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  },
  // 두 좌표 사이 거리(km)
  dist(a, b) {
    if (!a || !b) return 0;
    const R = 6371, rad = x => x * Math.PI / 180;
    const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  },
  // 이동 방법·시간 추정 (가족 기준: 걸어서 20분 이내는 도보, 그 밖은 지하철·전철. 버스·택시는 쓰지 않음)
  // 도보: 직선거리×1.3, 분당 80m / 지하철: 역까지 걷기+대기+승차(평균 30km/h)+갈아타기+역에서 걷기
  leg(km) {
    if (!km || km <= 0.05) return { mode: 'none', min: 0 };
    const walk = Math.round(km * 1.3 / 0.08);
    if (walk <= 20) return { mode: 'walk', min: Math.max(2, walk) };
    const ride = km * 1.25 / (km > 25 ? 55 : 30) * 60;
    const transfers = km > 15 ? 2 : km > 5 ? 1 : 0;
    const min = Math.round(7 + 4 + ride + transfers * 6 + 5);
    return { mode: km > 25 ? 'rail' : 'subway', min: Math.min(min, walk), transfers };
  },
  travelMin(km) { return U.leg(km).min; },
  travelLabel(km) {
    const l = U.leg(km);
    if (l.mode === 'none') return '';
    const dist = km < 1 ? Math.round(km * 1000) + 'm' : km.toFixed(1) + 'km';
    if (l.mode === 'walk') return `🚶 도보 ${l.min}분 · ${dist}`;
    return `${l.mode === 'rail' ? '🚆 전철·JR' : '🚇 지하철'} 약 ${l.min}분${l.transfers ? ` (환승 ${l.transfers}회 정도)` : ''} · ${dist}`;
  },
  legLink(a, b, km) {
    if (!a || !b || !a.lat || !b.lat) return '';
    const mode = U.leg(km).mode === 'walk' ? 'walking' : 'transit';
    return `https://www.google.com/maps/dir/?api=1&origin=${a.lat},${a.lng}&destination=${b.lat},${b.lng}&travelmode=${mode}`;
  },
  // 구글 가격대 → "¥2,000~3,000" / "¥10,000~" / 없으면 단계(저렴·보통·비쌈)
  priceText(level, range) {
    const SYM = { JPY: '¥', KRW: '₩', USD: '$', EUR: '€', GBP: '£', CNY: 'CN¥', TWD: 'NT$', THB: '฿' };
    const num = m => m && m.units != null ? Number(m.units).toLocaleString('en-US') : '';
    const s = range && range.startPrice, e = range && range.endPrice;
    if (s || e) {
      const c = (s || e).currencyCode || '', sym = SYM[c] || (c ? c + ' ' : '');
      if (s && e) return `${sym}${num(s)}~${num(e)}`;
      return s ? `${sym}${num(s)}~` : `~${sym}${num(e)}`;
    }
    return { FREE: '무료', INEXPENSIVE: '저렴', MODERATE: '보통', EXPENSIVE: '비쌈', VERY_EXPENSIVE: '매우 비쌈' }[level] || '';
  },
  hm(min) {
    min = Math.max(0, Math.round(min));
    return String(Math.floor(min / 60) % 24).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');
  },
  parseHm(s) {
    const [h, m] = String(s || '09:30').split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  },
  dates(start, end) {
    if (!start) return [];
    const out = [];
    const d = new Date(start + 'T00:00:00');
    const e = new Date((end || start) + 'T00:00:00');
    let guard = 0;
    while (d <= e && guard++ < 60) {
      out.push(U.ymd(d));
      d.setDate(d.getDate() + 1);
    }
    return out;
  },
  ymd(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  },
  dayLabel(date, i) {
    if (!date) return (i + 1) + '일차';
    const d = new Date(date + 'T00:00:00');
    const w = '일월화수목금토'[d.getDay()];
    return `${i + 1}일차 · ${d.getMonth() + 1}/${d.getDate()}(${w})`;
  },
  money(n, cur = 'KRW') {
    n = Number(n) || 0;
    const sym = { KRW: '원', JPY: '엔', USD: '$', EUR: '€', CNY: '위안', THB: '바트', VND: '동', TWD: 'NT$' }[cur] || cur;
    const s = n.toLocaleString('ko-KR', { maximumFractionDigits: cur === 'KRW' || cur === 'JPY' || cur === 'VND' ? 0 : 2 });
    return ['$', '€', 'NT$'].includes(sym) ? sym + s : s + sym;
  },
  gmapsLink(p) {
    if (!p) return '#';
    const q = encodeURIComponent(p.name || `${p.lat},${p.lng}`);
    let url = `https://www.google.com/maps/search/?api=1&query=${q}`;
    if (p.placeId && !String(p.placeId).startsWith('osm')) url += `&query_place_id=${encodeURIComponent(p.placeId)}`;
    else if (p.lat) url = `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
    return url;
  },
  gmapsDirLink(points) {
    if (!points.length) return '#';
    const f = p => `${p.lat},${p.lng}`;
    const o = points[0], d = points[points.length - 1];
    const w = points.slice(1, -1).slice(0, 9).map(f).join('|');
    return `https://www.google.com/maps/dir/?api=1&origin=${f(o)}&destination=${f(d)}` + (w ? `&waypoints=${encodeURIComponent(w)}` : '') + '&travelmode=transit';
  },
  debounce(fn, ms = 400) {
    let t;
    return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  },
  async b64urlFromJson(obj) {
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    let out = bytes;
    if (window.CompressionStream) {
      const cs = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      out = new Uint8Array(await new Response(cs).arrayBuffer());
    }
    let bin = '';
    out.forEach(b => bin += String.fromCharCode(b));
    return (window.CompressionStream ? 'z' : 'p') + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  },
  async jsonFromB64url(s) {
    const kind = s[0];
    const b = atob(s.slice(1).replace(/-/g, '+').replace(/_/g, '/'));
    let bytes = Uint8Array.from(b, c => c.charCodeAt(0));
    if (kind === 'z') {
      const ds = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      bytes = new Uint8Array(await new Response(ds).arrayBuffer());
    }
    return JSON.parse(new TextDecoder().decode(bytes));
  },
  COLORS: ['#2563eb', '#db2777', '#16a34a', '#ea580c', '#7c3aed', '#0891b2', '#ca8a04', '#dc2626', '#4b5563', '#0d9488']
};
