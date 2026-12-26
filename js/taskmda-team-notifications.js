/**
 * Notifications et rappels.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
 */

const NOTIFICATIONS_ROW = 'notifications';
const FORMER_NOTIFICATIONS_KEY = 'taskmda_notifications'; // en clair, jusqu'en décembre 2026
let notificationsSaving = Promise.resolve();

async function loadNotifications() {
  const former = localStorage.getItem(FORMER_NOTIFICATIONS_KEY);
  const row = await getDecrypted('appSettings', NOTIFICATIONS_ROW, 'key');
  notifications = row?.items || readFormerNotifications(former);
  if (!former) return;
  await saveNotifications();
  localStorage.removeItem(FORMER_NOTIFICATIONS_KEY);
}

function readFormerNotifications(text) {
  try {
    return JSON.parse(text) || [];
  } catch {
    return [];
  }
}

/** Chiffrées dans la base, l'une après l'autre : c'est toujours la dernière liste qui reste. */
function saveNotifications() {
  notificationsSaving = notificationsSaving
    .then(() => putEncrypted('appSettings', { key: NOTIFICATIONS_ROW, items: notifications }, 'key'))
    .catch((error) => console.warn('Notifications not saved:', error));
  return notificationsSaving;
}

function addNotification(title, body, projectId = null, meta = {}) {
  const payload = meta && typeof meta === 'object' ? meta : {};
  const actorUserId = String(payload.actorUserId || (currentUser?.userId || '')).trim();
  const inferredSelfAction = !payload.actorUserId && !payload.actorName;
  const suppressSelf = payload.allowSelf === true ? false : (
    (actorUserId && actorUserId === String(currentUser?.userId || '')) || inferredSelfAction
  );
  if (suppressSelf) return;
  const nextNotification = {
    id: uuidv4(),
    title: String(title || 'Notification'),
    body: String(body || ''),
    projectId: projectId || null,
    actorUserId: actorUserId || null,
    actorName: String(payload.actorName || currentUser?.name || 'Système'),
    targetType: payload.targetType || null,
    targetId: payload.targetId || null,
    targetView: payload.targetView || null,
    linkLabel: payload.linkLabel || null,
    actorIcon: payload.actorIcon || null,
    actionType: payload.actionType || null,
    actionLabel: payload.actionLabel || null,
    actionPayload: payload.actionPayload || null,
    dedupeKey: payload.dedupeKey || null,
    timestamp: Date.now(),
    read: false
  };
  // La même alerte n'apparaît qu'une fois, avec sa date la plus récente.
  if (nextNotification.dedupeKey) notifications = notifications.filter((item) => item.dedupeKey !== nextNotification.dedupeKey);
  notifications = window.TaskMDANotifications.add(notifications, nextNotification, 120);
  saveNotifications();
  renderNotifications();
}

function isCurrentUserAssignedToTask(task, state) {
  const me = String(currentUser?.userId || '').trim();
  if (!me || !task) return false;
  const entries = getTaskAssigneeEntries(task, state);
  return entries.some(entry => String(entry?.userId || '').trim() === me);
}

