/**
 * Notifications et rappels.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

const NOTIFICATIONS_ROW = 'notifications';
const NOTIFICATIONS_MAX = 120;
const FORMER_NOTIFICATIONS_KEY = 'taskmda_notifications'; // en clair, jusqu'en décembre 2026
let notificationsSaving = Promise.resolve();

async function loadNotifications() {
  const former = localStorage.getItem(FORMER_NOTIFICATIONS_KEY);
  const row = await getDecrypted('appSettings', NOTIFICATIONS_ROW, 'key');
  notifications = row?.items || readLocalJson(former, []);
  if (!former) return;
  await saveNotifications();
  localStorage.removeItem(FORMER_NOTIFICATIONS_KEY);
}

/** Valeur JSON gardée sur ce poste ; `fallback` si elle est absente ou abîmée. */
function readLocalJson(text, fallback) {
  try { return JSON.parse(text) || fallback; } catch { return fallback; }
}

let isSaveWaiting = false;

/** Chiffrées dans la base, l'une après l'autre : c'est toujours la dernière liste qui reste. Une rafale s'enregistre en une fois. */
function saveNotifications() {
  if (isSaveWaiting) return notificationsSaving;
  isSaveWaiting = true;
  notificationsSaving = notificationsSaving
    .then(() => {
      isSaveWaiting = false;
      return putEncrypted('appSettings', { key: NOTIFICATIONS_ROW, items: notifications }, 'key');
    })
    .catch((error) => console.warn('Notifications not saved:', error));
  return notificationsSaving;
}

/** Ce qu'une notification garde de `details` : où elle mène, ce qu'elle propose, et ce qui la distingue d'une autre. */
const NOTIFICATION_DETAILS = ['targetType', 'targetId', 'targetView', 'hint', 'linkLabel', 'actorIcon', 'actionType', 'actionLabel', 'actionPayload', 'dedupeKey'];

/** Une action de la personne elle-même n'est pas annoncée, sauf avec `allowSelf`. */
function addNotification(title, body, projectId = null, details = {}) {
  const { actorUserId, actorName, allowSelf } = details;
  if (!allowSelf && (!actorUserId || actorUserId === currentUser?.userId)) return;
  const notification = {
    id: uuidv4(), title, body, projectId, actorUserId: actorUserId || currentUser?.userId || null, actorName: actorName || currentUser?.name || 'Système', timestamp: Date.now(), read: false,
    ...Object.fromEntries(NOTIFICATION_DETAILS.map((name) => [name, details[name] || null]))
  };
  // La même alerte n'apparaît qu'une fois, avec sa date la plus récente.
  const others = notifications.filter(({ dedupeKey }) => !dedupeKey || dedupeKey !== notification.dedupeKey);
  updateNotifications([notification, ...others].slice(0, NOTIFICATIONS_MAX));
}

function updateNotifications(list) {
  notifications = list;
  saveNotifications();
  renderNotifications();
}

/** Annonce une seule fois : la même alerte, déjà dans la liste, n'y revient pas. */
function announceOnce(title, body, details) {
  if (!notifications.some(({ dedupeKey }) => dedupeKey === details.dedupeKey)) addNotification(title, body, null, details);
}

const isCurrentUserAssignedToTask = (task, state) => Boolean(currentUser) && getTaskAssigneeEntries(task, state).some(({ userId }) => userId === currentUser.userId);

