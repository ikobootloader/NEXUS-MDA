/**
 * Verrous de modification, échéances, récurrences et dates.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
 */

function formatLockOwner(lock) {
  if (!lock) return 'Un autre utilisateur';
  const name = String(lock.ownerName || '').trim();
  if (name) return name;
  return fallbackDirectoryName(lock.ownerUserId || '') || 'Un autre utilisateur';
}

function buildProjectLockHintHtml(state, resourceType, resourceId, compact = false) {
  const lock = getProjectResourceLock(state, resourceType, resourceId);
  if (!lock || String(lock.ownerUserId || '') === String(currentUser?.userId || '')) return '';
  const owner = escapeHtml(formatLockOwner(lock));
  const minutesLeft = Math.max(1, Math.ceil((Number(lock.expiresAt || 0) - Date.now()) / 60000));
  if (compact) {
    return `<span class="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-semibold" title="${owner} modifie en ce moment">${owner} modifie…</span>`;
  }
  return `<div class="text-xs mt-2 px-2 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200">${owner} modifie en ce moment (${minutesLeft} min max).</div>`;
}

/** Collègue qui écrit la description d'une tâche ; un poste pas encore à jour réserve toute la tâche. */
function getTaskTextLock(state, taskId) {
  return [LOCK_SCOPE_TASK_TEXT, LOCK_SCOPE_TASK].map((scope) => getProjectResourceLock(state, scope, taskId))
    .find((lock) => lock && lock.ownerUserId !== currentUser.userId);
}

async function acquireProjectResourceLock(projectId, resourceType, resourceId, options = {}) {
  const pid = String(projectId || '').trim();
  const rid = String(resourceId || '').trim();
  const rtype = String(resourceType || '').trim();
  if (!pid || !rid || !rtype) return { ok: false, reason: 'invalid' };
  const state = await getProjectState(pid, { ignoreAccessCheck: true });
  const existing = getProjectResourceLock(state, rtype, rid);
  if (existing && String(existing.ownerUserId || '') !== String(currentUser?.userId || '')) {
    return { ok: false, reason: 'locked-by-other', lock: existing };
  }
  const lockId = String(options.lockId || '').trim() || uuidv4();
  const ttlMs = Math.max(60 * 1000, Math.min(30 * 60 * 1000, Number(options.ttlMs || DEFAULT_LOCK_TTL_MS) || DEFAULT_LOCK_TTL_MS));
  await nexusApi.publish(pid, EventTypes.LOCK_RESOURCE, {
    resourceType: rtype,
    resourceId: rid,
    lockId,
    scope: String(options.scope || '').trim(),
    ownerUserId: currentUser.userId,
    ownerName: getCurrentUserLockDisplayName(),
    ttlMs
  });
  return { ok: true, lockId };
}

async function releaseProjectResourceLock(projectId, resourceType, resourceId, lockId = '') {
  const pid = String(projectId || '').trim();
  const rid = String(resourceId || '').trim();
  const rtype = String(resourceType || '').trim();
  if (!pid || !rid || !rtype) return false;
  await nexusApi.publish(pid, EventTypes.UNLOCK_RESOURCE, {
    resourceType: rtype,
    resourceId: rid,
    lockId: String(lockId || '').trim(),
    ownerUserId: currentUser.userId
  });
  return true;
}

function buildLockBlockedMessage(lock) {
  const owner = formatLockOwner(lock);
  return `${owner} modifie en ce moment. Réessayez dans un instant.`;
}

function ensureProjectResourceUnlockedForAction(state, resourceType, resourceId, actionLabel = 'action') {
  const lock = getProjectResourceLock(state, resourceType, resourceId);
  if (!lock) return { ok: true, lock: null };
  if (String(lock.ownerUserId || '') === String(currentUser?.userId || '')) {
    return { ok: true, lock };
  }
  showToast(`${formatLockOwner(lock)} modifie en ce moment. ${actionLabel} temporairement bloquée.`);
  return { ok: false, lock };
}

function normalizeDeadlineMode(value, fallback = 'date') {
  const raw = String(value || '').trim().toLowerCase();
  if (raw === 'date' || raw === 'month' || raw === 'year' || raw === 'period') return raw;
  return fallback;
}

function normalizeDeadlineMonth(rawValue) {
  const raw = String(rawValue || '').trim();
  return /^\d{4}-\d{2}$/.test(raw) ? raw : '';
}

