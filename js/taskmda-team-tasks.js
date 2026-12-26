/**
 * Tâches : responsables, statuts, archivage automatique, conversion en projet, corbeille.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
 */

function normalizeTaskAutoArchiveMonths(value) {
  return coreNormalizeTaskAutoArchiveMonths(value, {
    min: TASK_AUTO_ARCHIVE_MIN_MONTHS,
    max: TASK_AUTO_ARCHIVE_MAX_MONTHS,
    fallback: TASK_AUTO_ARCHIVE_DEFAULT_MONTHS
  });
}

function normalizeTaskAutoArchiveSettings(rawValue) {
  return coreNormalizeTaskAutoArchiveSettings(rawValue, {
    min: TASK_AUTO_ARCHIVE_MIN_MONTHS,
    max: TASK_AUTO_ARCHIVE_MAX_MONTHS,
    fallback: TASK_AUTO_ARCHIVE_DEFAULT_MONTHS
  });
}

async function getTaskAutoArchiveSettings() {
  try {
    const row = await getDecrypted('appSettings', TASK_AUTO_ARCHIVE_SETTINGS_KEY, 'key');
    return normalizeTaskAutoArchiveSettings(row?.value);
  } catch (_) {
    return normalizeTaskAutoArchiveSettings({});
  }
}

async function getTaskAutoArchiveMonths() {
  return normalizeTaskAutoArchiveMonths(await readTeamSetting('team:archive'));
}

async function saveTaskAutoArchiveMonths(months) {
  if (!await saveTeamSetting('team:archive', months)) return false;
  await runAutoArchiveCompletedTasks({ force: true, silent: true });
  return true;
}

async function setTaskAutoArchiveLastRunAt(timestamp) {
  const current = await getTaskAutoArchiveSettings();
  await putEncrypted('appSettings', {
    key: TASK_AUTO_ARCHIVE_SETTINGS_KEY,
    value: {
      months: current.months,
      lastRunAt: Number(timestamp || 0) || 0
    },
    updatedAt: Date.now()
  }, 'key');
}

function getTaskCompletionTimestamp(task) {
  if (!task) return 0;
  const candidates = [
    Number(task.completedAt || 0),
    Number(task.statusChangedAt || 0),
    Number(task.updatedAt || 0),
    Number(task.createdAt || 0)
  ];
  const found = candidates.find((ts) => Number.isFinite(ts) && ts > 0);
  return found || 0;
}

function shouldAutoArchiveCompletedTask(task, cutoffTs) {
  if (!task || task.archivedAt) return false;
  if (normalizeTaskStatusValue(task.status) !== 'termine') return false;
  const completedTs = getTaskCompletionTimestamp(task);
  return completedTs > 0 && completedTs <= cutoffTs;
}

function buildTaskAutoArchiveCutoffTs(months, nowTs = Date.now()) {
  const cutoffDate = new Date(nowTs);
  cutoffDate.setHours(0, 0, 0, 0);
  cutoffDate.setMonth(cutoffDate.getMonth() - Math.max(1, months));
  return cutoffDate.getTime();
}

