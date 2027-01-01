/**
 * Recherche de l'en-tête et palette de commandes.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

async function rerenderCurrentContext() {
  if (currentProjectId && currentProjectState) {
    projectScreenRuntime.render();
    renderMessages(currentProjectState.messages || []);
    applyLiveSearchFilter();
    return;
  }
  if (isProjectsListViewActive()) {
    await renderProjects();
  }
}

/** Recherche de l'en-tête dans la discussion du projet ; tâches, documents et notes sont filtrés à l'affichage. */
function applyLiveSearchFilter() {
  if (!currentProjectId) return;
  const query = globalSearchQuery.trim().toLowerCase();
  const messages = [...document.querySelectorAll('#messages-container > div')];
  messages.forEach((message) => message.classList.toggle('hidden', !message.textContent.toLowerCase().includes(query)));
  document.getElementById('messages-container-search-empty')?.remove();
  if (!query || messages.some((message) => !message.classList.contains('hidden'))) return;
  const hint = document.createElement('p');
  hint.id = 'messages-container-search-empty';
  hint.className = 'text-slate-500 text-center py-6';
  hint.textContent = 'Aucun message ne correspond à votre recherche';
  document.getElementById('messages-container').appendChild(hint);
}

const headerSearchPanel = () => document.getElementById('header-search-results');
let headerSearchResults = [];
let headerSearchActiveIndex = -1;
let headerSearchTimer = 0;
let headerSearchRequest = 0;
let headerSearchLoading = Promise.resolve();

function hideHeaderSearchResults() {
  headerSearchPanel().classList.add('hidden');
  headerSearchActiveIndex = -1;
}

function renderHeaderSearchResults() {
  headerSearchPanel().innerHTML = headerSearchResults.map((item, index) => `
        <button type="button" class="header-search-item ${index === headerSearchActiveIndex ? 'is-active' : ''}" data-search-result-index="${index}" role="option" aria-selected="${index === headerSearchActiveIndex}">
          <span class="material-symbols-outlined header-search-item-icon">${escapeHtml(item.icon || 'search')}</span>
          <span class="min-w-0">
            <span class="header-search-item-title block truncate">${escapeHtml(item.title)}</span>
            <span class="header-search-item-meta block truncate">${escapeHtml(item.meta)}</span>
          </span>
          ${item.badge ? `<span class="header-search-item-badge">${escapeHtml(item.badge)}</span>` : ''}
        </button>`).join('') || '<p class="header-search-empty">Aucun résultat global.</p>';
  headerSearchPanel().classList.remove('hidden');
}

/** Résultats du texte affiché ; une recherche dépassée par une plus récente est abandonnée. */
async function loadHeaderSearchResults() {
  clearTimeout(headerSearchTimer);
  headerSearchTimer = 0;
  const request = ++headerSearchRequest;
  const results = await buildHeaderSearchResults(document.getElementById('search-input').value.trim());
  if (request !== headerSearchRequest) return;
  headerSearchResults = results;
  headerSearchActiveIndex = results.length ? 0 : -1;
  renderHeaderSearchResults();
}

/** La recherche filtre aussi la rubrique ou le projet affiché. */
async function redrawSearchedView() {
  if (workspaceMode !== 'global') await rerenderCurrentContext();
  else if (globalWorkspaceView === 'workflow') workflowRuntime?.screen.draw();
  else if (globalWorkspaceView !== 'settings') await HUB_VIEWS[globalWorkspaceView]();
}

