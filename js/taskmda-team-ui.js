/**
 * Interface commune : chargement, thème, menu latéral, messages à l'écran, infobulles.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

let currentUser = null;
let appBranding = null;
let loadingCounter = 0;
let loadingVisible = false;
let loadingShowTimer = null;
let loadingHideTimer = null;
let loadingLastShownAt = 0;
let loadingSuppressedDepth = 0;
const LOADING_SHOW_DELAY_MS = 120;
const LOADING_MIN_VISIBLE_MS = 220;

/**
 * Controle l'overlay global de chargement et ajuste les attributs ARIA.
 * Ne s'appelle que par `runWithLoading`, qui compte les actions en cours.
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

let inlineSaveTimer = 0;

/** Champ du projet modifié sur place : `saving`, `saved` ou `error`, à côté du titre. */
function setInlineSaveIndicator(state) {
  const indicator = document.getElementById('inline-save-indicator');
  const [text, delay] = { saving: ['Enregistrement...'], saved: ['Enregistré', 1200], error: ['Erreur de sauvegarde', 2200] }[state];
  clearTimeout(inlineSaveTimer);
  indicator.className = `inline-save-indicator is-visible is-${state}`;
  indicator.textContent = text;
  if (delay) inlineSaveTimer = setTimeout(() => {
    indicator.className = 'inline-save-indicator';
    indicator.textContent = '';
  }, delay);
}

function showMainContent() {
  document.getElementById('main-content').classList.remove('hidden');
  shellUiRuntime?.initSidebarCollapsedState?.();
  setActiveSidebarNav('dashboard');
  void sharedOutbox.flush();
  startDueReminders();
  startBackupReminders();
  void window.TaskMdaFileWatcher.startAll();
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

let shellUiRuntime = null;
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
let proposalsRuntime = null;
let siRuntime = null;
let feedDigestPdfRuntime = null;
let attachmentsUiRuntime = null;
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
  const labels = { connected: 'Connecté', disconnected: getSharedFolderName() === null ? 'Non connecté' : 'À rouvrir', syncing: 'Synchronisation...' };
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
  const name = getSharedFolderName();
  const isClosed = supported && !sharedFolderHandle && name !== null;
  document.getElementById('btn-link-folder-label').textContent = supported
    ? (name === null ? 'Lier un dossier' : 'Changer de dossier')
    : 'Dossier non supporté';
  document.getElementById('folder-menu-name').textContent = name === null
    ? 'Aucun dossier partagé relié'
    : `Dossier « ${name} »${isClosed ? ', à rouvrir' : ''}`;
  document.getElementById('btn-reopen-folder').classList.toggle('hidden', !isClosed);
  document.getElementById('btn-unlink-folder').classList.toggle('hidden', name === null);
}

function updateUserInfo() {
  if (!currentUser) return;

  const userInfo = document.getElementById('user-info');
  const userAvatar = document.getElementById('user-avatar');
  const userName = document.getElementById('user-name');

  const photo = sanitizeAvatarDataUrl(currentUser.avatarDataUrl);
  if (photo) {
    userAvatar.textContent = '';
    userAvatar.style.background = `center / cover no-repeat url('${photo}')`;
  } else {
    userAvatar.textContent = getInitials(currentUser.name);
    userAvatar.style.background = stringToColor(currentUser.userId);
  }
  userName.textContent = currentUser.name;

  userInfo.classList.remove('hidden');
  document.getElementById('btn-user-logout').classList.remove('hidden');
}

/** Un bouton sans texte montre son nom au survol. */
function applyIconButtonTitles() {
  document.querySelectorAll('button[aria-label]:not([title])').forEach((button) => { button.title = button.ariaLabel; });
}

let iconButtonTitleObserver = null;
function startIconButtonTitleObserver() {
  applyIconButtonTitles();
  if (iconButtonTitleObserver) return;
  let scheduled = false;
  iconButtonTitleObserver = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      applyIconButtonTitles();
    });
  });
  iconButtonTitleObserver.observe(document.body, { childList: true, subtree: true });
}

/** Imprime une page dans sa propre fenêtre ou, si le navigateur la bloque, dans un cadre caché. */
function printHtml(html) {
  const popup = window.open('', '_blank', 'width=1100,height=800');
  if (popup) {
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
    setTimeout(() => popup.print(), 350);
    return;
  }
  const frame = Object.assign(document.createElement('iframe'), { srcdoc: html });
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  frame.setAttribute('aria-hidden', 'true');
  frame.onload = () => {
    frame.contentWindow.onafterprint = () => frame.remove();
    setTimeout(() => frame.contentWindow.print(), 260);
  };
  document.body.appendChild(frame);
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

async function notifyNewEvent(projectId) {
  await refreshHome();

  // Si on est dans la vue détaillée de ce projet, la rafraîchir
  if (currentProjectId === projectId) {
    await showProjectDetail(projectId);
  } else if (isProjectsListViewActive()) {
    await renderProjects();
    applyLiveSearchFilter();
  } else if (isGlobalViewActive('tasks')) {
    await renderGlobalTasks();
  }
}

let otherTabRefreshTimer = null;

/** Une modification faite dans un autre onglet : compteurs et vue Tâches à jour, en une fois pour une rafale. */
function refreshAfterOtherTabChange() {
  clearTimeout(otherTabRefreshTimer);
  otherTabRefreshTimer = setTimeout(async () => {
    if (!window.TaskMDACrypto.isUnlocked() || !dbInstance) return;
    if (isGlobalViewActive('tasks')) await renderGlobalTasks();
    if (isGlobalViewActive('notes')) await renderGlobalNotes();
    if (isGlobalViewActive('docs')) await renderGlobalDocs();
    if (isGlobalViewActive('messages')) await renderGlobalMessages();
    if (isGlobalViewActive('rgpd')) await listsRuntime.render('rgpd');
    if (isGlobalViewActive('proposals')) await listsRuntime.render('proposals');
    await sideSheet.refresh();
    refreshRgpdCards();
    renderCalendarView();
  }, 200);
}

function resetWorkspaceScrollTop() {
  document.querySelector('.content').scrollTop = 0;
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