async function runAutoArchiveCompletedTasks(options = {}) {
  const force = !!options.force;
  const silent = options.silent !== false;
  const nowTs = Date.now();
  if (taskAutoArchiveBusy) return { skipped: 'busy', archived: 0 };
  if (!force && (nowTs - taskAutoArchiveLastRunAt) < TASK_AUTO_ARCHIVE_THROTTLE_MS) {
    return { skipped: 'throttled', archived: 0 };
  }
  taskAutoArchiveBusy = true;
  try {
    const months = await getTaskAutoArchiveMonths();
    const cutoffTs = buildTaskAutoArchiveCutoffTs(months, nowTs);
    let archivedStandalone = 0;
    let archivedProjectTasks = 0;

    const standaloneTasks = await getAllDecrypted('globalTasks', 'id');
    for (const task of (standaloneTasks || [])) {
      if (!shouldAutoArchiveCompletedTask(task, cutoffTs)) continue;
      await nexusApi.tasks.archive({ id: task.id }, { system: true, completedAt: getTaskCompletionTimestamp(task) });
      archivedStandalone += 1;
    }

    const projectStates = await getAllProjectStates();
    for (const state of (projectStates || [])) {
      const projectId = String(state?.project?.projectId || '').trim();
      if (!projectId) continue;
      if (getProjectArchiveDate(state.project) || state.project.deletedAt) continue;
      for (const task of (state?.tasks || [])) {
        if (!shouldAutoArchiveCompletedTask(task, cutoffTs)) continue;
        const archived = await nexusApi.tasks.archive(
          { projectId, taskId: task.taskId },
          { system: true, silent: true, completedAt: getTaskCompletionTimestamp(task) }
        );
        if (archived.ok) archivedProjectTasks += 1;
      }
    }

    const archivedTotal = archivedStandalone + archivedProjectTasks;
    taskAutoArchiveLastRunAt = Date.now();
    await setTaskAutoArchiveLastRunAt(taskAutoArchiveLastRunAt);

    if (archivedTotal > 0) {
      if (!silent) {
        showToast(`Archivage auto: ${archivedTotal} tâche(s) terminée(s) archivées`);
      }
      await refreshHome();
      if (isGlobalTasksViewActive()) {
        await renderGlobalTasks();
      }
      if (workspaceMode === 'project' && currentProjectId) {
        await showProjectDetail(currentProjectId);
      }
    }
    return {
      archived: archivedTotal,
      archivedStandalone,
      archivedProjectTasks,
      months,
      lastRunAt: taskAutoArchiveLastRunAt
    };
  } catch (error) {
    console.warn('Automatic task archiving failed:', error);
    return { skipped: 'error', archived: 0 };
  } finally {
    taskAutoArchiveBusy = false;
  }
}

function startTaskAutoArchiveScheduler() {
  if (taskAutoArchiveInterval) return;
  void runAutoArchiveCompletedTasks({ silent: true });
  taskAutoArchiveInterval = setInterval(() => {
    void runAutoArchiveCompletedTasks({ silent: true });
  }, 20 * 60 * 1000);
}

function stopTaskAutoArchiveScheduler() {
  if (!taskAutoArchiveInterval) return;
  clearInterval(taskAutoArchiveInterval);
  taskAutoArchiveInterval = null;
}

function getTaskAssigneeEntries(task, state = currentProjectState) {
  if (!task) return [];
  const memberMap = new Map((state?.members || []).map(m => [m.userId, m.displayName || '']));
  if (Array.isArray(task.assignees) && task.assignees.length > 0) {
    const dedup = [];
    const seen = new Set();
    task.assignees.forEach((entry) => {
      const agentId = String(entry?.agentId || '').trim();
      const userId = String(entry?.userId || '').trim();
      const fallbackName = userId ? (memberMap.get(userId) || '') : '';
      const resolvedKnownName = userId ? resolveKnownUserIdentity(userId, String(entry?.name || fallbackName || '').trim()).name : '';
      const name = String(resolvedKnownName || entry?.name || fallbackName || (agentId ? `Agent ${agentId.slice(0, 8)}` : '')).trim();
      const email = String(entry?.email || '').trim().toLowerCase();
      const key = `${agentId}|${userId}|${normalizeSearch(name)}|${email}`;
      if (!agentId && !userId && !name) return;
      if (seen.has(key)) return;
      seen.add(key);
      dedup.push({ agentId: agentId || null, userId: userId || null, name, email });
    });
    return dedup;
  }
  const member = (state?.members || []).find(m => m.userId === task.assigneeUserId);
  const legacyName = task.assignee || member?.displayName || '';
  if (!task.assigneeUserId && !legacyName) return [];
  const parsedLegacy = parseAssigneeToken(legacyName);
  const resolvedLegacyName = task.assigneeUserId
    ? resolveKnownUserIdentity(task.assigneeUserId, String(parsedLegacy?.name || legacyName || '').trim()).name
    : String(parsedLegacy?.name || legacyName || '').trim();
  return [{
    userId: task.assigneeUserId || null,
    name: String(resolvedLegacyName || '').trim(),
    email: String(parsedLegacy?.email || '').trim().toLowerCase()
  }];
}

