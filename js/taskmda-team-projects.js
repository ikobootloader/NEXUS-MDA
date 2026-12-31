/**
 * Projets : vues, membres, courriels et thématiques.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

/** `activity` ouvre le journal sur l'aperçu, `archives` les tâches archivées sous les tâches. */
function setProjectView(requested) {
  const view = resolveProjectView({ activity: 'overview', archives: 'tasks' }[requested] || requested);
  const changed = view !== activeProjectView;
  activeProjectView = view;
  if (changed && view === requested && PROJECT_TASK_VIEWS.includes(view)) localStorage.setItem(PROJECT_TASK_PRESENTATION_STORAGE_KEY, view);
  setActiveSidebarNav('projects');
  projectScreenRuntime.showView(view);
  applyLiveSearchFilter();
  if (requested === 'archives') projectScreenRuntime.openArchives();
  if (requested === 'activity') {
    if (isProjectViewAllowed('activity')) projectScreenRuntime.openJournal();
    else showToast('Action non autorisée');
  }
}

async function getProjectMembersResolved(state) {
  const [directory, users] = await Promise.all([getAllDecrypted('directoryUsers', 'userId'), getAllDecrypted('users', 'userId')]);
  const names = new Map([...directory, ...users].map(({ userId, name }) => [userId, name]));
  return nexusApi.applyPendingMembers(state?.project?.projectId, state?.members || [])
    .map((member) => ({ ...member, displayNameResolved: names.get(member.userId) || member.displayName || fallbackDirectoryName(member.userId) }));
}

const isValidEmailAddress = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());

/** « Nom », « adresse » ou « Nom <adresse> ». */
function parseAssigneeToken(rawToken) {
  const token = String(rawToken || '').trim();
  if (!token) return null;
  const [, name, address] = /^(.*?)<([^<>]+)>$/.exec(token) || [null, '', token];
  const email = isValidEmailAddress(address) ? address.trim().toLowerCase() : '';
  return { name: (email && name.trim()) || (email && address !== token ? email : token), email };
}

/** Tiers déjà cités dans des tâches, une fois chacun. */
function collectThirdPartyNames(tasks) {
  const names = new Map();
  tasks.forEach(({ thirdPartyName }) => {
    const name = String(thirdPartyName || '').trim();
    const key = normalizeSearch(name).trim();
    if (name && !names.has(key)) names.set(key, name);
  });
  return [...names.values()].sort((a, b) => a.localeCompare(b, 'fr'));
}

/** Adresses des membres et des personnes invitées ; celles des responsables de `task`, ou de toutes les tâches si demandé. `state` vide : tâche hors projet. */
async function collectProjectRecipientEmails(state, { task = null, includeProjectAssignees = false } = {}) {
  const known = new Map([...await getAllDecrypted('directoryUsers', 'userId'), ...await getAllDecrypted('users', 'userId')]
    .filter(({ email }) => email).map(({ userId, email }) => [userId, email]));
  const tasks = task ? [task] : (includeProjectAssignees && state?.tasks) || [];
  const people = [...(state?.members || []), ...tasks.flatMap((item) => getTaskAssigneeEntries(item, state))];
  const emails = [
    ...(state?.invites || []).filter(({ status }) => status !== 'declined').map(({ email }) => email),
    ...people.flatMap(({ email, userId, name }) => [email, known.get(userId), parseAssigneeToken(name || '')?.email])
  ].map((email) => String(email || '').trim().toLowerCase());
  return [...new Set(emails.filter(isValidEmailAddress))];
}

/** Sans accent ni signe rare : des messageries Windows lisent mal ceux d'une adresse `mailto:`. */
const normalizeMailText = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\u2026/g, '...');

function openMailto({ to = [], bcc = [], subject = '', body = '' }) {
  const fields = { ...(bcc.length && { bcc: bcc.join(',') }), subject: normalizeMailText(subject), body: normalizeMailText(body) };
  window.location.href = `mailto:${encodeURIComponent(to.join(','))}?${Object.entries(fields).map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('&')}`;
}

