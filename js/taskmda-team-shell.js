/**
 * Cadre de la page : thème, menu latéral et onglets, largeur des fiches.
 *
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

const THEME_KEY = 'taskmda_theme_choice';
const SIDEBAR_COMPACT_KEY = 'taskmda_sidebar_compact';
const SHEET_WIDTH_KEY = 'taskmda_sheet_width';
const SHEET_LIMITS = { min: 420, list: 400, step: 40 }; // en pixels ; `list` : place laissée à la liste

const isScreenUnder = (width) => window.matchMedia(`(max-width: ${width}px)`).matches;
const shellElement = () => document.getElementById('main-content');

/** Enregistre un choix de ce poste ; une valeur vide l'oublie. */
function keepChoice(key, value) {
  if (value) localStorage.setItem(key, value);
  else localStorage.removeItem(key);
}

// --- Thème ---------------------------------------------------------------------------------------------------------------

const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
const isDarkTheme = () => document.documentElement.classList.contains('dark');

function getStoredThemeChoice() {
  const choice = localStorage.getItem(THEME_KEY);
  return ['light', 'dark'].includes(choice) ? choice : 'system';
}

function showTheme() {
  const choice = getStoredThemeChoice();
  const isDark = choice === 'system' ? systemDark.matches : choice === 'dark';
  document.documentElement.classList.toggle('dark', isDark);
  document.documentElement.classList.toggle('light', !isDark);
  document.getElementById('theme-toggle-icon').textContent = isDark ? 'light_mode' : 'dark_mode';
  document.getElementById('theme-toggle-label').textContent = isDark ? 'Mode clair' : 'Mode sombre';
}

function applyTheme(choice) {
  keepChoice(THEME_KEY, choice !== 'system' && choice);
  showTheme();
}

const toggleTheme = () => applyTheme(isDarkTheme() ? 'light' : 'dark');

function initTheme() {
  showTheme();
  systemDark.addEventListener('change', showTheme);
}

// --- Menu ----------------------------------------------------------------------------------------------------------------

const getGroupTabs = (group) => document.querySelector(`[data-nav-tabs="${group}"]`);

/** Affiche le dernier onglet utilisé d'une entrée du menu, sinon le premier. */
function openNavGroup(group) {
  const tabs = [...getGroupTabs(group).querySelectorAll('.section-tab:not(.hidden)')];
  const last = localStorage.getItem(`taskmda_nav_${group}`);
  (tabs.find((tab) => tab.id === last) || tabs[0])?.click();
}

/** Une entrée du menu dont tous les onglets sont masqués disparaît ; un onglet seul n'est pas affiché. */
function refreshNavGroups() {
  document.querySelectorAll('#sidebar [data-nav-group]').forEach((link) => {
    const tabs = getGroupTabs(link.dataset.navGroup);
    const count = tabs.querySelectorAll('.section-tab:not(.hidden)').length;
    link.classList.toggle('hidden', count === 0);
    tabs.classList.toggle('hidden', count < 2 || !link.classList.contains('active'));
  });
}

function setActiveSidebarNav(navKey) {
  document.querySelectorAll('#sidebar a.nav-link, .section-tab').forEach((link) => {
    const active = link.id === `nav-${navKey}` || Boolean(getGroupTabs(link.dataset.navGroup)?.querySelector(`#nav-${navKey}`));
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
    if (active && link.matches('.section-tab')) localStorage.setItem(`taskmda_nav_${link.parentElement.dataset.navTabs}`, link.id);
  });
  refreshNavGroups();
  applyWorkspaceWidthMode();
}

/** Menu des petits écrans, ouvert par-dessus la page. */
function showMobileSidebar(isOpen) {
  document.getElementById('sidebar').classList.toggle('open', isOpen);
  document.getElementById('mobile-overlay').classList.toggle('hidden', !isOpen);
}
const closeMobileSidebar = () => showMobileSidebar(false);

const isSidebarKeptCompact = () => localStorage.getItem(SIDEBAR_COMPACT_KEY) === '1';

/** Réduit ou déplie le menu, sans changer le choix de la personne. */
function applySidebarCollapsedState(collapsed = isSidebarKeptCompact()) {
  const isCompact = collapsed && !isScreenUnder(1023);
  const action = isCompact ? 'Déplier' : 'Réduire';
  const button = document.getElementById('btn-sidebar-collapse');
  shellElement().classList.toggle('sidebar-collapsed', isCompact);
  document.getElementById('sidebar-collapse-icon').textContent = isCompact ? 'left_panel_open' : 'left_panel_close';
  document.getElementById('sidebar-collapse-label').textContent = action;
  button.title = `${action} le menu`;
  button.setAttribute('aria-label', button.title);
  document.querySelectorAll('#sidebar a.nav-link, #btn-create').forEach((link) => {
    if (isCompact) link.title = link.querySelector('.nav-link-label, .sidebar-btn-label').textContent;
    else link.removeAttribute('title');
  });
}

let sidebarTransitionTimer = 0;

