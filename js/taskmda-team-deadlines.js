/**
 * Verrous de modification, échéances, récurrences et dates.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

const formatLockOwner = (lock) => lock.ownerName?.trim() || fallbackDirectoryName(lock.ownerUserId);
const isMyLock = (lock) => lock.ownerUserId === currentUser.userId;

function buildProjectLockHintHtml(state, resourceType, resourceId) {
  const lock = getProjectResourceLock(state, resourceType, resourceId);
  if (!lock || isMyLock(lock)) return '';
  const owner = escapeHtml(formatLockOwner(lock));
  return `<span class="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-semibold" title="${owner} modifie en ce moment">${owner} modifie…</span>`;
}

/** Collègue qui écrit la description d'une tâche ; un poste pas encore à jour réserve toute la tâche. */
function getTaskTextLock(state, taskId) {
  return [LOCK_SCOPE_TASK_TEXT, LOCK_SCOPE_TASK].map((scope) => getProjectResourceLock(state, scope, taskId))
    .find((lock) => lock && !isMyLock(lock));
}

async function acquireProjectResourceLock(projectId, resourceType, resourceId, { lockId = '', scope = '' } = {}) {
  const lock = getProjectResourceLock(await getProjectState(projectId, { ignoreAccessCheck: true }), resourceType, resourceId);
  if (lock && !isMyLock(lock)) return { ok: false, lock };
  const id = lockId || uuidv4();
  await nexusApi.publish(projectId, EventTypes.LOCK_RESOURCE, {
    resourceType, resourceId, lockId: id, scope, ownerUserId: currentUser.userId, ownerName: getCurrentUserLockDisplayName(), ttlMs: DEFAULT_LOCK_TTL_MS
  });
  return { ok: true, lockId: id };
}

const releaseProjectResourceLock = (projectId, resourceType, resourceId, lockId = '') => nexusApi.publish(projectId, EventTypes.UNLOCK_RESOURCE, {
  resourceType, resourceId, lockId, ownerUserId: currentUser.userId
});

const buildLockBlockedMessage = (lock) => `${formatLockOwner(lock)} modifie en ce moment. Réessayez dans un instant.`;

/** Faux si un collègue modifie en ce moment, en le disant. */
function isUnlockedForAction(state, resourceType, resourceId, actionLabel) {
  const lock = getProjectResourceLock(state, resourceType, resourceId);
  if (!lock || isMyLock(lock)) return true;
  showToast(`${formatLockOwner(lock)} modifie en ce moment. ${actionLabel} temporairement bloquée.`);
  return false;
}

/** Échéance d'une tâche ou d'un projet : un jour, un mois, une année ou une période ; `dueDate` en est le dernier jour. */
function normalizeTaskOrProjectDeadline(rawValue, fallbackDueDate = '') {
  const raw = rawValue || {};
  const read = (pattern, ...names) => names.map((name) => String(raw[name] || '').trim()).find((value) => pattern.test(value)) || '';
  const YMD = /^\d{4}-\d{2}-\d{2}$/;
  const date = read(YMD, 'deadlineDate', 'date', 'deadlineAt');
  const month = read(/^\d{4}-\d{2}$/, 'deadlineMonth', 'month');
  const year = read(/^(?:19\d{2}|2[01]\d{2}|2200)$/, 'deadlineYear', 'year');
  let start = read(YMD, 'deadlineStart', 'periodStart', 'start');
  let end = read(YMD, 'deadlineEnd', 'periodEnd', 'end');
  const asked = String(raw.deadlineMode || raw.mode || '').trim().toLowerCase();
  const isKnown = ['date', 'month', 'year', 'period'].includes(asked);
  const mode = isKnown ? asked : asked ? 'date' : month ? 'month' : year ? 'year' : start || end ? 'period' : 'date';
  const lastDay = {
    date,
    month: month && toYmd(new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0)),
    year: year && `${year}-12-31`,
    period: end || start
  }[mode];
  if (start && end && end < start) [start, end] = [end, start];
  return { mode, date, month, year, start, end, dueDate: lastDay || normalizeCalendarYmd(fallbackDueDate || raw.dueDate) };
}

function formatDeadlineLabel(deadlineLike, fallbackDueDate = '') {
  const { mode, month, year, start, end, date, dueDate } = normalizeTaskOrProjectDeadline(deadlineLike, fallbackDueDate);
  if (mode === 'month' && month) return parseYmdLocalToDate(`${month}-01`)?.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) || 'Non définie';
  if (mode === 'year' && year) return year;
  if (mode === 'period' && start && end) return `${formatDate(start)} → ${formatDate(end)}`;
  if (mode === 'period' && start) return `À partir du ${formatDate(start)}`;
  if (mode === 'period' && end) return `Jusqu'au ${formatDate(end)}`;
  return date || dueDate ? formatDate(date || dueDate) : 'Non définie';
}

function formatTaskDeadline(task) {
  const next = task?.recurring?.enabled && normalizeCalendarYmd(task.dueDate);
  return next ? formatDate(next) : formatDeadlineLabel(task, task?.dueDate);
}

