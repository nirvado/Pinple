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
  // 이동 시간(분) 추정: 1.2km 이하 도보, 그 이상은 대중교통/차량
  travelMin(km) {
    if (km <= 0.05) return 0;
    if (km <= 1.2) return Math.round(km / 4.5 * 60) + 2;
    return Math.round(km / 22 * 60) + 12;
  },
  travelLabel(km) {
    if (km <= 0.05) return '';
    const m = U.travelMin(km);
    return (km <= 1.2 ? '🚶 도보 ' : '🚌 이동 ') + m + '분 · ' + (km < 1 ? Math.round(km * 1000) + 'm' : km.toFixed(1) + 'km');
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
