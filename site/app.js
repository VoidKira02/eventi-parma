'use strict';

(() => {
  const CENTRO_DEFAULT = { lat: 44.8015, lng: 10.3279, nome: 'Parma centro' };
  const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
  const STYLE_FALLBACK = 'https://tiles.openfreemap.org/styles/dark';
  const ORIZZONTE_RICORRENTI = 120; // giorni
  const DEMO = new URLSearchParams(location.search).has('demo');

  const CATEGORIE = {
    musica:         { label: 'Musica',      color: '#a78bfa' },
    nightlife:      { label: 'Serata',      color: '#f472b6' },
    festa:          { label: 'Festa',       color: '#fb923c' },
    mercato:        { label: 'Mercatino',   color: '#facc15' },
    cultura:        { label: 'Cultura',     color: '#22d3ee' },
    enogastronomia: { label: 'Cibo e vino', color: '#f87171' },
    sport:          { label: 'Sport',       color: '#4ade80' },
    altro:          { label: 'Altro',       color: '#94a3b8' },
  };
  const PUBBLICO_ESCLUSO = new Set(['bambini', 'anziani']);
  const FONTE_LABEL = { sito: 'dal sito', post: 'da un post Instagram', storia: 'da una storia Instagram' };

  const state = {
    eventi: [],
    meta: {},
    centro: CENTRO_DEFAULT,
    range: 'tutti',
    custom: null,
    soloGratis: false,
    sort: 'data',
    view: 'mappa',
    pos: null,
    posNegata: false,
    loaded: false,
    mapFitted: false,
    venue: null,
  };

  // ---------- utilità ----------
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* non disponibile */ } },
  };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = (u) => {
    if (!u) return null;
    try {
      const x = new URL(u, location.href);
      return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : null;
    } catch { return null; }
  };
  const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
  const safeColor = (c) => (/^#[0-9a-f]{3,8}$/i.test(c) ? c : '#94a3b8');

  // ---------- date ----------
  const parseDay = (s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
  };
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const sameDay = (a, b) => +startOfDay(a) === +startOfDay(b);
  const toISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const fmtDay = new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short' });
  const fmtShort = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short' });
  const fmtMonth = new Intl.DateTimeFormat('it-IT', { month: 'short' });
  const fmtWeekLong = new Intl.DateTimeFormat('it-IT', { weekday: 'long' });
  const fmtDayMonthLong = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long' });
  const fmtFull = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
  const fmtUpdated = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const oggi = () => startOfDay(new Date());

  function rangeFor(key) {
    const t = oggi();
    switch (key) {
      case 'oggi': return [t, t];
      case 'domani': { const d = addDays(t, 1); return [d, d]; }
      case 'weekend': {
        const dow = t.getDay(); // 0 = domenica
        if (dow === 0) return [t, t];
        if (dow === 5 || dow === 6) return [t, addDays(t, 7 - dow)];
        return [addDays(t, 5 - dow), addDays(t, 7 - dow)]; // venerdì → domenica
      }
      case '7giorni': return [t, addDays(t, 6)];
      case 'custom': return state.custom ? [state.custom.from, state.custom.to] : [t, null];
      default: return [t, null];
    }
  }

  function giorniLabel(list) {
    const parts = [];
    let cur = null;
    for (const g of list) {
      const k = g.getFullYear() * 12 + g.getMonth();
      if (!cur || cur.k !== k) { cur = { k, days: [], month: fmtMonth.format(g) }; parts.push(cur); }
      cur.days.push(g.getDate());
    }
    // tre o più giorni di fila diventano "12–23"
    const compatta = (days) => {
      const out = [];
      for (let i = 0; i < days.length;) {
        let j = i;
        while (j + 1 < days.length && days[j + 1] === days[j] + 1) j++;
        if (j - i >= 2) out.push(`${days[i]}–${days[j]}`);
        else for (let x = i; x <= j; x++) out.push(String(days[x]));
        i = j + 1;
      }
      return out.join(', ');
    };
    return parts.map((p) => `${compatta(p.days)} ${p.month}`).join(' · ');
  }
  function dateLabel(e) {
    if (e._giorni && e._giorni.length > 1) {
      const futuri = e._giorni.filter((g) => g >= oggi());
      return giorniLabel(futuri.length ? futuri : e._giorni);
    }
    if (sameDay(e._start, e._end)) return cap(fmtDay.format(e._start));
    return `${cap(fmtDay.format(e._start))} – ${fmtDay.format(e._end)}`;
  }
  function timeLabel(e) {
    if (e.ora_inizio && e.ora_fine) return `${e.ora_inizio}–${e.ora_fine}`;
    if (e.ora_inizio) return `ore ${e.ora_inizio}`;
    return 'orario non indicato: controlla la fonte';
  }
  function dayHeader(d) {
    const t = oggi();
    if (sameDay(d, t)) return { big: 'Oggi', small: fmtFull.format(d) };
    if (sameDay(d, addDays(t, 1))) return { big: 'Domani', small: fmtFull.format(d) };
    return { big: fmtWeekLong.format(d), small: fmtDayMonthLong.format(d) };
  }

  // ---------- distanze e posizione ----------
  function distanzaKm(a, b) {
    const R = 6371;
    const rad = (x) => (x * Math.PI) / 180;
    const dLat = rad(b.lat - a.lat);
    const dLng = rad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  const fmtKm = (km) => (km < 1 ? `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m` : `${km.toLocaleString('it-IT', { maximumFractionDigits: km < 10 ? 1 : 0 })} km`);
  const origine = () => state.pos || state.centro;

  function chiediPosizione() {
    return new Promise((resolve) => {
      if (!('geolocation' in navigator)) { state.posNegata = true; resolve(null); return; }
      navigator.geolocation.getCurrentPosition(
        (p) => { state.pos = { lat: p.coords.latitude, lng: p.coords.longitude }; state.posNegata = false; resolve(state.pos); },
        () => { state.posNegata = true; resolve(null); },
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 5 * 60 * 1000 },
      );
    });
  }

  // ---------- dati ----------
  function normalizza(e) {
    if (!e || typeof e !== 'object' || !e.titolo) return null;
    if (PUBBLICO_ESCLUSO.has(e.per_chi)) return null;
    let giorni = Array.isArray(e.giorni) ? e.giorni.map(parseDay).filter(Boolean).sort((a, b) => a - b) : null;
    if (giorni && !giorni.length) giorni = null;
    const start = giorni ? giorni[0] : parseDay(e.data_inizio);
    if (!start) return null;
    let end = giorni ? giorni[giorni.length - 1] : (parseDay(e.data_fine) || start);
    if (end < start) end = start;
    const lat = Number(e.luogo?.lat);
    const lng = Number(e.luogo?.lng);
    const hasPos = e.luogo?.lat != null && e.luogo?.lng != null && Number.isFinite(lat) && Number.isFinite(lng);
    const id = String(e.id ?? `${e.titolo}-${e.data_inizio}`);
    return {
      ...e,
      id,
      _start: start,
      _end: end,
      _giorni: giorni,
      _lat: hasPos ? lat : null,
      _lng: hasPos ? lng : null,
      _venue: hasPos ? `${lat.toFixed(4)},${lng.toFixed(4)}` : `nopos:${id}`,
      _cat: CATEGORIE[e.categoria] ? e.categoria : 'altro',
      _gratis: e.gratis === true || /^(gratis|gratuito|ingresso (libero|gratuito))/i.test(e.prezzo || ''),
    };
  }

  function primaDomenica(y, m) {
    const first = new Date(y, m, 1);
    return new Date(y, m, 1 + ((7 - first.getDay()) % 7));
  }
  function espandiRicorrenti(defs) {
    const t = oggi();
    const limite = addDays(t, ORIZZONTE_RICORRENTI);
    const out = [];
    for (const r of defs || []) {
      if (r?.regola !== 'prima_domenica_del_mese') continue;
      for (let i = 0; i <= 5; i++) {
        const d = primaDomenica(t.getFullYear(), t.getMonth() + i);
        if (d < t || d > limite) continue;
        const iso = toISO(d);
        out.push({ ...r, id: `${r.id}-${iso}`, data_inizio: iso, data_fine: null, giorni: null, ricorrente: true, _serie: r.id });
      }
    }
    return out;
  }

  function visibili() {
    const t = oggi();
    const [from, to] = rangeFor(state.range);
    const effFrom = from > t ? from : t;
    const o = origine();
    const out = [];
    const serieViste = new Set(); // degli eventi ricorrenti mostro solo la prossima data
    for (const e of state.eventi) {
      if (state.soloGratis && !e._gratis) continue;
      let eff;
      if (e._giorni) {
        eff = e._giorni.find((g) => g >= effFrom && (to === null || g <= to));
        if (!eff) continue;
      } else {
        if (e._end < effFrom || (to !== null && e._start > to)) continue;
        eff = e._start > effFrom ? e._start : effFrom;
      }
      if (e._serie) {
        if (serieViste.has(e._serie)) continue;
        serieViste.add(e._serie);
      }
      out.push({ e, eff, km: e._lat != null ? distanzaKm(o, { lat: e._lat, lng: e._lng }) : null });
    }
    return out;
  }

  const byDate = (a, b) => (+a.eff - +b.eff)
    || (a.e.ora_inizio || '24:00').localeCompare(b.e.ora_inizio || '24:00')
    || a.e.titolo.localeCompare(b.e.titolo, 'it');
  const byDist = (a, b) => ((a.km ?? Infinity) - (b.km ?? Infinity)) || byDate(a, b);

  // ---------- schede evento ----------
  function badgesHtml(e) {
    let b = '';
    if (e._gratis) b += '<span class="badge free">Gratis</span>';
    else if (e.prezzo) b += `<span class="badge">${esc(e.prezzo)}</span>`;
    if (e.ricorrente) b += '<span class="badge rec">ogni 1ª domenica</span>';
    else if (e._giorni && e._giorni.length > 1) b += `<span class="badge">${esc(giorniLabel(e._giorni.filter((g) => g >= oggi())))}</span>`;
    else if (!sameDay(e._start, e._end)) {
      const al = [1, 8, 11].includes(e._end.getDate()) ? "all'" : 'al ';
      b += `<span class="badge">fino ${al}${esc(fmtShort.format(e._end))}</span>`;
    }
    if (e.affidabilita === 'bassa') b += '<span class="badge warn">da verificare</span>';
    return b;
  }

  function cardHtml(it, mode) {
    const { e } = it;
    const cat = CATEGORIE[e._cat];
    const luogo = [e.luogo?.nome, e.luogo?.comune].filter(Boolean).join(' · ');
    let when;
    if (mode === 'data') {
      when = e.ora_inizio
        ? `${esc(e.ora_inizio)}${e.ora_fine ? `<span class="to">–${esc(e.ora_fine)}</span>` : ''}`
        : 'Vedi orari';
    } else {
      const t = oggi();
      const giorno = sameDay(it.eff, t) ? 'Oggi' : sameDay(it.eff, addDays(t, 1)) ? 'Domani' : cap(fmtDay.format(it.eff));
      when = `${esc(giorno)}${e.ora_inizio ? ` · ${esc(e.ora_inizio)}` : ''}`;
    }
    const showKm = it.km != null && (state.pos || state.sort === 'distanza');
    const badges = badgesHtml(e);
    return `
      <button type="button" class="card-btn" data-open="${esc(e.id)}" style="--c:${cat.color}">
        <div class="card-top">
          <span class="when">${when}</span>
          <span class="cat"><i></i>${esc(cat.label)}</span>
          ${showKm ? `<span class="km">${esc(fmtKm(it.km))}</span>` : ''}
        </div>
        <h3>${esc(e.titolo)}</h3>
        <p class="place">${esc(luogo)}</p>
        ${badges ? `<div class="badges">${badges}</div>` : ''}
      </button>`;
  }

  function renderList(items) {
    let html = '';
    if (state.sort === 'data') {
      let last = null;
      for (const it of items) {
        const k = toISO(it.eff);
        if (k !== last) {
          const h = dayHeader(it.eff);
          html += `<li class="day"><span class="day-big">${esc(h.big)}</span><span class="day-small">${esc(h.small)}</span></li>`;
          last = k;
        }
        html += `<li>${cardHtml(it, 'data')}</li>`;
      }
    } else {
      for (const it of items) html += `<li>${cardHtml(it, 'distanza')}</li>`;
    }
    $('#list').innerHTML = html;
    $('#empty').hidden = !state.loaded || items.length > 0;

    const note = $('#dist-note');
    if (state.sort === 'distanza' && !state.pos) {
      note.hidden = false;
      note.innerHTML = state.posNegata
        ? `Posizione non disponibile: distanze da ${esc(state.centro.nome)}. <button type="button" class="link-btn" data-locate>Riprova</button>`
        : `Distanze da ${esc(state.centro.nome)}. <button type="button" class="link-btn" data-locate>Usa la mia posizione</button>`;
    } else {
      note.hidden = true;
    }
  }

  // ---------- mappa (MapLibre + OpenFreeMap, stile notte) ----------
  let map = null;
  let mapReady = false;
  let meMarker = null;
  let lastItems = [];
  const venues = new Map();

  function stileNotte(style) {
    const C = {
      bg: '#0a0b10', water: '#0c1424', waterLine: '#13203a', park: '#0d130f', urban: '#0e1016', building: '#14161e',
      minor: '#191c26', major: '#232735', motorway: '#2c3144', boundary: '#262a36', label: '#6d7486', labelStrong: '#b9bfcc',
    };
    const nascosti = /^(highway-shield|road_shield|airport|label_country|label_state|aeroway|railway_transit|railway_service|railway_dashline|landcover_ice|landcover_glacier|road_area_pier|road_pier|boundary_disputed|highway-name-path)/;
    style.layers = style.layers.filter((l) => !nascosti.test(l.id));
    for (const l of style.layers) {
      const p = (l.paint = l.paint || {});
      const id = l.id;
      if (l.type === 'background') p['background-color'] = C.bg;
      else if (id === 'water') p['fill-color'] = C.water;
      else if (id === 'park' || id === 'landcover_wood') { p['fill-color'] = C.park; p['fill-opacity'] = 1; }
      else if (id === 'landuse_residential') { p['fill-color'] = C.urban; p['fill-opacity'] = 1; }
      else if (id === 'building') { p['fill-color'] = C.building; delete p['fill-outline-color']; }
      else if (id === 'waterway') p['line-color'] = C.waterLine;
      else if (l.type === 'line' && id.includes('casing')) p['line-color'] = C.bg;
      else if (l.type === 'line' && (id.includes('motorway'))) p['line-color'] = C.motorway;
      else if (l.type === 'line' && id.startsWith('highway_major')) p['line-color'] = C.major;
      else if (l.type === 'line' && (id === 'highway_minor' || id === 'highway_path' || id === 'railway')) p['line-color'] = C.minor;
      else if (l.type === 'line' && id.startsWith('boundary')) p['line-color'] = C.boundary;
      else if (l.type === 'symbol') {
        const forte = /^label_(city|town)/.test(id);
        p['text-color'] = forte ? C.labelStrong : C.label;
        p['text-halo-color'] = C.bg;
        p['text-halo-width'] = 1.4;
      }
    }
    return style;
  }

  function mapMsg(text) {
    const m = $('#map-msg');
    m.textContent = text || '';
    m.hidden = !text;
  }

  async function initMap() {
    if (typeof maplibregl === 'undefined') { mapMsg('Mappa non disponibile: controlla la connessione'); return; }
    let style = STYLE_FALLBACK;
    try {
      const r = await fetch(STYLE_URL);
      if (r.ok) style = stileNotte(await r.json());
    } catch { /* uso lo stile di riserva */ }
    try {
      map = new maplibregl.Map({
        container: 'map',
        style,
        center: [state.centro.lng, state.centro.lat],
        zoom: 9.3,
        minZoom: 6,
        maxZoom: 18,
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
      });
    } catch (err) {
      console.error(err);
      mapMsg('Il tuo browser non riesce a mostrare la mappa');
      return;
    }
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
    // i crediti restano raggiungibili dalla "i", ma partono chiusi
    const chiudiCrediti = () => {
      const a = map.getContainer().querySelector('.maplibregl-ctrl-attrib');
      if (!a || a.classList.contains('maplibregl-attrib-empty')) return;
      a.classList.remove('maplibregl-compact-show');
      a.removeAttribute('open');
      map.off('idle', chiudiCrediti);
    };
    map.on('idle', chiudiCrediti);
    map.on('load', () => {
      aggiungiLivelli();
      mapReady = true;
      renderMap(lastItems);
      mostraMe();
    });
    map.on('click', onMapClick);
    map.on('mousemove', (e) => { map.getCanvas().style.cursor = hit(e.point) ? 'pointer' : ''; });
  }

  function aggiungiLivelli() {
    map.addSource('eventi', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
      cluster: true,
      clusterRadius: 46,
      clusterMaxZoom: 13,
      clusterProperties: { n: ['+', ['get', 'n']] },
    });
    const isCluster = ['has', 'point_count'];
    const isVenue = ['!', ['has', 'point_count']];
    map.addLayer({ id: 'cl-halo', type: 'circle', source: 'eventi', filter: isCluster,
      paint: { 'circle-radius': ['step', ['get', 'n'], 24, 6, 29, 15, 35], 'circle-color': '#ffffff', 'circle-opacity': 0.09 } });
    map.addLayer({ id: 'cl-core', type: 'circle', source: 'eventi', filter: isCluster,
      paint: { 'circle-radius': ['step', ['get', 'n'], 15, 6, 18, 15, 22], 'circle-color': '#f3f5f9' } });
    map.addLayer({ id: 'cl-count', type: 'symbol', source: 'eventi', filter: isCluster,
      layout: { 'text-field': ['to-string', ['get', 'n']], 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'text-allow-overlap': true, 'text-ignore-placement': true },
      paint: { 'text-color': '#07080c' } });
    map.addLayer({ id: 'v-glow', type: 'circle', source: 'eventi', filter: isVenue,
      paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 13, 15, 22], 'circle-color': ['get', 'color'], 'circle-opacity': 0.3, 'circle-blur': 0.85 } });
    map.addLayer({ id: 'v-sel', type: 'circle', source: 'eventi', filter: ['==', ['get', 'key'], ''],
      paint: { 'circle-radius': 15, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-width': 2, 'circle-stroke-color': '#ffffff' } });
    map.addLayer({ id: 'v-dot', type: 'circle', source: 'eventi', filter: isVenue,
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['get', 'n'], 1, 6.5, 6, 9.5],
        'circle-color': ['get', 'color'],
        'circle-stroke-width': 2,
        'circle-stroke-color': ['case', ['get', 'gratis'], '#c8ff2e', '#07080c'],
      } });
    map.addLayer({ id: 'v-n', type: 'symbol', source: 'eventi', filter: ['all', isVenue, ['>', ['get', 'n'], 1]],
      layout: { 'text-field': ['to-string', ['get', 'n']], 'text-font': ['Noto Sans Bold'], 'text-size': 10, 'text-allow-overlap': true, 'text-ignore-placement': true },
      paint: { 'text-color': '#07080c' } });
  }

  function hit(point) {
    if (!mapReady) return null;
    const pad = 14;
    const fs = map.queryRenderedFeatures([[point.x - pad, point.y - pad], [point.x + pad, point.y + pad]], { layers: ['cl-core', 'v-dot', 'v-glow'] });
    return fs.find((f) => f.layer.id === 'cl-core') || fs.find((f) => f.layer.id === 'v-dot') || fs[0] || null;
  }

  async function onMapClick(e) {
    const f = hit(e.point);
    if (!f) { chiudiPeek(); return; }
    if (f.properties.cluster) {
      chiudiPeek();
      const center = f.geometry.coordinates;
      try {
        const z = await map.getSource('eventi').getClusterExpansionZoom(f.properties.cluster_id);
        map.easeTo({ center, zoom: Math.min(z + 0.4, 17), duration: 500 });
      } catch {
        map.easeTo({ center, zoom: map.getZoom() + 2, duration: 500 });
      }
      return;
    }
    apriPeek(f.properties.key, { pan: true });
  }

  function renderMap(items) {
    lastItems = items;
    venues.clear();
    for (const it of items) {
      if (it.e._lat == null) continue;
      if (!venues.has(it.e._venue)) venues.set(it.e._venue, []);
      venues.get(it.e._venue).push(it);
    }
    for (const g of venues.values()) g.sort(byDate);
    mapMsg(state.loaded && !venues.size ? 'Nessun evento con questi filtri' : '');
    if (!mapReady) return;
    const features = [...venues.entries()].map(([key, g]) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [g[0].e._lng, g[0].e._lat] },
      properties: { key, n: g.length, color: safeColor(CATEGORIE[g[0].e._cat].color), gratis: g.some((x) => x.e._gratis) },
    }));
    map.getSource('eventi').setData({ type: 'FeatureCollection', features });
    if (state.venue) {
      if (venues.has(state.venue)) renderPeek(state.venue);
      else chiudiPeek();
    }
    if (!state.mapFitted && venues.size) fitAll(false);
  }

  function fitAll(animate = true) {
    if (!mapReady || !venues.size) return;
    const b = new maplibregl.LngLatBounds();
    for (const g of venues.values()) b.extend([g[0].e._lng, g[0].e._lat]);
    const hdr = $('.topbar').offsetHeight;
    const h = map.getContainer().clientHeight;
    const w = map.getContainer().clientWidth;
    if (!h || !w) return;
    const padTop = Math.min(hdr + 40, h * 0.45);
    const padBottom = Math.min(150, h * 0.3);
    map.fitBounds(b, { padding: { top: padTop, bottom: padBottom, left: 44, right: 44 }, maxZoom: 13.5, duration: animate ? 600 : 0 });
    state.mapFitted = true;
  }

  function apriPeek(key, { pan = false } = {}) {
    const g = venues.get(key);
    if (!g) return;
    state.venue = key;
    if (mapReady) map.setFilter('v-sel', ['==', ['get', 'key'], key]);
    renderPeek(key);
    if (pan && map) map.easeTo({ center: [g[0].e._lng, g[0].e._lat], offset: [0, -70], duration: 450 });
  }
  function renderPeek(key) {
    const g = venues.get(key);
    const peek = $('#peek');
    if (!g) { chiudiPeek(); return; }
    const e0 = g[0].e;
    const luogo = [e0.luogo?.nome, e0.luogo?.comune].filter(Boolean).join(' · ');
    peek.innerHTML = `
      <div class="peek-head">
        <span class="peek-venue">${esc(luogo)}</span>
        <span class="peek-n">${g.length === 1 ? '1 evento' : `${g.length} eventi`}</span>
        <button type="button" class="peek-x" data-peek-close aria-label="Chiudi">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.3 5.7 12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7l-1.4-1.4L9.2 12 2.9 5.7l1.4-1.4 6.3 6.3 6.3-6.3z"/></svg>
        </button>
      </div>
      <div class="peek-track">${g.map((it) => cardHtml(it, 'distanza')).join('')}</div>`;
    peek.hidden = false;
    document.body.classList.add('peek-open');
  }
  function chiudiPeek() {
    state.venue = null;
    $('#peek').hidden = true;
    document.body.classList.remove('peek-open');
    if (mapReady) map.setFilter('v-sel', ['==', ['get', 'key'], '']);
  }

  function mostraMe() {
    if (!map || !state.pos) return;
    const ll = [state.pos.lng, state.pos.lat];
    if (!meMarker) {
      const el = document.createElement('div');
      el.className = 'me-dot';
      meMarker = new maplibregl.Marker({ element: el }).setLngLat(ll).addTo(map);
    } else {
      meMarker.setLngLat(ll);
    }
  }

  // ---------- dettaglio evento ----------
  const isApple = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document;
  function directionsUrl(e) {
    if (e._lat == null) {
      const q = [e.luogo?.nome, e.luogo?.indirizzo, e.luogo?.comune].filter(Boolean).join(', ');
      return q ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` : null;
    }
    return isApple
      ? `https://maps.apple.com/?daddr=${e._lat},${e._lng}`
      : `https://www.google.com/maps/dir/?api=1&destination=${e._lat},${e._lng}`;
  }

  const ICON = {
    cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 2v2H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2V2h-2v2H9V2H7zm-2 7h14v10H5V9z"/></svg>',
    clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm.5-13H11v6l5.2 3.2.8-1.3-4.5-2.7V7z"/></svg>',
    pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c-3.9 0-7 3-7 6.9 0 5.1 7 12.1 7 12.1s7-7 7-12.1c0-3.9-3.1-6.9-7-6.9zm0 9.4a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"/></svg>',
    ticket: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 10V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v4a2 2 0 0 1 0 4v4a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-4a2 2 0 0 1 0-4zm-2-1.5a4 4 0 0 0 0 7V18H4v-2.5a4 4 0 0 0 0-7V6h16v2.5z"/></svg>',
    map: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4.5 9 2.4 3 4.6v17l6-2.2 6 2.1 6-2.2v-17l-6 2.2zM10 5l4 1.4v12.6L10 17.6V5z"/></svg>',
    nav: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 3 3 10.5l7.2 2.3L12.5 20 21 3z"/></svg>',
    ext: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3v2h3.6l-9.8 9.8 1.4 1.4L19 6.4V10h2V3h-7zM19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2v7z"/></svg>',
  };

  function apriEvento(id) {
    const e = state.eventi.find((x) => x.id === String(id));
    if (!e) return;
    const cat = CATEGORIE[e._cat];
    const src = safeUrl(e.fonte?.url);
    const dir = directionsUrl(e);
    const ind = e.luogo?.indirizzo && e.luogo.indirizzo !== e.luogo?.nome ? e.luogo.indirizzo : null;
    const luogo = [e.luogo?.nome, ind, e.luogo?.comune].filter(Boolean).join(', ');
    let host = '';
    try { host = src ? new URL(src).hostname.replace(/^www\./, '') : ''; } catch { /* ignora */ }
    const chi = e.fonte?.account ? `@${e.fonte.account}` : host;
    const km = e._lat != null && state.pos ? distanzaKm(state.pos, { lat: e._lat, lng: e._lng }) : null;
    const prezzo = e._gratis ? (e.prezzo && !/^gratis$/i.test(e.prezzo) ? `Gratis · ${e.prezzo}` : 'Gratis') : (e.prezzo || null);

    const dlg = $('#event-dialog');
    dlg.style.setProperty('--c', cat.color);
    $('#event-body').innerHTML = `
      <div class="sheet-handle" aria-hidden="true"></div>
      <div class="ev-top">
        <span class="cat" style="--c:${cat.color}"><i></i>${esc(cat.label)}</span>
        ${e._gratis ? '<span class="badge free">Gratis</span>' : ''}
      </div>
      <h2 id="ev-title">${esc(e.titolo)}</h2>
      <ul class="ev-facts">
        <li>${ICON.cal}<span>${esc(dateLabel(e))}</span></li>
        <li>${ICON.clock}<span>${esc(cap(timeLabel(e)))}</span></li>
        <li>${ICON.pin}<span>${esc(luogo || 'Luogo non indicato')}${km != null ? ` · <strong>${esc(fmtKm(km))}</strong>` : ''}</span></li>
        ${prezzo ? `<li>${ICON.ticket}<span>${esc(prezzo)}</span></li>` : ''}
      </ul>
      ${e.descrizione ? `<p class="ev-desc">${esc(e.descrizione)}</p>` : ''}
      ${e.ricorrente ? '<p class="ev-note rec">Si ripete ogni prima domenica del mese. Orari e sale aperte possono cambiare: controlla la fonte prima di andare.</p>' : ''}
      ${e.affidabilita === 'bassa' ? '<p class="ev-note warn">Informazioni lette automaticamente e incerte: controlla la fonte prima di andare.</p>' : ''}
      <p class="ev-source">Trovato ${esc(FONTE_LABEL[e.fonte?.tipo] || 'online')}${chi ? ` (${esc(chi)})` : ''}.</p>
      <div class="ev-actions">
        ${e._lat != null ? `<button type="button" class="btn" data-showmap="${esc(e.id)}">${ICON.map}Sulla mappa</button>` : ''}
        ${dir ? `<a class="btn" href="${esc(dir)}" target="_blank" rel="noopener">${ICON.nav}Indicazioni</a>` : ''}
        ${src ? `<a class="btn btn-primary wide" href="${esc(src)}" target="_blank" rel="noopener">${ICON.ext}Apri la fonte</a>` : ''}
        <button type="button" class="btn btn-ghost wide" data-close>Chiudi</button>
      </div>`;
    if (!dlg.open) dlg.showModal();
  }

  function mostraSullaMappa(id) {
    const e = state.eventi.find((x) => x.id === String(id));
    $('#event-dialog').close();
    setView('mappa');
    if (!e || e._lat == null || !map) return;
    state.mapFitted = true;
    map.flyTo({ center: [e._lng, e._lat], zoom: Math.max(map.getZoom(), 15), offset: [0, -70], duration: 700 });
    apriPeek(e._venue);
  }

  // ---------- stato della pagina ----------
  function render() {
    const items = visibili();
    renderList([...items].sort(state.sort === 'distanza' ? byDist : byDate));
    renderMap(items);
    const n = items.length;
    $('#count').textContent = state.loaded ? `${n} ${n === 1 ? 'evento' : 'eventi'}` : '';
  }

  function setView(v, { push = true } = {}) {
    state.view = v === 'lista' ? 'lista' : 'mappa';
    document.body.dataset.view = state.view;
    $('#view-lista').hidden = state.view !== 'lista';
    $$('.dock-btn').forEach((b) => {
      const on = b.dataset.view === state.view;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    store.set('ep.view', state.view);
    if (push && location.hash !== `#${state.view}`) history.replaceState(null, '', `${location.pathname}${location.search}#${state.view}`);
    if (state.view === 'mappa' && map) map.resize();
  }

  function filtriCambiati() {
    state.mapFitted = false;
    chiudiPeek();
    render();
    if (venues.size) fitAll(true);
    $('#view-lista').scrollTop = 0;
  }

  function setRange(key) {
    state.range = key;
    $$('.chip[data-range]').forEach((c) => {
      const on = c.dataset.range === key;
      c.classList.toggle('is-active', on);
      c.setAttribute('aria-pressed', String(on));
      if (on) c.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    });
    if (key !== 'custom') $('#custom-label').textContent = 'Date';
    filtriCambiati();
  }

  function toggleGratis() {
    state.soloGratis = !state.soloGratis;
    $('#chip-free').setAttribute('aria-pressed', String(state.soloGratis));
    filtriCambiati();
  }

  async function setSort(s) {
    state.sort = s;
    $$('.segmented button').forEach((b) => {
      const on = b.dataset.sort === s;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    render();
    if (s === 'distanza' && !state.pos && !state.posNegata) {
      await chiediPosizione();
      mostraMe();
      render();
    }
  }

  function apriDate() {
    const dlg = $('#date-dialog');
    const from = $('#date-from');
    const to = $('#date-to');
    const t = toISO(oggi());
    from.min = t; to.min = t;
    from.value = state.custom ? toISO(state.custom.from) : t;
    to.value = state.custom && !sameDay(state.custom.from, state.custom.to) ? toISO(state.custom.to) : '';
    dlg.returnValue = '';
    dlg.showModal();
  }
  function chiudiDate() {
    if ($('#date-dialog').returnValue !== 'ok') return;
    let from = parseDay($('#date-from').value);
    let to = parseDay($('#date-to').value) || from;
    if (!from) return;
    if (to < from) [from, to] = [to, from];
    state.custom = { from, to };
    $('#custom-label').textContent = sameDay(from, to) ? fmtShort.format(from) : `${fmtShort.format(from)} – ${fmtShort.format(to)}`;
    setRange('custom');
  }

  async function locate() {
    const btn = $('#btn-locate');
    btn.classList.add('is-loading');
    const p = await chiediPosizione();
    btn.classList.remove('is-loading');
    if (p) {
      mostraMe();
      if (map) map.flyTo({ center: [p.lng, p.lat], zoom: Math.max(map.getZoom(), 12), duration: 700 });
    } else {
      showBanner('Non riesco a leggere la tua posizione: controlla i permessi di localizzazione del browser.', 6000);
    }
    render();
  }

  let bannerTimer = null;
  function showBanner(text, ms) {
    const b = $('#banner');
    b.textContent = text;
    b.hidden = !text;
    clearTimeout(bannerTimer);
    if (ms) bannerTimer = setTimeout(bannerBase, ms);
  }
  function bannerBase() { showBanner(state.meta.nota || ''); }

  // ---------- avvio ----------
  async function getJson(url) {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    return r.json();
  }

  async function carica() {
    const [ev, ric] = await Promise.allSettled([
      getJson(DEMO ? 'data/esempio.json' : 'data/events.json'),
      getJson('data/ricorrenti.json'),
    ]);
    if (ev.status === 'rejected') {
      console.error(ev.reason);
      showBanner('Non riesco a caricare gli eventi. Riprova tra poco.');
    }
    const data = ev.status === 'fulfilled' ? ev.value || {} : {};
    state.meta = data;
    if (data.centro && Number.isFinite(+data.centro.lat) && Number.isFinite(+data.centro.lng)) {
      state.centro = { lat: +data.centro.lat, lng: +data.centro.lng, nome: data.centro.nome || CENTRO_DEFAULT.nome };
    }
    const base = Array.isArray(data.eventi) ? data.eventi : [];
    const ricorrenti = ric.status === 'fulfilled' ? espandiRicorrenti(ric.value?.ricorrenti) : [];
    state.eventi = [...base, ...ricorrenti].map(normalizza).filter(Boolean);
    const upd = data.aggiornato_il ? new Date(data.aggiornato_il) : null;
    $('#updated').textContent = upd && !isNaN(upd) ? `Aggiornato il ${fmtUpdated.format(upd)}` : '';
    state.loaded = true;
    if (ev.status === 'fulfilled') bannerBase();
  }

  function bind() {
    $$('.dock-btn').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
    $$('.chip[data-range]').forEach((c) => c.addEventListener('click', () => {
      if (c.dataset.range === 'custom') apriDate();
      else setRange(c.dataset.range);
    }));
    $('#chip-free').addEventListener('click', toggleGratis);
    $$('.segmented button').forEach((b) => b.addEventListener('click', () => setSort(b.dataset.sort)));
    $('#date-dialog').addEventListener('close', chiudiDate);
    $('#btn-locate').addEventListener('click', locate);

    document.addEventListener('click', (ev) => {
      const t = ev.target;
      const open = t.closest('[data-open]');
      if (open) { apriEvento(open.dataset.open); return; }
      const show = t.closest('[data-showmap]');
      if (show) { mostraSullaMappa(show.dataset.showmap); return; }
      if (t.closest('[data-close]')) { $('#event-dialog').close(); return; }
      if (t.closest('[data-peek-close]')) { chiudiPeek(); return; }
      if (t.closest('[data-locate]')) { state.posNegata = false; locate(); return; }
      if (t.closest('[data-reset]')) {
        state.soloGratis = false;
        $('#chip-free').setAttribute('aria-pressed', 'false');
        setRange('tutti');
      }
    });
    $$('dialog.sheet').forEach((d) => d.addEventListener('click', (ev) => { if (ev.target === d) d.close(); }));
    window.addEventListener('hashchange', () => setView(location.hash.slice(1), { push: false }));

    // altezza reale della barra in alto, per lista e mappa
    const top = $('.topbar');
    const setHdr = () => document.documentElement.style.setProperty('--hdr', `${top.offsetHeight}px`);
    setHdr();
    if ('ResizeObserver' in window) new ResizeObserver(setHdr).observe(top);
  }

  async function main() {
    bind();
    const fromHash = location.hash.slice(1);
    setView(fromHash === 'lista' || fromHash === 'mappa' ? fromHash : (store.get('ep.view') || 'mappa'));
    initMap();
    await carica();
    render();
  }

  main();
})();
