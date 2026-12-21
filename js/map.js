// 지도 어댑터: Google Maps 키가 있으면 구글 지도 + Places, 없으면 OpenStreetMap(Leaflet) + Nominatim/Overpass
const MapView = (() => {
  let impl = null;
  let clickCb = null;
  const DEFAULT = { lat: 37.5665, lng: 126.978 };

  // ---------- 공통: OSM 검색 ----------
  async function osmSearch(q, near) {
    const p = new URLSearchParams({ q, format: 'jsonv2', limit: '10', 'accept-language': 'ko', addressdetails: '0', extratags: '1' });
    if (near) {
      const d = 0.6;
      p.set('viewbox', [near.lng - d, near.lat + d, near.lng + d, near.lat - d].join(','));
    }
    const r = await fetch('https://nominatim.openstreetmap.org/search?' + p);
    const arr = await r.json();
    return arr.map(x => ({
      name: x.name || x.display_name.split(',')[0],
      address: x.display_name,
      lat: +x.lat, lng: +x.lon,
      placeId: 'osm:' + x.osm_type + x.osm_id,
      types: [x.category, x.type, x.extratags?.cuisine || ''].filter(Boolean)
    }));
  }
  async function osmNearbyFood(c, radius = 900) {
    const q = `[out:json][timeout:20];(nwr["amenity"~"^(restaurant|cafe|fast_food|ice_cream|pub|bar)$"]["name"](around:${radius},${c.lat},${c.lng});nwr["shop"~"^(bakery|pastry|confectionery)$"]["name"](around:${radius},${c.lat},${c.lng}););out center 80;`;
    const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    const j = await r.json();
    return (j.elements || []).map(e => {
      const t = e.tags || {};
      const lat = e.lat ?? e.center?.lat, lng = e.lon ?? e.center?.lon;
      return {
        name: t['name:ko'] || t.name, address: [t['addr:city'], t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' '),
        lat, lng, placeId: 'osm:' + e.type + e.id,
        types: [t.amenity, t.shop, ...(t.cuisine || '').split(/[;,]/)].filter(Boolean)
      };
    }).filter(x => x.lat && x.name);
  }

  // ---------- Leaflet ----------
  function leaflet(el, center) {
    const map = L.map(el, { zoomControl: true }).setView([center.lat, center.lng], 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; OpenStreetMap'
    }).addTo(map);
    let layer = L.layerGroup().addTo(map);
    const pop = L.popup({ maxWidth: 280 });
    map.on('click', async e => {
      if (!clickCb) return;
      const { lat, lng } = e.latlng;
      try {
        const p = new URLSearchParams({ lat, lon: lng, format: 'jsonv2', zoom: '18', 'accept-language': 'ko', extratags: '1' });
        const x = await fetch('https://nominatim.openstreetmap.org/reverse?' + p).then(r => r.json());
        if (!x || !x.name) return;
        clickCb({ name: x.name, address: x.display_name || '', lat: +x.lat, lng: +x.lon, placeId: 'osm:' + (x.osm_type || '').charAt(0).toUpperCase() + x.osm_id,
          types: [x.category, x.type, x.extratags?.cuisine || ''].filter(Boolean) });
      } catch (err) { console.warn(err); }
    });
    return {
      kind: 'osm',
      popup(pos, html) { pop.setLatLng([pos.lat, pos.lng]).setContent(html).openOn(map); },
      closePopup() { map.closePopup(); },
      setCenter(c, z = 13) { map.setView([c.lat, c.lng], z); },
      draw({ markers = [], lines = [], tags = [] }) {
        layer.clearLayers();
        lines.forEach(l => {
          if (l.points.length > 1) L.polyline(l.points.map(p => [p.lat, p.lng]), { color: l.color || '#2563eb', weight: 4, opacity: .75, dashArray: l.dash ? '6 8' : null }).addTo(layer);
        });
        tags.forEach(t => L.marker([t.lat, t.lng], { interactive: false, zIndexOffset: 500, icon: L.divIcon({ className: '', iconSize: null, html: `<div class="daytag" style="background:${t.color || '#2563eb'}">${U.esc(t.text)}</div>` }) }).addTo(layer));
        markers.forEach(m => {
          const icon = L.divIcon({ className: '', iconSize: [28, 28], iconAnchor: [14, 28], popupAnchor: [0, -26], html: `<div class="pin" style="background:${m.color || '#2563eb'}"><span>${U.esc(m.label || '')}</span></div>` });
          const mk = L.marker([m.lat, m.lng], { icon, zIndexOffset: m.z || 0 }).addTo(layer);
          if (m.html) mk.bindPopup(() => typeof m.html === 'function' ? m.html() : m.html);
          else if (m.title) mk.bindPopup(`<b>${U.esc(m.title)}</b>${m.sub ? '<br>' + U.esc(m.sub) : ''}<br><a href="${U.gmapsLink(m.place || m)}" target="_blank" rel="noopener">구글 지도에서 보기</a>`);
        });
      },
      fit(points) {
        if (!points.length) return;
        if (points.length === 1) return map.setView([points[0].lat, points[0].lng], 14);
        map.fitBounds(points.map(p => [p.lat, p.lng]), { padding: [30, 30], maxZoom: 15 });
      },
      center() { const c = map.getCenter(); return { lat: c.lat, lng: c.lng }; },
      invalidate() { map.invalidateSize(); },
      search: osmSearch,
      nearbyFood: osmNearbyFood
    };
  }

  // ---------- Google ----------
  function loadGoogle(key) {
    return new Promise((res, rej) => {
      if (window.google?.maps?.importLibrary) return res();
      window.__gmReady = res;
      const s = document.createElement('script');
      s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&language=ko&loading=async&callback=__gmReady`;
      s.async = true;
      s.onerror = rej;
      document.head.appendChild(s);
      setTimeout(() => rej(new Error('timeout')), 12000);
    });
  }
  async function google_(el, center) {
    const { Map } = await google.maps.importLibrary('maps');
    const { Place } = await google.maps.importLibrary('places');
    const map = new Map(el, { center, zoom: 12, mapTypeControl: false, streetViewControl: false, fullscreenControl: false, clickableIcons: true });
    let objs = [];
    const info = new google.maps.InfoWindow();
    const FIELDS = ['id', 'displayName', 'formattedAddress', 'location', 'types', 'primaryType', 'rating', 'userRatingCount', 'priceLevel', 'priceRange'];
    const priceOf = p => U.priceText(p.priceLevel, p.priceRange);
    const conv = p => ({
      name: p.displayName, address: p.formattedAddress || '', lat: p.location.lat(), lng: p.location.lng(),
      placeId: p.id, types: [p.primaryType, ...(p.types || [])].filter(Boolean), rating: p.rating, ratingCount: p.userRatingCount, price: priceOf(p)
    });
    map.addListener('click', async e => {
      if (!e.placeId || !clickCb) return;
      e.stop();
      try {
        const p = new Place({ id: e.placeId, requestedLanguage: 'ko' });
        await p.fetchFields({ fields: FIELDS });
        clickCb(conv(p));
      } catch (err) { console.warn(err); }
    });
    return {
      kind: 'google',
      async price(placeId) {
        const p = new Place({ id: placeId });
        await p.fetchFields({ fields: ['priceLevel', 'priceRange', 'rating', 'userRatingCount'] });
        return { price: priceOf(p), rating: p.rating, ratingCount: p.userRatingCount };
      },
      popup(pos, html) { info.setContent(html); info.setPosition(pos); info.open({ map }); },
      closePopup() { info.close(); },
      setCenter(c, z = 13) { map.setCenter(c); map.setZoom(z); },
      draw({ markers = [], lines = [], tags = [] }) {
        objs.forEach(o => o.setMap(null));
        objs = [];
        lines.forEach(l => {
          if (l.points.length < 2) return;
          objs.push(new google.maps.Polyline({
            map, path: l.points, strokeColor: l.color || '#2563eb', strokeOpacity: l.dash ? 0 : .8, strokeWeight: 4,
            icons: l.dash ? [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: 1, scale: 3 }, offset: '0', repeat: '14px' }] : []
          }));
        });
        tags.forEach(t => {
          const w = Math.max(60, t.text.length * 12 + 16), esc = t.text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
          const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="26"><rect x="1" y="1" width="${w - 2}" height="22" rx="11" fill="${t.color || '#2563eb'}" stroke="#fff" stroke-width="2"/><text x="${w / 2}" y="16" font-size="12" font-weight="700" fill="#fff" text-anchor="middle" font-family="sans-serif">${esc}</text></svg>`;
          objs.push(new google.maps.Marker({ map, position: { lat: t.lat, lng: t.lng }, clickable: false, zIndex: 900, icon: { url: 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg), scaledSize: new google.maps.Size(w, 26), anchor: new google.maps.Point(w / 2, 13) } }));
        });
        markers.forEach(m => {
          const mk = new google.maps.Marker({
            map, position: { lat: m.lat, lng: m.lng }, zIndex: 100 + (m.z || 0),
            label: m.label ? { text: String(m.label), color: '#fff', fontSize: '12px', fontWeight: '700' } : undefined,
            icon: { path: google.maps.SymbolPath.CIRCLE, scale: 13, fillColor: m.color || '#2563eb', fillOpacity: 1, strokeColor: '#fff', strokeWeight: 2 }
          });
          if (m.title) mk.addListener('click', () => {
            info.setContent(m.html ? (typeof m.html === 'function' ? m.html() : m.html) : `<b>${U.esc(m.title)}</b>${m.sub ? '<br>' + U.esc(m.sub) : ''}<br><a href="${U.gmapsLink(m.place || m)}" target="_blank" rel="noopener">구글 지도에서 보기</a>`);
            info.open({ map, anchor: mk });
          });
          objs.push(mk);
        });
      },
      fit(points) {
        if (!points.length) return;
        if (points.length === 1) { map.setCenter(points[0]); map.setZoom(15); return; }
        const b = new google.maps.LatLngBounds();
        points.forEach(p => b.extend(p));
        map.fitBounds(b, 40);
      },
      center() { const c = map.getCenter(); return { lat: c.lat(), lng: c.lng() }; },
      invalidate() { },
      async search(q, near) {
        const req = { textQuery: q, fields: FIELDS, language: 'ko', maxResultCount: 10 };
        if (near) req.locationBias = { center: near, radius: 30000 };
        const { places } = await Place.searchByText(req);
        return (places || []).map(conv);
      },
      async nearbyFood(c, radius = 900) {
        // 인기순 + 가까운순 두 번 찾아서 합침 (한 번에 최대 20곳이라 평점 필터 후 너무 적어지지 않게)
        const one = rankPreference => Place.searchNearby({
          fields: FIELDS, language: 'ko', maxResultCount: 20, rankPreference,
          locationRestriction: { center: c, radius },
          includedPrimaryTypes: ['restaurant', 'cafe', 'coffee_shop', 'bakery', 'dessert_shop', 'ramen_restaurant', 'sushi_restaurant', 'japanese_restaurant', 'korean_restaurant', 'chinese_restaurant', 'italian_restaurant', 'pizza_restaurant', 'hamburger_restaurant', 'seafood_restaurant', 'steak_house', 'barbecue_restaurant', 'fast_food_restaurant', 'pastry_shop', 'ice_cream_shop', 'brunch_restaurant', 'thai_restaurant', 'vietnamese_restaurant', 'indian_restaurant', 'french_restaurant']
        }).then(r => r.places || []);
        const [a, b] = await Promise.all([one('POPULARITY'), one('DISTANCE').catch(() => [])]);
        const seen = new Set();
        return [...a, ...b].filter(p => !seen.has(p.id) && seen.add(p.id)).map(conv);
      }
    };
  }

  async function init(el, center) {
    center = center || DEFAULT;
    const key = Store.cfg().googleMapsApiKey;
    if (key) {
      try {
        await loadGoogle(key);
        impl = await google_(el, center);
        return impl;
      } catch (e) {
        console.warn('Google Maps 로드 실패, OSM으로 전환', e);
        el.innerHTML = '';
      }
    }
    impl = leaflet(el, center);
    return impl;
  }

  return {
    init,
    get kind() { return impl?.kind; },
    draw: o => impl?.draw(o),
    fit: p => impl?.fit(p),
    setCenter: (c, z) => impl?.setCenter(c, z),
    center: () => impl?.center() || DEFAULT,
    invalidate: () => impl?.invalidate(),
    onPlaceClick(cb) { clickCb = cb; },
    price: id => impl?.price ? impl.price(id) : Promise.resolve({}),
    popup: (pos, html) => impl?.popup(pos, html),
    closePopup: () => impl?.closePopup(),
    async search(q, near) {
      try { return await impl.search(q, near); }
      catch (e) { console.warn(e); if (impl.kind === 'google') return osmSearch(q, near); throw e; }
    },
    async nearbyFood(c, r) {
      try { return await impl.nearbyFood(c, r); }
      catch (e) { console.warn(e); if (impl.kind === 'google') return osmNearbyFood(c, r); throw e; }
    }
  };
})();
