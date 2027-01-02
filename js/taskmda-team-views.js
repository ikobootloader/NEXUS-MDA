/**
 * Affichage des rubriques : onglets visibles, largeur.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

const VIEW_SECTION_META = {
  globalHub: {
    label: 'Navigation transverse',
    tabs: {
      tasks: { label: 'Tâches', buttonId: 'nav-tasks' },
      notes: { label: 'Notes', buttonId: 'nav-notes' },
      workflow: { label: 'Workflow', buttonId: 'nav-workflow' },
      calendar: { label: 'Calendrier', buttonId: 'nav-calendar' },
      docs: { label: 'Documents', buttonId: 'nav-docs' },
      messages: { label: 'Messagerie', buttonId: 'nav-messages' },
      feed: { label: "Fil d'info", buttonId: 'nav-feed' },
      proposals: { label: 'Propositions', buttonId: 'nav-proposals' },
      rgpd: { label: 'RGPD', buttonId: 'nav-rgpd' },
      si: { label: 'État du SI', buttonId: 'nav-si' },
      settings: { label: 'Réglages', buttonId: 'nav-settings' }
    }
  },
  globalTasks: {
    label: 'Tâches transverses',
    tabs: {
      kanban: { label: 'Tableau', buttonId: 'global-tasks-view-kanban' },
      list: { label: 'Liste', buttonId: 'global-tasks-view-list' },
      cards: { label: 'Cartes', buttonId: 'global-tasks-view-cards' },
      calendar: { label: 'Calendrier', buttonId: 'global-tasks-view-calendar' },
      archives: { label: 'Archives', buttonId: 'global-tasks-view-archives' }
    }
  },
  globalNotes: {
    label: 'Notes',
    tabs: {
      cards: { label: 'Cartes', buttonId: 'global-notes-view-cards' },
      list: { label: 'Liste', buttonId: 'global-notes-view-list' }
    }
  },
  project: {
    label: 'Projet',
    tabs: {
      overview: { label: 'Aperçu', buttonId: 'view-overview' },
      cards: { label: 'Cartes', buttonId: 'view-cards' },
      list: { label: 'Liste', buttonId: 'view-list' },
      kanban: { label: 'Tableau', buttonId: 'view-kanban' },
      gantt: { label: 'Planning', buttonId: 'view-gantt' },
      timeline: { label: 'Calendrier', buttonId: 'view-timeline' },
      notes: { label: 'Notes', buttonId: 'view-notes' },
      chat: { label: 'Discussion', buttonId: 'view-chat' },
      docs: { label: 'Documents', buttonId: 'view-docs' },
      activity: { label: 'Journal', buttonId: 'view-activity' },
      archives: { label: 'Tâches archivées', buttonId: 'view-archives' }
    }
  },
  workflow: {
    label: 'Workflow',
    tabs: {
      organigram: { label: 'Organigramme', buttonId: 'workflow-view-organigram' },
      organization: { label: 'Arbre', buttonId: 'workflow-view-organization' },
      agents: { label: 'Agents', buttonId: 'workflow-view-agents' },
      map: { label: 'Liens', buttonId: 'workflow-view-map' },
      processes: { label: 'Processus', buttonId: 'workflow-view-processes' },
      templates: { label: 'Modèles', buttonId: 'workflow-view-templates' },
      tasks: { label: 'Tâches en liste', buttonId: 'workflow-view-tasks' },
      kanban: { label: 'Tâches en tableau', buttonId: 'workflow-view-kanban' },
      timeline: { label: 'Tâches en calendrier', buttonId: 'workflow-view-timeline' },
      procedures: { label: 'Procédures', buttonId: 'workflow-view-procedures' },
      software: { label: 'Logiciels', buttonId: 'workflow-view-software' },
      jobTitles: { label: 'Postes', buttonId: 'workflow-view-jobTitles' },
      roles: { label: 'Rôles', buttonId: 'workflow-view-roles' },
      contingency: { label: 'Contingence', buttonId: 'workflow-view-contingency' },
      governance: { label: 'À traiter', buttonId: 'workflow-view-governance' },
      whatif: { label: 'Et si ?', buttonId: 'workflow-view-whatif' },
      analytics: { label: 'Chiffres', buttonId: 'workflow-view-analytics' },
      permissions: { label: 'Habilitations', buttonId: 'workflow-view-permissions' },
      journal: { label: 'Journal', buttonId: 'workflow-view-journal' }
    }
  },
  globalCalendar: {
    label: 'Calendrier',
    tabs: {
      grid: { label: 'Mois', buttonId: 'global-calendar-view-grid' },
      week: { label: 'Semaine', buttonId: 'global-calendar-view-week' },
      year: { label: 'Année', buttonId: 'global-calendar-view-year' },
      list: { label: 'Liste', buttonId: 'global-calendar-view-list' }
    }
  },
  globalFeed: {
    label: "Fil d'info",
    tabs: {
      all: { label: 'Tout', buttonId: 'global-feed-view-all' },
      manual: { label: 'Publications', buttonId: 'global-feed-view-manual' },
      auto: { label: 'Activité', buttonId: 'global-feed-view-auto' }
    }
  }
};

// Onglet d'ouverture, quand ce n'est pas le premier de la rubrique.
const OPENING_TABS = { project: 'kanban' };

const READING_ZOOMS = [1, 1.25, 1.5, 1.75, 2];
const LOCK_DELAYS = [15, 30, 60, 120]; // minutes

let viewOptions = normalizeViewOptions();

function isFeedSummaryAutoEnabled() {
  return viewOptions?.ui?.feedSummaryAutoEnabled !== false;
}

function applyWorkspaceWidthMode() {
  const workspace = document.querySelector('.workspace');
  if (!workspace) return;
  const shouldUseWideLayout = viewOptions.ui.wide;
  workspace.classList.toggle('max-w-7xl', !shouldUseWideLayout);
  workspace.classList.toggle('mx-auto', !shouldUseWideLayout);
  workspace.setAttribute('data-workspace-width', shouldUseWideLayout ? 'wide' : 'default');
}

function applyReadingZoom() {
  document.documentElement.style.setProperty('--reading-zoom', viewOptions.ui.readingZoom);
}

/** Réglages d'affichage propres à la personne, sur ce poste. */
async function saveDisplay(patch) {
  viewOptions = normalizeViewOptions({ ...viewOptions, ui: { ...viewOptions.ui, ...patch } });
  applyWorkspaceWidthMode();
  applyReadingZoom();
  await putEncrypted('appSettings', { key: 'viewOptions', value: viewOptions, updatedAt: Date.now() }, 'key');
}