function normalizeDeadlineYear(rawValue) {
  const raw = String(rawValue || '').trim();
  if (!/^\d{4}$/.test(raw)) return '';
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 1900 || num > 2200) return '';
  return String(num);
}

function normalizeTaskOrProjectDeadline(rawValue, fallbackDueDate = '') {
  const raw = rawValue && typeof rawValue === 'object' ? rawValue : {};
  const modeFromRaw = raw.deadlineMode || raw.mode || '';
  const inferredMode = modeFromRaw
    || (raw.deadlineMonth ? 'month' : '')
    || (raw.deadlineYear ? 'year' : '')
    || ((raw.deadlineStart || raw.deadlineEnd) ? 'period' : '')
    || 'date';
  const mode = normalizeDeadlineMode(inferredMode, 'date');
  const date = normalizeCalendarYmd(raw.deadlineDate || raw.date || raw.deadlineAt || '');
  const month = normalizeDeadlineMonth(raw.deadlineMonth || raw.month || '');
  const year = normalizeDeadlineYear(raw.deadlineYear || raw.year || '');
  const start = normalizeCalendarYmd(raw.deadlineStart || raw.periodStart || raw.start || '');
  const end = normalizeCalendarYmd(raw.deadlineEnd || raw.periodEnd || raw.end || '');
  const fallbackDate = normalizeCalendarYmd(fallbackDueDate || raw.dueDate || '');
  let dueDate = '';
  if (mode === 'date') {
    dueDate = date || fallbackDate;
  } else if (mode === 'month') {
    if (month) {
      const [yy, mm] = month.split('-').map((v) => Number(v));
      const lastDay = new Date(yy, mm, 0).getDate();
      dueDate = `${month}-${String(lastDay).padStart(2, '0')}`;
    }
  } else if (mode === 'year') {
    if (year) dueDate = `${year}-12-31`;
  } else if (mode === 'period') {
    dueDate = end || start || fallbackDate;
  }
  if (!dueDate) dueDate = fallbackDate || '';
  const orderedStart = start && end && end < start ? end : start;
  const orderedEnd = start && end && end < start ? start : end;
  return {
    mode,
    date,
    month,
    year,
    start: orderedStart || '',
    end: orderedEnd || '',
    dueDate: normalizeCalendarYmd(dueDate)
  };
}

function formatDeadlineLabel(deadlineLike, fallbackDueDate = '') {
  const normalized = normalizeTaskOrProjectDeadline(deadlineLike, fallbackDueDate);
  if (normalized.mode === 'month' && normalized.month) {
    const d = new Date(`${normalized.month}-01T00:00:00`);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
    }
  }
  if (normalized.mode === 'year' && normalized.year) {
    return normalized.year;
  }
  if (normalized.mode === 'period' && (normalized.start || normalized.end)) {
    if (normalized.start && normalized.end) return `${formatDate(normalized.start)} → ${formatDate(normalized.end)}`;
    if (normalized.start) return `À partir du ${formatDate(normalized.start)}`;
    if (normalized.end) return `Jusqu'au ${formatDate(normalized.end)}`;
  }
  if (normalized.date) return formatDate(normalized.date);
  if (normalized.dueDate) return formatDate(normalized.dueDate);
  return 'Non définie';
}

function formatTaskDeadline(task) {
  if (task?.recurring?.enabled) {
    const ymd = normalizeCalendarYmd(task?.dueDate || '');
    if (ymd) return formatDate(ymd);
  }
  return formatDeadlineLabel(task, task?.dueDate || '');
}

function formatProjectDeadline(project) {
  return formatDeadlineLabel(project, project?.deadlineAt || '');
}

function normalizeCalendarHm(rawValue) {
  const raw = String(rawValue || '').trim();
  return /^\d{2}:\d{2}$/.test(raw) ? raw : '';
}

