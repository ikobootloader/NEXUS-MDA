/**
 * Cartographie : structures d'accompagnement par département, recherche d'adresses et tournées. Extension de NEXUS : la rubrique, et les fiches
 * Structure, Adresse et Sources, s'ajoutent par `NexusAPI.extensions.register` ; données et calculs viennent de `data.js`.
 */
(function (global) {
  'use strict';

  const { countOf, icon, capitalize } = global.TaskMDAProjectScreen;
  const Data = global.TaskMDACartographyData;
  const { THEMES, DEPS, FUELS, TRIP_MAX, depPolygons, depName, depOf, depOfCode, distance } = Data;
  const TH = Object.fromEntries(THEMES.map(([key, label, color, symbol]) => [key, { label, color, symbol }]));
  const LIBRARIES = ['leaflet.js', 'leaflet.markercluster.js', 'maplibre-gl.js', 'leaflet-maplibre-gl.js', 'departements-france.js'].map((name) => `vendor/${name}`);
  const FRANCE_VIEW = { center: [46.6, 2.4], zoom: 6 };
  const BASE_LAYER_STORAGE_KEY = 'taskmda_cartography_base_layer';
  const ROADS_STORAGE_KEY = 'taskmda_cartography_roads';
  // Clé utilisée par l'ancienne application autonome (cartographie-mda.html), reprise une seule fois.
  const LEGACY_IMPORTS_STORAGE_KEY = 'cartoMDA.imports';
  const RADIUS = [1, 2, 5, 10, 20, 30, 50];
  /** Ce qui se charge pour chaque département. */
  const ONLINE = { guichets: 'Guichets publics', esms: 'Établissements FINESS', inclusion: 'data·inclusion' };
  const EXPLANATION = [
    'Les adresses viennent de la Base Adresse Nationale.',
    'L’IGN calcule les distances et les durées entre toutes les étapes, dans les deux sens, demi-tours compris.',
    `NEXUS cherche sur votre poste le meilleur ordre de passage, jusqu’à ${TRIP_MAX} destinations.`,
    'Le prix du carburant est la moyenne des stations du département de départ. La consommation proposée est celle d’une voiture moyenne ; vous pouvez la changer. L’usure, l’assurance et les péages ne sont pas comptés.',
    'Les durées ne tiennent pas compte du trafic. L’IGN reçoit les adresses et les étapes ; NEXUS n’enregistre pas le trajet.'
  ];
  const SKELETON = `<div class="carto" id="carto">
    <div class="carto-panel" id="carto-panel"></div>
    <section class="panel carto-frame" aria-label="Carte">
      <div id="carto-map" class="carto-map"></div>
      <div class="carto-tools">
        <button type="button" class="project-icon-btn" data-act="fit" aria-label="Tout voir" title="Tout voir">${icon('fit_screen')}</button>
        <button type="button" class="project-icon-btn" id="carto-fullscreen" data-act="fullscreen" aria-pressed="false" aria-label="Plein écran" title="Plein écran">${icon('fullscreen')}</button>
      </div>
    </section>
  </div>`;

  // Pointeur rouge en relief (dessin SVG original), posé sur l'établissement affiché dans la fiche.
  const PIN_SVG = `<svg width="44" height="58" viewBox="0 0 64 84" aria-hidden="true">
    <defs>
      <radialGradient id="cartoPinBody" cx="34%" cy="26%" r="78%">
        <stop offset="0" stop-color="#ff8a8a"/><stop offset=".35" stop-color="#f2202f"/><stop offset=".8" stop-color="#c8101f"/><stop offset="1" stop-color="#8f0a16"/>
      </radialGradient>
      <linearGradient id="cartoPinHole" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#9c0c18"/><stop offset=".5" stop-color="#e11a2a"/><stop offset="1" stop-color="#ff6d74"/>
      </linearGradient>
      <mask id="cartoPinCut"><rect width="64" height="84" fill="#fff"/><circle cx="32" cy="30" r="11.5" fill="#000"/></mask>
    </defs>
    <path mask="url(#cartoPinCut)" fill="url(#cartoPinBody)" d="M32 82C27 70 5 52 5 31a27 27 0 1 1 54 0C59 52 37 70 32 82Z"/>
    <circle cx="32" cy="30" r="11.5" fill="none" stroke="url(#cartoPinHole)" stroke-width="3"/>
    <path d="M15 22a19 19 0 0 1 14-12" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="3.5" stroke-linecap="round"/>
  </svg>`;

  const byId = (name) => document.getElementById(`carto-${name}`);
  const formatKm = (m) => `${(m / 1000).toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;
  const formatDistance = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : formatKm(m));
  const formatTime = (s) => {
    const min = Math.round(s / 60);
    return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
  };
  /** Les guichets publics portent un code : « mission_locale ». */
  const typeOf = ({ type }) => capitalize(String(type || '').replace(/_/g, ' '));
  const cityOf = ({ postcode, city }) => [postcode, city].filter(Boolean).join(' ');
  const nameOf = (point) => (point.name === point.city ? point.name : [point.name, point.city].filter(Boolean).join(', '));

  const HELP = [
    'Cliquez sur un département pour le charger ou le retirer : guichets publics et établissements FINESS.',
    'Une structure ou une adresse s’ajoute au trajet depuis sa fiche.',
    'Vos fichiers Excel ou CSV s’importent depuis « Sources de données ».',
    'Les adresses viennent de la Base Adresse Nationale ; les structures affichées s’exportent en GeoJSON.'
  ];

  /** Enregistre `imports` (structures) et `contacts`, repris de fichiers et chiffrés sur ce poste. */
  global.NexusAPI.extensions.register('cartography', (nexus) => {
    const { sheet, escapeHtml: esc } = nexus;

    // --- État ----------------------------------------------------------------------------------------------------------

    let tools = null;
    let section = null;
    let view = 'structures';
    let map = null;
    let cluster = null;
    let pinIcon = null;
    let pin = null;
    let maskLayer = null;
    let tripLayer = null;
    let tripLegend = null;
    let nearLayer = null;
    const depLayers = {};
    const views = {}; // position de la carte dans chaque présentation
    let drawn = null; // structures dont les repères sont sur la carte
    const markers = new Map();

    let selected = new Set();
    let near = null; // structures autour d'un point : { point, radius (km) }
    let radius = 5;
    const active = new Set(THEMES.map(([key]) => key).filter((key) => key !== 'autre'));
    let loadsEsms = true;
    let running = 0;
    const online = { guichets: {}, esms: {}, inclusion: {} }; // ce qui est chargé, par département
    const states = new Map(); // `source:département` -> { state: 'busy' | 'ok' | 'error', text }
    let importing = '';
    let found = [];
    let imported = [];
    let contacts = {}; // contacts importés : { [n° FINESS]: { tel, mail, web, src } }

    const places = new Map(); // adresses vues, pour leur fiche
    let query = '';
    let queryDep = '';
    let suggestions = null; // null : pas de recherche ; { list, text }
    let queryTurn = 0;
    let tripStart = null;
    let tripStops = [];
    let trip = null; // dernier trajet calculé ; null dès qu'une étape ou une option change
    let tripTurn = 0;
    let tripState = '';
    let tripMode = 'fastest';
    let tripBack = false;
    let locating = false;
    let fuel = { type: 'e10', use: FUELS.e10[1], text: '', note: '' };

    // --- Carte ----------------------------------------------------------------------------------------------------------

    function initMap() {
      const L = global.L;
      // maxZoom fixe : indispensable au regroupement des marqueurs quand aucun fond tuilé n'est affiché.
      // trackResize désactivé : la rubrique peut être masquée, la taille est suivie par ResizeObserver.
      map = L.map(byId('map'), { zoomControl: true, minZoom: 5, maxZoom: 19, trackResize: false }).setView(FRANCE_VIEW.center, FRANCE_VIEW.zoom);
      new ResizeObserver(() => {
        if (byId('map').offsetWidth) map.invalidateSize();
        else setFullscreen(false); // rubrique quittée ou session verrouillée : rendre l'en-tête et le menu
      }).observe(byId('map'));

      const wmts = (layer, fmt) => `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=normal&TILEMATRIXSET=PM&FORMAT=${fmt}&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}`;
      const ign = L.tileLayer(wmts('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'image/png'), { maxZoom: 19, attribution: '© IGN – Plan IGN' });
      // OpenStreetMap via OpenFreeMap (tuiles vectorielles) : tile.openstreetmap.org refuse (403) les pages sans en-tête
      // Referer, donc toute page ouverte en file:// ; OpenStreetMap France exclut les applications à accès protégé.
      const osm = L.maplibreGL({ style: 'https://tiles.openfreemap.org/styles/bright' });
      osm.on('add', () => {
        const gl = osm.getMaplibreMap();
        // Libellés en français (le style d'origine privilégie l'anglais).
        gl.on('style.load', () => gl.getStyle().layers.forEach((layer) => {
          if (JSON.stringify(layer.layout?.['text-field'] || '').includes('name_en')) {
            gl.setLayoutProperty(layer.id, 'text-field', ['coalesce', ['get', 'name:fr'], ['get', 'name']]);
          }
        }));
      });
      const ortho = L.tileLayer(wmts('ORTHOIMAGERY.ORTHOPHOTOS', 'image/jpeg'), { maxZoom: 19, attribution: '© IGN – Photographies aériennes' });
      // Fond épuré : France dessinée (terre claire, extérieur gris-bleu, disponible hors connexion), complétée par des
      // calques IGN transparents (cours d'eau, bâti, noms de lieux) comme repères une fois zoomé. Aucun axe routier.
      map.createPane('land');
      map.getPane('land').style.zIndex = 150;
      const epure = L.layerGroup([
        L.geoJSON(global.DEP_GEO, { pane: 'land', interactive: false, style: { stroke: true, color: '#c9ced8', weight: 0.6, fillColor: '#fbfbf8', fillOpacity: 1 } }),
        ...[['HYDROGRAPHY.HYDROGRAPHY', 0.7], ['BUILDINGS.BUILDINGS', 0.35], ['GEOGRAPHICALNAMES.NAMES', 1]].map(([layer, opacity], i) => (
          L.tileLayer(wmts(layer, 'image/png'), { minZoom: 8, maxZoom: 19, maxNativeZoom: 18, opacity, zIndex: i + 1, className: layer === 'HYDROGRAPHY.HYDROGRAPHY' ? '' : 'carto-tile-gray', attribution: '© IGN – BD TOPO' })
        ))
      ]);
      epure.on('add', () => map.getContainer().classList.add('is-plain'));
      epure.on('remove', () => map.getContainer().classList.remove('is-plain'));
      // Axes routiers seuls (calque transparent IGN), à superposer au fond épuré.
      const routes = L.tileLayer(wmts('TRANSPORTNETWORKS.ROADS', 'image/png'), { maxZoom: 19, maxNativeZoom: 18, zIndex: 10, opacity: 0.85, attribution: '© IGN – Réseau routier' });
      const bases = { 'Plan IGN (avec routes)': ign, 'Fond épuré (sans routes)': epure, 'Photographies aériennes': ortho };
      // MapLibre exige WebGL : sans lui (poste verrouillé), ce fond n'est pas proposé.
      const canvas = document.createElement('canvas');
      if (canvas.getContext('webgl2') || canvas.getContext('webgl')) bases.OpenStreetMap = osm;
      (bases[localStorage.getItem(BASE_LAYER_STORAGE_KEY)] || ign).addTo(map);
      if (localStorage.getItem(ROADS_STORAGE_KEY) === '1') routes.addTo(map);
      L.control.layers(bases, { 'Axes routiers (superposés)': routes }, { position: 'bottomleft', collapsed: false }).addTo(map);
      map.on('baselayerchange', (e) => localStorage.setItem(BASE_LAYER_STORAGE_KEY, e.name));
      map.on('overlayadd overlayremove', (e) => {
        if (e.layer === routes) localStorage.setItem(ROADS_STORAGE_KEY, e.type === 'overlayadd' ? '1' : '0');
      });

      // Voile : un polygone « monde » percé des départements sélectionnés, posé sous les contours (cliquables) et les marqueurs.
      map.createPane('mask');
      map.getPane('mask').style.zIndex = 350;
      map.getPane('mask').style.pointerEvents = 'none';
      L.geoJSON(global.DEP_GEO, {
        style: (f) => depStyle(f.properties.code),
        onEachFeature: (f, layer) => {
          const code = f.properties.code;
          depLayers[code] = layer;
          layer.bindTooltip(`${code} – ${f.properties.nom}`, { sticky: true, direction: 'top' });
          layer.on('mouseover', () => { if (view === 'structures' && !selected.has(code)) layer.setStyle({ fillOpacity: 0.28, weight: 2 }); });
          layer.on('mouseout', () => layer.setStyle(depStyle(code)));
          layer.on('click', () => { if (view === 'structures' && !near) void toggleDep(code); });
        }
      }).addTo(map);

      cluster = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 45 });
      map.addLayer(cluster);
      tripLayer = L.layerGroup();
      nearLayer = L.layerGroup().addTo(map);
      tripLegend = L.control({ position: 'bottomright' });
      tripLegend.onAdd = () => {
        const box = L.DomUtil.create('div', 'carto-trip-legend');
        box.innerHTML = '<span class="is-out">Aller</span><span class="is-back">Retour au départ</span>';
        return box;
      };
      pinIcon = L.divIcon({ className: 'carto-pin', html: PIN_SVG, iconSize: [44, 58], iconAnchor: [22, 57] });
      map.on('click', ({ latlng }) => { if (view === 'trajet') void locate(latlng.wrap()); });
    }

    // --- Départements cliquables ----------------------------------------------------------------------------------------

    function depStyle(code) {
      const any = selected.size > 0 || view === 'trajet';
      return view === 'structures' && selected.has(code)
        ? { color: '#1d3f8f', weight: 3, opacity: 1, fillColor: '#1d3f8f', fillOpacity: 0.001 }
        : { color: '#1d3f8f', weight: 1, opacity: any ? 0.3 : 0.8, fillColor: '#1d3f8f', fillOpacity: any ? 0.001 : 0.05 };
    }

    function updateMask() {
      if (maskLayer) { map.removeLayer(maskLayer); maskLayer = null; }
      if (!selected.size || view === 'trajet') return;
      const rings = [[[85, -180], [85, 180], [-85, 180], [-85, -180]]];
      for (const f of global.DEP_GEO.features) {
        if (selected.has(f.properties.code)) depPolygons(f).forEach((pl) => rings.push(pl[0].map(([x, y]) => [y, x])));
      }
      maskLayer = global.L.polygon(rings, { pane: 'mask', stroke: false, fillColor: '#e4e7ec', fillOpacity: 0.8, interactive: false }).addTo(map);
    }

    function restyle() {
      for (const code of Object.keys(depLayers)) depLayers[code].setStyle(depStyle(code));
      updateMask();
    }

    function setPin(point) {
      if (pin) { map.removeLayer(pin); pin = null; }
      if (point) pin = global.L.marker([point.lat, point.lon], { icon: pinIcon, zIndexOffset: 10000, interactive: false, keyboard: false }).addTo(map);
    }

    /** Pose le pointeur sur l'élément de la fiche, et le garde visible à gauche d'elle. */
    function pointAt(point) {
      setPin(point);
      const hidden = Math.max(0, byId('map').getBoundingClientRect().right - document.getElementById('side-sheet').getBoundingClientRect().left);
      map.panInside([point.lat, point.lon], { paddingTopLeft: [40, 70], paddingBottomRight: [hidden < map.getSize().x - 120 ? hidden + 50 : 40, 40] });
    }

    const boundsOf = (points) => global.L.latLngBounds(points.map(({ lat, lon }) => [lat, lon]));

    function fit() {
      if (view === 'trajet') {
        if (trip) map.fitBounds(global.L.geoJSON(trip.lines).getBounds(), { padding: [60, 60] });
        else if (listStops().length) map.fitBounds(boundsOf(listStops()).pad(0.3), { maxZoom: 15 });
        else map.setView(FRANCE_VIEW.center, FRANCE_VIEW.zoom);
        return;
      }
      if (near) {
        map.fitBounds(global.L.latLng(near.point.lat, near.point.lon).toBounds(near.radius * 2000), { padding: [20, 20] });
        return;
      }
      const bounds = [...selected].filter((code) => depLayers[code]).map((code) => depLayers[code].getBounds());
      if (bounds.length) map.fitBounds(bounds.reduce((all, one) => all.extend(one), global.L.latLngBounds(bounds[0].getSouthWest(), bounds[0].getNorthEast())), { padding: [20, 20] });
      else if (imported.length) map.fitBounds(boundsOf(imported).pad(0.05));
      else map.setView(FRANCE_VIEW.center, FRANCE_VIEW.zoom);
    }

    /** La carte occupe la fenêtre entière ; la fiche reste au-dessus. */
    const isFullscreen = () => document.documentElement.classList.contains('carto-fullscreen');
    function setFullscreen(on) {
      const page = document.documentElement;
      page.classList.toggle('carto-fullscreen', on);
      const button = byId('fullscreen');
      const label = on ? 'Quitter le plein écran' : 'Plein écran';
      button.setAttribute('aria-pressed', String(on));
      button.setAttribute('aria-label', label);
      button.title = label;
      button.innerHTML = icon(on ? 'fullscreen_exit' : 'fullscreen');
      // Si le navigateur refuse son plein écran, la carte occupe quand même toute la fenêtre.
      if (on) page.requestFullscreen?.().catch(() => {});
      else if (document.fullscreenElement === page) document.exitFullscreen().catch(() => {});
    }

    // --- Structures ------------------------------------------------------------------------------------------------------

    const listAll = () => found.concat(imported);
    const distanceTo = (x) => distance(near.point, x);
    const isInArea = (x) => (near ? distanceTo(x) <= near.radius * 1000 : !selected.size || selected.has(depOf(x)));

    function gather() {
      const pick = (source) => [...selected].flatMap((code) => online[source][code] || []);
      const [guichets, esms] = [pick('guichets'), pick('esms')];
      found = guichets.concat(esms, Data.mergeInclusion(pick('inclusion'), guichets, esms));
    }

    /** Redessine avec ce qui est chargé, sans rien relire. */
    function update() {
      if (!section || !nexus.isShown()) return;
      section.items = listAll().filter(isInArea);
      tools.draw(section);
      if (sheet.getShown()?.type === 'sources') void sheet.refresh();
    }

    async function loadSource(source, code, load) {
      const key = `${source}:${code}`;
      const say = (state, text) => {
        states.set(key, { state, text });
        update();
      };
      try {
        if (!online[source][code]) {
          say('busy', 'Chargement…');
          const { list, missing = '' } = await load((count, page, pages) => {
            states.set(key, { state: 'busy', text: `${countOf(count, 'structure')}, page ${page} sur ${pages}…` });
            if (sheet.getShown()?.type === 'sources') void sheet.refresh();
          });
          online[source][code] = list;
          gather();
          say('ok', `${countOf(list.length, 'structure')}${missing ? ` (sans ${missing})` : ''}`);
        }
      } catch (error) {
        say('error', `Ne répond pas (${error.message}). Vérifiez la connexion, ou un blocage par le réseau de la structure.`);
      }
    }

    let loading = Promise.resolve();
    /** Charge ce qui manque pour les départements choisis ; `again` relit tout. Un choix fait pendant un chargement attend la fin du précédent. */
    async function loadSelection({ again = false } = {}) {
      const codes = [...selected];
      if (again) codes.forEach((code) => Object.values(online).forEach((byDep) => { delete byDep[code]; }));
      states.forEach((_, key) => { if (!selected.has(key.split(':')[1])) states.delete(key); });
      running += 1;
      gather();
      restyle();
      update();
      // Un département après l'autre pour FINESS et l'annuaire, qui limitent le nombre d'appels.
      const isChosen = (code) => selected.has(code); // retiré entre-temps, un département n'est plus lu
      loading = loading.then(async () => {
        const inclusion = codes.filter(isChosen).map((code) => loadSource('inclusion', code, async () => ({ list: await Data.loadInclusion(code) })));
        for (const code of codes) {
          if (isChosen(code)) await loadSource('guichets', code, async () => ({ list: await Data.loadGuichets(code) }));
          if (isChosen(code) && (loadsEsms || again)) await loadSource('esms', code, (progress) => Data.loadEsms(code, progress));
        }
        await Promise.all(inclusion);
      });
      await loading;
      running -= 1;
      states.forEach((_, key) => { if (!selected.has(key.split(':')[1])) states.delete(key); });
      gather();
      update();
    }

    async function toggleDep(code) {
      if (!selected.delete(code)) selected.add(code);
      section.limits.clear();
      const loading = loadSelection();
      fit();
      await loading;
    }

    async function showNear(point) {
      const from = near ? near.from : new Set(selected);
      near = { point, radius, from };
      selected = new Set(Data.depsAround(point, radius));
      section.limits.clear();
      if (view !== 'structures') setView('structures');
      const L = global.L;
      nearLayer.clearLayers();
      L.circle([point.lat, point.lon], { radius: radius * 1000, interactive: false, color: '#1e7b34', weight: 2, dashArray: '6 6', fillOpacity: 0.05 }).addTo(nearLayer);
      L.marker([point.lat, point.lon], { zIndexOffset: 1000, title: point.label, icon: L.divIcon({ className: '', iconSize: [26, 26], iconAnchor: [13, 13], html: '<span class="carto-step is-start">A</span>' }) }).addTo(nearLayer);
      const loading = loadSelection();
      fit();
      await loading;
    }

    /** Retire la recherche de proximité quand l'étape associée est supprimée. */
    function clearNear() {
      selected = near.from;
      near = null;
      nearLayer.clearLayers();
      gather();
      restyle();
      update();
    }

    /** Revient au département du point. */
    function leaveNear() {
      const dep = depOfCode(near.point.citycode);
      selected = new Set(dep ? [dep] : []);
      near = null;
      nearLayer.clearLayers();
      void loadSelection();
      fit();
    }

    function drawMarkers(list) {
      if (drawn && drawn.length === list.length && list.every((x, index) => x === drawn[index])) return;
      const L = global.L;
      drawn = list;
      cluster.clearLayers();
      markers.clear();
      list.forEach((x) => {
        const { color, symbol } = TH[x.theme];
        const html = `<span class="carto-marker" style="background:${color}">${icon(symbol)}</span>`;
        markers.set(x, L.marker([x.lat, x.lon], { icon: L.divIcon({ className: '', iconSize: [28, 28], iconAnchor: [14, 14], html }), title: `${x.nom}, ${TH[x.theme].label}` }).on('click', () => sheet.open('structure', String(x.id))));
      });
      cluster.addLayers([...markers.values()]);
    }

    /** Une structure comme étape d'un trajet ou centre d'une recherche. */
    const toPoint = (x) => ({ id: String(x.id), name: x.nom, label: [x.nom, x.commune].filter(Boolean).join(', '), postcode: x.cp || '', city: x.commune || '', citycode: depOf(x), lat: x.lat, lon: x.lon, structure: x });

    // --- Panneau --------------------------------------------------------------------------------------------------------------

    const block = (title, content, extra = '') => `<section class="panel home-block"><div class="home-block-head"><h2>${title}</h2>${extra}</div>${content}</section>`;
    const badge = (theme) => `<span class="carto-badge" style="background:${TH[theme].color}">${icon(TH[theme].symbol)}</span>`;
    const isOpen = (id) => sheet.getShown()?.id === String(id);
    const failures = () => [...states].filter(([, { state }]) => state === 'error').map(([key]) => key.split(':'));

    function renderArea() {
      if (near) {
        return block('À proximité', `<p>À moins de <select class="project-input carto-radius" data-carto="radius" data-focus="radius" aria-label="Rayon">${tools.optionsHtml(RADIUS.map((km) => [String(km), `${km} km`]), String(near.radius))}</select> de <strong>${esc(nameOf(near.point))}</strong></p>
          ${tools.textButton('Revenir aux départements', 'data-act="leave-near" data-focus="leave-near"')}`);
      }
      const pills = [...selected].map((code) => `<li>${esc(depName(code))}<button type="button" data-act="remove-dep" data-value="${code}" aria-label="Retirer ${esc(depName(code))}">${icon('close')}</button></li>`).join('');
      return block('Départements', `${pills ? `<ul class="sheet-pills">${pills}</ul>` : ''}<select class="project-input" data-carto="dep" data-focus="dep" aria-label="Ajouter un département">
        ${tools.optionsHtml([['', 'Ajouter…'], ...DEPS.filter(([code]) => !selected.has(code)).map(([code, name]) => [code, `${code} ${name}`])], '')}</select>`);
    }

    function renderThemes() {
      const counts = {};
      section.items.forEach(({ theme }) => { counts[theme] = (counts[theme] || 0) + 1; });
      const rows = THEMES.map(([key, label]) => `<label class="carto-theme"><input type="checkbox" class="project-check" data-carto="theme" data-focus="theme:${key}" value="${key}"${active.has(key) ? ' checked' : ''}>${badge(key)}<span>${label}</span><span class="task-sheet-empty">${counts[key] || 0}</span></label>`).join('');
      return `<section class="panel home-block"><details id="carto-themes" class="flow-rules"><summary>Thématiques <span class="task-sheet-empty">${active.size} sur ${THEMES.length}</span></summary>
        <div>${tools.textButton(active.size ? 'Tout décocher' : 'Tout cocher', 'data-act="all-themes" data-focus="all-themes"')}${rows}</div></details></section>`;
    }

    function renderStructures(list) {
      const { html, more } = tools.renderLimited(section, list, 'structures', 100, (x) => `<li class="${isOpen(x.id) ? 'is-open' : ''}">${badge(x.theme)}<div class="project-task-main">
        <button type="button" class="project-task-title" data-act="open-structure" data-value="${esc(x.id)}" data-focus="open:${esc(x.id)}">${esc(x.nom)}</button>
        <p class="list-details">${[near && formatDistance(distanceTo(x)), esc(typeOf(x)), esc(x.commune)].filter(Boolean).join(', ')}</p></div></li>`);
      const empty = running ? 'Chargement…' : !active.size ? 'Aucune thématique cochée.' : !selected.size && !imported.length ? 'Choisissez un département, ici ou sur la carte.' : 'Aucune structure ne correspond.';
      const failed = failures();
      const notice = failed.length ? `<p class="project-notice">${icon('warning')} ${[...new Set(failed.map(([source]) => ONLINE[source]))].join(', ')} : données indisponibles. ${tools.textButton('Voir les sources', 'data-act="sources"')}</p>` : '';
      return notice + block(countOf(list.length, 'structure'), html ? `<ul class="side-rows">${html}</ul>${more}` : `<p class="task-sheet-empty">${empty}</p>`, running && html ? '<span class="task-sheet-empty" role="status">Chargement…</span>' : '');
    }

    const listStops = () => [tripStart, ...tripStops].filter(Boolean);
    const inTrip = (id) => listStops().some((point) => point.id === id);

    function renderSuggestions() {
      const zone = byId('suggestions');
      if (!zone) return;
      zone.classList.toggle('hidden', !suggestions);
      if (!suggestions) return;
      zone.innerHTML = suggestions.list.map((point) => `<button type="button" data-act="add-stop" data-value="${esc(point.id)}">${icon(point.structure ? 'domain' : 'location_on')}
        <span>${esc(point.name)}<small>${esc([point.structure ? 'Structure' : Data.ADDRESS_TYPES[point.type] || point.type, cityOf(point)].filter(Boolean).join(', '))}</small></span></button>`).join('') + (suggestions.text ? `<p class="task-sheet-empty">${esc(suggestions.text)}</p>` : '');
    }

    function renderTrip() {
      const points = listStops();
      const leg = (index) => (trip ? `, ${formatKm(trip.legs[index].distance)}, ${formatTime(trip.legs[index].duration)}` : '');
      const step = (text, isStart) => `<span class="carto-step${isStart ? ' is-start' : ''}">${text}</span>`;
      const rows = points.map((point, index) => `<li class="${isOpen(point.id) ? 'is-open' : ''}">${step(index ? (trip ? index : '•') : 'D', !index)}<div class="project-task-main">
        <button type="button" class="project-task-title" data-act="open-stop" data-value="${esc(point.id)}" data-focus="stop:${esc(point.id)}">${esc(point.name)}</button>
        <p class="list-details">${esc(cityOf(point))}${index ? leg(index - 1) : ''}</p></div>
        <button type="button" class="project-icon-btn" data-act="remove-stop" data-value="${esc(point.id)}" aria-label="Retirer ${esc(nameOf(point))}" title="Retirer">${icon('close')}</button></li>`).join('');
      const back = trip?.back ? `<li>${step('D', true)}<div class="project-task-main"><p>Retour au départ</p><p class="list-details">${leg(trip.legs.length - 1).slice(2)}</p></div></li>` : '';
      const label = points.length ? 'Ajouter une destination' : 'Adresse de départ';
      const input = `<input type="search" class="project-input" id="carto-address" data-focus="address" maxlength="200" value="${esc(query)}" placeholder="${label}" aria-label="${label}" autocomplete="off">`;
      const addressField = points.length ? input : `<div class="carto-address-row">${input}<button type="button" class="project-icon-btn" data-act="locate-me" data-focus="locate-me" aria-label="Utiliser ma position" title="Utiliser ma position"${locating ? ' disabled' : ''}>${icon('my_location')}</button></div>`;
      const steps = block(`Étapes <span class="task-sheet-empty">${points.length}</span>`, `<div class="side-fields">
          ${addressField}
          <div id="carto-suggestions" class="carto-suggestions hidden" aria-live="polite"></div>
          <label class="carto-choice">Chercher dans <select class="project-input" data-carto="query-dep" data-focus="query-dep">${tools.optionsHtml([['', 'Toute la France'], ...DEPS.map(([code, name]) => [code, `${code} ${name}`])], queryDep)}</select></label>
          ${rows ? `<ul class="side-rows">${rows}${back}</ul>` : '<p class="task-sheet-empty">La première adresse est le départ. Les suivantes sont remises dans le meilleur ordre. Vous pouvez aussi cliquer sur la carte.</p>'}
          <label class="carto-choice">Chercher le trajet <select class="project-input" data-carto="trip-mode" data-focus="trip-mode">${tools.optionsHtml([['fastest', 'Le plus rapide'], ['shortest', 'Le plus court']], tripMode)}</select></label>
          <label class="sheet-switch"><input type="checkbox" class="project-check" data-carto="trip-back" data-focus="trip-back"${tripBack ? ' checked' : ''}><span>Revenir au départ</span></label>
          <p class="task-sheet-empty" role="status">${esc(tripState)}</p></div>`,
      points.length ? tools.textButton('Tout effacer', 'data-act="clear-trip" data-focus="clear-trip"') : '');
      const cost = trip ? `<section class="panel home-block"><div class="side-fields"><p class="carto-total"><strong>${formatKm(trip.distance)}</strong><strong>${formatTime(trip.duration)}</strong></p>
          <p role="status">${esc(fuel.text)}</p>
          <div class="side-pair"><label class="carto-choice">Carburant <select class="project-input" data-carto="fuel" data-focus="fuel">${tools.optionsHtml(Object.entries(FUELS).map(([key, [name]]) => [key, name]), fuel.type)}</select></label>
          <label class="carto-choice">L/100 km <input type="number" class="project-input" data-carto="fuel-use" data-focus="fuel-use" min="1" max="30" step="0.1" value="${fuel.use}"></label></div>
          <p class="task-sheet-empty">${esc(fuel.note)}</p></div></section>` : '';
      return `${steps}${cost}<section class="panel home-block"><details id="carto-explanation" class="flow-rules"><summary>Comment le trajet est-il calculé ?</summary><ul class="side-points">${EXPLANATION.map((text) => `<li>${text}</li>`).join('')}</ul></details></section>`;
    }

    let shown = [];
    function drawPanel() {
      const panel = byId('panel');
      if (!panel) return;
      const html = view === 'trajet' ? renderTrip() : renderArea() + renderThemes() + renderStructures(shown);
      if (panel.dataset.view === view && html === panel.source) return;
      const focused = panel.contains(document.activeElement) ? document.activeElement.dataset.focus : '';
      const opened = [...panel.querySelectorAll('details[open]')].map(({ id }) => id);
      const { scrollTop } = panel;
      panel.innerHTML = html;
      panel.source = html;
      panel.dataset.view = view;
      opened.forEach((id) => { const node = document.getElementById(id); if (node) node.open = true; });
      panel.scrollTop = scrollTop;
      if (focused) {
        const field = panel.querySelector(`[data-focus="${CSS.escape(focused)}"]`);
        field?.focus({ preventScroll: true });
        if (field?.id === 'carto-address') field.setSelectionRange(field.value.length, field.value.length);
      }
      renderSuggestions();
    }

    // --- Trajet ------------------------------------------------------------------------------------------------------------------

    let typing = 0;
    function typeQuery(value) {
      query = value;
      clearTimeout(typing);
      typing = setTimeout(() => void search(), 300);
    }

    /** Adresses officielles, et structures déjà chargées. */
    async function search() {
      const text = query.trim();
      queryTurn += 1;
      const turn = queryTurn;
      if (!text) suggestions = null;
      else if (!Data.canSearch(text)) suggestions = { list: [], text: 'Saisissez au moins 3 caractères.' };
      else {
        const structures = listAll().filter((x) => nexus.matchesQuery([x.nom, x.commune], text) && !inTrip(String(x.id))).slice(0, 3).map(toPoint);
        let failure = '';
        let addresses = [];
        try {
          addresses = await Data.searchAddresses(text, queryDep, 8);
        } catch (error) {
          failure = `Service d’adresses indisponible (${error.message}).`;
        }
        if (turn !== queryTurn) return;
        const list = [...addresses.filter(({ id }) => !inTrip(id)), ...structures];
        list.forEach((point) => places.set(point.id, point));
        suggestions = { list, text: failure || (list.length ? '' : 'Aucune adresse trouvée.') };
      }
      renderSuggestions();
    }

    /** Adresse la plus proche du point cliqué. */
    async function locate({ lat, lng }) {
      try {
        const address = await Data.nearestAddress({ lat, lon: lng });
        if (!address) return nexus.notify('Aucune adresse à proximité');
        places.set(address.id, address);
        return sheet.open('address', address.id);
      } catch (error) {
        return nexus.notify(`Service d’adresses indisponible (${error.message})`);
      }
    }

    /** Utilise la position du navigateur comme adresse de départ (coordonnées brutes si la BAN ne répond pas). */
    function locateMe() {
      if (locating || tripStart) return;
      if (!navigator.geolocation?.getCurrentPosition) {
        tripState = 'Géolocalisation indisponible dans ce navigateur.';
        drawPanel();
        return;
      }
      locating = true;
      tripState = 'Recherche de votre position…';
      drawPanel();
      navigator.geolocation.getCurrentPosition(async ({ coords: { latitude: lat, longitude: lon } }) => {
        let point = null;
        try {
          point = await Data.nearestAddress({ lat, lon });
        } catch (_) { /* repli sur les coordonnées du navigateur */ }
        locating = false;
        if (tripStart) return drawPanel(); // départ choisi entre-temps
        point ||= {
          id: `geo:${lat.toFixed(6)},${lon.toFixed(6)}`, name: 'Ma position', label: 'Ma position',
          postcode: '', city: '', oldcity: '', citycode: depOf({ lat, lon, cp: '' }), context: '',
          type: 'Position GPS', source: 'Position du navigateur', lat, lon
        };
        addStop(point);
        if (map && view === 'trajet') fit();
      }, (error) => {
        locating = false;
        const reasons = {
          1: 'Autorisation de localisation refusée.',
          2: 'Position indisponible.',
          3: 'Délai dépassé pour obtenir la position.'
        };
        tripState = reasons[error?.code] || 'Impossible d’obtenir votre position.';
        drawPanel();
      }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
    }

    /** La première adresse est le départ, les suivantes sont des destinations. */
    function addStop(point) {
      if (inTrip(point.id)) return;
      if (tripStart && tripStops.length >= TRIP_MAX) {
        nexus.notify(`${TRIP_MAX} destinations au maximum`);
        return;
      }
      places.set(point.id, point);
      if (tripStart) tripStops = [...tripStops, point]; else tripStart = point;
      query = '';
      queryTurn += 1;
      suggestions = null;
      void computeTrip();
    }

    function removeStop(id) {
      if (tripStart?.id === id) [tripStart = null, ...tripStops] = tripStops;
      else tripStops = tripStops.filter((point) => point.id !== id);
      if (near?.point.id === id) clearNear();
      void computeTrip();
    }

    function clearTrip() {
      const before = [tripStart, tripStops];
      const clearsNear = near && listStops().some(({ id }) => id === near.point.id);
      tripStart = null;
      tripStops = [];
      if (clearsNear) clearNear();
      void computeTrip();
      nexus.offerUndo('Trajet effacé', {
        ok: true,
        async undo() {
          [tripStart, tripStops] = before;
          return { ok: true };
        }
      }, computeTrip);
    }

    /** Le trajet se recalcule à chaque étape ou option changée. */
    async function computeTrip() {
      tripTurn += 1;
      const turn = tripTurn;
      trip = null;
      tripState = tripStart && tripStops.length ? 'Calcul du trajet…' : '';
      showTrip();
      if (!tripState) return;
      const result = await Data.planTrip(listStops(), { mode: tripMode, back: tripBack, isCurrent: () => turn === tripTurn });
      if (!result) return;
      tripState = result.error || '';
      if (!result.error) {
        trip = result;
        tripStops = result.stops;
        void priceFuel();
      }
      showTrip();
      if (trip && view === 'trajet') fit();
    }

    async function priceFuel() {
      const current = trip;
      const { type, use } = fuel;
      const isCurrent = () => trip === current && fuel.type === type && fuel.use === use;
      const say = (text, note = '') => {
        if (!isCurrent()) return;
        Object.assign(fuel, { text, note });
        drawPanel();
      };
      if (!(use > 0)) return say('Carburant : consommation à préciser');
      say('Carburant : calcul…');
      const dep = depOfCode(tripStart.citycode);
      try {
        const { price, isLocal } = await Data.fuelPrice(type, dep);
        const cost = (current.distance / 100000 * use * price).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
        return say(`Carburant : environ ${cost}`, `${price.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € le litre, prix moyen ${isLocal ? `du département ${dep}` : 'en France'} (prix-carburants.gouv.fr).`);
      } catch (error) {
        return say('Carburant : prix indisponible', `Le service des prix ne répond pas (${error.message}).`);
      }
    }

    function showTrip() {
      drawPanel();
      if (map) drawTrip();
      void sheet.refresh();
    }

    function drawTrip() {
      const L = global.L;
      tripLayer.clearLayers();
      if (trip) {
        const line = (geometry, style) => L.geoJSON(geometry, { interactive: false, style }).addTo(tripLayer);
        trip.lines.forEach((geometry) => line(geometry, { color: '#fff', weight: 11, opacity: 0.9 }));
        line(trip.lines[0], { color: '#1d4ed8', weight: 7 });
        // Retour plus fin et en pointillés : l'aller reste visible dessous quand une rue sert deux fois
        if (trip.back) line(trip.lines[1], { color: '#e6007e', weight: 4, dashArray: '9 7', lineCap: 'butt' });
      }
      drawLegend();
      listStops().forEach((point, index) => {
        const html = `<span class="carto-step${index ? '' : ' is-start'}">${index ? (trip ? index : '•') : 'D'}</span>`;
        L.marker([point.lat, point.lon], { icon: L.divIcon({ className: '', iconSize: [26, 26], iconAnchor: [13, 13], html }), zIndexOffset: 1000 })
          .bindTooltip(esc(nameOf(point)), { permanent: true, direction: 'top', offset: [0, -12], className: 'carto-trip-label' })
          .on('click', () => openPoint(point)).addTo(tripLayer);
      });
    }

    function drawLegend() {
      if (trip?.back && view === 'trajet') tripLegend.addTo(map); else tripLegend.remove();
    }

    const openPoint = ({ id, structure }) => sheet.open(structure ? 'structure' : 'address', id);

    // --- Fichiers importés ---------------------------------------------------------------------------------------------------------

    async function readSaved() {
      const [items, people] = await Promise.all([nexus.read('imports'), nexus.read('contacts')]);
      imported = items || [];
      contacts = people || {};
      const former = !items && localStorage.getItem(LEGACY_IMPORTS_STORAGE_KEY);
      if (!former) return;
      imported = JSON.parse(former);
      await nexus.save('imports', imported);
    }

    /** Enregistre structures et contacts ; l'annulation remet ce qu'il y avait avant. */
    async function saveFiles(message, nextItems, nextContacts) {
      const before = [imported, contacts];
      const write = async ([items, people]) => {
        if (items !== imported) await nexus.save('imports', items);
        if (people !== contacts) await nexus.save('contacts', people);
        [imported, contacts] = [items, people];
      };
      try {
        await write([nextItems, nextContacts]);
      } catch (error) {
        nexus.notify(`Import non enregistré (${error.message})`);
        return;
      }
      const refresh = async () => { update(); await sheet.refresh(); };
      nexus.offerUndo(message, { ok: true, undo: () => write(before).then(() => ({ ok: true })) }, refresh);
      await refresh();
    }

    const FORMER_FILE = 'Imports précédents';
    const fileOf = ({ file }) => file || FORMER_FILE;

    /** Un fichier par ligne : `[nom, structures, contacts]`. */
    function listFiles() {
      const files = new Map();
      const add = (name, index) => {
        if (!files.has(name)) files.set(name, [name, 0, 0]);
        files.get(name)[index] += 1;
      };
      imported.forEach((x) => add(fileOf(x), 1));
      Object.values(contacts).forEach(({ src }) => add(src, 2));
      return [...files.values()];
    }

    const removeFile = (name) => saveFiles('Fichier importé retiré', imported.filter((x) => fileOf(x) !== name), Object.fromEntries(Object.entries(contacts).filter(([, { src }]) => src !== name)));

    async function importFile(file) {
      if (!file) return;
      let content;
      try {
        content = await Data.readFile(file);
      } catch (_) {
        nexus.notify('Fichier vide ou illisible');
        return;
      }
      if (content.contacts) await importContacts(content.contacts, 'pour-les-personnes-agees.gouv.fr (CNSA)');
      else await askColumns(content.rows, file.name);
    }

    function importContacts(rows, label) {
      const { contacts: merged, count, ignored } = Data.mergeContacts(contacts, rows, label);
      if (!count) return nexus.notify('Aucun contact avec un n° FINESS valide');
      return saveFiles(`${countOf(count, 'contact')} ajouté${count > 1 ? 's' : ''}${ignored ? `, ${countOf(ignored, 'ligne')} ignorée${ignored > 1 ? 's' : ''}` : ''}`, imported, merged);
    }

    async function askColumns([head, ...rows], name) {
      const guess = Data.guessColumns(head);
      const options = [{ value: '-1', label: 'Absent du fichier' }, ...head.map((title, index) => ({ value: String(index), label: title || `Colonne ${index + 1}` }))];
      // Des contacts identifiés par n° FINESS et sans position : le fichier sert probablement à compléter les fiches.
      const isContacts = guess.finess >= 0 && (guess.mail >= 0 || guess.tel >= 0) && guess.lat < 0;
      const answer = await global.TaskMDAUI.ask({
        title: `Importer ${name}`,
        text: `${countOf(rows.length, 'ligne')} lue${rows.length > 1 ? 's' : ''}. Vérifiez à quoi correspond chaque colonne.`,
        confirmLabel: 'Importer',
        fields: [
          {
            name: 'use', label: 'Utilisation du fichier', type: 'radio', value: isContacts ? 'contacts' : 'add',
            options: [
              { value: 'add', label: 'Ajouter ces structures à la carte', hint: 'Sans latitude ni longitude, elles sont placées d’après leur adresse : quelques secondes pour 100 lignes.' },
              { value: 'contacts', label: 'Compléter les fiches existantes', hint: 'Seuls le n° FINESS, le téléphone, le courriel et le site sont repris.' }
            ]
          },
          ...Data.FIELDS.map(([key, label]) => ({ name: key, label, type: 'select', value: String(guess[key]), options })),
          { name: 'defaultTheme', label: 'Thématique par défaut', type: 'select', value: 'autre', options: THEMES.map(([value, label]) => ({ value, label })) }
        ]
      });
      if (!answer) return;
      const columns = Object.fromEntries(Data.FIELDS.map(([key]) => [key, Number(answer[key])]));
      if (answer.use === 'contacts') {
        const cell = (row, key) => (columns[key] >= 0 ? row[columns[key]] : '');
        await importContacts(rows.map((row) => Object.fromEntries(['finess', 'tel', 'mail', 'web'].map((key) => [key, cell(row, key)]))), name);
        return;
      }
      const say = (text) => {
        importing = text;
        void sheet.refresh();
      };
      say('Import en cours…');
      const { list, located, lost } = await Data.buildStructures(rows, columns, { file: name, defaultTheme: answer.defaultTheme, onProgress: (done, total) => say(`Import en cours : ${done} sur ${total}`) });
      say('');
      if (!list.length) {
        nexus.notify('Aucune structure à placer sur la carte');
        return;
      }
      const details = [located && `${located} placée${located > 1 ? 's' : ''} d’après l’adresse`, lost && `${countOf(lost, 'adresse')} introuvable${lost > 1 ? 's' : ''}`].filter(Boolean);
      await saveFiles([`${countOf(list.length, 'structure')} importée${list.length > 1 ? 's' : ''}`, ...details].join(', '), imported.concat(list), contacts);
      if (!selected.size && view === 'structures') fit();
    }

    function exportGeoJson() {
      const features = listAll().map((x) => Data.withContacts(x, contacts)).map(({ lat, lon, ...x }) => ({
        type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: { ...x, thematique: TH[x.theme].label }
      }));
      if (!features.length) return nexus.notify('Aucune structure chargée');
      return nexus.downloadFile(JSON.stringify({ type: 'FeatureCollection', features }), `structures-${[...selected].sort().join('-') || 'importees'}.geojson`, 'application/geo+json');
    }

    // --- Fiches --------------------------------------------------------------------------------------------------------------------------

    const outside = (url, label) => `<a class="home-link" href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}</a>`;
    const elsewhere = (ui, { lat, lon }, links) => ui.block('Voir ailleurs', `<div class="carto-links">${[...links,
      outside(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`, 'Itinéraire Google Maps'),
      outside(`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=18/${lat}/${lon}`, 'OpenStreetMap')].join('')}</div>`);
    const gestures = (ui, id) => ui.block('', `<div class="sheet-additions">${inTrip(id) ? '<span class="flow-tag is-good">Dans le trajet</span>' : `<button type="button" class="btn-primary project-main-btn" data-act="to-trip">${tripStart ? 'Ajouter au trajet' : 'Partir d’ici'}</button>`}
      <button type="button" class="project-chip" data-act="near">${icon('near_me')}<span>Structures à proximité</span></button></div>`);

    function renderStructure(x, ui) {
      const address = x.adresse && x.cp && x.adresse.includes(x.cp) ? x.adresse : [x.adresse, [x.cp, x.commune].filter(Boolean).join(' ')].filter(Boolean).join(', ');
      const via = Data.viaTrajectoireLinks(x);
      return `${x.alerte ? `<p class="project-notice">${icon('warning')} À vérifier : ${esc(x.alerte)}</p>` : ''}${ui.block('', `<p class="carto-kind">${badge(x.theme)}<span>${TH[x.theme].label}</span></p>${ui.facts([
        ['Type', esc(typeOf(x))], ['Gestionnaire', esc(x.gestionnaire)], ['Adresse', esc(address)],
        ['Téléphone', x.tel.map((tel) => `<a class="home-link" href="tel:${esc(tel.replace(/[^\d+]/g, ''))}">${esc(tel)}</a>`).join('<br>')],
        ['Courriel', x.mail.map((mail) => (mail.includes('@') ? `<a class="home-link" href="mailto:${esc(mail)}">${esc(mail)}</a>` : esc(mail))).join('<br>')],
        ['Site', x.web.map((url) => outside(Data.webUrl(url), url)).join('<br>')], ['Horaires', Data.listHours(x).map(esc).join('<br>')],
        ['N° FINESS', esc(x.finess)], ['SIRET', esc(x.siret)], ['Source', esc(x.src)]])}`)}${gestures(ui, String(x.id))}${elsewhere(ui, x, [
        ...via.map(([number, url]) => outside(url, `ViaTrajectoire${via.length > 1 ? ` (${number})` : ''}`)),
        x.siret && outside(`https://annuaire-entreprises.data.gouv.fr/etablissement/${x.siret}`, 'Annuaire des entreprises'),
        x.sp && outside(Data.webUrl(x.sp), 'Service-public'), x.lien && outside(Data.webUrl(x.lien), 'Fiche d’origine')].filter(Boolean))}`;
    }

    const renderAddress = (a, ui) => `${ui.block('', ui.facts([
      ['Type', esc(Data.ADDRESS_TYPES[a.type] || a.type)], ['Commune', esc(cityOf(a))], ['Commune déléguée', a.oldcity !== a.city ? esc(a.oldcity) : ''], ['Code INSEE', esc(a.citycode)],
      ['Territoire', esc(a.context)], ['Position GPS', `${a.lat.toFixed(6)}, ${a.lon.toFixed(6)}`], ['Identifiant', esc(a.id)], ['Source', esc(a.source || 'Base Adresse Nationale')]]))}${gestures(ui, a.id)}${elsewhere(ui, a, [
      a.source ? '' : outside(`https://adresse.data.gouv.fr/carte-base-adresse-nationale?id=${encodeURIComponent(a.id)}`, 'Base Adresse Nationale')].filter(Boolean))}`;

    function renderSources(_, ui) {
      const symbols = { ok: 'check_circle', error: 'warning', busy: 'hourglass_empty' };
      const lines = [...states].map(([key, { state, text }]) => {
        const [source, code] = key.split(':');
        return `<li class="is-${state}">${icon(symbols[state])}<div class="project-task-main"><p>${ONLINE[source]}, ${esc(depName(code))}</p><p class="list-details">${esc(text)}</p></div></li>`;
      }).join('');
      const files = listFiles().map(([name, structures, people]) => `<li>${icon('table_view')}<div class="project-task-main"><p>${esc(name)}</p><p class="list-details">${[structures && countOf(structures, 'structure'), people && countOf(people, 'contact')].filter(Boolean).join(', ')}</p></div>
        ${ui.iconButton('close', `Retirer ${esc(name)}`, `data-act="remove-file" data-value="${esc(name)}"`)}</li>`).join('');
      const seniors = [...selected].map((code) => outside(Data.seniorsUrl(code), depName(code))).join(', ');
      return `${ui.block('En ligne', `${lines ? `<ul class="side-rows carto-states">${lines}</ul>` : '<p class="task-sheet-empty">Choisissez d’abord un département.</p>'}${ui.toggle('auto', 'Charger les établissements FINESS à chaque choix de département', 'Sinon, seulement avec « Charger maintenant ».')}`,
        selected.size ? ui.textButton(running ? 'Chargement…' : 'Charger maintenant', `data-act="reload"${running ? ' disabled' : ''}`) : '')}
        ${ui.block('Vos fichiers', `${files ? `<ul class="side-rows">${files}</ul>` : ''}<input type="file" id="side-carto-file" data-input="file" accept=".csv,.txt,.xlsx,.xls,.xlsm,.json" class="hidden">
          <button type="button" class="drop-zone" data-act="pick-file">${icon('upload_file')}<span><strong>Déposer un fichier ici, ou cliquer pour le choisir</strong><small>Excel, CSV ou JSON. Pour ajouter des structures, ou compléter les fiches par leur n° FINESS.</small></span></button>
          ${importing ? `<p role="status">${esc(importing)}</p>` : ''}
          ${ui.folded('carto-help', 'Colonnes reconnues, et contacts pour personnes âgées', `<ul class="side-points"><li>${Data.FIELDS.map(([, label]) => label).join(', ')}.</li><li>CSV : séparateur « ; » ou « , », encodage UTF-8.</li><li>Préférez le courriel de l’établissement à celui d’une personne.</li>
            <li>Établissements pour personnes âgées : ouvrez les contacts de la CNSA${seniors ? ` (${seniors})` : ' après avoir choisi un département'}, enregistrez la page avec Ctrl + S, puis déposez ici le fichier .json.</li></ul>`)}`)}
        ${ui.block('Exporter', `<button type="button" class="project-chip" data-act="geojson">${icon('download')}<span>Exporter en GeoJSON</span></button>`)}`;
    }

    const SHEET_ACTIONS = {
      'to-trip': (record) => {
        addStop(record.nom ? toPoint(record) : record);
        if (view !== 'trajet') {
          setView('trajet');
          fit();
        }
      },
      near: (record) => void showNear(record.nom ? toPoint(record) : record)
    };
    const onMap = {
      onPaint(record) {
        if (!map || !nexus.isShown()) return;
        drawPanel();
        if (pin?.shown !== record.id) pointAt(record);
        pin.shown = record.id;
      },
      onClose() {
        if (map) setPin(null);
        setTimeout(drawPanel, 0);
      },
      actions: SHEET_ACTIONS
    };
    const findStructure = (id) => listAll().find((x) => String(x.id) === id) || listStops().find((point) => point.id === id)?.structure;
    sheet.addTypes({
      structure: { ...onMap, label: 'Structure', nameOf: ({ nom }) => nom, load: (id) => { const x = findStructure(id); return x && Data.withContacts(x, contacts); }, render: renderStructure },
      address: { ...onMap, label: 'Adresse', nameOf: ({ label }) => label, load: (id) => places.get(id), render: renderAddress },
      sources: {
        label: 'Cartographie', nameOf: () => 'Sources de données',
        load: () => ({ auto: loadsEsms }),
        render: renderSources,
        save(_, { auto }) {
          loadsEsms = auto;
          if (auto && selected.size) void loadSelection();
          return { ok: true };
        },
        actions: {
          reload: () => void loadSelection({ again: true }),
          'pick-file': () => document.getElementById('side-carto-file').click(),
          'remove-file': (_, { dataset }) => void removeFile(dataset.value),
          geojson: exportGeoJson
        },
        inputs: { file: (_, field) => { const [file] = field.files; field.value = ''; void importFile(file); } }
      }
    });

    // --- Rubrique --------------------------------------------------------------------------------------------------------------------------

    /** Chaque présentation retrouve sa position sur la carte. */
    function setView(next) {
      if (next === view) return;
      if (map) views[view] = [map.getCenter(), map.getZoom()];
      view = next;
      if (map) {
        const layers = { structures: [cluster, nearLayer], trajet: [tripLayer] };
        layers[view === 'trajet' ? 'structures' : 'trajet'].forEach((layer) => map.removeLayer(layer));
        layers[view].forEach((layer) => map.addLayer(layer));
        map.getContainer().classList.toggle('is-address', view === 'trajet');
        restyle();
        drawTrip();
        if (views[view]) map.setView(...views[view], { animate: false });
      }
      tools.draw(section);
    }

    const ACTIONS = {
      fit,
      fullscreen: () => setFullscreen(!isFullscreen()),
      sources: () => void sheet.open('sources'),
      'remove-dep': (_, { dataset }) => void toggleDep(dataset.value),
      'leave-near': leaveNear,
      'all-themes'() {
        if (active.size) active.clear(); else THEMES.forEach(([key]) => active.add(key));
        tools.draw(section);
      },
      'open-structure': (_, { dataset }) => {
        const x = findStructure(dataset.value);
        cluster.zoomToShowLayer(markers.get(x), () => void sheet.open('structure', dataset.value));
      },
      'open-stop': (_, { dataset }) => void openPoint(listStops().find(({ id }) => id === dataset.value)),
      'add-stop': (_, { dataset }) => {
        addStop(places.get(dataset.value));
        byId('address').focus();
      },
      'remove-stop': (_, { dataset }) => removeStop(dataset.value),
      'clear-trip': clearTrip,
      'locate-me': locateMe
    };

    const CHANGES = {
      dep: ({ value }) => { if (value) void toggleDep(value); },
      radius({ value }) {
        radius = Number(value);
        void showNear(near.point);
      },
      theme({ value, checked }) {
        if (checked) active.add(value); else active.delete(value);
        tools.draw(section);
      },
      'query-dep'({ value }) {
        queryDep = value;
        void search();
      },
      'trip-mode'({ value }) {
        tripMode = value;
        void computeTrip();
      },
      'trip-back'({ checked }) {
        tripBack = checked;
        void computeTrip();
      },
      fuel({ value }) {
        fuel = { ...fuel, type: value, use: FUELS[value][1] };
        void priceFuel();
      },
      'fuel-use'({ value }) {
        fuel = { ...fuel, use: parseFloat(value) };
        void priceFuel();
      }
    };

    function bind(root) {
      root.addEventListener('change', ({ target }) => CHANGES[target.dataset.carto]?.(target));
      root.addEventListener('input', ({ target }) => { if (target.id === 'carto-address') typeQuery(target.value); });
      root.addEventListener('keydown', ({ target, key }) => { if (key === 'Enter' && target.id === 'carto-address') byId('suggestions').querySelector('button')?.click(); });
      // Avant les autres raccourcis : Échap ferme d'abord la fiche, puis quitte le plein écran.
      document.addEventListener('keydown', ({ key }) => { if (key === 'Escape' && isFullscreen() && !sheet.getShown() && !document.querySelector('dialog[open]')) setFullscreen(false); }, true);
      document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && isFullscreen()) setFullscreen(false); });
      const side = document.getElementById('side-sheet');
      const zoneOf = (event) => event.target.closest?.('.drop-zone[data-act="pick-file"]');
      side.addEventListener('dragover', (event) => {
        const zone = zoneOf(event);
        if (!zone) return;
        event.preventDefault();
        zone.classList.add('is-over');
      });
      side.addEventListener('dragleave', (event) => zoneOf(event)?.classList.remove('is-over'));
      side.addEventListener('drop', (event) => {
        const zone = zoneOf(event);
        if (!zone) return;
        event.preventDefault();
        zone.classList.remove('is-over');
        void importFile(event.dataTransfer.files[0]);
      });
    }

    function createSection(sharedTools) {
      tools = sharedTools;
      section = {
        content: 'carto-content', word: 'structure', suffix: 'e', create: '', search: 'Rechercher une structure',
        views: [['structures', 'domain', 'Structures'], ['trajet', 'route', 'Adresses et trajet']],
        viewId: (name) => `carto-view-${name}`,
        getView: () => view,
        setView,
        sort: 'name',
        sorts: { name: ['Nom', (a, b) => (near ? distanceTo(a) - distanceTo(b) : 0) || tools.byName(a.nom, b.nom)] },
        showsSort: () => false,
        showsTools: () => true,
        drawsEmpty: () => true,
        canCreate: () => false,
        idOf: ({ id }) => String(id),
        nameOf: ({ nom }) => nom,
        texts: (x) => [x.nom, x.gestionnaire, x.commune, x.type, x.finess, TH[x.theme].label],
        quickFilters: () => [],
        filters: () => [],
        keepsSummary: () => Boolean(near),
        summarize: () => (near ? `Autour de ${esc(nameOf(near.point))}` : [...selected].map(depName).join(', ') || 'Structures importées'),
        async load() {
          await nexus.load(...LIBRARIES);
          await readSaved();
          return listAll().filter(isInArea);
        },
        render(items) {
          shown = items.filter(({ theme }) => active.has(theme));
          return SKELETON;
        },
        onRendered() {
          document.querySelector('#global-cartography-section [data-part="search"]').classList.toggle('hidden', view === 'trajet');
          const isFirst = !map;
          if (isFirst) initMap();
          drawMarkers(shown);
          drawPanel();
          if (isFirst && imported.length) fit();
        },
        pageActions: () => [['database', 'Sources de données', () => sheet.open('sources')], ['download', 'Exporter en GeoJSON', exportGeoJson], null, ['help', 'Aide', nexus.openHelp]],
        actions: ACTIONS,
        bind
      };
      return section;
    }

    return { section: createSection, help: HELP };
  });
}(window));
