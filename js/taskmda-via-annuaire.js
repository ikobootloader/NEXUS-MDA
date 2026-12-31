/** Réglages, « Établissements et adresses » : FINESS, contrôle des fiches avec l'Annuaire Santé, Base Adresse Nationale. */
(function (global) {
  'use strict';

  const { escapeHtml, normalizeSearch } = global.TaskMDACoreUtils;
  const { DEPS, depName, publicOf } = global.TaskMDACartographyData;
  const FINESS_URL = 'https://data.opendatasoft.com/api/explore/v2.1/catalog/datasets/healthref-france-finess%40public/records';
  const FINESS_FIELDS = 'nofinesset,nofinessej,rs,rslongue,address,telephone,dep_code,dep_name,com_name,libmft,libcategetab,categetab,libsph,siret';
  const FINESS_BATCH = 100;
  const FINESS_MAX = 2500; // lignes lues au plus pour un département
  const ADDRESS_URL = 'https://data.geopf.fr/geocodage/search';
  const HEALTH_URL = 'https://gateway.api.esante.gouv.fr/fhir/v2';
  const SETTINGS_KEY = 'viaAnnuaireRorSettings';
  const PREFILLED_KEY = 'taskmda_annuaire_ror_prefill_once_v1';
  const PAGE_SIZE = 12;
  // Catégories hors des listes de la cartographie, reconnues à leur libellé.
  const PUBLIC_LABELS = { PH: /handicap|deficien/, PA: /personnes agees|autonomie|longue duree|long sejour|soins infirmiers a domicile/ };
  const FICHE_PATHS = { PH: 'personnes-situation-handicap', PA: 'personnes-agees' };
  const AUDIT_STATUSES = {
    ok: ['OK', 'bg-emerald-100 text-emerald-800 border-emerald-200', 'FINESS et API FHIR cohérents sur les champs comparés.'],
    close: ['Proche', 'bg-cyan-100 text-cyan-800 border-cyan-200', 'Écarts mineurs détectés (proximité sémantique), pas de divergence forte.'],
    different: ['Différent', 'bg-amber-100 text-amber-900 border-amber-200', 'Divergences détectées entre FINESS et API FHIR.'],
    incomplete: ['Incomplet', 'bg-slate-100 text-slate-700 border-slate-200', 'Comparaison partielle (données manquantes sur au moins un champ).'],
    pending: ['Audit…', 'bg-blue-100 text-blue-800 border-blue-200']
  };
  const REFUSED = 'Accès refusé (401/403) par l’endpoint Annuaire Santé';

  const byId = (id) => document.getElementById(id);
  const comparable = (text) => normalizeSearch(text).replace(/[.,;:/()'"`’-]/g, ' ').replace(/\s+/g, ' ').trim();
  const collator = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });

  /** Part de mots communs à deux textes. */
  function shareWords(left, right) {
    const [a, b] = [left, right].map((text) => new Set(comparable(text).split(' ').filter(Boolean)));
    return a.size && b.size ? [...a].filter((word) => b.has(word)).length / Math.max(a.size, b.size) : 0;
  }

  /** Ressemblance de deux textes, de 0 à 1, par paires de lettres (indice de Dice). */
  function measureLikeness(left, right) {
    const [a, b] = [left, right].map((text) => comparable(text));
    const pairs = (text) => Array.from({ length: Math.max(1, text.length - 1) }, (_, i) => text.slice(i, i + 2));
    const rest = pairs(a);
    const common = pairs(b).filter((pair) => rest.includes(pair) && rest.splice(rest.indexOf(pair), 1)).length;
    return (2 * common) / (pairs(a).length + pairs(b).length);
  }

  /** Adresse du service, sans fin inutile ; vide si elle n'est pas valable, ou hors des sites de l'État : une clé d'accès lui est envoyée. */
  function cleanEndpoint(value) {
    try {
      const { origin, host, pathname, protocol } = new URL(String(value || '').trim());
      if (protocol !== 'https:' || !host.endsWith('.gouv.fr')) return '';
      const path = pathname.replace(/\/+$/, '');
      return origin + (host === 'gateway.api.esante.gouv.fr' && ['', '/fhir'].includes(path) ? '/fhir/v2' : path);
    } catch {
      return '';
    }
  }

  const whenTypingStops = (action) => {
    let timer = 0;
    return () => {
      clearTimeout(timer);
      timer = setTimeout(action, 400);
    };
  };

  /** N'écrase pas ce que la personne est en train de saisir. */
  const fill = (id, value) => { if (document.activeElement !== byId(id)) byId(id).value = value; };

  /** `opts` : `fetchJson(url, options, délai)`, `loadSettings(clé)`, `saveSettings(ligne)`, `isAppAdmin()`, `runWithLoading`, `notify`. */
  function createModule(opts) {
    // Lignes déjà lues du dernier département : chercher un autre mot ne rappelle pas la source.
    let department = { code: '', rows: [] };
    const search = { domain: 'PH', code: '', keyword: '', sortKey: 'name', rows: [], page: 0, isLoading: false, error: '', label: '' };
    const audit = { isOn: false, isRunning: false, results: {}, openRef: '' };
    const health = { settings: null, problem: '', isProbed: false, organizations: new Map() };
    let turn = 0;
    let addressTurn = 0;

    // --- Établissements -----------------------------------------------------------------------------------------------

    const readPage = () => search.rows.slice(search.page * PAGE_SIZE, (search.page + 1) * PAGE_SIZE);
    const sortRows = (rows) => {
      const [first, second] = search.sortKey === 'city' ? ['city', 'name'] : ['name', 'city'];
      return [...rows].sort((a, b) => collator.compare(a[first], b[first]) || collator.compare(a[second], b[second]));
    };

    function toRow(record) {
      const read = (...names) => String(names.map((name) => record[name]).find(Boolean) || '').trim();
      const row = {
        name: read('rs', 'rslongue'), city: read('com_name'), department: read('dep_name', 'dep_code'), address: read('address'), mode: read('libmft'),
        category: read('libcategetab'), categoryCode: Number(record.categetab), speciality: read('libsph'), finess: read('nofinesset', 'nofinessej'), siret: read('siret'),
        phone: read('telephone'), email: ''
      };
      return { ...row, ref: [row.finess, row.siret, row.name, row.city].join('|') };
    }

    async function readFiness(where, limit = FINESS_BATCH, offset = 0) {
      const params = new URLSearchParams({ limit, offset, order_by: 'rs', select: FINESS_FIELDS, where });
      return (await opts.fetchJson(`${FINESS_URL}?${params}`, {}, 25000)).results || [];
    }

    const toRows = (records) => records.map(toRow).filter(({ name }) => name);

    function isForPublic({ categoryCode, category, mode, speciality }) {
      const known = publicOf(categoryCode);
      return known ? known === search.domain.toLowerCase() : PUBLIC_LABELS[search.domain].test(normalizeSearch([category, mode, speciality].join(' ')));
    }

    async function runSearch() {
      if (!search.code) return;
      const current = ++turn;
      const isOutdated = () => current !== turn; // une recherche plus récente est en cours
      Object.assign(search, { rows: [], page: 0, isLoading: true, error: '' });
      Object.assign(audit, { results: {}, openRef: '' });
      renderSearch();
      try {
        if (department.code !== search.code) {
          const { code } = search;
          const records = [];
          for (let isMore = true; isMore && records.length < FINESS_MAX;) {
            const batch = await readFiness(`dep_code = "${code}"`, FINESS_BATCH, records.length);
            if (isOutdated()) return;
            records.push(...batch);
            isMore = batch.length === FINESS_BATCH;
          }
          department = { code, rows: toRows(records), isPartial: records.length >= FINESS_MAX };
        }
        const keyword = normalizeSearch(search.keyword);
        const found = department.rows.filter((row) => isForPublic(row) && normalizeSearch([row.name, row.city, row.address, row.category, row.mode, row.speciality, row.finess].join(' ')).includes(keyword));
        const digits = search.keyword.replace(/\D/g, '');
        if (digits.length >= 7) {
          const others = await Promise.allSettled(['nofinesset', 'nofinessej'].map((field) => readFiness(`${field} like "${digits}%"`, 50)));
          if (isOutdated()) return;
          found.push(...toRows(others.flatMap(({ value = [] }) => value)));
        }
        search.rows = sortRows(new Map(found.map((row) => [row.ref, row])).values());
        search.label = [search.domain, depName(search.code), search.keyword].filter(Boolean).join(' • ') + (department.isPartial ? ` (échantillon ${FINESS_MAX})` : '');
      } catch (error) {
        if (isOutdated()) return;
        search.error = error.message;
      }
      search.isLoading = false;
      showPage(0);
    }

    function showPage(page) {
      search.page = page;
      renderSearch();
      void completePage();
    }

    function describeSearch(total) {
      if (search.isLoading) return 'Recherche…';
      if (search.error) return `La recherche n’a pas abouti : ${search.error}`;
      if (!total) return search.label ? 'Aucun établissement ne correspond.' : 'Choisissez un département, ou tapez un mot.';
      const range = `${search.label} • ${search.page * PAGE_SIZE + 1}-${Math.min(total, (search.page + 1) * PAGE_SIZE)} / ${total}`;
      if (!audit.isOn) return range;
      const statuses = readPage().map(({ ref }) => audit.results[ref]?.status || 'pending');
      const counts = [['ok', 'OK'], ['close', 'Proche'], ['incomplete', 'Incomplet'], ['pending', 'En attente']]
        .map(([status, label]) => [label, statuses.filter((item) => item === status).length, status]).filter(([, count, status]) => count || status !== 'pending');
      return `${range} • audit ${Object.keys(audit.results).length} ligne(s) • ${counts.map(([label, count]) => `${label} ${count}`).join(' • ')}`;
    }

    function renderSearch() {
      byId('via-annuaire-status').textContent = !health.settings?.endpoint ? 'Pas encore réglés.' : health.problem && `Indisponibles pour le moment : ${health.problem}.`;
      byId('via-annuaire-live-domain').value = search.domain;
      byId('via-annuaire-live-departement').value = search.code || '61';
      byId('via-annuaire-live-sort').value = search.sortKey;
      fill('via-annuaire-live-keyword', search.keyword);
      byId('via-annuaire-live-audit').checked = audit.isOn;
      byId('btn-via-annuaire-live-prev').disabled = search.isLoading || !search.page;
      byId('btn-via-annuaire-live-next').disabled = search.isLoading || (search.page + 1) * PAGE_SIZE >= search.rows.length;
      byId('via-annuaire-live-meta').textContent = describeSearch(search.rows.length);
      byId('via-annuaire-live-results').innerHTML = readPage().map(renderRow).join('');
    }

    function renderRow(row) {
      const line = (text, look, label = '') => (text ? `<p class="${look}">${label ? `<span class="font-semibold text-slate-600">${label}:</span> ` : ''}${escapeHtml(text)}</p>` : '');
      const join = (...texts) => texts.filter(Boolean).join(' • ');
      const small = 'text-xs text-slate-500 mt-0.5';
      return `
        <div class="p-3 border-b border-slate-100 last:border-b-0 hover:bg-slate-50">
          ${line(row.name, 'text-sm font-semibold text-slate-800')}${line(join(row.city, row.department), 'text-xs text-slate-600 mt-0.5')}${line(row.address, small)}${line(row.phone, small, 'Téléphone')}${line(row.email, small, 'Email')}
          ${audit.isOn ? renderAuditBadge(row) : ''}
          ${line(join(row.mode, row.category), 'text-[11px] text-slate-500 mt-1')}${line(join(row.finess && `FINESS ${row.finess}`, row.siret && `ID ${row.siret}`), 'text-[11px] text-slate-400 mt-1')}
          ${row.finess ? `<a class="inline-flex items-center gap-1 mt-1.5 text-[11px] font-semibold text-blue-700 hover:underline" href="https://usager.viatrajectoire.fr/fiche-etablissement/${FICHE_PATHS[search.domain]}/${encodeURIComponent(row.finess)}" target="_blank" rel="noopener noreferrer"><span class="material-symbols-outlined text-[12px]">open_in_new</span>Fiche ViaTrajectoire</a>` : ''}
          ${audit.isOn && audit.openRef === row.ref ? renderAuditDetails(audit.results[row.ref]) : ''}
        </div>`;
    }

    function renderAuditBadge({ ref }) {
      const result = audit.results[ref];
      const [label, look] = AUDIT_STATUSES[result?.status || 'pending'];
      const count = (status) => result.fields.filter((field) => field.status === status).length;
      const counts = result && [`OK ${count('ok')}`, `Proche ${count('close')}`, `Incomplet ${count('incomplete')}`, count('different') && `Différent ${count('different')}`].filter(Boolean).join(' • ');
      return `<div class="mt-1.5 flex items-center gap-2 flex-wrap">
        <button type="button" class="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold via-annuaire-audit-toggle-btn ${look}" data-audit="toggle" data-ref="${escapeHtml(ref)}"><span class="material-symbols-outlined text-[13px]">rule</span>${counts || label}</button>
        ${result ? `<span class="text-[11px] text-slate-500">${escapeHtml(result.summary)}</span>` : ''}</div>`;
    }

    function renderAuditDetails({ fields = [], address = '' } = {}) {
      return `<div class="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
        <p class="text-[11px] font-semibold text-slate-700 mb-1">Détail audit FINESS vs API FHIR</p>
        ${address ? `<div class="mb-2 p-2 rounded border border-cyan-200 bg-cyan-50 text-[11px] text-cyan-900"><p class="font-semibold mb-1">Adresse enrichie recommandée</p><p>${escapeHtml(address)}</p>
          <button type="button" class="mt-1.5 inline-flex items-center gap-1 px-2 py-1 rounded border border-cyan-300 bg-white text-cyan-800 font-semibold via-annuaire-audit-apply-address-btn" data-audit="apply" data-ref="${escapeHtml(audit.openRef)}"><span class="material-symbols-outlined text-[13px]">auto_fix_high</span>Utiliser l'adresse enrichie</button></div>` : ''}
        ${fields.length ? `<div class="space-y-1.5">${fields.map(({ label, status, local, remote, note }) => `
          <div class="text-[11px] text-slate-700 border border-slate-200 rounded p-1.5 bg-white">
            <div class="flex items-center justify-between gap-2"><span class="font-semibold">${label}</span><span class="px-1.5 py-0.5 rounded border ${AUDIT_STATUSES[status][1]}">${AUDIT_STATUSES[status][0]}</span></div>
            <div class="mt-1 text-slate-500">FINESS: ${escapeHtml(local || '—')}</div><div class="text-slate-500">FHIR: ${escapeHtml(remote || '—')}</div><div class="text-slate-400">${note}</div>
          </div>`).join('')}</div>` : '<p class="text-[11px] text-slate-500">Aucun détail disponible.</p>'}</div>`;
    }

    // --- Annuaire Santé -----------------------------------------------------------------------------------------------

    async function loadSettings() {
      if (health.settings) return;
      const { endpoint, endpoints, apiKey = '' } = (await opts.loadSettings(SETTINGS_KEY).catch(() => null))?.value || {};
      health.settings = { endpoint: cleanEndpoint(endpoint || endpoints?.[0]), apiKey };
    }

    async function saveSettings(endpoint, apiKey) {
      await opts.saveSettings({ key: SETTINGS_KEY, value: { endpoint, apiKey }, updatedAt: Date.now() });
      Object.assign(health, { settings: { endpoint, apiKey }, problem: '', isProbed: false, organizations: new Map() });
    }

    const askHealth = (path, { endpoint, apiKey }, delay) => opts.fetchJson(`${endpoint}/${path}`, {
      headers: { Accept: 'application/fhir+json, application/json;q=0.9', ...(apiKey ? { 'ESANTE-API-KEY': apiKey } : {}) }
    }, delay);

    /** Le service répond-il ? `locked` s'il demande une clé valable ; sinon l'erreur est levée. */
    async function probe(settings) {
      try {
        await askHealth('metadata', settings, 10000);
        return 'open';
      } catch (error) {
        if (/HTTP 40[13]/.test(error.message)) return 'locked';
        throw /failed to fetch|network|load failed/i.test(error.message) ? new Error(`Accès réseau/CORS/DNS refusé (${error.message})`) : error;
      }
    }

    async function isHealthReady() {
      await loadSettings();
      if (!health.settings.endpoint || health.problem) return false;
      if (health.isProbed) return true;
      health.isProbed = true;
      try {
        if (await probe(health.settings) === 'locked' && !health.settings.apiKey) health.problem = 'Authentification requise (clé API manquante)';
      } catch (error) {
        health.problem = `Probe endpoint échoué (${error.message})`;
      }
      return !health.problem;
    }

    /** Fiche d'un établissement dans l'Annuaire Santé ; `null` si elle n'y est pas. Le numéro s'écrit de trois façons selon les fiches. */
    async function readOrganization(finess) {
      if (!finess || health.organizations.has(finess)) return health.organizations.get(finess) || null;
      let found = null;
      for (const prefix of ['', 'urn:oid:1.2.250.1.71.4.2.2|', 'https://finess.esante.gouv.fr|']) {
        if (found || health.problem) break;
        try {
          const { entry = [] } = await askHealth(`Organization?${new URLSearchParams({ identifier: prefix + finess, _count: 1 })}`, health.settings, 12000);
          found = entry.map(({ resource }) => resource).find((resource) => resource?.resourceType === 'Organization') || null;
        } catch ({ message }) {
          if (message.includes('HTTP 400')) health.problem = 'Requête FHIR refusée (400). Vérifiez endpoint/format attendu.';
          else if (/HTTP 40[13]/.test(message)) health.problem = REFUSED;
          else if (/failed to fetch|network|load failed/i.test(message)) health.problem = 'Accès réseau/CORS impossible';
        }
      }
      health.organizations.set(finess, found);
      return found;
    }

    const readTelecom = (organization, system) => [organization, ...(organization.contact || [])].flatMap(({ telecom = [] }) => telecom)
      .find((item) => String(item.system).toLowerCase() === system && item.value)?.value.trim() || '';

    /** E-mails de la page affichée, puis contrôle s'il est demandé. Une page changée entre-temps est reprise à son tour. */
    async function completePage() {
      if (audit.isRunning || !await isHealthReady()) return renderSearch();
      audit.isRunning = true;
      const rows = readPage();
      for (const row of rows) {
        const organization = await readOrganization(row.finess);
        if (organization) row.email ||= readTelecom(organization, 'email');
        if (audit.isOn) audit.results[row.ref] ||= compare(row, organization);
      }
      audit.isRunning = false;
      renderSearch();
      const isDone = readPage().every((row) => rows.includes(row) && (!audit.isOn || audit.results[row.ref]));
      return isDone || health.problem ? undefined : completePage();
    }

    function compareField(label, local, remote, { clean = comparable, likeness = 0, words = 0 } = {}) {
      const [a, b] = [clean(local), clean(remote)];
      const result = (status, note) => ({ label, status, local, remote, note });
      if (!a || !b) return result('incomplete', !a && !b ? 'Absent des deux côtés' : a ? 'Manquant API FHIR' : 'Manquant FINESS');
      if (a === b) return result('ok', 'Conforme');
      const [alike, shared] = [measureLikeness(local, remote), shareWords(local, remote)];
      return a.includes(b) || b.includes(a) || (likeness && alike >= likeness) || (words && shared >= words)
        ? result('close', `Proximité détectée (similarité ${(alike * 100).toFixed(0)}%, overlap ${(shared * 100).toFixed(0)}%)`)
        : result('different', 'Valeur différente');
    }

    function compare(row, organization) {
      if (!row.finess) return { status: 'incomplete', summary: 'FINESS absent: audit impossible.', fields: [] };
      if (!organization) return { status: 'incomplete', summary: 'Données API FHIR indisponibles pour cet établissement.', fields: [] };
      const place = (organization.address || []).find(Boolean) || {};
      const address = String((place.line || []).join(' ') || place.text || '').trim();
      const fields = [
        compareField('Nom', row.name, organization.name || '', { likeness: 0.9, words: 0.8 }),
        compareField('Ville', row.city, place.city || '', { likeness: 0.84, words: 0.75 }),
        compareField('Adresse', row.address, address, { likeness: 0.72, words: 0.58 }),
        compareField('Téléphone', row.phone, readTelecom(organization, 'phone'), { clean: (text) => text.replace(/[^\d+]/g, '') }),
        compareField('Email', row.email, readTelecom(organization, 'email'), { clean: (text) => text.trim().toLowerCase() })
      ];
      const status = ['different', 'incomplete', 'close'].find((key) => fields.some((field) => field.status === key)) || 'ok';
      return { status, summary: AUDIT_STATUSES[status][2], fields, address: isRicherAddress(row.address, address) ? address : '' };
    }

    /** L'adresse de l'Annuaire Santé est-elle la même, en plus complète ? */
    function isRicherAddress(local, remote) {
      const [a, b] = [comparable(local), comparable(remote)];
      if (!a || b.length <= a.length) return false;
      return (b.includes(a) && b.length - a.length >= 6) || shareWords(local, remote) >= 0.58;
    }

    async function handleAudit({ target }) {
      const { audit: action, ref } = target.closest('[data-audit]')?.dataset || {};
      if (!action) return;
      if (action === 'toggle') audit.openRef = audit.openRef === ref ? '' : ref;
      else {
        const row = search.rows.find((item) => item.ref === ref);
        row.address = audit.results[ref].address;
        audit.results[ref] = compare(row, await readOrganization(row.finess));
        opts.notify('Adresse enrichie appliquée pour cette ligne');
      }
      renderSearch();
    }

    // --- Adresses -----------------------------------------------------------------------------------------------------

    async function searchAddress() {
      const current = ++addressTurn;
      const [q, postcode, city, type] = ['query', 'postcode', 'city', 'type'].map((name) => byId(`via-annuaire-ban-${name}`).value.trim());
      const show = (text, rows = []) => {
        byId('via-annuaire-ban-meta').textContent = text;
        byId('via-annuaire-ban-results').innerHTML = rows.map(renderAddress).join('');
      };
      if (q.length < 3) return show(''); // refusé par la source
      byId('via-annuaire-ban-meta').textContent = 'Recherche…';
      try {
        const params = new URLSearchParams(Object.entries({ q, limit: 15, autocomplete: 1, postcode, city, type }).filter(([, value]) => value));
        const { features = [] } = await opts.fetchJson(`${ADDRESS_URL}?${params}`, {}, 15000);
        if (current !== addressTurn) return undefined; // une recherche plus récente est en cours
        const rows = features.map(({ properties }) => properties).filter(({ label }) => label);
        return show(rows.length ? `${rows.length} adresse${rows.length > 1 ? 's' : ''}` : 'Aucune adresse ne correspond.', rows);
      } catch (error) {
        return current === addressTurn ? show(`La recherche n’a pas abouti : ${error.message}`) : undefined;
      }
    }

    function renderAddress({ label, postcode, city, context, type, score }) {
      return `<article class="p-3 border-b border-slate-100 last:border-b-0"><div class="flex items-start justify-between gap-2"><div class="min-w-0">
        <p class="text-sm font-semibold text-slate-800 break-words">${escapeHtml(label)}</p><p class="text-xs text-slate-500 mt-0.5 break-words">${escapeHtml([postcode, city, context].filter(Boolean).join(' - '))}</p>
        <p class="text-[11px] text-slate-400 mt-1">Type: ${escapeHtml(type || 'adresse')} • Score: ${Number(score || 0).toFixed(2)}</p></div>
        <button type="button" class="project-icon-btn" data-address="${escapeHtml(label)}" title="Copier l’adresse" aria-label="Copier l’adresse"><span class="material-symbols-outlined" aria-hidden="true">content_copy</span></button></div></article>`;
    }

    // --- Page ---------------------------------------------------------------------------------------------------------

    function showPart(part) {
      ['esms', 'addresses'].forEach((name) => {
        byId(`annuaire-subpanel-${name}`).classList.toggle('hidden', name !== part);
        byId(`btn-annuaire-subtab-${name}`).setAttribute('aria-pressed', String(name === part));
      });
    }

    async function render() {
      byId('via-annuaire-access').classList.toggle('hidden', !opts.isAppAdmin());
      await loadSettings();
      renderSearch();
      let { endpoint } = health.settings;
      if (!endpoint && !localStorage.getItem(PREFILLED_KEY)) {
        endpoint = HEALTH_URL;
        localStorage.setItem(PREFILLED_KEY, '1');
      }
      fill('via-annuaire-ror-endpoint-input', endpoint);
      fill('via-annuaire-ror-apikey-input', health.settings.apiKey);
    }

    const readAccess = () => ({ endpoint: cleanEndpoint(byId('via-annuaire-ror-endpoint-input').value), apiKey: byId('via-annuaire-ror-apikey-input').value.trim() });

    function bindDom() {
      byId('via-annuaire-live-departement').innerHTML = `<option value="">Choisir un département</option>${DEPS.map(([code, name]) => `<option value="${code}">${escapeHtml(name)}</option>`).join('')}`;
      const searchAgain = () => {
        search.domain = byId('via-annuaire-live-domain').value;
        search.code = byId('via-annuaire-live-departement').value;
        search.keyword = byId('via-annuaire-live-keyword').value.trim();
        void runSearch();
      };
      ['domain', 'departement'].forEach((name) => byId(`via-annuaire-live-${name}`).addEventListener('change', searchAgain));
      byId('via-annuaire-live-keyword').addEventListener('input', whenTypingStops(searchAgain));
      byId('via-annuaire-live-sort').addEventListener('change', ({ target }) => {
        search.sortKey = target.value;
        search.rows = sortRows(search.rows);
        showPage(0);
      });
      byId('btn-via-annuaire-live-prev').addEventListener('click', () => showPage(search.page - 1));
      byId('btn-via-annuaire-live-next').addEventListener('click', () => showPage(search.page + 1));
      byId('via-annuaire-live-audit').addEventListener('change', ({ target }) => {
        Object.assign(audit, { isOn: target.checked, openRef: '', results: {} });
        showPage(search.page);
      });
      byId('via-annuaire-live-results').addEventListener('click', handleAudit);

      ['query', 'postcode', 'city', 'type'].forEach((name) => byId(`via-annuaire-ban-${name}`).addEventListener('input', whenTypingStops(searchAddress)));
      byId('via-annuaire-ban-results').addEventListener('click', async ({ target }) => {
        const { address } = target.closest('[data-address]')?.dataset || {};
        if (address) opts.notify(await navigator.clipboard.writeText(address).then(() => 'Adresse copiée', () => 'Copie impossible sur ce navigateur'));
      });

      ['esms', 'addresses'].forEach((name) => byId(`btn-annuaire-subtab-${name}`).addEventListener('click', () => showPart(name)));
      showPart('esms');

      ['endpoint', 'apikey'].forEach((name) => byId(`via-annuaire-ror-${name}-input`).addEventListener('change', async () => {
        if (!opts.isAppAdmin()) return;
        const { endpoint, apiKey } = readAccess();
        await saveSettings(endpoint, apiKey);
        renderSearch();
        opts.notify('Accès enregistré');
      }));
      byId('btn-via-annuaire-ror-test').addEventListener('click', async () => {
        const access = readAccess();
        if (!access.endpoint) {
          opts.notify('Indiquez l’adresse du service, en https:// et sur un site en .gouv.fr');
          return;
        }
        opts.notify(await opts.runWithLoading(() => probe(access)).then(
          (state) => (state === 'locked' ? 'Le service répond, mais il demande une clé d’accès valable' : 'Le service répond'),
          (error) => `Le service ne répond pas : ${error.message}`
        ));
      });
    }

    return { render, bindDom };
  }

  global.TaskMDAViaAnnuaireUI = { createModule };
}(window));
