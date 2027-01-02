/**
 * Tâches : responsables, statuts, archivage automatique, conversion en projet, corbeille.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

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

/** Responsables d'une tâche ; à défaut de liste, le responsable unique des anciennes tâches. */
function getTaskAssigneeEntries(task, state = currentProjectState) {
  if (!task) return [];
  const memberName = (userId) => state?.members?.find((member) => member.userId === userId)?.displayName || '';
  if (Array.isArray(task.assignees) && task.assignees.length) {
    const entries = task.assignees.map((entry) => {
      const [agentId, userId, given] = [entry?.agentId, entry?.userId, entry?.name].map((value) => String(value || '').trim());
      const name = userId ? resolveKnownUserIdentity(userId, given || memberName(userId)).name : given || (agentId ? `Agent ${agentId.slice(0, 8)}` : '');
      return { agentId: agentId || null, userId: userId || null, name, email: String(entry?.email || '').trim().toLowerCase() };
    }).filter(({ agentId, userId, name }) => agentId || userId || name);
    return [...new Map(entries.map((entry) => [`${entry.agentId || ''}|${entry.userId || ''}|${normalizeSearch(entry.name)}|${entry.email}`, entry])).values()];
  }
  const userId = task.assigneeUserId || null;
  const written = parseAssigneeToken(task.assignee || memberName(userId));
  if (!userId && !written) return [];
  return [{ userId, name: userId ? resolveKnownUserIdentity(userId, written?.name).name : written.name, email: written?.email || '' }];
}

/** Responsables d'une tâche, tels qu'on les enregistre ailleurs que dans son projet : leur nom ne dépend plus de ses membres. */
function readTaskAssigneeFields(task, state) {
  const assignees = getTaskAssigneeEntries(task, state || null);
  return { assignees, assignee: assignees[0]?.name || '', assigneeUserId: assignees[0]?.userId || null };
}

const getTaskAssigneeNames = (task, state = currentProjectState) => getTaskAssigneeEntries(task, state).map(({ name }) => name).filter(Boolean);
const getTaskAssigneeName = (task, state = currentProjectState) => getTaskAssigneeNames(task, state).join(', ');

