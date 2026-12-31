/**
 * Accueil : ma journée, projets, échanges et actualités.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

/** Une tâche sans responsable revient à son auteur ; hors projet, elle est propre à ce poste. */
function isMyTask(task, state) {
  return isCurrentUserAssignedToTask(task, state)
    || (!getTaskAssigneeEntries(task, state).length && (!state || task.createdBy === currentUser.userId));
}

/** Rendez-vous et informations du jour, par heure ; sans heure pour une période commencée avant. */
async function listHomeAgenda() {
  const today = toYmd(new Date());
  const [events, { tasks, stateByProjectId }] = await Promise.all([nexusApi.calendar.list(), listCurrentTasks()]);
  const entries = events
    .filter((item) => !item.archivedAt && getCalendarItemStartDate(item) <= today && getCalendarItemEndDate(item) >= today)
    .map((item) => ({
      id: item.id,
      title: item.title || 'Information',
      time: getCalendarItemStartDate(item) === today ? getCalendarItemStartTime(item) : '',
      kind: 'event'
    }));
  const recurringTasks = tasks.filter((task) => task.recurring?.enabled && !task.archivedAt && !['termine', 'suspendu'].includes(normalizeTaskStatusValue(task.status))
    && taskDueDateKey(task) === today && isMyTask(task, stateByProjectId.get(task.sourceProjectId)))
    .map((task) => ({ id: buildGlobalTaskRef(task), title: task.title || 'Tâche', time: '', kind: 'task', recurring: true }));
  return [...entries, ...recurringTasks].sort((a, b) => Number(a.kind === 'task') - Number(b.kind === 'task') || a.time.localeCompare(b.time));
}

/** Dernier message reçu dans les trois conversations les plus récentes, et dernier post écrit du fil d'info. */
async function listHomeExchanges() {
  const [loaded, posts] = await Promise.all([messengerRuntime.loadConversations(homePeople), homePosts]);
  showUnreadCount(messengerRuntime.countUnread(loaded));
  const newestFirst = (a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0);
  const conversations = loaded.filter(({ lastReceived }) => lastReceived).sort((a, b) => b.lastReceived.at - a.lastReceived.at).slice(0, 3).map(({ id, kind, name, unread, lastReceived }) => ({
    channelId: id,
    name: kind === 'person' ? name : `${lastReceived.author}, ${name}`,
    text: lastReceived.text || 'Pièce jointe',
    avatar: renderParticipantsStack([{ userId: lastReceived.authorId, name: lastReceived.author }], 1),
    unread: unread > 0
  }));
  const [post] = posts.filter(isManualUserWrittenGlobalFeedPost).sort(newestFirst);
  const title = post && (post.title || stripMentionMarkupForDashboard(getProjectDescriptionPlainText(post.content)));
  return { conversations, post: post ? { postId: post.postId, title } : null };
}

/** Cinq projets : l'épinglé, puis les plus récents. */
async function listHomeProjects() {
  const [{ stateByProjectId }] = await Promise.all([nexusApi.tasks.list(), loadHomePinnedProjectId()]);
  const recent = [...stateByProjectId.values()]
    .filter(({ project }) => !getProjectArchiveDate(project))
    .sort((a, b) => Number(b.project.createdAt || 0) - Number(a.project.createdAt || 0));
  return orderProjectsWithPinnedFirst(recent, homePinnedProjectId).slice(0, 5).map((state) => {
    const { project } = state;
    const deadline = formatProjectDeadline(project);
    return {
      projectId: state.projectId,
      name: project.name,
      pinned: state.projectId === homePinnedProjectId,
      progress: getProjectProgressPercent(state, project.status),
      deadline: deadline === 'Non définie' ? '' : deadline,
      team: renderParticipantsStack((state.members || []).map((member) => ({ userId: member.userId, name: member.displayName })), 3)
    };
  });
}
let homePeople = [];

async function refreshHome() {
  if (!isHomeVisible()) return;
  try {
    homePeople = await listPeopleToChoose();
    homePosts = nexusApi.posts.list();
    await Promise.all([home.render(), renderDashboardQuickLinks(), news.render()]);
  } catch (error) {
    console.error('Error refreshing home:', error);
  }
}

let homeRefreshTimer = null;

/** Après une écriture : regroupe les changements rapprochés, puis met à jour l'accueil, la messagerie ou, ailleurs, les messages non lus du menu. */
function scheduleHomeRefresh() {
  clearTimeout(homeRefreshTimer);
  homeRefreshTimer = setTimeout(async () => {
    if (!window.TaskMDACrypto.isUnlocked() || !dbInstance) return;
    if (isHomeVisible()) await refreshHome();
    else if (isGlobalViewActive('messages')) await renderGlobalMessages();
    else showUnreadCount(messengerRuntime.countUnread(await messengerRuntime.loadConversations()));
  }, 200);
}

function isHomeVisible() {
  return !document.getElementById('home').classList.contains('hidden');
}

function isAutoGlobalFeedPost(post) {
  return Boolean(post?.isAuto || post?.sourceEventId);
}

function isManualUserWrittenGlobalFeedPost(post) {
  if (!post || post.deletedAt) return false;
  if (isAutoGlobalFeedPost(post)) return false;
  const content = stripMentionMarkupForDashboard(getProjectDescriptionPlainText(post.content || ''));
  const title = String(post.title || '').trim();
  return content.length > 0 || title.length > 0;
}

