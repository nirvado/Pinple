// 사진 보정·꾸미기: 밝기/대비/채도/색온도, 필터, 자르기·회전, 글자, 스티커, 손그림, 테두리
const PhotoEditor = (() => {
  const esc = U.esc;
  const ASPECT = { orig: 0, '1:1': 1, '4:3': 4 / 3, '3:4': 3 / 4, '16:9': 16 / 9, '9:16': 9 / 16 };
  const FILTERS = {
    none: { label: '원본' },
    vivid: { label: '선명', c: 18, s: 25 },
    bright: { label: '화사', b: 14, s: 18, c: -4 },
    warm: { label: '따뜻', w: 35, s: 8 },
    cool: { label: '시원', w: -35, c: 6 },
    film: { label: '필름', c: -14, s: -18, fade: 26, w: 10 },
    mono: { label: '흑백', gray: 1, c: 10 },
    sepia: { label: '세피아', gray: 1, sepia: 1 }
  };
  const COLORS = ['#ffffff', '#111827', '#ef4444', '#f59e0b', '#fde047', '#22c55e', '#3b82f6', '#a855f7', '#ec4899'];
  const STICKERS = ['❤️', '😍', '😂', '😋', '👍', '✨', '⭐', '🌸', '🍜', '🍣', '🍰', '☕', '🍺', '✈️', '🚄', '🏨', '⛩️', '🗼', '🏖️', '⛰️', '☀️', '🌧️', '📍', '🎉'];
  const TOOLS = [['adj', '조정'], ['filter', '필터'], ['crop', '자르기'], ['text', '글자'], ['sticker', '스티커'], ['draw', '그리기'], ['frame', '테두리']];
  let E = null, root = null, cv = null, raf = 0;

  const snap = () => JSON.stringify({ rot: E.rot, flip: E.flip, aspect: E.aspect, adj: E.adj, filter: E.filter, objs: E.objs, strokes: E.strokes, frame: E.frame });
  function push() { E.hist.push(snap()); if (E.hist.length > 40) E.hist.shift(); }
  function undo() {
    const h = E.hist.pop();
    if (!h) return;
    Object.assign(E, JSON.parse(h));
    E.sel = -1; panel(); draw();
  }

  // 화소 보정: 밝기·대비·채도·색온도 + 필터
  function adjust(g, w, h) {
    const f = FILTERS[E.filter] || {};
    const b = (E.adj.b + (f.b || 0)) * 1.1, c = Math.max(-95, Math.min(95, E.adj.c + (f.c || 0))) * 1.6;
    const s = 1 + (E.adj.s + (f.s || 0)) / 100, wm = (E.adj.w + (f.w || 0)) * 0.35, fade = f.fade || 0;
    if (!b && !c && s === 1 && !wm && !fade && !f.gray) return;
    const cf = (259 * (c + 255)) / (255 * (259 - c));
    const im = g.getImageData(0, 0, w, h), d = im.data;
    for (let i = 0; i < d.length; i += 4) {
      let r = d[i], gg = d[i + 1], bl = d[i + 2];
      r = cf * (r - 128) + 128 + b + wm; gg = cf * (gg - 128) + 128 + b; bl = cf * (bl - 128) + 128 + b - wm;
      const l = 0.299 * r + 0.587 * gg + 0.114 * bl;
      if (f.gray) {
        if (f.sepia) { r = l * 1.07 + 18; gg = l * 0.95 + 6; bl = l * 0.78 - 8; } else r = gg = bl = l;
      } else if (s !== 1) { r = l + (r - l) * s; gg = l + (gg - l) * s; bl = l + (bl - l) * s; }
      if (fade) { r = r * (1 - fade / 255) + fade; gg = gg * (1 - fade / 255) + fade; bl = bl * (1 - fade / 255) + fade; }
      d[i] = r; d[i + 1] = gg; d[i + 2] = bl;
    }
    g.putImageData(im, 0, 0);
  }
  // 회전·반전·자르기·보정을 마친 바탕 그림 (값이 같으면 다시 쓰기)
  function base(maxSide) {
    const k = maxSide + '|' + E.rot + E.flip + E.aspect + JSON.stringify(E.adj) + E.filter;
    if (E.baseKey === k && E.base) return E.base;
    const im = E.src, iw = im.naturalWidth, ih = im.naturalHeight, r = E.rot % 4;
    const rw = r % 2 ? ih : iw, rh = r % 2 ? iw : ih;
    let cw = rw, ch = rh;
    const ar = ASPECT[E.aspect];
    if (ar) { if (rw / rh > ar) cw = rh * ar; else ch = rw / ar; }
    const sc = Math.min(1, maxSide / Math.max(cw, ch));
    const c = E.base && maxSide === E.baseMax ? E.base : document.createElement('canvas');
    c.width = Math.max(1, Math.round(cw * sc)); c.height = Math.max(1, Math.round(ch * sc));
    const g = c.getContext('2d', { willReadFrequently: true });
    g.save();
    g.translate(c.width / 2, c.height / 2);
    g.rotate(r * Math.PI / 2);
    g.scale(E.flip ? -sc : sc, sc);
    g.drawImage(im, -iw / 2, -ih / 2);
    g.restore();
    adjust(g, c.width, c.height);
    E.base = c; E.baseKey = k; E.baseMax = maxSide;
    return c;
  }
  function compose(out, maxSide, preview) {
    const bs = base(maxSide), W = bs.width, H = bs.height, m = Math.min(W, H);
    let l = 0, t = 0, r = 0, b = 0, bg = '#fff';
    if (E.frame === 'white') l = t = r = b = Math.round(m * .045);
    if (E.frame === 'black') { l = t = r = b = Math.round(m * .035); bg = '#111'; }
    if (E.frame === 'polaroid') { l = t = r = Math.round(m * .055); b = Math.round(m * .21); }
    out.width = W + l + r; out.height = H + t + b;
    const g = out.getContext('2d');
    g.fillStyle = bg; g.fillRect(0, 0, out.width, out.height);
    g.drawImage(bs, l, t);
    if (E.frame === 'polaroid' && E.stamp) {
      g.fillStyle = '#374151'; g.textAlign = 'center'; g.textBaseline = 'middle';
      let size = m * .062;
      g.font = `600 ${size}px sans-serif`;
      const tw = g.measureText(E.stamp).width;
      if (tw > W * .96) { size *= W * .96 / tw; g.font = `600 ${size}px sans-serif`; }
      g.fillText(E.stamp, l + W / 2, t + H + b / 2);
    }
    g.save();
    g.beginPath(); g.rect(l, t, W, H); g.clip();
    g.lineCap = g.lineJoin = 'round';
    E.strokes.forEach(s => {
      g.strokeStyle = g.fillStyle = s.c; g.lineWidth = s.w * W;
      g.beginPath();
      if (s.p.length === 1) { g.arc(l + s.p[0][0] * W, t + s.p[0][1] * H, s.w * W / 2, 0, Math.PI * 2); g.fill(); return; }
      s.p.forEach((q, i) => i ? g.lineTo(l + q[0] * W, t + q[1] * H) : g.moveTo(l + q[0] * W, t + q[1] * H));
      g.stroke();
    });
    g.restore();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    E.objs.forEach((o, i) => {
      const size = o.size * W, x = l + o.x * W, y = t + o.y * H;
      g.font = `${o.type === 'text' ? '700 ' : ''}${size}px -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
      const tw = g.measureText(o.text).width;
      if (o.type === 'text') {
        g.lineWidth = Math.max(2, size * .14); g.lineJoin = 'round';
        g.strokeStyle = o.color === '#111827' ? 'rgba(255,255,255,.9)' : 'rgba(0,0,0,.55)';
        g.strokeText(o.text, x, y);
        g.fillStyle = o.color;
      } else g.fillStyle = '#000';
      g.fillText(o.text, x, y);
      o.bb = [(x - tw / 2 - size * .2) / out.width, (y - size * .7) / out.height, (tw + size * .4) / out.width, size * 1.4 / out.height];
      if (preview && i === E.sel) {
        g.save(); g.setLineDash([6, 5]); g.lineWidth = 2; g.strokeStyle = '#fff';
        g.strokeRect(o.bb[0] * out.width, o.bb[1] * out.height, o.bb[2] * out.width, o.bb[3] * out.height);
        g.lineDashOffset = 5; g.strokeStyle = '#2563eb';
        g.strokeRect(o.bb[0] * out.width, o.bb[1] * out.height, o.bb[2] * out.width, o.bb[3] * out.height);
        g.restore();
      }
    });
    E.geom = { l, t, W, H, w: out.width, h: out.height };
  }
  function draw() { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { if (E) compose(cv, 900, true); }); }

  // ---------- 화면 ----------
  const swatches = (cur, act) => `<div class="pe-colors">${COLORS.map(c => `<button data-e="${act}" data-c="${c}" class="${c === cur ? 'on' : ''}" style="background:${c}"></button>`).join('')}</div>`;
  const slider = (key, label, v, min = -100, max = 100) => `<label class="pe-sl"><span>${label}</span><input type="range" min="${min}" max="${max}" value="${v}" data-s="${key}"><b>${v}</b></label>`;
  function panel() {
    const o = E.objs[E.sel];
    let h = '';
    if (o && (E.tool === 'text' || E.tool === 'sticker')) {
      h += `<div class="pe-row"><label class="pe-sl grow"><span>크기</span><input type="range" min="3" max="40" value="${Math.round(o.size * 100)}" data-s="osize"><b></b></label>
        <button class="btn sm bad" data-e="delObj">지우기</button></div>${o.type === 'text' ? swatches(o.color, 'ocolor') : ''}`;
    }
    if (E.tool === 'adj') h += slider('b', '밝기', E.adj.b) + slider('c', '대비', E.adj.c) + slider('s', '채도', E.adj.s) + slider('w', '색온도', E.adj.w)
      + `<div class="pe-row"><button class="btn sm" data-e="resetAdj">조정 초기화</button></div>`;
    if (E.tool === 'filter') h += `<div class="pe-chips">${Object.entries(FILTERS).map(([k, f]) => `<button class="chip ${E.filter === k ? 'on' : ''}" data-e="filter" data-v="${k}">${f.label}</button>`).join('')}</div>`;
    if (E.tool === 'crop') h += `<div class="pe-chips">${Object.keys(ASPECT).map(k => `<button class="chip ${E.aspect === k ? 'on' : ''}" data-e="aspect" data-v="${k}">${k === 'orig' ? '원본 비율' : k}</button>`).join('')}</div>
      <div class="pe-row"><button class="btn sm" data-e="rot">⟳ 90° 회전</button><button class="btn sm" data-e="flip">⇋ 좌우 반전</button></div>`;
    if (E.tool === 'text' && !o) h += `<div class="pe-row"><input type="text" id="pe_text" class="grow" maxlength="40" placeholder="넣을 글자"><button class="btn sm pri" data-e="addText">넣기</button></div>${swatches(E.textColor, 'tcolor')}
      <div class="small pe-hint">넣은 글자는 끌어서 옮기고, 눌러서 크기·색을 바꿔요.</div>`;
    if (E.tool === 'sticker' && !o) h += `<div class="pe-stickers">${STICKERS.map(s => `<button data-e="addSticker" data-v="${s}">${s}</button>`).join('')}</div>`;
    if (E.tool === 'draw') h += swatches(E.pen.c, 'pcolor') + `<div class="pe-row"><label class="pe-sl grow"><span>굵기</span><input type="range" min="2" max="40" value="${Math.round(E.pen.w * 1000)}" data-s="pen"><b></b></label>
      <button class="btn sm" data-e="clearDraw">그림 지우기</button></div>`;
    if (E.tool === 'frame') h += `<div class="pe-chips">${[['none', '없음'], ['white', '흰 테두리'], ['polaroid', '폴라로이드'], ['black', '검정 테두리']].map(([k, n]) => `<button class="chip ${E.frame === k ? 'on' : ''}" data-e="frame" data-v="${k}">${n}</button>`).join('')}</div>
      ${E.frame === 'polaroid' ? `<div class="pe-row"><input type="text" id="pe_stamp" class="grow" maxlength="40" value="${esc(E.stamp)}" placeholder="아래에 들어갈 글"></div>` : ''}`;
    root.querySelector('.pe-panel').innerHTML = h;
    root.querySelectorAll('.pe-tools button').forEach(b => b.classList.toggle('on', b.dataset.v === E.tool));
    root.querySelector('[data-e=undo]').disabled = !E.hist.length;
  }
  function norm(ev) {
    const rc = cv.getBoundingClientRect(), gm = E.geom;
    const px = (ev.clientX - rc.left) / rc.width, py = (ev.clientY - rc.top) / rc.height;
    return { px, py, x: (px * gm.w - gm.l) / gm.W, y: (py * gm.h - gm.t) / gm.H };
  }
  function hit(q) {
    for (let i = E.objs.length - 1; i >= 0; i--) { const b = E.objs[i].bb; if (b && q.px >= b[0] && q.px <= b[0] + b[2] && q.py >= b[1] && q.py <= b[1] + b[3]) return i; }
    return -1;
  }
  function pointer() {
    let drag = null;
    cv.addEventListener('pointerdown', ev => {
      ev.preventDefault();
      const q = norm(ev);
      if (E.tool === 'draw') {
        push();
        drag = { stroke: { c: E.pen.c, w: E.pen.w, p: [[q.x, q.y]] } };
        E.strokes.push(drag.stroke);
      } else {
        const i = hit(q), was = E.sel;
        E.sel = i;
        if (i >= 0) {
          const o = E.objs[i];
          drag = { o, dx: o.x - q.x, dy: o.y - q.y, moved: false };
          if (o.type === 'text' && E.tool !== 'text') E.tool = 'text';
          if (o.type === 'emoji' && E.tool !== 'sticker') E.tool = 'sticker';
        }
        if (i !== was) panel();
      }
      try { cv.setPointerCapture(ev.pointerId); } catch (e) { }
      draw();
    });
    cv.addEventListener('pointermove', ev => {
      if (!drag) return;
      const q = norm(ev);
      if (drag.stroke) drag.stroke.p.push([q.x, q.y]);
      else {
        if (!drag.moved) { push(); drag.moved = true; panel(); }
        drag.o.x = Math.max(0, Math.min(1, q.x + drag.dx)); drag.o.y = Math.max(0, Math.min(1, q.y + drag.dy));
      }
      draw();
    });
    const end = () => { if (drag?.stroke) panel(); drag = null; };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
  }
  function addObj(o) { push(); E.objs.push(o); E.sel = E.objs.length - 1; panel(); draw(); }
  const ACT = {
    cancel() { close(); },
    undo,
    tool(d) { E.tool = d.v; if (!['text', 'sticker'].includes(d.v)) E.sel = -1; else if (E.objs[E.sel] && (E.objs[E.sel].type === 'text') !== (d.v === 'text')) E.sel = -1; panel(); draw(); },
    filter(d) { push(); E.filter = d.v; panel(); draw(); },
    aspect(d) { push(); E.aspect = d.v; panel(); draw(); },
    rot() { push(); E.rot = (E.rot + 1) % 4; draw(); panel(); },
    flip() { push(); E.flip = !E.flip; draw(); panel(); },
    resetAdj() { push(); E.adj = { b: 0, c: 0, s: 0, w: 0 }; panel(); draw(); },
    frame(d) { push(); E.frame = d.v; panel(); draw(); },
    tcolor(d) { E.textColor = d.c; panel(); },
    pcolor(d) { E.pen.c = d.c; panel(); },
    ocolor(d) { push(); E.objs[E.sel].color = d.c; panel(); draw(); },
    addText() {
      const el = root.querySelector('#pe_text'), text = el.value.trim();
      if (!text) return el.focus();
      addObj({ type: 'text', text, x: .5, y: .5, size: .09, color: E.textColor });
    },
    addSticker(d) { addObj({ type: 'emoji', text: d.v, x: .3 + Math.random() * .4, y: .3 + Math.random() * .4, size: .16 }); },
    delObj() { push(); E.objs.splice(E.sel, 1); E.sel = -1; panel(); draw(); },
    clearDraw() { if (!E.strokes.length) return; push(); E.strokes = []; panel(); draw(); },
    async orig() {
      if (!confirm('처음 찍은 사진으로 되돌릴까요? 지금까지의 보정이 사라져요.')) return;
      const o = await Media.get(E.id, 'o');
      if (!o) return Journal.ctx.toast('원본이 없어요');
      E.src = await Journal.loadImg(o);
      Object.assign(E, fresh(), { hist: [], base: null, baseKey: '', restore: o });
      panel(); draw();
    },
    async save() {
      const btn = root.querySelector('[data-e=save]');
      btn.disabled = true; btn.textContent = '저장 중…';
      try {
        E.sel = -1;
        const big = document.createElement('canvas');
        compose(big, 1280, false);
        const f = big.toDataURL('image/jpeg', .85);
        const th = document.createElement('canvas'), sc = Math.min(1, 240 / Math.max(big.width, big.height));
        th.width = Math.round(big.width * sc); th.height = Math.round(big.height * sc);
        th.getContext('2d').drawImage(big, 0, 0, th.width, th.height);
        const data = { t: th.toDataURL('image/jpeg', .72), f };
        // 처음 보정할 때 원본을 따로 남겨 둠
        if (!(await Media.get(E.id, 'o'))) data.o = E.first;
        const ed = Date.now();
        const ok = await Media.put(E.id, data, ed);
        Store.patch({ [`photos/${E.id}/ed`]: ed, [`photos/${E.id}/w`]: big.width, [`photos/${E.id}/h`]: big.height });
        const id = E.id;
        close();
        Journal.ctx.toast(ok ? '보정한 사진을 저장했어요' : '이 기기에 저장했어요. 연결되면 가족에게 올라가요', 2600);
        Journal.photoModal(id);
      } catch (e) { console.warn(e); btn.disabled = false; btn.textContent = '저장'; Journal.ctx.toast('저장하지 못했어요'); }
    }
  };
  const fresh = () => ({ rot: 0, flip: false, aspect: 'orig', adj: { b: 0, c: 0, s: 0, w: 0 }, filter: 'none', objs: [], strokes: [], frame: 'none', sel: -1 });

  async function open(id) {
    const p = Store.state.photos[id];
    const f = await Media.get(id, 'f', p.ed);
    if (!f) throw new Error('사진을 아직 내려받지 못했어요');
    const src = await Journal.loadImg(f);
    const place = p.placeId && Store.state.places[p.placeId];
    const d = new Date(p.at);
    E = { id, src, first: f, ...fresh(), tool: 'adj', hist: [], pen: { c: '#ef4444', w: .012 }, textColor: '#ffffff',
      stamp: `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}${place ? ' · ' + place.name : p.caption ? ' · ' + p.caption : ''}`.slice(0, 40) };
    root = document.createElement('div');
    root.className = 'pe';
    root.innerHTML = `<div class="pe-top"><button class="btn sm" data-e="cancel">취소</button><span class="grow"></span>
        <button class="btn sm" data-e="undo">↩ 되돌리기</button><button class="btn sm" data-e="orig">원본으로</button><button class="btn sm pri" data-e="save">저장</button></div>
      <div class="pe-stage"><canvas></canvas></div>
      <div class="pe-panel"></div>
      <div class="pe-tools">${TOOLS.map(([k, n]) => `<button data-e="tool" data-v="${k}">${n}</button>`).join('')}</div>`;
    document.body.appendChild(root);
    cv = root.querySelector('canvas');
    root.addEventListener('click', ev => {
      const el = ev.target.closest('[data-e]');
      if (el && ACT[el.dataset.e]) { ev.preventDefault(); ev.stopPropagation(); ACT[el.dataset.e]({ ...el.dataset }); }
    });
    let sliding = false;
    root.addEventListener('input', ev => {
      const t = ev.target, k = t.dataset.s;
      if (t.id === 'pe_stamp') { E.stamp = t.value; return draw(); }
      if (!k) return;
      if (!sliding && k !== 'pen') { push(); sliding = true; root.querySelector('[data-e=undo]').disabled = false; }
      const v = +t.value;
      if (k === 'osize') { if (E.objs[E.sel]) E.objs[E.sel].size = v / 100; }
      else if (k === 'pen') E.pen.w = v / 1000;
      else { E.adj[k] = v; t.nextElementSibling.textContent = v; }
      draw();
    });
    root.addEventListener('change', () => { sliding = false; });
    root.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.id === 'pe_text') ACT.addText(); });
    pointer();
    panel();
    compose(cv, 900, true);
  }
  function close() {
    cancelAnimationFrame(raf);
    if (root) root.remove();
    root = cv = E = null;
  }
  return { open, close, get state() { return E; } };
})();
