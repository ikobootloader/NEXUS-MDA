/**
 * RGPD : ce qu'est une activité du registre, ce qui lui manque, ce que montre la rubrique (ajoutée à `taskmda-lists.js`)
 * et sa fiche (`taskmda-side-sheet.js`). Le registre passe par NexusAPI et le dossier partagé.
 */
(function (global) {
  'use strict';

  const { countOf, icon, capitalize } = global.TaskMDAProjectScreen;
  const STATUSES = [['draft', 'Brouillon'], ['to_validate', 'À valider'], ['validated', 'Validée'], ['archived', 'Archivée']];
  const RISKS = [['low', 'Faible'], ['medium', 'Moyen'], ['high', 'Élevé']];
  const LEGAL_BASES = [['', 'À renseigner'], ['consent', 'Consentement'], ['contract', 'Exécution du contrat'], ['legal_obligation', 'Obligation légale'], ['legitimate_interest', 'Intérêt légitime'], ['public_task', 'Mission d’intérêt public']];
  const DPIA = [['not_required', 'Non évaluée'], ['to_assess', 'À évaluer'], ['in_progress', 'En cours'], ['completed', 'Terminée']];
  const TEMPLATES = [
    ['RH', 'legal_obligation', ['Salariés'], ['Identité', 'Données RH']],
    ['Recrutement', 'contract', ['Candidats'], ['CV', 'Coordonnées']],
    ['Support client', 'legitimate_interest', ['Clients'], ['Coordonnées', 'Historique support']],
    ['Prospection', 'consent', ['Prospects'], ['Coordonnées', 'Préférences']],
    ['Fournisseurs', 'contract', ['Interlocuteurs fournisseurs'], ['Coordonnées', 'Données contractuelles']],
    ['Sécurité IT', 'legitimate_interest', ['Utilisateurs'], ['Journaux techniques', 'Identifiants']]
  ];
  const SUGGESTIONS = {
    dataSubjects: ['Usagers', 'Familles', 'Salariés', 'Candidats', 'Partenaires'],
    dataCategories: ['Identité', 'Coordonnées', 'Données de santé', 'Données RH', 'Données financières'],
    recipientCategories: ['Équipe de la maison', 'Département', 'Partenaires'],
    processors: ['Hébergeur', 'Éditeur du logiciel'],
    securityMeasures: ['Accès limité aux agents habilités', 'Données chiffrées', 'Sauvegarde régulière']
  };
  /** Champs suivis par l'historique. */
  const FIELDS = {
    title: 'Nom', status: 'Statut', riskLevel: 'Risque', purpose: 'Finalité', legalBasis: 'Base légale', dataSubjects: 'Personnes concernées', dataCategories: 'Données traitées',
    recipientCategories: 'Destinataires', processors: 'Sous-traitants', retentionPolicy: 'Durée de conservation', securityMeasures: 'Mesures de sécurité',
    transferOutsideEU: 'Transfert hors Union européenne', transferDetails: 'Détail du transfert', dpiaRequired: 'AIPD requise', dpiaStatus: 'Avancement de l’AIPD', sourceRefs: 'Éléments liés'
  };
  const MISSING = [
    ['purpose', 'Finalité', (activity) => !activity.purpose],
    ['legalBasis', 'Base légale', (activity) => !activity.legalBasis],
    ['dataSubjects', 'Personnes concernées', (activity) => !activity.dataSubjects.length],
    ['dataCategories', 'Données traitées', (activity) => !activity.dataCategories.length],
    ['retentionPolicy', 'Durée de conservation', (activity) => !activity.retentionPolicy],
    ['securityMeasures', 'Mesures de sécurité', (activity) => !activity.securityMeasures.length],
    ['transferDetails', 'Détail du transfert', (activity) => activity.transferOutsideEU && !activity.transferDetails],
    ['dpiaStatus', 'Évaluation de l’AIPD', (activity) => activity.dpiaRequired && activity.dpiaStatus === 'not_required']
  ];
  const BASE_FIELDS = 6; // les deux derniers manques dépendent de la fiche : ils ne comptent pas dans la complétude
  const HISTORY_SIZE = 200;
  const REF_ICONS = { project: 'folder', task: 'task_alt', document: 'description', workflow: 'schema' };

  // Mots recherchés, et ce qu'ils laissent supposer. Les plus courts doivent être seuls : « rh » n'est pas « rhume ».
  const SIGNALS = [
    ['client', 'Clients / prospects'], ['prospect', 'Clients / prospects'], ['candidat', 'Candidats'], ['recrutement', 'Candidats'], ['salari', 'Salariés'], ['collaborateur', 'Salariés'],
    ['contact'], ['utilisateur'], ['support'], ['contrat'],
    ['email', '', 'Coordonnées'], ['telephone', '', 'Coordonnées'], ['adresse', '', 'Coordonnées'], ['identite', '', 'Identité'], ['naissance', '', 'Identité'],
    ['cv', '', 'Données RH'], ['paie', '', 'Données RH'], ['rh', 'Salariés', 'Données RH'], ['facture', '', 'Données financières'], ['iban', '', 'Données financières'], ['sante', '', 'Données sensibles']
  ].map(([word, subject = '', category = '']) => ({ subject, category, pattern: new RegExp(`(?:^|[^a-z0-9])(${word}${word.length > 4 ? '[a-z]*' : 's?'})(?![a-z0-9])`) }));

  const text = (value) => String(value || '').trim();
  const listOf = (value) => (Array.isArray(value) ? value : String(value || '').split(',')).map(text).filter(Boolean);
  const oneOf = (list, value) => (list.some(([key]) => key === value) ? value : list[0][0]);
  const labelOf = (list, value) => list.find(([key]) => key === value)?.[1] || '';
  const isSame = (a, b) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');

  const missingIn = (activity) => MISSING.filter(([, , test]) => test(activity));
  const completenessOf = (activity) => Math.round(((BASE_FIELDS + 1 - MISSING.slice(0, BASE_FIELDS).filter(([, , test]) => test(activity)).length) / (BASE_FIELDS + 1)) * 100);

  /** Activité complète et sûre, quels que soient son ancienneté et le poste d'où elle vient. */
  function normalize(raw) {
    const activity = {
      id: String(raw.id),
      title: text(raw.title) || 'Activité RGPD',
      status: oneOf(STATUSES, raw.status),
      riskLevel: oneOf(RISKS, raw.riskLevel),
      sourceType: text(raw.sourceType) || 'manual',
      sourceRefs: (Array.isArray(raw.sourceRefs) ? raw.sourceRefs : []).map((ref) => ({ entityType: text(ref?.entityType), entityId: text(ref?.entityId), label: text(ref?.label) })).filter(({ entityType, entityId }) => entityType && entityId),
      purpose: text(raw.purpose),
      legalBasis: oneOf(LEGAL_BASES, raw.legalBasis),
      ...Object.fromEntries(['dataSubjects', 'dataCategories', 'recipientCategories', 'processors', 'softwareRefs', 'securityMeasures', 'reviewers'].map((key) => [key, listOf(raw[key])])),
      retentionPolicy: text(raw.retentionPolicy),
      transferOutsideEU: Boolean(raw.transferOutsideEU),
      transferDetails: text(raw.transferDetails),
      dpiaRequired: Boolean(raw.dpiaRequired),
      dpiaStatus: oneOf(DPIA, raw.dpiaStatus),
      ownerUserId: text(raw.ownerUserId),
      lastReviewedAt: Number(raw.lastReviewedAt) || 0,
      createdAt: Number(raw.createdAt) || 0,
      updatedAt: Number(raw.updatedAt) || 0,
      history: Array.isArray(raw.history) ? raw.history : [],
      ...Object.fromEntries(['createdBy', 'createdByName', 'sharingMode', 'sharedAt'].filter((key) => raw[key] !== undefined).map((key) => [key, raw[key]]))
    };
    return { ...activity, completenessScore: completenessOf(activity) };
  }

  /** Activité à enregistrer : les changements, et une ligne d'historique pour chacun. `entry` : `{ byUserId, byUserName, newId() }`. */
  function applyChanges(before, changes, { byUserId, byUserName, newId }) {
    const now = Date.now();
    const next = normalize({ ...before, ...changes, updatedAt: now });
    const line = (values) => ({ id: newId(), at: now, byUserId, byUserName, ...values });
    const lines = before.createdAt
      ? Object.keys(FIELDS).filter((field) => !isSame(before[field], next[field])).map((field) => line({ action: 'update', field, before: before[field] ?? '', after: next[field] }))
      : [line({ action: 'create' })];
    if (!before.createdAt) next.createdAt = now;
    if (next.status === 'validated' && before.status !== 'validated') next.lastReviewedAt = now;
    next.history = [...lines, ...next.history].slice(0, HISTORY_SIZE);
    return next;
  }

  /** Mots trouvés dans un texte déjà simplifié (sans accents ni majuscules), et ce qu'ils laissent supposer. */
  function findSignals(simplified) {
    const found = SIGNALS.map((signal) => ({ ...signal, word: signal.pattern.exec(simplified)?.[1] })).filter(({ word }) => word);
    const unique = (key) => [...new Set(found.map((signal) => signal[key]).filter(Boolean))];
    const dataCategories = unique('category');
    return {
      words: unique('word'), dataSubjects: unique('subject'), dataCategories,
      riskLevel: dataCategories.includes('Données sensibles') ? 'high' : dataCategories.includes('Données financières') ? 'medium' : 'low'
    };
  }

  const isSameRef = (a, b) => a.entityType === b.entityType && String(a.entityId) === String(b.entityId);
  const typeOfRef = ({ entityType }) => {
    const key = entityType.toLowerCase();
    if (key.startsWith('workflow')) return 'workflow';
    return ['project', 'task', 'document'].find((type) => key.includes(type)) || 'hybrid';
  };

  /** Valeur d'un champ en clair, pour l'historique, l'export et l'impression. */
  function describeValue(field, value) {
    const list = { status: STATUSES, riskLevel: RISKS, legalBasis: LEGAL_BASES, dpiaStatus: DPIA }[field];
    if (list) return value ? labelOf(list, value) : '';
    if (typeof value === 'boolean') return value ? 'Oui' : 'Non';
    if (field === 'sourceRefs') return (value || []).map(({ label, entityId }) => label || entityId).join(', ');
    return Array.isArray(value) ? value.join(', ') : String(value ?? '');
  }

  const OLD_ACTIONS = {
    create: 'créée', update: 'modifiée', validate: 'validée', archive: 'archivée', delete: 'supprimée', link_source: 'reliée à un élément',
    export_json: 'Registre exporté en JSON', export_csv: 'Registre exporté en CSV', print: 'Registre imprimé', RGPD_ASSESSMENT_RUN: 'Détection lancée'
  };
  const describeLine = ({ action, field, after }) => (field ? `${FIELDS[field] || field} : ${describeValue(field, after) || 'vide'}` : capitalize(OLD_ACTIONS[action] || action));

  /**
   * - `api` : `NexusAPI.rgpd` ; `sheet` : fiche commune ; `offerUndo(message, result, refresh)`, `notify` ;
   * - `loadSources()` : `[{ ref, title, text }]`, tout ce que l'application contient et qui peut être lié ; `openSource(ref)` ;
   * - `loadDismissed()`, `dismiss(ref)`, `restoreDismissed(ref)` : propositions écartées sur ce poste ;
   * - `loadLog()`, `log(action, details)` : journal de ce poste (exports, suppressions, anciennes versions) ;
   * - `getUserName(userId, name)`, `matchesQuery`, `simplify(text)`, `toCsv`, `download(content, name, type)`, `print(html)`, `loadArchive()` : contrôles d'avant, joints à l'export ;
   * - `onLinksChanged()` : les cartes « Fiche RGPD » des autres écrans sont à relire.
   */
  function createModule(opts) {
    const { api, sheet, escapeHtml } = opts;
    let tools = null;
    let section = null;
    let view = 'register';
    let sources = [];
    let findings = [];
    let log = [];

    const refresh = async () => {
      await Promise.all([sheet.refresh(), opts.isShown() ? tools.render(section) : null]);
      opts.onLinksChanged();
    };
    const offer = async (message, result) => {
      if (result?.ok) opts.offerUndo(message, result, refresh);
      await refresh();
      return result;
    };
    const list = async () => (await api.list()).map(normalize);
    const get = async (id) => (await list()).find((activity) => activity.id === id);
    const isArchived = ({ status }) => status === 'archived';
    const gauge = (activity) => `<span class="register-gauge"><span class="list-progress" role="img" aria-label="Complétude : ${activity.completenessScore} %"><i style="width:${activity.completenessScore}%"></i></span>${activity.completenessScore} %</span>`;
    const riskTag = ({ riskLevel }, prefix = '') => `<span class="flow-tag${{ high: ' is-bad', medium: ' is-warning' }[riskLevel] || ''}">${prefix}${labelOf(RISKS, riskLevel)}</span>`;
    const formatTime = (time) => new Date(time).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

    // --- Gestes, dans la liste comme dans la fiche ----------------------------------------------------------------------

    /** Valider une fiche incomplète reste possible, après une question. */
    async function setStatus(activity, status) {
      const missing = missingIn(activity);
      if (status === 'validated' && missing.length && !await global.TaskMDAUI.askConfirm(
        `Valider une fiche incomplète ?\nIl manque : ${missing.map(([, label]) => label.toLowerCase()).join(', ')}.`, { confirmLabel: 'Valider quand même' }
      )) return null;
      return api.update(activity.id, { status });
    }
    const changeStatus = async (activity, status) => {
      const result = await setStatus(activity, status);
      return result?.ok ? offer(`« ${activity.title} » : ${labelOf(STATUSES, status).toLowerCase()}`, result) : null;
    };

    async function duplicate(activity) {
      const { id, status, sourceRefs, history, createdAt, createdBy, createdByName, sharedAt, sharingMode, ...content } = activity;
      const created = await offer('Activité dupliquée', await api.create({ ...content, title: `${activity.title} (copie)`, sourceRefs: [] }));
      if (created?.ok) await sheet.open('activity', created.id);
    }

    async function remove(activity) {
      const shown = sheet.getShown();
      const removed = await api.removeLater(activity.id);
      if (removed.ok && shown?.id === activity.id) await sheet.close();
      return offer('Activité supprimée', removed);
    }

    const actionsOf = (activity) => [
      !isArchived(activity) && activity.status !== 'validated' && ['check_circle', 'Valider', () => changeStatus(activity, 'validated')],
      ['content_copy', 'Dupliquer', () => duplicate(activity)],
      activity.sharingMode === 'private' && ['group', 'Partager avec l’équipe', async () => offer('Activité partagée avec l’équipe', await api.update(activity.id, { sharingMode: 'shared' }))],
      isArchived(activity) ? ['unarchive', 'Désarchiver', () => changeStatus(activity, 'draft')] : ['archive', 'Archiver', () => changeStatus(activity, 'archived')],
      null,
      ['delete', 'Supprimer', () => remove(activity), true]
    ].filter((action) => action !== false);

    // --- Détection : ce que l'application contient et qui n'est ni au registre, ni écarté ---------------------------------

    async function detect(activities) {
      const [found, dismissed] = await Promise.all([opts.loadSources(), opts.loadDismissed()]);
      const known = [...dismissed, ...activities.flatMap(({ sourceRefs }) => sourceRefs)];
      sources = found;
      findings = found.filter(({ ref }) => !known.some((other) => isSameRef(other, ref)))
        .map((source) => {
          const signals = findSignals(opts.simplify(source.text));
          // Le mot tel qu'il est écrit, avec ses accents.
          const written = signals.words.length ? source.text.toLowerCase().match(/[\p{L}\d]+/gu) || [] : [];
          return { ...source, ...signals, words: signals.words.map((word) => written.find((item) => opts.simplify(item) === word) || word) };
        }).filter(({ words }) => words.length);
      section.views[1][2] = findings.length ? `Détection (${findings.length})` : 'Détection';
    }

    async function keep(finding) {
      const { ref, title, dataSubjects, dataCategories, riskLevel } = finding;
      const isHigh = riskLevel === 'high';
      return offer('Brouillon ajouté au registre', await api.create({
        title, sourceType: typeOfRef(ref), sourceRefs: [ref], dataSubjects, dataCategories, riskLevel, dpiaRequired: isHigh, dpiaStatus: isHigh ? 'to_assess' : 'not_required'
      }));
    }

    async function dismiss({ ref }) {
      await opts.dismiss(ref);
      await offer('Élément écarté : il ne sera plus proposé', { ok: true, undo: async () => { await opts.restoreDismissed(ref); return { ok: true }; } });
    }

    // --- Export et impression --------------------------------------------------------------------------------------------

    const COLUMNS = [
      ['id', ({ id }) => id], ['titre', ({ title }) => title], ['statut', ({ status }) => describeValue('status', status)], ['source', ({ sourceRefs }) => describeValue('sourceRefs', sourceRefs)],
      ['finalite', ({ purpose }) => purpose], ['base_legale', ({ legalBasis }) => describeValue('legalBasis', legalBasis)], ['personnes', ({ dataSubjects }) => dataSubjects.join(' | ')],
      ['donnees', ({ dataCategories }) => dataCategories.join(' | ')], ['destinataires', ({ recipientCategories }) => recipientCategories.join(' | ')], ['sous_traitants', ({ processors }) => processors.join(' | ')],
      ['conservation', ({ retentionPolicy }) => retentionPolicy], ['securite', ({ securityMeasures }) => securityMeasures.join(' | ')], ['transfert_hors_ue', ({ transferOutsideEU }) => (transferOutsideEU ? 'Oui' : 'Non')],
      ['detail_transfert', ({ transferDetails }) => transferDetails], ['risque', ({ riskLevel }) => describeValue('riskLevel', riskLevel)], ['score_completude', ({ completenessScore }) => completenessScore],
      ['aipd_requise', ({ dpiaRequired }) => (dpiaRequired ? 'Oui' : 'Non')], ['aipd_statut', ({ dpiaRequired, dpiaStatus }) => (dpiaRequired ? describeValue('dpiaStatus', dpiaStatus) : '')], ['maj', ({ updatedAt }) => (updatedAt ? new Date(updatedAt).toLocaleString('fr-FR') : '')]
    ];

    async function exportCsv() {
      const rows = (await list()).map((activity) => Object.fromEntries(COLUMNS.map(([key, read]) => [key, read(activity)])));
      opts.download(opts.toCsv(rows, COLUMNS.map(([key]) => key)), 'csv', 'text/csv;charset=utf-8');
      await opts.log('export_csv');
      opts.notify('Registre exporté en CSV');
    }

    async function exportJson() {
      const activities = await list();
      const links = activities.flatMap(({ id, sourceRefs }) => sourceRefs.map(({ entityType, entityId }) => ({ activityId: id, entityType, entityId, linkType: 'derived_from' })));
      const payload = { meta: { exportedAt: new Date().toISOString(), exportedBy: opts.getMyName() }, activities, links, ...await opts.loadArchive() };
      opts.download(JSON.stringify(payload, null, 2), 'json', 'application/json;charset=utf-8');
      await opts.log('export_json');
      opts.notify('Registre exporté en JSON');
    }

    async function print() {
      const activities = (await list()).filter((activity) => !isArchived(activity)).sort((a, b) => tools.byName(a.title, b.title));
      const line = (label, value) => (value ? `<tr><th>${label}</th><td>${escapeHtml(value)}</td></tr>` : '');
      const sheets = activities.map((activity) => {
        const missing = missingIn(activity).map(([, label]) => label.toLowerCase()).join(', ');
        const fields = Object.entries(FIELDS).filter(([field]) => field !== 'title' && !(field === 'transferDetails' && !activity.transferOutsideEU) && !(field === 'dpiaStatus' && !activity.dpiaRequired));
        return `<article><h2>${escapeHtml(activity.title)}</h2><table>${fields.map(([field, label]) => line(label, describeValue(field, activity[field]))).join('')}${line('Il manque', missing)}</table></article>`;
      }).join('');
      if (!opts.print({ title: 'Registre RGPD', style: 'article{break-inside:avoid;margin-bottom:18px}h2{margin:0 0 6px;font-size:15px}th{width:32%;color:#475569;font-weight:600}', body: sheets || '<p>Aucune activité.</p>' })) return;
      await opts.log('print');
    }

    // --- Rubrique ---------------------------------------------------------------------------------------------------------

    const isRegister = () => view === 'register';

    function createSection(sharedTools) {
      tools = sharedTools;
      section = {
        key: 'rgpd', root: 'global-rgpd-section', content: 'rgpd-list', word: 'activité', suffix: 'e', title: 'RGPD', create: 'Nouvelle activité', search: 'Rechercher dans le registre',
        views: [['register', 'menu_book', 'Registre'], ['findings', 'travel_explore', 'Détection'], ['journal', 'history', 'Journal']],
        viewId: (name) => `rgpd-view-${name}`,
        getView: () => view,
        setView(name) {
          view = name;
          section.quick.clear();
          section.choices = {};
          tools.draw(section);
        },
        sort: 'name',
        sorts: {
          name: ['Nom', (a, b) => tools.byName(a.title, b.title)],
          complete: ['Moins complètes', (a, b) => a.completenessScore - b.completenessScore || tools.byName(a.title, b.title)],
          risk: ['Risque', (a, b) => ['high', 'medium', 'low'].indexOf(a.riskLevel) - ['high', 'medium', 'low'].indexOf(b.riskLevel) || tools.byName(a.title, b.title)],
          recent: ['Dernière modification', (a, b) => b.updatedAt - a.updatedAt]
        },
        showsSort: isRegister,
        showsTools: () => findings.length > 0 || log.length > 0,
        drawsEmpty: () => !isRegister(),
        statuses: STATUSES,
        idOf: ({ id }) => id,
        nameOf: ({ title }) => title,
        texts: (activity) => [activity.title, ...Object.keys(FIELDS).map((field) => describeValue(field, activity[field]))],
        quickFilters: () => (isRegister() ? [
          ['missing', 'À compléter', (activity) => missingIn(activity).length > 0],
          ['validate', 'À valider', ({ status }) => status === 'to_validate'],
          ['high', 'Risque élevé', ({ riskLevel }) => riskLevel === 'high']
        ].map(([key, label, test]) => [key, `${label} (${section.items.filter(test).length})`, test]) : []),
        filters: () => (isRegister() ? [
          ['status', 'Statut', STATUSES.filter(([key]) => key !== 'archived'), ({ status }, value) => status === value],
          ['risk', 'Risque', RISKS, ({ riskLevel }, value) => riskLevel === value]
        ] : []),
        summarize: (items) => (items.length ? `${countOf(items.length, 'activité')}, complétude moyenne ${Math.round(items.reduce((sum, item) => sum + item.completenessScore, 0) / items.length)} %` : 'Registre vide'),
        emptyTitle: 'Votre registre est vide',
        emptyText: 'Partez d’un modèle, ou laissez NEXUS chercher les données personnelles dans vos projets, tâches, documents et processus.',
        emptyButton: 'Nouvelle activité',
        sharedKind: 'activity',
        async load() {
          const activities = await list();
          [log] = await Promise.all([opts.loadLog(), detect(activities)]);
          return activities;
        },
        isArchived,
        describeArchive: ({ updatedAt, purpose }) => `Modifiée le ${new Date(updatedAt).toLocaleDateString('fr-FR')}${purpose ? `, ${purpose}` : ''}`,
        canRestore: () => true,
        restore: (activity) => changeStatus(activity, 'draft'),
        canDelete: () => true,
        remove,
        render: (items) => ({ register: renderRegister, findings: renderFindings, journal: renderJournal })[view](items),
        open: ({ id }) => sheet.open('activity', id),
        startNew: () => sheet.compose('activity'),
        setStatus: changeStatus,
        itemActions: (activity) => [['open_in_full', 'Ouvrir', () => sheet.open('activity', activity.id)], ...actionsOf(activity)],
        pageActions: () => [
          ['print', 'Imprimer le registre', print], ['table_view', 'Exporter en CSV', exportCsv], ['data_object', 'Exporter en JSON', exportJson], null, ['help', 'Aide', opts.openHelp]
        ],
        actions: {
          keep: (_, button) => { void keep(findings[Number(button.dataset.index)]); },
          dismiss: (_, button) => { void dismiss(findings[Number(button.dataset.index)]); },
          'open-activity': (_, button) => { void sheet.open('activity', button.dataset.value); },
          async detect() {
            const known = findings.length;
            view = 'findings';
            await tools.render(section);
            opts.notify(findings.length > known ? `${countOf(findings.length, 'élément')} à examiner` : 'Aucun nouvel élément');
          }
        }
      };
      return section;
    }

    function renderRegister(items) {
      const count = findings.length;
      const invite = count ? `<section class="panel home-block list-unsent">${icon('travel_explore')}<p><strong>${countOf(count, 'élément')} de NEXUS ${count > 1 ? 'semblent' : 'semble'} contenir des données personnelles.</strong></p>${tools.textButton('Examiner', 'data-act="view" data-view="findings"')}</section>` : '';
      const { html, more } = tools.renderLimited(section, items, 'register', 50, renderActivity);
      return `${invite}<section class="panel home-block"><div class="register-row is-titles"><span>Activité</span><span>Statut</span><span class="is-wide">Risque</span><span class="is-wide">Complétude</span><span class="is-wide">Modifiée</span><span></span></div>${html}</section>${more}`;
    }

    function renderActivity(activity) {
      const id = escapeHtml(activity.id);
      const name = escapeHtml(activity.title);
      const missing = missingIn(activity).map(([, label]) => label.toLowerCase());
      const others = missing.length - 2;
      const details = missing.length
        ? `<span class="is-late">${icon('warning')} Il manque : ${missing.slice(0, 2).join(', ')}${others > 0 ? ` et ${countOf(others, 'autre')}` : ''}</span>` : escapeHtml(activity.purpose);
      return `<article class="register-row" data-item="${id}"><div class="project-task-main"><button type="button" class="project-task-title" data-act="open" data-focus="open:${id}" data-action-utility="excluded">${name}</button>
        <p class="list-details">${details}${activity.sharingMode === 'private' ? `<span>${icon('lock')} Pour moi</span>` : ''}</p></div>
        ${tools.statusHtml(section, activity, activity.status, name, false)}<span class="is-wide">${riskTag(activity)}</span><span class="is-wide">${gauge(activity)}</span>
        <span class="is-wide">${activity.updatedAt ? new Date(activity.updatedAt).toLocaleDateString('fr-FR') : ''}</span>${tools.menuButtonHtml(section, 'item-menu', activity.id, name)}</article>`;
    }

    function renderFindings() {
      const query = tools.readQuery(section);
      const rows = findings.map((finding, index) => ({ ...finding, index })).filter(({ title, words }) => opts.matchesQuery([title, ...words], query));
      const { html, more } = tools.renderLimited(section, rows, 'findings', 50, (finding) => `<li class="register-finding">${icon(REF_ICONS[typeOfRef(finding.ref)] || 'link')}
        <div class="project-task-main"><strong>${escapeHtml(finding.title)}</strong><p class="list-details">${escapeHtml(finding.ref.label.split(/ ?: /)[0])}. Mots trouvés : ${escapeHtml(finding.words.join(', '))}</p></div>
        ${finding.riskLevel === 'high' ? riskTag(finding, 'Risque ').replace('Élevé', 'élevé') : ''}
        ${tools.textButton('Ajouter au registre', `data-act="keep" data-index="${finding.index}"`)}${tools.textButton('Non concerné', `data-act="dismiss" data-index="${finding.index}"`)}</li>`);
      return `<section class="panel home-block"><div class="home-block-head"><h2>Données personnelles repérées</h2>${tools.textButton('Chercher à nouveau', 'data-act="detect" data-focus="detect"')}</div>
        <p class="list-details">NEXUS cherche des mots comme « adresse », « naissance » ou « santé » dans les projets, tâches, documents et processus. Rien n’entre au registre sans votre accord.</p>
        ${html ? `<ul>${html}</ul>${more}` : `<p class="project-empty">${findings.length ? 'Aucun élément ne correspond.' : 'Tout a été examiné.'}</p>`}</section>`;
    }

    /** Historiques du registre, et ce que ce poste seul a noté : exports, suppressions, changements d'avant le partage. */
    function renderJournal() {
      const activities = [...section.items, ...section.archived];
      const titles = new Map(activities.map(({ id, title }) => [id, title]));
      const query = tools.readQuery(section);
      const lines = [
        ...activities.flatMap(({ id, history }) => history.map((line) => ({ ...line, activityId: id }))),
        ...log.map((row) => ({ id: row.id, at: row.createdAt, byUserId: row.byUserId, byUserName: row.byUserName, action: row.action, activityId: row.activityId, name: row.details?.title }))
      ].map((line) => ({ ...line, who: opts.getUserName(line.byUserId, line.byUserName), what: describeLine(line) }))
        .filter((line) => opts.matchesQuery([titles.get(line.activityId), line.name, line.who, line.what], query)).sort((a, b) => b.at - a.at);
      if (!lines.length) return '<section class="panel home-block project-empty">Aucun changement.</section>';
      let day = '';
      const { html, more } = tools.renderLimited(section, lines, 'journal', 100, (line) => {
        const label = capitalize(new Date(line.at).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
        const title = titles.get(line.activityId);
        const head = label === day ? '' : `<li class="register-day"><h3>${label}</h3></li>`;
        day = label;
        const target = title ? tools.textButton(escapeHtml(title), `data-act="open-activity" data-value="${escapeHtml(line.activityId)}"`) : line.activityId ? escapeHtml(line.name || 'Activité supprimée') : 'Registre';
        return `${head}<li><time>${formatTime(line.at)}</time><div>${target}<p class="list-details">${escapeHtml(`${line.who || 'Un membre'}, ${line.what}`)}</p></div></li>`;
      });
      return `<section class="panel home-block"><ul class="register-journal">${html}</ul>${more}</section>`;
    }

    // --- Fiche --------------------------------------------------------------------------------------------------------------

    const labelOfSource = ({ ref }) => ref.label;

    function renderSheet(activity, ui) {
      const words = (key) => ui.words(key, FIELDS[key], SUGGESTIONS[key]);
      const missing = missingIn(activity);
      const head = ui.isNew()
        ? ui.block('', ui.field('template', 'Partir de', `<select class="project-input" id="side-template" data-input="template">${tools.optionsHtml([['', 'Une fiche vide'], ...TEMPLATES.map(([name], index) => [String(index), `Modèle ${name}`])], activity.template || '')}</select>`))
        : ui.block(missing.length ? `Il manque ${countOf(missing.length, 'élément')}` : 'Fiche complète', `
          ${missing.length ? `<div class="sheet-additions">${missing.map(([key, label]) => `<button type="button" class="project-chip" data-act="fill" data-value="${key}" data-action-utility="excluded">${icon('add')}${label}</button>`).join('')}</div>` : ''}
          <div class="side-pair">${ui.choice('status', 'Statut', STATUSES)}${ui.choice('riskLevel', 'Risque', RISKS)}</div>
          ${['draft', 'to_validate'].includes(activity.status) ? '<button type="button" class="btn-primary project-main-btn" data-act="validate" data-action-utility="excluded">Valider l’activité</button>' : ''}`, gauge(activity));
      return `${head}
        ${ui.block('Traitement', `${ui.area('purpose', FIELDS.purpose, 'À quoi servent ces données ?')}${ui.choice('legalBasis', FIELDS.legalBasis, LEGAL_BASES)}${words('dataSubjects')}${words('dataCategories')}${words('recipientCategories')}${words('processors')}`)}
        ${ui.block('Protection', `${ui.text('retentionPolicy', FIELDS.retentionPolicy, { hint: 'Ex : 5 ans après la clôture' })}${words('securityMeasures')}
          ${ui.toggle('transferOutsideEU', FIELDS.transferOutsideEU)}${activity.transferOutsideEU ? ui.text('transferDetails', FIELDS.transferDetails, { hint: 'Pays, garanties' }) : ''}
          ${ui.toggle('dpiaRequired', FIELDS.dpiaRequired, 'Analyse d’impact, pour un traitement à risque élevé')}${activity.dpiaRequired ? ui.choice('dpiaStatus', FIELDS.dpiaStatus, DPIA) : ''}`)}
        ${ui.isNew() ? '' : renderLinks(activity, ui) + renderHistory(activity, ui)}`;
    }

    function renderLinks({ sourceRefs }, ui) {
      const rows = sourceRefs.map((ref, index) => `<li>${icon(REF_ICONS[typeOfRef(ref)] || 'link')}<div class="project-task-main">${ui.textButton(escapeHtml(ref.label || 'Élément lié'), `data-act="open-source" data-index="${index}"`)}</div>
        ${ui.iconButton('close', `Détacher ${ref.label}`, `data-act="unlink" data-index="${index}"`)}</li>`).join('');
      const choices = sources.filter(({ ref }) => !sourceRefs.some((other) => isSameRef(other, ref))).map(labelOfSource);
      return ui.block('Liée à', `${rows ? `<ul class="side-rows">${rows}</ul>` : ''}<input class="project-input" id="side-source" data-input="source" list="side-source-list" placeholder="Lier un projet, une tâche, un logiciel…" aria-label="Lier un élément" autocomplete="off">${ui.datalist('source', choices)}`);
    }

    function renderHistory(activity, ui) {
      const rows = activity.history.map((line, index) => `<li><div class="project-task-main"><p>${escapeHtml(describeLine(line))}</p><p class="list-details">${escapeHtml(`${opts.getUserName(line.byUserId, line.byUserName) || 'Un membre'}, le ${new Date(line.at).toLocaleDateString('fr-FR')} à ${formatTime(line.at)}`)}</p></div>
        ${line.field && line.field !== 'title' && !isSame(activity[line.field], line.before) ? ui.textButton('Rétablir', `data-act="revert" data-index="${index}" title="Remettre : ${escapeHtml(describeValue(line.field, line.before) || 'vide')}"`) : ''}</li>`).join('');
      return `<section class="home-block">${ui.folded('history', `Historique (${activity.history.length})`, `<ul class="side-rows">${rows}</ul>`)}</section>`;
    }

    sheet.addTypes({
      activity: {
        label: 'Activité RGPD', newLabel: 'Nouvelle activité', placeholder: 'Nom de l’activité', nameKey: 'title', createdMessage: 'Activité créée',
        nameOf: ({ title }) => title,
        blank: () => ({ ...normalize({ id: 'nouvelle' }), id: undefined, title: '' }),
        async load(id) {
          const [activity, found] = await Promise.all([get(id), sources.length ? sources : opts.loadSources()]);
          sources = found;
          return activity;
        },
        render: renderSheet,
        menu: actionsOf,
        async save(id, changes, activity) {
          const result = changes.status ? await setStatus(activity, changes.status) : await api.update(id, changes);
          if (opts.isShown()) void tools.render(section);
          if (changes.sourceRefs) opts.onLinksChanged();
          return result;
        },
        async create({ template, ...activity }) {
          const created = await api.create(activity);
          if (opts.isShown()) void tools.render(section);
          return created;
        },
        actions: {
          fill: (_, button) => {
            const field = document.getElementById(`side-${button.dataset.value}`);
            field.scrollIntoView({ block: 'center' });
            field.focus({ preventScroll: true });
          },
          validate: (activity) => void changeStatus(activity, 'validated'),
          'open-source': ({ sourceRefs }, button) => void opts.openSource(sourceRefs[Number(button.dataset.index)]),
          unlink: ({ id, sourceRefs }, button) => void sheet.track(api.update(id, { sourceRefs: sourceRefs.filter((_, index) => index !== Number(button.dataset.index)) }), 'Élément détaché').then(refresh),
          revert: ({ id, history }, button) => {
            const { field, before } = history[Number(button.dataset.index)];
            void sheet.track(api.update(id, { [field]: before }), `${FIELDS[field]} : ancienne valeur rétablie`).then(refresh);
          }
        },
        inputs: {
          template(draft, { value }) {
            const [, legalBasis, dataSubjects, dataCategories] = TEMPLATES[value] || [null, '', [], []];
            Object.assign(draft, { template: value, legalBasis, dataSubjects, dataCategories });
            void sheet.refresh();
          },
          source({ id, sourceRefs }, field) {
            const source = sources.find((candidate) => labelOfSource(candidate) === field.value);
            if (!source) return;
            field.value = '';
            void sheet.track(api.update(id, { sourceRefs: [...sourceRefs, source.ref] }), 'Élément lié').then(refresh);
          }
        }
      }
    });

    // --- Fiche RGPD d'un projet, d'une tâche ou d'un élément de Workflow ----------------------------------------------------

    const findByRef = async (ref) => (await list()).filter(({ sourceRefs }) => sourceRefs.some((other) => isSameRef(other, ref))).sort((a, b) => b.updatedAt - a.updatedAt)[0] || null;

    async function createFor(ref) {
      if (await findByRef(ref)) return refresh();
      return offer('Fiche RGPD créée, en brouillon', await api.create({ title: ref.label.replace(/^[^:]+ ?: ?/, ''), sourceType: typeOfRef(ref), sourceRefs: [ref] }));
    }

    async function linkTo(ref) {
      const activities = (await list()).sort((a, b) => tools.byName(a.title, b.title));
      if (!activities.length) return createFor(ref);
      const answer = await global.TaskMDAUI.ask({
        title: 'Lier une fiche RGPD', text: `À relier à : ${ref.label}`, confirmLabel: 'Lier',
        fields: [{ name: 'activityId', label: 'Fiche', type: 'select', value: activities[0].id, options: activities.map(({ id, title }) => ({ value: id, label: title })) }]
      });
      if (!answer) return null;
      const { id, sourceRefs } = activities.find((activity) => activity.id === answer.activityId);
      return offer('Fiche RGPD liée', await api.update(id, { sourceRefs: [...sourceRefs, ref] }));
    }

    /** Boutons `data-rgpd-context-action` des autres écrans. */
    function bindDom() {
      document.addEventListener('click', ({ target }) => {
        const button = target.closest?.('[data-rgpd-context-action]');
        if (!button) return;
        const { rgpdContextAction, rgpdActivityId, rgpdSourceType, rgpdSourceId, rgpdSourceLabel } = button.dataset;
        if (rgpdContextAction === 'open') void sheet.open('activity', rgpdActivityId);
        else void (rgpdContextAction === 'generate' ? createFor : linkTo)({ entityType: rgpdSourceType, entityId: rgpdSourceId, label: rgpdSourceLabel });
      });
    }

    /** La même carte que dans la fiche d'une tâche, pour un projet. */
    function renderCard(ref, activity) {
      const source = `data-rgpd-source-type="${ref.entityType}" data-rgpd-source-id="${escapeHtml(ref.entityId)}" data-rgpd-source-label="${escapeHtml(ref.label)}"`;
      const content = activity
        ? `<button type="button" class="home-link" data-rgpd-context-action="open" data-rgpd-activity-id="${escapeHtml(activity.id)}" data-action-utility="excluded">${escapeHtml(activity.title)}</button><p class="list-details">${labelOf(STATUSES, activity.status)}, risque ${labelOf(RISKS, activity.riskLevel).toLowerCase()}, complétude ${activity.completenessScore} %</p>`
        : `<div class="task-sheet-links">${tools.textButton('Créer la fiche', `data-rgpd-context-action="generate" ${source}`)}${tools.textButton('Lier une fiche existante', `data-rgpd-context-action="link" ${source}`)}</div>`;
      return `<section class="panel home-block"><div class="home-block-head"><h2>Fiche RGPD</h2></div>${content}</section>`;
    }

    return { createSection, bindDom, findByRef, renderCard };
  }

  global.TaskMDARgpd = { createModule, normalize, applyChanges, findSignals, missingIn };
}(window));
