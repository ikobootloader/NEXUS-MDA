/**
 * Interface commune : chargement, thème, menu latéral, messages à l'écran, infobulles.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
 */

let currentUser = null;
let appBranding = null;
let loadingCounter = 0;
let loadingVisible = false;
let loadingShowTimer = null;
let loadingHideTimer = null;
let loadingLastShownAt = 0;
let loadingSuppressedDepth = 0;
const inlineSaveIndicatorTimers = new Map();
const LOADING_SHOW_DELAY_MS = 120;
const LOADING_MIN_VISIBLE_MS = 220;

/**
 * Controle l'overlay global de chargement et ajuste les attributs ARIA.
 * Le compteur `globalLoadingLockCount` permet d'eviter les clignotements
 * quand plusieurs actions concurrentes demandent un etat busy.
 */
function showLoading(show) {
  const loader = document.getElementById('loading');
  if (!loader) return;
  if (show) {
    if (loadingHideTimer) {
      clearTimeout(loadingHideTimer);
      loadingHideTimer = null;
    }
    if (loadingVisible || loadingShowTimer) return;
    loadingShowTimer = setTimeout(() => {
      loadingShowTimer = null;
      if (loadingCounter <= 0) return;
      loader.classList.remove('hidden');
      loadingVisible = true;
      loadingLastShownAt = Date.now();
    }, LOADING_SHOW_DELAY_MS);
    return;
  }

  if (loadingShowTimer) {
    clearTimeout(loadingShowTimer);
    loadingShowTimer = null;
  }
  if (!loadingVisible) {
    loader.classList.add('hidden');
    return;
  }
  const elapsed = Date.now() - loadingLastShownAt;
  const waitMs = Math.max(0, LOADING_MIN_VISIBLE_MS - elapsed);
  if (loadingHideTimer) {
    clearTimeout(loadingHideTimer);
  }
  loadingHideTimer = setTimeout(() => {
    loadingHideTimer = null;
    if (loadingCounter > 0) return;
    loader.classList.add('hidden');
    loadingVisible = false;
  }, waitMs);
}

/**
 * Execute une action asynchrone sous verrou de chargement global.
 * Reutilise `showLoading` pour empiler/depiler proprement l'etat busy.
 */
async function runWithLoading(action) {
  if (loadingSuppressedDepth > 0) {
    return await action();
  }
  loadingCounter += 1;
  showLoading(true);
  try {
    return await action();
  } finally {
    loadingCounter = Math.max(0, loadingCounter - 1);
    showLoading(loadingCounter > 0);
  }
}

/**
 * Execute une action sans activer l'overlay global.
 * Utile pour les operations de fond qui ne doivent pas bloquer l'UI.
 */
async function runWithoutGlobalLoading(action) {
  loadingSuppressedDepth += 1;
  try {
    return await action();
  } finally {
    loadingSuppressedDepth = Math.max(0, loadingSuppressedDepth - 1);
  }
}

/**
 * Determine le conteneur cible de l'indicateur inline selon le scope.
 */
function resolveInlineSaveIndicatorHost(scope) {
  if (scope === 'project-inline') return document.querySelector('#project-detail .project-header');
  return null;
}

/**
 * Cree (si necessaire) puis retourne l'indicateur inline de sauvegarde
 * associe au scope fourni.
 */
function ensureInlineSaveIndicator(scope) {
  const host = resolveInlineSaveIndicatorHost(scope);
  if (!host) return null;
  if (!host.classList.contains('inline-save-indicator-host')) {
    host.classList.add('inline-save-indicator-host');
  }
  let indicator = host.querySelector(`.inline-save-indicator[data-inline-save-scope="${scope}"]`);
  if (!indicator) {
    indicator = document.createElement('div');
    indicator.className = 'inline-save-indicator';
    indicator.setAttribute('data-inline-save-scope', scope);
    indicator.setAttribute('aria-live', 'polite');
    indicator.textContent = '';
    host.appendChild(indicator);
  }
  return indicator;
}

