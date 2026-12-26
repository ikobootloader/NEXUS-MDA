/**
 * Cartographie, sans écran : départements, thématiques, structures en ligne (guichets publics, FINESS, data·inclusion), fichiers importés,
 * adresses et meilleur trajet. L'écran est dans `taskmda-cartography.js`. Dépendance : bibliothèque « map » de `taskmda-libraries.js` (window.DEP_GEO).
 */
(function (global) {
  'use strict';

  const norm = global.TaskMDACoreUtils.normalizeSearch;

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
  /** Clé, nom, couleur, icône. */
  const THEMES = [
    ['accueil', 'Accueil et orientation', '#1d3f8f', 'info'],
    ['emploi', 'Emploi et formation', '#8a5a00', 'work'],
    ['logement', 'Logement', '#6d3fa0', 'home'],
    ['soins', 'Parcours de soins', '#c0392b', 'medical_services'],
    ['domicile', 'Prestation à domicile', '#0f7c74', 'home_health'],
    ['scolarite', 'Scolarité', '#d35400', 'school'],
    ['numerique', 'Démarches numériques', '#2c7fb8', 'computer'],
    ['justice', 'Protection judiciaire', '#4a4a4a', 'gavel'],
    ['esms', 'ESMS', '#2e8b3e', 'diversity_1'],
    ['asso', 'Association de soutien', '#b5338a', 'volunteer_activism'],
    ['autre', 'Autres services publics', '#6b7484', 'account_balance']
  ];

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

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const parseJson = (v) => { if (typeof v !== 'string') return v; try { return JSON.parse(v); } catch (_) { return v; } };
  const toArray = (v) => { const p = parseJson(v); return Array.isArray(p) ? p : (p ? [p] : []); };
  const webUrl = (u) => (/^https?:/i.test(u) ? u : `https://${u}`);
  const formatTel = (v) => {
    const digits = String(v).replace(/[^\d+]/g, '').replace(/^(\+|00)33/, '0');
    return /^0\d{9}$/.test(digits) ? digits.replace(/(\d\d)(?=\d)/g, '$1 ') : String(v).trim();
  };
  const splitMails = (v) => String(v || '').split(/[\s;,]+/).filter((m) => /^[^@]+@[^@]+\.[^@]+$/.test(m));

  /** Distance à vol d'oiseau, en mètres. */
  function distance(a, b) {
    const rad = Math.PI / 180;
    const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lon - a.lon) * rad / 2) ** 2;
    return 12742000 * Math.asin(Math.sqrt(h));
  }

  /* ===================== DÉPARTEMENTS ===================== */
  const depPolygons = (feature) => (feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates);
  const depName = (code) => DEPS.find(([c]) => c === code)?.[1] || code;
  /** Département d'un code INSEE ou d'un code de département. */
  const depOfCode = (code) => String(code).replace(/^(97.|..).*/, '$1');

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

  /** Départements touchés par le rayon : celui de l'adresse et ceux de points répartis sur trois cercles. */
  function depsAround({ lat, lon, citycode }, radius) {
    const found = new Set([depOfCode(citycode)]);
    for (const r of [radius / 3, radius / 1.5, radius]) {
      for (let angle = 0; angle < 360; angle += 15) {
        const rad = angle * Math.PI / 180;
        found.add(depOf({ lat: lat + (r / 111.2) * Math.cos(rad), lon: lon + (r / (111.2 * Math.cos(lat * Math.PI / 180))) * Math.sin(rad), cp: '' }));
      }
    }
    return [...found].filter((code) => DEPS.some(([c]) => c === code));
  }

  /* ===================== STRUCTURES EN LIGNE ===================== */
  /** Complète les coordonnées absentes d'une fiche (sans remplacer celles qui existent) et cite la source. */
  function fill(x, extra, label) {
    let filled = false;
    for (const k of ['tel', 'mail', 'web']) {
      if (!x[k].length && extra[k]?.length) { x[k] = extra[k]; filled = true; }
    }
    if (filled) x.src += ` ; ${label}`;
  }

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

  /** Établissements FINESS d'un département ; `missing` nomme les compléments facultatifs qui n'ont pas répondu. */
  async function loadEsms(dep, progress) {
    const [found, directory, education] = await Promise.all([fetchEsms(dep, progress), fetchFiness(dep).catch(() => null), fetchEducation(dep).catch(() => null)]);
    const list = directory ? mergeFiness(found.list, found.closed, directory) : found.list;
    for (const x of list) {
      if (education?.has(x.siret)) fill(x, education.get(x.siret), 'courriel, site : Annuaire de l\'éducation');
    }
    return { list, missing: [!directory && 'répertoire FINESS', !education && 'courriels de l’Éducation nationale'].filter(Boolean).join(' et ') };
  }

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
    const [min, max] = dep === '2A' ? ['20000', '20199'] : dep === '2B' ? ['20200', '20999'] : [dep.padEnd(5, '0'), dep.padEnd(5, '9')];
    const rows = await fetchTabular(`${CFG.inclusion}?code_postal__greater=${min}&code_postal__less=${max}&source__differs=finess&page_size=200`);
    return rows.map(inclusionRecord).filter((x) => isFinite(x.lat) && isFinite(x.lon));
  }

  /** Structures data·inclusion absentes des autres sources ; celles déjà connues complètent la fiche existante. */
  function mergeInclusion(records, dila, esms) {
    const bySiret = new Map(esms.map((x) => [x.siret, x]));
    const nameKey = (x) => `${norm(x.nom).replace(/[^a-z0-9]+/g, ' ').trim()}|${x.cp}`;
    // « Autres » (mairies…) exclus : un point d'accueil numérique en mairie doit rester visible.
    const byName = new Map(dila.filter((x) => x.theme !== 'autre').map((x) => [nameKey(x), x]));
    const out = [];
    const seen = new Map();
    for (const r of records) {
      const known = (r.siret && bySiret.get(r.siret)) || byName.get(nameKey(r))
        || (r.pivot && dila.find((x) => x.type === r.pivot && distance(x, r) < 500));
      const keys = [nameKey(r), r.siret && `${r.siret}|${r.cp}`].filter(Boolean);
      const twin = known || keys.map((k) => seen.get(k)).find(Boolean);
      if (twin) fill(twin, r, r.src);
      else out.push({ ...r });
      if (!known) keys.forEach((k) => { if (!seen.has(k)) seen.set(k, twin || out[out.length - 1]); });
    }
    return out;
  }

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

  /* ===================== FICHIERS IMPORTÉS ===================== */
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

  /** Contenu d'un fichier : `{ contacts }` pour l'annuaire de la CNSA (.json), sinon `{ rows }`, ligne de titres comprise. */
  async function readFile(file) {
    if (/\.json$/i.test(file.name)) {
      const items = JSON.parse(await file.text()).map((r) => r.item);
      return { contacts: items.map((x) => ({ finess: x.noFinesset, tel: x.coordinates?.phone, mail: x.coordinates?.emailContact, web: x.coordinates?.website })) };
    }
    let rows;
    if (/\.xls[xm]?$/i.test(file.name)) {
      await global.loadLibrary('excel');
      const book = global.XLSX.read(await file.arrayBuffer(), { type: 'array' });
      rows = global.XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { header: 1, defval: '', blankrows: false }).map((r) => r.map(String));
    } else rows = parseCsv(await file.text());
    if (rows.length < 2) throw new Error('fichier vide');
    return { rows };
  }

  /** Colonne reconnue pour chaque champ, d'après son titre ; -1 : absente. */
  const guessColumns = (head) => Object.fromEntries(FIELDS.map(([key, , pattern]) => [key, head.findIndex((title) => pattern.test(norm(title).replace(/\s+/g, '_')))]));

  /** Contacts par n° FINESS, ajoutés à ceux déjà connus ; un nouvel import actualise ceux des mêmes numéros. */
  function mergeContacts(known, rows, label) {
    const contacts = { ...known };
    const done = new Set();
    let ignored = 0;
    for (const r of rows) {
      // Excel supprime le zéro initial des n° FINESS (départements 01 à 09).
      const finess = String(r.finess || '').replace(/\s/g, '').toUpperCase().replace(/^\d{8}$/, '0$&');
      const found = { tel: String(r.tel || '').split(/[;,/]/).map(formatTel).filter(Boolean), mail: splitMails(r.mail), web: r.web ? [String(r.web).trim()] : [] };
      const entries = Object.entries(found).filter(([, v]) => v.length);
      if (!/^\d[\dAB]\d{7}$/.test(finess) || !entries.length) { ignored++; continue; }
      contacts[finess] = { ...contacts[finess], ...Object.fromEntries(entries), src: label };
      done.add(finess);
    }
    return { contacts, count: done.size, ignored };
  }

  /** Structures d'un fichier ; celles sans position sont placées d'après leur adresse. `columns` : colonne de chaque champ, ou -1. */
  async function buildStructures(rows, columns, { file, defaultTheme, onProgress }) {
    const list = [];
    let located = 0;
    let lost = 0;
    const stamp = Date.now();
    for (let i = 0; i < rows.length; i++) {
      const cell = (key) => (columns[key] >= 0 ? String(rows[i][columns[key]] || '').trim() : '');
      const cat = parseInt(cell('categorie'), 10);
      const finess = cell('finess').replace(/\s/g, '');
      let lat = parseFloat(cell('lat').replace(',', '.'));
      let lon = parseFloat(cell('lon').replace(',', '.'));
      if (!isFinite(lat) || !isFinite(lon)) {
        const point = await geocode([cell('adresse'), cell('cp'), cell('commune')].filter(Boolean).join(' '));
        if (point) { [lon, lat] = point; located++; } else lost++;
      }
      if (isFinite(lat) && isFinite(lon)) {
        list.push({
          src: finess ? 'FINESS (import)' : 'Import CSV', file,
          id: `imp${stamp}_${i}`, nom: cell('nom') || '(sans nom)', finess, categorie: isFinite(cat) ? cat : null,
          type: cell('type') || (isFinite(cat) ? 'Catégorie FINESS ' + cat : ''),
          theme: themeFromText(cell('theme')) || CAT2TH[cat] || defaultTheme,
          adresse: cell('adresse'), cp: cell('cp'), commune: cell('commune'), lat, lon,
          tel: cell('tel') ? [cell('tel')] : [], mail: cell('mail') ? [cell('mail')] : [], web: cell('web') ? [cell('web')] : [],
          horairesTxt: cell('horaires')
        });
      }
      if (i % 20 === 0) onProgress(i, rows.length);
    }
    return { list, located, lost };
  }

  const finessOf = (x) => x.finessList || (x.finess ? [x.finess] : []);

  /** Copie de la fiche avec les contacts importés, placés avant ceux des sources en ligne. */
  function withContacts(x, contacts) {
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

  function viaTrajectoireLinks(x) {
    const publicOf = (cat) => (PH_CATS.has(cat) ? 'ph' : PA_CATS.has(cat) ? 'pa' : null);
    return finessOf(x).map((n) => {
      const cat = x.categories?.[n] || x.categorie;
      const pat = CFG.viatrajectoire[cat ? publicOf(cat) : x.vt];
      return pat && [n, pat.replace('{finess}', encodeURIComponent(n))];
    }).filter(Boolean);
  }

  /** Horaires d'une structure, une ligne par plage de jours. */
  function listHours(x) {
    if (x.horairesTxt) return [x.horairesTxt];
    return (x.horaires || []).map((h) => {
      const [from, to] = [h.nom_jour_debut, h.nom_jour_fin];
      const days = from && to && from !== to ? `${from} – ${to}` : (from || '');
      const hours = [[h.valeur_heure_debut_1, h.valeur_heure_fin_1], [h.valeur_heure_debut_2, h.valeur_heure_fin_2]]
        .filter((p) => p[0]).map((p) => `${String(p[0]).slice(0, 5)}–${String(p[1] || '').slice(0, 5)}`).join(', ');
      return [[days, hours].filter(Boolean).join(' : '), h.commentaire].filter(Boolean).join(', ');
    });
  }

  /* ===================== ADRESSES ET TRAJET ===================== */
  const ADDRESS_TYPES = { housenumber: 'Numéro', street: 'Rue', locality: 'Lieu-dit', municipality: 'Commune' };

  async function fetchAddresses(path, params) {
    const res = await fetch(`${CFG.ban}${path}?${new URLSearchParams(params)}`);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return (await res.json()).features.map((f) => ({ ...f.properties, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] }));
  }

  /** Le service exige 3 caractères au moins, le premier étant une lettre ou un chiffre. */
  const canSearch = (query) => /^[\p{L}\d].{2,}/u.test(query);
  const searchAddresses = (query, dep, limit) => fetchAddresses('search', { q: query.slice(0, 200), limit, autocomplete: 1, ...(dep && { depcode: dep }) });
  const nearestAddress = async ({ lat, lon }) => (await fetchAddresses('reverse', { lat: lat.toFixed(6), lon: lon.toFixed(6), limit: 1 }))[0] || null;

  const TRIP_MAX = 15; // destinations : au-delà, le calcul demanderait trop d'appels au service

  // Consommations moyennes du parc de voitures en circulation (SDES, reprises par le CCFA, édition 2025)
  const FUELS = { e10: ['Essence SP95-E10', 6.7], sp95: ['Essence SP95', 6.7], sp98: ['Essence SP98', 6.7], gazole: ['Gazole', 5.9] };
  const fuelPrices = {}; // prix moyens par département ('' : France entière)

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

  /** Prix moyen du litre : celui du département, à défaut celui de la France. */
  async function fuelPrice(type, dep) {
    const local = (await fetchFuelPrices(dep))[type];
    return { price: local || (await fetchFuelPrices(''))[type], isLocal: Boolean(local) };
  }

  let nextRouteCall = 0;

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
  async function fetchCosts(points, mode, isCurrent) {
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
      for (let part = parts.shift(); part && isCurrent(); part = parts.shift()) {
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

  /** Meilleur ordre de passage et tracé. `isCurrent()` devient faux dès qu'une étape ou une option change : le résultat est alors `null`. */
  async function planTrip([start, ...stops], { mode, back, isCurrent }) {
    const points = [start, ...stops];
    try {
      let order = [1];
      if (stops.length > 1) {
        const costs = await fetchCosts(points, mode, isCurrent);
        if (!isCurrent()) return null;
        order = bestOrder(costs, back);
      }
      const sorted = order.map((i) => points[i]);
      const routes = await Promise.all([
        fetchRoute([start, ...sorted], mode, 'geojson'),
        ...(back ? [fetchRoute([sorted[sorted.length - 1], start], mode, 'geojson')] : [])
      ]);
      const total = (key) => routes.reduce((sum, r) => sum + r[key], 0);
      return isCurrent() ? { back, stops: sorted, legs: routes.flatMap((r) => r.portions), lines: routes.map((r) => r.geometry), distance: total('distance'), duration: total('duration') } : null;
    } catch (e) {
      const message = e.noRoute ? await explainNoRoute(points, mode) : `Service d’itinéraires indisponible (${e.message}).`;
      return isCurrent() ? { error: message } : null;
    }
  }

  global.TaskMDACartographyData = {
    THEMES, DEPS, FIELDS, ADDRESS_TYPES, TRIP_MAX, FUELS, depPolygons, depName, depOf, depOfCode, depsAround, distance,
    loadGuichets: fetchDila, loadEsms, loadInclusion, mergeInclusion,
    readFile, guessColumns, buildStructures, mergeContacts, withContacts, listHours, viaTrajectoireLinks, webUrl,
    canSearch, searchAddresses, nearestAddress, planTrip, fuelPrice, seniorsUrl: (dep) => CFG.personnesAgees + encodeURIComponent(dep)
  };
}(window));
