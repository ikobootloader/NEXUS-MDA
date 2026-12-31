/**
 * Tâches : responsables, statuts, archivage automatique, conversion en projet, corbeille.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

function normalizeTaskAutoArchiveMonths(value) {
  return coreNormalizeTaskAutoArchiveMonths(value, {
    min: TASK_AUTO_ARCHIVE_MIN_MONTHS,
    max: TASK_AUTO_ARCHIVE_MAX_MONTHS,
    fallback: TASK_AUTO_ARCHIVE_DEFAULT_MONTHS
  });
}

async function getTaskAutoArchiveMonths() {
  return normalizeTaskAutoArchiveMonths(await readTeamSetting('team:archive'));
}

async function saveTaskAutoArchiveMonths(months) {
  if (!await saveTeamSetting('team:archive', months)) return false;
  await runAutoArchiveCompletedTasks();
  return true;
}

function getTaskCompletionTimestamp(task) {
  return [task.completedAt, task.statusChangedAt, task.updatedAt, task.createdAt].map(Number).find((time) => time > 0) || 0;
}

function shouldAutoArchiveCompletedTask(task, cutoffTs) {
  return !task.archivedAt && normalizeTaskStatusValue(task.status) === 'termine' && getTaskCompletionTimestamp(task) <= cutoffTs;
}

/** Archive les tâches terminées depuis plus longtemps que la durée choisie par l'équipe. */
async function runAutoArchiveCompletedTasks() {
  if (taskAutoArchiveBusy) return;
  taskAutoArchiveBusy = true;
  try {
    const cutoff = new Date();
    cutoff.setHours(0, 0, 0, 0);
    cutoff.setMonth(cutoff.getMonth() - await getTaskAutoArchiveMonths());
    const refs = (await getAllDecrypted('globalTasks', 'id')).map((task) => [{ id: task.id }, task]);
    for (const { project, tasks } of await getAllProjectStates()) {
      if (!project?.projectId || getProjectArchiveDate(project) || project.deletedAt) continue;
      refs.push(...(tasks || []).map((task) => [{ projectId: project.projectId, taskId: task.taskId }, task]));
    }
    let archived = 0;
    for (const [ref, task] of refs) {
      if (!shouldAutoArchiveCompletedTask(task, cutoff.getTime())) continue;
      const { ok } = await nexusApi.tasks.archive(ref, { system: true, silent: true, completedAt: getTaskCompletionTimestamp(task) });
      if (ok) archived += 1;
    }
    if (!archived) return;
    await refreshHome();
    if (isGlobalViewActive('tasks')) await renderGlobalTasks();
    if (workspaceMode === 'project' && currentProjectId) await showProjectDetail(currentProjectId);
  } catch (error) {
    console.warn('Archivage automatique impossible :', error);
  } finally {
    taskAutoArchiveBusy = false;
  }
}

function startTaskAutoArchiveScheduler() {
  if (taskAutoArchiveInterval) return;
  void runAutoArchiveCompletedTasks();
  taskAutoArchiveInterval = setInterval(runAutoArchiveCompletedTasks, 30 * 60 * 1000);
}