function getTaskAssigneeAllocationKind(task, state = currentProjectState) {
  const kinds = new Set(getTaskAssigneeEntries(task, state).map(({ agentId, userId }) => (agentId ? 'agent' : userId && 'member')).filter(Boolean));
  return kinds.size > 1 ? 'mixed' : [...kinds][0] || 'none';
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

/** Retient une tâche tout juste terminée : un pouce s'affiche sur sa carte au prochain affichage. */
function queueTaskCompletionFx({ sourceType, projectId = '', entityId, eventTs = Date.now() }) {
  if (!entityId || Date.now() - eventTs > TASK_COMPLETION_FX_MAX_EVENT_AGE_MS) return;
  const isStandalone = sourceType === 'standalone';
  const entry = { sourceType: isStandalone ? 'standalone' : 'project', projectId: isStandalone ? '' : projectId, entityId, queuedAt: Date.now() };
  taskCompletionFxQueue.set(`${entry.sourceType}::${entry.projectId}::${entityId}`, entry);
}

function playTaskCompletionFx(card) {
  const emote = document.createElement('span');
  emote.className = 'task-completion-fx-emote';
  emote.textContent = '👍';
  emote.setAttribute('aria-hidden', 'true');
  emote.style.setProperty('--task-fx-drift-x', `${(Math.random() * 52 - 26).toFixed(1)}px`);
  card.appendChild(emote);
  requestAnimationFrame(() => emote.classList.add('is-active'));
  emote.addEventListener('animationend', () => emote.remove(), { once: true });
}

function flushTaskCompletionFxQueue() {
  taskCompletionFxQueue.forEach(({ sourceType, projectId, entityId, queuedAt }, key) => {
    const isExpired = Date.now() - queuedAt > TASK_COMPLETION_FX_QUEUE_TTL_MS;
    const card = !isExpired && [...document.querySelectorAll('.task-completion-fx-anchor')].find(({ dataset }) => (
      dataset.taskEntityId === entityId && dataset.taskSourceType === sourceType && (sourceType === 'standalone' || dataset.taskProjectId === projectId)));
    if (card) playTaskCompletionFx(card);
    if (card || isExpired) taskCompletionFxQueue.delete(key);
  });
}

function parseGlobalTaskRef(ref) {
  try {
    return JSON.parse(decodeURIComponent(ref || ''));
  } catch {
    return null;
  }
}

async function resolveGlobalTaskFromRef(ref) {
  const { sourceType, sourceProjectId: projectId, taskId, id } = parseGlobalTaskRef(ref) || {};
  if (sourceType === 'standalone' && id) {
    const task = await getDecrypted('globalTasks', id, 'id');
    return task ? { task, sourceType } : null;
  }
  if (sourceType !== 'project' || !projectId || !taskId) return null;
  const state = await getProjectState(projectId);
  const task = state?.project && state.tasks.find((item) => item.taskId === taskId);
  return task ? { task, state, sourceType, projectId } : null;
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

/** Sous-tâches, dont celles des anciennes tâches et des imports : un simple texte, ou un titre. */
function normalizeTaskSubtasks(task) {
  return (Array.isArray(task?.subtasks) ? task.subtasks : []).map((item, index) => ({
    id: String(item?.id || `subtask-${index}`),
    text: String((typeof item === 'string' ? item : item?.text || item?.label || item?.title) || '').trim(),
    done: Boolean(item?.done)
  })).filter(({ text }) => text);
}

/** Réglage complet d'une répétition, y compris celles d'anciennes versions ; `null` si la tâche ne se répète pas. */
function normalizeTaskRecurringConfig(rawConfig) {
  const config = rawConfig || {};
  if (!config.enabled) return null;
  const isYmd = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value || '');
  const toCount = (value, fallback) => Math.max(1, Number.parseInt(value, 10) || fallback);
  const askedFrequency = String(config.frequency || config.type || '').trim();
  const frequency = ['weekly', 'monthly', 'yearly'].includes(askedFrequency) ? askedFrequency : 'weekly';
  /** Valeurs permises, sans doublon ; `fallback` si aucune ne convient. */
  const choose = (forFrequency, values, isAllowed, fallback) => {
    if (frequency !== forFrequency) return [];
    const kept = [...new Set((Array.isArray(values) ? values : []).filter(isAllowed))];
    return kept.length ? kept : [fallback];
  };
  const toDays = (values) => (Array.isArray(values) ? values : Array.isArray(config.days) ? config.days : []).map((value) => Number.parseInt(value, 10));
  const askedEnd = String(config.endType || '').trim();
  const endType = { count: 'count', occurrences: 'count', until: 'until', date: 'until' }[askedEnd] || 'infinite';
  const startDate = isYmd(config.startDate) ? config.startDate : toYmd(new Date());
  const endDate = config.endDate || config.untilDate;
  return {
    enabled: true,
    frequency,
    interval: toCount(config.interval, 1),
    weekdays: choose('weekly', toDays(config.weekdays), (day) => day >= 0 && day <= 6, 1),
    monthDays: choose('monthly', toDays(config.monthDays), (day) => day >= 1 && day <= 31, 1),
    yearDates: choose('yearly', (Array.isArray(config.yearDates) ? config.yearDates : Array.isArray(config.dates) ? config.dates : []).map((value) => String(value || '').trim()), (value) => /^\d{2}-\d{2}$/.test(value), '01-01'),
    endType,
    startDate,
    ...(endType === 'count' && { endCount: toCount(config.endCount ?? config.count, 10) }),
    ...(endType === 'until' && { endDate: isYmd(endDate) ? endDate : startDate })
  };
}

/** Une touche tapée dans un champ, un lien ou un bouton n'ouvre pas la modification du bloc qui le contient. */
const shouldIgnoreInlineActivationKeydown = (target, trigger) => Boolean(trigger.querySelector('.task-detail-inline-editor-wrap')
  || target.closest('input, textarea, select, button, a[href], [contenteditable="true"], [contenteditable=""]'));

function renderTaskDescriptionToElement(task, element) {
  const html = sanitizeRichTextHtmlPreserve(task.descriptionHtml || '');
  if (html) element.innerHTML = html;
  else element.textContent = applyProfanityFilterToText(String(task.description || '').trim()) || 'Aucune description.';
}

const mapTaskStatusToProjectStatus = (status) => ({ termine: 'termine', todo: 'planifie' }[status] || 'en-cours');

/** Tâche à convertir ; prévient si elle est introuvable ou si la personne n'a pas le droit d'y toucher. */
async function findTaskToConvert(taskRef) {
  const resolved = await resolveGlobalTaskFromRef(taskRef);
  const problem = !resolved ? 'Tâche introuvable' : resolved.state && !canEditTaskInProject(resolved.task, resolved.state) ? 'Action non autorisée' : '';
  if (problem) showToast(problem);
  return problem ? null : resolved;
}

async function askTaskConversion(taskRef) {
  const resolved = await findTaskToConvert(taskRef);
  if (!resolved) return undefined;
  const { task, state } = resolved;
  const sharingMode = task.sharingMode || state?.project.sharingMode;
  const answer = await window.TaskMDAUI.ask({
    title: 'Convertir la tâche en projet',
    text: `Tâche : ${task.title} (${state?.project.name || 'hors projet'})`,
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

async function convertTaskToProject(taskRef, { projectName = '', archiveSource = false, sharingMode } = {}) {
  const resolved = await findTaskToConvert(taskRef);
  if (!resolved) return;
  const { task, state = null } = resolved;
  const source = state?.project;
  const projectId = `project-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const mode = normalizeSharingMode(sharingMode || task.sharingMode || source?.sharingMode, 'private');
  const descriptionHtml = sanitizeProjectDescriptionHtml(String(task.descriptionHtml || task.description || '').trim());
  // Tout ce qui décrit la tâche suit, sauf son identité et sa place d'avant.
  const { id, createdAt, updatedAt, archivedAt, featureId, sharingMode: formerSharing, convertedProjectId, convertedAt, ...described } = task;
  const groupName = getTaskGroupName(task, state).trim();
  const groupId = groupName ? uuidv4() : null;
  let sending = null;
  try {
    await runWithLoading(async () => {
      const sharedKey = mode === 'shared' && (await ensureProjectSharedKey(projectId)).sharedKey;
      const created = await nexusApi.projects.create({
        name: projectName.trim() || task.title,
        description: descriptionHtml,
        status: mapTaskStatusToProjectStatus(task.status),
        readAccess: source?.readAccess === 'public' ? 'public' : 'private',
        sharingMode: mode,
        joinPassphrase: null
      }, { projectId, silent: true, groups: groupId ? [{ groupId, name: groupName, description: 'Groupe importé depuis une tâche convertie' }] : [] });
      if (!created.ok) throw new Error(created.message);
      const { event } = await nexusApi.tasks.create({
        ...described,
        taskId: uuidv4(),
        createdBy: task.createdBy || currentUser.userId,
        ...readTaskAssigneeFields(task, state),
        description: getProjectDescriptionPlainText(descriptionHtml).trim() || String(task.description || '').trim(),
        descriptionHtml,
        groupId,
        groupName: groupName || null,
        subtasks: normalizeTaskSubtasks(task),
        attachments: await copyAttachmentsToProject(task.attachments || [], projectId, source?.projectId)
      }, { projectId, system: true, share: false });
      if (sharedKey) sending = syncProjectBootstrapToSharedSpace(projectId, sharedKey, [...created.events, event]);
      if (archiveSource) await nexusApi.tasks.archive(taskRef, { system: true, changes: { convertedProjectId: projectId, convertedAt: Date.now() } });
    });
    await taskSheetRuntime.close();
    await showProjectDetail(projectId);
    window.TaskMDAUI.showUndo('Tâche convertie en projet', {
      undo: async () => {
        await sending;
        await undoTaskConversion(projectId, taskRef, archiveSource ? task : null);
      }
    });
  } catch (error) {
    console.error('Task convert to project failed:', error);
    showToast('❌ Conversion impossible');
  }
}

/** Ce que l'événement garde de la tâche en « Précisions » : description, sous-tâches et responsables. */
function describeTaskForEvent(task, state) {
  const people = getTaskAssigneeName(task, state);
  return [
    getProjectDescriptionPlainText(task.descriptionHtml || task.description || '').trim(),
    normalizeTaskSubtasks(task).map(({ text, done }) => `${done ? '☑' : '☐'} ${text}`).join('\n'),
    people && `Avec : ${people}`
  ].filter(Boolean).join('\n\n');
}

async function askTaskToEvent(taskRef) {
  const resolved = await findTaskToConvert(taskRef);
  if (!resolved) return undefined;
  const { task, state } = resolved;
  const period = getTaskCalendarPeriod(task);
  const lost = [task.attachments?.length && 'les fichiers joints', task.recurring?.enabled && 'la répétition'].filter(Boolean);
  const answer = await window.TaskMDAUI.ask({
    title: 'Convertir la tâche en événement',
    text: [
      `Tâche : ${task.title} (${state?.project.name || 'hors projet'})`,
      state && 'Un événement n’appartient à aucun projet : vous serez seul à le voir, sauf si vous le montrez à toute l’équipe.',
      lost.length && `Ne suivent pas : ${lost.join(' et ')}.`
    ].filter(Boolean).join('\n'),
    fields: [
      { name: 'startDate', label: period ? 'Premier jour' : 'Date', type: 'date', value: period?.start || taskDueDateKey(task), required: true },
      ...(period ? [{ name: 'endDate', label: 'Dernier jour', type: 'date', value: period.end, required: true }] : []),
      { name: 'startTime', label: 'De (facultatif)', type: 'time' },
      { name: 'endTime', label: 'À (facultatif)', type: 'time' },
      { name: 'source', label: 'Que devient la tâche ?', type: 'select', value: 'archive', options: [{ value: 'archive', label: 'L’archiver' }, { value: 'remove', label: 'La supprimer' }, { value: 'keep', label: 'La garder' }] },
      { name: 'isShared', label: 'Montrer à toute l’équipe', type: 'checkbox', value: !state && task.sharingMode === 'shared' }
    ],
    validate: ({ startDate, endDate = startDate, startTime, endTime }) => {
      if (endDate < startDate) return 'Le dernier jour doit suivre le premier';
      return startTime && endTime && endDate === startDate && endTime <= startTime ? 'L’heure de fin doit suivre l’heure de début' : '';
    },
    confirmLabel: 'Convertir'
  });
  if (!answer) return undefined;
  await taskSheetRuntime.close(); // termine ses enregistrements : l'événement reprend le dernier texte écrit
  return convertTaskToEvent(taskRef, answer);
}

/** Crée l'événement, puis archive, supprime ou garde la tâche. « Annuler » défait les deux. */
async function convertTaskToEvent(taskRef, { source, isShared, startDate, endDate = startDate, startTime, endTime }) {
  const resolved = await resolveGlobalTaskFromRef(taskRef);
  if (!resolved?.task) return showToast('Tâche introuvable');
  const { task, state } = resolved;
  const created = await nexusApi.calendar.create({
    title: task.title, date: startDate, startDate, endDate, startTime, endTime, theme: task.theme || 'General',
    notes: describeTaskForEvent(task, state), sharingMode: isShared ? 'shared' : 'private'
  });
  if (!created.ok) return undefined;
  const { id } = created.calendarItem;
  const handled = source === 'keep' ? null : await (source === 'remove' ? nexusApi.tasks.removeLater(taskRef) : nexusApi.tasks.archive(taskRef));
  window.TaskMDAUI.showUndo('Tâche convertie en événement', {
    undo: async () => {
      await nexusApi.calendar.remove(id);
      if (handled?.ok) await handled.undo();
      await refreshTaskViews(resolved);
    },
    commit: handled?.commit
  });
  await refreshTaskViews(resolved);
  return itemsRuntime.openEvent(id);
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

const renderGlobalTasks = () => listsRuntime.render('tasks');
const renderGlobalCalendar = () => listsRuntime.render('calendar');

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
  if (isProjectDisplayed(projectId)) void projectMembersDomainRuntime.renderProjectMembers(currentProjectState);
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
  if (isGlobalViewActive('calendar')) void renderGlobalCalendar();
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

const markGlobalTaskDone = (taskRef) => setGlobalTaskStatus(taskRef, 'termine');

// --- Actions d'une tâche ---------------------------------------------------------------------------------------------------

/** Crée la tâche préparée dans la fiche ; renvoie le résultat de NexusAPI, ou `null` si la création est refusée. */
async function createTaskFromDraft(draft, projectId) {
  const { linkedDocIds, groupChoice, workflowTaskId, attachments, sharingMode, ...fields } = draft;
  const state = projectId ? await getProjectState(projectId) : null;
  if (projectId && !canCreateTaskInProject(state)) {
    showToast('Action non autorisée');
    return null;
  }
  fields.theme = normalizeTaskThemeValue(fields.theme);
  const saved = await runWithLoading(async () => {
    if (groupChoice) {
      const joined = await joinTaskGroup(projectId, groupChoice);
      if (!joined) return null;
      Object.assign(fields, joined);
    }
    try {
      fields.attachments = await storeTaskFiles(attachments, { projectId, theme: fields.theme });
    } catch (error) {
      showToast(`Fichier non joint : ${error.message}`);
      return null;
    }
    return projectId ? nexusApi.tasks.create(fields, { projectId }) : nexusApi.tasks.create({ ...fields, sharingMode, archivedAt: null });
  });
  if (!saved?.ok) return null;
  const { task } = saved;
  if (projectId) {
    for (const docId of linkedDocIds) {
      const { linkedTaskIds = [] } = state.documents.find((doc) => doc.docId === docId) || {};
      await linkTaskDocument(projectId, docId, [...linkedTaskIds, task.taskId]);
    }
    return saved;
  }
  if (workflowTaskId) await linkWorkflowTask(task, workflowTaskId);
  await announceStandaloneTask(saved);
  if (sharingMode === 'shared' && getSharedFolderName() === null) showToast('L’équipe la verra dès qu’un dossier partagé sera relié');
  return saved;
}

/** Annonce la tâche dans le Fil d'info ; une tâche privée n'est annoncée que sur ce poste. */
async function announceStandaloneTask({ task, ref }) {
  const share = getSharedFolderName() !== null && task.sharingMode === 'shared';
  await nexusApi.posts.saveRecord({
    postId: `auto-standalone-task-${task.id}`,
    authorUserId: currentUser.userId,
    authorName: currentUser.name || fallbackDirectoryName(currentUser.userId),
    content: `Nouvelle tâche créée: ${task.title}\nProjet: Hors projet`,
    mentions: [],
    refs: [{ type: 'task', id: ref, label: `${task.title} • Hors projet` }],
    createdAt: task.createdAt,
    source: share ? 'shared' : 'local',
    isAuto: true,
    autoKind: 'task-created',
    sourceEventId: `standalone:${task.id}`
  }, { share });
  if (isGlobalViewActive('feed')) await renderGlobalFeed();
}

/** Propose d'annuler une action réussie sur une tâche du projet affiché, puis met les vues à jour. Renvoie `false` si elle est refusée. */
async function finishTaskAction(result, message) {
  if (!result.ok || result.unchanged) return result.ok;
  offerTaskUndo(message, result);
  await refreshTaskViews(result);
  return true;
}

async function setProjectTaskStatus(taskId, status) {
  const updated = await nexusApi.tasks.setStatus({ projectId: currentProjectId, taskId }, status);
  const { recurringRolloverApplied, nextDueDate } = updated.transition || {};
  if (recurringRolloverApplied && nextDueDate) return finishTaskAction(updated, `🔁 Tâche récurrente replanifiée au ${formatDate(nextDueDate)}`);
  return finishTaskAction(updated, status === 'termine' ? '✅ Tâche marquée comme réalisée' : '✅ Statut mis à jour');
}

const deleteTask = async (taskId) => finishTaskAction(await nexusApi.tasks.removeLater({ projectId: currentProjectId, taskId }), '✅ Tâche supprimée');
const archiveTask = async (taskId) => finishTaskAction(await nexusApi.tasks.archive({ projectId: currentProjectId, taskId }), '✅ Tâche archivée');

async function removeAttachment(taskId, attachmentIndex) {
  const projectId = currentProjectId;
  const state = await getProjectState(projectId);
  const task = state?.tasks?.find((item) => item.taskId === taskId);
  if (!task?.attachments?.[attachmentIndex]) return;
  if (!canEditTaskInProject(task, state)) {
    showToast('Action non autorisée');
    return;
  }
  const saved = await nexusApi.tasks.update({ projectId, taskId }, { attachments: task.attachments.filter((file, index) => index !== attachmentIndex) });
  if (!saved.ok) return;
  showToast('Document supprimé');
  await showProjectDetail(projectId);
}