/**
 * Applique l'etat visuel de sauvegarde inline (`saving`, `saved`, `error`, `idle`).
 */
function setInlineSaveIndicator(scope, state) {
  const indicator = ensureInlineSaveIndicator(scope);
  if (!indicator) return;
  const timerKey = `hide::${scope}`;
  if (inlineSaveIndicatorTimers.has(timerKey)) {
    clearTimeout(inlineSaveIndicatorTimers.get(timerKey));
    inlineSaveIndicatorTimers.delete(timerKey);
  }
  indicator.classList.remove('is-saving', 'is-saved', 'is-error', 'is-visible');
  if (state === 'saving') {
    indicator.textContent = 'Enregistrement...';
    indicator.classList.add('is-saving', 'is-visible');
    return;
  }
  if (state === 'saved') {
    indicator.textContent = 'Enregistré';
    indicator.classList.add('is-saved', 'is-visible');
    inlineSaveIndicatorTimers.set(timerKey, setTimeout(() => {
      indicator.classList.remove('is-visible', 'is-saved');
      indicator.textContent = '';
      inlineSaveIndicatorTimers.delete(timerKey);
    }, 1200));
    return;
  }
  if (state === 'error') {
    indicator.textContent = 'Erreur de sauvegarde';
    indicator.classList.add('is-error', 'is-visible');
    inlineSaveIndicatorTimers.set(timerKey, setTimeout(() => {
      indicator.classList.remove('is-visible', 'is-error');
      indicator.textContent = '';
      inlineSaveIndicatorTimers.delete(timerKey);
    }, 2200));
  }
}

function showSetupError(message) {
  const errorEl = document.getElementById('setup-error');
  errorEl.textContent = message;
  errorEl.classList.remove('hidden');
}

function showMainContent() {
  document.getElementById('setup-screen').classList.add('hidden');
  document.getElementById('main-content').classList.remove('hidden');
  shellUiRuntime?.initSidebarCollapsedState?.();
  setActiveSidebarNav('dashboard');
  void sharedOutbox.flush();
  startDueReminders();
  startBackupReminders();
  startTaskAutoArchiveScheduler();
  ensureBrowserNotificationPermission();
}

function getStoredThemeChoice() {
  return window.TaskMDATheme.getStoredThemeChoice();
}

function applyTheme(choice, persist = true) {
  window.TaskMDATheme.applyTheme(choice, persist);
}

function toggleTheme() {
  window.TaskMDATheme.toggleTheme();
}

function initTheme() {
  window.TaskMDATheme.initTheme();
}

const EDITOR_CODE_THEME_STORAGE_KEY = 'taskmda_editor_code_theme';

function normalizeEditorCodeTheme(value) {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === 'github' || normalized === 'vscode') return normalized;
  return 'github';
}

function applyEditorCodeTheme(theme, persist = true) {
  const selected = normalizeEditorCodeTheme(theme);
  document.body.classList.remove('code-theme-github', 'code-theme-vscode');
  document.body.classList.add(`code-theme-${selected}`);
  if (persist) {
    localStorage.setItem(EDITOR_CODE_THEME_STORAGE_KEY, selected);
  }
  return selected;
}

function initEditorCodeTheme() {
  const stored = localStorage.getItem(EDITOR_CODE_THEME_STORAGE_KEY);
  return applyEditorCodeTheme(stored || 'github', false);
}