function bindHeaderSearch() {
  const input = document.getElementById('search-input');
  input.addEventListener('input', () => {
    const query = input.value.trim();
    clearTimeout(headerSearchTimer);
    headerSearchTimer = 0;
    headerSearchRequest += 1;
    headerSearchResults = []; // ceux du texte précédent ne s'ouvrent plus
    setGlobalSearchQueryState(query);
    void redrawSearchedView();
    if (query.length < 2) hideHeaderSearchResults();
    else headerSearchTimer = setTimeout(() => { headerSearchLoading = loadHeaderSearchResults(); }, 170);
  });
  input.addEventListener('focus', () => { if (input.value.trim().length >= 2 && headerSearchResults.length) renderHeaderSearchResults(); });
  input.addEventListener('keydown', async (event) => {
    if (event.key === 'Escape') hideHeaderSearchResults();
    else if (event.key === 'Enter') {
      event.preventDefault();
      if (headerSearchTimer) headerSearchLoading = loadHeaderSearchResults(); // Entrée avant la fin de l'attente
      await headerSearchLoading;
      await executeHeaderSearchResult(headerSearchResults[Math.max(0, headerSearchActiveIndex)]);
    } else if (headerSearchResults.length && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      const next = headerSearchActiveIndex + (event.key === 'ArrowDown' ? 1 : -1);
      headerSearchActiveIndex = Math.max(0, Math.min(headerSearchResults.length - 1, next));
      renderHeaderSearchResults();
    }
  });
  headerSearchPanel().addEventListener('click', ({ target }) => {
    const { searchResultIndex } = target.closest('[data-search-result-index]')?.dataset || {};
    void executeHeaderSearchResult(headerSearchResults[searchResultIndex]);
  });
  document.addEventListener('click', ({ target }) => { if (!document.getElementById('header-search-wrap').contains(target)) hideHeaderSearchResults(); });
}

/** Ce que chaque sorte de résultat ouvre. */
const SEARCH_ACTIONS = {
  navigate: ({ workflowPart, link }) => (workflowPart ? openWorkflowSidebarGroup(workflowPart) : link.click()),
  settings: ({ page, setting }) => openSettingsPage(page, setting),
  async workspace({ view, workflowTab }) {
    await showGlobalWorkspace(view);
    if (workflowTab) workflowRuntime.screen.show(workflowTab);
  },
  'open-project': ({ projectId, projectTab }) => openProjectView(projectId, projectTab),
  async 'open-project-task'({ projectId, taskId }) {
    await openProjectView(projectId, 'tasks');
    await openProjectTaskDetails(taskId);
  },
  async 'open-project-message'({ projectId, hint = '' }) {
    await openProjectView(projectId, 'chat');
    document.getElementById('chat-search-input').value = hint;
    messageFilters.query = hint;
    renderMessages(currentProjectState?.messages || []);
  },
  async 'open-project-document'({ projectId, hint = '' }) {
    await showProjectDetail(projectId, { resetScroll: true });
    document.getElementById('docs-search-input').value = hint;
    setProjectView('docs');
  },
  async 'open-global-task'({ taskRef }) {
    await showGlobalWorkspace('tasks');
    await openGlobalTaskDetails(taskRef);
  },
  async 'open-global-calendar-item'({ itemId }) {
    await showGlobalWorkspace('calendar');
    await itemsRuntime.openEvent(itemId);
  },
  async 'open-global-document'({ docId }) {
    await showGlobalWorkspace('docs');
    await itemsRuntime.openDocument(docId);
  },
  async 'open-global-note'({ noteId }) {
    await showGlobalWorkspace('notes');
    await itemsRuntime.openNote(noteId);
  },
  'open-global-message': ({ hint, messageId }) => messengerRuntime.open(hint, messageId),
  'open-global-post': ({ postId }) => openGlobalFeedPost(postId)
};

async function openProjectView(projectId, view) {
  await showProjectDetail(projectId, { resetScroll: true });
  if (view) setProjectView(view);
}

function clearHeaderSearch() {
  headerSearchResults = [];
  hideHeaderSearchResults();
  document.getElementById('search-input').value = '';
  setGlobalSearchQueryState('');
}

async function executeHeaderSearchResult(item) {
  if (!item) return;
  clearHeaderSearch();
  closeMobileSidebar();
  await SEARCH_ACTIONS[item.action](item);
}