function buildCollaboratorNotificationFromEvent(event, state) {
  if (!event || !state?.project) return null;
  const me = String(currentUser?.userId || '').trim();
  if (!me) return null;
  if (String(event.author || '') === me) return null;
  const actor = resolveKnownUserIdentity(event.author, event.payload?.authorName || 'Collaborateur');
  const actorName = actor.name || 'Collaborateur';
  const projectName = state.project.name || 'Projet';
  if (event.type === EventTypes.REMOVE_MEMBER && String(event.payload?.userId || '') === me) {
    return {
      title: 'Retrait du projet',
      body: `${actorName} vous a retiré du projet "${projectName}".`,
      projectId: null,
      meta: { actorUserId: event.author, actorName },
      browserTag: `member:${event.projectId}:${event.eventId}`
    };
  }
  if (!hasProjectAccess(state, me)) return null;

  if (event.type === EventTypes.ADD_MEMBER && String(event.payload?.userId || '') === me) {
    return {
      title: event.payload.roleChanged ? 'Rôle modifié' : 'Ajout au projet',
      body: event.payload.roleChanged
        ? `${actorName} vous a donné le rôle ${event.payload.roleLabel || getProjectRoleLabel(event.payload.role)} dans "${projectName}".`
        : `${actorName} vous a ajouté au projet "${projectName}".`,
      projectId: event.projectId,
      meta: { actorUserId: event.author, actorName, targetView: 'list', linkLabel: 'Ouvrir le projet' },
      browserTag: `member:${event.projectId}:${event.eventId}`
    };
  }

  if (event.type === EventTypes.SEND_MESSAGE) {
    return {
      title: 'Nouveau message',
      body: `${actorName} a envoyé un message dans "${projectName}".`,
      projectId: event.projectId,
      meta: { actorUserId: event.author, actorName, targetType: 'message', targetId: event.eventId, targetView: 'chat', linkLabel: 'Ouvrir la discussion' },
      browserTag: `msg:${event.projectId}:${event.eventId}`
    };
  }

  if (event.type === EventTypes.REMOVE_MEMBER && event.payload?.handover?.userId === me) {
    const { count } = event.payload.handover;
    return {
      title: count > 1 ? 'Tâches confiées' : 'Tâche confiée',
      body: `${actorName} vous a confié ${count} tâche${count > 1 ? 's' : ''} dans "${projectName}".`,
      projectId: event.projectId,
      meta: { actorUserId: event.author, actorName, targetView: 'list', linkLabel: 'Ouvrir le projet' },
      browserTag: `handover:${event.projectId}:${event.eventId}`
    };
  }

  if (event.type === EventTypes.CREATE_TASK || event.type === EventTypes.UPDATE_TASK) {
    if (event.payload?.handover) return null; // annoncées ensemble par le retrait du membre
    const taskId = String(event.payload?.taskId || '').trim();
    const task = (state.tasks || []).find(t => String(t.taskId || '') === taskId);
    if (!task || !isCurrentUserAssignedToTask(task, state)) return null;
    const statusLabel = getTaskStatusMeta(task.status).label;
    const isCreated = event.type === EventTypes.CREATE_TASK;
    return {
      title: isCreated ? 'Tâche assignée' : 'Tâche mise à jour',
      body: isCreated
        ? `${actorName} vous a assigné la tâche "${task.title || 'Tâche'}".`
        : `${actorName} a mis à jour "${task.title || 'Tâche'}" (${statusLabel}).`,
      projectId: event.projectId,
      meta: { actorUserId: event.author, actorName, targetType: 'task', targetId: task.taskId, targetView: 'list', linkLabel: 'Ouvrir la tâche' },
      browserTag: `task:${event.projectId}:${task.taskId}:${event.eventId}`
    };
  }

  const changes = event.payload?.changes || {};
  if (event.type === EventTypes.UPDATE_PROJECT && 'archivedForAllAt' in changes) {
    const isArchived = !!changes.archivedForAllAt;
    return {
      title: isArchived ? 'Projet archivé' : 'Projet restauré',
      body: `${actorName} a ${isArchived ? 'archivé' : 'restauré'} "${projectName}" pour tous${changes.archiveReason ? ` : ${changes.archiveReason}` : ''}`,
      projectId: event.projectId,
      meta: { actorUserId: event.author, actorName, targetView: 'list', linkLabel: 'Ouvrir le projet' },
      browserTag: `project-archive:${event.projectId}:${event.eventId}`
    };
  }
  if (event.type === EventTypes.UPDATE_DOCUMENT && 'removedAt' in changes) {
    const isRemoved = !!changes.removedAt;
    const docId = String(event.payload.docId || '');
    const doc = (isRemoved ? state.removedDocuments : state.documents).find((item) => String(item.docId) === docId);
    if (!doc) return null;
    const reason = isRemoved && changes.removalReason ? ` : ${changes.removalReason}` : '';
    return {
      title: isRemoved ? 'Document retiré' : 'Document restauré',
      body: `"${doc.name}" ${isRemoved ? 'retiré' : 'restauré'} par ${actorName} dans "${projectName}"${reason}`,
      projectId: event.projectId,
      meta: { actorUserId: event.author, actorName, targetType: 'document', targetId: docId, targetView: 'docs', linkLabel: 'Ouvrir les documents' },
      browserTag: `document:${event.projectId}:${event.eventId}`
    };
  }
  return null;
}