let shellUiRuntime = null;
let shellNotificationsRuntime = null;
let headerSearchRuntime = null;
let settingsRuntime = null;
let projectScreenRuntime = null;
let listsRuntime = null;
let taskSheetRuntime = null;
let projectSheetRuntime = null;
let itemsRuntime = null;
let feedRuntime = null;
let messengerRuntime = null;
let sideSheet = null;
let rgpdRuntime = null;
let siRuntime = null;
let projectComposerUiRuntime = null;
let projectOutsideClickUiRuntime = null;
let projectChatFiltersUiRuntime = null;
let fileInputsUiRuntime = null;
let editorInteropRuntime = null;
let globalDocRefUtilsRuntime = null;
let feedDigestUiRuntime = null;
let feedDigestEditorRuntime = null;
let feedDigestMimeRuntime = null;
let feedDigestPdfRuntime = null;
let feedDigestContentRuntime = null;
let attachmentsUiRuntime = null;
let discussionInputUiRuntime = null;
let docPreviewModalUiRuntime = null;

// Compatibility facades kept intentionally thin for legacy bind contracts.

function closeMobileSidebar() {
  shellUiRuntime?.closeMobileSidebar?.();
}

function applySidebarCollapsedState(collapsed, persist = true) {
  shellUiRuntime?.applySidebarCollapsedState?.(collapsed, persist);
}

function initSidebarCollapsedState() {
  shellUiRuntime?.initSidebarCollapsedState?.();
}

function toggleSidebarCollapsed() {
  shellUiRuntime?.toggleSidebarCollapsed?.();
}

/**
 * Met a jour le statut de synchronisation principal affiche dans l'interface.
 */
function updateSyncStatus(status) {
  const labels = { connected: 'Connecté', disconnected: 'Non connecté', syncing: 'Synchronisation...' };
  const statusEl = document.getElementById('sync-status');
  statusEl.className = `sync-status is-${status}`;
  statusEl.textContent = labels[status];
  updateFolderButtons();
}

/** Met à jour l'indicateur de partage : au repos, envoi en cours, ou nombre de modifications en attente. */
function updateBackgroundSyncStatus({ state, count, elsewhere = '' }) {
  const indicator = document.getElementById('bg-sync-indicator');
  const waiting = state === 'waiting';
  indicator.classList.remove('is-idle', 'is-queued', 'is-syncing', 'is-error');
  indicator.classList.add(waiting ? (sharedFolderHandle && !elsewhere ? 'is-error' : 'is-queued') : `is-${state}`);
  if (waiting) indicator.dataset.count = count;
  else delete indicator.dataset.count;
  const changes = `${count} modification${count > 1 ? 's' : ''}`;
  let title = 'Rien à partager';
  if (state === 'syncing') title = `Partage en cours (${count})`;
  else if (waiting && !sharedFolderHandle) title = `${changes} à partager dès que le dossier sera connecté`;
  else if (waiting && elsewhere) title = `${changes} en attente, pour le dossier « ${elsewhere} »`;
  else if (waiting) title = `${changes} en attente de partage, renvoi automatique`;
  indicator.title = title;
  indicator.setAttribute('aria-label', title);
}

function updateFolderButtons() {
  const linkBtn = document.getElementById('btn-link-folder');
  const supported = isFileSystemSupported();
  linkBtn.disabled = !supported;
  linkBtn.classList.toggle('opacity-50', !supported);
  document.getElementById('btn-link-folder-label').textContent = supported
    ? (sharedFolderHandle ? 'Changer de dossier' : 'Lier un dossier')
    : 'Dossier non supporté';
  document.getElementById('folder-menu-name').textContent = sharedFolderHandle
    ? `Dossier « ${getSharedFolderName()} »`
    : 'Aucun dossier partagé relié';
  document.getElementById('btn-unlink-folder').classList.toggle('hidden', !sharedFolderHandle);
}

function updateUserInfo() {
  if (!currentUser) return;

  const userInfo = document.getElementById('user-info');
  const userAvatar = document.getElementById('user-avatar');
  const userName = document.getElementById('user-name');

  if (currentUser.avatarDataUrl) {
    userAvatar.textContent = '';
    userAvatar.style.background = `center / cover no-repeat url('${currentUser.avatarDataUrl}')`;
  } else {
    userAvatar.textContent = getInitials(currentUser.name);
    userAvatar.style.background = stringToColor(currentUser.userId);
  }
  userName.textContent = currentUser.name;

  userInfo.classList.remove('hidden');
  document.getElementById('btn-user-logout').classList.remove('hidden');
}