function toggleSidebarCollapsed() {
  const { classList } = shellElement();
  const isCompact = !classList.contains('sidebar-collapsed');
  const TRANSITIONS = ['sidebar-transitioning', 'sidebar-transitioning-collapse', 'sidebar-transitioning-expand'];
  clearTimeout(sidebarTransitionTimer);
  classList.remove(...TRANSITIONS);
  classList.add(TRANSITIONS[0], TRANSITIONS[isCompact ? 1 : 2]);
  sidebarTransitionTimer = setTimeout(() => classList.remove(...TRANSITIONS), 260);
  applySidebarCollapsedState(isCompact);
  keepChoice(SIDEBAR_COMPACT_KEY, classList.contains('sidebar-collapsed') && '1');
}

// --- Largeur de la fiche de droite, la même pour toutes --------------------------------------------------------------------

/** Sans largeur : celle d'origine, donnée par la feuille de style. */
function setSheetWidth(width) {
  if (width) shellElement().style.setProperty('--sheet-width', `${width}px`);
  else shellElement().style.removeProperty('--sheet-width');
}

function keepSheetWidth(width) {
  setSheetWidth(width);
  keepChoice(SHEET_WIDTH_KEY, width);
}

/** Sous 1 240 px, la fiche passe devant la liste : seul le menu réduit garde sa place. */
function clampSheetWidth(width) {
  const max = window.innerWidth - (isScreenUnder(1240) ? 72 : document.querySelector('.content').getBoundingClientRect().left + SHEET_LIMITS.list);
  return Math.round(Math.max(SHEET_LIMITS.min, Math.min(max, width)));
}

function bindSheetResizer(sheet) {
  const handle = document.createElement('div');
  handle.className = 'sheet-resizer';
  handle.tabIndex = 0;
  Object.entries({ role: 'separator', 'aria-orientation': 'vertical', 'aria-label': 'Largeur de la fiche', 'aria-valuemin': SHEET_LIMITS.min }).forEach(([name, value]) => handle.setAttribute(name, value));
  const readWidth = () => clampSheetWidth(parseInt(getComputedStyle(shellElement()).getPropertyValue('--sheet-width'), 10));
  const describe = () => {
    handle.setAttribute('aria-valuemax', clampSheetWidth(Infinity));
    handle.setAttribute('aria-valuenow', readWidth());
  };
  let dragged = 0;
  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    shellElement().classList.add('is-resizing');
  });
  handle.addEventListener('pointermove', ({ pointerId, clientX }) => {
    if (!handle.hasPointerCapture(pointerId)) return;
    dragged = clampSheetWidth(window.innerWidth - clientX);
    setSheetWidth(dragged);
  });
  handle.addEventListener('lostpointercapture', () => {
    shellElement().classList.remove('is-resizing');
    if (dragged) keepSheetWidth(dragged);
    dragged = 0;
  });
  handle.addEventListener('dblclick', () => keepSheetWidth(0));
  handle.addEventListener('focus', describe);
  handle.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: SHEET_LIMITS.step, ArrowRight: -SHEET_LIMITS.step }[event.key];
    if (!step && event.key !== 'Enter') return;
    event.preventDefault();
    event.stopPropagation();
    keepSheetWidth(step ? clampSheetWidth(readWidth() + step) : 0);
    describe();
  });
  sheet.append(handle);
}

// --- Mise en place -------------------------------------------------------------------------------------------------------

function updateTopbarHeightVar() {
  const height = Math.max(56, Math.round(document.querySelector('.topbar').getBoundingClientRect().height));
  document.documentElement.style.setProperty('--topbar-height', `${height}px`);
}

function bindShellNavigation() {
  setSheetWidth(Number(localStorage.getItem(SHEET_WIDTH_KEY)) || 0);
  document.querySelectorAll('.task-sheet').forEach(bindSheetResizer);
  document.getElementById('btn-sidebar-collapse').addEventListener('click', toggleSidebarCollapsed);
  document.getElementById('mobile-menu-btn').addEventListener('click', () => showMobileSidebar(true));
  document.getElementById('mobile-overlay').addEventListener('click', closeMobileSidebar);

  updateTopbarHeightVar();
  requestAnimationFrame(updateTopbarHeightVar);
  window.addEventListener('resize', () => {
    updateTopbarHeightVar();
    // Le menu reste réduit tant qu'une fiche occupe la droite de l'écran.
    applySidebarCollapsedState(Boolean(document.querySelector('.task-sheet:not(.hidden)')) || isSidebarKeptCompact());
  });

  document.getElementById('create-menu').addEventListener('click', ({ target }) => {
    const { create } = target.closest('button')?.dataset || {};
    if (create) creations[create]();
    closeMobileSidebar();
  });
  document.getElementById('sidebar').addEventListener('click', (event) => {
    const link = event.target.closest('[data-nav-group]');
    if (!link) return;
    event.preventDefault();
    openNavGroup(link.dataset.navGroup);
  });
  // Chaque entrée ouvre sa rubrique ; Workflow rouvre le dernier groupe affiché.
  const openings = {
    ...Object.fromEntries(Object.keys(VIEW_SECTION_META.globalHub.tabs).map((view) => [view, () => showGlobalWorkspace(view)])),
    dashboard: showDashboard,
    projects: showProjectsWorkspace,
    workflow: () => openWorkflowSidebarGroup(localStorage.getItem('taskmda_sidebar_workflow_group'))
  };
  Object.entries(openings).forEach(([view, open]) => document.getElementById(`nav-${view}`).addEventListener('click', async (event) => {
    event.preventDefault();
    await open();
    closeMobileSidebar();
  }));
}
