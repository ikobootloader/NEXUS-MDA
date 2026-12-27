/**
 * Rubriques en liste (Projets, Tâches, Calendrier, Documents, Notes, Messagerie, Fil d'info, État du SI, RGPD) : même résumé, même barre d'outils, modification dans la liste,
 * choix multiple et archives. Projets et Tâches sont décrits ici ; les autres rubriques s'ajoutent par `addSections`.
 */
(function (global) {
  'use strict';

  const { STATUSES, countOf, icon, capitalize, startOfDay, describeDate, toDeadline } = global.TaskMDAProjectScreen;
  const PROJECT_STATUSES = [['en-cours', 'En cours'], ['planifie', 'Planifié'], ['urgent', 'Urgent'], ['termine', 'Terminé']];
  const PRIORITIES = [['critique', 'Critique'], ['haute', 'Haute'], ['normale', 'Normale'], ['basse', 'Basse']];
  const URGENCIES = [['high', 'Urgente'], ['medium', 'Normale'], ['low', 'Basse']];
  const PAGE_SIZE = 50;
  const PROJECTS_SIZE = 24;
  const GROUP_KEY = 'taskmda_tasks_group';
  const SORT_KEY = 'taskmda_dashboard_sort_mode';
  const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

  const byId = (id) => document.getElementById(id);
  const isDone = (item) => item.status === 'termine';
  const byName = (a, b) => String(a || '').localeCompare(String(b || ''), 'fr', { sensitivity: 'base' });
  const rankOf = (list, value) => list.findIndex(([key]) => key === value);
  /** Les éléments sans échéance restent à la fin, dans les deux sens. */
  const byTime = (a, b, direction = 1) => {
    const [first, second] = [Number.isFinite(a), Number.isFinite(b)];
    return first && second ? (a - b) * direction : Number(second) - Number(first);
  };

  function createModule(opts) {
    const { escapeHtml, toYmd } = opts;
    let calendarMonth = startOfDay(new Date());
    let calendarByYear = false;
    let dragged = null; // { section, item, day, value }
    let menuButton = null;
    let menuActions = [];

    // --- Ce qui distingue les rubriques. Tout le reste est commun. ------------------------------------------------------

    const endOf = ({ project }) => opts.getProjectDeadline(project).end ?? NaN;
    const dueOf = (task) => opts.getTaskEffectiveDueTimestamp(task);
    const isTaskLate = (task) => opts.getTaskDueStatus(task).isOverdue;
    const dueClass = (task) => (isTaskLate(task) ? ' is-late' : opts.getTaskDueStatus(task).isDueToday ? ' is-today' : '');
    const stateOf = (task) => tasks.states.get(task.sourceProjectId);
    const isStandalone = (task) => task.sourceType === 'standalone';
    const canEditTask = (task) => isStandalone(task) || opts.canEditTask(task, stateOf(task));
    const canChangeTask = (task) => isStandalone(task) || opts.canChangeStatus(task, stateOf(task));
    const canDeleteTask = (task) => isStandalone(task) || opts.canDeleteTask(task, stateOf(task));
    const refOf = (task) => opts.buildTaskRef(task);
    const listThemes = (items, read) => [...new Set(items.flatMap(read))].sort(byName).map((theme) => [theme, theme]);

    /** État d'une rubrique, et ce qu'elle fait tant qu'elle ne précise rien d'autre. */
    const newState = () => ({
      quick: new Set(), choices: {}, limits: new Map(), chosen: null, archivesOpen: false, items: [], archived: [], turn: 0, unsent: 0,
      suffix: '',
      sorts: {},
      actions: {},
      keepsMenu: true, // le menu de la page reste disponible quand la rubrique est vide
      isDone: () => false,
      isLate: () => false,
      isFirst: () => false,
      isArchived: () => false,
      isAllowed: () => true,
      canChoose: () => true,
      canCreate: () => true,
      canDrop: () => true,
      showsDone: () => false,
      showsSort: () => true,
      showsTools: () => false, // la barre d'outils reste affichée même sans élément
      drawsEmpty: () => false, // la présentation s'affiche même sans élément
      renderEnd: () => '',
      onLoaded() {},
      onRendered() {},
      onFiltered() {},
      bind() {}
    });

    const projects = {
      ...newState(),
      key: 'projects', root: 'projects-list', content: 'projects-container', word: 'projet', suffix: '', title: 'Projets', create: 'Nouveau projet', search: 'Rechercher un projet',
      views: [['grid', 'grid_view', 'Cartes'], ['list', 'view_list', 'Liste']],
      viewId: (view) => `projects-view-${view}`,
      getView: opts.getProjectsView,
      setView: opts.setProjectsView,
      sort: 'recent',
      statuses: PROJECT_STATUSES,
      idOf: (item) => item.project.projectId,
      nameOf: (item) => item.project.name || 'Projet',
      isDone: (item) => isDone(item.project),
      isLate: (item) => !isDone(item.project) && endOf(item) < startOfDay(new Date()).getTime(),
      isFirst: (item) => projects.idOf(item) === projects.pinnedId,
      keepsMenu: false,
      emptyButton: 'Nouveau projet',
      texts: ({ project, state }) => [
        project.name, opts.toPlainText(project.description), project.internalReference, project.status, project.priority,
        ...opts.listProjectThemes(state), ...state.members.map((member) => opts.getUserName(member.userId, member.displayName))
      ],
      quickFilters: () => [
        ['mine', 'Mes projets', ({ project }) => project.createdBy === opts.getMyId()],
        ['team', 'D’équipe', ({ project, state }) => project.sharingMode !== 'private' || state.members.some(({ userId }) => userId !== opts.getMyId())],
        ['late', 'En retard', (item) => projects.isLate(item)],
        ['done', 'Terminés', (item) => projects.isDone(item)]
      ],
      filters: () => [
        ['status', 'Statut', PROJECT_STATUSES, ({ project }, value) => (project.status || 'en-cours') === value],
        ['priority', 'Priorité', PRIORITIES, ({ project }, value) => opts.normalizePriority(project.priority) === value],
        ['theme', 'Thématique', listThemes(projects.items, ({ state }) => opts.listProjectThemes(state)), ({ state }, value) => opts.listProjectThemes(state).includes(value)],
        ['sharing', 'Partage', [['private', 'Privé'], ['shared', 'Partagé']], ({ project }, value) => (project.sharingMode === 'private') === (value === 'private')]
      ],
      sorts: {
        recent: ['Plus récents', (a, b) => Number(b.project.createdAt || 0) - Number(a.project.createdAt || 0)],
        oldest: ['Plus anciens', (a, b) => Number(a.project.createdAt || 0) - Number(b.project.createdAt || 0)],
        'name-asc': ['Nom, A à Z', (a, b) => byName(a.project.name, b.project.name)],
        'name-desc': ['Nom, Z à A', (a, b) => byName(b.project.name, a.project.name)],
        priority: ['Priorité', (a, b) => rankOf(PRIORITIES, opts.normalizePriority(a.project.priority)) - rankOf(PRIORITIES, opts.normalizePriority(b.project.priority)) || byName(a.project.name, b.project.name)],
        'deadline-near': ['Échéance proche', (a, b) => byTime(endOf(a), endOf(b)) || byName(a.project.name, b.project.name)],
        'deadline-far': ['Échéance lointaine', (a, b) => byTime(endOf(a), endOf(b), -1) || byName(a.project.name, b.project.name)]
      },
      summarize: (items) => `${countOf(items.filter((item) => !projects.isDone(item)).length, 'projet')} en cours ou à venir`,
      emptyTitle: 'Votre premier projet',
      emptyText: 'Un projet réunit des tâches, des documents et des échanges, pour vous seul ou avec des collègues.',
      async load() {
        const { items, pinnedId } = await opts.loadProjects();
        projects.pinnedId = pinnedId;
        return items.map((state) => ({ project: state.project, state }));
      },
      isArchived: ({ project }) => Boolean(opts.getArchiveDate(project)),
      canRestore: ({ state }) => opts.canRestoreProject(state),
      describeArchive: ({ project, state }) => `${opts.getArchiveLabel(project)}, ${describeProgress(state).toLowerCase()}`,
      restore: (item) => opts.restoreProject(projects.idOf(item)),
      canDelete: ({ state }) => opts.canDeleteProject(state),
      remove: (item) => opts.deleteProject(projects.idOf(item)),
      render: renderProjectList,
      itemActions: projectActions,
      choiceFields: () => [['status', 'Changer le statut', PROJECT_STATUSES, (item, status) => opts.projectsApi.update(projects.idOf(item), { status }, { silent: true })]],
      askChoiceRemoval: (count) => global.TaskMDAUI.askDelete(`Supprimer ${count > 1 ? `ces ${count} projets` : 'ce projet'} ?\nLeurs tâches et leurs documents seront supprimés aussi, pour tous les membres.`),
      api: {
        archive: (item) => opts.projectsApi.archive(projects.idOf(item), { silent: true }),
        remove: (item) => opts.projectsApi.removeLater(projects.idOf(item), { silent: true })
      },
      refresh: () => opts.refreshProjects({ projectId: null }),
      setStatus: (item, status) => opts.setProjectStatus(projects.idOf(item), status),
      open: (item) => opts.openProject(projects.idOf(item)),
      startNew: () => opts.createProject(),
      pageActions: () => []
    };

    const tasks = {
      ...newState(),
      states: new Map(),
      sortKey: SORT_KEY,
      groupKey: GROUP_KEY,
      quickEntry: true,
      opensOnClick: true,
      key: 'tasks', root: 'global-tasks-section', content: 'global-tasks-container', word: 'tâche', suffix: 'e', title: 'Tâches', create: 'Nouvelle tâche', search: 'Rechercher une tâche',
      views: [['kanban', 'view_kanban', 'Tableau'], ['list', 'view_list', 'Liste'], ['cards', 'grid_view', 'Cartes'], ['calendar', 'calendar_month', 'Calendrier']],
      viewId: (view) => `global-tasks-view-${view}`,
      getView: opts.getTasksView,
      setView: opts.setTasksView,
      sort: localStorage.getItem(SORT_KEY) === 'chrono' ? 'chrono' : 'focus',
      groups: { list: 'due', kanban: 'status', ...JSON.parse(localStorage.getItem(GROUP_KEY) || '{}') },
      groupModes: () => Object.entries(GROUPS).map(([key, [label]]) => [key, label]),
      statuses: STATUSES,
      idOf: (task) => task.taskId || task.id,
      nameOf: (task) => task.title || 'Tâche',
      isDone,
      isLate: isTaskLate,
      canChoose: canChangeTask,
      isAllowed: opts.isTasksViewAllowed,
      texts: (task) => [
        task.title, task.description, task.sourceProjectName, task.theme, task.thirdPartyName, opts.getSharingLabel(task.sharingMode),
        ...opts.getAssignees(task, stateOf(task)).map(({ name }) => name)
      ],
      quickFilters: () => [
        ['mine', 'Mes tâches', (task) => opts.isMine(task, stateOf(task))],
        ['late', 'En retard', isTaskLate],
        ['urgent', 'Urgentes', (task) => task.urgency === 'high'],
        ...(tasks.showsDone() ? [] : [['done', 'Terminées', isDone]])
      ],
      filters: () => [
        ['project', 'Projet', [['none', 'Hors projet'], ...listProjects(tasks.items)], (task, value) => (task.sourceProjectId || 'none') === value],
        ['person', 'Responsable', [...listPeople(tasks.items), ['members', 'Membres uniquement'], ['agents', 'Agents uniquement'], ['mixed', 'Agents et membres ensemble']],
          (task, value) => opts.matchesPeople(task, stateOf(task), value)],
        ['status', 'Statut', STATUSES, (task, value) => (task.status || 'todo') === value],
        ['urgency', 'Urgence', URGENCIES, (task, value) => (rankOf(URGENCIES, task.urgency) < 0 ? 'medium' : task.urgency) === value],
        ['theme', 'Thématique', listThemes(tasks.items, (task) => opts.extractThemes(task.theme)), (task, value) => opts.extractThemes(task.theme).includes(value)],
        ['thirdParty', 'Réalisation', [['own', 'Par l’équipe'], ['third-party', 'Par un tiers']], (task, value) => opts.matchesThirdParty(task, value)]
      ],
      sorts: {
        focus: ['Les plus pressées', (a, b) => opts.getFocusPriority(b) - opts.getFocusPriority(a) || byTime(dueOf(a), dueOf(b))],
        chrono: ['Échéance', (a, b) => byTime(dueOf(a), dueOf(b))]
      },
      summarize(items) {
        const open = items.filter((task) => !isDone(task));
        const today = open.filter((task) => opts.getTaskDueStatus(task).isDueToday).length;
        return `${countOf(open.length, 'tâche')} à faire${today ? `, ${today} aujourd’hui` : ''}`;
      },
      emptyTitle: 'Rien à faire pour le moment',
      emptyText: 'Écrivez une tâche dans la ligne ci-dessus, puis Entrée. Elle peut rester hors projet.',
      async load() {
        const { tasks: items, stateByProjectId, appointments } = await opts.loadTasks(tasks.getView() === 'calendar');
        tasks.states = stateByProjectId;
        tasks.appointments = appointments;
        return items;
      },
      isArchived: (task) => Boolean(task.archivedAt),
      canRestore: canEditTask,
      describeArchive: (task) => `Archivée le ${new Date(task.archivedAt).toLocaleDateString('fr-FR')}, ${task.sourceProjectName}`,
      restore: (task) => opts.restoreTask(refOf(task)),
      canDelete: canDeleteTask,
      remove: (task) => opts.deleteTask(refOf(task)),
      showsDone: () => ['kanban', 'calendar'].includes(tasks.getView()),
      showsSort: () => tasks.getView() !== 'calendar',
      drawsEmpty: () => tasks.getView() === 'calendar',
      render: (items) => TASK_VIEWS[tasks.getView()](items),
      itemActions: taskActions,
      choiceFields: () => [['status', 'Changer le statut', STATUSES, (task, status) => opts.tasksApi.setStatus(refOf(task), status, { silent: true })]],
      onRendered: opts.onTasksRendered,
      dropTargets: '[data-col], [data-day]',
      drop(task, day, { dataset }) {
        if (dataset.day) void moveTask(task, day, dataset.day);
        else void tasks.setStatus(task, dataset.col);
      },
      api: {
        archive: (task) => opts.tasksApi.archive(refOf(task), { silent: true }),
        remove: (task) => opts.tasksApi.removeLater(refOf(task), { silent: true })
      },
      refresh: () => opts.refreshTasks({ projectId: null }),
      setStatus: (task, status) => opts.setTaskStatus(refOf(task), status),
      open: (task) => opts.openTask(refOf(task)),
      startNew: () => opts.composeTask(),
      pageActions: () => [
        null,
        ['download', 'Exporter', opts.exportTasks],
        ['upload_file', 'Importer des tâches', opts.importTasks],
        ['category', 'Gérer les thématiques', opts.manageThemes]
      ]
    };

    const sections = [projects, tasks];
    const part = (section, name) => byId(section.root).querySelector(`[data-part="${name}"]`);

    const listProjects = (items) => [...new Map(items.filter((task) => task.sourceProjectId).map((task) => [task.sourceProjectId, task.sourceProjectName || 'Projet']))].sort((a, b) => byName(a[1], b[1]));
    const personKey = ({ userId, agentId, name }) => `person:${userId || agentId || name}`;
    function listPeople(items) {
      const people = new Map();
      items.forEach((task) => opts.getAssignees(task, stateOf(task)).forEach((person) => { if (person.name) people.set(personKey(person), person.name); }));
      return [...people].sort((a, b) => byName(a[1], b[1]));
    }

    const GROUPS = {
      due: ['Échéance', () => [
        ['late', 'En retard', isTaskLate],
        ['today', 'Aujourd’hui', (task) => opts.getTaskDueStatus(task).isDueToday],
        ['next', 'À venir', (task) => !isDone(task) && Number.isFinite(dueOf(task)) && !isTaskLate(task) && !opts.getTaskDueStatus(task).isDueToday],
        ['none', 'Sans échéance', (task) => !isDone(task) && !Number.isFinite(dueOf(task))],
        ['done', 'Terminées', isDone]
      ]],
      project: ['Projet', (items) => [
        ...listProjects(items).map(([id, name]) => [id, name, (task) => task.sourceProjectId === id]),
        ['none', 'Hors projet', (task) => !task.sourceProjectId]
      ]],
      person: ['Personne', (items) => [
        ...listPeople(items).map(([key, name]) => [key, name, (task) => opts.getAssignees(task, stateOf(task)).some((person) => personKey(person) === key)]),
        ['none', 'Sans responsable', (task) => !opts.getAssignees(task, stateOf(task)).some(({ name }) => name)]
      ]],
      status: ['Statut', () => STATUSES.map(([key, label]) => [key, label, (task) => (task.status || 'todo') === key])]
    };
    const groupTasks = (items, mode) => GROUPS[mode][1](items).map(([key, label, test]) => ({ key, label, items: items.filter(test) }));

    // --- Morceaux communs ---------------------------------------------------------------------------------------------

    const textButton = (label, data) => `<button type="button" class="home-link" data-action-utility="excluded" ${data}>${label}</button>`;
    const optionsHtml = (list, value) => list.map(([key, label]) => `<option value="${escapeHtml(key)}"${key === value ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('');
    const signHtml = (name, label, className = '') => icon(name, className).replace('aria-hidden="true"', `role="img" aria-label="${label}" title="${label}"`);

    function menuButtonHtml(section, action, focus, name) {
      return `<button type="button" class="project-icon-btn list-action" data-act="${action}" data-focus="${action}:${escapeHtml(focus)}" popovertarget="${section.key}-menu" data-action-utility="excluded" aria-label="Actions : ${name}" title="Actions">${icon('more_horiz')}</button>`;
    }

    function statusHtml(section, item, status, name, locked) {
      return `<select class="project-status" data-status data-focus="status:${escapeHtml(section.idOf(item))}" aria-label="Statut : ${name}" ${locked ? 'disabled' : ''}>${optionsHtml(section.statuses, status)}</select>`;
    }

    function chooseHtml(section, item, name) {
      const id = section.idOf(item);
      return `<input type="checkbox" class="project-check list-choose" data-choose data-focus="choose:${escapeHtml(id)}" aria-label="Choisir ${name}" ${section.chosen.has(id) ? 'checked' : ''} ${section.canChoose(item) ? '' : 'disabled'}>`;
    }

    const chosenClass = (section, item) => (section.chosen?.has(section.idOf(item)) ? ' is-chosen' : '');

    /** Premiers éléments d'une liste, puis un bouton pour afficher la suite. */
    function renderLimited(section, items, key, size, renderItem) {
      const limit = Math.max(size, section.limits.get(key) || 0);
      const hidden = items.length - limit;
      return {
        html: items.slice(0, limit).map(renderItem).join(''),
        more: hidden > 0 ? textButton(`Afficher la suite (${hidden})`, `data-act="more" data-key="${escapeHtml(key)}" data-size="${limit + Math.max(size, PROJECTS_SIZE)}"`) : ''
      };
    }

    const limited = (...args) => {
      const { html, more } = renderLimited(tasks, ...args);
      return html + more;
    };

    /** Semaines entières d'un mois ; `renderDay(date)` dessine un jour. */
    function renderMonth(year, month, renderDay) {
      const lead = (new Date(year, month, 1).getDay() + 6) % 7;
      const cells = Math.ceil((lead + new Date(year, month + 1, 0).getDate()) / 7) * 7;
      return `<div class="project-month">${WEEKDAYS.map((day) => `<div class="project-weekday">${day}</div>`).join('')}${Array.from({ length: cells }, (_, index) => renderDay(new Date(year, month, index - lead + 1))).join('')}</div>`;
    }

    // --- Projets ------------------------------------------------------------------------------------------------------

    function countProgress(state) {
      const active = state.tasks.filter((task) => !task.archivedAt);
      return [active.filter(isDone).length, active.length];
    }

    function describeProgress(state) {
      const [done, total] = countProgress(state);
      return total ? `${done} sur ${countOf(total, 'tâche')}` : 'Aucune tâche';
    }

    function renderProject(item) {
      const { project, state } = item;
      const id = escapeHtml(project.projectId);
      const name = escapeHtml(projects.nameOf(item));
      const isPinned = project.projectId === projects.pinnedId;
      const priority = opts.normalizePriority(project.priority);
      const { label, end } = opts.getProjectDeadline(project);
      const percent = opts.getProgressPercent(state, project.status);
      const pin = projects.chosen ? chooseHtml(projects, item, name)
        : `<button type="button" class="project-icon-btn list-action" data-act="pin" data-focus="pin:${id}" aria-pressed="${isPinned}" data-action-utility="excluded" aria-label="Épingler ${name}" title="${isPinned ? 'Désépingler de l’accueil' : 'Épingler en tête de l’accueil'}">${icon('push_pin')}</button>`;
      const details = [
        project.sharingMode === 'private' && `<span>${icon('lock')} Privé</span>`,
        project.readAccess === 'public' && `<span>${icon('public')} Lisible par tous</span>`,
        opts.isOpenedWithKey(state) && signHtml('key', 'Ouvert grâce à la clé du projet'),
        ['critique', 'haute'].includes(priority) && `<span${priority === 'critique' ? ' class="is-late"' : ''}>Priorité ${opts.getPriorityLabel(priority).toLowerCase()}</span>`,
        project.projectId === opts.getLastProjectId() && '<span>Ouvert en dernier</span>'
      ].filter(Boolean).join('');
      const people = state.members.map(({ userId, displayName }) => ({ userId, name: displayName || '' }));
      const author = `Créé par ${escapeHtml(opts.getUserName(project.createdBy, project.createdByName))}`;
      const due = `<span class="list-project-due${projects.isLate(item) ? ' is-late' : ''}">${escapeHtml(describeDate(label, end ?? NaN))}</span>`;
      const bar = `<span class="list-progress" role="img" aria-label="Avancement : ${percent} %"><i style="width:${percent}%"></i></span>`;
      const progress = `<span>${describeProgress(state)}</span>`;
      const team = `<span class="list-people" title="${author}">${opts.renderPeople(people.length ? people : [{ userId: project.createdBy, name: '' }], 3)}</span>`;
      const status = statusHtml(projects, item, project.status || 'en-cours', name, !opts.canEditProject(state));
      const menu = menuButtonHtml(projects, 'item-menu', project.projectId, name);
      const main = `<div class="list-project-main"><button type="button" class="list-open project-card-title" data-act="open" data-focus="open:${id}" data-action-utility="excluded">${name}</button><p class="list-details">${details}</p></div>`;
      const attributes = `id="project-card-${id}" data-item="${id}"`;
      if (projects.getView() === 'list') {
        return `<article class="project-card list-project is-row${chosenClass(projects, item)}" ${attributes}>${pin}${main}<div class="list-project-progress">${progress}${bar}</div>${due}${team}${status}${menu}</article>`;
      }
      return `<article class="project-card list-project is-card${chosenClass(projects, item)}" ${attributes}>
        <div class="list-project-head">${main}${pin}${menu}</div>
        <div class="list-project-progress"><div class="list-project-line">${progress}${due}</div>${bar}</div>
        <div class="list-project-line">${team}${status}</div>
      </article>`;
    }

    function renderColumnTitles() {
      const column = (label, first, second) => {
        const arrow = { [first]: 'arrow_downward', [second]: 'arrow_upward' }[projects.sort];
        return `<button type="button" data-act="sort" data-sort="${projects.sort === first ? second : first}" data-focus="sort:${first}" aria-pressed="${Boolean(arrow)}" data-action-utility="excluded">${label}${arrow ? icon(arrow) : ''}</button>`;
      };
      return `<div class="list-titles"><span></span>${column('Projet', 'name-asc', 'name-desc')}<span class="is-wide">Avancement</span>${column('Échéance', 'deadline-near', 'deadline-far')}<span class="is-wide">Équipe</span><span>Statut</span><span></span></div>`;
    }

    function renderProjectList(items) {
      const { html, more } = renderLimited(projects, items, 'projects', PROJECTS_SIZE, renderProject);
      const list = projects.getView() === 'list' ? `<section class="panel home-block">${renderColumnTitles()}${html}</section>` : `<div class="list-projects">${html}</div>`;
      return list + more;
    }

    // --- Tâches -------------------------------------------------------------------------------------------------------

    function describeTask(task, withProject) {
      const subtasks = task.subtasks || [];
      // Sans thématique propre, une tâche porte le nom de son projet.
      const themes = opts.extractThemes(task.theme).filter((theme) => ![task.sourceProjectName, 'Général', 'General'].includes(theme));
      return [
        withProject && task.sourceProjectName,
        themes.join(', '),
        subtasks.length && `${countOf(subtasks.filter(({ done }) => done).length, 'sous-tâche')} sur ${subtasks.length}`,
        opts.getRecurrenceLabel(task),
        task.thirdParty === true && `Tiers${task.thirdPartyName ? ` : ${task.thirdPartyName}` : ''}`,
        (task.attachments || []).length && countOf(task.attachments.length, 'fichier')
      ].filter(Boolean).join(' · ');
    }

    function renderTask(task, { layout = 'row', isDraggable = false, withProject = true } = {}) {
      const id = escapeHtml(tasks.idOf(task));
      const title = escapeHtml(tasks.nameOf(task));
      const canChange = canChangeTask(task);
      const details = describeTask(task, withProject);
      const check = tasks.chosen ? chooseHtml(tasks, task, title)
        : `<input type="checkbox" class="project-check" data-done data-focus="done:${id}" aria-label="Réalisée : ${title}" ${isDone(task) ? 'checked' : ''} ${canChange ? '' : 'disabled'}>`;
      const main = `<div class="project-task-main"><button type="button" class="project-task-title" data-act="open" data-focus="open:${id}" data-action-utility="excluded">${title}</button>${task.urgency === 'high' ? signHtml('flag', 'Urgente', 'project-task-flag') : ''}${details ? `<span class="project-task-details">${escapeHtml(details)}</span>` : ''}</div>`;
      const label = describeDate(opts.formatTaskDeadline(task), dueOf(task)) || 'Sans échéance';
      const due = `<button type="button" class="project-task-due list-due${dueClass(task)}" data-act="due-menu" data-focus="due:${id}" popovertarget="tasks-menu" data-action-utility="excluded" aria-label="Échéance de ${title} : ${escapeHtml(label)}" title="${escapeHtml(opts.formatTaskDeadline(task))}" ${canEditTask(task) ? '' : 'disabled'}>${escapeHtml(label)}</button>`;
      const people = `<span class="project-task-people">${opts.renderPeople(opts.getAssignees(task, stateOf(task)).map(({ userId, name }) => ({ userId, name })), 3)}</span>`;
      const status = statusHtml(tasks, task, task.status || 'todo', title, !canChange);
      const menu = menuButtonHtml(tasks, 'item-menu', tasks.idOf(task), title);
      const className = `project-task task-completion-fx-anchor is-${layout}${isDone(task) ? ' is-done' : ''}${chosenClass(tasks, task)}`;
      const data = `data-item="${id}" data-task-entity-id="${id}" data-task-source-type="${task.sourceType}" data-task-project-id="${escapeHtml(task.sourceProjectId || '')}"${isDraggable && canChange ? ' draggable="true"' : ''}`;
      if (layout === 'row') return `<div class="${className} list-task" ${data}>${check}${main}${people}${due}${status}${menu}</div>`;
      return `<article class="${className}" ${data}>
        <div class="project-task-head">${check}${main}${menu}</div><div class="project-task-foot">${due}${status}${people}</div>
      </article>`;
    }

    function renderBoard(items) {
      const mode = tasks.groups.kanban;
      const isByStatus = mode === 'status';
      const columns = groupTasks(items, mode).filter((column) => isByStatus || column.items.length);
      return `<div class="project-board" style="grid-template-columns:repeat(${columns.length},minmax(${isByStatus ? 220 : 240}px,1fr))">${columns.map(({ key, label, items: column }) => {
        const isDoneColumn = (isByStatus && key === 'termine') || (mode === 'due' && key === 'done');
        if (isDoneColumn) column.sort((a, b) => Number(b.completedAt || 0) - Number(a.completedAt || 0));
        const add = isByStatus ? `<button type="button" class="project-icon-btn" data-act="add-task" data-status-key="${key}" data-action-utility="excluded" aria-label="Ajouter une tâche : ${label}" title="Ajouter une tâche">${icon('add')}</button>` : '';
        return `<section class="project-column" id="tasks-column-${escapeHtml(key)}" ${isByStatus ? `data-col="${key}"` : ''} aria-label="${escapeHtml(label)}"><h3>${escapeHtml(label)} <span>${column.length}</span>${add}</h3>
          ${limited(column, `column:${key}`, isDoneColumn ? 3 : 30, (task) => renderTask(task, { layout: 'card', isDraggable: isByStatus }))}</section>`;
      }).join('')}</div>`;
    }

    function renderGroups(items) {
      const mode = tasks.groups.list;
      return groupTasks(items, mode).filter((group) => group.items.length).map(({ key, label, items: group }) => `<details class="panel home-block list-group" id="tasks-group-${escapeHtml(key)}" open>
        <summary><h2>${escapeHtml(label)}</h2><span>${group.length}</span>${icon('expand_more')}</summary>
        ${limited(group, `group:${key}`, PAGE_SIZE, (task) => renderTask(task, { withProject: mode !== 'project' }))}</details>`).join('');
    }

    function renderCalendar(items) {
      const [year, month] = [calendarMonth.getFullYear(), calendarMonth.getMonth()];
      const today = toYmd(new Date());
      const spans = items.map((task) => {
        const due = opts.getTaskDueKey(task);
        const { start, end } = opts.getTaskPeriod(task) || { start: due, end: due };
        return { task, start, end };
      }).filter(({ end }) => end);
      const during = (list, from, to) => list.filter(({ start, end }) => start <= to && end >= from);
      const segment = (value, label) => `<button type="button" data-act="calendar-year" data-year="${value}" data-focus="calendar-year:${value}" aria-pressed="${calendarByYear === Boolean(value)}" data-action-utility="excluded">${label}</button>`;
      const step = (value, name, label) => `<button type="button" class="project-icon-btn" data-act="calendar-step" data-step="${value}" data-focus="calendar-step:${value}" data-action-utility="excluded" aria-label="${label}">${icon(name)}</button>`;
      const head = `<div class="home-block-head project-calendar-head"><h2>${calendarByYear ? year : capitalize(calendarMonth.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }))}</h2>
        <div class="project-tools">${step(-1, 'chevron_left', 'Précédent')}${textButton('Aujourd’hui', 'data-act="calendar-step" data-step="0"')}${step(1, 'chevron_right', 'Suivant')}
          <div class="project-segment" role="group" aria-label="Période affichée">${segment('', 'Mois')}${segment('1', 'Année')}</div></div></div>`;
      if (calendarByYear) {
        const months = Array.from({ length: 12 }, (_, index) => {
          const count = during(spans, toYmd(new Date(year, index, 1)), toYmd(new Date(year, index + 1, 0))).length;
          return `<button type="button" data-act="calendar-month" data-month="${index}" data-action-utility="excluded"><strong>${capitalize(new Date(year, index, 1).toLocaleDateString('fr-FR', { month: 'long' }))}</strong><span class="home-row-text">${count ? countOf(count, 'tâche') : 'Rien de prévu'}</span></button>`;
        }).join('');
        return `<section class="panel home-block">${head}<div class="project-year">${months}</div></section>`;
      }
      const days = renderMonth(year, month, (date) => {
        const key = toYmd(date);
        const appointments = during(tasks.appointments || [], key, key).map(({ id, title }) => `<button type="button" class="project-due is-appointment" data-act="appointment" data-id="${escapeHtml(id)}" data-action-utility="excluded" title="Rendez-vous : ${escapeHtml(title)}">${escapeHtml(title)}</button>`);
        const chips = during(spans, key, key).map(({ task }) => {
          const title = escapeHtml(tasks.nameOf(task));
          const state = isDone(task) ? ' is-done' : isTaskLate(task) ? ' is-late' : '';
          return `<button type="button" class="project-due${state}${chosenClass(tasks, task)}" data-act="open" data-item="${escapeHtml(tasks.idOf(task))}" ${canEditTask(task) && !tasks.chosen ? 'draggable="true"' : ''} data-action-utility="excluded" title="${title}">${title}</button>`;
        });
        const all = [...appointments, ...chips];
        const isOpen = tasks.limits.has(`day:${key}`);
        const more = all.length > 4 && !isOpen ? `<button type="button" class="project-day-more" data-act="more" data-key="day:${key}" data-size="1" data-action-utility="excluded">+ ${all.length - 3}</button>` : '';
        return `<div class="project-day${date.getMonth() === month ? '' : ' is-outside'}${key === today ? ' is-today' : ''}" data-day="${key}"><span class="project-day-number">${date.getDate()}</span>${(more ? all.slice(0, 3) : all).join('')}${more}</div>`;
      });
      const undated = items.filter((task) => !isDone(task) && !spans.some((span) => span.task === task));
      return `<section class="panel home-block">${head}${days}</section>
        ${undated.length ? `<section class="panel home-block" id="tasks-undated"><div class="home-block-head"><h2>Sans échéance</h2></div>${limited(undated, 'undated', PAGE_SIZE, (task) => renderTask(task, { isDraggable: true }))}</section>` : ''}`;
    }

    const TASK_VIEWS = {
      kanban: renderBoard,
      list: renderGroups,
      cards: (items) => {
        const { html, more } = renderLimited(tasks, items, 'cards', PAGE_SIZE, (task) => renderTask(task, { layout: 'card' }));
        return `<div class="project-cards">${html}</div>${more}`;
      },
      calendar: renderCalendar
    };

    // --- Filtres et affichage -----------------------------------------------------------------------------------------

    const readSearch = (section) => part(section, 'search').value.trim();
    const activeChoices = (section) => section.filters().filter(([key]) => section.choices[key]?.length);

    /** Recherche de la rubrique, et celle de toute l'application. */
    const readQuery = (section) => `${opts.getGlobalQuery()} ${readSearch(section)}`.trim();

    /** Éléments retenus par la recherche et les filtres ; les terminés sont masqués, sauf demande. */
    function filterItems(section, items) {
      const query = readQuery(section);
      const quickFilters = section.quickFilters().filter(([key]) => section.quick.has(key));
      const choices = activeChoices(section);
      const kept = items.filter((item) => opts.matchesQuery(section.texts(item), query)
        && quickFilters.every(([, , test]) => test(item))
        && choices.every(([key, , , test]) => test(item, section.choices[key])));
      const withDone = section.quick.has('done') || section.choices.status === 'termine' || section.showsDone();
      const shown = withDone ? kept : kept.filter((item) => !section.isDone(item));
      const compare = section.sorts[section.sort]?.[1] || section.compare;
      const first = (item) => Number(section.isFirst(item));
      return { shown: shown.sort((a, b) => first(b) - first(a) || compare(a, b)), hiddenDone: kept.length - shown.length };
    }

    function clearFilters(section) {
      section.quick.clear();
      section.choices = {};
      section.limits.clear();
      part(section, 'search').value = '';
      section.onFiltered();
    }

    /** Filtre à liste, ou à cases à cocher quand plusieurs valeurs peuvent être retenues (`isMultiple`). */
    function renderFilter(section, [key, label, list, , isMultiple]) {
      const choice = section.choices[key];
      if (!isMultiple) return `<label class="project-field">${label}<select class="project-input" data-filter="${key}"><option value="">Indifférent</option>${optionsHtml(list, choice)}</select></label>`;
      const boxes = list.map(([value, name]) => `<label><input type="checkbox" class="project-check" data-filter="${key}" value="${escapeHtml(value)}"${choice?.includes(value) ? ' checked' : ''}>${escapeHtml(name)}</label>`).join('');
      return `<fieldset class="project-field list-filter-boxes"><legend>${label}</legend>${boxes}</fieldset>`;
    }

    const renderFilters = (section) => {
      byId(`${section.key}-filters`).innerHTML = `${section.filters().map((filter) => renderFilter(section, filter)).join('')}
        <div class="project-tools list-filters-end"><button type="button" class="btn-primary project-main-btn" popovertarget="${section.key}-filters" popovertargetaction="hide" data-action-utility="excluded">Voir les résultats</button>${textButton('Effacer', 'data-act="clear"')}</div>`;
    };

    function renderTools(section, hasItems) {
      const view = section.getView();
      const late = section.items.filter(section.isLate).length;
      part(section, 'summary').innerHTML = hasItems || section.keepsSummary?.() ? `<span>${section.summarize(section.items)}</span>${late ? `<button type="button" class="list-late" data-act="late" data-focus="late" data-action-utility="excluded">${late} en retard</button>` : ''}` : '';
      part(section, 'tools').classList.toggle('hidden', !hasItems && !section.showsTools());
      part(section, 'heading-new').classList.toggle('hidden', !section.canCreate());
      part(section, 'heading-new').textContent = section.create;
      Object.assign(part(section, 'search'), { placeholder: section.search, ariaLabel: section.search });
      part(section, 'page-menu').classList.toggle('hidden', !hasItems && !section.keepsMenu);
      part(section, 'quick').innerHTML = section.quickFilters().map(([key, label]) => `<button type="button" class="project-chip" data-act="quick" data-key="${key}" data-focus="quick:${key}" aria-pressed="${section.quick.has(key)}" data-action-utility="excluded">${label}</button>`).join('');
      const count = activeChoices(section).length;
      const button = part(section, 'filter-button');
      button.classList.toggle('hidden', !section.filters().length);
      button.classList.toggle('is-active', count > 0);
      button.lastElementChild.textContent = count ? `Filtrer (${count})` : 'Filtrer';
      part(section, 'clear').classList.toggle('hidden', !(count || section.quick.size || readSearch(section)));
      part(section, 'views').innerHTML = section.views.filter(([key]) => section.isAllowed(key)).map(([key, name, label]) => `<button type="button" id="${section.viewId(key)}" data-act="view" data-view="${key}" data-focus="view:${key}" aria-pressed="${key === view}" data-action-utility="excluded">${icon(name)}${label}</button>`).join('');
      part(section, 'views').parentElement.classList.toggle('hidden', !section.views.length);
      const group = section.groups?.[view];
      part(section, 'group').parentElement.classList.toggle('hidden', !group);
      if (group) part(section, 'group').innerHTML = optionsHtml(section.groupModes(), group);
      part(section, 'sort').parentElement.classList.toggle('hidden', !section.showsSort());
      part(section, 'sort').innerHTML = optionsHtml(Object.entries(section.sorts).map(([key, [label]]) => [key, label]), section.sort);
    }

    function renderArchives(section) {
      const { archived, archivesOpen, word, suffix } = section;
      const isShown = archived.length > 0 && section.isAllowed('archives');
      const { html, more } = renderLimited(section, isShown && archivesOpen ? archived : [], 'archives', PAGE_SIZE, (item) => {
        const name = escapeHtml(section.nameOf(item));
        return `<li class="project-file" data-item="${escapeHtml(section.idOf(item))}">${icon('archive', 'project-file-icon')}
          <div class="project-task-main"><button type="button" class="project-task-title" data-act="open" data-action-utility="excluded">${name}</button><span class="project-task-details">${escapeHtml(section.describeArchive(item))}</span></div>
          ${section.canRestore(item) ? textButton('Restaurer', `data-act="restore" aria-label="Restaurer ${name}"`) : ''}
          ${section.canDelete(item) ? `<button type="button" class="project-icon-btn" data-act="delete" data-action-utility="excluded" aria-label="Supprimer : ${name}" title="Supprimer">${icon('delete')}</button>` : ''}</li>`;
      });
      const label = `${archived.length} ${word}${archived.length > 1 ? 's' : ''} archivé${suffix}${archived.length > 1 ? 's' : ''}`;
      return `${isShown ? textButton(`${archivesOpen ? 'Masquer' : 'Voir'} ${label}`, `data-act="archives" data-focus="archives" aria-expanded="${archivesOpen}"`) : ''}
        ${isShown && archivesOpen ? `<section class="panel home-block" data-part="archives"><div class="home-block-head"><h2>${section.title} archivé${suffix}s</h2></div><ul>${html}</ul>${more}</section>` : ''}`;
    }

    function renderChoice(section) {
      const bar = part(section, 'choice');
      bar.classList.toggle('hidden', !section.chosen);
      if (!section.chosen) return;
      const count = section.chosen.size;
      const label = count ? `${countOf(count, section.word)} choisi${section.suffix}${count > 1 ? 's' : ''}` : `Cochez des ${section.word}s`;
      const button = (act, text, className = '') => `<button type="button" class="home-link ${className}" data-act="${act}" data-focus="${act}" data-action-utility="excluded" ${count ? '' : 'disabled'}>${text}</button>`;
      bar.innerHTML = `<strong role="status">${label}</strong>${textButton('Tout choisir', 'data-act="choose-all" data-focus="choose-all"')}
        ${section.choiceFields().map(([key, name, list]) => `<select class="project-input" data-choice="${key}" data-focus="choice-${key}" aria-label="${name}" ${count ? '' : 'disabled'}><option value="">${name}</option>${optionsHtml(list)}</select>`).join('')}
        ${section.exportChosen ? button('choice-export', section.exportLabel) : ''}${section.api.archive ? button('choice-archive', 'Archiver') : ''}${button('choice-delete', 'Supprimer', 'is-danger')}
        <button type="button" class="project-icon-btn" data-act="choice-end" data-action-utility="excluded" aria-label="Terminer la sélection" title="Terminer la sélection">${icon('close')}</button>`;
    }

    /** Redessine la rubrique avec les données déjà lues ; le clavier reste là où il était. */
    function draw(section) {
      const root = byId(section.root);
      const focused = root.contains(document.activeElement) ? document.activeElement.dataset.focus : '';
      const hasItems = section.items.length + section.archived.length > 0;
      renderTools(section, hasItems);
      const { shown, hiddenDone } = filterItems(section, section.items);
      const drawsEmpty = section.drawsEmpty();
      let html = renderUnsent(section);
      if (!hasItems && !drawsEmpty) {
        html += `<section class="panel home-block list-empty"><h2>${section.emptyTitle}</h2><p>${section.emptyText}</p>${section.emptyButton && section.canCreate() ? `<button type="button" class="btn-primary project-main-btn" data-act="new" ${popupTarget(section)} data-action-utility="excluded">${section.emptyButton}</button>` : ''}</section>`;
      } else if (shown.length || drawsEmpty) {
        html += section.render(shown);
      } else {
        const isFiltered = activeChoices(section).length || section.quick.size || readSearch(section) || opts.getGlobalQuery();
        html += `<section class="panel home-block project-empty">${isFiltered ? `Aucun${section.suffix} ${section.word} ne correspond.${textButton('Effacer les filtres', 'data-act="clear"')}` : `Aucun${section.suffix} ${section.word} en cours.`}</section>`;
      }
      global.TaskMDAUI.patchHtml(byId(section.content), html);
      const doneLabel = `Voir ${hiddenDone} ${section.word}${hiddenDone > 1 ? 's' : ''} terminé${section.suffix}${hiddenDone > 1 ? 's' : ''}`;
      part(section, 'end').innerHTML = `${hiddenDone ? textButton(doneLabel, 'data-act="quick" data-key="done"') : ''}${renderArchives(section)}${section.renderEnd()}`;
      renderChoice(section);
      if (focused && !root.contains(document.activeElement)) root.querySelector(`[data-focus="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
      section.onRendered();
    }

    /** Éléments marqués « Toute l'équipe » sans avoir jamais quitté ce poste : la personne décide. */
    function renderUnsent(section) {
      const { unsent, word, suffix } = section;
      if (!unsent) return '';
      return `<section class="panel home-block list-unsent"><p><strong>${countOf(unsent, word)} pour « Toute l’équipe » ${unsent > 1 ? `n’ont jamais été envoyé${suffix}s` : `n’a jamais été envoyé${suffix}`}.</strong> Vos collègues ne ${unsent > 1 ? 'les' : `l${suffix ? 'a' : 'e'}`} voient pas encore.</p>
        ${textButton('Partager', 'data-act="unsent-share"')}${textButton('Garder pour moi', 'data-act="unsent-keep"')}</section>`;
    }

    /** « Nouveau » ouvre un menu quand il y a plusieurs façons d'ajouter. */
    const popupTarget = (section) => (section.createActions ? `popovertarget="${section.key}-menu"` : '');

    /** Relit les données puis redessine ; un affichage plus récent remplace celui-ci. */
    async function render(section) {
      section.turn += 1;
      const { turn } = section;
      const [items, unsent] = await Promise.all([section.load(), section.sharedKind ? opts.countUnsent(section.sharedKind) : 0]);
      if (turn !== section.turn) return;
      section.unsent = unsent;
      section.items = items.filter((item) => !section.isArchived(item));
      section.archived = items.filter(section.isArchived);
      if (section.chosen) {
        const known = new Set(section.items.map(section.idOf));
        section.chosen.forEach((id) => { if (!known.has(id)) section.chosen.delete(id); });
      }
      section.onLoaded();
      draw(section);
    }

    // --- Actions ------------------------------------------------------------------------------------------------------

    function fillMenu(section, button, actions) {
      menuButton?.style.removeProperty('anchor-name');
      menuButton = button;
      menuButton.style.setProperty('anchor-name', '--list-menu');
      menuActions = actions;
      byId(`${section.key}-menu`).innerHTML = actions.map((action, index) => (action
        ? `<button type="button" data-menu-action="${index}" popovertarget="${section.key}-menu" popovertargetaction="hide" data-action-utility="excluded"${action[3] ? ' class="is-danger"' : ''}>${icon(action[0])}${escapeHtml(action[1])}</button>`
        : '<hr>')).join('');
    }

    function projectActions(item) {
      const { state } = item;
      const id = projects.idOf(item);
      const canEdit = opts.canEditProject(state);
      return [
        ['open_in_new', 'Ouvrir', () => opts.openProject(id)],
        opts.canCreateTask(state) && ['add_task', 'Nouvelle tâche', () => opts.addTaskToProject(id)],
        canEdit && ['edit', 'Modifier', () => opts.editProject(id)],
        null,
        ['archive', 'Archiver pour moi', () => opts.archiveProject(id, 'me')],
        canEdit && item.project.sharingMode === 'shared' && ['inventory_2', 'Archiver pour tous', () => opts.archiveProject(id, 'all')],
        opts.canDeleteProject(state) && ['delete', 'Supprimer', () => opts.deleteProject(id), true]
      ].filter((action) => action !== false);
    }

    function taskActions(task) {
      const ref = refOf(task);
      const canEdit = canEditTask(task);
      const last = [canEdit && ['archive', 'Archiver', () => opts.archiveTask(ref)], canDeleteTask(task) && ['delete', 'Supprimer', () => opts.deleteTask(ref), true]].filter(Boolean);
      return [
        ['open_in_full', 'Ouvrir la fiche', () => opts.openTask(ref)],
        ['mail', 'Envoyer par e-mail', () => opts.emailTask(ref)],
        ...(canEdit ? [['create_new_folder', 'Convertir en projet', () => opts.convertTask(ref)]] : []),
        ...(last.length ? [null, ...last] : [])
      ];
    }

    const saveDue = (task, ...deadline) => opts.updateTask(refOf(task), toDeadline(opts.readDeadline, ...deadline), deadline[1] ? 'Échéance modifiée' : 'Échéance retirée');

    async function askDue(task) {
      const answer = await global.TaskMDAUI.ask({
        title: `Échéance de « ${tasks.nameOf(task)} »`, fields: [{ name: 'date', label: 'Date', type: 'date', value: opts.getTaskDueKey(task), required: true }]
      });
      if (answer) await saveDue(task, 'date', answer.date);
    }

    function dueActions(task) {
      const today = new Date();
      const plus = (days) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + days);
      const monday = plus(((8 - today.getDay()) % 7) || 7);
      return [
        ['today', 'Aujourd’hui', () => saveDue(task, 'date', toYmd(today))],
        ['event', 'Demain', () => saveDue(task, 'date', toYmd(plus(1)))],
        ['next_week', `Lundi ${monday.getDate()}`, () => saveDue(task, 'date', toYmd(monday))],
        ['edit_calendar', 'Choisir une date…', () => askDue(task)],
        ...(Number.isFinite(dueOf(task)) ? [null, ['event_busy', 'Sans échéance', () => saveDue(task, 'date', '')]] : [])
      ];
    }

    /** Une période déposée sur un autre jour garde sa durée. */
    function moveTask(task, fromDay, toDay) {
      if (fromDay === toDay) return undefined;
      const period = opts.getTaskPeriod(task);
      if (!period || !fromDay) return saveDue(task, 'date', toDay);
      const shift = Math.round((opts.parseYmd(toDay) - opts.parseYmd(fromDay)) / 86400000);
      const move = (day) => {
        const date = opts.parseYmd(day);
        return toYmd(new Date(date.getFullYear(), date.getMonth(), date.getDate() + shift));
      };
      return saveDue(task, 'period', move(period.start), move(period.end));
    }

    function startChoice(section) {
      section.chosen = new Set();
      draw(section);
      part(section, 'choice').querySelector('button').focus();
    }

    function endChoice(section) {
      if (!section.chosen) return;
      section.chosen = null;
      draw(section);
    }

    function toggleChosen(section, item) {
      const id = section.idOf(item);
      if (section.canChoose(item) && !section.chosen.delete(id)) section.chosen.add(id);
      draw(section);
    }

    /** Même action sur chaque élément choisi, annulable d'un seul geste ; ce qui est refusé est signalé et reste choisi. */
    async function runOnChosen(section, action, describe) {
      const chosen = listChosen(section);
      const results = [];
      let refused = 0;
      for (const item of chosen) {
        const result = await action(item);
        if (!result.ok) refused += 1;
        else {
          section.chosen?.delete(section.idOf(item));
          if (!result.unchanged) results.push(result);
        }
      }
      const refusal = refused ? `${countOf(refused, section.word)} non modifié${section.suffix}${refused > 1 ? 's' : ''} : action non autorisée ou modification en cours` : '';
      if (results.length) {
        const count = results.length;
        global.TaskMDAUI.showUndo([`${countOf(count, section.word)} ${describe}${section.suffix}${count > 1 ? 's' : ''}`, refusal].filter(Boolean).join('. '), {
          undo: async () => {
            for (const result of results) await result.undo();
            await section.refresh();
          },
          commit: () => Promise.all(results.map((result) => result.commit?.()))
        });
      } else if (refusal) opts.notify(refusal);
      await section.refresh();
    }

    const listChosen = (section) => section.items.filter((item) => section.chosen.has(section.idOf(item)));

    async function deleteChosen(section) {
      const answer = section.askChoiceRemoval ? await section.askChoiceRemoval(section.chosen.size, listChosen(section)) : true;
      if (answer) await runOnChosen(section, (item) => section.api.remove(item, answer), section.removedWord || 'supprimé');
    }

    async function settleUnsent(section, share) {
      await opts.settleUnsent(section.sharedKind, share);
      await render(section);
    }

    function openArchives(section) {
      if (!section.archived.length) {
        opts.notify('Rien n’est archivé');
        return;
      }
      section.archivesOpen = true;
      draw(section);
      part(section, 'archives').scrollIntoView({ block: 'center' });
    }

    function pageActions(section) {
      return [
        ...(section.choiceFields && section.items.length ? [['check_box', `Choisir plusieurs ${section.word}s`, () => startChoice(section)]] : []),
        ...(section.describeArchive && section.isAllowed('archives') ? [['archive', `${section.title} archivé${section.suffix}s`, () => openArchives(section)]] : []),
        ...section.pageActions()
      ];
    }

    const findItem = (section, target) => {
      const id = target.closest('[data-item]')?.dataset.item;
      return id && [...section.items, ...section.archived].find((item) => section.idOf(item) === id);
    };

    function toggleQuick(section, key) {
      const opposite = section.quickFilters().find(([name]) => name === key)[3];
      if (!section.quick.delete(key)) section.quick.add(key);
      section.quick.delete(opposite);
      section.limits.clear();
    }

    /** Clics de la barre d'outils et du contenu ; `true` : la rubrique est à redessiner. */
    const ACTIONS = {
      new: (section, button) => {
        if (section.createActions) fillMenu(section, button, section.createActions());
        else section.startNew();
      },
      'page-menu': (section, button) => fillMenu(section, button, pageActions(section)),
      'item-menu': (section, button) => fillMenu(section, button, section.itemActions(findItem(section, button))),
      'due-menu': (section, button) => fillMenu(section, button, dueActions(findItem(section, button))),
      open: (section, button) => { void section.open(findItem(section, button)); },
      pin: (section, button) => { void opts.pinProject(button.closest('[data-item]').dataset.item); },
      restore: (section, button) => { void section.restore(findItem(section, button)); },
      delete: (section, button) => { void section.remove(findItem(section, button)); },
      filters: (section) => renderFilters(section),
      quick: (section, { dataset }) => { toggleQuick(section, dataset.key); return true; },
      late: (section) => {
        toggleQuick(section, 'late');
        section.onLate?.();
        return true;
      },
      'unsent-share': (section) => { void settleUnsent(section, true); },
      'unsent-keep': (section) => { void settleUnsent(section, false); },
      clear: (section) => { clearFilters(section); renderFilters(section); return true; },
      more: (section, { dataset }) => { section.limits.set(dataset.key, Number(dataset.size)); return true; },
      sort: (section, { dataset }) => { section.sort = dataset.sort; return true; },
      view: (section, { dataset }) => { section.limits.clear(); section.setView(dataset.view); },
      archives: (section) => { section.archivesOpen = !section.archivesOpen; return true; },
      'add-task': (section, { dataset }) => { opts.composeTask({ status: dataset.statusKey }); },
      appointment: (section, { dataset }) => { void opts.openAppointment(dataset.id); },
      'calendar-step': (section, { dataset }) => {
        const offset = Number(dataset.step) * (calendarByYear ? 12 : 1);
        calendarMonth = offset ? new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + offset, 1) : startOfDay(new Date());
        return true;
      },
      'calendar-year': (section, { dataset }) => { calendarByYear = Boolean(dataset.year); return true; },
      'calendar-month': (section, { dataset }) => {
        calendarMonth = new Date(calendarMonth.getFullYear(), Number(dataset.month), 1);
        calendarByYear = false;
        return true;
      },
      'choose-all': (section) => {
        filterItems(section, section.items).shown.filter(section.canChoose).forEach((item) => section.chosen.add(section.idOf(item)));
        return true;
      },
      'choice-archive': (section) => { void runOnChosen(section, section.api.archive, 'archivé'); },
      'choice-delete': (section) => { void deleteChosen(section); },
      'choice-export': (section) => { void section.exportChosen(listChosen(section)); },
      'choice-end': (section) => endChoice(section)
    };

    function onClick(section, event) {
      const { target } = event;
      const menuAction = target.closest('[data-menu-action]');
      if (menuAction) {
        void menuActions[Number(menuAction.dataset.menuAction)][2]();
        return;
      }
      const button = target.closest('[data-act]');
      const inContent = byId(section.content).contains(target);
      const isControl = target.closest('input, select, label, a, summary, [popovertarget]');
      if (section.chosen && inContent && !isControl && target.closest('[data-item]')) toggleChosen(section, findItem(section, target));
      else if (button) {
        if ((section.actions[button.dataset.act] || ACTIONS[button.dataset.act])(section, button)) draw(section);
      } else if (section.opensOnClick && inContent && !isControl && target.closest('[data-item]')) void section.open(findItem(section, target));
    }

    async function onChange(section, { target }) {
      const { dataset } = target;
      if (dataset.filter) {
        const { filter } = dataset;
        section.choices[filter] = target.type === 'checkbox' ? [...target.closest('fieldset').querySelectorAll(':checked')].map(({ value }) => value) : target.value;
        section.limits.clear();
        section.onFiltered();
        draw(section);
      } else if (dataset.part === 'sort') {
        section.sort = target.value;
        if (section.sortKey) localStorage.setItem(section.sortKey, target.value);
        draw(section);
      } else if (dataset.part === 'group') {
        section.groups[section.getView()] = target.value;
        section.limits.clear();
        localStorage.setItem(section.groupKey, JSON.stringify(section.groups));
        draw(section);
      } else if (dataset.choice) {
        const { value } = target;
        const [, , , change] = section.choiceFields().find(([key]) => key === dataset.choice);
        await runOnChosen(section, (item) => change(item, value), 'modifié');
      } else if ('theme' in dataset) {
        const item = findItem(section, target);
        if (!await section.setTheme(item, target.value)) target.value = section.themeOf(item);
      } else if ('choose' in dataset) toggleChosen(section, findItem(section, target));
      else if ('status' in dataset || 'done' in dataset) {
        const item = findItem(section, target);
        const status = 'status' in dataset ? target.value : target.checked ? 'termine' : 'todo';
        if (await section.setStatus(item, status)) return;
        // Refusé : la case ou la liste revient à l'état enregistré.
        if ('status' in dataset) target.value = (item.project || item).status || section.statuses[0][0];
        else target.checked = isDone(item);
      }
    }

    function bindDragAndDrop(section) {
      const container = byId(section.content);
      const targetOf = (event) => {
        const target = dragged?.section === section && event.target.closest(section.dropTargets);
        return target && section.canDrop(dragged.item, target) ? target : null;
      };
      const mark = (target) => container.querySelectorAll('.is-target').forEach((node) => { if (node !== target) node.classList.remove('is-target'); });
      container.addEventListener('dragstart', (event) => {
        const node = event.target.closest?.('[draggable="true"]');
        if (!node) return;
        const item = findItem(section, node);
        dragged = { section, item, day: node.closest('[data-day]')?.dataset.day || '', value: node.dataset.value };
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', section.nameOf(item));
      });
      container.addEventListener('dragover', (event) => {
        const target = targetOf(event);
        mark(target);
        if (!target) return;
        event.preventDefault();
        target.classList.add('is-target');
      });
      container.addEventListener('dragend', () => { dragged = null; mark(null); });
      container.addEventListener('drop', (event) => {
        const target = targetOf(event);
        mark(null);
        if (!target) return;
        event.preventDefault();
        const { item, day, value } = dragged;
        dragged = null;
        section.drop(item, day, target, value);
      });
    }

    const buildShell = (section) => `
      <header class="project-header">
        <div class="list-heading"><h2 class="section-title">${section.title}</h2><p class="list-summary" data-part="summary"></p></div>
        <button type="button" class="btn-primary project-main-btn" data-part="heading-new" data-act="new" data-focus="new" ${popupTarget(section)} data-action-utility="excluded">${section.create}</button>
        <button type="button" class="project-icon-btn" data-part="page-menu" data-act="page-menu" popovertarget="${section.key}-menu" data-action-utility="excluded" aria-label="Autres actions" title="Autres actions">${icon('more_horiz')}</button>
      </header>
      ${section.quickEntry ? '<div data-quick-entry="global"></div>' : ''}
      <div class="project-stack list-tools" data-part="tools">
        <div class="project-tools">
          <input type="search" class="project-input is-search" data-part="search" placeholder="${section.search}" aria-label="${section.search}">
          <div class="project-tools" data-part="quick" role="group" aria-label="Filtres rapides"></div>
          <button type="button" class="project-chip" data-part="filter-button" data-act="filters" popovertarget="${section.key}-filters" data-action-utility="excluded">${icon('tune')}<span>Filtrer</span></button>
          <button type="button" class="home-link hidden" data-part="clear" data-act="clear" data-action-utility="excluded">Effacer les filtres</button>
        </div>
        <div class="project-tools">
          <div class="project-segment" data-part="views" role="group" aria-label="Présentation"></div>
          <div class="project-tools-end">
            <label class="list-select">Grouper par<select class="project-input" data-part="group"></select></label>
            <label class="list-select">Trier par<select class="project-input" data-part="sort"></select></label>
          </div>
        </div>
      </div>
      <div id="${section.content}" class="project-stack"></div>
      <div class="list-end" data-part="end"></div>
      <div class="list-choice hidden" data-part="choice" role="group" aria-label="Actions sur les ${section.word}s choisi${section.suffix}s"></div>
      <div id="${section.key}-menu" class="popup-menu list-menu" popover></div>
      <div id="${section.key}-filters" class="popup-menu list-filters" popover></div>`;

    function bindSection(section) {
      const root = byId(section.root);
      root.insertAdjacentHTML('afterbegin', buildShell(section));
      root.addEventListener('click', (event) => onClick(section, event));
      root.addEventListener('change', (event) => void onChange(section, event));
      part(section, 'search').addEventListener('input', () => { section.limits.clear(); draw(section); });
      root.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || !section.chosen || root.querySelector(':popover-open')) return;
        event.stopPropagation();
        endChoice(section);
      });
      if (section.dropTargets) bindDragAndDrop(section);
      section.bind(root);
    }

    /** `describe(tools)` renvoie les rubriques à ajouter : ce qui les distingue, avec les morceaux communs pour les dessiner. */
    function addSections(describe) {
      const added = describe({
        textButton, optionsHtml, statusHtml, menuButtonHtml, chooseHtml, chosenClass, renderLimited, renderMonth, listThemes, moveTask, byName, readQuery, clearFilters, fillMenu, draw, render
      });
      added.forEach((section) => sections.push(Object.assign(section, { ...newState(), ...section })));
      return added;
    }

    return {
      bindDom: () => sections.forEach(bindSection),
      addSections,
      render: (key) => render(sections.find((section) => section.key === key)),
      /** Ne garde qu'un filtre rapide ; l'affichage suit au prochain `render`. */
      setOnlyFilter(key, name) {
        const section = sections.find((item) => item.key === key);
        clearFilters(section);
        section.quick.add(name);
      },
      /** Tâches que la rubrique affiche, pour l'export. */
      listShownTasks: () => filterItems(tasks, tasks.items).shown,
      endChoices: () => sections.forEach(endChoice)
    };
  }

  global.TaskMDALists = { createModule, PROJECT_STATUSES };
}(window));
