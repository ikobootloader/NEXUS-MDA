/**
 * Workflow à l'écran : cinq parties (Organisation, Processus, Tâches, Référentiels, Suivi), la même barre d'outils que les autres rubriques,
 * et une recherche et des filtres gardés d'une partie à l'autre. Les règles sont dans `taskmda-workflow.js`, la fiche dans `taskmda-workflow-sheet.js`.
 */
(function (global) {
  'use strict';

  const { TYPES, FIELDS, STATUS_CODES, CODES, idList, labelOf, optionsOf, actionLabel, targetOf, readParty, fieldOf, isEmpty, toYmd, parseYmd, formatDay, today, inDays, countOf, nameList, baseOf, groupByBase } = global.TaskMDAWorkflow;
  const PAGE_SIZE = 50;
  const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

  // Les clés des parties et des vues sont celles des Réglages : un onglet masqué par l'administrateur le reste.
  const PARTS = {
    structure: ['Organisation', 'account_tree', ['organigram', 'organization', 'agents', 'map']],
    processes: ['Processus', 'schema', ['processes', 'templates']],
    pilotage: ['Tâches', 'task_alt', ['tasks', 'kanban', 'timeline']],
    referentiels: ['Référentiels', 'library_books', ['procedures', 'software', 'jobTitles', 'roles', 'contingency']],
    supervision: ['Suivi', 'monitoring', ['governance', 'whatif', 'analytics', 'permissions', 'journal']]
  };
  // Vue -> libellé, icône, sorte d'éléments listés.
  const VIEWS = {
    organigram: ['Organigramme', 'account_tree'], organization: ['Arbre', 'segment'], agents: ['Agents', 'person', 'agent'], map: ['Liens', 'hub'],
    processes: ['Processus', 'schema', 'process'], templates: ['Modèles', 'content_copy', 'template'],
    tasks: ['Liste', 'view_list', 'task'], kanban: ['Tableau', 'view_kanban', 'task'], timeline: ['Calendrier', 'calendar_month', 'task'],
    procedures: ['Procédures', 'article', 'procedure'], software: ['Logiciels', 'computer', 'software'], jobTitles: ['Postes', 'work', 'jobTitle'], roles: ['Rôles', 'badge', 'role'], contingency: ['Contingence', 'emergency_home', 'contingencyPlan'],
    governance: ['À traiter', 'inbox'], whatif: ['Et si ?', 'alt_route'], analytics: ['Chiffres', 'bar_chart'], permissions: ['Habilitations', 'key'], journal: ['Journal', 'history']
  };
  // Où se montre chaque sorte d'éléments, pour « Aussi trouvé ».
  const HOME_VIEW = { service: 'organization', agent: 'agents', process: 'processes', template: 'templates', task: 'tasks', procedure: 'procedures', software: 'software', jobTitle: 'jobTitles', role: 'roles', contingencyPlan: 'contingency' };
  const partOf = (view) => Object.keys(PARTS).find((key) => PARTS[key][2].includes(view));
  const TONES = { published: 'good', ready: 'good', ok: 'good', executed: 'good', active: 'good', review: 'warning', submitted: 'warning', approved: 'warning', partial: 'warning', review_due: 'warning', suspended: 'warning', ko: 'bad', rejected: 'bad' };
  const EMPTY = {
    structure: ['Décrire votre organisation', 'Commencez par un service, puis ajoutez ses agents. L’organigramme se dessine tout seul.', 'service'],
    processes: ['Votre premier processus', 'Un nom, quelques étapes : le schéma se dessine au fur et à mesure.', 'process'],
    pilotage: ['Aucune tâche', 'Les tâches de Workflow se rattachent à un processus, un service ou une procédure.', 'task'],
    referentiels: ['Rien dans cette liste', 'Procédures, logiciels, postes, rôles et plans de contingence se retrouvent dans toutes les fiches.', ''],
    supervision: ['Rien à suivre', 'Les validations, les accès et les chiffres apparaîtront avec vos premiers processus.', '']
  };

  const escapeHtml = (value) => global.TaskMDACoreUtils.escapeHtml(String(value ?? ''));
  const icon = (name, className = '') => `<span class="material-symbols-outlined ${className}" aria-hidden="true">${name}</span>`;
  const optionsHtml = (list, value = '') => list.map(([key, label]) => `<option value="${escapeHtml(key)}"${String(key) === String(value ?? '') ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('');
  const textButton = (label, data, className = '') => `<button type="button" class="home-link ${className}" ${data}>${label}</button>`;
  const iconButton = (name, label, data, className = '') => `<button type="button" class="project-icon-btn ${className}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}" ${data}>${icon(name)}</button>`;
  const newLabel = (kind) => `${{ agent: 'Nouvel', community: 'Nouvelle' }[kind] || (TYPES[kind].feminine ? 'Nouvelle' : 'Nouveau')} ${TYPES[kind].label.toLowerCase()}`;
  const tag = (codes, code, tone = TONES[code]) => `<span class="flow-tag${tone ? ` is-${tone}` : ''}">${escapeHtml(labelOf(codes, code))}</span>`;
  const warning = (text) => `<span class="is-late">${icon('warning')}${escapeHtml(text)}</span>`;
  /** Détails sous un titre ; un morceau qui commence par « < » est déjà du HTML. */
  const details = (...parts) => { const shown = parts.filter(Boolean); return shown.length ? `<p class="flow-details">${shown.map((part) => (String(part).startsWith('<') ? part : `<span>${escapeHtml(part)}</span>`)).join('')}</p>` : ''; };

  /** Menu d'actions `[icône, texte, geste, danger]` ; `null` fait un trait. */
  function createMenu(id) {
    let button = null;
    let actions = [];
    return {
      fill(opener, list) {
        button?.style.removeProperty('anchor-name');
        button = opener;
        button.style.setProperty('anchor-name', `--${id}`);
        actions = list.filter((action) => action === null || action); // `null` : un trait de séparation
        document.getElementById(id).innerHTML = actions.map((action, index) => (action
          ? `<button type="button" data-menu-action="${index}" popovertarget="${id}" popovertargetaction="hide"${action[3] ? ' class="is-danger"' : ''}>${icon(action[0])}${escapeHtml(action[1])}</button>` : '<hr>')).join('')
          || '<p class="popup-menu-note">Rien à faire ici.</p>';
      },
      run: (index) => actions[Number(index)][2]()
    };
  }

  /** Dessin d'un même élément dans l'écran et dans la fiche. */
  function createParts(flow, opts) {
    const { get, nameOf } = flow;
    const people = (agentIds, limit = 3) => opts.renderPeople(agentIds.map((id) => get('agent', id)).filter(Boolean).map((agent) => ({ userId: agent.metadata?.userId || '', name: agent.displayName })), limit);
    const link = (kind, id, className = 'project-task-title') => (get(kind, id) ? `<button type="button" class="${className}" data-open="${kind}:${escapeHtml(id)}" data-focus="open:${escapeHtml(id)}">${escapeHtml(nameOf(kind, id))}</button>` : '');
    const badge = (kind, row) => (kind === 'agent' ? people([row.id], 1) : `<span class="flow-kind">${icon(TYPES[kind].icon)}</span>`);

    /** Valeur d'un champ en clair, pour l'historique et le journal. */
    function describeValue(sort, value) {
      if (isEmpty(value)) return '';
      const target = targetOf(sort);
      if (sort === 'party') return flow.partyName(value);
      if (target) return nameList(idList(value).map((id) => nameOf(target, id) || 'élément supprimé'));
      if (sort.startsWith('=')) return labelOf(sort.slice(1), value);
      if (sort === 'bool') return value ? 'oui' : 'non';
      if (sort === 'date') return formatDay(value);
      if (sort === 'account') return flow.userName(value) || 'compte supprimé';
      if (sort === 'html') return 'texte';
      if (sort === 'checklist') return countOf(value.length, 'ligne');
      if (['docs', 'tasks', 'themes', 'groups'].includes(sort)) return countOf(value.length, 'élément');
      const text = [value].flat().join(', ');
      return text.length > 60 ? `${text.slice(0, 60)}…` : text;
    }
    const describeChange = ({ label, sort, before, after }) => (sort === 'html' ? escapeHtml(label) : `${escapeHtml(label)} : ${escapeHtml(describeValue(sort, before) || 'vide')} ${icon('arrow_forward', 'flow-arrow')} ${escapeHtml(describeValue(sort, after) || 'vide')}`);
    /** Personne ou groupe qui a un accès : cliquable s'il a une fiche. */
    const beneficiary = (row) => link(row.beneficiaryType, row.beneficiaryId) || escapeHtml(flow.beneficiaryOf(row));

    /** Annonce un geste terminé, avec « Annuler ». Un refus est déjà signalé. */
    async function settle(saving) {
      const result = await saving;
      if (result.ok && result.message) {
        if (result.undo) global.TaskMDAUI.showUndo(result.message, { undo: () => result.undo() });
        else opts.notify(result.message);
      }
      return result;
    }

    return { people, link, badge, beneficiary, describeChange, settle };
  }

  function createModule(flow, opts) {
    const { rows, list, get, nameOf, nameIn } = flow;
    const parts = createParts(flow, opts);
    const { people, link, badge, beneficiary, settle } = parts;
    const menu = createMenu('workflow-menu');
    const root = () => document.getElementById('global-workflow-section');
    const box = (name) => root().querySelector(`[data-part="${name}"]`);

    let view = '';
    let filters = {}; // service, groupe, agent, statut… : gardés d'une partie à l'autre
    let isBound = false;
    let chosen = null; // éléments cochés, quand le choix multiple est en cours
    let dragged = '';
    let gestures = [];
    const lastViews = {}; // dernière vue de chaque partie
    const quick = new Map(); // vue -> filtres rapides
    const limits = new Map(); // listes prolongées
    const folded = new Set(); // branches et groupes repliés
    const screen = { sort: 'name', taskSort: 'due', group: 'when', showsDone: false, month: today().slice(0, 7), zoom: 1, around: '', accessBy: 'software', missing: '', outage: 24 };

    const kindOf = () => VIEWS[view][2] || '';
    const quickOf = () => { if (!quick.has(view)) quick.set(view, new Set()); return quick.get(view); };
    const gesture = (run) => `data-run="${gestures.push(run) - 1}"`;
    const allowedViews = (part) => PARTS[part][2].filter(opts.isViewAllowed);
    const canEdit = () => flow.canEdit();

    // --- Recherche et filtres -----------------------------------------------------------------------------------------

    const readQuery = () => `${opts.getGlobalQuery()} ${box('search').value}`.trim();
    const matches = (texts) => opts.matchesQuery(texts, readQuery());
    const textsOf = (kind, row) => [
      nameIn(kind, row), row.description, row.summary, row.category, row.code, row.email, row.mission, row.title, row.scope, ...idList(row.tags), ...idList(row.skills), ...idList(row.steps),
      nameOf('jobTitle', row.titleRefId), nameOf('service', row.serviceId), nameOf('agent', row.ownerAgentId), nameOf('process', row.processId), ...(kind === 'task' ? [flow.partyName(row.assignee), flow.partyName(row.assignedBy)] : [])
    ].filter(Boolean);

    const tasksOf = (kind, row) => rows.tasks.filter((task) => (kind === 'procedure' ? task.linkedProcedureId === row.id : idList(task.linkedSoftwareIds).includes(row.id)));
    /** Services, groupes et agents auxquels un élément se rattache ; une procédure ou un logiciel, par ses tâches. */
    function anchorsOf(kind, row) {
      if (['procedure', 'software'].includes(kind)) {
        const tasks = tasksOf(kind, row);
        return tasks.length ? { service: tasks.map((task) => task.serviceId), group: tasks.map((task) => task.groupId), agent: tasks.map((task) => task.ownerAgentId) } : {};
      }
      if (kind === 'service') return { service: [row.id] };
      if (kind === 'group') return { service: [row.serviceId], group: [row.id], agent: idList(row.memberAgentIds) };
      if (kind === 'agent') return { service: flow.serviceIdsOf(row), group: flow.groupsOf(row).map(({ id }) => id), agent: [row.id] };
      if (kind === 'role') return { service: [row.serviceId] };
      const [party, id] = kind === 'task' ? readParty(row.assignee) : [];
      return { service: [row.serviceId, party === 'service' && id], group: [row.groupId, party === 'group' && id], agent: [row.ownerAgentId, row.backupAgentId] };
    }
    function passes(kind, row) {
      if (['jobTitle', 'community'].includes(kind)) return true;
      const anchors = anchorsOf(kind, row);
      return ['service', 'group', 'agent'].every((key) => !filters[key] || !anchors[key] || anchors[key].includes(filters[key]));
    }
    const isMine = (row) => flow.isMe(row.ownerAgentId);
    const QUICK = {
      agents: [['editors', 'Peut modifier Workflow', (agent) => flow.read('agent', agent, 'canEditWorkflow')], ['unlinked', 'Sans compte NEXUS', (agent) => !agent.metadata?.userId]],
      map: Object.entries(flow.FAMILIES),
      processes: [['approve', 'À valider par moi', flow.canApprove], ['mine', 'Les miens', isMine], ['incomplete', 'Incomplets', (process) => flow.missingIn(process).length > 0]],
      templates: [['published', 'Publiés', (template) => template.status === 'published']],
      ...Object.fromEntries(['tasks', 'kanban', 'timeline'].map((key) => [key, [['mine', 'Les miennes', isMine], ['late', 'En retard', flow.isLate], ['high', 'Priorité haute', (task) => task.priority === 'high']]])),
      software: [['bare', 'Sans procédure', (software) => !flow.hasProcedure(software)]],
      contingency: [['late', 'Revue en retard', (plan) => Boolean(plan.nextReviewDate && plan.nextReviewDate < today())], ['untested', 'Jamais testés', (plan) => !plan.lastTestDate && !flow.exercisesOf(plan.id).length], ['critical', 'Critiques', (plan) => plan.criticality === 'critical']],
      governance: [['severe', 'Bloquant', ({ severe }) => severe], ['mine', 'Pour moi', ({ mine }) => mine]]
    };
    const passesQuick = (row) => (QUICK[view] || []).every(([key, , test]) => !quickOf().has(key) || test(row));
    /** Éléments retenus par la recherche et les filtres. */
    const kept = (kind) => list(kind).filter((row) => passes(kind, row) && matches(textsOf(kind, row)) && (kind !== kindOf() || ((!filters.status || !STATUS_CODES[kind] || (row.status || '') === filters.status) && passesQuick(row))));

    const byName = (kind) => (a, b) => nameIn(kind, a).localeCompare(nameIn(kind, b), 'fr');
    const SORTS = {
      name: ['Nom', byName],
      due: ['Échéance', () => (a, b) => (a.dueDate || '9').localeCompare(b.dueDate || '9')],
      priority: ['Priorité', () => (a, b) => Object.keys(CODES.priority).indexOf(b.priority) - Object.keys(CODES.priority).indexOf(a.priority)],
      status: ['Statut', (kind) => (a, b) => Object.keys(CODES[STATUS_CODES[kind]]).indexOf(a.status) - Object.keys(CODES[STATUS_CODES[kind]]).indexOf(b.status)],
      recent: ['Modifiés récemment', () => (a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0)]
    };
    const sortsOf = (kind) => (kind === 'task' ? ['due', 'priority', 'recent', 'name'] : STATUS_CODES[kind] ? ['name', 'status', 'recent'] : ['name', 'recent']);
    const sortOf = (kind) => { const key = kind === 'task' ? screen.taskSort : screen.sort; return sortsOf(kind).includes(key) ? key : 'name'; };
    const findBase = (software) => baseOf(software, rows.software);
    const sorted = (kind) => kept(kind).sort((a, b) => SORTS[sortOf(kind)][1](kind)(a, b) || byName(kind)(a, b));

    const choices = (kind) => list(kind).map((row) => [row.id, nameIn(kind, row)]).sort((a, b) => a[1].localeCompare(b[1], 'fr'));
    function filtersOf() {
      const where = [['service', 'Service', choices('service')], ['group', 'Groupe', choices('group')], ['agent', 'Agent', choices('agent')]];
      if (['map', 'governance', 'whatif', 'jobTitles'].includes(view)) return [];
      if (view === 'roles') return [where[0]];
      if (view === 'journal') return [['entity', 'Élément', Object.entries(TYPES).map(([key, { label }]) => [key, label])], ['author', 'Par', flow.listUsers()]];
      if (view === 'permissions') return [['software', 'Logiciel', choices('software')], ['beneficiary', 'Pour', Object.entries(CODES.beneficiary)], ['request', 'Demandes', Object.entries(CODES.requestStatus)]];
      return [...where, ...(STATUS_CODES[kindOf()] ? [['status', 'Statut', Object.entries(CODES[STATUS_CODES[kindOf()]])]] : [])];
    }
    const activeFilters = () => filtersOf().filter(([key]) => filters[key]);
    const isFiltered = () => Boolean(readQuery() || activeFilters().length || quickOf().size);

    function clearFilters() {
      filters = {};
      quickOf().clear();
      box('search').value = '';
      limits.clear();
      renderFilters();
      draw();
    }

    function renderFilters() {
      document.getElementById('workflow-filters').innerHTML = `${filtersOf().map(([key, label, choices]) => `<label class="project-field">${label}<select class="project-input" data-filter="${key}"><option value="">Indifférent</option>${optionsHtml(choices, filters[key])}</select></label>`).join('')}
        <div class="project-tools list-filters-end"><button type="button" class="btn-primary project-main-btn" popovertarget="workflow-filters" popovertargetaction="hide">Voir les résultats</button>${textButton('Effacer', 'data-act="clear"')}</div>`;
    }

    // --- Morceaux des listes ------------------------------------------------------------------------------------------

    const block = (title, body, extra = '') => `<section class="panel home-block"><div class="home-block-head"><h2>${title}</h2>${extra}</div>${body}</section>`;
    const titled = (title, count) => `${title} <span class="flow-count">${count}</span>`;
    const nothing = (word = 'élément') => `<section class="panel home-block project-empty">Aucun ${word} ne correspond.${textButton('Effacer les filtres', 'data-act="clear"')}</section>`;
    const menuButton = (name, value, label, symbol = 'more_horiz') => iconButton(symbol, `Actions : ${label}`, `data-menu="${name}" data-value="${escapeHtml(value)}" data-focus="${name}:${escapeHtml(value)}" popovertarget="workflow-menu"`, 'list-action');
    const chooser = (row, name) => `<input type="checkbox" class="project-check list-choose" data-choose="${escapeHtml(row.id)}" data-focus="choose:${escapeHtml(row.id)}" aria-label="Choisir ${escapeHtml(name)}"${chosen.has(row.id) ? ' checked' : ''}>`;
    const chosenClass = (row) => (chosen?.has(row.id) ? ' is-chosen' : '');

    /** Premiers éléments d'une liste, puis « Afficher la suite ». */
    function limited(items, key, renderItem, size = PAGE_SIZE) {
      const limit = limits.get(key) || size;
      return { html: items.slice(0, limit).map(renderItem).join(''), more: items.length > limit ? textButton(`Afficher la suite (${items.length - limit})`, `data-act="more" data-value="${escapeHtml(key)}" data-size="${limit + PAGE_SIZE}"`) : '' };
    }

    const COLUMNS = {
      agent: ['Contact', 'Service', 'Tâches'], process: ['Statut', 'Responsable', 'Validation', 'Étapes'], template: ['Statut', 'Responsable', 'Version'], procedure: ['Version', 'Étapes', 'Tâches'], software: ['Version', 'Habilitations', 'Tâches'],
      jobTitle: ['Agents', 'Catégorie'], role: ['Tenu par', 'Service'], contingencyPlan: ['Statut', 'Préparation', 'Prochaine revue']
    };
    /** `[détails, colonnes]` d'une ligne. */
    const LINES = {
      agent: (agent) => [details(flow.jobTitleOf(agent) || 'Sans poste', nameList(idList(agent.roleIds).map((id) => nameOf('role', id)).filter(Boolean)), flow.read('agent', agent, 'canEditWorkflow') && `<span>${icon('edit')}Peut modifier Workflow</span>`),
        [escapeHtml(agent.phoneInternal || agent.email || ''), escapeHtml(nameOf('service', agent.serviceId)), countOf(rows.tasks.filter((task) => task.ownerAgentId === agent.id && flow.isOpen(task)).length, 'tâche')]],
      process(process) {
        const missing = flow.missingIn(process);
        const { level, requiredLevels } = flow.validationOf(process);
        return [details(process.description, missing.length && warning(`Manque : ${nameList(missing)}`)),
          [tag('processStatus', process.status), escapeHtml(nameOf('agent', process.ownerAgentId) || 'Personne'), `${level} sur ${requiredLevels}`, countOf(flow.stepsOf(process.id).length, 'étape')]];
      },
      template: (template) => [details(template.description, template.parentTemplateId && `Variante de « ${nameOf('template', template.parentTemplateId) || 'modèle supprimé'} »`, countOf((template.templateSteps || []).length, 'étape')), [tag('templateStatus', template.status), escapeHtml(nameOf('agent', template.ownerAgentId)), `v${template.version || 1}`]],
      procedure: (procedure) => [details(procedure.summary), [`v${procedure.version || 1}`, countOf(idList(procedure.steps).length, 'étape'), countOf(tasksOf('procedure', procedure).length, 'tâche')]],
      software: (software) => [details(findBase(software) && `Module de ${findBase(software).name}`, software.category, software.description), [escapeHtml(flow.currentVersionOf(software)?.version || 'Inconnue'), escapeHtml(countOf(flow.accessesOf(software.id).filter((access) => !flow.isRevoked(access)).length, 'accès', 'accès')), countOf(tasksOf('software', software).length, 'tâche')]],
      jobTitle: (jobTitle) => [details(jobTitle.description, jobTitle.active === false && 'N’est plus proposé'), [countOf(rows.agents.filter((agent) => agent.titleRefId === jobTitle.id).length, 'agent'), escapeHtml(jobTitle.category || '')]],
      role: (role) => [details(role.description), [people(rows.agents.filter((agent) => idList(agent.roleIds).includes(role.id)).map(({ id }) => id)), escapeHtml(nameOf('service', role.serviceId) || 'Tous')]],
      contingencyPlan(plan) {
        const alerts = flow.alertsOf(plan);
        return [details(plan.code, `Criticité ${labelOf('level', plan.criticality).toLowerCase()}`, nameOf('agent', plan.ownerAgentId), alerts.length && warning(nameList(alerts.map(({ text }) => text)))),
          [tag('planStatus', plan.status, plan.status === 'active' ? 'bad' : undefined), `${flow.readinessOf(plan)} %`, `<span class="${plan.nextReviewDate && plan.nextReviewDate < today() ? 'is-late' : ''}">${plan.nextReviewDate ? formatDay(plan.nextReviewDate) : 'À fixer'}</span>`]];
      }
    };
    const columnsHtml = (columns) => columns.map((column, index) => `<span${index ? ' class="is-wide"' : ''}>${column}</span>`).join('');
    function renderRow(kind, row) {
      const [sub, columns] = LINES[kind](row);
      return `<div class="flow-row${chosenClass(row)}${kind === 'software' && findBase(row) ? ' is-module' : ''}" id="flow-${escapeHtml(row.id)}" data-item="${kind}:${escapeHtml(row.id)}" style="--columns:${columns.length}">${chosen ? chooser(row, nameIn(kind, row)) : badge(kind, row)}<div>${link(kind, row.id)}${sub}</div>${columnsHtml(columns)}${menuButton('item', `${kind}:${row.id}`, nameIn(kind, row))}</div>`;
    }
    function renderList(kind) {
      const items = kind === 'software' ? groupByBase(sorted(kind), findBase) : sorted(kind);
      if (!items.length) return nothing(TYPES[kind].label.toLowerCase());
      const { html, more } = limited(items, kind, (row) => renderRow(kind, row));
      return `<section class="panel home-block"><div class="flow-row is-titles" style="--columns:${COLUMNS[kind].length}" aria-hidden="true"><span></span><span>Nom</span>${columnsHtml(COLUMNS[kind])}<span></span></div>${html}</section>${more}`;
    }

    // --- Organisation -------------------------------------------------------------------------------------------------

    const agentsOf = (service) => rows.agents.filter((agent) => flow.serviceIdsOf(agent).includes(service.id));
    const agentCount = (group) => countOf(idList(group.memberAgentIds).length, 'agent');
    const groupCard = (group) => `<div class="flow-group"><span>${link('group', group.id)}<small>${agentCount(group)}</small></span>${people(idList(group.memberAgentIds))}</div>`;
    const orphanGroups = () => kept('group').filter((group) => !get('service', group.serviceId));

    function serviceCard(service, groups) {
      const tasks = rows.tasks.filter((task) => task.serviceId === service.id);
      const state = tasks.some(({ status }) => status === 'blocked') ? tag('taskStatus', 'blocked', 'bad') : tasks.some(({ status }) => status === 'ready_for_review') ? tag('taskStatus', 'ready_for_review', 'warning') : '';
      const agents = agentsOf(service);
      return `<article class="flow-service"><div class="flow-service-head"><div>${link('service', service.id, 'flow-strong')}<small>${escapeHtml(nameOf('agent', service.managerAgentId) || 'Sans responsable')}</small></div>${menuButton('item', `service:${service.id}`, service.name)}</div>
        <div class="flow-line">${people(agents.map(({ id }) => id))}<small>${countOf(agents.length, 'agent')}${idList(service.relatedServiceIds).length ? `, ${countOf(idList(service.relatedServiceIds).length, 'service lié', 'services liés')}` : ''}</small>${state}</div>${groups.map(groupCard).join('')}</article>`;
    }

    function renderOrganigram() {
      const services = kept('service').sort(byName('service'));
      const groups = kept('group');
      const orphans = orphanGroups();
      const branch = (head, items) => `<section class="flow-branch">${head}<div class="flow-services">${items.map((service) => serviceCard(service, groups.filter((group) => group.serviceId === service.id))).join('') || '<p class="project-task-details">Aucun service.</p>'}</div></section>`;
      const communities = [...rows.communities].sort((a, b) => Number(a.order || 0) - Number(b.order || 0)).map((community) => [community, services.filter((service) => service.communityId === community.id)]).filter(([, items]) => items.length || !isFiltered());
      const blocks = communities.map(([community, items]) => branch(`<div class="flow-org-head"${community.color ? ` style="--tone:${escapeHtml(community.color)}"` : ''}>${icon(community.icon || 'account_balance')}<div>${link('community', community.id, 'flow-strong')}<small>${escapeHtml(nameOf('agent', community.managerAgentId) || 'Sans responsable')}, ${countOf(new Set(items.flatMap(agentsOf).map(({ id }) => id)).size, 'agent')}</small></div>${menuButton('item', `community:${community.id}`, community.name)}</div>`, items));
      const alone = services.filter((service) => !get('community', service.communityId));
      if (alone.length) blocks.push(branch('<div class="flow-org-head"><div><strong>Sans communauté</strong></div></div>', alone));
      if (!blocks.length && !orphans.length) return nothing('service');
      const zoom = (step, name, label, isOff) => iconButton(name, label, `data-act="zoom" data-value="${step}" data-focus="zoom:${step}"${isOff ? ' disabled' : ''}`);
      return `${blocks.length ? block('Organigramme', `<div class="flow-chart" data-print style="zoom:${screen.zoom}">${blocks.join('')}</div>`, `<div class="project-tools">${zoom(-0.1, 'zoom_out', 'Réduire', screen.zoom <= 0.5)}${textButton(`${Math.round(screen.zoom * 100)} %`, 'data-act="zoom" data-value="0" data-focus="zoom:0" title="Taille réelle"')}${zoom(0.1, 'zoom_in', 'Agrandir', screen.zoom >= 1.5)}</div>`) : ''}
        ${orphans.length ? block('Groupes sans service', `<div class="flow-services is-flat">${orphans.map(groupCard).join('')}</div>`) : ''}`;
    }

    function renderTree() {
      const agents = kept('agent').sort(byName('agent'));
      const services = kept('service').sort(byName('service'));
      const node = (kind, row, sub, children) => {
        const line = `${badge(kind, row)}<span>${link(kind, row.id)}${sub}</span>`;
        return children.length ? `<details class="flow-node" data-fold="${escapeHtml(row.id)}"${folded.has(row.id) ? '' : ' open'}><summary>${icon('expand_more')}${line}</summary><div>${children.join('')}</div></details>` : `<div class="flow-node is-leaf"><span></span>${line}</div>`;
      };
      const leaf = (agent) => node('agent', agent, details(flow.jobTitleOf(agent), agent.phoneInternal && `Poste ${agent.phoneInternal}`, agent.managerAgentId && `Responsable : ${nameOf('agent', agent.managerAgentId)}`, flow.strayGroupsOf(agent).length && warning('Groupe d’un autre service')), []);
      const branch = (service) => {
        const groups = rows.groups.filter((group) => group.serviceId === service.id).sort(byName('group'));
        const inGroups = new Set(groups.flatMap((group) => idList(group.memberAgentIds)));
        return node('service', service, details(nameOf('agent', service.managerAgentId) || 'Sans responsable'), [
          ...groups.map((group) => node('group', group, details(agentCount(group)), agents.filter((agent) => idList(group.memberAgentIds).includes(agent.id)).map(leaf))), ...agents.filter((agent) => agent.serviceId === service.id && !inGroups.has(agent.id)).map(leaf)
        ]);
      };
      const tree = [
        ...rows.communities.map((community) => [community, services.filter((service) => service.communityId === community.id)]).filter(([, items]) => items.length).map(([community, items]) => node('community', community, details(community.description), items.map(branch))),
        ...services.filter((service) => !get('community', service.communityId)).map(branch), ...orphanGroups().map((group) => node('group', group, details('Sans service', agentCount(group)), [])), ...agents.filter((agent) => !get('service', agent.serviceId)).map(leaf)
      ].join('');
      return tree ? block('Arbre', `<div data-print>${tree}</div>`, `<div class="project-tools">${textButton('Tout déplier', 'data-act="fold" data-value=""')}${textButton('Tout replier', 'data-act="fold" data-value="all"')}</div>`) : nothing('service');
    }

    function renderLinks() {
      const wanted = [...quickOf()];
      const [kind, id] = screen.around.split(':');
      const center = kind && get(kind, id);
      const all = flow.relations().filter((item) => (!wanted.length || wanted.includes(item.family)) && matches([nameOf(item.kind, item.id), item.label, nameOf(item.target, item.to)]));
      const choices = Object.entries(TYPES).filter(([key]) => list(key).length).map(([key, { label }]) => `<optgroup label="${label}">${optionsHtml(list(key).map((row) => [`${key}:${row.id}`, nameIn(key, row)]).sort((a, b) => a[1].localeCompare(b[1], 'fr')), screen.around)}</optgroup>`).join('');
      const picker = `<section class="panel home-block"><div class="project-tools"><label class="list-select flow-around-choice">Autour de<select class="project-input" data-around data-focus="around"><option value="">Tout voir</option>${choices}</select></label>${center ? textButton('Ouvrir la fiche', `data-open="${escapeHtml(screen.around)}"`) : ''}</div></section>`;
      const step = (stepKind, stepId) => `<button type="button" class="project-task-title" data-act="around" data-value="${stepKind}:${escapeHtml(stepId)}">${escapeHtml(nameOf(stepKind, stepId))}</button>`;
      if (center) {
        const column = (title, items) => block(titled(title, items.length), `<ul class="flow-links">${items.map(([itemKind, itemId, label]) => `<li>${badge(itemKind, get(itemKind, itemId))}<div>${step(itemKind, itemId)}${details(TYPES[itemKind].label, label)}</div></li>`).join('') || '<li class="project-task-details">Aucun lien.</li>'}</ul>`);
        return `${picker}<div class="flow-around" data-print>${column('Cité par', all.filter((item) => item.target === kind && item.to === id).map((item) => [item.kind, item.id, item.label]))}
          <section class="panel home-block flow-center">${badge(kind, center)}<h2>${escapeHtml(nameIn(kind, center))}</h2><p class="project-task-details">${TYPES[kind].label}</p></section>${column('Relié à', all.filter((item) => item.kind === kind && item.id === id).map((item) => [item.target, item.to, item.label]))}</div>`;
      }
      const families = Object.entries(flow.FAMILIES).map(([key, label]) => [key, label, all.filter((item) => item.family === key)]).filter(([, , items]) => items.length);
      return picker + (families.length ? `<div class="project-stack" data-print>${families.map(([key, label, items]) => {
        const { html, more } = limited(items, `links:${key}`, (item) => `<li><div>${step(item.kind, item.id)} <small>${escapeHtml(item.label.toLowerCase())}</small> ${icon('arrow_forward', 'flow-arrow')} ${step(item.target, item.to)}</div></li>`, 8);
        return block(titled(label, items.length), `<ul class="flow-links">${html}</ul>${more}`);
      }).join('')}</div>` : nothing('lien'));
    }

    // --- Tâches -------------------------------------------------------------------------------------------------------

    function taskPieces(task) {
      const id = escapeHtml(task.id);
      const title = escapeHtml(nameIn('task', task));
      const off = canEdit() ? '' : ' disabled';
      const checklist = task.checklist || [];
      return {
        check: chosen ? chooser(task, nameIn('task', task)) : `<input type="checkbox" class="project-check" data-done="${id}" data-focus="done:${id}" aria-label="Terminée : ${title}"${flow.isOpen(task) ? '' : ' checked'}${off}>`,
        main: `<div class="project-task-main">${link('task', task.id)}${task.priority === 'high' ? icon('flag', 'project-task-flag').replace('aria-hidden="true"', 'role="img" aria-label="Priorité haute" title="Priorité haute"') : ''}${details(nameOf('process', task.processId), checklist.length && `${checklist.filter(({ done }) => done).length} sur ${checklist.length} cochés`, task.approvalStatus === 'rejected' && 'Refusée')}</div>`,
        people: `<span class="project-task-people" title="${escapeHtml(task.assignedBy ? `Attribuée par ${flow.partyName(task.assignedBy)}` : '')}">${escapeHtml(flow.partyName(task.assignee || (task.ownerAgentId ? `agent:${task.ownerAgentId}` : '')) || 'Sans responsable')}</span>`,
        due: `<button type="button" class="project-task-due list-due${flow.isLate(task) ? ' is-late' : flow.isOpen(task) && task.dueDate === today() ? ' is-today' : ''}" data-menu="due" data-value="${id}" data-focus="due:${id}" popovertarget="workflow-menu" aria-label="Échéance de ${title} : ${task.dueDate ? formatDay(task.dueDate) : 'aucune'}"${off}>${task.dueDate ? formatDay(task.dueDate) : 'Échéance'}</button>`,
        status: `<select class="project-status" data-status="${id}" data-focus="status:${id}" aria-label="Statut : ${title}"${off}>${optionsHtml(optionsOf('taskStatus', task.status), task.status || 'todo')}</select>`,
        menu: menuButton('item', `task:${task.id}`, nameIn('task', task))
      };
    }
    const taskClass = (task) => `${flow.isOpen(task) ? '' : ' is-done'}${chosenClass(task)}`;
    const taskAttributes = (task) => `id="flow-${escapeHtml(task.id)}" data-item="task:${escapeHtml(task.id)}"${canEdit() && !chosen ? ` draggable="true" data-drag="${escapeHtml(task.id)}"` : ''}`;
    function renderTask(task) {
      const piece = taskPieces(task);
      return `<div class="project-task is-row list-task${taskClass(task)}" ${taskAttributes(task)}>${piece.check}${piece.main}${piece.people}${piece.due}${piece.status}${piece.menu}</div>`;
    }
    function renderCard(task) {
      const piece = taskPieces(task);
      return `<article class="project-task is-card${taskClass(task)}" ${taskAttributes(task)}><div class="project-task-head">${piece.check}${piece.main}${piece.menu}</div><div class="project-task-foot">${piece.due}${piece.people}</div></article>`;
    }

    const byLink = (kind, field, empty) => () => [...[...list(kind)].sort(byName(kind)).map((row) => [row.id, nameIn(kind, row), (task) => task[field] === row.id]), ['none', empty, (task) => !get(kind, task[field])]];
    const byParty = () => {
      const values = [...new Set(rows.tasks.map((task) => task.assignee || (task.ownerAgentId ? `agent:${task.ownerAgentId}` : '')).filter(Boolean))];
      return [...values.map((value) => [value, flow.partyName(value), (task) => (task.assignee || (task.ownerAgentId ? `agent:${task.ownerAgentId}` : '')) === value]), ['none', 'Sans responsable', (task) => !(task.assignee || task.ownerAgentId)]];
    };
    const GROUPS = {
      when: ['Échéance', () => {
        const week = inDays(7);
        return [['late', 'En retard', flow.isLate], ['week', 'Cette semaine', (task) => task.dueDate && !flow.isLate(task) && task.dueDate <= week], ['later', 'Plus tard', (task) => task.dueDate > week], ['none', 'Sans échéance', (task) => !task.dueDate]];
      }],
      status: ['Statut', () => Object.entries(CODES.taskStatus).map(([key, label]) => [key, label, (task) => (task.status || 'todo') === key])],
      process: ['Processus', byLink('process', 'processId', 'Sans processus')],
      service: ['Service', byLink('service', 'serviceId', 'Sans service')],
      person: ['Responsable', byParty],
      nothing: ['Rien', () => [['all', 'Toutes', () => true]]]
    };

    function renderTasks() {
      const items = sorted('task');
      const done = items.filter((task) => !flow.isOpen(task)).length;
      const canHide = !filters.status && screen.group !== 'status';
      const shown = canHide && !screen.showsDone ? items.filter(flow.isOpen) : items;
      const groups = GROUPS[screen.group][1]().map(([key, label, test]) => ({ key: `group:${screen.group}:${key}`, label, tasks: shown.filter(test) })).filter(({ tasks }) => tasks.length);
      const toggle = done && canHide ? textButton(`${screen.showsDone ? 'Masquer' : 'Voir'} ${countOf(done, 'tâche terminée', 'tâches terminées')}`, 'data-act="done-tasks" data-focus="done-tasks"') : '';
      return `${groups.map(({ key, label, tasks }) => {
        const { html, more } = limited(tasks, key, renderTask);
        return `<details class="panel home-block list-group" data-fold="${escapeHtml(key)}"${folded.has(key) ? '' : ' open'}><summary><h2>${escapeHtml(label)}</h2><span>${tasks.length}</span>${icon('expand_more')}</summary>${html}${more}</details>`;
      }).join('') || (toggle ? '<section class="panel home-block project-empty">Aucune tâche en cours.</section>' : nothing('tâche').replace('Aucun', 'Aucune'))}${toggle ? `<div>${toggle}</div>` : ''}`;
    }

    function renderBoard() {
      const items = sorted('task');
      const columns = Object.entries(CODES.taskStatus);
      return `<div class="project-board" style="grid-template-columns:repeat(${columns.length},minmax(210px,1fr))">${columns.map(([status, label]) => {
        const tasks = items.filter((task) => (task.status || 'todo') === status);
        const { html, more } = limited(tasks, `column:${status}`, renderCard, 20);
        return `<section class="project-column" data-col="${status}" aria-label="${label}"><h3>${label} <span>${tasks.length}</span>${canEdit() ? iconButton('add', `Ajouter une tâche : ${label}`, `${gesture(() => create('task', { status }))}`) : ''}</h3>${html}${more}</section>`;
      }).join('')}</div>`;
    }

    function renderCalendar() {
      const items = kept('task');
      const month = parseYmd(`${screen.month}-01`);
      const [year, index] = [month.getFullYear(), month.getMonth()];
      const lead = (month.getDay() + 6) % 7;
      const cells = Math.ceil((lead + new Date(year, index + 1, 0).getDate()) / 7) * 7;
      const days = Array.from({ length: cells }, (_, cell) => new Date(year, index, cell - lead + 1)).map((date) => {
        const day = toYmd(date);
        const tasks = items.filter((task) => task.dueDate === day).map((task) => `<button type="button" class="project-due${flow.isLate(task) ? ' is-late' : ''}${flow.isOpen(task) ? '' : ' is-done'}" data-open="task:${escapeHtml(task.id)}" data-focus="day:${escapeHtml(task.id)}"${canEdit() ? ` draggable="true" data-drag="${escapeHtml(task.id)}"` : ''} title="${escapeHtml(nameIn('task', task))}">${escapeHtml(nameIn('task', task))}</button>`).join('');
        return `<div class="project-day${date.getMonth() === index ? '' : ' is-outside'}${day === today() ? ' is-today' : ''}" data-day="${day}"><span class="project-day-number">${date.getDate()}</span>${tasks}</div>`;
      }).join('');
      const title = month.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
      const undated = items.filter((task) => !task.dueDate && flow.isOpen(task));
      return `${block(title[0].toUpperCase() + title.slice(1), `<div class="project-month">${WEEKDAYS.map((day) => `<div class="project-weekday">${day}</div>`).join('')}${days}</div>`,
        `<div class="project-tools">${iconButton('chevron_left', 'Mois précédent', 'data-act="month" data-value="-1" data-focus="month:-1"')}${textButton('Aujourd’hui', 'data-act="month" data-value="0"')}${iconButton('chevron_right', 'Mois suivant', 'data-act="month" data-value="1" data-focus="month:1"')}</div>`)}
        ${undated.length ? block(titled('Sans échéance', undated.length), undated.map(renderTask).join('')) : ''}`;
    }

    // --- Suivi --------------------------------------------------------------------------------------------------------

    const TODO_BLOCKS = { approve: 'À valider', access: 'Accès aux logiciels', complete: 'À compléter' };
    function renderTodo() {
      const items = flow.listTodo().filter((item) => matches([item.title, item.text]) && passesQuick(item));
      if (!items.length) return isFiltered() ? nothing('point') : '<section class="panel home-block list-empty"><h2>Tout est à jour</h2><p>Les validations, les accès à revoir et les fiches incomplètes s’afficheront ici.</p></section>';
      return Object.entries(TODO_BLOCKS).map(([key, label]) => [key, label, items.filter((item) => item.block === key).sort((a, b) => Number(b.severe) - Number(a.severe))]).filter(([, , found]) => found.length).map(([key, label, found]) => {
        const { html, more } = limited(found, `todo:${key}`, ({ kind, id, title, text, severe, actions }) => `<li class="flow-todo">${get(kind, id) ? badge(kind, get(kind, id)) : `<span class="flow-kind">${icon('help')}</span>`}
          <div><button type="button" class="project-task-title" data-open="${kind}:${escapeHtml(id)}">${escapeHtml(title)}</button><p class="project-task-details">${severe ? '<span class="flow-tag is-bad">Bloquant</span> ' : ''}${escapeHtml(text)}</p></div>
          <span class="project-tools">${actions.map(([name, run], index) => `<button type="button" class="${index === actions.length - 1 ? 'btn-primary project-main-btn' : 'home-link'}" ${gesture(() => settle(run()))}>${name}</button>`).join('')}</span></li>`, 20);
        return block(titled(label, found.length), `<ul class="flow-links">${html}</ul>${more}`);
      }).join('');
    }

    /** Ouvre une vue avec ses filtres : un chiffre mène à ce qu'il compte. */
    function goTo(nextView, { filter = {}, only = [], ...state } = {}) {
      filters = { ...filter };
      box('search').value = '';
      Object.assign(screen, state);
      quick.set(nextView, new Set(only));
      show(nextView);
    }
    const toTasks = (options = {}) => () => goTo('tasks', { showsDone: false, ...options });

    /** `[libellé, valeur, geste]` ; un quatrième élément dit si la tuile est choisie. */
    const tiles = (items) => `<div class="flow-tiles">${items.map(([label, value, run, isPressed]) => `<button type="button" class="flow-tile"${isPressed === undefined ? '' : ` aria-pressed="${isPressed}"`} ${gesture(run)}><strong>${value}</strong><span>${label}</span></button>`).join('')}</div>`;

    // Couleur d'une étape touchée ; une étape qui peut attendre reste neutre.
    const IMPACT_TONES = { blocked: 'bad', unknown: 'warning', covered: 'good' };
    /** Et si un logiciel s'arrêtait, si une personne manquait ? */
    function renderWhatIf() {
      const groups = [['Un logiciel s’arrête', 'software'], ['Une personne est indisponible', 'agent']].map(([label, kind]) => [label, choices(kind).map(([id, name]) => [`${kind}:${id}`, name])]);
      const known = groups.flatMap(([, items]) => items);
      const steps = rows.processes.filter(({ status }) => status !== 'archived').flatMap(({ id }) => flow.stepsOf(id));
      if (!steps.length || !known.length) return block('Et si ?', '<p>Décrivez d’abord un processus et ses étapes, avec leur rôle et leurs logiciels : cette page en déduit ce qu’une panne ou une absence arrête.</p>');
      const isGap = (impact) => ['blocked', 'unknown'].includes(flow.impactState(impact, screen.outage));
      const fragile = known.map(([key]) => [key, flow.impactsOf(key).filter(isGap).length]).filter(([, count]) => count).sort((a, b) => b[1] - a[1]);
      if (screen.missing !== 'all:' && !known.some(([key]) => key === screen.missing)) screen.missing = (fragile[0] || known[0])[0];
      const { missing, outage } = screen;
      const isAgent = missing.startsWith('agent:');
      const outageText = labelOf('outage', outage);
      const impacts = flow.impactsOf(missing);
      const byStep = new Map(impacts.map((impact) => [impact.step.id, impact]));
      const stateOf = (stepId) => (byStep.has(stepId) ? flow.impactState(byStep.get(stepId), outage) : '');
      const gaps = impacts.filter(isGap);
      const waiting = gaps.filter(({ step }) => !flow.gapTaskOf(missing, step));
      const silent = steps.filter((step) => !(isAgent ? flow.holdersOf(step) : flow.softwareIdsOf(step)).length).length;
      const note = (text) => `<p class="project-task-details">${text}</p>`;

      const drawStep = (step, index, all, flows) => {
        const state = stateOf(step.id);
        const isLinked = index > 0 && flows.some((line) => line.fromStepId === all[index - 1].id && line.toStepId === step.id);
        return `<li class="flow-impact${state ? ` is-${state}` : ''}${isLinked ? ` is-linked${held.has(all[index - 1].id) ? ' is-cut' : ''}` : ''}">${link('step', step.id, 'flow-strong')}<small>${escapeHtml(nameOf('role', step.roleId) || nameOf('agent', step.ownerAgentId))}</small>${state
          ? `${tag('impact', state, IMPACT_TONES[state])}<small>${escapeHtml(byStep.get(step.id).solution || flow.waitText(step))}</small>` : `<small>${held.has(step.id) ? 'Attend une étape bloquée' : 'Continue'}</small>`}</li>`;
      };
      let held = new Set(); // étapes bloquées du processus dessiné, et toutes celles qui les suivent
      const processes = [...new Set(impacts.map(({ process }) => process))].filter((process) => matches([process.title, ...flow.stepsOf(process.id).map(({ title }) => title)])).map((process) => {
        const flows = flow.flowsOf(process.id);
        const blocked = flow.stepsOf(process.id).map(({ id }) => id).filter((id) => stateOf(id) === 'blocked');
        held = new Set(blocked);
        held.forEach((id) => flows.filter(({ fromStepId }) => fromStepId === id).forEach(({ toStepId }) => held.add(toStepId)));
        return block(link('process', process.id, 'flow-strong'), `<ol class="flow-impacts">${flow.stepsOf(process.id).map((step, index, all) => drawStep(step, index, all, flows)).join('')}</ol>`, held.size > blocked.length ? note('Ce qui suit une étape bloquée attend aussi.') : '');
      });

      const options = groups.map(([label, items]) => `<optgroup label="${label}">${optionsHtml(items, missing)}</optgroup>`).join('') + optionsHtml([['all:', 'Toute l’informatique']], missing);
      const durations = tiles(Object.entries(CODES.outage).map(([hours, label]) => {
        const states = impacts.map((impact) => flow.impactState(impact, Number(hours)));
        const [count, unknown] = ['blocked', 'unknown'].map((state) => states.filter((found) => found === state).length);
        return [count ? `<span class="is-late">${countOf(count, 'étape bloquée', 'étapes bloquées')}</span>` : unknown ? countOf(unknown, 'délai à fixer', 'délais à fixer') : 'rien ne bloque', label, () => { screen.outage = Number(hours); draw(); }, Number(hours) === outage];
      }));
      const tools = impacts.length ? `<div class="project-tools">${textButton('Exporter en PDF', gesture(() => opts.files.printImpacts(missing, outageText)))}${canEdit() ? `<button type="button" class="btn-primary project-main-btn" ${gesture(() => openCreated('contingencyPlan', settle(flow.saveImpactPlan(missing))))}>${flow.impactPlanOf(missing) ? 'Mettre à jour le plan' : 'Enregistrer comme plan'}</button>` : ''}</div>` : '';
      const row = (title, text, end = '') => `<li><div>${title}${note(text)}</div>${end}</li>`;
      const gapRows = gaps.map(({ step, why }) => row(link('step', step.id), `${escapeHtml(why)} ${flow.waitText(step)}.`, flow.gapTaskOf(missing, step) ? '<small>Tâche créée</small>' : ''));
      const callRows = flow.byService(impacts).map(([service, , agents]) => row(`<strong>${escapeHtml(service)}</strong>`, agents.map((agent) => `${escapeHtml(agent.displayName)} ${escapeHtml(agent.phoneInternal || agent.email || '')}`).join('<br>') || (isAgent ? 'Personne d’autre' : 'Personne n’est indiqué')));
      const fragileRows = fragile.filter(([key]) => key !== missing).slice(0, 3).map(([key, count]) => row(`<button type="button" class="project-task-title" ${gesture(() => { screen.missing = key; draw(); })}>${escapeHtml(flow.missingName(key))}</button>`, `${countOf(count, 'étape')} sans solution`));
      const listOf = (title, items, end = '') => (items.length ? block(title, `<ul class="flow-links">${items.join('')}</ul>${end}`) : '');
      return block(`Et si <select class="project-input" data-missing data-focus="missing" aria-label="Ce qui manque">${options}</select> ${isAgent ? 'était indisponible' : 's’arrêtait'}, pendant :`,
        `${durations}${missing === 'all:' ? '<p>Ce jour-là, NEXUS serait arrêté aussi : exportez ces pages à l’avance et gardez-les sur papier.</p>' : ''}${silent ? note(`Comptées comme non touchées, faute ${isAgent ? 'd’une personne qui les fait' : 'de logiciel indiqué'} : ${countOf(silent, 'étape')}.`) : ''}`, tools)
        + `<div class="flow-whatif"><div class="project-stack">${processes.join('') || block(impacts.length ? 'Aucun processus ne correspond' : 'Aucune étape touchée', note(impacts.length ? 'Changez la recherche.' : `Aucune étape ne demande ${isAgent ? 'cette personne' : missing === 'all:' ? 'de logiciel' : 'ce logiciel'}.`))}</div>
          <div class="project-stack">${impacts.length && !gaps.length ? block('Sans solution', `<p>Rien ne reste sans réponse pendant ${outageText.toLowerCase()}.</p>`) : ''}${listOf(titled('Sans solution', gaps.length), gapRows, waiting.length && canEdit() ? `<button type="button" class="project-chip" ${gesture(() => settle(flow.addGapTasks(missing, waiting)))}>${icon('add_task')}Créer ${countOf(waiting.length, 'tâche')}</button>` : '')}
          ${listOf('Qui prévenir', callRows)}${listOf('Autres points fragiles', fragileRows)}</div></div>`;
    }

    function renderFigures() {
      const [tasks, processes, plans] = [list('task').filter((row) => passes('task', row)), list('process').filter((row) => passes('process', row)), list('contingencyPlan').filter((row) => passes('contingencyPlan', row))];
      const steps = processes.flatMap(({ id }) => flow.stepsOf(id));
      const kept = Object.fromEntries(['service', 'group', 'agent'].filter((key) => filters[key]).map((key) => [key, filters[key]])); // le filtre suit jusqu'à la liste
      const count = (items, test) => items.filter(test).length;
      const bars = (title, items) => {
        const max = Math.max(1, ...items.map(([, value]) => value));
        return `<div><h3>${title}</h3><div class="flow-bars">${items.map(([label, value, run]) => { const element = run ? 'button' : 'div'; return `<${element}${run ? ` type="button" ${gesture(run)}` : ''} class="flow-bar" title="${escapeHtml(label)} : ${value}"><span>${escapeHtml(label)}</span><span class="flow-gauge"><i style="width:${(value / max) * 100}%"></i></span><b>${value}</b></${element}>`; }).join('') || '<p class="project-task-details">Rien à montrer.</p>'}</div></div>`;
      };
      const taskStatus = (status) => toTasks({ filter: { ...kept, status } });
      const toProcesses = (options = {}) => () => goTo('processes', { ...options, filter: { ...kept, ...options.filter } });
      const toPlans = (options = {}) => () => goTo('contingency', { ...options, filter: { ...kept, ...options.filter } });
      const byAgent = (read) => rows.agents.map((agent) => [agent.displayName, read(agent.id), agent.id]).filter(([, value]) => value).sort((a, b) => b[1] - a[1]).slice(0, 8);
      const risks = flow.listRisks();
      const measures = flow.measure();
      const evolution = [['process_published', 'Processus publiés'], ['process_review', 'Processus en revue'], ['step_unassigned', 'Étapes sans rôle ni agent'], ['software_without_procedure', 'Logiciels sans procédure']].map(([key, label]) => [label, flow.lastWeek(key), measures[key]]).filter(([, before]) => before);
      return block('Tâches', `${tiles([
        ['Tâches', tasks.length, toTasks({ filter: kept, showsDone: true })], ['Terminées', `${tasks.length ? Math.round((count(tasks, (task) => !flow.isOpen(task)) / tasks.length) * 100) : 0} %`, toTasks({ filter: kept, showsDone: true })], ['En retard', count(tasks, flow.isLate), toTasks({ filter: kept, only: ['late'] })],
        ['Bloquées', count(tasks, ({ status }) => status === 'blocked'), taskStatus('blocked')], ['À valider', count(tasks, ({ status }) => status === 'ready_for_review'), taskStatus('ready_for_review')], ['Priorité haute', count(tasks, (task) => task.priority === 'high' && flow.isOpen(task)), toTasks({ filter: kept, only: ['high'] })]
      ])}<div class="flow-charts">${bars('Par statut', Object.entries(CODES.taskStatus).map(([key, label]) => [label, count(tasks, (task) => (task.status || 'todo') === key), taskStatus(key)]))}
        ${bars('Par personne', byAgent((id) => count(tasks, (task) => task.ownerAgentId === id && flow.isOpen(task))).map(([name, value, id]) => [name, value, toTasks({ filter: { ...kept, agent: id } })]))}${bars('Par priorité', Object.entries(CODES.priority).reverse().map(([key, label]) => [label, count(tasks, (task) => task.priority === key)]))}</div>`)
        + block('Processus', `${tiles([
          ['Publiés', count(processes, ({ status }) => status === 'published'), toProcesses({ filter: { status: 'published' } })], ['En revue', count(processes, ({ status }) => status === 'review'), toProcesses({ filter: { status: 'review' } })], ['Incomplets', count(processes, (process) => flow.missingIn(process).length), toProcesses({ only: ['incomplete'] })],
          ['Étapes par processus', processes.length ? (steps.length / processes.length).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) : 0, toProcesses()], ['Tâches hors processus', count(tasks, (task) => !get('process', task.processId)), toTasks({ filter: kept, group: 'process' })], ['Logiciels sans procédure', measures.software_without_procedure, () => goTo('software', { only: ['bare'] })]
        ])}<div class="flow-charts">${bars('Par service', rows.services.map((service) => [service.name, count(processes, ({ serviceId }) => serviceId === service.id), toProcesses({ filter: { service: service.id } })]))}
          ${bars('Étapes par personne', byAgent((id) => count(steps, ({ ownerAgentId }) => ownerAgentId === id)).map(([name, value]) => [name, value]))}${bars('Logiciels par processus', processes.map((process) => [process.title, idList(flow.stepsOf(process.id).flatMap(flow.softwareIdsOf)).length]))}</div>
          ${risks.length ? `<h3>Passages à surveiller</h3>${table(['De', 'Vers', 'Pourquoi'], risks.map(({ from, to, causes }) => [link('step', from.id), link('step', to.id), nameList(causes)]))}` : ''}`)
        + block('Plans de contingence', tiles([
          ['Plans', plans.length, toPlans()], ['Critiques', count(plans, ({ criticality }) => criticality === 'critical'), toPlans({ only: ['critical'] })], ['Déclenchés', count(plans, ({ status }) => status === 'active'), toPlans({ filter: { status: 'active' } })],
          ['Préparation moyenne', `${plans.length ? Math.round(plans.reduce((sum, plan) => sum + flow.readinessOf(plan), 0) / plans.length) : 0} %`, toPlans()], ['Revues en retard', count(plans, QUICK.contingency[0][2]), toPlans({ only: ['late'] })], ['Jamais testés', count(plans, QUICK.contingency[1][2]), toPlans({ only: ['untested'] })]
        ])) + (evolution.length ? block('Évolution', table(['Mesure', 'Avant', 'Aujourd’hui'], evolution.map(([label, before, now]) => [label, `${before.value} <small>${formatDay(before.periodKey)}</small>`, now]))) : '');
    }

    const table = (heads, lines) => `<div class="flow-scroll"><table class="flow-table"><thead><tr>${heads.map((head) => `<th>${head}</th>`).join('')}</tr></thead><tbody>${lines.map((cells) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

    const keepsAccess = (row) => (!filters.software || row.softwareId === filters.software) && (!filters.beneficiary || row.beneficiaryType === filters.beneficiary);
    function renderAccess() {
      const isBySoftware = screen.accessBy === 'software';
      const keeps = (row) => keepsAccess(row) && matches([flow.beneficiaryOf(row), nameOf('software', row.softwareId)]);
      const accesses = rows.permissionAssignments.filter(keeps);
      const requests = rows.permissionRequests.filter((row) => keeps(row) && (filters.request ? row.status === filters.request : ['submitted', 'approved'].includes(row.status)));
      const keyOf = (row) => (isBySoftware ? row.softwareId : `${row.beneficiaryType}:${row.beneficiaryId}`);
      const nameOfRow = (row) => (isBySoftware ? nameOf('software', row.softwareId) || 'Logiciel supprimé' : flow.beneficiaryOf(row));
      const entries = [...new Map([...accesses, ...requests].map((row) => [keyOf(row), row]))].sort((a, b) => nameOfRow(a[1]).localeCompare(nameOfRow(b[1]), 'fr'));
      const cell = (value, tone = '') => (value ? `<span class="${tone ? `flow-tag is-${tone}` : ''}">${value}</span>` : '<span class="flow-count">0</span>');
      const segment = (key, label) => `<button type="button" data-act="access-by" data-value="${key}" data-focus="access-by:${key}" aria-pressed="${screen.accessBy === key}">${label}</button>`;
      const lines = entries.map(([key, row]) => {
        const own = accesses.filter((access) => keyOf(access) === key);
        const asked = requests.filter((request) => keyOf(request) === key);
        const name = isBySoftware ? link('software', row.softwareId) || escapeHtml(nameOfRow(row)) : beneficiary(row) + details(nameList(idList([...own, ...asked].map(({ softwareId }) => nameOf('software', softwareId)))));
        return [name, cell(own.filter((access) => access.status === 'active' && !flow.isExpired(access)).length), cell(own.filter((access) => access.status === 'review_due').length, 'warning'), cell(own.filter(flow.isExpired).length, 'bad'), cell(asked.length)];
      });
      return block('Qui a accès à quoi', lines.length ? table([isBySoftware ? 'Logiciel' : 'Personne ou groupe', 'Actives', 'À revoir', 'Expirées', 'Demandes'], lines) : '<p class="project-task-details">Aucun accès ne correspond.</p>',
        `<div class="project-segment" role="group" aria-label="Présenter">${segment('software', 'Par logiciel')}${segment('person', 'Par personne ou groupe')}</div>`);
    }

    const HIDDEN_LOGS = ['permission-audit', 'metric', 'layout'];
    function renderJournal() {
      const entries = rows.audit.filter((entry) => !HIDDEN_LOGS.includes(entry.entityType) && (!filters.entity || entry.entityType === filters.entity) && (!filters.author || entry.byUserId === filters.author)
        && matches([actionLabel(entry.action), nameOf(entry.entityType, entry.entityId), entry.payload?.name, flow.userName(entry.byUserId)])).sort((a, b) => Number(b.createdAt) - Number(a.createdAt));
      if (!entries.length) return nothing('événement');
      const limit = limits.get('journal') || PAGE_SIZE;
      const days = new Map();
      entries.slice(0, limit).forEach((entry) => { const day = toYmd(new Date(Number(entry.createdAt))); days.set(day, [...(days.get(day) || []), entry]); });
      const describe = (entry) => {
        const changes = TYPES[entry.entityType] ? flow.historyOf(entry.entityType, entry.entityId).find(({ at, changes: found }) => found.length && Math.abs(at - Number(entry.createdAt)) < 100)?.changes : null;
        if (changes && entry.action === 'update') return changes.map(parts.describeChange).join(', ');
        const labels = (entry.payload?.fields || []).map((key) => TYPES[entry.entityType] && fieldOf(entry.entityType, key)?.[1]).filter(Boolean);
        const undone = entry.action === 'undo' && entry.payload?.action ? ` : ${actionLabel(entry.payload.action).toLowerCase()}` : '';
        return escapeHtml(`${actionLabel(entry.action)}${labels.length ? ` : ${nameList(labels)}` : ''}${undone}`);
      };
      return [...days].map(([day, items]) => block(['Aujourd’hui', 'Hier'].includes(formatDay(day)) ? formatDay(day) : parseYmd(day).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(/^./, (letter) => letter.toUpperCase()), `<ul class="flow-links">${items.map((entry) => {
        const author = flow.userName(entry.byUserId) || 'Auteur inconnu';
        const name = TYPES[entry.entityType] ? link(entry.entityType, entry.entityId) || `<strong>${escapeHtml(entry.payload?.name || TYPES[entry.entityType].label)}</strong>` : '<strong>Workflow</strong>';
        return `<li>${opts.renderPeople([{ userId: entry.byUserId, name: author }], 1)}<div>${name}<p class="project-task-details">${escapeHtml(author)}, ${new Date(Number(entry.createdAt)).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}. ${describe(entry)}</p></div></li>`;
      }).join('')}</ul>`)).join('') + (entries.length > limit ? textButton(`Afficher la suite (${entries.length - limit})`, `data-act="more" data-value="journal" data-size="${limit + PAGE_SIZE}"`) : '');
    }

    const DRAWINGS = { organigram: renderOrganigram, organization: renderTree, map: renderLinks, tasks: renderTasks, kanban: renderBoard, timeline: renderCalendar, governance: renderTodo, whatif: renderWhatIf, analytics: renderFigures, permissions: renderAccess, journal: renderJournal };

    // --- Page ---------------------------------------------------------------------------------------------------------

    function renderSummary(part) {
      const late = (label, run) => `<button type="button" class="list-late" data-focus="late" ${gesture(run)}>${label}</button>`;
      if (part === 'supervision') {
        const todo = flow.listTodo();
        const severe = todo.filter((item) => item.severe).length;
        return `<span>${todo.length ? `${countOf(todo.length, 'point')} à traiter` : 'Tout est à jour'}</span>${severe ? late(countOf(severe, 'bloquant'), () => goTo('governance', { only: ['severe'] })) : ''}`;
      }
      if (part === 'pilotage') {
        const open = rows.tasks.filter(flow.isOpen);
        const lateCount = open.filter(flow.isLate).length;
        return `<span>${countOf(open.length, 'tâche')} à faire</span>${lateCount ? late(`${lateCount} en retard`, toTasks({ only: ['late'] })) : ''}`;
      }
      return `<span>${[[rows.services, 'service', 'services'], [rows.agents, 'agent', 'agents'], [rows.processes, 'processus', 'processus']].filter(([items]) => items.length).map(([items, one, many]) => countOf(items.length, one, many)).join(', ')}</span>`;
    }

    /** Ce que la même recherche trouve ailleurs dans Workflow. */
    function renderElsewhere() {
      if (!readQuery()) return '';
      const found = Object.entries(HOME_VIEW).filter(([kind, home]) => kind !== kindOf() && home !== view && opts.isViewAllowed(home)).map(([kind, home]) => [kind, home, list(kind).filter((row) => matches(textsOf(kind, row))).length]).filter(([, , count]) => count);
      return found.length ? `<p class="flow-found"><span>Aussi trouvé :</span>${found.map(([kind, home, count]) => `<button type="button" class="project-chip" data-view="${home}" data-focus="found:${kind}">${icon(TYPES[kind].icon)}${countOf(count, TYPES[kind].label.toLowerCase(), TYPES[kind].plural)}</button>`).join('')}</p>` : '';
    }

    function isBlank(part) {
      if (part === 'structure') return ![rows.communities, rows.services, rows.groups, rows.agents].some((items) => items.length);
      if (part === 'supervision') return ![rows.processes, rows.audit, rows.contingencyPlans, rows.permissionAssignments, rows.tasks].some((items) => items.length);
      return !list(kindOf()).length;
    }

    /** Redessine avec les données déjà lues ; le clavier, la saisie et le défilement restent où ils étaient. */
    function draw() {
      if (!isBound || !view) return;
      if (!opts.isViewAllowed(view)) view = firstView();
      const part = partOf(view);
      const kind = kindOf();
      const focused = root().contains(document.activeElement) ? document.activeElement.dataset.focus : '';
      gestures = [];
      if (chosen) chosen.forEach((id) => { if (!get(kind, id)) chosen.delete(id); });
      box('summary').innerHTML = renderSummary(part);
      const todo = flow.listTodo().length;
      box('parts').innerHTML = Object.entries(PARTS).filter(([key]) => allowedViews(key).length).map(([key, [label, name]]) => `<button type="button" id="workflow-group-${key}" class="workflow-group-tab" data-group="${key}" data-focus="group:${key}" aria-pressed="${key === part}">${icon(name)}${label}${key === 'supervision' && todo ? `<span class="flow-badge" aria-label="${todo} à traiter">${todo}</span>` : ''}</button>`).join('');
      const add = box('add');
      add.classList.toggle('hidden', !canEdit() || part === 'supervision');
      add.textContent = kindOf() ? newLabel(kindOf()) : 'Ajouter';
      if (kindOf()) add.removeAttribute('popovertarget'); else add.setAttribute('popovertarget', 'workflow-menu');
      const blank = isBlank(part);
      box('tools').classList.toggle('hidden', blank && part !== 'referentiels' && part !== 'processes');
      box('quick').innerHTML = (QUICK[view] || []).map(([key, label]) => `<button type="button" class="project-chip" data-quick="${key}" data-focus="quick:${key}" aria-pressed="${quickOf().has(key)}">${label}</button>`).join('');
      const count = activeFilters().length;
      box('filter-button').classList.toggle('hidden', !filtersOf().length);
      box('filter-button').classList.toggle('is-active', count > 0);
      box('filter-button').lastElementChild.textContent = count ? `Filtrer (${count})` : 'Filtrer';
      box('clear').classList.toggle('hidden', !(count || quickOf().size || box('search').value.trim()));
      box('views').innerHTML = allowedViews(part).map((key) => `<button type="button" id="workflow-view-${key}" data-view="${key}" data-focus="view:${key}" aria-pressed="${key === view}">${icon(VIEWS[key][1])}${VIEWS[key][0]}</button>`).join('');
      box('group').parentElement.classList.toggle('hidden', view !== 'tasks');
      box('group').innerHTML = optionsHtml(Object.entries(GROUPS).map(([key, [label]]) => [key, label]), screen.group);
      box('sort').parentElement.classList.toggle('hidden', !kind || view === 'timeline');
      if (kind) box('sort').innerHTML = optionsHtml(sortsOf(kind).map((key) => [key, SORTS[key][0]]), sortOf(kind));
      box('entry').classList.toggle('hidden', part !== 'pilotage' || !canEdit());
      const [title, text, first] = EMPTY[part];
      const firstKind = part === 'referentiels' || part === 'processes' ? kind : first;
      global.TaskMDAUI.patchHtml(box('content'), renderElsewhere() + (blank ? `<section class="panel home-block list-empty"><h2>${title}</h2><p>${text}</p>${firstKind && canEdit() ? `<button type="button" class="btn-primary project-main-btn" ${gesture(() => create(firstKind))}>${newLabel(firstKind)}</button>` : ''}</section>`
        : DRAWINGS[view] ? DRAWINGS[view]() : renderList(kind)));
      renderChoice(kind);
      if (focused && !root().contains(document.activeElement)) root().querySelector(`[data-focus="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
    }

    function renderChoice(kind) {
      const bar = box('choice');
      bar.classList.toggle('hidden', !chosen);
      if (!chosen) return;
      const off = chosen.size ? '' : ' disabled';
      bar.innerHTML = `<strong role="status">${chosen.size ? countOf(chosen.size, 'élément choisi', 'éléments choisis') : 'Cochez des éléments'}</strong>${textButton('Tout choisir', 'data-act="choose-all" data-focus="choose-all"')}
        ${kind === 'task' ? `<select class="project-input" data-choice-status data-focus="choice-status" aria-label="Changer le statut"${off}><option value="">Changer le statut</option>${optionsHtml(Object.entries(CODES.taskStatus))}</select>` : ''}
        ${textButton('Supprimer', `data-act="choice-delete" data-focus="choice-delete"${off}`, 'is-danger')}${iconButton('close', 'Terminer la sélection', 'data-act="choice-end"')}`;
    }

    // --- Gestes -------------------------------------------------------------------------------------------------------

    const firstView = () => [opts.getDefaultView(), ...Object.keys(VIEWS)].find((key) => VIEWS[key] && opts.isViewAllowed(key));
    function show(nextView) {
      view = VIEWS[nextView] && opts.isViewAllowed(nextView) ? nextView : firstView();
      const part = partOf(view);
      lastViews[part] = view;
      chosen = null;
      opts.onPartShown(part);
      if (view === 'analytics') flow.saveMetrics();
      draw();
    }
    function showPart(part) {
      const views = allowedViews(PARTS[part] ? part : 'structure');
      show([lastViews[part], opts.getDefaultView()].find((key) => views.includes(key)) || views[0] || firstView());
    }

    /** Nouvelle fiche ; le service retenu dans les filtres est repris. */
    function create(kind, values = {}) {
      const hasService = filters.service && FIELDS[kind].some(([key]) => key === 'serviceId');
      opts.compose(kind, { ...(hasService ? { serviceId: filters.service } : {}), ...values });
    }

    const setStatus = (id, status) => settle(flow.change('task', id, { status }));
    const setDue = (id, dueDate) => settle(flow.change('task', id, { dueDate }, `« ${nameOf('task', id)} » : ${dueDate ? formatDay(dueDate).toLowerCase() : 'sans échéance'}`));

    async function removeItems(kind, ids) {
      const { blocked, notes } = flow.describeRemoval(kind, ids, kind === 'software' ? await opts.loadSoftwareTasks() : []);
      if (blocked) {
        opts.notify(blocked);
        return;
      }
      if (notes.length && !await global.TaskMDAUI.askDelete(`${ids.length > 1 ? `Supprimer ces ${ids.length} éléments ?` : `Supprimer « ${nameOf(kind, ids[0])} » ?`}\n${notes.join(' ')}`)) return;
      const result = await settle(flow.remove(kind, ids));
      if (result.ok && chosen) { chosen.clear(); draw(); }
    }

    async function startPlan(id) {
      const count = flow.actionsOf(id).length;
      const text = count ? `${countOf(count, 'tâche urgente sera créée', 'tâches urgentes seront créées')}, une par action.` : 'Ce plan n’a aucune action : aucune tâche ne sera créée.';
      if (await global.TaskMDAUI.askConfirm(`Déclencher « ${nameOf('contingencyPlan', id)} » ?\n${text}`, { confirmLabel: 'Déclencher' })) await settle(flow.startPlan(id));
    }

    /** Une question à un seul champ, puis le geste. */
    async function askOne(title, field, run, confirmLabel = 'Valider') {
      const answer = await global.TaskMDAUI.ask({ title, fields: [{ name: 'value', required: true, ...field }], confirmLabel });
      return answer?.value ? settle(run(answer.value)) : null;
    }
    const toOptions = (choices) => choices.map(([value, label]) => ({ value, label }));

    async function openCreated(kind, saving) {
      const result = await saving;
      if (result?.ok && result.id) opts.open(kind, result.id);
    }
    const askVariant = (id) => openCreated('template', askOne(`Variante de « ${nameOf('template', id)} »`, { label: 'Nom', value: `${nameOf('template', id)}, variante` }, (name) => flow.createVariant(id, name), 'Créer'));
    const askProcess = (id) => openCreated('process', askOne(`Processus depuis « ${nameOf('template', id)} »`, { label: 'Nom', value: nameOf('template', id) }, (title) => flow.createFromTemplate(id, title), 'Créer'));

    async function showLinks(kind, id) {
      await opts.closeSheet();
      screen.around = `${kind}:${id}`;
      quick.delete('map');
      box('search').value = '';
      show('map');
    }

    async function showWhatIf(missing) {
      await opts.closeSheet();
      screen.missing = missing;
      box('search').value = '';
      show('whatif');
    }

    /** Actions d'un élément, dans la liste comme dans la fiche. */
    function actionsOf(kind, id, isOpen = false) {
      const row = get(kind, id);
      const editable = canEdit();
      const extra = {
        service: () => [
          ['person_add', 'Ajouter un agent', () => create('agent', { serviceId: id })],
          ['add_link', 'Relier à un service', () => askOne(`Relier « ${row.name} »`, { label: 'Service', type: 'select', options: toOptions(rows.services.filter((other) => other.id !== id && !idList(row.relatedServiceIds).includes(other.id)).map((other) => [other.id, other.name])) },
            (other) => flow.change('service', id, { relatedServiceIds: [...idList(row.relatedServiceIds), other] }, 'Services reliés'), 'Relier')]
        ],
        task: () => [flow.isOpen(row) && ['verified', 'Approuver', () => setStatus(id, 'approved')]],
        procedure: () => [['add_task', 'Ajouter une tâche', () => create('task', { linkedProcedureId: id })]],
        software: () => [['add_task', 'Ajouter une tâche', () => create('task', { linkedSoftwareIds: [id] })]],
        process: () => [
          ['add_task', 'Ajouter une tâche', () => create('task', { processId: id, serviceId: row.serviceId || null })], ['draft', 'paused'].includes(row.status) && ['rate_review', 'Soumettre en revue', () => settle(flow.submitProcess(id))],
          ['content_copy', 'Créer un modèle', () => openCreated('template', settle(flow.createTemplate(id)))], changeStatus()
        ],
        template: () => [
          ['library_add', 'Créer un processus', () => askProcess(id)], ['call_split', 'Créer une variante', () => askVariant(id)],
          { draft: ['publish', 'Publier', () => settle(flow.setTemplateStatus(id, 'published'))], published: ['archive', 'Archiver', () => settle(flow.setTemplateStatus(id, 'archived'))], archived: ['unarchive', 'Réactiver', () => settle(flow.setTemplateStatus(id, 'draft'))] }[row.status || 'draft']
        ],
        contingencyPlan: () => [flow.activationOf(id) ? ['task_alt', 'Clore la crise', () => settle(flow.closePlan(id))] : ['warning', 'Déclencher', () => startPlan(id)], !flow.activationOf(id) && changeStatus()]
      };
      const changeStatus = () => ['tune', 'Changer le statut', () => askOne(`Statut de « ${nameIn(kind, row)} »`, { label: 'Statut', type: 'select', value: row.status, options: toOptions(optionsOf(STATUS_CODES[kind], row.status).filter(([key]) => kind !== 'contingencyPlan' || key !== 'active')) }, (status) => flow.change(kind, id, { status }))];
      return [
        !isOpen && ['open_in_full', 'Ouvrir', () => opts.open(kind, id)],
        ['hub', 'Voir ses liens', () => showLinks(kind, id)],
        ['software', 'agent'].includes(kind) && opts.isViewAllowed('whatif') && ['alt_route', kind === 'agent' ? 'Et si cette personne manquait ?' : 'Et si ce logiciel s’arrêtait ?', () => showWhatIf(`${kind}:${id}`)],
        kind === 'task' && ['add_task', 'Créer la tâche dans Tâches', () => opts.openDatedTask(row)],
        ...(editable ? extra[kind]?.() || [] : []),
        opts.files.hasSheet(kind) && ['picture_as_pdf', 'Exporter la fiche en PDF', () => opts.files.printSheet(kind, id)],
        kind === 'contingencyPlan' && ['download', 'Exporter la fiche (tableur)', () => opts.files.savePlan(id)],
        ...(editable ? [null, ['delete', 'Supprimer', () => removeItems(kind, [id]), true]] : [])
      ];
    }

    function pageActions() {
      const printable = { organigram: 'Organigramme', organization: 'Arbre', map: 'Liens' }[view];
      return [
        kindOf() && canEdit() && ['check_box', 'Choisir plusieurs éléments', () => { chosen = new Set(); draw(); box('choice').querySelector('button').focus(); }],
        printable && ['picture_as_pdf', `Exporter en PDF : ${printable.toLowerCase()}`, () => askPrint(printable)],
        partOf(view) === 'supervision' && ['download', 'Exporter les accès (tableur)', () => opts.files.saveAccess(keepsAccess)],
        ['download', 'Exporter Workflow', askExport],
        ...(canEdit() ? [['upload', 'Importer dans Workflow', askImport], null, ['sync', 'Relier les agents à leur compte', () => settle(flow.linkAccounts())]] : []),
        ...(flow.isAdmin() ? [['science', 'Ajouter le jeu d’exemple', askSample]] : [])
      ];
    }

    async function askPrint(title) {
      const element = box('content').querySelector('[data-print]');
      if (!element) { opts.notify('Rien à exporter'); return; }
      const answer = await global.TaskMDAUI.ask({ title: `${title} en PDF`, fields: [{ name: 'size', label: 'Feuille', type: 'select', value: 'auto', options: toOptions([['auto', 'Choisie selon la taille'], ['portrait', 'Portrait'], ['landscape', 'Paysage']]) }], confirmLabel: 'Créer le PDF' });
      if (answer) opts.files.printView(title, element, answer.size);
    }
    async function askExport() {
      const answer = await global.TaskMDAUI.ask({ title: 'Exporter Workflow', confirmLabel: 'Exporter', fields: [{ name: 'content', label: 'Contenu', type: 'select', value: 'model:json', options: toOptions([
        ['model:json', 'Toute l’organisation et les processus (données JSON)'], ['governance:csv', 'Validations et accès (tableur)'], ['governance:json', 'Validations et accès (données JSON)'], ['synthesis:csv', 'Synthèse des processus (tableur)']]) }] });
      if (answer) opts.files.saveFile(...answer.content.split(':'));
    }
    /** Avant d'écrire, montre tout ce qui s'ajoute et ce qui est déjà là. */
    async function askImport() {
      const [file] = await opts.pickFiles('.json,application/json', false);
      if (!file) return;
      const data = await file.text().then(JSON.parse).catch(() => null);
      const model = flow.compareModel(data);
      if (!model.added.length) {
        opts.notify(model.known.length ? 'Tout le contenu de ce fichier est déjà dans Workflow' : 'Ce fichier ne contient pas de données Workflow');
        return;
      }
      const describe = (entries) => Object.keys(TYPES).map((kind) => [kind, entries.filter(([type]) => type === kind).map(([, name]) => name)]).filter(([, names]) => names.length)
        .map(([kind, names]) => `${TYPES[kind].label} (${names.length}) : ${names.join(', ')}`).join('\n');
      const added = model.added.map(([kind, row]) => [kind, nameIn(kind, row)]);
      const question = `Importer ${countOf(added.length, 'fiche')} dans Workflow ?\n${describe(added)}${model.known.length ? `\n\nDéjà là, laissé tel quel :\n${describe(model.known)}` : ''}\n\nLes processus, modèles et plans arrivent en brouillon. L’import est partagé avec l’équipe, et s’annule d’un clic juste après.`;
      if (await global.TaskMDAUI.askConfirm(question, { confirmLabel: 'Importer' })) await settle(flow.importModel(model));
    }
    async function askSample() {
      if (await global.TaskMDAUI.askConfirm('Ajouter le jeu d’exemple ?\nDes services, agents, processus et tâches fictifs s’ajoutent aux vôtres, sans rien remplacer, y compris chez vos collègues. À réserver aux essais.', { confirmLabel: 'Ajouter' })) await settle(flow.addSample());
    }

    const MENUS = {
      page: pageActions,
      add: () => ['service', 'agent', 'group', 'community'].map((kind) => [TYPES[kind].icon, TYPES[kind].label, () => create(kind)]),
      item(value) { const [kind, id] = value.split(/:(.*)/); return actionsOf(kind, id); },
      due(id) {
        const monday = inDays(((8 - new Date().getDay()) % 7) || 7);
        return [
          ['today', 'Aujourd’hui', () => setDue(id, today())], ['event', 'Demain', () => setDue(id, inDays(1))], ['next_week', `Lundi ${parseYmd(monday).getDate()}`, () => setDue(id, monday)],
          ['edit_calendar', 'Choisir une date…', () => askOne(`Échéance de « ${nameOf('task', id)} »`, { label: 'Date', type: 'date', value: get('task', id).dueDate || '' }, (date) => flow.change('task', id, { dueDate: date }))],
          ...(get('task', id).dueDate ? [null, ['event_busy', 'Sans échéance', () => setDue(id, '')]] : [])
        ];
      }
    };

    const ACTIONS = {
      clear: clearFilters,
      more: (key, { size }) => { limits.set(key, Number(size)); draw(); },
      zoom: (step) => { screen.zoom = step === '0' ? 1 : Math.min(1.5, Math.max(0.5, Math.round((screen.zoom + Number(step)) * 10) / 10)); draw(); },
      fold: (all) => { folded.clear(); if (all) [rows.communities, rows.services, rows.groups].flat().forEach(({ id }) => folded.add(id)); draw(); },
      around: (value) => { screen.around = value; draw(); },
      month: (step) => { const month = step === '0' ? new Date() : parseYmd(`${screen.month}-01`); month.setDate(1); month.setMonth(month.getMonth() + Number(step)); screen.month = toYmd(month).slice(0, 7); draw(); },
      'done-tasks': () => { screen.showsDone = !screen.showsDone; draw(); },
      'access-by': (key) => { screen.accessBy = key; draw(); },
      'choose-all': () => { const ids = sorted(kindOf()).map(({ id }) => id); chosen = new Set(chosen.size === ids.length ? [] : ids); draw(); },
      'choice-delete': () => removeItems(kindOf(), [...chosen]),
      'choice-end': () => { chosen = null; draw(); }
    };

    function onClick(event) {
      const button = event.target.closest('button');
      if (!button) return;
      const { dataset } = button;
      if (button.closest('summary')) event.preventDefault();
      if ('menuAction' in dataset) void menu.run(dataset.menuAction);
      else if (dataset.menu) { if (dataset.menu !== 'add' || !kindOf()) menu.fill(button, MENUS[dataset.menu](dataset.value)); else create(kindOf()); }
      else if (dataset.part === 'filter-button') renderFilters();
      else if (dataset.run) void gestures[Number(dataset.run)]();
      else if (dataset.open) { const [kind, id] = dataset.open.split(/:(.*)/); opts.open(kind, id); }
      else if (dataset.group) showPart(dataset.group);
      else if (dataset.view) show(dataset.view);
      else if (dataset.quick) { if (!quickOf().delete(dataset.quick)) quickOf().add(dataset.quick); draw(); }
      else if (dataset.act) void ACTIONS[dataset.act](dataset.value, dataset);
    }

    async function onChange({ target }) {
      const { dataset, value } = target;
      if (dataset.filter) { filters[dataset.filter] = value; limits.clear(); draw(); }
      else if (dataset.part === 'group') { screen.group = value; draw(); }
      else if (dataset.part === 'sort') { screen[kindOf() === 'task' ? 'taskSort' : 'sort'] = value; draw(); }
      else if ('around' in dataset) { screen.around = value; draw(); }
      else if ('missing' in dataset) { screen.missing = value; draw(); }
      else if (dataset.choose) { chosen[target.checked ? 'add' : 'delete'](dataset.choose); draw(); }
      else if ('choiceStatus' in dataset && value) {
        const ids = [...chosen];
        const result = await settle(flow.changeMany('task', ids, { status: value }, `${countOf(ids.length, 'tâche')} : ${labelOf('taskStatus', value).toLowerCase()}`));
        if (result.ok && chosen) { chosen.clear(); draw(); }
      } else if (dataset.status || dataset.done) {
        const id = dataset.status || dataset.done;
        const result = await setStatus(id, dataset.status ? value : target.checked ? 'done' : 'todo');
        if (!result.ok && get('task', id)) { // refusé : la case ou la liste revient à l'état enregistré
          if (dataset.status) target.value = get('task', id).status;
          else target.checked = !flow.isOpen(get('task', id));
        }
      }
    }

    async function addQuickTask(input) {
      const title = input.value.trim();
      if (!title) return;
      input.value = '';
      const [me] = flow.myAgents();
      const result = await settle(flow.create('task', { title, ownerAgentId: me?.id || null, serviceId: filters.service || me?.serviceId || null }, 'Tâche ajoutée'));
      if (!result.ok) input.value = title;
    }

    function bindDragAndDrop(content) {
      const targetOf = (event) => dragged && event.target.closest('[data-col], [data-day]');
      const mark = (target) => content.querySelectorAll('.is-target').forEach((node) => { if (node !== target) node.classList.remove('is-target'); });
      content.addEventListener('dragstart', (event) => {
        const node = event.target.closest?.('[data-drag]');
        if (!node) return;
        dragged = node.dataset.drag;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', nameOf('task', dragged));
      });
      content.addEventListener('dragover', (event) => {
        const target = targetOf(event);
        mark(target);
        if (!target) return;
        event.preventDefault();
        target.classList.add('is-target');
      });
      content.addEventListener('dragend', () => { dragged = ''; mark(null); });
      content.addEventListener('drop', (event) => {
        const target = targetOf(event);
        const id = dragged;
        dragged = '';
        mark(null);
        if (!target) return;
        event.preventDefault();
        const task = get('task', id);
        if (target.dataset.col && target.dataset.col !== task.status) void setStatus(id, target.dataset.col);
        else if (target.dataset.day && target.dataset.day !== task.dueDate) void setDue(id, target.dataset.day);
      });
    }

    function bindDom() {
      isBound = true;
      const element = root();
      element.innerHTML = `
        <header class="project-header">
          <div class="list-heading"><h2 class="section-title">Workflow</h2><p class="list-summary" data-part="summary"></p></div>
          <button type="button" class="btn-primary project-main-btn" data-part="add" data-menu="add" data-focus="add"></button>
          <button type="button" class="project-icon-btn" data-menu="page" data-focus="page" popovertarget="workflow-menu" aria-label="Autres actions" title="Autres actions">${icon('more_horiz')}</button>
        </header>
        <div class="flow-parts" data-part="parts" role="group" aria-label="Parties de Workflow"></div>
        <div class="project-stack list-tools" data-part="tools">
          <div class="project-tools">
            <input type="search" class="project-input is-search" data-part="search" placeholder="Rechercher dans Workflow" aria-label="Rechercher dans Workflow">
            <div class="project-tools" data-part="quick" role="group" aria-label="Filtres rapides"></div>
            <button type="button" class="project-chip" data-part="filter-button" popovertarget="workflow-filters">${icon('tune')}<span>Filtrer</span></button>
            <button type="button" class="home-link hidden" data-part="clear" data-act="clear">Effacer les filtres</button>
          </div>
          <div class="project-tools">
            <div class="project-segment" data-part="views" role="group" aria-label="Présentation"></div>
            <div class="project-tools-end">
              <label class="list-select">Grouper par<select class="project-input" data-part="group"></select></label>
              <label class="list-select">Trier par<select class="project-input" data-part="sort"></select></label>
            </div>
          </div>
        </div>
        <label class="flow-entry" data-part="entry">${icon('add')}<input data-quick-task placeholder="Ajouter une tâche, puis Entrée" aria-label="Ajouter une tâche" autocomplete="off"></label>
        <div class="project-stack" data-part="content"></div>
        <div class="list-choice hidden" data-part="choice" role="group" aria-label="Actions sur les éléments choisis"></div>
        <div id="workflow-menu" class="popup-menu list-menu" popover></div>
        <div id="workflow-filters" class="popup-menu list-filters" popover></div>`;
      element.addEventListener('click', onClick);
      element.addEventListener('change', (event) => void onChange(event));
      box('search').addEventListener('input', () => { limits.clear(); draw(); });
      element.addEventListener('toggle', ({ target }) => { if (target.dataset?.fold) folded[target.open ? 'delete' : 'add'](target.dataset.fold); }, true);
      element.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && 'quickTask' in event.target.dataset) { event.preventDefault(); void addQuickTask(event.target); }
        if (event.key !== 'Escape' || !chosen || element.querySelector(':popover-open')) return;
        event.stopPropagation();
        chosen = null;
        draw();
      });
      bindDragAndDrop(box('content'));
    }

    /** Relit les données, puis affiche la dernière vue, ou celle d'ouverture. */
    async function render() {
      if (!isBound) bindDom();
      await flow.load();
      if (!view) show(firstView());
      else draw();
    }

    return { render, draw, show, showPart, actionsOf, showLinks, parts, startPlan, askProcess, askVariant, removeItems };
  }

  global.TaskMDAWorkflowScreen = { createModule, PARTS, createMenu, icon, escapeHtml, optionsHtml, textButton, iconButton, tag, details, newLabel };
}(window));