function getTaskAssigneeNames(task, state = currentProjectState) {
  return getTaskAssigneeEntries(task, state)
    .map(a => String(a.name || '').trim())
    .filter(Boolean);
}

function getTaskAssigneeName(task, state = currentProjectState, firstOnly = false) {
  const names = getTaskAssigneeNames(task, state);
  if (names.length === 0) return '';
  return firstOnly ? names[0] : names.join(', ');
}

function getTaskAssigneeAllocationKind(task, state = currentProjectState) {
  const entries = getTaskAssigneeEntries(task, state);
  let hasAgent = false;
  let hasMember = false;
  entries.forEach((entry) => {
    if (String(entry?.agentId || '').trim()) {
      hasAgent = true;
      return;
    }
    if (String(entry?.userId || '').trim()) {
      hasMember = true;
    }
  });
  if (hasAgent && hasMember) return 'mixed';
  if (hasAgent) return 'agent';
  if (hasMember) return 'member';
  return 'none';
}

/** `members`, `agents`, `mixed`, ou `person:` suivi de l'identifiant (à défaut, du nom) d'un responsable. */
function matchesTaskAssigneeFilter(task, state, filter) {
  if (filter.startsWith('person:')) {
    return getTaskAssigneeEntries(task, state).some(({ userId, agentId, name }) => filter === `person:${userId || agentId || name}`);
  }
  const kind = { members: 'member', agents: 'agent', mixed: 'mixed' }[filter];
  return !kind || getTaskAssigneeAllocationKind(task, state) === kind;
}

function buildGlobalTaskRef(task) {
  return encodeURIComponent(JSON.stringify({
    sourceType: task?.sourceType || '',
    sourceProjectId: task?.sourceProjectId || null,
    taskId: task?.taskId || null,
    id: task?.id || null
  }));
}

function buildTaskCompletionFxQueueKey(payload = {}) {
  const sourceType = payload.sourceType === 'standalone' ? 'standalone' : 'project';
  const projectId = sourceType === 'project' ? String(payload.projectId || '').trim() : '';
  const entityId = String(payload.entityId || '').trim();
  return `${sourceType}::${projectId}::${entityId}`;
}

function queueTaskCompletionFx(payload = {}) {
  const entityId = String(payload.entityId || payload.taskId || payload.id || '').trim();
  if (!entityId) return;
  const sourceType = payload.sourceType === 'standalone' ? 'standalone' : 'project';
  const projectId = sourceType === 'project' ? String(payload.projectId || currentProjectId || '').trim() : '';
  const eventTs = Number(payload.eventTs || Date.now()) || Date.now();
  if (Date.now() - eventTs > TASK_COMPLETION_FX_MAX_EVENT_AGE_MS) return;
  const entry = {
    sourceType,
    projectId,
    entityId,
    queuedAt: Date.now()
  };
  taskCompletionFxQueue.set(buildTaskCompletionFxQueueKey(entry), entry);
}

function playTaskCompletionFx(anchorEl) {
  if (!(anchorEl instanceof HTMLElement)) return;
  const emote = document.createElement('span');
  emote.className = 'task-completion-fx-emote';
  emote.textContent = '👍';
  emote.setAttribute('aria-hidden', 'true');
  const driftX = (Math.random() * 52) - 26;
  emote.style.setProperty('--task-fx-drift-x', `${driftX.toFixed(1)}px`);
  anchorEl.appendChild(emote);
  requestAnimationFrame(() => {
    emote.classList.add('is-active');
  });
  emote.addEventListener('animationend', () => {
    emote.remove();
  }, { once: true });
}

function flushTaskCompletionFxQueue() {
  if (!taskCompletionFxQueue.size) return;
  const now = Date.now();
  for (const [queueKey, payload] of taskCompletionFxQueue.entries()) {
    if (!payload || (now - Number(payload.queuedAt || 0) > TASK_COMPLETION_FX_QUEUE_TTL_MS)) {
      taskCompletionFxQueue.delete(queueKey);
      continue;
    }
    const sourceType = payload.sourceType === 'standalone' ? 'standalone' : 'project';
    const candidates = Array.from(document.querySelectorAll('.task-completion-fx-anchor')).filter((node) => {
      if (!(node instanceof HTMLElement)) return false;
      if (String(node.dataset.taskEntityId || '').trim() !== payload.entityId) return false;
      if (String(node.dataset.taskSourceType || '').trim() !== sourceType) return false;
      if (sourceType === 'project') {
        return String(node.dataset.taskProjectId || '').trim() === String(payload.projectId || '').trim();
      }
      return true;
    });
    if (!candidates.length) continue;
    playTaskCompletionFx(candidates[0]);
    taskCompletionFxQueue.delete(queueKey);
  }
}