async function sendCollaborativeAttachEmail() {
  const state = await getProjectState(currentProjectId, { ignoreAccessCheck: true });
  if (!state?.project) return;
  const { name, sharingMode, createdBy, createdByName, joinPassphrase } = state.project;
  const isShared = normalizeSharingMode(sharingMode, 'private') === 'shared';
  const recipients = isShared ? await collectProjectRecipientEmails(state) : [];
  const includePassphrase = document.getElementById('project-attach-email-include-passphrase').checked;
  const passphrase = String((await getDecrypted('sharedKeys', currentProjectId, 'projectId'))?.passphrase || joinPassphrase || '').trim();
  const hasInvitations = ['ready', 'locked'].includes(teamExchange.getState());
  const problem = (!isShared && 'Ce projet n\'est pas en mode collaboratif')
    || (!recipients.length && 'Aucun destinataire email trouvé')
    || (includePassphrase && !passphrase && 'Ce projet n’a pas de phrase secrète : ses membres reçoivent une invitation dans l’application')
    || (!hasInvitations && !passphrase && 'L’administrateur doit d’abord choisir un mot de passe d’équipe (Réglages › Dossier partagé)');
  if (problem) {
    showToast(problem);
    return;
  }
  const body = [
    'Bonjour,',
    '',
    `Vous pouvez rejoindre le projet partagé "${name || 'Projet'}".`,
    `Créé par : ${resolveKnownUserIdentity(createdBy, createdByName).name}`,
    '',
    ...(hasInvitations ? ['Ouvrez NEXUS MDA et reliez le dossier partagé : une invitation s\'affiche en haut de l\'écran, cliquez sur « Rejoindre ».', ''] : []),
    ...(passphrase ? [
      'Avec la phrase secrète : ouvrez Réglages › Dossier partagé, cliquez sur « Saisir une phrase secrète » et saisissez la phrase du projet.',
      includePassphrase ? `Phrase secrète : ${passphrase}` : 'Phrase secrète : envoyée séparément.',
      ''
    ] : []),
    'Cordialement,',
    currentUser.name || 'Équipe projet'
  ].join('\n');
  openMailto({ bcc: recipients, subject: `[NEXUS MDA] Rattachement projet collaboratif: ${name || currentProjectId}`, body });
  showToast(`Email préparé (${recipients.length} destinataire(s) en BCC)`);
}

// Boutons des cartes de l'équipe d'un projet.
['sendInvitationEmail', 'updateInviteStatus', 'selectProjectGroup', 'deleteProjectGroup', 'removeProjectTheme', 'removeProjectMember', 'inviteProjectMember', 'setProjectMemberRole']
  .forEach((name) => { window[name] = (...values) => projectMembersDomainRuntime[name](...values); });

/** Thématiques sans vide ni doublon (casse et accents ignorés), par ordre alphabétique. */
function uniqueThemeNames(themes) {
  const names = new Map();
  (themes || []).map((theme) => String(theme || '').trim()).forEach((name) => {
    const key = normalizeCatalogKey(name);
    if (key && !names.has(key)) names.set(key, name);
  });
  return [...names.values()].sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }));
}

const extractThemeTokens = (value) => String(value || '').split(/[;\n,|]+/).map((name) => name.trim()).filter(Boolean);
const normalizeTaskThemeValue = (value) => uniqueThemeNames(extractThemeTokens(value)).join('; ') || 'General';

/** Ouvre la fiche d'une nouvelle tâche, dans un projet ou hors projet ; `prefill` : valeurs proposées. */
function composeTask(prefill = {}, projectId = null) {
  void taskSheetRuntime.compose(prefill, projectId);
}

/** Listes proposées dans la fiche de tâche ; `includeProjects` charge aussi les destinations accessibles. */
async function loadTaskChoices(state, includeProjects) {
  const [{ people: teammates, themes }, software, tasks, projects, known] = await Promise.all([
    loadQuickEntryContext(state), siRuntime.listNames(), getGlobalTasksList(), includeProjects || !state ? getAllProjectStates() : [], listPeopleToChoose()
  ]);
  const choiceOf = new Map(known.map(({ userId, choice }) => [userId, choice]));
  const people = (await distinguishPeople(teammates)).map((person) => ({ ...person, choice: choiceOf.get(person.userId) || person.choice }));
  const roles = new Map((state?.members || []).map((member) => [member.userId, getProjectRoleLabel(member.role)]));
  const describe = (person) => {
    if (person.agentId) return 'Agent';
    return roles.get(person.userId) || 'Vous';
  };
  const named = new Set(people.map((person) => normalizeSearch(person.name)));
  const present = new Set(people.map((person) => person.userId));
  // Un homonyme d'un membre reste proposé : ce n'est pas la même personne.
  const colleagues = known.filter(({ userId, name, choice }) => !present.has(userId) && (choice !== name || !named.has(normalizeSearch(name))));
  const projectGroups = state?.groups || [];
  const groupKeys = new Set(projectGroups.map((group) => normalizeCatalogKey(group.name)));
  const lots = (state?.features || []).filter((feature) => feature.status !== 'archived');
  const lotsOf = (epicId) => lots.filter((feature) => (feature.epicId || '') === epicId).map((feature) => [feature.featureId, feature.name || 'Lot']);
  const epics = state?.epics || [];
  const orphans = lots.filter((feature) => !epics.some((epic) => epic.epicId === feature.epicId)).map((feature) => [feature.featureId, feature.name || 'Lot']);
  return {
    people: [
      ...people.map((person) => ({ ...person, label: describe(person) })),
      ...colleagues.map(({ userId, name, choice }) => ({ userId, name, choice, label: 'Collègue' }))
    ],
    groups: state ? [
      ...projectGroups.map((group) => ({ value: group.groupId, name: group.name })),
      ...groupCatalog.filter((group) => group.groupKey && group.name && !groupKeys.has(group.groupKey)).map((group) => ({ value: `global:${group.groupKey}`, name: group.name }))
    ] : [],
    themes: Array.from(new Map(themes.map((theme) => [normalizeSearch(theme), theme])).values()),
    lots: [{ name: '', lots: orphans }, ...epics.map((epic) => ({ name: epic.name, lots: lotsOf(epic.epicId) }))].filter((entry) => entry.lots.length),
    software,
    thirdParties: collectThirdPartyNames(tasks),
    projects: projects.filter(canCreateTaskInProject).map(({ project }) => [project.projectId, project.name])
  };
}