async function buildHeaderSearchResults(query, read = getAllDecrypted) {
  const q = String(query || '').trim();
  if (q.length < 2) return [];
  const results = [];
  const seen = new Set();
  const push = (item) => {
    if (!item) return;
    const key = String(item.key || `${item.action}|${item.title}|${item.meta}`);
    if (!key || seen.has(key)) return;
    seen.add(key);
    results.push(item);
  };
  getNavigationLinks()
    .filter((link) => matchesQuery([link.title, link.workflowPart || link.link.id.slice(4)], q))
    .forEach(push);

  const projectStates = nexusApi.applyPendingProjects(filterVisibleProjectStates(await read('localState', 'projectId')));
  projectStates.forEach((state) => {
    const project = state?.project;
    if (!project) return;
    const archived = getProjectArchiveDate(project);
    const projectLabel = `${archived ? 'Projet archivé : ' : ''}${project.name || 'Projet'}`;
    if (matchesQuery([project.name, project.description, project.status], q)) {
      push({
        key: `project:${project.projectId}`,
        action: 'open-project',
        projectId: project.projectId,
        icon: 'folder_open',
        title: project.name || 'Projet',
        meta: archived ? 'Projet archivé' : 'Projet',
        badge: 'Projet'
      });
    }

    nexusApi.applyPending(project.projectId, state.tasks || []).forEach((task) => {
      if (task.archivedAt) return;
      if (!matchesQuery([task.title, task.description, task.theme, getTaskAssigneeName(task, state), task.status], q)) return;
      push({
        key: `project-task:${project.projectId}:${task.taskId}`,
        action: 'open-project-task',
        projectId: project.projectId,
        taskId: task.taskId,
        icon: 'task_alt',
        title: task.title || 'Tâche',
        meta: `${projectLabel} > Travail`,
        badge: 'Tâche'
      });
    });

    getProjectDocumentsForState(state).forEach((doc) => {
      if (!matchesQuery([doc.name, doc.theme, doc.notes], q)) return;
      push({
        key: `project-doc:${project.projectId}:${doc.docId}`,
        action: 'open-project-document',
        projectId: project.projectId,
        hint: doc.name || '',
        icon: 'description',
        title: doc.name || 'Document',
        meta: `${projectLabel} > Documents`,
        badge: 'Doc'
      });
    });

    (state.messages || []).forEach((msg) => {
      if (!matchesQuery([msg.content, resolveKnownUserIdentity(msg.author, msg.authorName).name], q)) return;
      const hint = String(msg.content || '').slice(0, 80);
      push({
        key: `project-msg:${project.projectId}:${msg.messageId}`,
        action: 'open-project-message',
        projectId: project.projectId,
        hint,
        icon: 'chat',
        title: project.name || 'Discussion',
        meta: `${projectLabel} > Discussion`,
        badge: 'Msg'
      });
    });
  });

  const globalTasks = await read('globalTasks', 'id');
  nexusApi.applyPending(null, globalTasks).forEach((task) => {
    if (task.archivedAt) return;
    if (!matchesQuery([task.title, task.description, task.theme, task.status], q)) return;
    push({
      key: `global-task:${task.id}`,
      action: 'open-global-task',
      taskRef: `standalone:${task.id}`,
      icon: 'task',
      title: task.title || 'Tâche hors projet',
      meta: 'Tâches > Vue transverse',
      badge: 'Hors projet'
    });
  });

  const globalDocs = await read('globalDocs', 'id');
  (globalDocs || []).forEach((doc) => {
    if (!matchesQuery([doc.name, doc.theme, doc.notes], q)) return;
    push({
      key: `global-doc:${doc.id}`,
      action: 'open-global-document',
      docId: doc.id,
      icon: 'description',
      title: doc.name || 'Document hors projet',
      meta: 'Documents > Tous projets',
      badge: 'Hors projet'
    });
  });

  const globalNotes = await getStandaloneNotes();
  (globalNotes || []).forEach((note) => {
    if (Number(note?.archivedAt || 0) > 0) return;
    if (!matchesQuery([note.title, note.content, note.theme, ...(Array.isArray(note.tags) ? note.tags : [])], q)) return;
    const visibility = String(note.visibility || 'private') === 'transverse' ? 'Toute l’équipe' : 'Moi seulement';
    push({
      key: `global-note:${note.noteId}`,
      action: 'open-global-note',
      noteId: note.noteId,
      icon: 'sticky_note_2',
      title: note.title || 'Note',
      meta: `Notes > ${visibility}`,
      badge: 'Note'
    });
  });

  (await messengerRuntime.loadConversations()).filter(({ kind }) => kind !== 'project').forEach(({ id, kind, name, memberIds, messages }) => {
    const people = memberIds.map((userId) => resolveKnownUserIdentity(userId, '').name);
    messages.forEach((message) => {
      if (!matchesQuery([message.text, message.author, name, ...people], q)) return;
      push({
        key: `global-message:${message.id}`,
        action: 'open-global-message',
        hint: id,
        messageId: message.id,
        icon: 'chat',
        title: name,
        meta: message.text.slice(0, 80) || 'Pièce jointe',
        badge: kind === 'group' ? 'Groupe' : 'Msg'
      });
    });
  });

  (await nexusApi.calendar.list()).forEach((item) => {
    if (item.archivedAt) return;
    if (!matchesQuery([item.title, item.description, item.notes, item.theme, buildCalendarItemDateLabel(item)], q)) return;
    push({
      key: `calendar-item:${item.id}`,
      action: 'open-global-calendar-item',
      itemId: item.id,
      icon: 'event',
      title: item.title || 'Info calendrier',
      meta: 'Calendrier > Infos hors projet',
      badge: 'Calendrier'
    });
  });

  (await nexusApi.posts.list()).forEach((post) => {
    // Une annonce automatique ferait doublon avec le projet ou la tâche qu'elle signale.
    if (post.isAuto) return;
    if (!matchesQuery([post.title, post.content, post.authorName, ...(post.refs || []).map((r) => r?.label || '')], q)) return;
    push({
      key: `global-post:${post.postId}`,
      action: 'open-global-post',
      postId: post.postId,
      icon: 'campaign',
      title: post.title || post.authorName || 'Information',
      meta: String(post.content || '').slice(0, 80) || "Fil d'info",
      badge: 'Information'
    });
  });

  const settingsHits = [
    ...(globalThemeCatalog || []).filter((item) => matchesQuery([item?.name], q)).map((item) => ({
      key: `settings-theme:${item.themeKey}`,
      action: 'settings',
      page: 'listes',
      setting: 'Thématiques',
      icon: 'label',
      title: item.name || 'Thématique',
      meta: 'Réglages › Listes et règles',
      badge: 'Paramètre'
    })),
    ...(globalGroupCatalog || []).filter((item) => matchesQuery([item?.name, item?.description], q)).map((item) => ({
      key: `settings-group:${item.groupKey}`,
      action: 'settings',
      page: 'listes',
      setting: 'Anciens groupes de ce poste',
      icon: 'groups',
      title: item.name || 'Groupe',
      meta: 'Réglages › Listes et règles',
      badge: 'Paramètre'
    })),
    ...(globalSoftwareVersionCatalog || []).filter((item) => matchesQuery([item?.softwareName, item?.version, item?.notes], q)).map((item) => ({
      key: `workflow-soft-version:${item.softwareId}`,
      action: 'workspace',
      view: 'workflow',
      workflowTab: 'software',
      icon: 'inventory_2',
      title: `${item.softwareName || 'Logiciel'} ${item.version || ''}`.trim(),
      meta: 'Workflow › Logiciels',
      badge: 'Workflow'
    })),
    ...getProjectRoleCatalog().filter((item) => matchesQuery([item?.label, item?.baseRole], q)).map((item) => ({
      key: `settings-role:${item.roleKey}`,
      action: 'settings',
      page: 'droits',
      setting: 'Rôles dans les projets',
      icon: 'admin_panel_settings',
      title: item.label || 'Rôle',
      meta: 'Réglages › Personnes et droits',
      badge: 'Paramètre'
    }))
  ];
  settingsHits.forEach(push);

  // Les titres qui commencent par le texte cherché d'abord, puis ceux qui le contiennent.
  const needle = normalizeSearch(q);
  const rank = (item) => {
    const title = normalizeSearch(item.title);
    if (title.startsWith(needle)) return 0;
    return title.includes(needle) ? 1 : 2;
  };
  return results.sort((a, b) => rank(a) - rank(b)).slice(0, 40);
}