function parseGlobalTaskRef(ref) {
  try {
    return JSON.parse(decodeURIComponent(ref || ''));
  } catch {
    return null;
  }
}

async function resolveGlobalTaskFromRef(ref) {
  const parsed = parseGlobalTaskRef(ref);
  if (!parsed) return null;
  if (parsed.sourceType === 'standalone' && parsed.id) {
    const task = await getDecrypted('globalTasks', parsed.id, 'id');
    if (!task) return null;
    return { task, sourceType: 'standalone' };
  }
  if (parsed.sourceType === 'project' && parsed.sourceProjectId && parsed.taskId) {
    const state = await getProjectState(parsed.sourceProjectId);
    if (!state?.project) return null;
    const task = (state.tasks || []).find(t => t.taskId === parsed.taskId);
    if (!task) return null;
    return { task, state, sourceType: 'project', projectId: parsed.sourceProjectId };
  }
  return null;
}

function normalizeTaskSubtasks(task) {
  const subtasks = Array.isArray(task?.subtasks) ? task.subtasks : [];
  return subtasks
    .map((item, index) => {
      if (typeof item === 'string') {
        return { id: `subtask-${index}`, text: item, done: false };
      }
      return {
        id: String(item?.id || `subtask-${index}`),
        text: String(item?.text || item?.label || item?.title || '').trim(),
        done: Boolean(item?.done)
      };
    })
    .filter(item => item.text);
}

function normalizeTaskRecurringConfig(rawConfig) {
  const cfg = rawConfig && typeof rawConfig === 'object' ? rawConfig : {};
  const enabled = !!cfg.enabled;
  if (!enabled) return null;
  const rawFrequency = String(cfg.frequency || cfg.type || '').trim();
  const frequency = ['weekly', 'monthly', 'yearly'].includes(rawFrequency)
    ? rawFrequency
    : 'weekly';
  const interval = Math.max(1, Number.parseInt(String(cfg.interval || '1'), 10) || 1);
  const startDate = /^\d{4}-\d{2}-\d{2}$/.test(String(cfg.startDate || '')) ? String(cfg.startDate) : toYmd(new Date());
  const rawEndType = String(cfg.endType || '').trim();
  const mappedEndType = rawEndType === 'never'
    ? 'infinite'
    : rawEndType === 'date'
      ? 'until'
      : rawEndType === 'occurrences'
        ? 'count'
        : rawEndType;
  const endType = ['infinite', 'count', 'until'].includes(mappedEndType)
    ? mappedEndType
    : 'infinite';
  const rawDays = Array.isArray(cfg.days) ? cfg.days : [];
  const weekdays = Array.isArray(cfg.weekdays)
    ? [...new Set(cfg.weekdays.map((v) => Number.parseInt(String(v), 10)).filter((v) => Number.isInteger(v) && v >= 0 && v <= 6))]
    : [...new Set(rawDays.map((v) => Number.parseInt(String(v), 10)).filter((v) => Number.isInteger(v) && v >= 0 && v <= 6))];
  const monthDays = Array.isArray(cfg.monthDays)
    ? [...new Set(cfg.monthDays.map((v) => Number.parseInt(String(v), 10)).filter((v) => Number.isInteger(v) && v >= 1 && v <= 31))]
    : [...new Set(rawDays.map((v) => Number.parseInt(String(v), 10)).filter((v) => Number.isInteger(v) && v >= 1 && v <= 31))];
  const rawYearDates = Array.isArray(cfg.yearDates) ? cfg.yearDates : (Array.isArray(cfg.dates) ? cfg.dates : []);
  const yearDates = [...new Set(rawYearDates.map((v) => String(v || '').trim()).filter((v) => /^\d{2}-\d{2}$/.test(v)))];
  const normalized = {
    enabled: true,
    frequency,
    interval,
    weekdays: frequency === 'weekly' ? (weekdays.length ? weekdays : [1]) : [],
    monthDays: frequency === 'monthly' ? (monthDays.length ? monthDays : [1]) : [],
    yearDates: frequency === 'yearly' ? (yearDates.length ? yearDates : ['01-01']) : [],
    endType,
    startDate
  };
  if (endType === 'count') {
    normalized.endCount = Math.max(1, Number.parseInt(String((cfg.endCount ?? cfg.count) || '10'), 10) || 10);
  } else if (endType === 'until') {
    const endDateRaw = String(cfg.endDate || cfg.untilDate || '');
    normalized.endDate = /^\d{4}-\d{2}-\d{2}$/.test(endDateRaw)
      ? endDateRaw
      : startDate;
  }
  return normalized;
}

