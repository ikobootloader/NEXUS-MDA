/**
 * État du SI : la version en place et la prochaine de chaque logiciel, par environnement. La rubrique s'ajoute à `taskmda-lists.js`,
 * les fiches Logiciel et Version à `taskmda-side-sheet.js`. Logiciels et versions sont ceux du Workflow (`NexusAPI.workflow`).
 * Deux présentations, « Évolutions métier » et « À trier », viennent de `taskmda-evolutions.js`.
 */
(function (global) {
  'use strict';

  const { countOf, icon, describeDate, capitalize } = global.TaskMDAProjectScreen;
  const ENVIRONMENTS = [['production', 'Production', 'verified'], ['recette', 'Recette', 'fact_check'], ['test', 'Test', 'science']];
  const UPCOMING_DAYS = 30;
  const DOCS_THEME = 'État du SI';
  const SAFE_URL = /^https?:\/\/[^\s"'<>]+$/i;

  const envOf = ({ environment }) => (ENVIRONMENTS.some(([key]) => key === environment) ? environment : '');
  const envLabel = (env) => ENVIRONMENTS.find(([key]) => key === env)?.[1] || 'Environnement non précisé';
  const inEnv = (env) => `en ${envLabel(env).toLowerCase()}`;
  const listOf = (value) => (Array.isArray(value) ? value : []);
  const newestFirst = (a, b) => b.date.localeCompare(a.date) || Number(b.updatedAt || 0) - Number(a.updatedAt || 0);

  /**
   * Un logiciel par nom : fiches du Workflow, et noms que seules des versions ou des tâches portent encore. Un ancien nom mène au nom actuel.
   * La version en place est la plus récente déjà datée, ou à défaut une version sans date.
   */
  function buildModel({ software, versions, tasks = [], today, horizon, simplify }) {
    const keyOf = (name) => simplify(name || '').trim();
    const names = new Set(software.map(({ name }) => keyOf(name)));
    const aliases = new Map(software.flatMap((item) => listOf(item.metadata?.aliases).map(keyOf).filter((key) => key && !names.has(key)).map((key) => [key, item.name])));
    const rows = new Map();
    const rowOf = (rawName) => {
      const name = String(aliases.get(keyOf(rawName)) || rawName || '').trim();
      const key = keyOf(name);
      if (!key) return null;
      if (!rows.has(key)) rows.set(key, { key, name, category: '', record: null, versions: [], tasks: [] });
      return rows.get(key);
    };
    software.forEach((record) => {
      const row = rowOf(record.name);
      if (row && !row.record) Object.assign(row, { record, category: record.category || '' });
    });
    versions.filter(({ version }) => String(version || '').trim()).forEach((entry) => rowOf(entry.softwareName)?.versions.push({ ...entry, date: entry.effectiveDate || '' }));
    tasks.forEach((task) => rowOf(task.softwareName)?.tasks.push(task));
    return [...rows.values()].map((row) => {
      row.versions.sort(newestFirst);
      const envs = Object.fromEntries(ENVIRONMENTS.map(([env]) => {
        const list = row.versions.filter((entry) => envOf(entry) === env);
        return [env, { current: list.find(({ date }) => date <= today) || null, next: list.filter(({ date }) => date > today).at(-1) || null }];
      }));
      const released = new Set(row.versions.filter((entry) => envOf(entry) === 'production' && entry.date <= today).map(({ version }) => version));
      const { next } = envs.production;
      return {
        ...row, envs,
        inValidation: ['recette', 'test'].some((env) => envs[env].current && !released.has(envs[env].current.version)),
        comingSoon: next && next.date <= horizon ? next : null
      };
    });
  }

  /** Fiche Workflow d'un logiciel. L'identifiant vient du nom : deux postes qui la créent produisent la même. */
  const MODEL_STORES = ['workflowSoftware', 'softwareVersions', 'workflowEvolutions', 'workflowAgents', 'workflowProcedures', 'workflowServices', 'workflowGroups'];
  const NEWS_STORES = ['workflowEvolutions', 'workflowAgents']; // les agents disent qui peut trier

  function buildSoftware(name, key) {
    const hexKey = Array.from(new TextEncoder().encode(key), (byte) => byte.toString(16).padStart(2, '0')).join('');
    const now = Date.now();
    return { id: `wf-software-auto-${hexKey}`, name, description: '', category: 'Métier', linkedTaskIds: [], linkedProcedureIds: [], documentationLinks: [], metadata: { createdFrom: 'software-version' }, createdAt: now, updatedAt: now };
  }

  /**
   * - `api` : `NexusAPI.workflow` ; `tasksApi`, `loadTasks()` : tâches ouvertes qui citent un logiciel ; `openTask(task)` ;
   * - `prepare()` : rattrapages du poste avant la lecture ; `getFlow()` : règles du Workflow (renommer un logiciel) ;
   * - `sheet` : fiche commune ; `offerUndo(message, result, refresh)`, `notify`, `print(page)`, `isShown()`, `refreshFeed()` ;
   * - `postsApi`, `openProcedure(id)` : pour les évolutions métier (`taskmda-evolutions.js`) ;
   * - `listDocuments()`, `addFiles(inputId, theme)` : `{ ids, discard() }` ou `null` ; `openDocument(id)`, `openWorkflow()`, `openHelp()`.
   */
  function createModule(opts) {
    const { api, sheet, escapeHtml, toYmd } = opts;
    let tools = null;
    let section = null;
    let view = 'environments';
    let rows = [];
    let documents = new Map();

    const today = () => toYmd(new Date());
    const inDays = (days) => { const date = new Date(); date.setDate(date.getDate() + days); return toYmd(date); };
    const formatDay = (ymd) => { const time = opts.parseYmd(ymd)?.getTime() ?? NaN; return describeDate(ymd.split('-').reverse().join('/'), time); };
    const canEdit = () => api.canEdit();
    const findRow = (key) => rows.find((row) => row.key === key);
    const findVersion = (id) => {
      const row = rows.find(({ versions }) => versions.some(({ softwareId }) => softwareId === id));
      return row && { ...row.versions.find(({ softwareId }) => softwareId === id), row };
    };

    async function load() {
      await opts.prepare();
      const [tasks, docs] = await Promise.all([opts.loadTasks(), opts.listDocuments(), api.load(MODEL_STORES)]);
      documents = new Map(docs.map((doc) => [doc.id, doc]));
      rows = buildModel({ software: api.list('workflowSoftware'), versions: api.list('softwareVersions'), tasks, today: today(), horizon: inDays(UPCOMING_DAYS), simplify: opts.simplify });
      evolutions.update();
      return rows;
    }

    const refresh = async () => {
      if (opts.isShown()) await tools.render(section);
      else await opts.refreshFeed(); // un relevé ou une annonce y publie
      await sheet.refresh();
    };
    async function offer(message, saving) {
      const result = await saving;
      if (result?.ok && result.undo) opts.offerUndo(message, result, refresh);
      await refresh();
      return result;
    }

    const loadIfNeeded = async (find) => {
      if (!opts.isShown() || !rows.length || !find()) await load();
      return find();
    };
    const evolutions = global.TaskMDAEvolutions.createModule({ ...opts, getRows: () => rows, envOf, envLabel, loadIfNeeded, offer, refresh });

    // --- Gestes ---------------------------------------------------------------------------------------------------------

    /** `change(entry)` renvoie la version modifiée. */
    const editVersion = (id, change) => api.run((tx) => tx.put('softwareVersions', { ...change(tx.get('softwareVersions', id)), updatedBy: opts.getMyId() }));

    /** Une version d'un logiciel encore inconnu crée aussi sa fiche dans Workflow. */
    function addVersion({ softwareName, version, environment, effectiveDate, notes }) {
      const name = softwareName.trim();
      const key = opts.simplify(name).trim();
      const row = findRow(key);
      const id = opts.uuid();
      return api.run((tx) => {
        if (!row?.record) tx.put('workflowSoftware', buildSoftware(row?.name || name, key));
        tx.put('softwareVersions', { softwareId: id, softwareName: row?.name || name, version, notes, environment, effectiveDate, docIds: [], links: [], workNotes: [], createdAt: Date.now(), updatedBy: opts.getMyId() });
      }).then((result) => ({ ...result, id }));
    }

    /** La version est aussi inscrite dans l'autre environnement, à la date du jour ; l'historique garde les deux. */
    function passVersion({ version, notes, row }, env) {
      if (row.versions.some((entry) => envOf(entry) === env && entry.version === version)) {
        opts.notify(`${version} est déjà ${inEnv(env)}`);
        return undefined;
      }
      return offer(`${row.name} ${version} passe ${inEnv(env)}`, addVersion({ softwareName: row.name, version, notes: notes || '', environment: env, effectiveDate: today() }));
    }

    async function removeVersion({ softwareId, docIds }) {
      const { id } = sheet.getShown() || {};
      if (id === softwareId) await sheet.close();
      return offer(listOf(docIds).length ? 'Version supprimée. Ses fichiers restent dans Documents.' : 'Version supprimée', api.run((tx) => tx.remove('softwareVersions', softwareId)));
    }

    const composeVersion = (values = {}) => sheet.compose('version', values);

    const versionActions = (entry) => (canEdit() ? [
      ...ENVIRONMENTS.filter(([env]) => env !== envOf(entry)).map(([env,, symbol]) => [symbol, `Passer ${inEnv(env)}`, () => passVersion(entry, env)]),
      null, ['delete', 'Supprimer', () => removeVersion(entry), true]
    ] : []);

    async function exportPdf() {
      const all = [...await load()].sort((a, b) => tools.byName(a.name, b.name));
      const cell = ({ envs }, env) => {
        const { current, next } = envs[env];
        return `<td>${current ? `<strong>${escapeHtml(current.version)}</strong><br><small>${current.date ? `depuis le ${current.date.split('-').reverse().join('/')}` : 'date non précisée'}</small>` : '—'}${next ? `<div class="next">À venir : ${escapeHtml(next.version)} le ${next.date.split('-').reverse().join('/')}</div>` : ''}</td>`;
      };
      const lines = all.map((row) => `<tr><td><strong>${escapeHtml(row.name)}</strong>${row.category ? `<br><small>${escapeHtml(row.category)}</small>` : ''}${row.inValidation ? '<div class="flag">Évolution en validation</div>' : ''}
        ${row.tasks.length ? `<ul>${row.tasks.map((task) => `<li>${escapeHtml(task.title || 'Tâche')}</li>`).join('')}</ul>` : ''}</td>${ENVIRONMENTS.map(([env]) => cell(row, env)).join('')}</tr>`).join('');
      opts.print({
        title: 'État du SI', isLandscape: true,
        style: 'thead{display:table-header-group}tr{break-inside:avoid}th{background:#f1f5f9}td{width:22%}td:first-child{width:34%}small{color:#64748b}.next{margin-top:4px;color:#6d28d9;font-weight:600}.flag{margin-top:4px;color:#92400e;font-weight:600}ul{margin:4px 0 0;padding-left:16px}',
        body: `<p>${describeAll(all)}</p><table><thead><tr><th>Logiciel</th>${ENVIRONMENTS.map(([, label]) => `<th>${label}</th>`).join('')}</tr></thead><tbody>${lines}</tbody></table>`
      });
    }

    const describeAll = (items) => `${countOf(items.length, 'logiciel')}, ${items.filter(({ envs }) => envs.production.current).length} en production`;

    // --- Rubrique ---------------------------------------------------------------------------------------------------------

    function createSection(sharedTools) {
      tools = sharedTools;
      const byName = (a, b) => tools.byName(a.name, b.name);
      const nextDate = ({ envs }) => envs.production.next?.date || '9999';
      // Présentations des logiciels ; celles des évolutions remplacent ces réponses par les leurs.
      const software = {
        title: 'État du SI', word: 'logiciel', suffix: '', create: 'Nouvelle version', search: 'Rechercher un logiciel, une version',
        sort: 'name',
        sorts: {
          name: ['Nom', byName],
          next: ['Prochaine mise en production', (a, b) => nextDate(a).localeCompare(nextDate(b)) || byName(a, b)],
          category: ['Catégorie', (a, b) => tools.byName(a.category, b.category) || byName(a, b)]
        },
        showsSort: () => view === 'environments',
        idOf: ({ key }) => key,
        nameOf: ({ name }) => name,
        texts: ({ name, category, versions }) => [name, category, ...versions.flatMap(({ version, notes }) => [version, notes])],
        quickFilters: () => [
          ['validation', 'En validation', ({ inValidation }) => inValidation],
          ['soon', `Mise en production sous ${UPCOMING_DAYS} jours`, ({ comingSoon }) => Boolean(comingSoon)],
          ['without', 'Sans production', ({ envs }) => !envs.production.current]
        ].map(([key, label, test]) => [key, `${label} (${section.items.filter(test).length})`, test]),
        filters: () => [],
        summarize: describeAll,
        emptyTitle: 'Aucun logiciel suivi',
        emptyText: 'Les logiciels et leurs versions sont renseignés par l’administrateur et les gestionnaires Workflow.',
        emptyButton: 'Nouvelle version',
        drawsEmpty: () => false,
        isArchived: () => false,
        describeArchive: null,
        select: () => rows,
        render: (items) => (view === 'dates' ? renderDates(items) : renderEnvironments(items)),
        open: ({ key }) => sheet.open('software', key),
        startNew: () => composeVersion(),
        itemActions: ({ key, name }) => [
          ['open_in_full', 'Ouvrir', () => sheet.open('software', key)],
          ...(canEdit() ? [['add', 'Ajouter une version', () => composeVersion({ softwareName: name })]] : []),
          ['add_task', 'Nouvelle tâche', () => opts.composeTask({ softwareName: name })]
        ],
        pageActions: () => [['picture_as_pdf', 'Exporter en PDF', exportPdf], ['schema', 'Ouvrir les logiciels de Workflow', opts.openWorkflow], null, ['help', 'Aide', opts.openHelp]]
      };
      const partOf = (name) => evolutions.parts[name] || software;
      section = {
        ...software,
        key: 'si', root: 'global-si-section', content: 'si-overview',
        views: [],
        viewId: (name) => `si-view-${name}`,
        getView: () => view,
        setView(name) {
          const [before, after] = [partOf(view), partOf(name)];
          view = name;
          if (before === after) tools.draw(section);
          else {
            tools.clearFilters(section);
            Object.assign(section, after);
            void tools.render(section);
          }
        },
        isAllowed: (name) => name !== 'triage' || canEdit(),
        showsTools: () => true, // les évolutions restent accessibles sans aucun logiciel
        canCreate: canEdit,
        async load() {
          await load();
          if (!section.isAllowed(view)) {
            view = 'evolutions';
            Object.assign(section, evolutions.parts.evolutions);
          }
          const count = evolutions.countNews();
          section.views = [['environments', 'view_column', 'Environnements'], ['dates', 'event', 'Dates'], ['evolutions', 'published_with_changes', 'Évolutions métier'], ['triage', 'inbox', `À trier${count ? ` (${count})` : ''}`]];
          return section.select();
        },
        dropTargets: '[data-env]',
        canDrop: (item, target) => target.closest('[data-item]').dataset.item === item.key,
        drop(item, day, target, id) {
          const entry = findVersion(id);
          if (envOf(entry) !== target.dataset.env) void passVersion(entry, target.dataset.env);
        },
        actions: {
          ...evolutions.actions,
          'open-version': (_, { dataset }) => { void sheet.open('version', dataset.value); },
          'add-version': (_, button) => { void composeVersion({ softwareName: findRow(button.closest('[data-item]').dataset.item).name, environment: button.dataset.value }); }
        }
      };
      evolutions.setTools(tools, section);
      return section;
    }

    const describeStart = ({ date }) => (date ? `depuis le ${opts.parseYmd(date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}` : 'date non précisée');
    const listFiles = ({ docIds }) => listOf(docIds).map((id) => documents.get(String(id))).filter(Boolean);
    const countPieces = (entry) => listFiles(entry).length + listOf(entry.links).length + listOf(entry.workNotes).length;

    function renderCell(row, [env, label]) {
      const { current, next } = row.envs[env];
      const pieces = current ? countPieces(current) : 0;
      const open = (entry) => `data-act="open-version" data-value="${escapeHtml(entry.softwareId)}" data-focus="version:${escapeHtml(entry.softwareId)}"`;
      const now = current ? `<button type="button" class="si-version" ${open(current)}${canEdit() ? ' draggable="true"' : ''}><strong>${escapeHtml(current.version)}</strong>
        <span class="list-details"><span>${describeStart(current)}</span>${pieces ? `<span title="${countOf(pieces, 'document')}">${icon('attach_file')} ${pieces}</span>` : ''}</span></button>` : '<p class="task-sheet-empty">Aucune version</p>';
      const later = next ? `<button type="button" class="si-version is-next" ${open(next)}>${icon('event_upcoming')}<span><strong>${escapeHtml(next.version)}</strong> ${formatDay(next.date).toLowerCase()}</span></button>` : '';
      const add = canEdit() ? `<button type="button" class="project-icon-btn" data-act="add-version" data-value="${env}" data-focus="add:${escapeHtml(row.key)}:${env}" aria-label="Ajouter une version de ${escapeHtml(row.name)} ${inEnv(env)}" title="Ajouter une version">${icon('add')}</button>` : '';
      return `<div class="si-cell" data-env="${env}"><span class="si-env">${label}</span>${now}${later}${add}</div>`;
    }

    function renderEnvironments(items) {
      const { html, more } = tools.renderLimited(section, items, 'software', 50, (row) => {
        const name = escapeHtml(row.name);
        const tags = [
          row.inValidation && '<span class="flow-tag is-warning">En validation</span>',
          row.comingSoon && `<span class="flow-tag">Production : ${formatDay(row.comingSoon.date).toLowerCase()}</span>`
        ].filter(Boolean).join(' ');
        return `<article class="si-row" data-item="${escapeHtml(row.key)}"><div class="project-task-main"><button type="button" class="project-task-title" data-act="open" data-focus="open:${escapeHtml(row.key)}">${name}</button>
          <p class="list-details">${row.category ? `<span>${escapeHtml(capitalize(row.category))}</span>` : ''}${row.tasks.length ? `<span>${icon('task_alt')} ${countOf(row.tasks.length, 'tâche')}</span>` : ''}</p>${tags}</div>
          ${ENVIRONMENTS.map((env) => renderCell(row, env)).join('')}${tools.menuButtonHtml(section, 'item-menu', row.key, name)}</article>`;
      });
      return `<section class="panel home-block"><div class="si-row is-titles"><span>Logiciel</span>${ENVIRONMENTS.map(([, label, symbol]) => `<span>${icon(symbol)} ${label}</span>`).join('')}<span></span></div>${html}</section>${more}`;
    }

    const renderLine = ({ name }, entry, attributes) => `<li><time>${entry.date ? formatDay(entry.date) : 'Sans date'}</time><div class="project-task-main"><button type="button" class="project-task-title" ${attributes} data-value="${escapeHtml(entry.softwareId)}">${escapeHtml(`${name} ${entry.version}`.trim())}</button>
      ${entry.notes ? `<p class="list-details">${escapeHtml(entry.notes)}</p>` : ''}</div><span class="flow-tag">${envLabel(envOf(entry))}</span></li>`;

    function renderDates(items) {
      const all = items.flatMap((row) => row.versions.map((entry) => ({ row, entry })));
      const [coming, past] = [all.filter(({ entry }) => entry.date > today()).sort((a, b) => newestFirst(b.entry, a.entry)), all.filter(({ entry }) => entry.date <= today()).sort((a, b) => newestFirst(a.entry, b.entry))];
      const block = (title, list, key, empty) => {
        const { html, more } = tools.renderLimited(section, list, key, 50, ({ row, entry }) => renderLine(row, entry, 'data-act="open-version"'));
        return `<section class="panel home-block" id="si-${key}"><div class="home-block-head"><h2>${title}</h2><span class="task-sheet-empty">${list.length}</span></div>${html ? `<ul class="side-rows is-dated">${html}</ul>${more}` : `<p class="task-sheet-empty">${empty}</p>`}</section>`;
      };
      return block('À venir', coming, 'coming', 'Aucune version à venir.') + block('Déjà en place', past, 'past', 'Aucune version en place.');
    }

    // --- Fiche d'un logiciel ------------------------------------------------------------------------------------------------

    function renderSoftware(row, ui) {
      const canWrite = canEdit();
      const environments = ENVIRONMENTS.map(([env, label, symbol], index) => {
        const { current, next } = row.envs[env];
        const [target] = ENVIRONMENTS[index - 1] || [];
        const isKnown = !target || !current || row.versions.some((entry) => envOf(entry) === target && entry.version === current.version);
        return ui.block(`${icon(symbol)} ${label}`, `
          ${current ? `<p>${ui.link('version', current.softwareId, current.version)} <span class="task-sheet-empty">${describeStart(current)}</span></p>` : '<p class="task-sheet-empty">Aucune version</p>'}
          ${next ? `<p>${icon('event_upcoming')} ${ui.link('version', next.softwareId, next.version)} <span class="task-sheet-empty">prévue : ${formatDay(next.date).toLowerCase()}</span></p>` : ''}
          ${canWrite && !isKnown ? `<button type="button" class="project-chip" data-act="pass" data-value="${escapeHtml(current.softwareId)}" data-target="${target}">${icon('arrow_upward')}<span>Passer ${escapeHtml(current.version)} ${inEnv(target)}</span></button>` : ''}`,
        canWrite ? ui.textButton('Ajouter', `data-act="add-version" data-value="${env}"`) : '');
      }).join('');
      const tasks = row.tasks.map((task, index) => `<li><input type="checkbox" class="project-check" data-input="task-done" data-index="${index}" id="side-task-${index}" aria-label="Terminer ${escapeHtml(task.title)}"><div class="project-task-main">
        <button type="button" class="project-task-title" data-act="open-task" data-index="${index}">${escapeHtml(task.title || 'Tâche')}</button><p class="list-details">${escapeHtml(task.sourceProjectName || '')}</p></div></li>`).join('');
      return `${ui.block('', ui.text('category', 'Catégorie'))}${environments}
        ${ui.block('Tâches', `${tasks ? `<ul class="side-rows">${tasks}</ul>` : ''}<input class="project-input" id="side-new-task" data-input="new-task" placeholder="Ajouter une tâche, puis Entrée" aria-label="Ajouter une tâche" autocomplete="off">`)}
        ${evolutions.renderLinked(ui, ({ software }) => Boolean(row.record) && software?.record === row.record)}
        <section class="home-block">${ui.folded('versions', `Historique (${row.versions.length})`, `<ul class="side-rows is-dated">${row.versions.map((entry) => renderLine({ name: '' }, entry, 'data-open="version"')).join('')}</ul>`)}</section>`;
    }

    async function addTask({ name }, field) {
      const title = field.value.trim();
      if (!title) return;
      field.value = '';
      const created = await opts.tasksApi.create({ title, softwareName: name, sharingMode: 'private' });
      if (created.ok) await offer('Tâche ajoutée, hors projet', { ok: true, undo: () => opts.tasksApi.remove(created.ref) });
    }

    // --- Fiche d'une version ------------------------------------------------------------------------------------------------

    function renderVersion(entry, ui) {
      const environments = [...(ui.isNew() || envOf(entry) ? [] : [['', 'Non précisé']]), ...ENVIRONMENTS];
      const software = ui.isNew() ? ui.text('softwareName', 'Logiciel', { hint: 'Choisir, ou écrire un nouveau nom', list: rows.map(({ name }) => name) }) : `<p>${ui.link('software', entry.row.key, entry.row.name)}</p>`;
      const main = ui.block('', `${software}<div class="side-pair">${ui.choice('environment', 'Environnement', environments)}${ui.text('effectiveDate', 'En place le', { type: 'date' })}</div>
        ${entry.effectiveDate > today() ? '<p class="task-sheet-empty">Date future : la version s’affiche « à venir » jusque-là.</p>' : ''}${ui.area('notes', 'Notes', 'Nouveautés, correctifs, ticket de l’éditeur')}`);
      return main + (ui.isNew() ? '' : renderPieces(entry, ui) + evolutions.renderLinked(ui, ({ versionId }) => versionId === entry.softwareId));
    }

    function renderPieces(entry, ui) {
      const line = (symbol, content, details, kind, id) => `<li>${icon(symbol)}<div class="project-task-main">${content}${details ? `<p class="list-details">${escapeHtml(details)}</p>` : ''}</div>${canEdit() ? ui.iconButton('close', 'Retirer', `data-act="remove-piece" data-kind="${kind}" data-value="${escapeHtml(id)}"`) : ''}</li>`;
      const signature = ({ createdAt, authorName }) => [authorName, createdAt && `le ${new Date(createdAt).toLocaleDateString('fr-FR')}`].filter(Boolean).join(', ');
      const pieces = [
        ...listFiles(entry).map((doc) => line('description', ui.textButton(escapeHtml(doc.name || 'Document'), `data-act="open-file" data-value="${escapeHtml(doc.id)}"`), opts.formatFileSize(doc.size), 'docIds', doc.id)),
        ...listOf(entry.links).map((item) => line('link', SAFE_URL.test(item.url) ? `<a class="home-link" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.label || item.url)}</a>` : escapeHtml(item.label || ''), item.label ? item.url : '', 'links', item.id)),
        ...listOf(entry.workNotes).map((note) => line('sticky_note_2', `<p class="side-note">${escapeHtml(note.text)}</p>`, signature(note), 'workNotes', note.id))
      ];
      const add = canEdit() ? `<input type="file" id="side-files" data-input="files" multiple class="hidden"><input class="project-input" id="side-piece" data-input="piece" placeholder="Coller un lien ou écrire une note, puis Entrée" aria-label="Ajouter un lien ou une note" autocomplete="off">` : '';
      return ui.block('Documents', `${pieces.length ? `<ul class="side-rows">${pieces.join('')}</ul>` : ''}${add}`, canEdit() ? ui.textButton('Joindre un fichier', 'data-act="pick-files"') : '');
    }

    /** Une adresse devient un lien, tout autre texte une note. */
    function addPiece({ softwareId }, field) {
      const text = field.value.trim();
      if (!text) return;
      field.value = '';
      const isLink = SAFE_URL.test(text);
      const piece = { id: opts.uuid(), createdAt: Date.now() };
      void offer(isLink ? 'Lien ajouté' : 'Note ajoutée', editVersion(softwareId, (entry) => (isLink
        ? { ...entry, links: [...listOf(entry.links), { ...piece, label: '', url: text, createdBy: opts.getMyId() }] }
        : { ...entry, workNotes: [...listOf(entry.workNotes), { ...piece, text, authorId: opts.getMyId(), authorName: opts.getMyName() }] })));
    }

    async function addFiles({ softwareId }, field) {
      const added = await opts.addFiles(field.id, DOCS_THEME);
      if (!added) return;
      const result = await editVersion(softwareId, (entry) => ({ ...entry, docIds: [...listOf(entry.docIds), ...added.ids] }));
      if (!result.ok) await added.discard();
      const undo = async () => {
        const undone = await result.undo();
        if (undone.ok) await added.discard();
        return undone;
      };
      await offer(`${countOf(added.ids.length, 'fichier')} ajouté${added.ids.length > 1 ? 's' : ''}`, { ...result, undo });
    }

    const readOnlyText = 'Lecture seule. L’administrateur et les gestionnaires Workflow peuvent modifier.';

    sheet.addTypes({
      software: {
        label: 'Logiciel', placeholder: 'Nom du logiciel', nameKey: 'name', readOnlyText, canEdit,
        canRename: ({ record }) => Boolean(record),
        nameOf: ({ name }) => name,
        load: (key) => loadIfNeeded(() => findRow(key)),
        render: renderSoftware,
        async save(key, changes, { record, name }) {
          if (changes.name) {
            const next = opts.simplify(changes.name).trim();
            if (next !== key && findRow(next)) {
              opts.notify('Un logiciel porte déjà ce nom');
              return { ok: false };
            }
            const result = await opts.getFlow().then((flow) => flow.change('software', record.id, changes));
            await refresh();
            if (result.ok && next !== key) await sheet.open('software', next, { isBack: true });
            return result;
          }
          const result = await api.run((tx) => tx.put('workflowSoftware', { ...(record || buildSoftware(name, key)), ...changes }));
          await refresh();
          return result;
        },
        actions: {
          pass: (row, { dataset }) => void passVersion(findVersion(dataset.value), dataset.target),
          'add-version': ({ name }, { dataset }) => void composeVersion({ softwareName: name, environment: dataset.value }),
          'open-task': ({ tasks }, { dataset }) => void opts.openTask(tasks[Number(dataset.index)])
        },
        inputs: {
          'new-task': addTask,
          'task-done': ({ tasks }, { dataset }) => void offer('Tâche terminée', opts.tasksApi.setStatus(opts.buildTaskRef(tasks[Number(dataset.index)]), 'termine'))
        }
      },
      version: {
        label: 'Version', newLabel: 'Nouvelle version', placeholder: 'Numéro ou nom de la version', nameKey: 'version', readOnlyText, canEdit, createdMessage: 'Version ajoutée',
        footText: 'Le numéro et le logiciel suffisent.',
        nameOf: ({ version }) => version,
        blank: () => ({ version: '', softwareName: '', environment: 'production', effectiveDate: today(), notes: '' }),
        check: ({ softwareName }) => (softwareName.trim() ? null : ['softwareName', 'Choisissez le logiciel']),
        load: (id) => loadIfNeeded(() => findVersion(id)),
        render: renderVersion,
        menu: versionActions,
        async save(id, changes) {
          const result = await editVersion(id, (entry) => ({ ...entry, ...changes }));
          await refresh();
          return result;
        },
        async create(draft) {
          const result = await addVersion(draft);
          await refresh();
          return result;
        },
        actions: {
          'pick-files': () => document.getElementById('side-files').click(),
          'open-file': (entry, { dataset }) => void opts.openDocument(dataset.value),
          'remove-piece': ({ softwareId }, { dataset: { kind, value } }) => void offer(kind === 'docIds' ? 'Fichier retiré ; il reste dans Documents' : kind === 'links' ? 'Lien retiré' : 'Note supprimée',
            editVersion(softwareId, (entry) => ({ ...entry, [kind]: listOf(entry[kind]).filter((piece) => String(piece.id ?? piece) !== value) })))
        },
        inputs: { piece: addPiece, files: (entry, field) => void addFiles(entry, field) }
      }
    });

    return {
      createSection,
      /** Pour le Fil d'info : ouvrir une évolution ou les nouveautés à trier, relever les actualités, et savoir où elles en sont. */
      openEvolution: (id) => sheet.open('evolution', id),
      openTriage: () => { if (view !== 'triage') section.setView('triage'); },
      async readNews() {
        await api.load(NEWS_STORES);
        return evolutions.readNews();
      },
      async collectNews() {
        await api.load(NEWS_STORES);
        evolutions.openPaste();
      },
      listNames: async () => (await load()).map(({ name }) => name).sort((a, b) => a.localeCompare(b, 'fr'))
    };
  }

  global.TaskMDASi = { createModule, buildSoftware };
}(window));