/** Rubriques du menu, y compris détachées, et parties de Workflow, tant qu'elles restent activées. */
function getNavigationLinks() {
  const hubTabs = Object.entries(VIEW_SECTION_META.globalHub.tabs);
  const links = [...document.querySelectorAll('#sidebar a.nav-link:not([data-nav-group]), .section-tab')].flatMap((link) => {
    const tab = hubTabs.find(([, meta]) => meta.buttonId === link.id);
    if (tab && !isTabEnabled('globalHub', tab[0])) return [];
    return [{
      key: `nav:${link.id}`,
      action: 'navigate',
      link,
      icon: link.querySelector('.material-symbols-outlined').textContent.trim(),
      title: (link.querySelector('.nav-link-label') || link.lastChild).textContent.trim(),
      meta: '',
      badge: 'Rubrique'
    }];
  });
  const parts = isTabEnabled('globalHub', 'workflow') ? Object.entries(window.TaskMDAWorkflowScreen.PARTS).filter(([, [, , views]]) => views.some((view) => isTabEnabled('workflow', view))) : [];
  return [...links, ...parts.map(([part, [title, icon]]) => ({ key: `nav:workflow-${part}`, action: 'navigate', workflowPart: part, icon, title, meta: 'Workflow', badge: 'Rubrique' }))];
}

