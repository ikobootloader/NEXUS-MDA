// taskmda-cartography.js
// Rubrique "Cartographie" : structures d'accompagnement par département (guichets publics, FINESS, imports CSV).
// Dépendances : vendor/leaflet.js, vendor/leaflet.markercluster.js, vendor/maplibre-gl.js, vendor/leaflet-maplibre-gl.js,
// vendor/departements-france.js (window.DEP_GEO).
(function initTaskMdaCartographyModule(global) {
  'use strict';

  /* ===================== CONFIGURATION ===================== */
  const CFG = {
    entreprises: 'https://recherche-entreprises.api.gouv.fr/search',
    // Répertoire FINESS (Opendatasoft, même source que l'annuaire des Référentiels) : catégories, téléphones, établissements sans SIRET
    finess: 'https://data.opendatasoft.com/api/explore/v2.1/catalog/datasets/healthref-france-finess%40public/exports/json',
    // Annuaire de l'éducation : courriels des établissements médico-sociaux scolarisant (IME, ITEP…), par SIRET
    education: 'https://data.education.gouv.fr/api/explore/v2.1/catalog/datasets/fr-en-annuaire-education/exports/json',
    // data·inclusion (structures) sur data.gouv.fr : CCAS, insertion, médiation numérique, aide aux aidants
    inclusion: 'https://tabular-api.data.gouv.fr/api/resources/fd4cb3ef-5c31-4c99-92fe-2cd8016c0ca5/data/',
    // Annuaire des personnes âgées (CNSA) : illisible depuis NEXUS (CORS), à enregistrer puis importer
    personnesAgees: 'https://www.pour-les-personnes-agees.gouv.fr/api/v1/annuaire/heb?dept_numero=',
    dila: 'https://api-lannuaire.service-public.gouv.fr/api/explore/v2.1/catalog/datasets/api-lannuaire-administration/exports/json',
    geocoders: ['https://data.geopf.fr/geocodage/search', 'https://api-adresse.data.gouv.fr/search/'],
    // Base Adresse Nationale : service officiel de géocodage de la Géoplateforme (remplace api-adresse.data.gouv.fr)
    ban: 'https://data.geopf.fr/geocodage/',
    // Itinéraires routiers de l'IGN (données BD TOPO), 15 étapes au plus par appel
    route: 'https://data.geopf.fr/navigation/itineraire',
    // Prix des carburants en temps réel, station par station (prix-carburants.gouv.fr)
    fuel: 'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records',
    // Lien ViaTrajectoire : {finess} est remplacé par le numéro FINESS géographique.
    // Schéma vérifié pour le handicap ; celui des personnes âgées reste à confirmer (null = pas de lien).
    viatrajectoire: { ph: 'https://usager.viatrajectoire.fr/fiche-etablissement/personnes-situation-handicap/{finess}', pa: null }
  };
  const DEFAULT_DEPARTEMENT = '61';
  const FRANCE_VIEW = { center: [46.6, 2.4], zoom: 6 };
  const MAX_LIST_ITEMS = 400;
  const BASE_LAYER_STORAGE_KEY = 'taskmda_cartography_base_layer';
  const ROADS_STORAGE_KEY = 'taskmda_cartography_roads';
  // Clé utilisée par l'ancienne application autonome (cartographie-mda.html), reprise une seule fois.
  const LEGACY_IMPORTS_STORAGE_KEY = 'cartoMDA.imports';

  const THEMES = [
    ['accueil', 'Accueil et orientation', '#1d3f8f'],
    ['emploi', 'Emploi et formation', '#8a5a00'],
    ['logement', 'Logement', '#6d3fa0'],
    ['soins', 'Parcours de soins', '#c0392b'],
    ['domicile', 'Prestation à domicile', '#0f7c74'],
    ['scolarite', 'Scolarité', '#d35400'],
    ['numerique', 'Démarches numériques', '#2c7fb8'],
    ['justice', 'Protection judiciaire', '#4a4a4a'],
    ['esms', 'ESMS', '#2e8b3e'],
    ['asso', 'Association de soutien', '#b5338a'],
    ['autre', 'Autres services publics', '#8c95a6']
  ];
  const TH = Object.fromEntries(THEMES.map((t) => [t[0], { label: t[1], color: t[2] }]));

  // Types de l'Annuaire de l'administration (codes pivot DILA, liste du 20/11/2024)
  const PIVOT = {
    caf: 'accueil', cidf: 'accueil', clic: 'accueil', france_services: 'accueil', cij: 'accueil', maison_handicapees: 'accueil', cpam: 'accueil', msa: 'accueil',
    france_travail: 'emploi', cap_emploi: 'emploi', mission_locale: 'emploi', afpa: 'emploi', greta: 'emploi',
    anah: 'logement', adil: 'logement', fr_renov: 'logement',
    pmi: 'soins',
    accompagnement_personnes_agees: 'domicile',
    inspection_academique: 'scolarite', cio: 'scolarite',
    tgi: 'justice', ti: 'justice', Point_justice: 'justice', permanence_juridique: 'justice', mjd: 'justice'
  };
  // Catégories FINESS (codes vérifiés dans les nomenclatures ANS / DREES)
  const FINESS_CAT = {
    esms: [448, 449, 255, 395, 390, 183, 192, 186, 194, 195, 196, 182, 500, 246, 188, 189, 445, 446, 382, 252, 253, 437, 370, 249, 238, 502, 177, 175, 166, 236, 286, 295, 378, 462],
    soins: [156, 425, 124, 355, 106, 292, 101, 190, 197, 178, 223, 109, 127, 128, 141, 146, 161, 165, 180, 228, 230, 268, 347, 362, 365, 603, 604, 606, 608, 617, 636, 637, 638, 645, 697, 698],
    domicile: [209, 460, 354, 207, 242, 640],
    logement: [257, 202, 214, 259, 258, 219, 256, 442, 443],
    accueil: [463, 461, 609],
    emploi: [247],
    justice: [241, 340, 344, 440, 441]
  };
  const CAT2TH = {};
  for (const [t, l] of Object.entries(FINESS_CAT)) l.forEach((c) => { CAT2TH[c] = t; });
  const PH_CATS = new Set([437, 448, 449, 255, 395, 390, 183, 192, 186, 194, 195, 196, 182, 246, 188, 189, 445, 446, 382, 252, 253]);
  const PA_CATS = new Set([500, 202, 207]);
  // Codes NAF (activité principale) des établissements renvoyés par l'API Recherche d'entreprises.
  // [thématique, libellé, public ViaTrajectoire 'ph' / 'pa' / null]. Codes absents => « Autres ».
  const NAF = {
    '87.10A': ['esms', 'Hébergement médicalisé pour personnes âgées', 'pa'],
    '87.10B': ['esms', 'Hébergement médicalisé pour enfants handicapés', 'ph'],
    '87.10C': ['esms', 'Hébergement médicalisé pour adultes handicapés et autre', 'ph'],
    '87.20A': ['esms', 'Hébergement social pour handicapés mentaux et malades mentaux', 'ph'],
    '87.20B': ['soins', 'Hébergement social pour toxicomanes', null],
    '87.30A': ['esms', 'Hébergement social pour personnes âgées', 'pa'],
    '87.30B': ['esms', 'Hébergement social pour handicapés physiques', 'ph'],
    '87.90A': ['esms', 'Hébergement social pour enfants en difficultés', null],
    '87.90B': ['logement', 'Hébergement social pour adultes et familles en difficultés', null],
    '88.10A': ['domicile', 'Aide à domicile', null],
    '88.10B': ['esms', 'Accueil ou accompagnement sans hébergement d\'adultes handicapés ou de personnes âgées', 'ph'],
    '88.10C': ['esms', 'Aide par le travail', 'ph'],
    '88.91B': ['esms', 'Accueil ou accompagnement sans hébergement d\'enfants handicapés', 'ph'],
    '88.99A': ['accueil', 'Autre accueil ou accompagnement sans hébergement d\'enfants et d\'adolescents', null],
    '88.99B': ['accueil', 'Action sociale sans hébergement n.c.a.', null],
    '86.10Z': ['soins', 'Activités hospitalières', null],
    '86.21Z': ['soins', 'Activité des médecins généralistes (centres de santé…)', null],
    '86.90D': ['domicile', 'Activités des infirmiers et des sages-femmes (SSIAD…)', null]
  };

  const DEPS = '01 Ain|02 Aisne|03 Allier|04 Alpes-de-Haute-Provence|05 Hautes-Alpes|06 Alpes-Maritimes|07 Ardèche|08 Ardennes|09 Ariège|10 Aube|11 Aude|12 Aveyron|13 Bouches-du-Rhône|14 Calvados|15 Cantal|16 Charente|17 Charente-Maritime|18 Cher|19 Corrèze|2A Corse-du-Sud|2B Haute-Corse|21 Côte-d\'Or|22 Côtes-d\'Armor|23 Creuse|24 Dordogne|25 Doubs|26 Drôme|27 Eure|28 Eure-et-Loir|29 Finistère|30 Gard|31 Haute-Garonne|32 Gers|33 Gironde|34 Hérault|35 Ille-et-Vilaine|36 Indre|37 Indre-et-Loire|38 Isère|39 Jura|40 Landes|41 Loir-et-Cher|42 Loire|43 Haute-Loire|44 Loire-Atlantique|45 Loiret|46 Lot|47 Lot-et-Garonne|48 Lozère|49 Maine-et-Loire|50 Manche|51 Marne|52 Haute-Marne|53 Mayenne|54 Meurthe-et-Moselle|55 Meuse|56 Morbihan|57 Moselle|58 Nièvre|59 Nord|60 Oise|61 Orne|62 Pas-de-Calais|63 Puy-de-Dôme|64 Pyrénées-Atlantiques|65 Hautes-Pyrénées|66 Pyrénées-Orientales|67 Bas-Rhin|68 Haut-Rhin|69 Rhône|70 Haute-Saône|71 Saône-et-Loire|72 Sarthe|73 Savoie|74 Haute-Savoie|75 Paris|76 Seine-Maritime|77 Seine-et-Marne|78 Yvelines|79 Deux-Sèvres|80 Somme|81 Tarn|82 Tarn-et-Garonne|83 Var|84 Vaucluse|85 Vendée|86 Vienne|87 Haute-Vienne|88 Vosges|89 Yonne|90 Territoire de Belfort|91 Essonne|92 Hauts-de-Seine|93 Seine-Saint-Denis|94 Val-de-Marne|95 Val-d\'Oise|971 Guadeloupe|972 Martinique|973 Guyane|974 La Réunion|976 Mayotte'
    .split('|').map((s) => [s.split(' ')[0], s.slice(s.indexOf(' ') + 1)]);

  // Réseaux data·inclusion : [thématique, libellé, code pivot DILA équivalent]. Le premier de cette liste l'emporte.
  const RESEAUX = {
    'france-service': ['accueil', 'France services', 'france_services'],
    'maison-departementale-de-lautonomie': ['accueil', 'Maison départementale de l\'autonomie', 'maison_handicapees'],
    mdph: ['accueil', 'MDPH', 'maison_handicapees'],
    'ccas-cias': ['accueil', 'CCAS / CIAS'],
    'maisons-des-solidarites': ['accueil', 'Maison des solidarités'],
    cidff: ['accueil', 'CIDFF', 'cidf'],
    cpam: ['accueil', 'CPAM', 'cpam'],
    'mission-locale': ['emploi', 'Mission locale', 'mission_locale'],
    'france-travail': ['emploi', 'France Travail', 'france_travail'],
    'cap-emploi-reseau-cheops': ['emploi', 'Cap emploi', 'cap_emploi'],
    afpa: ['emploi', 'AFPA', 'afpa'],
    aci: ['emploi', 'Atelier et chantier d\'insertion'],
    ei: ['emploi', 'Entreprise d\'insertion'],
    etti: ['emploi', 'Entreprise de travail temporaire d\'insertion'],
    ai: ['emploi', 'Association intermédiaire'],
    geiq: ['emploi', 'GEIQ'],
    'action-logement': ['logement', 'Action Logement'],
    chrs: ['logement', 'CHRS'],
    chu: ['logement', 'Centre d\'hébergement d\'urgence'],
    cada: ['logement', 'CADA'],
    cph: ['logement', 'Centre provisoire d\'hébergement'],
    huda: ['logement', 'HUDA'],
    siao: ['logement', 'SIAO'],
    'residences-fjt': ['logement', 'Foyer de jeunes travailleurs'],
    csapa: ['soins', 'CSAPA'],
    caarud: ['soins', 'CAARUD'],
    cmp: ['soins', 'Centre médico-psychologique'],
    esat: ['esms', 'ESAT'],
    spip: ['justice', 'SPIP'],
    pjj: ['justice', 'Protection judiciaire de la jeunesse'],
    'points-justice': ['justice', 'Point-justice', 'Point_justice'],
    'conseillers-numeriques': ['numerique', 'Conseiller numérique'],
    'aidants-connect': ['numerique', 'Aidants Connect']
  };
  // Producteurs data·inclusion : [libellé, thématique à défaut de réseau reconnu]. Producteurs absents => « Autres ».
  const PRODUCTEURS = {
    'mediation-numerique': ['Médiation numérique', 'numerique'],
    'emplois-de-linclusion': ['Emplois de l\'inclusion', 'emploi'],
    'france-travail': ['France Travail', 'emploi'],
    'carif-oref': ['Carif-Oref', 'emploi'],
    'reseau-alpha': ['Réseau Alpha', 'emploi'],
    'action-logement': ['Action Logement', 'logement'],
    'ma-boussole-aidants': ['Ma Boussole Aidants', 'accueil'],
    dora: ['DORA', 'accueil'],
    monenfant: ['monenfant.fr', 'autre']
  };

  // Colonnes CSV reconnues : [clé, libellé, motif appliqué à l'en-tête normalisé]
  const FIELDS = [
    ['finess', 'N° FINESS', /finess|nofinesset|^nof/],
    ['nom', 'Nom', /^nom|raison|^rs$|rslongue|denomination|libelle_?etab/],
    ['categorie', 'Code catégorie FINESS', /categ.*(code)?$|^cat(egorie)?$|categetab/],
    ['theme', 'Thématique (texte)', /th[eé]matique|theme/],
    ['type', 'Type / libellé catégorie', /libcateg|libelle_?cat|^type/],
    ['adresse', 'Adresse', /adresse|voie|ligneacheminement_?non/],
    ['cp', 'Code postal', /code_?postal|^cp$/],
    ['commune', 'Commune', /commune|ville/],
    ['tel', 'Téléphone', /tel|phone/],
    ['mail', 'Courriel', /mail|courriel/],
    ['web', 'Site web', /site|web|url/],
    ['horaires', 'Horaires (texte)', /horaire|ouverture/],
    ['lat', 'Latitude', /^lat/],
    ['lon', 'Longitude', /^lon|^lng/]
  ];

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

  const $ = (id) => document.getElementById(`carto-${id}`);
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const parseJson = (v) => { if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch (_) { return v; } };
  const toArray = (v) => { const p = parseJson(v); return Array.isArray(p) ? p : (p ? [p] : []); };
  const webUrl = (u) => (/^https?:/i.test(u) ? u : `https://${u}`);
  const formatTel = (v) => {
    const digits = String(v).replace(/[^\d+]/g, '').replace(/^(\+|00)33/, '0');
    return /^0\d{9}$/.test(digits) ? digits.replace(/(\d\d)(?=\d)/g, '$1 ') : String(v).trim();
  };
  const splitMails = (v) => String(v || '').split(/[\s;,]+/).filter((m) => /^[^@]+@[^@]+\.[^@]+$/.test(m));

  /**
   * @param {object} opts
   * @param {() => Promise<object|null>} opts.loadImportsRow ligne chiffrée des structures importées
   * @param {(items: object[]) => Promise<void>} opts.saveImports
   * @param {() => Promise<object|null>} opts.loadContactsRow ligne chiffrée des contacts importés (par n° FINESS)
   * @param {(contacts: object) => Promise<void>} opts.saveContacts
   * @param {(content: string, filename: string, mimeType: string) => void} opts.downloadBlobFile
   * @param {(modalId: string, close: () => void) => void} opts.registerSafeBackdropClose
   */
  function createModule(opts) {
    const esc = global.TaskMDACoreUtils.escapeHtml;
    const norm = global.TaskMDACoreUtils.normalizeSearch;

    /* ===================== ÉTAT ===================== */
    let map = null;
    let cluster = null;
    let pinIcon = null;
    let pin = null;
    let maskLayer = null;
    let dila = [];
    let esms = [];
    let inclusion = [];
    let imported = [];
    let contacts = {}; // contacts importés : { [n° FINESS]: { tel, mail, web, src } }
    let selected = new Set();
    let pendingRows = null;
    let pendingName = '';
    let runningLoads = 0;
    let openedId = null;
    const dilaByDep = {};
    const esmsByDep = {};
    const inclusionByDep = {};
    const esmsNotes = {}; // compléments (téléphones, courriels) qui n'ont pas pu être lus, par département
    const depLayers = {};
    const statusLines = {};
    const markers = new Map();
    let mode = 'structures';
    const views = {};
    let addressLayer = null;
    let addresses = [];
    let openedAddress = null;
    let addressRequest = 0;
    let tripLayer = null;
    let tripLegend = null;
    let tripStart = null;
    let tripStops = [];
    let trip = null; // dernier trajet calculé ; null dès qu'une étape ou une option change
    let tripRequest = 0;
    let nextRouteCall = 0;
    const fuelPrices = {}; // prix moyens par département ('' : France entière)
    let near = null; // recherche à proximité d'une adresse : { point, radius (km) }
    let nearLayer = null;
    const active = new Set(THEMES.map((t) => t[0]).filter((k) => k !== 'autre'));

    /* ===================== IMPORTS CONSERVÉS (IndexedDB chiffrée) ===================== */
    async function readImports() {
      const row = await opts.loadImportsRow();
      if (row) return Array.isArray(row.items) ? row.items : [];
      let legacy = [];
      try { legacy = toArray(localStorage.getItem(LEGACY_IMPORTS_STORAGE_KEY)); } catch (_) { /* stockage indisponible */ }
      if (legacy.length) await opts.saveImports(legacy);
      return legacy;
    }

    /* ===================== CARTE ===================== */
    function initMap() {
      const L = global.L;
      // maxZoom fixe : indispensable au regroupement des marqueurs quand aucun fond tuilé n'est affiché.
      // trackResize désactivé : la rubrique peut être masquée, la taille est suivie par ResizeObserver.
      map = L.map($('map'), { zoomControl: true, minZoom: 5, maxZoom: 19, trackResize: false }).setView(FRANCE_VIEW.center, FRANCE_VIEW.zoom);
      new ResizeObserver(() => {
        if ($('map').offsetWidth) map.invalidateSize();
        else setFullscreen(false); // rubrique quittée ou session verrouillée : rendre l'en-tête et le menu
      }).observe($('map'));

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
          layer.on('mouseover', () => { if (mode === 'structures' && !selected.has(code)) layer.setStyle({ fillOpacity: 0.28, weight: 2 }); });
          layer.on('mouseout', () => layer.setStyle(depStyle(code)));
          layer.on('click', (e) => { if (mode === 'structures') void withLoading(() => selectDep(code, e.originalEvent.ctrlKey || e.originalEvent.metaKey || e.originalEvent.shiftKey)); });
        }
      }).addTo(map);

      cluster = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 45 });
      map.addLayer(cluster);
      addressLayer = L.layerGroup();
      tripLayer = L.layerGroup();
      nearLayer = L.layerGroup().addTo(map);
      tripLegend = L.control({ position: 'topright' });
      tripLegend.onAdd = () => {
        const box = L.DomUtil.create('div', 'carto-trip-legend');
        box.innerHTML = '<span class="is-out">Aller</span><span class="is-back">Retour au départ</span>';
        return box;
      };
      pinIcon = L.divIcon({ className: 'carto-pin', html: PIN_SVG, iconSize: [44, 58], iconAnchor: [22, 57] });
    }

    /* ===================== DÉPARTEMENTS CLIQUABLES ===================== */
    function depStyle(code) {
      const any = selected.size > 0 || mode === 'adresses';
      return mode === 'structures' && selected.has(code)
        ? { color: '#1d3f8f', weight: 3, opacity: 1, fillColor: '#1d3f8f', fillOpacity: 0.001 }
        : { color: '#1d3f8f', weight: 1, opacity: any ? 0.3 : 0.8, fillColor: '#1d3f8f', fillOpacity: any ? 0.001 : 0.05 };
    }

    const depPolygons = (feature) => (feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates);

    function updateMask() {
      if (maskLayer) { map.removeLayer(maskLayer); maskLayer = null; }
      if (!selected.size || mode === 'adresses') return;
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

    // Département d'un point (pour filtrer les imports) : test point-dans-polygone, sinon code postal.
    function inRing(x, y, ring) {
      let inside = false;
      for (let i = 0, k = ring.length - 1; i < ring.length; k = i++) {
        const [xi, yi] = ring[i];
        const [xk, yk] = ring[k];
        if ((yi > y) !== (yk > y) && x < (xk - xi) * (y - yi) / (yk - yi) + xi) inside = !inside;
      }
      return inside;
    }

    function depOf(x) {
      if (x.dep) return x.dep;
      for (const f of global.DEP_GEO.features) {
        if (depPolygons(f).some((pl) => inRing(x.lon, x.lat, pl[0]) && !pl.slice(1).some((h) => inRing(x.lon, x.lat, h)))) {
          return (x.dep = f.properties.code);
        }
      }
      const cp = String(x.cp || '');
      return (x.dep = cp.startsWith('97') ? cp.slice(0, 3) : cp.startsWith('20') ? (+cp < 20200 ? '2A' : '2B') : cp.slice(0, 2));
    }

    /* ===================== ÉTABLISSEMENTS FINESS (API Recherche d'entreprises, en direct) ===================== */
    async function fetchEsms(dep, progress) {
      const out = [];
      const closed = new Set(); // n° FINESS rattachés à un SIRET fermé
      const seen = new Set();
      for (let page = 1; page <= 400; page++) {
        const url = `${CFG.entreprises}?est_finess=true&departement=${encodeURIComponent(dep)}&per_page=25&page=${page}&limite_matching_etablissements=100`;
        let res = await fetch(url);
        if (res.status === 429) { await sleep(2000); res = await fetch(url); }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const d = await res.json();
        for (const ul of d.results || []) {
          const etabs = ul.matching_etablissements && ul.matching_etablissements.length ? ul.matching_etablissements : (ul.siege ? [ul.siege] : []);
          for (const e of etabs) {
            if (!e || seen.has(e.siret)) continue;
            const fin = [].concat(e.liste_finess || []).filter(Boolean);
            if ('liste_finess' in e && !fin.length) continue; // établissement de l'entité sans n° FINESS
            if (e.etat_administratif && e.etat_administratif !== 'A') { fin.forEach((f) => closed.add(String(f))); continue; }
            const lat = parseFloat(e.latitude);
            const lon = parseFloat(e.longitude);
            if (!isFinite(lat) || !isFinite(lon)) continue;
            seen.add(e.siret);
            const naf = e.activite_principale || ul.activite_principale || '';
            const n = NAF[naf];
            const ens = [].concat(e.liste_enseignes || []).filter(Boolean)[0] || e.nom_commercial;
            out.push({
              src: 'API Recherche d\'entreprises (FINESS)', id: 'ent' + e.siret,
              nom: ens ? `${ens}` : (ul.nom_complet || ul.nom_raison_sociale || '(sans nom)'),
              gestionnaire: ens ? (ul.nom_complet || '') : '',
              finess: fin.join(', '), finessList: fin, siret: e.siret, naf,
              type: n ? `${n[1]} (NAF ${naf})` : (naf ? `NAF ${naf}` : ''),
              theme: n ? n[0] : 'autre', vt: n ? n[2] : null,
              adresse: e.adresse || '', cp: e.code_postal || '', commune: e.libelle_commune || '',
              lat, lon, tel: [], mail: [], web: []
            });
          }
        }
        progress(out.length, page, d.total_pages || 1);
        if (page >= (d.total_pages || 1)) break;
        await sleep(170); // l'API limite à 7 requêtes par seconde
      }
      return { list: out, closed };
    }

    /** Toutes les lignes d'une ressource data.gouv.fr (API tabulaire, 200 lignes par page). */
    async function fetchTabular(url) {
      const rows = [];
      while (url) {
        const res = await fetch(url);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const d = await res.json();
        rows.push(...d.data);
        url = d.links.next;
      }
      return rows;
    }

    /** Établissements du répertoire FINESS, par n° FINESS. */
    async function fetchFiness(dep) {
      const select = 'nofinesset,rs,rslongue,address,ligneacheminement,com_name,telephone,categetab,libcategetab,codeape,siret,coord';
      const res = await fetch(`${CFG.finess}?where=${encodeURIComponent(`dep_code="${dep}"`)}&select=${select}`);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return new Map((await res.json()).map((r) => [String(r.nofinesset), r]));
    }

    /** Précise les fiches connues (catégorie, téléphone) et ajoute les établissements FINESS absents de l'API Recherche d'entreprises. */
    function mergeFiness(list, closed, directory) {
      const missing = new Map(directory);
      for (const x of list) {
        const rows = x.finessList.map((f) => directory.get(String(f))).filter(Boolean);
        rows.forEach((r) => missing.delete(String(r.nofinesset)));
        if (!rows.length) continue;
        x.categories = Object.fromEntries(rows.map((r) => [r.nofinesset, r.categetab]));
        x.type = [...new Set(rows.map((r) => r.libcategetab))].join(' ; ');
        x.theme = rows.map((r) => CAT2TH[r.categetab]).find(Boolean) || x.theme;
        x.src += ' ; catégorie : FINESS (Opendatasoft)';
        fill(x, { tel: [...new Set(rows.filter((r) => r.telephone).map((r) => formatTel(r.telephone)))] }, 'téléphone : FINESS (Opendatasoft)');
      }
      const added = [...missing.values()].filter((r) => r.coord).map((r) => {
        const finess = String(r.nofinesset);
        const ape = NAF[String(r.codeape || '').replace(/^(\d\d)(\d\d[A-Z])$/, '$1.$2')];
        const [, cp, commune] = /^(\d{5})\s+(.*)$/.exec(r.ligneacheminement || '') || [];
        return {
          src: 'FINESS (Opendatasoft)', id: 'fin' + finess, nom: r.rslongue || r.rs || '(sans nom)', gestionnaire: '',
          finess, finessList: [finess], categories: { [finess]: r.categetab }, siret: r.siret || '',
          type: r.libcategetab || '', theme: CAT2TH[r.categetab] || (ape ? ape[0] : 'autre'),
          adresse: r.address || '', cp: cp || '', commune: r.com_name || commune || '', lat: r.coord.lat, lon: r.coord.lon,
          tel: r.telephone ? [formatTel(r.telephone)] : [], mail: [], web: [],
          alerte: closed.has(finess) ? 'SIRET fermé : vérifier que l\'établissement est toujours ouvert.' : ''
        };
      });
      // Ajouts en tête : pour un même SIRET, la fiche Recherche d'entreprises reste celle que data·inclusion complète.
      return added.concat(list);
    }

    /** Courriels et sites de l'Annuaire de l'éducation, par SIRET. */
    async function fetchEducation(dep) {
      const res = await fetch(`${CFG.education}?where=${encodeURIComponent(`code_departement="${dep.padStart(3, '0')}"`)}&select=siren_siret,mail,web`);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return new Map((await res.json()).filter((r) => r.siren_siret).map((r) => [String(r.siren_siret), { mail: splitMails(r.mail), web: r.web ? [r.web] : [] }]));
    }

    /** Complète les coordonnées absentes d'une fiche (sans remplacer celles qui existent) et cite la source. */
    function fill(x, extra, label) {
      let filled = false;
      for (const k of ['tel', 'mail', 'web']) {
        if (!x[k].length && extra[k]?.length) { x[k] = extra[k]; filled = true; }
      }
      if (filled) x.src += ` ; ${label}`;
    }

    async function loadEsmsForSelection(rerender) {
      for (const c of selected) {
        try {
          if (!esmsByDep[c]) {
            setStatus('esms_' + c, `Établissements FINESS ${c} : chargement…`);
            // Compléments facultatifs : s'ils ne répondent pas, les fiches restent utilisables sans.
            const [found, directory, education] = await Promise.all([
              fetchEsms(c, (n, p, t) => setStatus('esms_' + c, `Établissements FINESS ${c} : ${n} trouvés (page ${p}/${t})…`)),
              fetchFiness(c).catch(() => null),
              fetchEducation(c).catch(() => null)
            ]);
            const list = directory ? mergeFiness(found.list, found.closed, directory) : found.list;
            for (const x of list) {
              if (education?.has(x.siret)) fill(x, education.get(x.siret), 'courriel, site : Annuaire de l\'éducation');
            }
            esmsByDep[c] = list;
            esmsNotes[c] = [!directory && 'répertoire FINESS', !education && 'courriels de l\'Éducation nationale'].filter(Boolean).join(' et ');
          }
          setStatus('esms_' + c, `<span class="carto-ok">Établissements FINESS ${c} : ${esmsByDep[c].length}${esmsNotes[c] ? ` (${esmsNotes[c]} indisponibles)` : ''}.</span>`);
        } catch (e) {
          setStatus('esms_' + c, `<span class="carto-err">Établissements FINESS ${c} indisponibles (${esc(e.message)}).</span>`);
        }
      }
      if (rerender) { gatherSelection(); renderResults(false); }
    }

    /* ===================== DATA·INCLUSION (en direct) ===================== */
    function inclusionRecord(r) {
      const slugs = toArray(String(r.reseaux_porteurs || '').replace(/'/g, '"'));
      const reseau = Object.keys(RESEAUX).find((k) => slugs.includes(k));
      const [producteur, defaut] = PRODUCTEURS[r.source] || [r.source, 'autre'];
      return {
        src: `data·inclusion (${producteur})`, id: 'di' + r.id, nom: r.nom || '(sans nom)',
        type: slugs.map((s) => RESEAUX[s]?.[1]).filter(Boolean).join(', '),
        theme: reseau ? RESEAUX[reseau][0] : defaut, pivot: reseau && RESEAUX[reseau][2], siret: r.siret || '',
        adresse: [r.adresse, r.complement_adresse].filter(Boolean).join(', '), cp: r.code_postal || '', commune: r.commune || '',
        lat: parseFloat(r.latitude), lon: parseFloat(r.longitude),
        tel: r.telephone ? [formatTel(r.telephone)] : [], mail: splitMails(r.courriel), web: r.site_web ? [r.site_web] : [],
        lien: r.lien_source
      };
    }

    async function loadInclusion(dep) {
      try {
        if (!inclusionByDep[dep]) {
          setStatus('incl_' + dep, `data·inclusion ${dep} : chargement…`);
          const [min, max] = dep === '2A' ? ['20000', '20199'] : dep === '2B' ? ['20200', '20999'] : [dep.padEnd(5, '0'), dep.padEnd(5, '9')];
          const rows = await fetchTabular(`${CFG.inclusion}?code_postal__greater=${min}&code_postal__less=${max}&source__differs=finess&page_size=200`);
          inclusionByDep[dep] = rows.map(inclusionRecord).filter((x) => isFinite(x.lat) && isFinite(x.lon));
        }
        setStatus('incl_' + dep, `<span class="carto-ok">data·inclusion ${dep} : ${inclusionByDep[dep].length} structures.</span>`);
      } catch (e) {
        setStatus('incl_' + dep, `<span class="carto-err">data·inclusion ${dep} indisponible (${esc(e.message)}).</span>`);
      }
    }

    /** Structures data·inclusion absentes des autres sources ; celles déjà connues complètent la fiche existante. */
    function mergeInclusion(records) {
      const bySiret = new Map(esms.map((x) => [x.siret, x]));
      const nameKey = (x) => `${norm(x.nom).replace(/[^a-z0-9]+/g, ' ').trim()}|${x.cp}`;
      // « Autres » (mairies…) exclus : un point d'accueil numérique en mairie doit rester visible.
      const byName = new Map(dila.filter((x) => x.theme !== 'autre').map((x) => [nameKey(x), x]));
      const out = [];
      const seen = new Map();
      for (const r of records) {
        const known = (r.siret && bySiret.get(r.siret)) || byName.get(nameKey(r))
          || (r.pivot && dila.find((x) => x.type === r.pivot && map.distance([x.lat, x.lon], [r.lat, r.lon]) < 500));
        const keys = [nameKey(r), r.siret && `${r.siret}|${r.cp}`].filter(Boolean);
        const twin = known || keys.map((k) => seen.get(k)).find(Boolean);
        if (twin) fill(twin, r, r.src);
        else out.push({ ...r });
        if (!known) keys.forEach((k) => { if (!seen.has(k)) seen.set(k, twin || out[out.length - 1]); });
      }
      return out;
    }

    function gatherSelection() {
      const pick = (byDep) => [...selected].flatMap((c) => byDep[c] || []);
      dila = pick(dilaByDep);
      esms = pick(esmsByDep);
      inclusion = mergeInclusion(pick(inclusionByDep));
    }

    /* ===================== ANNUAIRE DILA (en direct) ===================== */
    function dilaRecord(r) {
      const adrs = toArray(r.adresse);
      const a = adrs.find((x) => /adresse/i.test(x.type_adresse || '') && x.latitude) || adrs.find((x) => x.latitude) || adrs[0] || {};
      const pivots = toArray(r.pivot).map((p) => p.type_service_local).filter(Boolean);
      const type = pivots.find((p) => PIVOT[p]) || pivots[0] || '';
      return {
        src: 'Annuaire de l\'administration', id: r.id, nom: r.nom, type,
        theme: PIVOT[type] || 'autre',
        adresse: [a.numero_voie, a.complement1, a.complement2].filter(Boolean).join(', '),
        cp: a.code_postal, commune: a.nom_commune,
        lat: parseFloat(a.latitude), lon: parseFloat(a.longitude),
        tel: toArray(r.telephone).map((t) => t.valeur || t).filter((x) => typeof x === 'string'),
        mail: String(r.adresse_courriel || '').split(/[;,]/).map((s) => s.trim()).filter(Boolean),
        web: toArray(r.site_internet).map((s) => s.valeur || s).filter((x) => typeof x === 'string'),
        horaires: toArray(r.plage_ouverture),
        sp: r.url_service_public
      };
    }

    async function fetchDila(dep) {
      const tries = [`startswith(code_insee_commune,"${dep}")`, `code_insee_commune like "${dep}*"`];
      let last;
      for (const w of tries) {
        try {
          const res = await fetch(`${CFG.dila}?where=${encodeURIComponent(w)}&limit=-1`);
          if (!res.ok) { last = 'HTTP ' + res.status; continue; }
          const data = await res.json();
          return data.map(dilaRecord).filter((x) => isFinite(x.lat) && isFinite(x.lon)).map((x) => ({ ...x, dep }));
        } catch (e) { last = e.message; }
      }
      throw new Error(last || 'échec');
    }

    /* ===================== SÉLECTION ===================== */
    /** Animation du bouton « Charger » pendant un chargement, quelle que soit son origine (bouton, carte, liste, modale). */
    async function withLoading(task) {
      const update = () => {
        const busy = runningLoads > 0;
        $('load').classList.toggle('is-loading', busy);
        $('load').disabled = busy;
        $('load').textContent = busy ? 'Chargement…' : 'Charger';
      };
      runningLoads++;
      update();
      try {
        await task();
      } finally {
        runningLoads--;
        update();
        if (near && !runningLoads) renderResults(false);
      }
    }

    async function selectDep(code, add) {
      if (!add) selected = new Set([code]);
      else if (selected.has(code)) selected.delete(code);
      else selected.add(code);
      clearNear();
      await loadSelection(code);
    }

    /** Charge les départements sélectionnés ; code : celui affiché dans la barre d'outils. */
    async function loadSelection(code) {
      $('dep').value = code;
      restyle();
      const inclusionLoads = [...selected].map(loadInclusion);
      for (const c of selected) {
        try {
          if (!dilaByDep[c]) {
            setStatus('dila_' + c, `Annuaire ${c} : chargement…`);
            dilaByDep[c] = await fetchDila(c);
          }
          setStatus('dila_' + c, `<span class="carto-ok">Annuaire ${c} : ${dilaByDep[c].length} guichets.</span>`);
        } catch (e) {
          setStatus('dila_' + c, `<span class="carto-err">Annuaire ${c} indisponible (${esc(e.message)}).</span> Vérifiez la connexion Internet ou un éventuel blocage par le proxy de la structure ; les imports CSV restent utilisables.`);
        }
      }
      if ($('auto-esms').checked) await loadEsmsForSelection(false);
      await Promise.all(inclusionLoads);
      clearSourceStatus((dep) => !selected.has(dep));
      setStatus('sel', selected.size ? `Sélection : ${[...selected].sort().join(', ')}` : 'Aucun département sélectionné : toutes les structures chargées sont affichées.');
      gatherSelection();
      $('contacts-link').href = CFG.personnesAgees + encodeURIComponent(code);
      renderResults(false);
      if (mode === 'adresses') return; // chargement terminé après un changement de sous-rubrique : ne pas déplacer la carte
      if (near) return;
      const b = [...selected].filter((c) => depLayers[c]).map((c) => depLayers[c].getBounds());
      if (b.length) map.fitBounds(b.reduce((a, x) => a.extend(x), global.L.latLngBounds(b[0].getSouthWest(), b[0].getNorthEast())), { padding: [20, 20] });
      else renderResults(true);
    }

    function clearSelection() {
      clearNear();
      selected = new Set();
      gatherSelection();
      restyle();
      clearSourceStatus(() => true);
      setStatus('sel', 'Aucun département sélectionné.');
      renderResults(false);
      map.setView(FRANCE_VIEW.center, FRANCE_VIEW.zoom);
    }

    /* ===================== STRUCTURES À PROXIMITÉ D'UNE ADRESSE ===================== */
    const formatDistance = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : formatKm(m));

    /** Départements touchés par le rayon : celui de l'adresse et ceux de points répartis sur trois cercles. */
    function depsAround({ lat, lon, citycode }, radius) {
      const found = new Set([String(citycode).replace(/^(97.|..).*/, '$1')]);
      for (const r of [radius / 3, radius / 1.5, radius]) {
        for (let angle = 0; angle < 360; angle += 15) {
          const rad = angle * Math.PI / 180;
          found.add(depOf({ lat: lat + (r / 111.2) * Math.cos(rad), lon: lon + (r / (111.2 * Math.cos(lat * Math.PI / 180))) * Math.sin(rad), cp: '' }));
        }
      }
      return [...found].filter((code) => DEPS.some(([c]) => c === code));
    }

    async function showNear(point) {
      const radius = +$('near-radius').value;
      const deps = depsAround(point, radius);
      setMode('structures');
      closeFiche();
      near = { point, radius };
      selected = new Set(deps);
      $('near').classList.remove('hidden');
      $('near-label').textContent = point.label;
      $('search').value = '';
      const L = global.L;
      nearLayer.clearLayers();
      L.circle([point.lat, point.lon], { radius: radius * 1000, interactive: false, color: '#1e7b34', weight: 2, dashArray: '6 6', fillOpacity: 0.05 }).addTo(nearLayer);
      L.marker([point.lat, point.lon], { zIndexOffset: 1000, title: point.label, icon: L.divIcon({ className: '', iconSize: [26, 26], iconAnchor: [13, 13], html: '<span class="carto-step is-start">A</span>' }) }).addTo(nearLayer);
      map.fitBounds(L.latLng(point.lat, point.lon).toBounds(radius * 2000), { padding: [20, 20] });
      await withLoading(() => { renderResults(false); return loadSelection(deps[0]); });
    }

    function clearNear() {
      near = null;
      nearLayer.clearLayers();
      $('near').classList.add('hidden');
    }

    /* ===================== IMPORT DE FICHIERS ===================== */
    function parseCsv(txt) {
      txt = txt.replace(/^\uFEFF/, '');
      const first = txt.split(/\r?\n/)[0];
      const sep = (first.match(/;/g) || []).length >= (first.match(/,/g) || []).length ? ';' : ',';
      const rows = [];
      let row = [];
      let cur = '';
      let quoted = false;
      const endRow = () => { row.push(cur); cur = ''; if (row.some((x) => x !== '')) rows.push(row); row = []; };
      for (let i = 0; i < txt.length; i++) {
        const c = txt[i];
        if (quoted) {
          if (c !== '"') cur += c;
          else if (txt[i + 1] === '"') { cur += '"'; i++; } else quoted = false;
        } else if (c === '"') quoted = true;
        else if (c === sep) { row.push(cur); cur = ''; } else if (c === '\n' || c === '\r') {
          if (c === '\r' && txt[i + 1] === '\n') i++;
          endRow();
        } else cur += c;
      }
      endRow();
      return rows;
    }

    function openMapping(rows, name) {
      const head = rows[0];
      pendingRows = rows;
      pendingName = name;
      $('mapping-info').textContent = `${name} : ${rows.length - 1} lignes, ${head.length} colonnes.`;
      $('mapping-grid').innerHTML = '<label for="carto-m-mode">Utilisation du fichier</label><select id="carto-m-mode"><option value="add">Ajouter ces structures à la carte</option><option value="contacts">Compléter les fiches (n° FINESS)</option></select>' + FIELDS.map(([k, lab, re]) => {
        const guess = head.findIndex((h) => re.test(norm(h).replace(/\s+/g, '_')));
        return `<label for="carto-m-${k}">${lab}</label><select id="carto-m-${k}"><option value="-1">—</option>${head.map((h, i) => `<option value="${i}"${i === guess ? ' selected' : ''}>${esc(h)}</option>`).join('')}</select>`;
      }).join('') + `<label for="carto-m-default">Thématique par défaut</label><select id="carto-m-default">${THEMES.map((t) => `<option value="${t[0]}">${t[1]}</option>`).join('')}</select>`;
      // Des contacts identifiés par n° FINESS et sans position : le fichier sert probablement à compléter les fiches.
      const has = (k) => $('m-' + k).value !== '-1';
      if (has('finess') && (has('mail') || has('tel')) && !has('lat')) $('m-mode').value = 'contacts';
      $('m-mode').onchange = () => {
        const contactsOnly = $('m-mode').value === 'contacts';
        $('mapping-grid').querySelectorAll('select').forEach((el) => {
          el.disabled = contactsOnly && !['mode', 'finess', 'tel', 'mail', 'web'].includes(el.id.replace('carto-m-', ''));
        });
        $('mapping-geo').classList.toggle('hidden', contactsOnly);
      };
      $('m-mode').onchange();
      toggleModal('mapping', true);
    }

    /** Enregistre des contacts [{ finess, tel, mail, web }] ; un nouvel import actualise ceux des mêmes n° FINESS. */
    async function importContacts(rows, label) {
      const next = { ...((await opts.loadContactsRow())?.contacts || {}) };
      const done = new Set();
      let ignored = 0;
      for (const r of rows) {
        // Excel supprime le zéro initial des n° FINESS (départements 01 à 09).
        const finess = String(r.finess || '').replace(/\s/g, '').toUpperCase().replace(/^\d{8}$/, '0$&');
        const found = {
          tel: String(r.tel || '').split(/[;,/]/).map(formatTel).filter(Boolean),
          mail: splitMails(r.mail),
          web: r.web ? [String(r.web).trim()] : []
        };
        const entries = Object.entries(found).filter(([, v]) => v.length);
        if (!/^\d[\dAB]\d{7}$/.test(finess) || !entries.length) { ignored++; continue; }
        next[finess] = { ...next[finess], ...Object.fromEntries(entries), src: label };
        done.add(finess);
      }
      try {
        await opts.saveContacts(next);
        contacts = next;
        const shown = all().filter((x) => finessOf(x).some((f) => done.has(f))).length;
        setStatus('imp', `<span class="carto-ok">${done.size} contacts enregistrés</span>, dont ${shown} pour les fiches affichées${ignored ? ` ; ${ignored} lignes sans n° FINESS valide ou sans contact ignorées` : ''}.`);
      } catch (e) {
        setStatus('imp', `<span class="carto-err">Contacts non enregistrés (${esc(e.message)}).</span>`);
      }
    }

    const finessOf = (x) => x.finessList || (x.finess ? [x.finess] : []);

    /** Copie de la fiche avec les contacts importés, placés avant ceux des sources en ligne. */
    function withContacts(x) {
      const own = finessOf(x).map((f) => contacts[f]).filter(Boolean);
      if (!own.length) return x;
      const unique = (list, key) => [...new Map(list.map((v) => [key(v), v])).values()];
      const merge = (k, key) => unique(own.flatMap((c) => c[k] || []).concat(x[k]), key);
      return {
        ...x,
        tel: merge('tel', formatTel),
        mail: merge('mail', (v) => v.toLowerCase()),
        web: merge('web', (v) => v.toLowerCase().replace(/^https?:\/\/(www\.)?|\/$/g, '')),
        src: `${x.src} ; contacts : ${[...new Set(own.map((c) => c.src))].join(', ')}`
      };
    }

    function themeFromText(s) {
      const n = norm(s);
      const t = THEMES.find((x) => norm(x[1]) === n || x[0] === n);
      return t ? t[0] : null;
    }

    async function geocode(q) {
      for (const g of CFG.geocoders) {
        try {
          const r = await fetch(`${g}?q=${encodeURIComponent(q)}&limit=1`);
          if (!r.ok) continue;
          const f = (await r.json()).features?.[0];
          if (f) return f.geometry.coordinates;
        } catch (_) { /* essai suivant */ }
      }
      return null;
    }

    async function runImport() {
      const idx = Object.fromEntries(FIELDS.map(([k]) => [k, +$('m-' + k).value]));
      const def = $('m-default').value;
      const rows = pendingRows.slice(1);
      const contactsOnly = $('m-mode').value === 'contacts';
      toggleModal('mapping', false);
      if (contactsOnly) {
        const cell = (r, k) => (idx[k] >= 0 ? r[idx[k]] : '');
        await importContacts(rows.map((r) => ({ finess: cell(r, 'finess'), tel: cell(r, 'tel'), mail: cell(r, 'mail'), web: cell(r, 'web') })), pendingName);
        return;
      }
      const out = [];
      let geo = 0;
      let miss = 0;
      setStatus('imp', `Import en cours… 0/${rows.length}`);
      for (let i = 0; i < rows.length; i++) {
        const g = (k) => (idx[k] >= 0 ? (rows[i][idx[k]] || '').trim() : '');
        const cat = parseInt(g('categorie'), 10);
        const finess = g('finess').replace(/\s/g, '');
        let lat = parseFloat(g('lat').replace(',', '.'));
        let lon = parseFloat(g('lon').replace(',', '.'));
        if (!isFinite(lat) || !isFinite(lon)) {
          const c = await geocode([g('adresse'), g('cp'), g('commune')].filter(Boolean).join(' '));
          if (c) { [lon, lat] = c; geo++; } else miss++;
        }
        if (isFinite(lat) && isFinite(lon)) {
          out.push({
            src: idx.finess >= 0 && finess ? 'FINESS (import)' : 'Import CSV',
            id: 'imp' + Date.now() + '_' + i, nom: g('nom') || '(sans nom)', finess, categorie: isFinite(cat) ? cat : null,
            type: g('type') || (isFinite(cat) ? 'Catégorie FINESS ' + cat : ''),
            theme: themeFromText(g('theme')) || CAT2TH[cat] || def,
            adresse: g('adresse'), cp: g('cp'), commune: g('commune'), lat, lon,
            tel: g('tel') ? [g('tel')] : [], mail: g('mail') ? [g('mail')] : [], web: g('web') ? [g('web')] : [],
            horairesTxt: g('horaires')
          });
        }
        if (i % 20 === 0) setStatus('imp', `Import en cours… ${i}/${rows.length}`);
      }
      let saveError = '';
      try {
        // Relecture avant ajout : ne pas écraser des imports restaurés ou ajoutés entre-temps.
        imported = (await readImports()).concat(out);
        await opts.saveImports(imported);
      } catch (e) {
        saveError = ` <span class="carto-err">Non enregistrées (${esc(e.message)}) : elles disparaîtront à la fermeture.</span>`;
      }
      setStatus('imp', `<span class="carto-ok">${out.length} structures importées</span>${geo ? `, ${geo} géocodées` : ''}${miss ? `, <span class="carto-err">${miss} adresses introuvables</span>` : ''}.${saveError}`);
      renderResults(true);
    }

    async function clearImports() {
      if (!await global.TaskMDAUI.askDelete('Supprimer toutes les structures et tous les contacts importés ?')) return;
      await opts.saveImports([]);
      await opts.saveContacts({});
      imported = [];
      contacts = {};
      setStatus('imp', 'Imports vidés.');
      renderResults(false);
    }

    async function readFile(file) {
      toggleModal('data', false);
      try {
        if (/\.json$/i.test(file.name)) {
          const items = JSON.parse(await file.text()).map((r) => r.item);
          await importContacts(items.map((x) => ({ finess: x.noFinesset, tel: x.coordinates?.phone, mail: x.coordinates?.emailContact, web: x.coordinates?.website })), 'pour-les-personnes-agees.gouv.fr (CNSA)');
          return;
        }
        let rows;
        if (/\.xls[xm]?$/i.test(file.name)) {
          const book = global.XLSX.read(await file.arrayBuffer(), { type: 'array' });
          rows = global.XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { header: 1, defval: '', blankrows: false }).map((r) => r.map(String));
        } else rows = parseCsv(await file.text());
        if (rows.length > 1) { openMapping(rows, file.name); return; }
      } catch (_) { /* fichier d'un autre format */ }
      setStatus('imp', '<span class="carto-err">Fichier vide ou illisible.</span>');
    }

    function exportGeoJson() {
      const features = all().map(withContacts).map(({ lat, lon, ...p }) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [lon, lat] },
        properties: { ...p, thematique: TH[p.theme].label }
      }));
      opts.downloadBlobFile(JSON.stringify({ type: 'FeatureCollection', features }), `structures-${$('dep').value}.geojson`, 'application/geo+json');
    }

    /* ===================== AFFICHAGE ===================== */
    /** Dernier message sur la ligne « Sources » ; détail complet déplié automatiquement en cas d'erreur. */
    function setStatus(key, html) {
      const hasError = () => Object.values(statusLines).some((h) => h.includes('carto-err'));
      const hadError = hasError();
      statusLines[key] = html;
      $('status').innerHTML = $('data-status').innerHTML = Object.values(statusLines).map((h) => `<p>${h}</p>`).join('');
      $('status-last').innerHTML = html;
      if (hasError() !== hadError) $('sources').open = !hadError;
    }

    function clearSourceStatus(matches) {
      for (const k of Object.keys(statusLines)) if (/^(dila|esms|incl)_/.test(k) && matches(k.split('_')[1])) delete statusLines[k];
      if (!Object.values(statusLines).some((h) => h.includes('carto-err'))) $('sources').open = false;
    }

    function toggleModal(name, open) {
      document.getElementById(`modal-carto-${name}`).classList.toggle('hidden', !open);
    }

    const all = () => dila.concat(esms, inclusion, imported);

    const distanceTo = (x) => map.distance([near.point.lat, near.point.lon], [x.lat, x.lon]);
    const isInRadius = (x) => !near || distanceTo(x) <= near.radius * 1000;

    function visible() {
      const q = norm($('search').value.trim());
      return all().filter((x) => active.has(x.theme)
        && (near ? isInRadius(x) : !selected.size || selected.has(depOf(x)))
        && (!q || norm([x.nom, x.gestionnaire, x.commune, x.type, x.finess].join(' ')).includes(q)));
    }

    function renderResults(fit) {
      const L = global.L;
      const v = visible();
      cluster.clearLayers();
      markers.clear();
      v.forEach((x) => {
        const icon = L.divIcon({ className: '', iconSize: [18, 18], iconAnchor: [9, 9], html: `<span class="carto-marker" style="background:${TH[x.theme].color}"></span>` });
        markers.set(x, L.marker([x.lat, x.lon], { icon, title: x.nom }).on('click', () => showFiche(x)));
      });
      const layers = [...markers.values()];
      cluster.addLayers(layers);
      if (fit && layers.length) map.fitBounds(L.featureGroup(layers).getBounds().pad(0.05));

      const counts = {};
      all().filter(isInRadius).forEach((x) => { counts[x.theme] = (counts[x.theme] || 0) + 1; });
      $('themes').querySelectorAll('[data-carto-count]').forEach((el) => { el.textContent = counts[el.dataset.cartoCount] || 0; });

      $('themes-summary').textContent = ` · ${active.size} sur ${THEMES.length}`;
      $('themes-dots').innerHTML = THEMES.map(([k, , c]) => `<span class="carto-dot${active.has(k) ? '' : ' is-off'}" style="background:${c}"></span>`).join('');
      $('themes-toggle').textContent = active.size ? 'Tout désélectionner' : 'Tout sélectionner';
      $('count').textContent = `${v.length.toLocaleString('fr-FR')} structure${v.length > 1 ? 's' : ''}`;
      $('count').classList.toggle('hidden', !v.length);

      const shown = v.slice().sort((a, b) => (near ? distanceTo(a) - distanceTo(b) : 0) || String(a.nom).localeCompare(String(b.nom), 'fr')).slice(0, MAX_LIST_ITEMS);
      $('list').innerHTML = shown.length
        ? shown.map((x) => `<button type="button" data-carto-id="${esc(x.id)}" title="${esc(x.nom)}"><b>${esc(x.nom)}</b><small><span class="carto-dot" style="background:${TH[x.theme].color}"></span> ${near ? `<b>${formatDistance(distanceTo(x))}</b> · ` : ''}${esc(x.commune)} · ${esc(TH[x.theme].label)}</small></button>`).join('')
          + (v.length > MAX_LIST_ITEMS ? `<p>${MAX_LIST_ITEMS} premiers résultats sur ${v.length} : affinez la recherche.</p>` : '')
        : `<p>${near && runningLoads ? 'Chargement…' : !active.size ? 'Aucune thématique cochée.' : near ? 'Aucune structure dans ce rayon pour les thématiques cochées.' : 'Aucune structure à afficher.'}</p>`;
      $('list').querySelectorAll('button').forEach((b, i) => {
        b.onclick = () => cluster.zoomToShowLayer(markers.get(shown[i]), () => showFiche(shown[i]));
      });
      markOpened(false);
    }

    /** Surligne dans la liste la structure dont la fiche est ouverte ; reveal : la faire défiler jusqu'à être visible. */
    function markOpened(reveal) {
      const list = $('list');
      list.querySelectorAll('button').forEach((b) => {
        const current = b.dataset.cartoId === openedId;
        b.classList.toggle('is-current', current);
        if (!current || !reveal) return;
        const row = b.getBoundingClientRect();
        const box = list.getBoundingClientRect();
        if (row.top < box.top) list.scrollTop -= box.top - row.top;
        else if (row.bottom > box.bottom) list.scrollTop += row.bottom - box.bottom;
      });
    }

    function hoursHtml(x) {
      if (x.horairesTxt) return esc(x.horairesTxt);
      if (!x.horaires || !x.horaires.length) return '';
      return '<table>' + x.horaires.map((h) => {
        const d = h.nom_jour_debut;
        const f = h.nom_jour_fin;
        const jours = d && f && d !== f ? `${d} – ${f}` : (d || '');
        const plages = [[h.valeur_heure_debut_1, h.valeur_heure_fin_1], [h.valeur_heure_debut_2, h.valeur_heure_fin_2]]
          .filter((p) => p[0]).map((p) => `${String(p[0]).slice(0, 5)}–${String(p[1] || '').slice(0, 5)}`).join(', ');
        return `<tr><td>${esc(jours)}</td><td>${esc(plages)}${h.commentaire ? `<br><small>${esc(h.commentaire)}</small>` : ''}</td></tr>`;
      }).join('') + '</table>';
    }

    function viaTrajectoireLinks(x) {
      const publicOf = (cat) => (PH_CATS.has(cat) ? 'ph' : PA_CATS.has(cat) ? 'pa' : null);
      return finessOf(x).map((n) => {
        const cat = x.categories?.[n] || x.categorie;
        const pat = CFG.viatrajectoire[cat ? publicOf(cat) : x.vt];
        return pat && [n, pat.replace('{finess}', encodeURIComponent(n))];
      }).filter(Boolean);
    }

    function setPin(x) {
      if (pin) { map.removeLayer(pin); pin = null; }
      if (x) pin = global.L.marker([x.lat, x.lon], { icon: pinIcon, zIndexOffset: 10000, interactive: false, keyboard: false }).addTo(map);
    }

    function showFiche(record) {
      const x = withContacts(record);
      setPin(x);
      openedId = String(x.id);
      markOpened(true);
      const t = TH[x.theme];
      const link = (url, label) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}</a>`;
      const rows = [
        ['À vérifier', esc(x.alerte)],
        ['Type', esc(x.type)],
        ['Gestionnaire', esc(x.gestionnaire)],
        ['Adresse', esc(x.adresse && x.cp && x.adresse.includes(x.cp) ? x.adresse : [x.adresse, [x.cp, x.commune].filter(Boolean).join(' ')].filter(Boolean).join(', '))],
        ['Téléphone', x.tel.map(esc).join('<br>')],
        ['Courriel', x.mail.map((m) => (m.includes('@') ? `<a href="mailto:${esc(m)}">${esc(m)}</a>` : esc(m))).join('<br>')],
        ['Site', x.web.map((u) => link(webUrl(u), u)).join('<br>')],
        ['Horaires', hoursHtml(x)],
        ['N° FINESS', esc(x.finess)],
        ['SIRET', esc(x.siret)],
        ['Source', esc(x.src)]
      ].filter((r) => r[1]);
      const vt = viaTrajectoireLinks(x);
      const links = [
        ...vt.map(([n, u]) => link(u, `Fiche ViaTrajectoire${vt.length > 1 ? ` (${n})` : ''}`)),
        x.siret && link(`https://annuaire-entreprises.data.gouv.fr/etablissement/${x.siret}`, 'Fiche Annuaire des entreprises'),
        x.sp && link(webUrl(x.sp), 'Fiche Service-public'),
        x.lien && link(webUrl(x.lien), 'Fiche d\'origine'),
        link(`https://www.google.com/maps/dir/?api=1&destination=${x.lat},${x.lon}`, 'Itinéraire (Google Maps)'),
        link(`https://www.openstreetmap.org/?mlat=${x.lat}&mlon=${x.lon}#map=18/${x.lat}/${x.lon}`, 'Voir sur OpenStreetMap')
      ].filter(Boolean).join('');
      openFiche(x, `<h4>${esc(x.nom)}</h4><span class="carto-tag" style="background:${t.color}">${esc(t.label)}</span>`, rows, links);
    }

    function openFiche(point, heading, rows, links) {
      $('fiche-body').innerHTML = `${heading}<dl>${rows.map((r) => `<dt>${r[0]}</dt><dd>${r[1]}</dd>`).join('')}</dl><div class="carto-links">${links}</div>`;
      $('fiche').classList.remove('hidden');
      // Garder le pointeur visible à gauche de la fiche
      const fw = $('fiche').offsetWidth;
      map.panInside([point.lat, point.lon], { paddingTopLeft: [40, 70], paddingBottomRight: [fw < map.getSize().x - 120 ? fw + 50 : 40, 40] });
    }

    function closeFiche() {
      $('fiche').classList.add('hidden');
      setPin(null);
      openedId = null;
      markOpened(false);
      openedAddress = null;
      markAddress();
    }

    /* ===================== BASE ADRESSE NATIONALE ===================== */
    const ADDRESS_TYPES = { housenumber: 'Numéro', street: 'Rue', locality: 'Lieu-dit', municipality: 'Commune' };
    const ADDRESS_ZOOMS = { housenumber: 18, street: 16, locality: 15, municipality: 13 };

    /** Bascule entre les structures et la recherche d'adresses ; chaque sous-rubrique retrouve sa position sur la carte. */
    function setMode(next) {
      if (next === mode) return;
      views[mode] = [map.getCenter(), map.getZoom()];
      mode = next;
      const addresses = mode === 'adresses';
      for (const name of ['structures', 'adresses']) {
        $('tab-' + name).classList.toggle('view-tab-active', name === mode);
        $('tab-' + name).setAttribute('aria-selected', String(name === mode));
        $('toolbar-' + name).classList.toggle('hidden', name !== mode);
        $('side-' + name).classList.toggle('hidden', name !== mode);
      }
      closeFiche();
      const layers = { structures: [cluster, nearLayer], adresses: [tripLayer, addressLayer] };
      layers[addresses ? 'structures' : 'adresses'].forEach((layer) => map.removeLayer(layer));
      layers[mode].forEach((layer) => map.addLayer(layer));
      renderTripLegend();
      map.getContainer().classList.toggle('is-address', addresses);
      restyle();
      if (views[mode]) map.setView(...views[mode], { animate: false });
      if (addresses) $('ban-search').focus();
    }

    async function fetchAddresses(path, params) {
      const res = await fetch(`${CFG.ban}${path}?${new URLSearchParams(params)}`);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return (await res.json()).features.map((f) => ({ ...f.properties, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] }));
    }

    async function searchAddresses() {
      const q = $('ban-search').value.trim();
      const dep = $('ban-dep').value;
      const request = ++addressRequest;
      // Le service exige 3 caractères au moins, le premier étant une lettre ou un chiffre.
      if (!/^[\p{L}\d].{2,}/u.test(q)) { showAddresses([], !q && tripPoints().length ? '' : 'Saisissez au moins 3 caractères, ou cliquez sur la carte.'); return; }
      try {
        const found = await fetchAddresses('search', { q: q.slice(0, 200), limit: 20, autocomplete: 1, ...(dep && { depcode: dep }) });
        if (request === addressRequest) showAddresses(found, dep ? 'Aucune adresse trouvée dans ce département.' : 'Aucune adresse trouvée.');
      } catch (e) {
        if (request === addressRequest) showAddresses([], `<span class="carto-err">Service d'adresses indisponible (${esc(e.message)}).</span>`);
      }
    }

    /** Adresse la plus proche du point cliqué. */
    async function locateAddress(latlng) {
      const request = ++addressRequest;
      $('ban-search').value = '';
      try {
        const point = latlng.wrap();
        const found = await fetchAddresses('reverse', { lat: point.lat.toFixed(6), lon: point.lng.toFixed(6), limit: 1 });
        if (request !== addressRequest) return;
        showAddresses(found, 'Aucune adresse à proximité du point cliqué.');
        if (found[0]) showAddress(found[0], false);
      } catch (e) {
        if (request === addressRequest) showAddresses([], `<span class="carto-err">Service d'adresses indisponible (${esc(e.message)}).</span>`);
      }
    }

    /** Résultats ou trajet : chacun occupe tout le panneau, les résultats seulement pendant une recherche. */
    function refreshSide() {
      const hasTrip = tripPoints().length > 0;
      const searching = $('ban-search').value.trim() !== '';
      $('side-adresses').classList.toggle('is-trip', hasTrip && !searching);
      $('trip').classList.toggle('hidden', !hasTrip || searching);
      $('ban-back').classList.toggle('hidden', !hasTrip || !searching);
    }

    function leaveSearch() {
      $('ban-search').value = '';
      addressRequest++;
      showAddresses([], '');
    }

    function showAddresses(found, emptyHtml) {
      const L = global.L;
      addresses = found;
      refreshSide();
      closeFiche();
      addressLayer.clearLayers();
      found.forEach((a) => {
        const icon = L.divIcon({ className: '', iconSize: [18, 18], iconAnchor: [9, 9], html: `<span class="carto-marker" style="background:${TH.accueil.color}"></span>` });
        L.marker([a.lat, a.lon], { icon, title: a.label }).on('click', () => showAddress(a, false)).addTo(addressLayer);
      });
      $('ban-count').textContent = `${found.length} adresse${found.length > 1 ? 's' : ''}`;
      $('ban-count').classList.toggle('hidden', !found.length);
      $('ban-list').innerHTML = found.length
        ? found.map((a) => `<div class="carto-address"><button type="button" class="carto-address-open" title="${esc(a.label)}"><b>${esc(a.name)}</b><small>${esc(addressCity(a))} · ${esc(ADDRESS_TYPES[a.type] || a.type)}</small></button><button type="button" class="carto-address-add" title="Ajouter au trajet" aria-label="Ajouter au trajet : ${esc(a.label)}">+</button></div>`).join('')
        : `<p>${emptyHtml}</p>`;
      $('ban-list').querySelectorAll('.carto-address-open').forEach((b, i) => { b.onclick = () => showAddress(found[i], true); });
      $('ban-list').querySelectorAll('.carto-address-add').forEach((b, i) => { b.onclick = () => addStop(found[i]); });
    }

    function addressCity(a) {
      return [a.postcode, a.city].filter(Boolean).join(' ');
    }

    function markAddress() {
      $('ban-list').querySelectorAll('.carto-address-open').forEach((b, i) => b.classList.toggle('is-current', addresses[i] === openedAddress));
    }

    function showAddress(a, zoom) {
      openedAddress = a;
      markAddress();
      setPin(a);
      if (zoom) map.setView([a.lat, a.lon], ADDRESS_ZOOMS[a.type] || 16, { animate: false });
      const link = (url, label) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}</a>`;
      const rows = [
        ['Type', esc(ADDRESS_TYPES[a.type] || a.type)],
        ['Commune', esc(addressCity(a))],
        ['Commune déléguée', a.oldcity !== a.city ? esc(a.oldcity) : ''],
        ['Code INSEE', esc(a.citycode)],
        ['Territoire', esc(a.context)],
        ['GPS', `${a.lat.toFixed(6)}, ${a.lon.toFixed(6)}`],
        ['Identifiant', esc(a.id)],
        ['Source', 'Base Adresse Nationale']
      ].filter((r) => r[1]);
      const links = [
        link(`https://adresse.data.gouv.fr/carte-base-adresse-nationale?id=${encodeURIComponent(a.id)}`, 'Fiche Base Adresse Nationale'),
        link(`https://www.google.com/maps/dir/?api=1&destination=${a.lat},${a.lon}`, 'Itinéraire (Google Maps)'),
        link(`https://www.openstreetmap.org/?mlat=${a.lat}&mlon=${a.lon}#map=18/${a.lat}/${a.lon}`, 'Voir sur OpenStreetMap')
      ].join('');
      openFiche(a, `<h4>${esc(a.label)}</h4>`, rows, links);
      const actions = document.createElement('div');
      actions.className = 'carto-fiche-actions';
      const addButton = (label, className, onclick) => actions.append(Object.assign(document.createElement('button'), { type: 'button', textContent: label, className: `px-3 py-2 rounded-lg text-sm font-semibold ${className}`, onclick }));
      if (!tripPoints().some((p) => p.id === a.id)) addButton(tripStart ? 'Ajouter aux destinations' : 'Choisir comme départ', 'btn-primary text-white', () => addStop(a));
      addButton('Structures à proximité', 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50', () => { void showNear(a); });
      $('fiche-body').append(actions);
    }

    /* ===================== TRAJET OPTIMISÉ ===================== */
    const TRIP_MAX = 15; // destinations : au-delà, le calcul demanderait trop d'appels au service

    const formatKm = (m) => `${(m / 1000).toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;
    const formatTime = (s) => {
      const min = Math.round(s / 60);
      return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
    };

    // Consommations moyennes du parc de voitures en circulation (SDES, reprises par le CCFA, édition 2025)
    const FUELS = { e10: ['Essence SP95-E10', 6.7], sp95: ['Essence SP95', 6.7], sp98: ['Essence SP98', 6.7], gazole: ['Gazole', 5.9] };

    /** Prix moyens des carburants dans un département, ou en France si dep est vide. */
    function fetchFuelPrices(dep) {
      fuelPrices[dep] ||= (async () => {
        const params = { limit: 1, select: Object.keys(FUELS).map((k) => `avg(${k}_prix) as ${k}`).join(','), ...(dep && { where: `code_departement="${dep}"` }) };
        const res = await fetch(`${CFG.fuel}?${new URLSearchParams(params)}`);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return (await res.json()).results[0] || {};
      })().catch((e) => { delete fuelPrices[dep]; throw e; });
      return fuelPrices[dep];
    }

    async function renderFuel() {
      const current = trip;
      $('fuel').classList.toggle('hidden', !current);
      if (!current) return;
      const type = $('fuel-type').value;
      const use = parseFloat($('fuel-use').value);
      const dep = String(tripStart.citycode).replace(/^(97.|..).*/, '$1');
      const show = (cost, note) => {
        if (trip !== current || type !== $('fuel-type').value || use !== parseFloat($('fuel-use').value)) return;
        $('fuel-cost').textContent = `Carburant : ${cost}`;
        $('fuel-note').textContent = note;
      };
      if (!(use > 0)) { $('fuel-cost').textContent = 'Carburant : consommation à préciser'; return; }
      try {
        const local = (await fetchFuelPrices(dep))[type];
        const price = local || (await fetchFuelPrices(''))[type];
        const where = local ? `des stations du département ${dep}` : 'des stations en France';
        show(`environ ${(current.distance / 100000 * use * price).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })}`,
          `${price.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €/L, prix moyen actuel ${where} (prix-carburants.gouv.fr).`);
      } catch (e) {
        show('prix indisponible', `Le service des prix ne répond pas (${e.message}).`);
      }
    }

    function tripPoints() {
      return tripStart ? [tripStart, ...tripStops] : tripStops;
    }

    /** La première adresse ajoutée est le départ, les suivantes sont des destinations. */
    function addStop(a) {
      leaveSearch();
      if (tripPoints().some((p) => p.id === a.id)) { setTripStatus('Cette adresse est déjà dans le trajet.', true); return; }
      if (tripStart && tripStops.length >= TRIP_MAX) { setTripStatus(`${TRIP_MAX} destinations au maximum.`, true); return; }
      if (tripStart) tripStops.push(a); else tripStart = a;
      resetTrip();
      $('trip-list').scrollTop = $('trip-list').scrollHeight;
      $('ban-search').focus();
    }

    function removeStop(a) {
      if (a === tripStart) tripStart = null;
      else tripStops = tripStops.filter((p) => p !== a);
      resetTrip();
    }

    function resetTrip() {
      trip = null;
      tripRequest++;
      setTripStatus('');
      renderTrip();
      if (!tripPoints().length) void searchAddresses();
    }

    function setTripStatus(text, isError) {
      $('trip-status').textContent = text;
      $('trip-status').classList.toggle('carto-err', !!isError);
    }

    function setTripBusy(busy) {
      $('trip-run').classList.toggle('is-loading', busy);
      $('trip-run').disabled = busy || !tripStart || !tripStops.length;
      $('trip-run').textContent = busy ? 'Calcul…' : 'Calculer le meilleur trajet';
    }

    function renderTrip() {
      const L = global.L;
      const row = (a, badge, i) => `<li><span class="carto-step${i ? '' : ' is-start'}${i > tripStops.length ? ' is-back' : ''}">${badge}</span><span class="carto-trip-text">${a ? `<b>${esc(a.name)}</b><small>${esc(addressCity(a))}</small>` : '<b>Départ à choisir</b>'}${trip && i ? `<small>${formatKm(trip.legs[i - 1].distance)} · ${formatTime(trip.legs[i - 1].duration)} de route</small>` : ''}</span>`;
      const remove = (a) => `<button type="button" title="Retirer" aria-label="Retirer du trajet : ${esc(a.label)}">×</button></li>`;
      const points = tripPoints();
      refreshSide();
      $('trip-list').innerHTML = points.length
        ? row(tripStart, 'D', 0) + (tripStart ? remove(tripStart) : '</li>')
          + tripStops.map((a, i) => row(a, trip ? i + 1 : '•', i + 1) + remove(a)).join('')
          + (trip?.back ? row({ ...tripStart, name: 'Retour au départ' }, 'D', trip.legs.length) + '</li>' : '')
        : '';
      $('trip-list').querySelectorAll('button').forEach((b, i) => { b.onclick = () => removeStop(points[i]); });
      setTripBusy(false);
      void renderFuel();

      tripLayer.clearLayers();
      if (trip) {
        const draw = (geometry, style) => L.geoJSON(geometry, { interactive: false, style }).addTo(tripLayer);
        trip.lines.forEach((line) => draw(line, { color: '#fff', weight: 11, opacity: 0.9 }));
        draw(trip.lines[0], { color: '#1d4ed8', weight: 7 });
        // Retour plus fin et en pointillés : l'aller reste visible dessous quand une rue sert deux fois
        if (trip.back) draw(trip.lines[1], { color: '#e6007e', weight: 4, dashArray: '9 7', lineCap: 'butt' });
      }
      renderTripLegend();
      points.forEach((a) => {
        const isStart = a === tripStart;
        const icon = L.divIcon({ className: '', iconSize: [26, 26], iconAnchor: [13, 13], html: `<span class="carto-step${isStart ? ' is-start' : ''}">${isStart ? 'D' : trip ? tripStops.indexOf(a) + 1 : '•'}</span>` });
        L.marker([a.lat, a.lon], { icon, zIndexOffset: 1000 })
          .bindTooltip(esc(a.name === a.city ? a.name : `${a.name}, ${a.city}`), { permanent: true, direction: 'top', offset: [0, -12], className: 'carto-trip-label' })
          .on('click', () => showAddress(a, false)).addTo(tripLayer);
      });
    }

    function renderTripLegend() {
      if (trip?.back && mode === 'adresses') tripLegend.addTo(map); else tripLegend.remove();
    }

    /** Moteur Valhalla : contrairement à OSRM sur ce service, il autorise le demi-tour aux étapes. */
    async function fetchRoute(points, mode, geometryFormat) {
      const coords = points.map((p) => `${p.lon.toFixed(6)},${p.lat.toFixed(6)}`);
      const params = { resource: 'bdtopo-valhalla', profile: 'car', optimization: mode, getSteps: 'false', geometryFormat, start: coords[0], end: coords[coords.length - 1] };
      if (coords.length > 2) params.intermediates = coords.slice(1, -1).join('|');
      // Débit limité par le service : 5 appels par seconde au plus
      const start = Math.max(Date.now(), nextRouteCall);
      nextRouteCall = start + 200;
      await new Promise((resolve) => { setTimeout(resolve, start - Date.now()); });
      const res = await fetch(`${CFG.route}?${new URLSearchParams(params)}`);
      if (!res.ok) throw Object.assign(new Error('HTTP ' + res.status), { noRoute: res.status === 404 });
      return res.json();
    }

    /**
     * Coût routier de chaque point vers chaque autre (sens uniques compris).
     * Le service n'a pas de matrice : un circuit passant une fois par chaque liaison (circuit eulérien)
     * est découpé en trajets de 16 tronçons, soit 15 appels au plus au lieu de 240.
     */
    async function fetchCosts(points, mode) {
      const left = points.map((_, i) => points.map((__, j) => j).filter((j) => j !== i));
      const stack = [0];
      const walk = [];
      while (stack.length) {
        const next = left[stack[stack.length - 1]].pop();
        if (next === undefined) walk.unshift(stack.pop()); else stack.push(next);
      }
      const parts = [];
      for (let i = 0; i < walk.length - 1; i += 16) parts.push(walk.slice(i, i + 17));
      const costs = points.map(() => []);
      const worker = async () => {
        for (let part = parts.shift(); part; part = parts.shift()) {
          const { portions } = await fetchRoute(part.map((i) => points[i]), mode, 'polyline');
          portions.forEach((p, i) => { costs[part[i]][part[i + 1]] = mode === 'fastest' ? p.duration : p.distance; });
        }
      };
      await Promise.all([worker(), worker(), worker()]);
      return costs;
    }

    /** Ordre de passage optimal (Held-Karp, résultat exact) : indices des destinations, le point 0 étant le départ. */
    function bestOrder(costs, back) {
      const n = costs.length - 1;
      const full = (1 << n) - 1;
      // best[visitées * n + dernière] : coût minimal pour avoir visité cet ensemble en finissant par « dernière »
      const best = new Float64Array((full + 1) * n).fill(Infinity);
      const previous = new Int8Array((full + 1) * n);
      for (let j = 0; j < n; j++) best[(1 << j) * n + j] = costs[0][j + 1];
      for (let set = 1; set <= full; set++) {
        for (let j = 0; j < n; j++) {
          const cost = best[set * n + j];
          if (cost === Infinity) continue;
          for (let k = 0; k < n; k++) {
            if (set & (1 << k)) continue;
            const to = (set | (1 << k)) * n + k;
            const total = cost + costs[j + 1][k + 1];
            if (total < best[to]) { best[to] = total; previous[to] = j; }
          }
        }
      }
      const totals = Array.from({ length: n }, (_, j) => best[full * n + j] + (back ? costs[j + 1][0] : 0));
      let last = totals.indexOf(Math.min(...totals));
      const order = [];
      for (let set = full; set;) {
        order.unshift(last + 1);
        const before = previous[set * n + last];
        set ^= 1 << last;
        last = before;
      }
      return order;
    }

    async function computeTrip() {
      const request = ++tripRequest;
      const mode = $('trip-mode').value;
      const back = $('trip-back').checked;
      const points = tripPoints();
      setTripBusy(true);
      setTripStatus('');
      try {
        const order = points.length > 2 ? bestOrder(await fetchCosts(points, mode), back) : [1];
        if (request !== tripRequest) return;
        const stops = order.map((i) => points[i]);
        const routes = await Promise.all([
          fetchRoute([tripStart, ...stops], mode, 'geojson'),
          ...(back ? [fetchRoute([stops[stops.length - 1], tripStart], mode, 'geojson')] : [])
        ]);
        if (request !== tripRequest) return;
        tripStops = stops;
        const total = (key) => routes.reduce((sum, r) => sum + r[key], 0);
        trip = { back, legs: routes.flatMap((r) => r.portions), lines: routes.map((r) => r.geometry), distance: total('distance') };
        closeFiche();
        renderTrip();
        setTripStatus(`Total : ${formatKm(trip.distance)} · ${formatTime(total('duration'))} (hors trafic)`);
        // Marge à gauche : le sélecteur de fonds de carte ne doit pas masquer d'étape
        map.fitBounds(global.L.geoJSON(trip.lines).getBounds(), { paddingTopLeft: [map.getSize().x > 600 ? 240 : 60, 60], paddingBottomRight: [70, 40] });
      } catch (e) {
        const message = e.noRoute ? await explainNoRoute(points, mode) : `Service d'itinéraires indisponible (${e.message}).`;
        if (request !== tripRequest) return;
        setTripBusy(false);
        setTripStatus(message, true);
      }
    }

    /** Un seul point inaccessible fait échouer tout l'appel : chaque destination est testée pour nommer la bonne. */
    async function explainNoRoute(points, mode) {
      const unreachable = [];
      for (const p of points.slice(1)) {
        try {
          await fetchRoute([points[0], p], mode, 'polyline');
        } catch (e) {
          if (e.noRoute) unreachable.push(p.label);
        }
      }
      return unreachable.length
        ? `Aucune route depuis le départ vers : ${unreachable.join(' ; ')}.`
        : 'Aucun trajet routier ne relie toutes ces adresses.';
    }

    /* ===================== PLEIN ÉCRAN ===================== */
    const isFullscreen = () => document.documentElement.classList.contains('carto-fullscreen');

    /** La page entière passe en plein écran, et non la seule rubrique, pour que les fenêtres modales restent visibles. */
    function setFullscreen(on) {
      const page = document.documentElement;
      page.classList.toggle('carto-fullscreen', on);
      $('fullscreen').setAttribute('aria-pressed', String(on));
      $('fullscreen-icon').textContent = on ? 'fullscreen_exit' : 'fullscreen';
      $('fullscreen-text').textContent = on ? 'Quitter le plein écran' : 'Plein écran';
      $('fullscreen').title = $('fullscreen-text').textContent;
      // Si le navigateur refuse son plein écran, l'en-tête et le menu de NEXUS restent masqués dans la fenêtre.
      if (on) page.requestFullscreen?.().catch(() => {});
      else if (document.fullscreenElement === page) document.exitFullscreen().catch(() => {});
    }

    /* ===================== ÉVÉNEMENTS ===================== */
    function bindDom() {
      $('dep').innerHTML = DEPS.map(([c, n]) => `<option value="${c}"${c === DEFAULT_DEPARTEMENT ? ' selected' : ''}>${c} – ${esc(n)}</option>`).join('');
      $('contacts-link').href = CFG.personnesAgees + $('dep').value;
      $('themes').innerHTML = THEMES.map(([k, l, c]) => `<label class="carto-theme"><input type="checkbox" value="${k}"${active.has(k) ? ' checked' : ''}><span class="carto-dot" style="background:${c}"></span>${k === 'autre' ? 'Autres (mairies, pharmacies, etc.)' : esc(l)}<span class="carto-count" data-carto-count="${k}">0</span></label>`).join('');
      $('themes').addEventListener('change', (e) => {
        if (e.target.checked) active.add(e.target.value); else active.delete(e.target.value);
        renderResults(false);
      });
      $('themes-toggle').addEventListener('click', () => {
        const selectAll = !active.size;
        $('themes').querySelectorAll('input').forEach((input) => {
          input.checked = selectAll;
          if (selectAll) active.add(input.value); else active.delete(input.value);
        });
        renderResults(false);
      });
      $('search').addEventListener('input', () => renderResults(false));
      $('dep').addEventListener('change', () => { void withLoading(() => selectDep($('dep').value, false)); });
      $('load').addEventListener('click', () => { void withLoading(() => selectDep($('dep').value, false)); });
      $('unselect').addEventListener('click', clearSelection);
      $('fiche-close').addEventListener('click', closeFiche);

      $('tab-structures').addEventListener('click', () => setMode('structures'));
      $('tab-adresses').addEventListener('click', () => setMode('adresses'));
      $('ban-dep').innerHTML = '<option value="">Toute la France</option>' + $('dep').innerHTML;
      let typing;
      $('ban-search').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(searchAddresses, 300); });
      $('ban-dep').addEventListener('change', () => { void searchAddresses(); });
      $('near-radius').addEventListener('change', () => { if (near) void showNear(near.point); });
      $('near-close').addEventListener('click', () => { clearNear(); renderResults(false); });
      $('fuel-type').innerHTML = Object.entries(FUELS).map(([k, [label]]) => `<option value="${k}">${label}</option>`).join('');
      const defaultUse = () => { $('fuel-use').value = FUELS[$('fuel-type').value][1]; };
      defaultUse();
      $('fuel-type').addEventListener('change', () => { defaultUse(); void renderFuel(); });
      $('fuel-use').addEventListener('input', () => { void renderFuel(); });
      $('trip-run').addEventListener('click', () => { void computeTrip(); });
      $('ban-back').addEventListener('click', leaveSearch);
      $('trip-clear').addEventListener('click', () => { tripStart = null; tripStops = []; resetTrip(); });
      ['trip-mode', 'trip-back'].forEach((id) => $(id).addEventListener('change', () => {
        const again = !!trip;
        resetTrip();
        if (again) void computeTrip();
      }));
      map.on('click', (e) => { if (mode === 'adresses') void locateAddress(e.latlng); });

      $('data-open').addEventListener('click', () => toggleModal('data', true));
      $('data-close').addEventListener('click', () => toggleModal('data', false));
      $('route-info-open').addEventListener('click', () => toggleModal('route-info', true));
      $('route-info-close').addEventListener('click', () => toggleModal('route-info', false));
      $('mapping-cancel').addEventListener('click', () => toggleModal('mapping', false));
      $('mapping-ok').addEventListener('click', () => { void runImport(); });
      ['data', 'mapping', 'route-info'].forEach((name) => opts.registerSafeBackdropClose(`modal-carto-${name}`, () => toggleModal(name, false)));
      document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        const opened = ['data', 'mapping', 'route-info'].filter((name) => !document.getElementById(`modal-carto-${name}`).classList.contains('hidden'));
        if (opened.length) opened.forEach((name) => toggleModal(name, false));
        else if (isFullscreen()) setFullscreen(false);
      });
      $('fullscreen').addEventListener('click', () => setFullscreen(!isFullscreen()));
      document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && isFullscreen()) setFullscreen(false); });

      $('load-esms').addEventListener('click', () => {
        if (selected.size) void withLoading(() => loadEsmsForSelection(true));
        else setStatus('sel', '<span class="carto-err">Sélectionnez d\'abord un département.</span>');
      });
      $('clear-imports').addEventListener('click', () => { void clearImports(); });
      $('export').addEventListener('click', exportGeoJson);

      const fileInput = $('file');
      const drop = $('drop');
      drop.addEventListener('click', () => fileInput.click());
      fileInput.addEventListener('change', () => {
        if (fileInput.files[0]) void readFile(fileInput.files[0]);
        fileInput.value = '';
      });
      drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('is-over'); });
      drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
      drop.addEventListener('drop', (e) => {
        e.preventDefault();
        drop.classList.remove('is-over');
        if (e.dataTransfer.files[0]) void readFile(e.dataTransfer.files[0]);
      });
    }

    /** Affichage de la rubrique : carte créée à la première ouverture, imports relus à chaque fois (restauration JSON). */
    async function render() {
      const firstOpening = !map;
      if (firstOpening) {
        initMap();
        bindDom();
      }
      imported = await readImports();
      contacts = (await opts.loadContactsRow())?.contacts || {};
      if (firstOpening && imported.length) setStatus('imp', `${imported.length} structures importées.`);
      renderResults(firstOpening && imported.length > 0);
    }

    return { render };
  }

  global.TaskMDACartography = { createModule };
}(window));