function stripMentionMarkupForDashboard(value) {
  const text = String(value || '');
  return text
    .replace(/@\[(.*?)\]/g, (_, name) => String(name || '').trim())
    .replace(/(?<![\w.-])@([a-z0-9][a-z0-9._-]{1,63})/gi, '$1') // pas l'arobase d'une adresse
    .replace(/\s{2,}/g, ' ')
    .trim();
}

const FEED_SUMMARY_MAX_WORDS = 300;

function computeGlobalFeedPostAutoSummary(post) {
  const text = getProjectDescriptionPlainText(post?.content || '').replace(/\s+/g, ' ').trim();
  const words = text.split(' ');
  return words.length <= FEED_SUMMARY_MAX_WORDS ? text : `${words.slice(0, FEED_SUMMARY_MAX_WORDS).join(' ')}...`;
}

/** Dates des évolutions et des événements liés à des informations ; un élément absent de ce poste n'en a pas. */
async function loadNewsDates(refs) {
  const idsOf = (type) => new Set(refs.filter((ref) => ref.type === type).map(({ id }) => id));
  const [ruleIds, eventIds] = [idsOf('evolution'), idsOf('calendar-info')];
  const rules = [...ruleIds].map((id) => nexusApi.workflow.get('workflowEvolutions', id)); // lues avec les actualités
  const events = eventIds.size ? await nexusApi.calendar.list() : [];
  return new Map([
    ...rules.filter((rule) => rule?.ruleDate).map(({ id, ruleDate, dateKind }) => [id, { type: 'evolution', start: ruleDate, isDue: dateKind === 'due' }]),
    ...events.filter(({ id }) => eventIds.has(id)).map((item) => [item.id, { type: 'calendar-info', start: getCalendarItemStartDate(item), end: getCalendarItemEndDate(item) }])
  ]);
}

/** Mes tâches et les projets dont je suis membre, sous la forme `type:identifiant` des liens d'une information. */
async function loadMyNewsLinks() {
  const { tasks, stateByProjectId } = await listCurrentTasks();
  const aliases = getCurrentUserIdAliases();
  return new Set([
    ...tasks.filter((task) => isMyTask(task, stateByProjectId.get(task.sourceProjectId))).map((task) => `task:${buildGlobalTaskRef(task)}`),
    ...[...stateByProjectId.values()].filter(({ members }) => (members || []).some(({ userId }) => aliases.has(userId))).map(({ projectId }) => `project:${projectId}`)
  ]);
}

const PROJECT_PRIORITY_LABELS = {
  critique: 'Critique',
  haute: 'Haute',
  normale: 'Normale',
  basse: 'Basse'
};
function getProjectPriorityLabel(value) {
  return coreGetProjectPriorityLabel(value, PROJECT_PRIORITY_LABELS);
}

function getProjectDeadlineSortTimestamp(project = {}) {
  const normalized = normalizeTaskOrProjectDeadline(project, project?.deadlineAt || '');
  const dueKey = normalizeCalendarYmd(normalized.dueDate || normalized.date || '');
  if (!dueKey) return Number.POSITIVE_INFINITY;
  const dueDate = parseYmdLocalToDate(dueKey);
  return dueDate ? dueDate.getTime() : Number.POSITIVE_INFINITY;
}

// Projet épinglé en tête de l'accueil (personnel: store `appSettings`, inclus dans l'export JSON).
const HOME_PINNED_PROJECT_SETTING_KEY = 'homePinnedProject';
let homePinnedProjectId = '';

async function loadHomePinnedProjectId() {
  const row = await getDecrypted('appSettings', HOME_PINNED_PROJECT_SETTING_KEY, 'key');
  homePinnedProjectId = String(row?.projectId || '').trim();
  return homePinnedProjectId;
}

function orderProjectsWithPinnedFirst(projects, pinnedProjectId) {
  const list = Array.isArray(projects) ? projects : [];
  const index = pinnedProjectId ? list.findIndex((project) => project?.projectId === pinnedProjectId) : -1;
  if (index <= 0) return list;
  return [list[index], ...list.slice(0, index), ...list.slice(index + 1)];
}

function updateProjectPinHeaderButton(projectId) {
  const btn = document.getElementById('btn-pin-project');
  if (!btn) return;
  const isPinned = !!projectId && projectId === homePinnedProjectId;
  const label = isPinned ? "Désépingler de l'accueil" : "Épingler en tête de l'accueil";
  btn.setAttribute('aria-pressed', isPinned ? 'true' : 'false');
  btn.setAttribute('aria-label', label);
  btn.title = label;
}

async function toggleHomePinnedProject(projectId) {
  const id = String(projectId || '').trim();
  if (!id) return;
  await loadHomePinnedProjectId();
  const next = homePinnedProjectId === id ? '' : id;
  await putEncrypted('appSettings', { key: HOME_PINNED_PROJECT_SETTING_KEY, projectId: next, updatedAt: Date.now() }, 'key');
  homePinnedProjectId = next;
  showToast(next ? "Projet épinglé en tête de l'accueil" : "Projet désépinglé de l'accueil");
  if (currentProjectId) updateProjectPinHeaderButton(currentProjectId);
  if (isProjectsListViewActive()) await renderProjects();
}

async function renderProjects() {
  if (isHomeVisible() || !window.TaskMDACrypto.isUnlocked()) return; // l'accueil a son propre affichage : refreshHome()
  await listsRuntime.render('projects');
}