async function maybeNotifyCollaboratorEvent(event) {
  if (!event?.projectId) return false;
  const state = await getProjectState(event.projectId, { ignoreAccessCheck: true });
  if (!state?.project) return false;
  const info = buildCollaboratorNotificationFromEvent(event, state);
  if (!info) return false;
  addNotification(info.title, info.body, info.projectId, info.meta);
  emitBrowserNotification(info.title, info.body, info.browserTag);
  return true;
}

const MY_TASKS_LINK = 'Voir mes tâches';

async function openNotification(notificationId) {
  const notif = notifications.find(n => n.id === notificationId);
  if (!notif) return;
  notifications = window.TaskMDANotifications.markRead(notifications, notificationId);
  saveNotifications();
  renderNotifications();
  if (notif.projectId) {
    await showProjectDetail(notif.projectId);
    if (notif.targetView) {
      setProjectView(notif.targetView === 'list' ? 'tasks' : notif.targetView);
    }
  } else if (notif.targetView === 'my-tasks' || notif.linkLabel === MY_TASKS_LINK) { // les anciens rappels visaient l'accueil
    listsRuntime.setOnlyFilter('tasks', 'mine');
    await showGlobalWorkspace('tasks');
  } else if (notif.targetView === 'dashboard') {
    showDashboard();
  } else if (notif.targetView === 'profile') {
    await openSettingsPage('protection', 'Sauvegarder automatiquement');
  } else if (notif.targetView === 'settings') {
    await openSettingsPage('partage');
  } else if (notif.targetView === 'global-tasks') {
    await showGlobalWorkspace('tasks');
  } else if (notif.targetView === 'global-calendar') {
    await showGlobalWorkspace('calendar');
  } else if (notif.targetView === 'global-docs') {
    await showGlobalWorkspace('docs');
  } else if (notif.targetView === 'feed') {
    await showGlobalWorkspace('feed');
  } else if (notif.targetView === 'messages') {
    await messengerRuntime.open(notif.hint || notif.actorUserId, notif.targetId);
  }
  if (notif.targetType === 'task' && notif.targetId) {
    await openGlobalTaskDetails(buildGlobalTaskRef(notif.projectId
      ? { sourceType: 'project', sourceProjectId: notif.projectId, taskId: notif.targetId }
      : { sourceType: 'standalone', id: notif.targetId }));
  }
  if (notif.targetType === 'file-watcher') await openSettingsPage('dossiers');
  if (notif.targetType === 'message' && notif.targetId) {
    const target = document.getElementById(`message-item-${notif.targetId}`);
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  if (notif.targetType === 'global-post' && notif.targetId) {
    await openGlobalFeedPost(notif.targetId);
  }
  toggleNotificationsPanel(false);
}

function markAllNotificationsRead() {
  notifications = window.TaskMDANotifications.markAllRead(notifications);
  saveNotifications();
  renderNotifications();
}

function clearNotifications() {
  notifications = [];
  saveNotifications();
  renderNotifications();
}

const NOTIFIED_EVENT_IDS_STORAGE_KEY = 'taskmda_notified_event_ids_v1';
const NOTIFIED_EVENT_IDS_MAX = 3000;

function loadNotifiedEventIds() {
  try {
    const raw = localStorage.getItem(NOTIFIED_EVENT_IDS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter(Boolean).map((id) => String(id)));
  } catch {
    return new Set();
  }
}

function saveNotifiedEventIds(idsSet) {
  try {
    const arr = Array.from(idsSet || []).slice(-NOTIFIED_EVENT_IDS_MAX);
    localStorage.setItem(NOTIFIED_EVENT_IDS_STORAGE_KEY, JSON.stringify(arr));
  } catch {
    // ignore quota/storage errors
  }
}

function renderNotifications() {
  const list = document.getElementById('notifications-list');
  const badge = document.getElementById('notif-badge');
  if (!list || !badge) return;

  const unread = window.TaskMDANotifications.unreadCount(notifications);
  badge.textContent = unread > 99 ? '99+' : String(unread);
  badge.classList.toggle('hidden', unread === 0);

  if (notifications.length === 0) {
    list.innerHTML = '<p class="text-sm text-slate-500 text-center py-6">Aucune notification</p>';
    return;
  }

  list.innerHTML = notifications.map(item => `
        <div class="w-full text-left rounded-xl border px-3 py-2 ${
      item.read ? 'border-slate-100 bg-white' : 'border-blue-200 bg-blue-50 shadow-sm'
    } hover:bg-slate-50">
          <button type="button" onclick="openNotification(${jsArg(item.id)})" class="w-full text-left">
          <div class="flex items-start justify-between gap-2">
            <p class="text-sm ${item.read ? 'font-medium text-slate-700' : 'font-bold text-slate-900'}">${escapeHtml(item.title || 'Information')}</p>
            <span class="text-[10px] text-slate-500">${new Date(item.timestamp).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
          </div>
          <p class="text-xs ${item.read ? 'text-slate-600' : 'text-slate-700'} mt-1">${escapeHtml(item.body || '')}</p>
          <div class="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
            ${item.read ? '' : '<span class="inline-block w-2 h-2 rounded-full bg-blue-500" aria-hidden="true"></span>'}
            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
              <span class="material-symbols-outlined text-[13px]">${item.actorIcon || 'person'}</span>
              <span>${escapeHtml(item.actorName || 'Système')}</span>
            </span>
            ${item.linkLabel ? `
              <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                <span class="material-symbols-outlined text-[13px]">link</span>
                <span>${escapeHtml(item.linkLabel)}</span>
              </span>
              ` : ''}
          </div>
          </button>
          ${(item.actionType && item.actionLabel) ? `
            <div class="mt-2">
              <button
                type="button"
                onclick="event.stopPropagation(); handleNotificationAction(${jsArg(item.id)})"
                class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
              >
                <span class="material-symbols-outlined text-[14px]">task_alt</span>
                <span>${escapeHtml(item.actionLabel)}</span>
              </button>
            </div>
          ` : ''}
        </div>
      `).join('');
}

function handleNotificationAction(notificationId) {
  const notif = notifications.find((n) => String(n?.id || '') === String(notificationId || ''));
  if (!notif) return;
  if (notif.actionType === 'mark-legacy-shared-key-treated') {
    const ids = Array.isArray(notif?.actionPayload?.projectIds) ? notif.actionPayload.projectIds : [];
    const added = markLegacySharedKeyProjectsAsAudited(ids);
    notifications = notifications.filter((n) => String(n?.id || '') !== String(notificationId || ''));
    saveNotifications();
    renderNotifications();
    showToast(added > 0
      ? `${added} projet(s) legacy marqué(s) comme traité(s)`
      : 'Aucun nouveau projet legacy a marquer');
  }
  const accept = { 'accept-admin': acceptAdmin, 'accept-signer': acceptSigner }[notif.actionType];
  if (accept) {
    void accept(notif.actionPayload).then((isAccepted) => {
      if (isAccepted === null) return;
      notifications = notifications.filter((n) => n.id !== notif.id);
      saveNotifications();
      renderNotifications();
      showToast(isAccepted ? `Ce poste reconnaît maintenant ${notif.actionPayload.name}` : 'Le fichier a changé depuis : reconnectez le dossier partagé');
    }).catch((error) => {
      console.error('Signature not accepted:', error);
      showToast('Le dossier partagé ne répond pas');
    });
  }
}

const addNotificationBase = addNotification;
addNotification = function addNotificationEnhanced(title, body, projectId = null, meta = {}) {
  const payload = meta && typeof meta === 'object' ? meta : {};
  const dedupeKey = String(payload.dedupeKey || '').trim();
  if (dedupeKey) {
    const duplicate = notifications.find(n => String(n?.dedupeKey || '') === dedupeKey);
    if (duplicate) {
      notifications = notifications.map(n => (
        String(n?.dedupeKey || '') === dedupeKey
          ? { ...n, read: false, timestamp: Date.now() }
          : n
      ));
      saveNotifications();
      renderNotifications();
      return;
    }
  }
  addNotificationBase(title, body, projectId, { ...payload, dedupeKey });
};

// Bridge pour les modules externes (ex: file watcher) vers le panneau Notifications
window.addEventListener('taskmda:inject-notification', (e) => {
  const d = e.detail || {};
  addNotification(d.title || '', d.body || '', d.projectId || null, {
    ...(d.meta || {}),
    actorIcon: d.actorIcon || d.meta?.actorIcon || null
  });
});

const buildCollaboratorNotificationFromEventBase = buildCollaboratorNotificationFromEvent;
buildCollaboratorNotificationFromEvent = function buildCollaboratorNotificationFromEventWithDedupe(event, state) {
  const info = buildCollaboratorNotificationFromEventBase(event, state);
  if (!info || !event?.eventId) return info;
  const meta = info.meta && typeof info.meta === 'object' ? info.meta : {};
  return {
    ...info,
    meta: {
      ...meta,
      dedupeKey: String(meta.dedupeKey || `event:${event.eventId}`)
    }
  };
};

const maybeNotifyCollaboratorEventBase = maybeNotifyCollaboratorEvent;
maybeNotifyCollaboratorEvent = async function maybeNotifyCollaboratorEventOnce(event) {
  const eventId = String(event?.eventId || '').trim();
  if (eventId && notifiedCollaboratorEventIds.has(eventId)) {
    return false;
  }
  const notified = await maybeNotifyCollaboratorEventBase(event);
  if (notified && eventId) {
    notifiedCollaboratorEventIds.add(eventId);
    if (notifiedCollaboratorEventIds.size > NOTIFIED_EVENT_IDS_MAX) {
      const trimmed = Array.from(notifiedCollaboratorEventIds).slice(-NOTIFIED_EVENT_IDS_MAX);
      notifiedCollaboratorEventIds = new Set(trimmed);
    }
    saveNotifiedEventIds(notifiedCollaboratorEventIds);
  }
  return notified;
};

function toggleNotificationsPanel(forceOpen = null) {
  const panel = document.getElementById('notifications-panel');
  if (!panel) return;
  notificationsOpen = typeof forceOpen === 'boolean' ? forceOpen : !notificationsOpen;
  panel.classList.toggle('hidden', !notificationsOpen);
}

function loadReminderMemory() {
  try {
    const raw = localStorage.getItem('taskmda_due_reminders');
    const parsed = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed;
  } catch {
    return {};
  }
}

function saveReminderMemory() {
  try {
    localStorage.setItem('taskmda_due_reminders', JSON.stringify(dueReminderMemory));
  } catch {
    // ignore quota/storage errors
  }
}

async function ensureBrowserNotificationPermission() {
  if (browserNotifPermissionChecked) return;
  browserNotifPermissionChecked = true;
  if (!('Notification' in window)) return;
  if (Notification.permission !== 'default') return;
  const notifPromptKey = 'taskmda_notif_prompted_v1';
  if (localStorage.getItem(notifPromptKey) === '1') return;
  try {
    await Notification.requestPermission();
  } catch (error) {
    console.warn('Browser notification permission failed:', error);
  } finally {
    localStorage.setItem(notifPromptKey, '1');
  }
}

function emitBrowserNotification(title, body, tag) {
  if (!('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    const n = new Notification(title, {
      body,
      tag: tag || undefined,
      renotify: false
    });
    setTimeout(() => n.close(), 9000);
  } catch (error) {
    console.warn('Browser notification failed:', error);
  }
}