const formatProjectDeadline = (project) => formatDeadlineLabel(project, project?.deadlineAt);

const normalizeCalendarHm = (value) => (/^\d{2}:\d{2}$/.test(value) ? value : '');

const getCalendarItemStartDate = (item) => normalizeCalendarYmd(item?.startDate) || normalizeCalendarYmd(item?.date);

function getCalendarItemEndDate(item) {
  const start = getCalendarItemStartDate(item);
  const end = normalizeCalendarYmd(item?.endDate);
  return end > start ? end : start || end;
}

const getCalendarItemStartTime = (item) => normalizeCalendarHm(item?.startTime);
const getCalendarItemEndTime = (item) => normalizeCalendarHm(item?.endTime);

function buildCalendarItemDateLabel(item) {
  const [start, end, from, to] = [getCalendarItemStartDate(item), getCalendarItemEndDate(item), getCalendarItemStartTime(item), getCalendarItemEndTime(item)];
  if (!start) return 'Non définie';
  const days = start === end ? formatDate(start) : `${formatDate(start)} → ${formatDate(end)}`;
  const hours = from && to ? `${from}–${to}` : from ? `à partir de ${from}` : to && `jusqu'à ${to}`;
  return hours ? `${days} • ${hours}` : days;
}

/** Prochaine date d'une tâche répétée, strictement après `fromKey`. */
const getNextDueDate = (task, fromKey) => window.TaskMDARecurrence.getNextOccurrence(fromKey, normalizeTaskRecurringConfig(task.recurring));

function getTaskRecurringNextDueDateKey(task) {
  if (!task?.recurring?.enabled) return null;
  return taskDueDateKey(task) || getNextDueDate(task, toYmd(addDays(startOfDay(new Date()), -1)));
}

/** Changements d'un nouveau statut. Terminée, une tâche répétée repart à sa prochaine date (`nextDueDate`), sauf si elle est archivée. */
function buildTaskStatusTransitionChanges(task, targetStatus, { nowTs = Date.now(), archivedAt = 0 } = {}) {
  const status = normalizeTaskStatusValue(targetStatus || 'todo');
  const isDone = status === 'termine';
  const didCompleteOccurrence = isDone && normalizeTaskStatusValue(task.status || 'todo') !== 'termine';
  const nextDueDate = didCompleteOccurrence && !archivedAt && task.recurring?.enabled
    ? getNextDueDate(task, taskDueDateKey(task) || toYmd(new Date(nowTs))) || null
    : null;
  if (!nextDueDate) return { changes: { status, completedAt: isDone ? Number(task.completedAt) || nowTs : null }, recurringRolloverApplied: false, nextDueDate, didCompleteOccurrence };
  return {
    changes: {
      status: 'todo', completedAt: null,
      // Les cartes lisent `deadlineDate` avant `dueDate` : tous les champs de l'échéance changent ensemble.
      dueDate: nextDueDate, deadlineMode: 'date', deadlineDate: nextDueDate, deadlineAt: nextDueDate, deadlineMonth: null, deadlineYear: null, deadlineStart: null, deadlineEnd: null,
      ...(task.subtasks?.some(({ done }) => done) && { subtasks: task.subtasks.map((subtask) => (subtask.done ? { ...subtask, done: false } : subtask)) })
    },
    recurringRolloverApplied: true, nextDueDate, didCompleteOccurrence
  };
}

const getTaskEffectiveDueDateKey = (task) => (task?.recurring?.enabled ? getTaskRecurringNextDueDateKey(task) : taskDueDateKey(task));
const getTaskEffectiveDueTimestamp = (task) => parseYmdLocalToDate(getTaskEffectiveDueDateKey(task))?.getTime() ?? Number.POSITIVE_INFINITY;
const isTaskDeadlineIgnored = (task) => String(task?.status || '').trim().toLowerCase() === 'suspendu';

function getTaskDueStatus(task) {
  const dueDate = isTaskDeadlineIgnored(task) ? null : parseYmdLocalToDate(getTaskEffectiveDueDateKey(task));
  if (!dueDate) return { isDueToday: false, isOverdue: false, daysUntilDue: null };
  const daysUntilDue = Math.round((dueDate - startOfDay(new Date())) / 86400000);
  const isOpen = task.status !== 'termine';
  return { isDueToday: isOpen && daysUntilDue === 0, isOverdue: isOpen && daysUntilDue < 0, daysUntilDue };
}

/** Ordre d'affichage de l'accueil, le plus pressé d'abord : retard, jour même, urgence, avancement, puis échéance sous trois jours. */
function getTaskFocusPriority(task) {
  if (task.status === 'termine') return 0;
  const { isOverdue, isDueToday, daysUntilDue } = getTaskDueStatus(task);
  return (isOverdue ? 1000 : 0) + (isDueToday ? 500 : 0)
    + ({ high: 100, low: 10 }[task.urgency] || 50)
    + ({ 'en-cours': 20, suspendu: 10, todo: 5 }[task.status] || 0)
    + (daysUntilDue > 0 && daysUntilDue <= 3 ? (4 - daysUntilDue) * 25 : 0);
}
