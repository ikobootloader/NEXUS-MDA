/**
 * Affichage des rubriques : onglets visibles, largeur, boutons d'action.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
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
      rgpd: { label: 'RGPD', buttonId: 'nav-rgpd' },
      si: { label: 'État du SI', buttonId: 'nav-si' },
      cartography: { label: 'Cartographie', buttonId: 'nav-cartography' },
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

const DEFAULT_VIEW_OPTIONS = {
  sections: {
    globalHub: { defaultTab: 'tasks', tabs: { tasks: true, notes: true, workflow: true, calendar: true, docs: true, messages: true, feed: true, rgpd: true, settings: true } },
    globalTasks: { defaultTab: 'kanban', tabs: { kanban: true, list: true, cards: true, calendar: true, archives: true } },
    globalNotes: { defaultTab: 'cards', tabs: { cards: true, list: true } },
    project: { defaultTab: 'kanban', tabs: { overview: true, cards: true, list: true, kanban: true, gantt: true, timeline: true, notes: true, chat: true, docs: true, activity: true, archives: true } },
    workflow: { defaultTab: 'organigram', tabs: { map: true, organization: true, organigram: true, agents: true, processes: true, templates: true, tasks: true, kanban: true, timeline: true, procedures: true, software: true, jobTitles: true, roles: true, contingency: true, analytics: true, governance: true, whatif: true, permissions: true, journal: true } },
    globalCalendar: { defaultTab: 'grid', tabs: { grid: true, week: true, year: true, list: true } },
    globalFeed: { defaultTab: 'all', tabs: { all: true, manual: true, auto: true } }
  },
  ui: {
    workflowActionButtons: 'icon',
    feedSummaryAutoEnabled: true,
    wide: true
  }
};

let viewOptions = DEFAULT_VIEW_OPTIONS;

function getWorkflowActionButtonsMode() {
  return normalizeWorkflowActionButtonsMode(viewOptions?.ui?.workflowActionButtons);
}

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

function applyWorkflowActionButtonsModeToUI() {
  document.documentElement.setAttribute('data-wf-action-buttons', getWorkflowActionButtonsMode());
}

const actionUiHarmonizer = window.TaskMDAActionUiHarmonizer.create({
  normalizeActionButtonLabel,
  normalizeActionToken,
  getWorkflowActionButtonsMode
}) || null;

function scheduleActionButtonsDecorate() {
  if (!actionUiHarmonizer?.scheduleActionButtonsDecorate) return;
  actionUiHarmonizer.scheduleActionButtonsDecorate();
}

function ensureActionButtonsObserver() {
  if (!actionUiHarmonizer?.ensureActionButtonsObserver) return;
  actionUiHarmonizer.ensureActionButtonsObserver();
}

function deepClone(value) {
  try {
    return JSON.parse(JSON.stringify(value));
  } catch (_) {
    return value;
  }
}

function ensureViewSectionIntegrity(sectionKey, sectionOptions) {
  const meta = VIEW_SECTION_META[sectionKey];
  const safe = sectionOptions && typeof sectionOptions === 'object' ? sectionOptions : {};
  const result = { defaultTab: '', tabs: {}, pinned: {} };
  const keys = Object.keys(meta?.tabs || {});
  keys.forEach((tabKey) => {
    let val = safe.tabs?.[tabKey] !== false;
    // Forcer la visibilité des rubriques critiques dans la sidebar pour éviter le blocage utilisateur
    if (sectionKey === 'globalHub' && (tabKey === 'settings' || tabKey === 'dashboard')) {
      val = true;
    }
    result.tabs[tabKey] = val;
  });
  const enabledKeys = keys.filter((tabKey) => result.tabs[tabKey]);
  if (enabledKeys.length === 0 && keys.length > 0) {
    result.tabs[keys[0]] = true;
    enabledKeys.push(keys[0]);
  }
  
  keys.forEach((tabKey) => {
    // Le menu n'a pas de « Plus » : une rubrique y reste visible tant que l'Admin ne l'a pas détachée.
    // Ailleurs, les 4 premiers onglets activés sont visibles, les autres sous « Plus ».
    const enabledIndex = enabledKeys.indexOf(tabKey);
    result.pinned[tabKey] = sectionKey === 'globalHub' ? safe.pinned?.[tabKey] !== false : enabledIndex >= 0 && enabledIndex < 4;
  });

  const enabledAfterFix = keys.filter((tabKey) => result.tabs[tabKey]);
  // L'ancienne chronologie des tâches est devenue la liste groupée par échéance.
  const requestedDefault = sectionKey === 'globalTasks' && safe.defaultTab === 'timeline' ? 'list' : String(safe.defaultTab || '');
  result.defaultTab = enabledAfterFix.includes(requestedDefault) ? requestedDefault : (enabledAfterFix[0] || keys[0] || '');
  return result;
}

function normalizeViewOptions(raw = {}) {
  const defaults = deepClone(DEFAULT_VIEW_OPTIONS);
  const hasSections = raw && typeof raw === 'object' && raw.sections && typeof raw.sections === 'object';
  const next = hasSections ? { sections: {} } : defaults;
  if (hasSections) {
    Object.keys(VIEW_SECTION_META).forEach((sectionKey) => {
      next.sections[sectionKey] = ensureViewSectionIntegrity(sectionKey, raw.sections?.[sectionKey]);
    });
  } else {
    next.sections.globalTasks.tabs.list = Boolean(raw?.globalTasksList !== false);
    next.sections.project.tabs.list = Boolean(raw?.projectTasksList !== false);
    next.sections.globalCalendar.tabs.list = Boolean(raw?.calendarList !== false);
    Object.keys(VIEW_SECTION_META).forEach((sectionKey) => {
      next.sections[sectionKey] = ensureViewSectionIntegrity(sectionKey, next.sections[sectionKey]);
    });
  }
  next.ui = {
    workflowActionButtons: normalizeWorkflowActionButtonsMode(raw?.ui?.workflowActionButtons || defaults?.ui?.workflowActionButtons),
    feedSummaryAutoEnabled: raw?.ui?.feedSummaryAutoEnabled !== false,
    // Avant, une case par page : celle des projets vaut pour toutes.
    wide: raw?.ui?.wide ?? (raw?.ui?.workspaceWideSections?.projects !== false)
  };
  return next;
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
  return viewOptions?.sections?.[sectionKey]?.tabs?.[tabKey] !== false;
}

function isTabPinned(sectionKey, tabKey) {
  if (sectionKey !== 'globalHub') return true;
  if (tabKey === 'settings') return true;
  return viewOptions?.sections?.[sectionKey]?.pinned?.[tabKey] !== false;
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
  applyWorkflowActionButtonsModeToUI();
  scheduleActionButtonsDecorate();
  Object.entries(VIEW_SECTION_META).forEach(([sectionKey, sectionMeta]) => {
    Object.entries(sectionMeta.tabs).forEach(([tabKey, tabMeta]) => {
      const btn = document.getElementById(tabMeta.buttonId);
      if (!btn) return;
      // Le pinning ne concerne que la barre laterale transverse (globalHub).
      // Les onglets internes restent accessibles tant qu'ils sont actives.
      const visible = sectionKey === 'globalHub'
        ? (isTabEnabled(sectionKey, tabKey) && isTabPinned(sectionKey, tabKey))
        : isTabEnabled(sectionKey, tabKey);
      btn.classList.toggle('hidden', !visible);
    });
  });
  shellUiRuntime?.refreshNavGroups();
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

  if (isGlobalTasksViewActive()) {
    renderGlobalTasks().catch(() => null);
  }
  if (workspaceMode === 'global' && globalWorkspaceView === 'calendar') {
    renderGlobalCalendar().catch(() => null);
  }
  if (workspaceMode === 'global' && globalWorkspaceView === 'notes') {
    renderGlobalNotes().catch(() => null);
  }
  if (isGlobalFeedViewActive()) {
    renderGlobalFeed().catch(() => null);
  }
  renderGlobalSettings().catch(() => null);
  applyWorkspaceWidthMode();
}