/** Annonce du changement d'un collègue : `[titre, texte, details]`, ou `null` s'il ne concerne pas la personne. */
function describeCollaboratorEvent({ type, author, payload = {}, eventId }, state) {
  const me = currentUser?.userId;
  if (!me || !state?.project || author === me) return null;
  const actorName = resolveKnownUserIdentity(author, payload.authorName || 'Collaborateur').name || 'Collaborateur';
  const project = `"${state.project.name || 'Projet'}"`;
  const openProject = { targetView: 'list', linkLabel: 'Ouvrir le projet' };
  const isMe = payload.userId === me;
  if (type === EventTypes.REMOVE_MEMBER && isMe) return ['Retrait du projet', `${actorName} vous a retiré du projet ${project}.`, { actorName, isOutside: true }];
  if (!hasProjectAccess(state, me)) return null;
  const changes = payload.changes || {};
  const describe = {
    [EventTypes.ADD_MEMBER]: () => isMe && (payload.roleChanged
      ? ['Rôle modifié', `${actorName} vous a donné le rôle ${payload.roleLabel || getProjectRoleLabel(payload.role)} dans ${project}.`, openProject]
      : ['Ajout au projet', `${actorName} vous a ajouté au projet ${project}.`, openProject]),
    [EventTypes.REMOVE_MEMBER]() {
      const { userId, count } = payload.handover || {};
      const plural = count > 1 ? 's' : '';
      return userId === me && [`Tâche${plural} confiée${plural}`, `${actorName} vous a confié ${count} tâche${plural} dans ${project}.`, openProject];
    },
    [EventTypes.SEND_MESSAGE]: () => ['Nouveau message', `${actorName} a envoyé un message dans ${project}.`, { targetType: 'message', targetId: eventId, targetView: 'chat', linkLabel: 'Ouvrir la discussion' }],
    [EventTypes.UPDATE_PROJECT]() {
      if (!('archivedForAllAt' in changes)) return null;
      const verb = changes.archivedForAllAt ? 'archivé' : 'restauré';
      return [`Projet ${verb}`, `${actorName} a ${verb} ${project} pour tous${changes.archiveReason ? ` : ${changes.archiveReason}` : ''}`, openProject];
    },
    [EventTypes.UPDATE_DOCUMENT]() {
      const { removedAt, removalReason } = changes;
      const doc = 'removedAt' in changes && (removedAt ? state.removedDocuments : state.documents).find(({ docId }) => docId === payload.docId);
      const verb = removedAt ? 'retiré' : 'restauré';
      return doc && [`Document ${verb}`, `"${doc.name}" ${verb} par ${actorName} dans ${project}${removedAt && removalReason ? ` : ${removalReason}` : ''}`,
        { targetType: 'document', targetId: payload.docId, targetView: 'docs', linkLabel: 'Ouvrir les documents' }];
    }
  };
  describe[EventTypes.CREATE_TASK] = describe[EventTypes.UPDATE_TASK] = () => {
    const task = !payload.handover && (state.tasks || []).find(({ taskId }) => taskId === payload.taskId); // les tâches confiées sont annoncées ensemble, par le retrait du membre
    if (!task || !isCurrentUserAssignedToTask(task, state)) return null;
    const title = `"${task.title || 'Tâche'}"`;
    return [
      ...(type === EventTypes.CREATE_TASK ? ['Tâche assignée', `${actorName} vous a assigné la tâche ${title}.`] : ['Tâche mise à jour', `${actorName} a mis à jour ${title} (${getTaskStatusMeta(task.status).label}).`]),
      { targetType: 'task', targetId: task.taskId, targetView: 'list', linkLabel: 'Ouvrir la tâche' }
    ];
  };
  const [title, body, details] = (Object.hasOwn(describe, type) && describe[type]()) || [];
  return title ? [title, body, { ...details, actorName }] : null;
}

/** Annonce un changement d'un collègue, une seule fois par changement. */
function maybeNotifyCollaboratorEvent(event, state) {
  if (notifiedCollaboratorEventIds.has(event.eventId)) return;
  const [title, body, { isOutside, ...details } = {}] = describeCollaboratorEvent(event, state) || [];
  if (!title) return;
  addNotification(title, body, isOutside ? null : event.projectId, { ...details, actorUserId: event.author, dedupeKey: `event:${event.eventId}` });
  emitBrowserNotification(title, event.eventId);
  notifiedCollaboratorEventIds = new Set([...notifiedCollaboratorEventIds, event.eventId].slice(-NOTIFIED_EVENT_IDS_MAX));
  keepLocalJson(NOTIFIED_EVENT_IDS_STORAGE_KEY, [...notifiedCollaboratorEventIds]);
}

const MY_TASKS_LINK = 'Voir mes tâches';

