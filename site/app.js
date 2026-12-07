'use strict';

(() => {
  const CENTRO_DEFAULT = { lat: 44.8015, lng: 10.3279, nome: 'Parma centro' };

  const CATEGORIE = {
    musica:         { label: 'Musica',         color: '#7c3aed' },
    cultura:        { label: 'Cultura',        color: '#0e7490' },
    festa:          { label: 'Festa',          color: '#db2777' },
    mercato:        { label: 'Mercato',        color: '#b45309' },
    sport:          { label: 'Sport',          color: '#15803d' },
    famiglia:       { label: 'Famiglia',       color: '#ea580c' },
    nightlife:      { label: 'Serata',         color: '#4338ca' },
    enogastronomia: { label: 'Cibo e vino',    color: '#9f1239' },
    altro:          { label: 'Altro',          color: '#475569' },
  };

  const FONTE_LABEL = { sito: 'dal sito', post: 'da un post Instagram', storia: 'da una storia Instagram' };

  const state = {
    eventi: [],
    meta: {},
    centro: CENTRO_DEFAULT,
    range: 'tutti',
    custom: null,          // { from: Date, to: Date }
    sort: 'data',
    view: 'mappa',
    pos: null,             // posizione GPS { lat, lng }
    posNegata: false,
    mapFitted: false,
  };

  // ---------- utilità ----------
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage non disponibile */ } },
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
  const fmtDayLong = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
  const fmtShort = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short' });
  const fmtWeekday = new Intl.DateTimeFormat('it-IT', { weekday: 'short' });
  const fmtMonth = new Intl.DateTimeFormat('it-IT', { month: 'short' });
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
        return [addDays(t, 5 - dow), addDays(t, 7 - dow)]; // da venerdì a domenica
      }
      case '7giorni': return [t, addDays(t, 6)];
      case 'custom': return state.custom ? [state.custom.from, state.custom.to] : [t, null];
      default: return [t, null];
    }
  }

  function dateLabel(e) {
    if (sameDay(e._start, e._end)) return cap(fmtDay.format(e._start));
    return `${cap(fmtDay.format(e._start))} – ${fmtDay.format(e._end)}`;
  }
  function timeLabel(e) {
    if (e.ora_inizio && e.ora_fine) return `${e.ora_inizio}–${e.ora_fine}`;
    if (e.ora_inizio) return `ore ${e.ora_inizio}`;
    return 'orario non indicato';
  }
  function dayHeader(d) {
    const t = oggi();
    const base = fmtDayLong.format(d);
    if (sameDay(d, t)) return `Oggi · ${base}`;
    if (sameDay(d, addDays(t, 1))) return `Domani · ${base}`;
    return cap(base);
  }

  // ---------- distanze ----------
  function distanzaKm(a, b) {
    const R = 6371;
    const toRad = (x) => (x * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  const fmtKm = (km) => (km < 1 ? `${Math.round(km * 1000 / 50) * 50} m` : `${km.toLocaleString('it-IT', { maximumFractionDigits: km < 10 ? 1 : 0 })} km`);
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
    if (!e || typeof e !== 'object') return null;
    const start = parseDay(e.data_inizio);
    if (!start || !e.titolo) return null;
    let end = parseDay(e.data_fine) || start;
    if (end < start) end = start;
    const lat = Number(e.luogo?.lat);
    const lng = Number(e.luogo?.lng);
    const hasPos = e.luogo?.lat != null && e.luogo?.lng != null && Number.isFinite(lat) && Number.isFinite(lng);
    return {
      ...e,
      _start: start,
      _end: end,
      _lat: hasPos ? lat : null,
      _lng: hasPos ? lng : null,
      _cat: CATEGORIE[e.categoria] ? e.categoria : 'altro',
    };
  }

  function visibili() {
    const t = oggi();
    const [from, to] = rangeFor(state.range);
    const effFrom = from > t ? from : t;
    const o = origine();
    return state.eventi
      .filter((e) => e._end >= t && e._end >= from && (to === null || e._start <= to))
      .map((e) => ({
        e,
        eff: e._start > effFrom ? e._start : effFrom,
        km: e._lat != null ? distanzaKm(o, { lat: e._lat, lng: e._lng }) : null,
      }));
  }

  const byDate = (a, b) => (+a.eff - +b.eff)
    || (a.e.ora_inizio || '24:00').localeCompare(b.e.ora_inizio || '24:00')
    || a.e.titolo.localeCompare(b.e.titolo, 'it');
  const byDist = (a, b) => ((a.km ?? Infinity) - (b.km ?? Infinity)) || byDate(a, b);

  // ---------- render: lista ----------
  function cardHtml(it, mode) {
    const { e } = it;
    const cat = CATEGORIE[e._cat];
    const luogo = [e.luogo?.nome, e.luogo?.comune].filter(Boolean).join(' · ');
    const when = mode === 'data'
      ? (e.ora_inizio
        ? `<span class="time">${esc(e.ora_inizio)}</span>${e.ora_fine ? `<span class="tiny">→ ${esc(e.ora_fine)}</span>` : ''}`
        : '<span class="tiny">senza<br>orario</span>')
      : `<span class="big">${it.eff.getDate()}</span><span class="tiny">${esc(fmtMonth.format(it.eff))}</span><span class="tiny">${esc(fmtWeekday.format(it.eff))}</span>`;
    const multi = !sameDay(e._start, e._end) ? `<span class="pill">fino al ${esc(fmtShort.format(e._end))}</span>` : '';
    const showKm = it.km != null && (state.pos || state.sort === 'distanza');
    return `
      <li>
        <button type="button" class="card-btn" data-open="${esc(e.id)}" style="--c:${cat.color}">
          <div class="card-when">${when}</div>
          <div class="card-body">
            <h3>${esc(e.titolo)}</h3>
            <p class="card-place">${esc(luogo)}</p>
            <p class="card-meta">
              <span class="tag" style="--c:${cat.color}">${esc(cat.label)}</span>
              ${e.prezzo ? `<span class="pill">${esc(e.prezzo)}</span>` : ''}
              ${multi}
              ${showKm ? `<span class="dist">${esc(fmtKm(it.km))}</span>` : ''}
              ${e.affidabilita === 'bassa' ? '<span class="warn-dot">da verificare</span>' : ''}
            </p>
          </div>
        </button>
      </li>`;
  }

  function renderList(items) {
    const ul = $('#list');
    let html = '';
    if (state.sort === 'data') {
      let last = null;
      for (const it of items) {
        const k = toISO(it.eff);
        if (k !== last) { html += `<li class="day-header">${esc(dayHeader(it.eff))}</li>`; last = k; }
        html += cardHtml(it, 'data');
      }
    } else {
      for (const it of items) html += cardHtml(it, 'distanza');
    }
    ul.innerHTML = html;
    $('#empty').hidden = items.length > 0;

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

  // ---------- render: mappa ----------
  let map = null;
  let cluster = null;
  let meMarker = null;
  const markerById = new Map();

  function initMap() {
    if (typeof L === 'undefined') {
      $('#map').innerHTML = '<p class="empty">Mappa non disponibile: controlla la connessione.</p>';
      return;
    }
    map = L.map('map', { zoomControl: false }).setView([state.centro.lat, state.centro.lng], 10);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    cluster = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 44, spiderfyOnMaxZoom: true });
    map.addLayer(cluster);

    // link dentro i popup (Leaflet li ricrea a ogni apertura)
    $('#map').addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-open]');
      if (b) { ev.preventDefault(); apriEvento(b.dataset.open); }
    });
  }

  function pinIcon(group) {
    const color = CATEGORIE[group[0].e._cat].color;
    const n = group.length > 1 ? group.length : '';
    return L.divIcon({
      className: 'pin-wrap',
      html: `<div class="pin" style="--c:${color}"><span>${n}</span></div>`,
      iconSize: [30, 30],
      iconAnchor: [15, 36],
      popupAnchor: [0, -32],
    });
  }

  function popupHtml(group) {
    const first = group[0].e;
    const luogo = [first.luogo?.nome, first.luogo?.comune].filter(Boolean).join(' · ');
    const dir = directionsUrl(first);
    const items = group.map(({ e }) => {
      const src = safeUrl(e.fonte?.url);
      return `
        <li>
          <span class="pop-title">${esc(e.titolo)}</span>
          <span class="pop-when"><strong>${esc(dateLabel(e))}</strong> · ${esc(timeLabel(e))}</span>
          <span class="pop-links">
            <button type="button" data-open="${esc(e.id)}">Dettagli</button>
            ${src ? `<a href="${esc(src)}" target="_blank" rel="noopener">Fonte</a>` : ''}
          </span>
        </li>`;
    }).join('');
    return `
      <div class="pop">
        <div class="pop-venue">${esc(luogo)}</div>
        <ul class="pop-list">${items}</ul>
        ${dir ? `<div class="pop-links"><a href="${esc(dir)}" target="_blank" rel="noopener">Indicazioni stradali</a></div>` : ''}
      </div>`;
  }

  function renderMap(items) {
    if (!map) return;
    cluster.clearLayers();
    markerById.clear();
    const groups = new Map();
    for (const it of items) {
      if (it.e._lat == null) continue;
      const k = `${it.e._lat.toFixed(4)},${it.e._lng.toFixed(4)}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(it);
    }
    const markers = [];
    for (const group of groups.values()) {
      group.sort(byDate);
      const { e } = group[0];
      const m = L.marker([e._lat, e._lng], { icon: pinIcon(group), title: e.luogo?.nome || e.titolo, riseOnHover: true });
      m.bindPopup(() => popupHtml(group), { maxWidth: 290, minWidth: 230, autoPanPaddingTopLeft: [16, 24], autoPanPaddingBottomRight: [16, 24] });
      for (const it of group) markerById.set(it.e.id, m);
      markers.push(m);
    }
    cluster.addLayers(markers);
    $('#map-empty').hidden = markers.length > 0;
    if (markers.length && !state.mapFitted && state.view === 'mappa') {
      map.fitBounds(cluster.getBounds(), { padding: [36, 36], maxZoom: 13 });
      state.mapFitted = true;
    }
  }

  function mostraMe() {
    if (!map || !state.pos) return;
    const ll = [state.pos.lat, state.pos.lng];
    if (!meMarker) {
      meMarker = L.marker(ll, {
        icon: L.divIcon({ className: 'pin-wrap', html: '<div class="me-dot"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }),
        interactive: false,
        zIndexOffset: 1000,
      }).addTo(map);
    } else {
      meMarker.setLatLng(ll);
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
    euro: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18.5A6.5 6.5 0 0 1 9.2 15H15v-2H8.6a7 7 0 0 1 0-2H15V9H9.2A6.5 6.5 0 0 1 15 5.5c1.6 0 3.1.6 4.2 1.6L21 5.3A9 9 0 0 0 6.6 9H3v2h3.1a8.4 8.4 0 0 0 0 2H3v2h3.6A9 9 0 0 0 21 18.7l-1.8-1.8a6.4 6.4 0 0 1-4.2 1.6z"/></svg>',
    map: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4.5 9 2.4 3 4.6v17l6-2.2 6 2.1 6-2.2v-17l-6 2.2zM10 5l4 1.4v12.6L10 17.6V5z"/></svg>',
    nav: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.7 11.3 12.7 2.3a1 1 0 0 0-1.4 0l-9 9a1 1 0 0 0 0 1.4l9 9a1 1 0 0 0 1.4 0l9-9a1 1 0 0 0 0-1.4zM14 14.5V12h-4v3H8v-4a1 1 0 0 1 1-1h5V7.5l3.5 3.5-3.5 3.5z"/></svg>',
    ext: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3v2h3.6l-9.8 9.8 1.4 1.4L19 6.4V10h2V3h-7zM19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2v7z"/></svg>',
  };

  function apriEvento(id) {
    const e = state.eventi.find((x) => String(x.id) === String(id));
    if (!e) return;
    const cat = CATEGORIE[e._cat];
    const src = safeUrl(e.fonte?.url);
    const dir = directionsUrl(e);
    const luogo = [e.luogo?.nome, e.luogo?.indirizzo && e.luogo.indirizzo !== e.luogo?.nome ? e.luogo.indirizzo : null, e.luogo?.comune].filter(Boolean).join(', ');
    let host = '';
    try { host = src ? new URL(src).hostname.replace(/^www\./, '') : ''; } catch { /* ignore */ }
    const chi = e.fonte?.account ? `@${e.fonte.account}` : host;
    const fonteTxt = `Trovato ${FONTE_LABEL[e.fonte?.tipo] || 'online'}${chi ? ` (${chi})` : ''}.`;
    const km = e._lat != null && state.pos ? distanzaKm(state.pos, { lat: e._lat, lng: e._lng }) : null;

    $('#event-body').innerHTML = `
      <div class="sheet-handle" aria-hidden="true"></div>
      <span class="tag" style="--c:${cat.color}">${esc(cat.label)}</span>
      <h2 id="ev-title">${esc(e.titolo)}</h2>
      <ul class="ev-facts">
        <li>${ICON.cal}<span>${esc(dateLabel(e))}</span></li>
        <li>${ICON.clock}<span>${esc(cap(timeLabel(e)))}</span></li>
        <li>${ICON.pin}<span>${esc(luogo || 'Luogo non indicato')}${km != null ? ` · <strong>${esc(fmtKm(km))}</strong>` : ''}</span></li>
        ${e.prezzo ? `<li>${ICON.euro}<span>${esc(e.prezzo)}</span></li>` : ''}
      </ul>
      ${e.descrizione ? `<p class="ev-desc">${esc(e.descrizione)}</p>` : ''}
      ${e.affidabilita === 'bassa' ? '<p class="ev-warn">Informazioni lette automaticamente e incerte: controlla la fonte prima di andare.</p>' : ''}
      <p class="ev-source">${esc(fonteTxt)}</p>
      <div class="ev-actions">
        ${e._lat != null ? `<button type="button" class="btn btn-secondary" data-showmap="${esc(e.id)}">${ICON.map}Sulla mappa</button>` : ''}
        ${dir ? `<a class="btn btn-secondary" href="${esc(dir)}" target="_blank" rel="noopener">${ICON.nav}Indicazioni</a>` : ''}
        ${src ? `<a class="btn btn-primary btn-wide" href="${esc(src)}" target="_blank" rel="noopener">${ICON.ext}Apri la fonte</a>` : ''}
        <button type="button" class="btn btn-wide" data-close>Chiudi</button>
      </div>`;
    const dlg = $('#event-dialog');
    if (!dlg.open) dlg.showModal();
  }

  function mostraSullaMappa(id) {
    $('#event-dialog').close();
    state.mapFitted = true; // non riadattare la vista a tutti gli eventi
    setView('mappa');
    const m = markerById.get(id);
    if (!m || !map) return;
    map.closePopup();
    map.setView(m.getLatLng(), 16, { animate: false });
    cluster.zoomToShowLayer(m, () => m.openPopup());
  }

  // ---------- stato UI ----------
  function render() {
    const items = visibili();
    const forList = [...items].sort(state.sort === 'distanza' ? byDist : byDate);
    renderList(forList);
    renderMap(items);
    const n = items.length;
    $('#count').textContent = `${n} ${n === 1 ? 'evento' : 'eventi'}`;
  }

  function setView(v, { push = true } = {}) {
    state.view = v === 'lista' ? 'lista' : 'mappa';
    $('#view-mappa').hidden = state.view !== 'mappa';
    $('#view-lista').hidden = state.view !== 'lista';
    $$('.tab').forEach((b) => {
      const on = b.dataset.view === state.view;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    store.set('ep.view', state.view);
    if (push && location.hash !== `#${state.view}`) history.replaceState(null, '', `#${state.view}`);
    if (state.view === 'mappa' && map) {
      // la mappa può essere stata creata mentre era nascosta: ricalcola subito le dimensioni
      map.invalidateSize({ pan: false });
      if (!state.mapFitted && cluster.getLayers().length) {
        map.fitBounds(cluster.getBounds(), { padding: [36, 36], maxZoom: 13 });
        state.mapFitted = true;
      }
    }
  }

  function setRange(key) {
    state.range = key;
    $$('.chip').forEach((c) => {
      const on = c.dataset.range === key;
      c.classList.toggle('is-active', on);
      c.setAttribute('aria-pressed', String(on));
    });
    if (key !== 'custom') $('#custom-label').textContent = 'Scegli date';
    state.mapFitted = false;
    render();
    if (state.view === 'mappa' && map && cluster.getLayers().length) {
      map.fitBounds(cluster.getBounds(), { padding: [36, 36], maxZoom: 13 });
      state.mapFitted = true;
    }
    $('#view-lista').scrollTop = 0;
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
    const dlg = $('#date-dialog');
    if (dlg.returnValue !== 'ok') return;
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
      if (map) map.flyTo([p.lat, p.lng], Math.max(map.getZoom(), 12), { duration: 0.6 });
    } else {
      showBanner('Non riesco a leggere la tua posizione. Controlla i permessi di localizzazione del browser.', 6000);
    }
    render();
  }

  let bannerTimer = null;
  function showBanner(text, ms) {
    const b = $('#banner');
    b.textContent = text;
    b.hidden = false;
    clearTimeout(bannerTimer);
    if (ms) bannerTimer = setTimeout(() => { b.hidden = true; aggiornaBannerBase(); }, ms);
  }
  function aggiornaBannerBase() {
    if (state.meta.esempio) showBanner('Dati di esempio: gli eventi veri arriveranno quando collegheremo le fonti.');
  }

  // ---------- avvio ----------
  async function carica() {
    try {
      const r = await fetch('data/events.json', { cache: 'no-cache' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = await r.json();
      state.meta = data || {};
      if (data?.centro && Number.isFinite(+data.centro.lat) && Number.isFinite(+data.centro.lng)) {
        state.centro = { lat: +data.centro.lat, lng: +data.centro.lng, nome: data.centro.nome || CENTRO_DEFAULT.nome };
      }
      state.eventi = (Array.isArray(data?.eventi) ? data.eventi : []).map(normalizza).filter(Boolean);
      const upd = data?.aggiornato_il ? new Date(data.aggiornato_il) : null;
      $('#updated').textContent = upd && !isNaN(upd) ? `Aggiornato il ${fmtUpdated.format(upd)}` : '';
      aggiornaBannerBase();
    } catch (err) {
      console.error(err);
      showBanner('Non riesco a caricare gli eventi. Riprova tra poco.');
    }
  }

  function bind() {
    $$('.tab').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
    $$('.chip').forEach((c) => c.addEventListener('click', () => {
      if (c.dataset.range === 'custom') apriDate();
      else setRange(c.dataset.range);
    }));
    $$('.segmented button').forEach((b) => b.addEventListener('click', () => setSort(b.dataset.sort)));
    $('#date-dialog').addEventListener('close', chiudiDate);
    $('#btn-locate').addEventListener('click', locate);

    document.addEventListener('click', (ev) => {
      const t = ev.target;
      const open = t.closest('#list [data-open]');
      if (open) { apriEvento(open.dataset.open); return; }
      const show = t.closest('[data-showmap]');
      if (show) { mostraSullaMappa(show.dataset.showmap); return; }
      if (t.closest('[data-close]')) { $('#event-dialog').close(); return; }
      if (t.closest('[data-locate]')) { state.posNegata = false; locate(); return; }
      if (t.closest('[data-reset]')) { setRange('tutti'); }
    });

    // tocco sullo sfondo scuro chiude i fogli
    $$('dialog.sheet').forEach((d) => d.addEventListener('click', (ev) => { if (ev.target === d) d.close(); }));

    window.addEventListener('hashchange', () => setView(location.hash.slice(1), { push: false }));
  }

  async function main() {
    bind();
    initMap();
    const fromHash = location.hash.slice(1);
    const initial = fromHash === 'lista' || fromHash === 'mappa' ? fromHash : (store.get('ep.view') || 'mappa');
    setView(initial);
    await carica();
    render();
    setView(state.view, { push: false });
  }

  main();
})();