function stopTaskAutoArchiveScheduler() {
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

function getTaskAssigneeName(task, state = currentProjectState) {
  return getTaskAssigneeNames(task, state).join(', ');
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

/** Clé d'une tâche, gardée dans `movedFrom` quand elle change de projet. */
const movedTaskKey = ({ sourceProjectId, taskId, id }) => (sourceProjectId ? `${sourceProjectId}:${taskId}` : String(id || ''));

/** Une proposition, une information ou une fiche RGPD citent la tâche telle qu'elle était avant son déplacement. */
async function findMovedTaskRef(ref) {
  const parsed = parseGlobalTaskRef(ref);
  const key = parsed && movedTaskKey(parsed);
  const task = key && (await nexusApi.tasks.list()).tasks.find(({ movedFrom }) => movedFrom?.includes(key));
  return task ? buildGlobalTaskRef(task) : null;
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

async function moveTaskToProject(taskRef, projectId = null) {
  const resolved = await resolveGlobalTaskFromRef(taskRef);
  if (!resolved?.task) return { ok: false };
  const nextProjectId = String(projectId || '').trim() || null;
  const sourceProjectId = resolved.sourceType === 'project' ? resolved.projectId : null;
  const sourceState = sourceProjectId ? resolved.state : null;
  if (sourceProjectId === nextProjectId) return { ok: false, unchanged: true };
  const source = resolved.task;
  if (sourceProjectId) {
    if (!canDeleteTaskInProject(source, sourceState)) {
      showToast('Action non autorisée sur la tâche d’origine');
      return { ok: false };
    }
    if (!ensureProjectResourceUnlockedForAction(sourceState, LOCK_SCOPE_TASK, source.taskId, 'Déplacement').ok) return { ok: false };
  }
  const targetState = nextProjectId ? await getProjectState(nextProjectId) : null;
  if (nextProjectId && !targetState?.project) {
    showToast('Projet introuvable');
    return { ok: false };
  }
  if (nextProjectId && !canCreateTaskInProject(targetState)) {
    showToast('Action non autorisée sur ce projet');
    return { ok: false };
  }

  const projectOnlyFields = new Set([
    'id', 'taskId', 'updatedAt', 'sharingMode', 'featureId', 'linkedDocIds',
    'groupId', 'groupName', 'sourceType', 'sourceProjectId', 'sourceProjectName'
  ]);
  const described = Object.fromEntries(Object.entries(source).filter(([field]) => !projectOnlyFields.has(field)));
  const assignees = getTaskAssigneeEntries(source, sourceState).map((entry) => ({
    agentId: entry?.agentId ? String(entry.agentId).trim() : null,
    userId: entry?.userId ? String(entry.userId).trim() : null,
    name: String(entry?.name || '').trim(),
    email: String(entry?.email || '').trim()
  })).filter((entry) => entry.agentId || entry.userId || entry.name || entry.email);
  const primary = assignees[0] || { userId: null, name: '', email: '' };
  const sourceAttachments = source.attachments || [];
  const attachments = await copyAttachmentsToProject(sourceAttachments, nextProjectId || 'global');
  const failedCopy = sourceAttachments.some((attachment, index) => attachment?.storageMode === 'fs'
    && attachment.storagePath && attachments[index]?.storagePath === attachment.storagePath);
  if (failedCopy) {
    showToast('Déplacement impossible : une pièce jointe du dossier partagé ne peut pas être recopiée.');
    return { ok: false };
  }
  const taskData = {
    ...described,
    createdBy: source.createdBy || currentUser.userId,
    movedFrom: [...(source.movedFrom || []), movedTaskKey({ sourceProjectId, taskId: source.taskId, id: source.id })],
    movedAt: Date.now(),
    assignee: primary.name || '',
    assigneeUserId: primary.userId || null,
    assignees,
    theme: source.theme || targetState?.themes?.[0] || 'General',
    subtasks: normalizeTaskSubtasks(source),
    attachments,
    featureId: null,
    groupId: null,
    groupName: null
  };
  if (!nextProjectId) taskData.sharingMode = 'private'; // hors projet, une tâche reste sur ce poste
  const created = await nexusApi.tasks.create(taskData, nextProjectId ? { projectId: nextProjectId } : {});
  if (!created.ok) return created;
  const removed = await nexusApi.tasks.remove(taskRef, { silent: true });
  if (!removed.ok) {
    await nexusApi.tasks.remove(created.ref, { system: true, silent: true });
    return removed;
  }
  return {
    ok: true,
    ref: created.ref,
    projectId: nextProjectId,
    sourceProjectId,
    projectName: targetState?.project.name || 'Hors projet',
    async undo() {
      let restored = null;
      if (sourceProjectId) {
        restored = await nexusApi.tasks.create({ ...source, movedAt: Date.now() }, { projectId: sourceProjectId, system: true });
        if (!restored.ok) return restored;
      }
      const removedTarget = await nexusApi.tasks.remove(created.ref, { system: true, silent: true });
      if (!removedTarget.ok) {
        if (restored?.ref) await nexusApi.tasks.remove(restored.ref, { system: true, silent: true });
        return removedTarget;
      }
      if (!sourceProjectId) await nexusApi.tasks.saveStandaloneRecord(source);
      return { ok: true, ref: taskRef, projectId: sourceProjectId, sourceProjectId: nextProjectId };
    }
  };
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
  // Tout ce qui décrit la tâche suit, sauf son identité et sa place d'avant.
  const { id, createdAt, updatedAt, archivedAt, featureId, sharingMode: formerSharing, convertedProjectId, convertedAt, ...described } = task;
  const firstGroupName = String(task.groupName || getTaskGroupName(task, sourceState) || '').trim();
  const firstGroupId = firstGroupName ? uuidv4() : null;

  let sharedKeyHex = null;
  let sending = null;
  try {
    await runWithLoading(async () => {
      if (sharingMode === 'shared') {
        sharedKeyHex = (await ensureProjectSharedKey(projectId)).sharedKey;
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
          ...described,
          taskId: firstTaskId,
          createdBy: task.createdBy || currentUser.userId,
          assignee: primaryAssignee.name || '',
          assigneeUserId: primaryAssignee.userId || null,
          assignees: preparedAssignees,
          description: getProjectDescriptionPlainText(descriptionHtml).trim() || String(task.description || '').trim(),
          descriptionHtml: descriptionHtml || '',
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
  const isKnown = Boolean(await resolveGlobalTaskFromRef(taskRef));
  await taskSheetRuntime.open(isKnown ? taskRef : await findMovedTaskRef(taskRef) || taskRef);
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
  const projectId = [result.projectId, result.sourceProjectId].find((id) => id && isProjectDisplayed(id));
  if (projectId) {
    await refreshProjectTasks(projectId);
    return;
  }
  await renderGlobalTasks();
  renderCalendarView();
  await refreshHome();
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
  if (isGlobalViewActive('docs')) void renderGlobalDocs();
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

function renderMessageViews(projectId) {
  if (isGlobalViewActive('messages')) void renderGlobalMessages();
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
  if (isGlobalViewActive('messages')) await renderGlobalMessages();
}

async function refreshDocumentViews({ projectId }) {
  if (isProjectDisplayed(projectId)) {
    currentProjectState = await getProjectState(projectId);
    projectScreenRuntime.render();
  }
  if (isGlobalViewActive('docs')) await renderGlobalDocs();
}

/**
 * Supprime un document hors projet à la fin du bandeau « Annuler » ; un document de projet est retiré, pour soi ou pour tous.
 * `onUndone` : écran supplémentaire à remettre à jour.
 */
async function deleteDocument(target, options = {}, onUndone = () => {}) {
  if (target.projectId) return documentTrash.remove(target, options, onUndone);
  const removed = await nexusApi.documents.removeLater(target, options);
  if (!removed.ok) return false;
  offerUndo('Document supprimé', removed, async (undone) => {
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
  await refreshTaskViews(archived);
}

async function restoreGlobalTask(taskRef) {
  const restored = await nexusApi.tasks.restore(taskRef);
  if (!restored.ok) return;
  showToast('Tâche restaurée');
  await refreshTaskViews(restored);
}

async function deleteGlobalTask(taskRef) {
  const removed = await nexusApi.tasks.removeLater(taskRef);
  if (!removed.ok) return;
  offerTaskUndo('Tâche supprimée', removed);
  await refreshTaskViews(removed);
}

/** Renvoie `false` si le changement est refusé. */
async function setGlobalTaskStatus(taskRef, status) {
  const updated = await nexusApi.tasks.setStatus(taskRef, status);
  if (!updated.ok || updated.unchanged) return updated.ok;
  const { recurringRolloverApplied, nextDueDate } = updated.transition;
  let message = status === 'termine' ? '✅ Tâche marquée comme réalisée' : '✅ Statut mis à jour';
  if (recurringRolloverApplied && nextDueDate) message = `🔁 Tâche récurrente replanifiée au ${formatDate(nextDueDate)}`;
  offerTaskUndo(message, updated);
  await refreshTaskViews(updated);
  return true;
}

async function updateGlobalTask(taskRef, changes, message) {
  const updated = await nexusApi.tasks.update(taskRef, changes);
  if (!updated.ok) return;
  offerTaskUndo(message, updated);
  await refreshTaskViews(updated);
}

function markGlobalTaskDone(taskRef) {
  return setGlobalTaskStatus(taskRef, 'termine');
}