/** Hors d'un projet, ce qu'ouvre chaque destination. */
const NOTIFICATION_VIEWS = {
  'my-tasks'() {
    listsRuntime.setOnlyFilter('tasks', 'mine');
    return showGlobalWorkspace('tasks');
  },
  dashboard: () => showDashboard(),
  profile: () => openSettingsPage('protection', 'Sauvegarder automatiquement'),
  settings: () => openSettingsPage('partage'),
  'global-tasks': () => showGlobalWorkspace('tasks'),
  'global-calendar': () => showGlobalWorkspace('calendar'),
  'global-docs': () => showGlobalWorkspace('docs'),
  feed: () => showGlobalWorkspace('feed'),
  messages: ({ hint, actorUserId, targetId }) => messengerRuntime.open(hint || actorUserId, targetId)
};
/** L'élément annoncé, ouvert ensuite. */
const NOTIFICATION_TARGETS = {
  task: ({ projectId, targetId }) => openGlobalTaskDetails(buildGlobalTaskRef(projectId
    ? { sourceType: 'project', sourceProjectId: projectId, taskId: targetId }
    : { sourceType: 'standalone', id: targetId })),
  proposal: ({ targetId }) => openProposal(targetId),
  'file-watcher': () => openSettingsPage('dossiers'),
  message: ({ targetId }) => document.getElementById(`message-item-${targetId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
  'global-post': ({ targetId }) => openGlobalFeedPost(targetId)
};

async function openNotification(id) {
  const notification = notifications.find((item) => item.id === id);
  if (!notification) return;
  const { projectId, targetType, linkLabel } = notification;
  updateNotifications(notifications.map((item) => (item === notification ? { ...item, read: true } : item)));
  const view = linkLabel === MY_TASKS_LINK ? 'my-tasks' : notification.targetView; // les anciens rappels visaient l'accueil
  if (projectId) {
    await showProjectDetail(projectId);
    if (view) setProjectView(view === 'list' ? 'tasks' : view);
  } else await NOTIFICATION_VIEWS[view]?.(notification);
  await NOTIFICATION_TARGETS[targetType]?.(notification);
  toggleNotificationsPanel(false);
}

const markAllNotificationsRead = () => updateNotifications(notifications.map((item) => ({ ...item, read: true })));
const clearNotifications = () => updateNotifications([]);

const NOTIFIED_EVENT_IDS_STORAGE_KEY = 'taskmda_notified_event_ids_v1';
const NOTIFIED_EVENT_IDS_MAX = 3000;
function loadNotifiedEventIds() {
  const ids = readLocalJson(localStorage.getItem(NOTIFIED_EVENT_IDS_STORAGE_KEY), []);
  return new Set(Array.isArray(ids) ? ids : []);
}

/** Repère de confort : sans place pour l'écrire, l'application continue. */
function keepLocalJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (error) { console.warn('Not kept:', key, error); }
}

function renderNotifications() {
  const badge = document.getElementById('notif-badge');
  const unread = notifications.filter((item) => !item.read).length;
  badge.textContent = unread > 99 ? '99+' : String(unread);
  badge.classList.toggle('hidden', unread === 0);
  if (!notificationsOpen) return; // dessinée à l'ouverture
  document.getElementById('notifications-list').innerHTML = notifications.map(({ id, read, title, body, timestamp, actorIcon, actorName, linkLabel, actionType, actionLabel }) => `
        <div class="w-full text-left rounded-xl border px-3 py-2 ${read ? 'border-slate-100 bg-white' : 'border-blue-200 bg-blue-50 shadow-sm'} hover:bg-slate-50">
          <button type="button" ${callAttrs('openNotification', id)} class="w-full text-left">
          <div class="flex items-start justify-between gap-2">
            <p class="text-sm ${read ? 'font-medium text-slate-700' : 'font-bold text-slate-900'}">${escapeHtml(title || 'Information')}</p>
            <span class="text-[10px] text-slate-500">${window.TaskMDAFeed.describeMoment(timestamp)}</span>
          </div>
          <p class="text-xs ${read ? 'text-slate-600' : 'text-slate-700'} mt-1">${escapeHtml(body)}</p>
          <div class="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
            ${read ? '' : '<span class="inline-block w-2 h-2 rounded-full bg-blue-500" aria-hidden="true"></span>'}
            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
              <span class="material-symbols-outlined text-[13px]">${escapeHtml(actorIcon || 'person')}</span>
              <span>${escapeHtml(actorName || 'Système')}</span>
            </span>
            ${linkLabel ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                <span class="material-symbols-outlined text-[13px]">link</span>
                <span>${escapeHtml(linkLabel)}</span>
              </span>` : ''}
          </div>
          </button>
          ${actionType && actionLabel ? `<div class="mt-2">
              <button type="button" ${callAttrs('handleNotificationAction', id)} class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50">
                <span class="material-symbols-outlined text-[14px]">task_alt</span>
                <span>${escapeHtml(actionLabel)}</span>
              </button>
            </div>` : ''}
        </div>`).join('') || '<p class="text-sm text-slate-500 text-center py-6">Aucune notification</p>';
}

/** Bouton d'une notification : chaque action renvoie le message de fin, ou rien si la personne renonce. */
const NOTIFICATION_ACTIONS = {
  'mark-legacy-shared-key-treated'({ projectIds = [] }) {
    const added = markLegacySharedKeyProjectsAsAudited(projectIds);
    return added > 0 ? `${added} projet(s) legacy marqué(s) comme traité(s)` : 'Aucun nouveau projet legacy a marquer';
  },
  'accept-admin': async (signer) => describeAcceptance(await acceptAdmin(signer), signer),
  'accept-signer': async (signer) => describeAcceptance(await acceptSigner(signer), signer),
  'confirm-person': async ({ userId, name }) => await invitations.confirmPerson(userId) && `Identité confirmée : ${name}`
};
const describeAcceptance = (isAccepted, { name }) => isAccepted !== null && (isAccepted ? `Ce poste reconnaît maintenant ${name}` : 'Le fichier a changé depuis : reconnectez le dossier partagé');

async function handleNotificationAction(id) {
  const { actionType, actionPayload } = notifications.find((item) => item.id === id) || {};
  try {
    const message = await NOTIFICATION_ACTIONS[actionType]?.(actionPayload || {});
    if (!message) return;
    updateNotifications(notifications.filter((item) => item.id !== id));
    showToast(message);
  } catch (error) {
    console.error('Notification action failed:', error);
    showToast('Le dossier partagé ne répond pas');
  }
}

// Annonces des modules sans accès direct aux notifications (dossiers surveillés).
window.addEventListener('taskmda:inject-notification', ({ detail: { title, body, projectId, meta = {}, actorIcon } }) => {
  addNotification(title, body, projectId, { ...meta, actorIcon: actorIcon || meta.actorIcon });
});

function toggleNotificationsPanel(isOpen = !notificationsOpen) {
  notificationsOpen = isOpen;
  document.getElementById('notifications-panel').classList.toggle('hidden', !isOpen);
  renderNotifications();
}

const DUE_REMINDERS_KEY = 'taskmda_due_reminders';
const loadReminderMemory = () => readLocalJson(localStorage.getItem(DUE_REMINDERS_KEY), {});

/** L'accord du navigateur n'est demandé qu'une fois. */
async function ensureBrowserNotificationPermission() {
  const key = 'taskmda_notif_prompted_v1';
  if (!('Notification' in window) || Notification.permission !== 'default' || localStorage.getItem(key)) return;
  localStorage.setItem(key, '1');
  await Notification.requestPermission().catch((error) => console.warn('Browser notification permission failed:', error));
}

/** Windows l'affiche par-dessus tout, même écran verrouillé, et la garde dans son historique : elle ne cite ni tâche, ni projet, ni personne. */
function emitBrowserNotification(title, tag) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const shown = new Notification('NEXUS MDA', { body: `${title}. Ouvrez NEXUS pour en savoir plus.`, tag });
    setTimeout(() => shown.close(), 9000);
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
    emitBrowserNotification(title, `due:${day}`);
    // Les repères des jours passés, et ceux de l'ancien rappel par tâche, ne servent plus.
    dueReminderMemory = Object.fromEntries(Object.entries(dueReminderMemory).filter(([, sentOn]) => sentOn === day));
    dueReminderMemory[userId] = day;
    keepLocalJson(DUE_REMINDERS_KEY, dueReminderMemory);
  } catch (error) {
    console.warn('Due reminder check failed:', error);
  } finally {
    dueReminderBusy = false;
  }
}