function normalizeIconToken(raw) {
  return String(raw || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function deriveIconButtonTitle(element) {
  if (!element) return '';
  const explicitTitle = String(element.getAttribute('title') || '').trim();
  if (explicitTitle) return explicitTitle;

  const ariaLabel = String(element.getAttribute('aria-label') || '').trim();
  if (ariaLabel) return ariaLabel;

  const tooltip = String(element.getAttribute('data-tooltip') || '').trim();
  if (tooltip) return tooltip;

  const labelledBy = String(element.getAttribute('aria-labelledby') || '').trim();
  if (labelledBy) {
    const labels = labelledBy
      .split(/\s+/)
      .map((id) => document.getElementById(id))
      .filter(Boolean)
      .map((node) => String(node.textContent || '').trim())
      .filter(Boolean);
    if (labels.length > 0) return labels.join(' ');
  }

  const cloned = element.cloneNode(true);
  cloned.querySelectorAll('.material-symbols-outlined, .material-icons, svg, i, .sr-only').forEach((node) => node.remove());
  const text = String(cloned.textContent || '').replace(/\s+/g, ' ').trim();
  if (text) return text;

  const iconEl = element.querySelector('.material-symbols-outlined, .material-icons');
  const iconToken = normalizeIconToken(iconEl?.textContent || '');
  const iconMap = {
    add: 'Ajouter',
    add_circle: 'Ajouter',
    add_task: 'Nouvelle tâche',
    arrow_back: 'Retour',
    calendar_today: 'Calendrier',
    chat: 'Messagerie',
    chevron_left: 'Précédent',
    chevron_right: 'Suivant',
    close: 'Fermer',
    cloud_done: 'Connecté',
    cloud_off: 'Non connecté',
    delete: 'Supprimer',
    delete_forever: 'Supprimer',
    download: 'Télécharger',
    edit: 'Modifier',
    filter_alt: 'Filtres',
    fullscreen: 'Plein écran',
    grid_view: 'Vue grille',
    help: 'Aide',
    home: 'Accueil',
    list: 'Liste',
    menu: 'Menu',
    more_horiz: 'Plus',
    more_vert: 'Plus',
    open_in_new: 'Ouvrir',
    search: 'Rechercher',
    send: 'Envoyer',
    settings: 'Paramètres',
    tune: 'Réglages',
    view_list: 'Vue liste',
    visibility: 'Voir',
    zoom_in: 'Zoom avant',
    zoom_out: 'Zoom arrière'
  };
  if (iconMap[iconToken]) return iconMap[iconToken];
  if (iconToken) {
    const human = iconToken.replace(/_/g, ' ').trim();
    return human.charAt(0).toUpperCase() + human.slice(1);
  }
  return '';
}

function applyIconButtonTitles(root = document) {
  if (!root?.querySelectorAll) return;
  const clickable = root.querySelectorAll('button, a[role="button"], [data-icon-button]');
  clickable.forEach((element) => {
    if (!(element instanceof HTMLElement)) return;
    if (element.hasAttribute('data-skip-auto-title')) return;
    if (!element.querySelector('.material-symbols-outlined, .material-icons, svg, i')) return;
    const title = deriveIconButtonTitle(element);
    if (title) element.setAttribute('title', title);
  });
}

let iconButtonTitleObserver = null;
function startIconButtonTitleObserver() {
  applyIconButtonTitles(document);
  if (iconButtonTitleObserver || typeof MutationObserver === 'undefined' || !document.body) return;
  let scheduled = false;
  iconButtonTitleObserver = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      applyIconButtonTitles(document);
    });
  });
  iconButtonTitleObserver.observe(document.body, { childList: true, subtree: true });
}

function downloadBlobFile(content, filename, mimeType = 'application/octet-stream') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function formatExportDateTag() {
  return coreFormatExportDateTag(new Date());
}