/** Un seul rappel d'échéances par jour et par personne, limité à ses tâches comme l'accueil. */
async function runDueReminderCheck() {
  const userId = currentUser?.userId;
  const day = toYmd(new Date());
  if (dueReminderBusy || !userId || dueReminderMemory[userId] === day) return;
  dueReminderBusy = true;
  try {
    const body = await myDay.summarizeDue();
    if (!body) return;
    const title = 'Vos échéances';
    addNotification(title, body, null, {
      actorName: 'Système',
      allowSelf: true,
      targetView: 'my-tasks',
      linkLabel: MY_TASKS_LINK
    });
    emitBrowserNotification(title, body, `due:${day}`);
    // Les repères des jours passés, et ceux de l'ancien rappel par tâche, ne servent plus.
    dueReminderMemory = Object.fromEntries(Object.entries(dueReminderMemory).filter(([, sentOn]) => sentOn === day));
    dueReminderMemory[userId] = day;
    saveReminderMemory();
  } catch (error) {
    console.warn('Due reminder check failed:', error);
  } finally {
    dueReminderBusy = false;
  }
}

function startDueReminders() {
  if (dueReminderInterval) return;
  runDueReminderCheck();
  dueReminderInterval = setInterval(() => {
    runDueReminderCheck();
  }, 60000);
}

