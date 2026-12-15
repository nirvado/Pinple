// 예약 메일 분석기
// 1) 메일 속 schema.org 예약 정보(JSON-LD/마이크로데이터) — 항공사·호텔·예약 사이트 대부분이 넣어 둠
// 2) 없으면 본문 글자에서 날짜·시간·예약번호·항공편 번호 등을 찾아 추측
// 결과는 바로 넣지 않고, 사용자가 확인·수정한 뒤 추가함
const Mail = (() => {
  // ---------- MIME(.eml) 해석 ----------
  function decodeQP(s) {
    return s.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
  }
  function bytesToText(bin, charset) {
    const bytes = Uint8Array.from(bin, c => c.charCodeAt(0) & 255);
    try { return new TextDecoder(charset || 'utf-8').decode(bytes); } catch (e) { return new TextDecoder('utf-8').decode(bytes); }
  }
  function decodeWords(h) { // =?UTF-8?B?...?=
    return String(h || '').replace(/=\?([^?]+)\?([BQ])\?([^?]*)\?=/gi, (_, cs, enc, txt) => {
      try {
        const bin = enc.toUpperCase() === 'B' ? atob(txt) : decodeQP(txt.replace(/_/g, ' '));
        return bytesToText(bin, cs);
      } catch (e) { return txt; }
    });
  }
  function splitHead(raw) {
    const i = raw.search(/\r?\n\r?\n/);
    const head = i < 0 ? raw : raw.slice(0, i), body = i < 0 ? '' : raw.slice(i).replace(/^\r?\n\r?\n/, '');
    const headers = {};
    head.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/).forEach(l => {
      const m = l.match(/^([\w-]+):\s*(.*)$/);
      if (m) headers[m[1].toLowerCase()] = m[2];
    });
    return { headers, body };
  }
  function parseEml(raw) {
    const out = { html: '', text: '', subject: '', date: '' };
    function walk(part) {
      const { headers, body } = splitHead(part);
      const ct = headers['content-type'] || 'text/plain';
      const bm = ct.match(/boundary="?([^";]+)"?/i);
      if (/multipart\//i.test(ct) && bm) {
        body.split('--' + bm[1]).slice(1).forEach(p => { if (!p.startsWith('--')) walk(p.replace(/^\r?\n/, '')); });
        return headers;
      }
      const cs = (ct.match(/charset="?([^";]+)"?/i) || [])[1];
      const enc = (headers['content-transfer-encoding'] || '').toLowerCase();
      let bin = body;
      if (enc === 'base64') { try { bin = atob(body.replace(/\s+/g, '')); } catch (e) { } }
      else if (enc === 'quoted-printable') bin = decodeQP(body);
      const txt = enc === 'base64' || enc === 'quoted-printable' || /[\x80-\xff]/.test(bin) ? bytesToText(bin, cs) : bin;
      if (/text\/html/i.test(ct)) out.html += txt; else if (/text\/plain/i.test(ct)) out.text += txt;
      return headers;
    }
    const h = walk(raw);
    out.subject = decodeWords(h.subject);
    out.date = h.date || '';
    return out;
  }

  // ---------- Gmail API 메시지 ----------
  function b64u(s) { return atob(String(s || '').replace(/-/g, '+').replace(/_/g, '/')); }
  function parseGmail(msg) {
    const out = { html: '', text: '', subject: '', date: '', id: msg.id };
    const hs = msg.payload?.headers || [];
    out.subject = (hs.find(h => /^subject$/i.test(h.name)) || {}).value || '';
    out.date = (hs.find(h => /^date$/i.test(h.name)) || {}).value || '';
    (function walk(p) {
      if (!p) return;
      if (p.body?.data) {
        const t = bytesToText(b64u(p.body.data), 'utf-8');
        if (/html/i.test(p.mimeType)) out.html += t; else if (/plain/i.test(p.mimeType)) out.text += t;
      }
      (p.parts || []).forEach(walk);
    })(msg.payload);
    return out;
  }

  // ---------- 날짜·시간 ----------
  const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const pad = n => String(n).padStart(2, '0');
  function findDates(s, refYear) {
    const out = [];
    const push = (y, m, d, idx) => { y = +y; m = +m; d = +d; if (y < 100) y += 2000; if (m >= 1 && m <= 12 && d >= 1 && d <= 31) out.push({ date: `${y}-${pad(m)}-${pad(d)}`, idx }); };
    let m;
    const r1 = /(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*일?/g;
    while ((m = r1.exec(s))) push(m[1], m[2], m[3], m.index);
    const r2 = /(\d{1,2})\s*(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?,?\s*(20\d{2})/gi;
    while ((m = r2.exec(s))) push(m[3], MON[m[2].slice(0, 3).toLowerCase()], m[1], m.index);
    const r3 = /(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s*(20\d{2})/gi;
    while ((m = r3.exec(s))) push(m[3], MON[m[1].slice(0, 3).toLowerCase()], m[2], m.index);
    if (!out.length && refYear) {
      const r4 = /(\d{1,2})\s*월\s*(\d{1,2})\s*일/g;
      while ((m = r4.exec(s))) push(refYear, m[1], m[2], m.index);
    }
    return out.sort((a, b) => a.idx - b.idx);
  }
  function findTimes(s) {
    const out = [];
    let m;
    const r = /(오전|오후|AM|PM|am|pm)?\s*(\d{1,2})\s*[:시]\s*(\d{2})?\s*(분)?\s*(AM|PM|am|pm)?/g;
    while ((m = r.exec(s))) {
      if (!m[3] && !/시/.test(m[0])) continue;
      let h = +m[2]; const min = +(m[3] || 0);
      const ap = (m[1] || m[5] || '').toLowerCase();
      if ((ap === '오후' || ap === 'pm') && h < 12) h += 12;
      if ((ap === '오전' || ap === 'am') && h === 12) h = 0;
      if (h > 23 || min > 59) continue;
      out.push({ time: `${pad(h)}:${pad(min)}`, idx: m.index });
    }
    return out;
  }
  function isoParts(v) { // "2027-01-10T15:00:00+09:00" → {date, time}
    const m = String(v || '').match(/(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/);
    return m ? { date: m[1], time: m[2] || '' } : { date: '', time: '' };
  }

  // ---------- 1) 구조화 데이터 ----------
  function flat(x, out = []) {
    if (Array.isArray(x)) x.forEach(y => flat(y, out));
    else if (x && typeof x === 'object') { if (x['@graph']) flat(x['@graph'], out); else out.push(x); }
    return out;
  }
  function microdata(doc) {
    const read = el => {
      const o = { '@type': (el.getAttribute('itemtype') || '').split('/').pop() };
      el.querySelectorAll('[itemprop]').forEach(p => {
        if (p.parentElement.closest('[itemscope]') !== el) return;
        const k = p.getAttribute('itemprop');
        const v = p.hasAttribute('itemscope') ? read(p) : (p.getAttribute('content') || p.getAttribute('datetime') || p.getAttribute('href') || p.textContent.trim());
        o[k] = v;
      });
      return o;
    };
    return [...doc.querySelectorAll('[itemscope]')].filter(el => !el.parentElement || !el.parentElement.closest('[itemscope]')).map(read);
  }
  const nm = x => typeof x === 'string' ? x : (x?.name || '');
  const addr = a => typeof a === 'string' ? a : [a?.streetAddress, a?.addressLocality, a?.addressRegion, a?.addressCountry?.name || a?.addressCountry].filter(Boolean).join(' ');
  function fromSchema(o, subject) {
    const t = String(o['@type'] || '');
    const rf = o.reservationFor || {};
    const conf = o.reservationNumber || o.confirmationNumber || '';
    const price = Number(o.totalPrice || o.price || 0) || 0, currency = o.priceCurrency || '';
    if (/FlightReservation/i.test(t)) {
      const dep = isoParts(rf.departureTime), arr = isoParts(rf.arrivalTime);
      const al = rf.airline?.iataCode || '';
      return {
        kind: 'flight', name: `${al}${rf.flightNumber || ''} ${rf.departureAirport?.iataCode || ''}→${rf.arrivalAirport?.iataCode || ''}`.trim(),
        date: dep.date, time: dep.time, confirmation: conf, price, currency, subject,
        flight: {
          no: (al + (rf.flightNumber || '')).replace(/\s/g, ''), airline: nm(rf.airline),
          from: rf.departureAirport?.iataCode || '', fromName: nm(rf.departureAirport), to: rf.arrivalAirport?.iataCode || '', toName: nm(rf.arrivalAirport),
          dep: dep.date && dep.time ? `${dep.date}T${dep.time}` : dep.date, arr: arr.date && arr.time ? `${arr.date}T${arr.time}` : arr.date
        }
      };
    }
    if (/LodgingReservation/i.test(t)) {
      const ci = isoParts(o.checkinTime || o.checkinDate), co = isoParts(o.checkoutTime || o.checkoutDate);
      return { kind: 'hotel', name: nm(rf), address: addr(rf.address), date: ci.date, time: ci.time, endDate: co.date, confirmation: conf, price, currency, subject };
    }
    if (/FoodEstablishmentReservation/i.test(t)) {
      const st = isoParts(o.startTime || o.startDate);
      return { kind: 'food', name: nm(rf), address: addr(rf.address), date: st.date, time: st.time, confirmation: conf, people: o.partySize || '', price, currency, subject };
    }
    if (/EventReservation|Ticket/i.test(t) || /Event/i.test(rf['@type'] || '')) {
      const st = isoParts(rf.startDate || o.startTime);
      const loc = rf.location || {};
      return { kind: 'event', name: nm(rf) || nm(loc), venue: nm(loc), address: addr(loc.address), date: st.date, time: st.time, confirmation: conf, price, currency, subject };
    }
    return null;
  }

  // ---------- 2) 본문 글자에서 추측 ----------
  const KW = {
    flight: /(항공|탑승|e-?ticket|여정|itinerary|flight|boarding|항공권|運航|便)/i,
    hotel: /(호텔|숙소|숙박|리조트|료칸|게스트하우스|hotel|resort|inn|hostel|ryokan|booking\.com|agoda|아고다|호텔스|expedia|체크인|check-?in)/i,
    event: /(박물관|미술관|전시|관람|입장권|입장|티켓|예매|공연|museum|gallery|exhibition|admission|ticket|tour|투어|체험)/i,
    food: /(레스토랑|식당|예약석|좌석 예약|restaurant|dinner|lunch|table|테이블)/i
  };
  function guessName(text, kind, subject) {
    const lines = text.split(/\n+/).map(l => l.trim()).filter(l => l.length > 1 && l.length < 80);
    const lab = {
      hotel: /^(?:호텔|숙소|숙소명|호텔명|property|hotel(?: name)?)\s*[:：]\s*(.+)$/i,
      event: /^(?:상품명|공연명|전시명|관람|장소|시설|venue|event|attraction|product)\s*[:：]\s*(.+)$/i,
      food: /^(?:매장|레스토랑|식당|restaurant)\s*[:：]\s*(.+)$/i
    }[kind];
    if (lab) for (const l of lines) { const m = l.match(lab); if (m) return m[1].trim(); }
    const pat = {
      hotel: /(호텔|리조트|료칸|Hotel|Resort|Inn|Hostel|Ryokan)/,
      event: /(박물관|미술관|전시|Museum|Gallery|Exhibition|Studio|Tower|타워|성|궁|Park|파크|투어|Tour)/,
      food: /(레스토랑|식당|Restaurant|Bistro|스시|Sushi|鮨)/
    }[kind];
    if (pat) {
      const l = lines.find(x => pat.test(x) && !/(예약|확인|confirm|감사|thank|안내)/i.test(x));
      if (l) return l.replace(/^[\-•*\s]+/, '');
    }
    return (subject || '').replace(/^(\[[^\]]*\]|re:|fwd?:)\s*/gi, '').slice(0, 60);
  }
  function fromText(text, subject, mailDate) {
    const all = (subject + '\n' + text).replace(/ /g, ' ');
    const refYear = (findDates(mailDate || '')[0]?.date || '').slice(0, 4) || String(new Date().getFullYear());
    const dates = findDates(all, refYear), times = findTimes(all);
    const conf = (all.match(/(?:예약\s*번호|예약번호|확인\s*번호|예매\s*번호|booking\s*(?:id|number|no\.?|reference)|confirmation\s*(?:number|no\.?|code)?|reservation\s*(?:number|no\.?)|PNR)\s*[:：#]?\s*([A-Z0-9][A-Z0-9\-]{4,})/i) || [])[1] || '';
    const priceM = all.match(/(?:총\s*(?:결제\s*)?금액|결제\s*금액|합계|total(?:\s*price)?|amount)\s*[:：]?\s*(KRW|JPY|USD|EUR|₩|¥|\$|€)?\s*([\d,]+(?:\.\d+)?)\s*(원|엔|KRW|JPY|USD|EUR)?/i);
    const price = priceM ? Number(priceM[2].replace(/,/g, '')) : 0;
    const currency = priceM ? ({ '₩': 'KRW', '원': 'KRW', '¥': 'JPY', '엔': 'JPY', '$': 'USD', '€': 'EUR' }[priceM[1] || priceM[3]] || (priceM[1] || priceM[3] || '').toUpperCase()) : '';
    const timeNear = idx => { const t = times.filter(x => x.idx >= idx).sort((a, b) => a.idx - b.idx)[0]; return t && t.idx - idx < 80 ? t.time : ''; };
    const res = [];

    // 항공편
    const fno = all.match(/\b([A-Z][A-Z0-9]|[A-Z0-9][A-Z])\s?(\d{2,4})\b(?=[^\n]{0,60}([A-Z]{3}))/);
    const route = all.match(/\b([A-Z]{3})\s*(?:→|->|➝|–|—|-|~|to)\s*([A-Z]{3})\b/);
    if (KW.flight.test(all) && route && dates.length) {
      const legs = [...all.matchAll(/\b([A-Z][A-Z0-9]|[A-Z0-9][A-Z])\s?(\d{2,4})\b[^\n]{0,80}?\b([A-Z]{3})\s*(?:→|->|➝|–|—|-|~|to)\s*([A-Z]{3})\b/g)];
      const list = legs.length ? legs : [[null, fno?.[1] || '', fno?.[2] || '', route[1], route[2]]];
      list.forEach((L, k) => {
        const idx = L.index ?? route.index;
        const d1 = dates.filter(x => x.idx >= idx)[0] || dates[k] || dates[0];
        const tsAfter = times.filter(x => x.idx >= idx).slice(0, 2);
        res.push({
          kind: 'flight', name: `${L[1]}${L[2]} ${L[3]}→${L[4]}`, date: d1?.date || '', time: tsAfter[0]?.time || '', confirmation: conf, price: k ? 0 : price, currency, subject,
          flight: { no: `${L[1]}${L[2]}`, airline: '', from: L[3], to: L[4], dep: d1 ? `${d1.date}T${tsAfter[0]?.time || ''}`.replace(/T$/, '') : '', arr: d1 && tsAfter[1] ? `${d1.date}T${tsAfter[1].time}` : '' },
          guessed: true
        });
      });
      return res;
    }
    // 호텔
    if (KW.hotel.test(all) && /(체크인|check-?in|입실)/i.test(all)) {
      const ciIdx = all.search(/(체크인|check-?in|입실)/i), coIdx = all.search(/(체크아웃|check-?out|퇴실)/i);
      const ci = dates.find(d => d.idx >= ciIdx) || dates[0];
      const co = (coIdx >= 0 && dates.find(d => d.idx >= coIdx && d !== ci)) || dates.find(d => d.date > (ci?.date || '')) || null;
      res.push({ kind: 'hotel', name: guessName(text, 'hotel', subject), date: ci?.date || '', time: ci ? timeNear(ci.idx) : '', endDate: co?.date || '', confirmation: conf, price, currency, subject, guessed: true });
      return res;
    }
    // 박물관·미술관·공연·투어
    if (KW.event.test(all) && dates.length) {
      const d = dates[0];
      res.push({ kind: 'event', name: guessName(text, 'event', subject), date: d.date, time: timeNear(d.idx), confirmation: conf, price, currency, subject, guessed: true });
      return res;
    }
    // 식당
    if (KW.food.test(all) && dates.length) {
      const d = dates[0];
      res.push({ kind: 'food', name: guessName(text, 'food', subject), date: d.date, time: timeNear(d.idx), confirmation: conf, price, currency, subject, guessed: true });
    }
    return res;
  }

  function htmlToText(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script,style,head').forEach(e => e.remove());
    doc.querySelectorAll('br,p,div,tr,li,h1,h2,h3,h4,table').forEach(e => e.insertAdjacentText('afterend', '\n'));
    return (doc.body?.textContent || '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n');
  }

  // 메일 하나 → 예약 목록
  function analyze({ html = '', text = '', subject = '', date = '', id = '' }) {
    let found = [];
    if (html) {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const objs = [];
      doc.querySelectorAll('script[type="application/ld+json"]').forEach(s => { try { flat(JSON.parse(s.textContent), objs); } catch (e) { } });
      microdata(doc).forEach(o => flat(o, objs));
      found = objs.map(o => fromSchema(o, subject)).filter(Boolean);
      if (!text) text = htmlToText(html);
    }
    if (!found.length) found = fromText(text || '', subject, date);
    // 같은 내용 중복 제거
    const seen = new Set();
    return found.filter(b => { const k = b.kind + b.name + b.date + (b.flight?.no || ''); if (seen.has(k)) return false; seen.add(k); return true; })
      .map(b => ({ ...b, id: U.id(8), mailId: id }));
  }

  // ---------- Gmail ----------
  let token = null;
  function loadGis() {
    return new Promise((res, rej) => {
      if (window.google?.accounts?.oauth2) return res();
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.onload = res; s.onerror = rej;
      document.head.appendChild(s);
    });
  }
  async function gmailToken(clientId) {
    if (token && token.exp > Date.now()) return token.v;
    await loadGis();
    return new Promise((res, rej) => {
      const tc = google.accounts.oauth2.initTokenClient({
        client_id: clientId, scope: 'https://www.googleapis.com/auth/gmail.readonly',
        callback: r => { if (r.error) return rej(new Error(r.error)); token = { v: r.access_token, exp: Date.now() + (r.expires_in - 60) * 1000 }; res(token.v); },
        error_callback: e => rej(new Error(e.type || 'popup'))
      });
      tc.requestAccessToken();
    });
  }
  async function gmailSearch(clientId, { from, to, dest } = {}, onProgress) {
    const tok = await gmailToken(clientId);
    const api = (p) => fetch('https://gmail.googleapis.com/gmail/v1/users/me/' + p, { headers: { Authorization: 'Bearer ' + tok } }).then(r => { if (!r.ok) throw new Error('gmail ' + r.status); return r.json(); });
    const words = '(예약 OR 예매 OR 확정 OR 확인 OR 항공권 OR 탑승 OR 여정 OR 입장권 OR 티켓 OR booking OR reservation OR confirmation OR itinerary OR e-ticket OR ticket)';
    let q = `subject:${words} -category:promotions`;
    q += from ? ` after:${new Date(new Date(from) - 300 * 864e5).toISOString().slice(0, 10).replace(/-/g, '/')}` : ' newer_than:1y';
    const list = await api('messages?maxResults=40&q=' + encodeURIComponent(q));
    const ids = (list.messages || []).map(m => m.id);
    const out = [];
    for (let i = 0; i < ids.length; i++) {
      onProgress && onProgress(i + 1, ids.length);
      try {
        const msg = await api('messages/' + ids[i] + '?format=full');
        analyze(parseGmail(msg)).forEach(b => out.push(b));
      } catch (e) { console.warn(e); }
    }
    return out;
  }

  return { analyze, parseEml, parseGmail, gmailSearch, findDates, findTimes, fromText };
})();