function parseCalendarYmdToDate(rawYmd) {
  const ymd = normalizeCalendarYmd(rawYmd);
  if (!ymd) return null;
  const [year, month, day] = ymd.split('-').map((part) => Number(part));
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null;
  const date = new Date(year, month - 1, day);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getCalendarItemStartDate(item) {
  return normalizeCalendarYmd(item?.startDate) || normalizeCalendarYmd(item?.date);
}

function getCalendarItemEndDate(item) {
  const startDate = getCalendarItemStartDate(item);
  const endDate = normalizeCalendarYmd(item?.endDate) || startDate;
  if (!startDate) return endDate;
  return endDate >= startDate ? endDate : startDate;
}

function getCalendarItemStartTime(item) {
  return normalizeCalendarHm(item?.startTime);
}

function getCalendarItemEndTime(item) {
  return normalizeCalendarHm(item?.endTime);
}

function buildCalendarItemDateLabel(item) {
  const startDate = getCalendarItemStartDate(item);
  const endDate = getCalendarItemEndDate(item) || startDate;
  if (!startDate) return 'Non définie';
  const periodLabel = startDate === endDate
    ? formatDate(startDate)
    : `${formatDate(startDate)} → ${formatDate(endDate)}`;
  const startTime = getCalendarItemStartTime(item);
  const endTime = getCalendarItemEndTime(item);
  if (startTime && endTime) return `${periodLabel} • ${startTime}–${endTime}`;
  if (startTime) return `${periodLabel} • à partir de ${startTime}`;
  if (endTime) return `${periodLabel} • jusqu'à ${endTime}`;
  return periodLabel;
}

function getTaskRecurringNextDueDateKey(task) {
  if (!task?.recurring?.enabled) return null;
  const persistedDue = taskDueDateKey(task);
  if (persistedDue) return persistedDue;
  const recurrenceApi = window.TaskMDARecurrence;
  if (!recurrenceApi) return null;
  const normalized = normalizeTaskRecurringConfig(task.recurring);
  if (!normalized?.enabled) return null;

  const today = startOfDay(new Date());
  const fromKey = toYmd(addDays(today, -1));
  if (typeof recurrenceApi.getNextOccurrence === 'function') {
    const next = String(recurrenceApi.getNextOccurrence(fromKey, normalized) || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(next)) return next;
  }

  if (typeof recurrenceApi.generateOccurrenceDates === 'function') {
    const occurrences = recurrenceApi.generateOccurrenceDates(normalized);
    if (Array.isArray(occurrences)) {
      const todayKey = toYmd(today);
      const next = occurrences.find((dateKey) => String(dateKey || '').trim() >= todayKey);
      if (next && /^\d{4}-\d{2}-\d{2}$/.test(String(next))) return String(next);
    }
  }

  return null;
}

function computeTaskRecurringNextDueDateAfterCompletion(task, options = {}) {
  const normalized = normalizeTaskRecurringConfig(task?.recurring);
  if (!normalized?.enabled) return null;
  const recurrenceApi = window.TaskMDARecurrence;
  if (!recurrenceApi) return null;
  const referenceTs = Number(options.referenceTs || Date.now()) || Date.now();
  const referenceDate = startOfDay(new Date(referenceTs));
  const referenceKey = toYmd(referenceDate);
  const currentDueKey = taskDueDateKey(task);
  const fromKey = currentDueKey || referenceKey;

  if (typeof recurrenceApi.getNextOccurrence === 'function') {
    const next = String(recurrenceApi.getNextOccurrence(fromKey, normalized) || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(next)) {
      if (!currentDueKey || next > currentDueKey) return next;
      const strictNext = String(recurrenceApi.getNextOccurrence(currentDueKey, normalized) || '').trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(strictNext) && strictNext > currentDueKey) return strictNext;
    }
  }

  if (typeof recurrenceApi.generateOccurrenceDates === 'function') {
    const occurrences = recurrenceApi.generateOccurrenceDates(normalized);
    if (Array.isArray(occurrences)) {
      const threshold = currentDueKey || fromKey;
      const next = occurrences.find((dateKey) => String(dateKey || '').trim() > threshold);
      if (next && /^\d{4}-\d{2}-\d{2}$/.test(String(next))) return String(next);
    }
  }

  return null;
}