let paletteSession = null;

function startPaletteSession() {
  const stores = new Map();
  const inProject = workspaceMode === 'project' && canCreateTaskInProject(currentProjectState);
  paletteSession = {
    inProject,
    context: loadQuickEntryContext(inProject ? currentProjectState : null),
    // Chaque magasin n'est déchiffré qu'une fois par ouverture de la palette.
    read: (store, key) => {
      if (!stores.has(store)) stores.set(store, getAllDecrypted(store, key));
      return stores.get(store);
    }
  };
}

/** Créations communes au bouton « Nouveau » et à la palette ; une tâche va dans le projet ouvert, s'il y en a un. */
const creations = {
  task() {
    const inProject = workspaceMode === 'project' && canCreateTaskInProject(currentProjectState);
    composeTask({}, inProject ? currentProjectId : null);
  },
  async note() {
    await showGlobalWorkspace('notes');
    await itemsRuntime.createNote();
  },
  event: () => itemsRuntime.createEvent(),
  async message() {
    await showGlobalWorkspace('messages');
    await messengerRuntime.compose();
  },
  async proposal() {
    await showGlobalWorkspace('proposals');
    await proposalsRuntime.compose();
  }
};

function getPaletteCommands(inProject) {
  const command = (icon, title, run) => ({
    icon,
    title,
    badge: 'Action',
    run
  });
  return [
    ...(inProject ? [command('add_task', 'Nouvelle tâche dans ce projet', () => composeTask({}, currentProjectId))] : []),
    command('add_task', 'Nouvelle tâche hors projet', () => composeTask()),
    command('create_new_folder', 'Nouveau projet', () => projectSheetRuntime.compose()),
    command('note_add', 'Nouvelle note', creations.note),
    command('event', 'Nouvel événement', creations.event),
    command('chat', 'Nouveau message', creations.message),
    command('how_to_vote', 'Nouvelle proposition', creations.proposal),
    command('upload_file', 'Ajouter un document', async () => {
      await showGlobalWorkspace('docs');
      document.getElementById('library-files').click();
    }),
    command('download', 'Exporter des tâches', taskExport.open),
    command('account_tree', 'Organigramme', async () => {
      await showGlobalWorkspace('workflow');
      workflowRuntime.screen.show('organigram');
    })
  ];
}

async function searchPalette(query) {
  const { inProject, context, read } = paletteSession;
  const matches = (item) => !query || matchesQuery([item.title], query);
  const found = query.length < 2 ? getNavigationLinks().filter(matches) : await buildHeaderSearchResults(query, read);
  const rows = getPaletteCommands(inProject).filter(matches)
    .concat(found.map((item) => ({ ...item, run: () => executeHeaderSearchResult(item) })));
  if (!query) return rows;
  const quickEntry = window.TaskMDAQuickEntry;
  const taskContext = await context;
  const entry = quickEntry.parse(query, taskContext);
  const shown = rows.slice(0, 12);
  if (!entry.title) return shown;
  const details = quickEntry.describe(entry).map(([, text]) => text);
  const create = {
    icon: 'bolt',
    title: `Créer la tâche « ${entry.title} »`,
    meta: [taskContext.state?.project.name || 'Hors projet', ...details].join(' · '),
    badge: 'Créer',
    create: true,
    run: () => createQuickTask(entry, taskContext)
  };
  // Une échéance, un #, un @ ou un ! : c'est une tâche que l'on dicte, pas une recherche.
  return details.length ? [create, ...shown] : [...shown, create];
}

const commandPalette = window.TaskMDACommandPalette.createModule({ onOpen: startPaletteSession, search: searchPalette });