/** Thématiques et personnes reconnues par la saisie en une ligne : les mêmes que dans la fiche. */
async function loadQuickEntryContext(state) {
  const users = state
    ? (await getProjectMembersResolved(state)).map((member) => ({ userId: member.userId, name: member.displayNameResolved }))
    : [{ userId: currentUser.userId, name: currentUser.name }];
  const known = new Set(users.flatMap((user) => [user.userId, normalizeSearch(user.name)]));
  const agents = (await getAllDecrypted('workflowAgents', 'id'))
    .map((agent) => ({
      agentId: agent.id,
      userId: String(agent.metadata?.userId || '').trim() || null,
      name: String(agent.displayName || agent.title || '').trim()
    }))
    .filter((agent) => agent.name && !known.has(agent.userId) && !known.has(normalizeSearch(agent.name)));
  const themes = (state?.themes || []).concat((globalThemeCatalog || []).map((theme) => String(theme?.name || '').trim()).filter(Boolean));
  return { state, themes, people: users.concat(agents) };
}

async function createQuickTask(entry, { state }) {
  const assignees = entry.assignees.length ? entry.assignees : [{ userId: currentUser.userId, name: currentUser.name }];
  const created = await nexusApi.tasks.create({
    title: entry.title,
    assignee: assignees[0].name,
    assigneeUserId: assignees[0].userId || null,
    assignees,
    description: '',
    descriptionHtml: '',
    requestDate: toYmd(new Date()),
    dueDate: entry.dueDate,
    deadlineMode: 'date',
    deadlineDate: entry.dueDate,
    urgency: entry.urgency || 'medium',
    theme: normalizeTaskThemeValue(entry.theme || state?.themes?.[0] || ''),
    subtasks: [],
    attachments: [],
    ...(state ? {} : { sharingMode: 'private' })
  }, { projectId: state?.project.projectId });
  if (!created.ok) return false;
  offerTaskUndo('✅ Tâche créée', { undo: () => nexusApi.tasks.remove(created.ref) });
  await refreshTaskViews(created);
  return true;
}

function initQuickEntryBars() {
  document.querySelectorAll('[data-quick-entry]').forEach((container) => {
    const inProject = container.dataset.quickEntry === 'project';
    window.TaskMDAQuickEntry.mountBar(container, {
      loadContext: () => loadQuickEntryContext(inProject ? currentProjectState : null),
      create: createQuickTask,
      openForm: (entry) => composeTask(entry, inProject ? currentProjectId : null)
    });
  });
}

function renderProjectDescription(descriptionText = '') {
  const descEl = document.getElementById('project-description-display');
  descEl.innerHTML = sanitizeRichTextHtmlPreserve(descriptionText || '');
  const isEmpty = !descEl.textContent.trim() && !descEl.querySelector('img, iframe, video, embed, object');
  descEl.classList.toggle('project-description-empty', isEmpty);
  if (isEmpty) descEl.textContent = currentProjectInlineCanEdit ? 'Cliquez pour décrire le projet.' : 'Aucune description.';
}

/** Titre ou description d'un projet : se modifie d'un clic, si la personne en a le droit. */
function refreshProjectInlineDisplay(field, value) {
  if (field === 'title') document.getElementById('project-title').textContent = String(value || '').trim() || 'Projet';
  else renderProjectDescription(value);
  const element = document.getElementById(field === 'title' ? 'project-title' : 'project-description-display');
  element.dataset.inlineProjectField = field;
  element.classList.toggle('task-detail-inline-editable', currentProjectInlineCanEdit);
  Object.entries({ title: 'Cliquer pour modifier', tabindex: '0', role: 'button' }).forEach(([name, text]) => {
    if (currentProjectInlineCanEdit) element.setAttribute(name, text);
    else element.removeAttribute(name);
  });
}

async function persistProjectInlineField(projectId, field, value) {
  const changes = field === 'title' ? { name: value.trim() } : { description: sanitizeRichTextHtmlPreserve(value) };
  const saved = await nexusApi.projects.update(projectId, changes);
  if (!saved.ok) throw new Error(saved.message);
  if (currentProjectState?.project.projectId === projectId) currentProjectState = { ...currentProjectState, project: { ...currentProjectState.project, ...changes } };
}