function stopDueReminders() {
  if (!dueReminderInterval) return;
  clearInterval(dueReminderInterval);
  dueReminderInterval = null;
}

function loadBackupReminderLastTs() {
  const raw = localStorage.getItem('taskmda_backup_reminder_last_ts');
  const ts = Number(raw || 0);
  return Number.isFinite(ts) ? ts : 0;
}

function markBackupReminderShown() {
  localStorage.setItem('taskmda_backup_reminder_last_ts', String(Date.now()));
}

function shouldShowBackupReminder(cooldownMs = 36 * 60 * 60 * 1000) {
  const lastTs = loadBackupReminderLastTs();
  if (!lastTs) return true;
  return (Date.now() - lastTs) >= cooldownMs;
}

async function hasBackupWorthyData() {
  const [projects, globalTasks, globalDocs, globalCalendarItems] = await Promise.all([
    getAllProjects(),
    getAllDecrypted('globalTasks', 'id'),
    getAllDecrypted('globalDocs', 'id'),
    getAllDecrypted('globalCalendarItems', 'id')
  ]);
  return (projects?.length || 0) > 0
    || (globalTasks?.length || 0) > 0
    || (globalDocs?.length || 0) > 0
    || (globalCalendarItems?.length || 0) > 0;
}

async function runBackupReminderCheck() {
  try {
    if (autoBackupRuntime?.isEnabled()) return;
    if (!shouldShowBackupReminder()) return;
    if (Math.random() > 0.33) return;
    if (!(await hasBackupWorthyData())) return;
    const body = 'Activez la sauvegarde automatique dans les Réglages, ou exportez une copie complète, pour limiter le risque de perte en cas de suppression des données de site (IndexedDB incluse).';
    showToast('Sauvegarde conseillée : voir Réglages › Mot de passe et sauvegarde');
    addNotification('Sauvegarde conseillée', body, null, {
      actorName: 'Système',
      allowSelf: true,
      targetView: 'profile',
      linkLabel: 'Ouvrir la sauvegarde'
    });
    markBackupReminderShown();
  } catch (error) {
    console.warn('Backup reminder check failed:', error);
  }
}

function startBackupReminders() {
  autoBackupRuntime?.start();
  if (backupReminderInterval) return;
  setTimeout(() => {
    runBackupReminderCheck();
  }, 45000);
  backupReminderInterval = setInterval(() => {
    runBackupReminderCheck();
  }, 20 * 60 * 1000);
}

function stopBackupReminders() {
  autoBackupRuntime?.stop();
  if (!backupReminderInterval) return;
  clearInterval(backupReminderInterval);
  backupReminderInterval = null;
}