function shouldIgnoreInlineActivationKeydown(target, trigger) {
  if (!(target instanceof Element) || !(trigger instanceof Element)) return true;
  if (trigger.querySelector('.task-detail-inline-editor-wrap')) return true;
  if (target.closest('input, textarea, select, button, a[href], [contenteditable="true"], [contenteditable=""]')) return true;
  return false;
}

function renderTaskDescriptionToElement(task = {}, targetEl = null) {
  if (!targetEl) return;
  const html = sanitizeRichTextHtmlPreserve(task.descriptionHtml || '');
  if (html) {
    targetEl.innerHTML = html;
    return;
  }
  targetEl.textContent = applyProfanityFilterToText(String(task.description || '').trim()) || 'Aucune description.';
}

function mapTaskStatusToProjectStatus(taskStatus = '') {
  const status = String(taskStatus || '').trim();
  if (status === 'termine') return 'termine';
  if (status === 'todo') return 'planifie';
  return 'en-cours';
}

async function askTaskConversion(taskRef) {
  const resolved = await resolveGlobalTaskFromRef(taskRef);
  if (!resolved?.task) return showToast('Tâche introuvable');
  const { task, state } = resolved;
  const isInProject = resolved.sourceType === 'project';
  if (isInProject && !canEditTaskInProject(task, state)) return showToast('Action non autorisée');
  const sharingMode = task.sharingMode || (isInProject && state.project.sharingMode);
  const answer = await window.TaskMDAUI.ask({
    title: 'Convertir la tâche en projet',
    text: `Tâche : ${task.title} (${isInProject ? state.project.name : 'hors projet'})`,
    fields: [
      { name: 'projectName', label: 'Nom du projet', value: task.title, required: true },
      { name: 'isShared', label: 'Partager avec l’équipe', type: 'checkbox', value: sharingMode === 'shared' },
      { name: 'archiveSource', label: 'Archiver la tâche', type: 'checkbox', value: true }
    ],
    confirmLabel: 'Convertir'
  });
  if (!answer) return undefined;
  return convertTaskToProject(taskRef, { ...answer, sharingMode: answer.isShared ? 'shared' : 'private' });
}

/** Annule une conversion : le projet créé est supprimé, la tâche archivée revient. */
async function undoTaskConversion(projectId, taskRef, archivedTask) {
  const removed = await nexusApi.projects.remove(projectId);
  if (!removed.ok) return;
  const restored = archivedTask && await nexusApi.tasks.update(taskRef, {
    status: archivedTask.status || 'todo', completedAt: archivedTask.completedAt || null, archivedAt: null, convertedProjectId: null, convertedAt: null
  }, { system: true });
  if (isProjectDisplayed(projectId)) showDashboard();
  await refreshProjectViews({ projectId });
  if (restored?.ok) await refreshTaskViews(restored);
}