function normalizeViewSection(sectionKey, options) {
  const keys = Object.keys(VIEW_SECTION_META[sectionKey].tabs);
  // Le choix fait pour une extension absente de ce poste est gardé : il vaut pour toute l'équipe.
  const tabs = { ...options?.tabs, ...Object.fromEntries(keys.map((key) => [key, options?.tabs?.[key] !== false])) };
  // Les réglages restent accessibles, et une rubrique garde au moins un onglet.
  if (sectionKey === 'globalHub') tabs.settings = true;
  if (!keys.some((key) => tabs[key])) tabs[keys[0]] = true;
  const enabled = keys.filter((key) => tabs[key]);
  // L'ancienne chronologie des tâches est devenue la liste groupée par échéance.
  const wanted = sectionKey === 'globalTasks' && options?.defaultTab === 'timeline' ? 'list' : options?.defaultTab || OPENING_TABS[sectionKey];
  const section = { defaultTab: enabled.includes(wanted) ? wanted : enabled[0], tabs };
  // Rubriques retirées du menu, que la recherche trouve encore.
  if (sectionKey === 'globalHub') section.pinned = { ...options?.pinned, ...Object.fromEntries(keys.map((key) => [key, options?.pinned?.[key] !== false])) };
  return section;
}

function normalizeViewOptions({ sections, ui } = {}) {
  return {
    sections: Object.fromEntries(Object.keys(VIEW_SECTION_META).map((key) => [key, normalizeViewSection(key, sections?.[key])])),
    ui: {
      feedSummaryAutoEnabled: ui?.feedSummaryAutoEnabled !== false,
      // Avant, une case par page : celle des projets vaut pour toutes.
      wide: ui?.wide ?? (ui?.workspaceWideSections?.projects !== false),
      lockMinutes: LOCK_DELAYS.includes(ui?.lockMinutes) ? ui.lockMinutes : 30,
      // Taille du texte des informations : 1 à 2.
      readingZoom: READING_ZOOMS.includes(ui?.readingZoom) ? ui.readingZoom : 1
    }
  };
}