const MINUTE = 60000;

function startDueReminders() {
  if (dueReminderInterval) return;
  void runDueReminderCheck();
  dueReminderInterval = setInterval(runDueReminderCheck, MINUTE);
}

function stopDueReminders() {
  clearInterval(dueReminderInterval);
  dueReminderInterval = null;
}

const BACKUP_REMINDER_KEY = 'taskmda_backup_reminder_last_ts';
const BACKUP_REMINDER_DELAY = 36 * 60 * MINUTE;

async function hasBackupWorthyData() {
  if ((await getAllProjects()).length) return true;
  for (const store of ['globalTasks', 'globalDocs', 'globalCalendarItems']) if ((await getAllDecrypted(store, 'id')).length) return true;
  return false;
}

/** Conseille de temps en temps une sauvegarde à qui n'en a pas d'automatique. */
async function runBackupReminderCheck() {
  try {
    const isRecent = Date.now() - Number(localStorage.getItem(BACKUP_REMINDER_KEY) || 0) < BACKUP_REMINDER_DELAY;
    if (autoBackupRuntime.isEnabled() || isRecent || Math.random() > 0.33 || !await hasBackupWorthyData()) return;
    showToast('Sauvegarde conseillée : voir Réglages › Mot de passe et sauvegarde');
    addNotification('Sauvegarde conseillée', 'Activez la sauvegarde automatique dans les Réglages, ou exportez une copie complète, pour limiter le risque de perte en cas de suppression des données de site (IndexedDB incluse).', null, {
      actorName: 'Système', allowSelf: true, targetView: 'profile', linkLabel: 'Ouvrir la sauvegarde'
    });
    localStorage.setItem(BACKUP_REMINDER_KEY, String(Date.now()));
  } catch (error) {
    console.warn('Backup reminder check failed:', error);
  }
}

function startBackupReminders() {
  autoBackupRuntime.start();
  if (backupReminderInterval) return;
  setTimeout(runBackupReminderCheck, 45000);
  backupReminderInterval = setInterval(runBackupReminderCheck, 20 * MINUTE);
}

function stopBackupReminders() {
  autoBackupRuntime.stop();
  clearInterval(backupReminderInterval);
  backupReminderInterval = null;
}