function showToast(message, duration = 3000) {
  window.TaskMDAUI.showToast(message, duration);
}

async function notifyNewEvent(projectId, event = null) {
  await refreshHome();

  // Si on est dans la vue détaillée de ce projet, la rafraîchir
  if (currentProjectId === projectId) {
    await showProjectDetail(projectId);
  } else if (isProjectsListViewActive()) {
    await renderProjects();
    applyLiveSearchFilter();
  } else if (isGlobalTasksViewActive()) {
    await renderGlobalTasks();
  }
}

let otherTabRefreshTimer = null;

/** Une modification faite dans un autre onglet : compteurs et vue Tâches à jour, en une fois pour une rafale. */
function refreshAfterOtherTabChange() {
  clearTimeout(otherTabRefreshTimer);
  otherTabRefreshTimer = setTimeout(async () => {
    if (!window.TaskMDACrypto.isUnlocked() || !dbInstance) return;
    if (isGlobalTasksViewActive()) await renderGlobalTasks();
    if (isGlobalNotesViewActive()) await renderGlobalNotes();
    if (isGlobalDocsViewActive()) await renderGlobalDocs();
    if (isGlobalMessagesViewActive()) await renderGlobalMessages();
    if (isGlobalViewActive('rgpd')) await listsRuntime.render('rgpd');
    await sideSheet.refresh();
    refreshRgpdCards();
    renderCalendarView();
  }, 200);
}

function resetWorkspaceScrollTop() {
  if (typeof window.scrollTo === 'function') {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }
  const candidates = [
    document.scrollingElement,
    document.documentElement,
    document.body,
    document.querySelector('.content'),
    document.querySelector('.workspace')
  ];
  candidates.forEach((node) => {
    if (node && typeof node.scrollTop === 'number') {
      node.scrollTop = 0;
    }
  });
}

function updateTopbarHeightVar() {
  const topbar = document.querySelector('.topbar');
  const root = document.documentElement;
  if (!topbar || !root) return;
  const measured = Math.max(56, Math.round(topbar.getBoundingClientRect().height || 0));
  root.style.setProperty('--topbar-height', `${measured}px`);
  root.style.setProperty('--project-sticky-top', `${Math.max(60, measured + 8)}px`);
}

function normalizeSharingMode(mode, fallback = 'private') {
  return coreNormalizeSharingMode(mode, fallback);
}

function normalizeProjectReadAccess(value, fallback = 'private') {
  return coreNormalizeProjectReadAccess(value, fallback);
}

function taskDueDateKey(task) {
  // Récurrence : la prochaine occurrence est persistée dans `dueDate` après rollover.
  // Ne pas laisser `deadlineDate` / champs flexibles plus anciens masquer cette date.
  if (task?.recurring?.enabled) {
    const direct = normalizeCalendarYmd(task?.dueDate || '');
    if (direct) return direct;
  }
  const normalized = normalizeTaskOrProjectDeadline(task, task?.dueDate || '');
  const dueDate = normalized.dueDate || '';
  if (!dueDate) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return dueDate;
  const d = new Date(dueDate);
  if (Number.isNaN(d.getTime())) return null;
  return toYmd(d);
}

/**
 * Période calendrier d'une tâche à échéance "période" (début ≠ fin).
 * Les tâches récurrentes restent sur leur prochaine échéance (la période d'origine n'est pas replanifiée).
 */
function getTaskCalendarPeriod(task) {
  if (!task || task.recurring?.enabled) return null;
  const deadline = normalizeTaskOrProjectDeadline(task, task.dueDate || '');
  if (deadline.mode !== 'period' || !deadline.start || !deadline.end || deadline.start === deadline.end) return null;
  return { start: deadline.start, end: deadline.end };
}

async function setProjectsViewMode(mode) {
  projectsViewMode = mode;
  localStorage.setItem('taskmda_projects_view', mode);
  await renderProjects();
}