function getEnabledTabs(sectionKey) {
  const section = viewOptions?.sections?.[sectionKey];
  const metaTabs = Object.keys(VIEW_SECTION_META[sectionKey]?.tabs || {});
  return metaTabs.filter((tabKey) => section?.tabs?.[tabKey] !== false);
}

function getDefaultTab(sectionKey) {
  const enabled = getEnabledTabs(sectionKey);
  const requested = String(viewOptions?.sections?.[sectionKey]?.defaultTab || '');
  return enabled.includes(requested) ? requested : (enabled[0] || '');
}

function isTabEnabled(sectionKey, tabKey) {
  // Rubrique d'une extension coupée ou retirée.
  if (sectionKey === 'globalHub' && !Object.hasOwn(VIEW_SECTION_META.globalHub.tabs, tabKey)) return false;
  return viewOptions?.sections?.[sectionKey]?.tabs?.[tabKey] !== false;
}

/** Une rubrique masquée du menu reste accessible par la recherche ; les onglets n'ont que « affiché » ou non. */
function isTabPinned(sectionKey, tabKey) {
  return viewOptions.sections[sectionKey].pinned?.[tabKey] !== false;
}

/** Les rubriques et leurs onglets viennent de l'équipe, le reste de chacun. */
async function getViewOptions() {
  const own = (await getDecrypted('appSettings', 'viewOptions', 'key'))?.value;
  return normalizeViewOptions({ ...own, sections: await readTeamSetting('team:menu') });
}

async function loadViewOptions() {
  viewOptions = await getViewOptions();
  applyViewOptionsToUI();
  return viewOptions;
}

// Dernier onglet d'ouverture appliqué : l'écran le suit tant que la personne n'en a pas choisi un autre.
const appliedDefaultTabs = { globalNotes: 'cards', globalCalendar: 'grid', globalFeed: 'all' };

function followDefaultTab(sectionKey, current) {
  const next = getDefaultTab(sectionKey);
  const isFollowing = current === appliedDefaultTabs[sectionKey] || !isTabEnabled(sectionKey, current);
  appliedDefaultTabs[sectionKey] = next;
  return isFollowing ? next : current;
}

function applyViewOptionsToUI() {
  Object.entries(VIEW_SECTION_META).forEach(([sectionKey, sectionMeta]) => {
    Object.entries(sectionMeta.tabs).forEach(([tabKey, tabMeta]) => {
      const btn = document.getElementById(tabMeta.buttonId);
      btn?.classList.toggle('hidden', !isTabEnabled(sectionKey, tabKey) || !isTabPinned(sectionKey, tabKey));
    });
  });
  refreshNavGroups();
  document.querySelectorAll('#create-menu [data-hub-tab]').forEach((item) => {
    item.classList.toggle('hidden', !isTabEnabled('globalHub', item.dataset.hubTab));
  });

  const chosenTasksView = localStorage.getItem('taskmda_global_tasks_view');
  globalTasksViewMode = [chosenTasksView === 'timeline' ? 'list' : chosenTasksView, getDefaultTab('globalTasks'), ...GLOBAL_TASK_VIEWS]
    .find((view) => GLOBAL_TASK_VIEWS.includes(view) && isTabEnabled('globalTasks', view)) || 'list';
  globalNotesViewMode = followDefaultTab('globalNotes', globalNotesViewMode);
  globalCalendarViewMode = followDefaultTab('globalCalendar', globalCalendarViewMode);
  globalFeedViewMode = followDefaultTab('globalFeed', globalFeedViewMode);
  if (workspaceMode === 'global' && !isTabEnabled('globalHub', globalWorkspaceView)) {
    const fallbackWorkspace = getDefaultTab('globalHub') || 'tasks';
    showGlobalWorkspace(fallbackWorkspace).catch(() => null);
    return;
  }

  if (workspaceMode === 'project') setProjectView(activeProjectView);

  workflowRuntime?.screen.draw();

  if (isGlobalViewActive('tasks')) {
    renderGlobalTasks().catch(() => null);
  }
  if (workspaceMode === 'global' && globalWorkspaceView === 'calendar') {
    renderGlobalCalendar().catch(() => null);
  }
  if (workspaceMode === 'global' && globalWorkspaceView === 'notes') {
    renderGlobalNotes().catch(() => null);
  }
  if (isGlobalViewActive('feed')) {
    renderGlobalFeed().catch(() => null);
  }
  renderGlobalSettings().catch(() => null);
  applyWorkspaceWidthMode();
  applyReadingZoom();
}