async function convertTaskToProject(taskRef, options = {}) {
  const resolved = await resolveGlobalTaskFromRef(taskRef);
  if (!resolved?.task) {
    showToast('Tâche introuvable');
    return;
  }
  const task = resolved.task;
  const sourceType = resolved.sourceType;
  const sourceState = sourceType === 'project' ? resolved.state : null;
  if (sourceType === 'project' && !canEditTaskInProject(task, sourceState)) {
    showToast('Action non autorisée');
    return;
  }

  const suggestedName = String(task.title || '').trim() || 'Nouveau projet';
  const projectName = String(options?.projectName || suggestedName).trim();
  if (!projectName) return;

  const archiveSourceTask = options?.archiveSource === true;

  const projectId = `project-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const sourceProject = sourceState?.project || null;
  const sharingMode = normalizeSharingMode(
    options?.sharingMode || task.sharingMode || sourceProject?.sharingMode || 'private',
    'private'
  );
  const readAccess = String(sourceProject?.readAccess || 'private') === 'public' ? 'public' : 'private';
  const descriptionHtml = sanitizeProjectDescriptionHtml(
    String(task.descriptionHtml || task.description || '').trim()
  );
  const assignees = Array.isArray(task.assignees) && task.assignees.length > 0
    ? task.assignees
    : getTaskAssigneeEntries(task, sourceState);
  const preparedAssignees = assignees
    .map((entry) => ({
      agentId: entry?.agentId ? String(entry.agentId).trim() : null,
      userId: entry?.userId ? String(entry.userId).trim() : null,
      name: String(entry?.name || '').trim(),
      email: String(entry?.email || '').trim()
    }))
    .filter((entry) => entry.agentId || entry.userId || entry.name || entry.email);
  const primaryAssignee = preparedAssignees[0] || { userId: null, name: '', email: '' };
  const firstTaskId = uuidv4();
  const firstGroupName = String(task.groupName || getTaskGroupName(task, sourceState) || '').trim();
  const firstGroupId = firstGroupName ? uuidv4() : null;

  let sharedKeyHex = null;
  let sending = null;
  try {
    await runWithLoading(async () => {
      if (sharingMode === 'shared') {
        const sharedKey = await window.TaskMDACrypto.generateSharedKey();
        sharedKeyHex = await window.TaskMDACrypto.exportSharedKey(sharedKey);
        await putEncrypted('sharedKeys', {
          projectId,
          sharedKey: sharedKeyHex,
          passphrase: null,
          createdAt: Date.now()
        }, 'projectId');
      }

      const created = await nexusApi.projects.create({
        name: projectName,
        description: descriptionHtml,
        status: mapTaskStatusToProjectStatus(task.status || ''),
        readAccess,
        sharingMode,
        joinPassphrase: null
      }, {
        projectId,
        silent: true,
        groups: firstGroupId ? [{ groupId: firstGroupId, name: firstGroupName, description: 'Groupe importé depuis une tâche convertie' }] : []
      });
      if (!created.ok) throw new Error(created.message);

      const { event: createTaskEvent } = await nexusApi.tasks.create(
        {
          taskId: firstTaskId,
          createdBy: task.createdBy || currentUser.userId,
          title: task.title || 'Tâche convertie',
          assignee: primaryAssignee.name || '',
          assigneeUserId: primaryAssignee.userId || null,
          assignees: preparedAssignees,
          description: getProjectDescriptionPlainText(descriptionHtml).trim() || String(task.description || '').trim(),
          descriptionHtml: descriptionHtml || '',
          requestDate: task.requestDate || null,
          dueDate: task.dueDate || null,
          status: task.status || 'todo',
          urgency: task.urgency || 'medium',
          theme: String(task.theme || '').trim(),
          groupId: firstGroupId,
          groupName: firstGroupName || null,
          subtasks: normalizeTaskSubtasks(task),
          attachments: await copyAttachmentsToProject(task.attachments || [], projectId)
        },
        { projectId, system: true, share: false }
      );

      if (sharingMode === 'shared') {
        const bootstrapEvents = [
          ...created.events,
          createTaskEvent
        ];
        sending = syncProjectBootstrapToSharedSpace(projectId, sharedKeyHex, bootstrapEvents);
      }

      if (archiveSourceTask) {
        await nexusApi.tasks.archive(taskRef, {
          system: true,
          changes: { convertedProjectId: projectId, convertedAt: Date.now() }
        });
      }
    });

    await taskSheetRuntime.close();
    await refreshHome();
    if (isProjectsListViewActive()) {
      await renderProjects();
    }
    if (isGlobalTasksViewActive()) {
      await renderGlobalTasks();
    }
    if (resolved.sourceType === 'project' && currentProjectId === resolved.projectId) {
      await showProjectDetail(currentProjectId);
    }
    await showProjectDetail(projectId);
    window.TaskMDAUI.showUndo('Tâche convertie en projet', {
      undo: async () => {
        await sending;
        await undoTaskConversion(projectId, taskRef, archiveSourceTask ? task : null);
      }
    });
  } catch (error) {
    console.error('Task convert to project failed:', error);
    showToast('❌ Conversion impossible');
  }
}

async function openGlobalTaskDetails(taskRef) {
  void closeOtherSheets(taskSheetRuntime);
  await taskSheetRuntime.open(taskRef);
}

async function openProjectTaskDetails(taskId) {
  await openGlobalTaskDetails(buildGlobalTaskRef({ sourceType: 'project', sourceProjectId: currentProjectId, taskId }));
}

/** Les tâches proposées à l'export sont celles que l'utilisateur a le droit de voir. */
async function loadTaskExportScopes() {
  const { tasks, stateByProjectId } = await listCurrentTasks();
  const toEntry = (task) => {
    const state = stateByProjectId.get(task.sourceProjectId);
    const isDone = normalizeTaskStatusValue(task.status) === 'termine';
    return {
      task,
      dueKey: getTaskEffectiveDueDateKey(task),
      labels: {
        Responsables: getTaskAssigneeName(task, state),
        Statut: getTaskStatusMeta(task.status).label,
        Urgence: getTaskUrgencyMeta(task.urgency).label,
        Échéance: task.dueDate ? formatTaskDeadline(task) : '',
        'Terminée le': isDone ? formatDate(getTaskCompletionTimestamp(task)) : '',
        Visibilité: sharingModeLabel(task.sharingMode)
      }
    };
  };
  const mine = tasks.filter((task) => !task.archivedAt && isCurrentUserAssignedToTask(task, stateByProjectId.get(task.sourceProjectId)));
  return [
    { label: 'Tâches affichées dans la rubrique Tâches', entries: listsRuntime.listShownTasks().map(toEntry) },
    { label: 'Mes tâches', entries: mine.map(toEntry) }
  ];
}

async function renderGlobalTasks() {
  await listsRuntime.render('tasks');
}

async function renderGlobalCalendar() {
  await listsRuntime.render('calendar');
}

/** Met à jour l'écran affiché après une action sur une tâche, sans changer d'écran. */
async function refreshTaskViews(result) {
  if (isProjectDisplayed(result.projectId)) {
    await refreshProjectTasks(result.projectId);
    return;
  }
  await renderGlobalTasks();
  await refreshHome();
}

async function refreshAfterGlobalTaskAction(result) {
  if (result.sourceType === 'standalone' || isGlobalTasksViewActive() || isProjectDisplayed(result.projectId) || isHomeVisible()) {
    await refreshTaskViews(result);
  } else {
    await showProjectDetail(result.projectId);
  }
}

/** Bandeau « Annuler » pour une action de NexusAPI. */
function offerUndo(message, result, refresh) {
  window.TaskMDAUI.showUndo(message, {
    undo: async () => {
      const undone = await result.undo();
      if (undone.ok) await refresh(undone);
    },
    commit: result.commit
  });
}

/** Écrans à redessiner quand une modification de document apparaît ou est retirée. */
function renderDocumentViews(projectId) {
  if (isGlobalDocsViewActive()) void renderGlobalDocs();
  else if (isProjectDisplayed(projectId)) projectScreenRuntime.render();
}

function renderMemberViews(projectId) {
  if (isProjectDisplayed(projectId)) void projectMembersDomainRuntime?.renderProjectMembers?.(currentProjectState);
}

async function refreshMemberViews({ projectId }) {
  if (!isProjectDisplayed(projectId)) return;
  const [state, events] = await Promise.all([getProjectState(projectId), getProjectEvents(projectId)]);
  if (!state) return;
  currentProjectState = state;
  currentProjectEvents = events;
  await renderProjectCollaborationPanels(state, { includeExtended: true });
  projectScreenRuntime.render();
}

function renderCalendarView() {
  if (workspaceMode === 'global' && globalWorkspaceView === 'calendar') void renderGlobalCalendar();
}

function isGlobalMessagesViewActive() {
  return workspaceMode === 'global' && globalWorkspaceView === 'messages';
}

function renderMessageViews(projectId) {
  if (isGlobalMessagesViewActive()) void renderGlobalMessages();
  else if (isProjectDisplayed(projectId)) renderMessages(currentProjectState.messages);
}

async function refreshMessageViews({ projectId }) {
  if (isProjectDisplayed(projectId)) {
    const [state, events] = await Promise.all([getProjectState(projectId), getProjectEvents(projectId)]);
    currentProjectState = state;
    currentProjectEvents = events;
    document.getElementById('project-kpi-messages').textContent = String((state.messages || []).length);
    renderMessages(state.messages);
    projectScreenRuntime.render();
  }
  if (isGlobalMessagesViewActive()) await renderGlobalMessages();
}

async function refreshDocumentViews({ projectId }) {
  if (isProjectDisplayed(projectId)) {
    currentProjectState = await getProjectState(projectId);
    projectScreenRuntime.render();
  }
  if (isGlobalDocsViewActive()) await renderGlobalDocs();
}

/**
 * Supprime un document hors projet à la fin du bandeau « Annuler » ; un document de projet est retiré, pour soi ou pour tous.
 * `onUndone` : écran supplémentaire à remettre à jour.
 */
async function deleteDocument(target, options = {}, onUndone = () => {}) {
  if (target.projectId) return documentTrash.remove(target, options, onUndone);
  const removed = await nexusApi.documents.removeLater(target, options);
  if (!removed.ok) return false;
  const commit = async () => {
    if ((await removed.commit()).ok) addNotification('Documents', `Document supprimé : ${removed.document.name}`, removed.projectId);
  };
  offerUndo('Document supprimé', { ...removed, commit }, async (undone) => {
    await refreshDocumentViews(undone);
    await onUndone();
  });
  return true;
}

async function refreshProjectViews({ projectId }) {
  if (isProjectDisplayed(projectId)) await showProjectDetail(projectId);
  await refreshHome();
  if (isProjectsListViewActive()) await renderProjects();
  applyLiveSearchFilter();
}

function offerTaskUndo(message, result) {
  offerUndo(message, result, refreshTaskViews);
}

async function archiveGlobalTask(taskRef) {
  const archived = await nexusApi.tasks.archive(taskRef);
  if (!archived.ok) return;
  offerTaskUndo('Tâche archivée', archived);
  await refreshAfterGlobalTaskAction(archived);
}

async function restoreGlobalTask(taskRef) {
  const restored = await nexusApi.tasks.restore(taskRef);
  if (!restored.ok) return;
  showToast('Tâche restaurée');
  await refreshAfterGlobalTaskAction(restored);
}

async function deleteGlobalTask(taskRef) {
  const removed = await nexusApi.tasks.removeLater(taskRef);
  if (!removed.ok) return;
  offerTaskUndo('Tâche supprimée', removed);
  await refreshAfterGlobalTaskAction(removed);
}

/** Renvoie `false` si le changement est refusé. */
async function setGlobalTaskStatus(taskRef, status) {
  const updated = await nexusApi.tasks.setStatus(taskRef, status);
  if (!updated.ok || updated.unchanged) return updated.ok;
  const { recurringRolloverApplied, nextDueDate } = updated.transition;
  let message = status === 'termine' ? '✅ Tâche marquée comme réalisée' : '✅ Statut mis à jour';
  if (recurringRolloverApplied && nextDueDate) message = `🔁 Tâche récurrente replanifiée au ${formatDate(nextDueDate)}`;
  offerTaskUndo(message, updated);
  await refreshAfterGlobalTaskAction(updated);
  return true;
}

async function updateGlobalTask(taskRef, changes, message) {
  const updated = await nexusApi.tasks.update(taskRef, changes);
  if (!updated.ok) return;
  offerTaskUndo(message, updated);
  await refreshAfterGlobalTaskAction(updated);
}

function markGlobalTaskDone(taskRef) {
  return setGlobalTaskStatus(taskRef, 'termine');
}