function buildTaskStatusTransitionChanges(task, targetStatus, options = {}) {
  const prevStatus = normalizeTaskStatusValue(task?.status || 'todo');
  const normalizedTarget = normalizeTaskStatusValue(targetStatus || 'todo');
  const nowTs = Number(options.nowTs || Date.now()) || Date.now();
  const shouldSetCompletedAt = normalizedTarget === 'termine';
  const isArchiveTransition = Number(options.archivedAt || 0) > 0;
  const didCompleteOccurrence = prevStatus !== 'termine' && normalizedTarget === 'termine';
  const allowRecurringRollover = options.allowRecurringRollover !== false;

  const changes = {
    status: normalizedTarget,
    completedAt: shouldSetCompletedAt ? Number(task?.completedAt || nowTs) || nowTs : null
  };

  if (didCompleteOccurrence && allowRecurringRollover && !isArchiveTransition && task?.recurring?.enabled) {
    const nextDueDate = computeTaskRecurringNextDueDateAfterCompletion(task, { referenceTs: nowTs });
    if (nextDueDate) {
      // `normalizeTaskOrProjectDeadline` / cartes lisent `deadlineDate` avant le fallback `dueDate` :
      // ne mettre à jour que `dueDate` laissait l'échéance affichée figée après rollover.
      return {
        changes: {
          ...changes,
          status: 'todo',
          completedAt: null,
          dueDate: nextDueDate,
          deadlineMode: 'date',
          deadlineDate: nextDueDate,
          deadlineAt: nextDueDate,
          deadlineMonth: null,
          deadlineYear: null,
          deadlineStart: null,
          deadlineEnd: null
        },
        recurringRolloverApplied: true,
        nextDueDate,
        didCompleteOccurrence
      };
    }
  }

  return {
    changes,
    recurringRolloverApplied: false,
    nextDueDate: null,
    didCompleteOccurrence
  };
}

function getTaskEffectiveDueDateKey(task) {
  if (task?.recurring?.enabled) {
    return getTaskRecurringNextDueDateKey(task);
  }
  return taskDueDateKey(task);
}

function getTaskEffectiveDueTimestamp(task) {
  const dueKey = getTaskEffectiveDueDateKey(task);
  const dueDate = parseYmdLocalToDate(dueKey);
  return dueDate ? dueDate.getTime() : Number.POSITIVE_INFINITY;
}

function isTaskDeadlineIgnored(task) {
  return String(task?.status || '').trim().toLowerCase() === 'suspendu';
}

function getTaskDueStatus(task) {
  if (isTaskDeadlineIgnored(task)) {
    return { isDueToday: false, isOverdue: false, daysUntilDue: null };
  }
  const dueKey = getTaskEffectiveDueDateKey(task);
  if (!dueKey) return { isDueToday: false, isOverdue: false, daysUntilDue: null };
  const dueDate = parseYmdLocalToDate(dueKey);
  if (!dueDate) return { isDueToday: false, isOverdue: false, daysUntilDue: null };
  const today = new Date();
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const dueStart = new Date(dueDate.getFullYear(), dueDate.getMonth(), dueDate.getDate());
  const diffTime = dueStart.getTime() - todayStart.getTime();
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
  return {
    isDueToday: diffDays === 0 && task.status !== 'termine',
    isOverdue: diffDays < 0 && task.status !== 'termine',
    daysUntilDue: diffDays
  };
}

/**
 * Calcule le score de priorité "Focus Today" pour une tâche.
 * Plus le score est élevé, plus la tâche doit être en haut du tableau de bord.
 */
function getTaskFocusPriority(task, precomputedDueStatus = null) {
  if (task.status === 'termine') return 0;
  
  const dueStatus = precomputedDueStatus || getTaskDueStatus(task);
  let score = 0;
  
  // 1. État d'urgence critique (En retard > Aujourd'hui)
  if (dueStatus.isOverdue) score += 1000;
  if (dueStatus.isDueToday) score += 500;
  
  // 2. Niveau d'urgence défini (High > Medium > Low)
  const urgencyScores = { 'high': 100, 'medium': 50, 'low': 10, 'normal': 50 };
  score += (urgencyScores[task.urgency] || 50);
  
  // 3. Statut d'avancement (En cours > Suspendu > A faire)
  const statusScores = { 'en-cours': 20, 'suspendu': 10, 'todo': 5 };
  score += (statusScores[task.status] || 0);
  
  // 4. Proximité de l'échéance (si pas déjà en retard ou aujourd'hui)
  if (dueStatus.daysUntilDue > 0 && dueStatus.daysUntilDue <= 3) {
    score += (4 - dueStatus.daysUntilDue) * 25; // Bonus pour J+1, J+2, J+3
  }
  
  return score;
}
