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

async function getDirectoryUsersMap() {
  const directoryUsers = await getAllDecrypted('directoryUsers', 'userId');
  return new Map((directoryUsers || []).map(u => [u.userId, u]));
}

async function getProjectMembersResolved(state) {
  const directoryMap = await getDirectoryUsersMap();
  const users = await getAllDecrypted('users', 'userId');
  const usersMap = new Map((users || []).map(u => [u.userId, u]));
  return nexusApi.applyPendingMembers(state?.project?.projectId, state?.members || []).map(member => {
    const known = usersMap.get(member.userId) || directoryMap.get(member.userId);
    return {
      ...member,
      displayNameResolved: known?.name || member.displayName || fallbackDirectoryName(member.userId)
    };
  });
}

function isValidEmailAddress(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}

function parseAssigneeToken(rawToken) {
  const token = String(rawToken || '').trim();
  if (!token) return null;
  const bracketMatch = token.match(/^(.*?)<([^<>]+)>$/);
  if (bracketMatch) {
    const name = String(bracketMatch[1] || '').trim();
    const email = String(bracketMatch[2] || '').trim().toLowerCase();
    if (isValidEmailAddress(email)) {
      return {
        name: name || email,
        email
      };
    }
  }
  if (isValidEmailAddress(token)) {
    return { name: token, email: token.toLowerCase() };
  }
  return { name: token, email: '' };
}

/**
 * Suggestions du champ "Tiers": noms déjà utilisés dans les tâches (projets + hors projet).
 */
function collectThirdPartyNames(tasks) {
  const byKey = new Map();
  (tasks || []).forEach((task) => {
    const name = String(task?.thirdPartyName || '').trim();
    const key = normalizeSearch(name).trim();
    if (name && !byKey.has(key)) byKey.set(key, name);
  });
  return Array.from(byKey.values()).sort((a, b) => a.localeCompare(b, 'fr'));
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

function normalizeMailText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\u2026/g, '...');
}

function openMailto({ to = [], bcc = [], subject = '', body = '' }) {
  const normalizeCsv = (value) => (Array.isArray(value) ? value.join(',') : String(value || ''));
  const toValue = normalizeCsv(to);
  const bccValue = normalizeCsv(bcc);
  // Outlook/clients Windows can misread UTF-8 percent-encoding in mailto.
  // We normalize to ASCII-safe text to avoid mojibake in generated drafts.
  const safeSubject = normalizeMailText(subject);
  const safeBody = normalizeMailText(body);
  const queryParts = [];
  if (bccValue) queryParts.push(`bcc=${encodeURIComponent(bccValue)}`);
  queryParts.push(`subject=${encodeURIComponent(safeSubject)}`);
  queryParts.push(`body=${encodeURIComponent(safeBody)}`);
  const mailto = `mailto:${encodeURIComponent(toValue)}?${queryParts.join('&')}`;
  window.location.href = mailto;
}

async function sendCollaborativeAttachEmail() {
  if (!currentProjectId) return;
  const state = await getProjectState(currentProjectId, { ignoreAccessCheck: true });
  if (!state?.project) {
    showToast('Projet introuvable');
    return;
  }
  if (normalizeSharingMode(state.project.sharingMode, 'private') !== 'shared') {
    showToast('Ce projet n\'est pas en mode collaboratif');
    return;
  }
  const recipients = await collectProjectRecipientEmails(state);
  if (!recipients.length) {
    showToast('Aucun destinataire email trouvé');
    return;
  }
  const includePassphrase = !!document.getElementById('project-attach-email-include-passphrase')?.checked;
  const sharedKeyData = await getDecrypted('sharedKeys', currentProjectId, 'projectId');
  const passphrase = String(sharedKeyData?.passphrase || state.project?.joinPassphrase || '').trim();
  const creatorIdentity = resolveKnownUserIdentity(
    String(state.project?.createdBy || ''),
    String(state.project?.createdByName || fallbackDirectoryName(state.project?.createdBy || ''))
  );
  const creatorName = String(creatorIdentity?.name || state.project?.createdByName || fallbackDirectoryName(state.project?.createdBy || '') || 'Utilisateur').trim();
  const subject = `[NEXUS MDA] Rattachement projet collaboratif: ${state.project?.name || currentProjectId}`;
  if (includePassphrase && !passphrase) {
    showToast('Ce projet n’a pas de phrase secrète : ses membres reçoivent une invitation dans l’application');
    return;
  }
  const hasInvitations = ['ready', 'locked'].includes(teamExchange.getState());
  if (!hasInvitations && !passphrase) {
    showToast('L’administrateur doit d’abord choisir un mot de passe d’équipe (Réglages › Dossier partagé)');
    return;
  }
  const bodyLines = [
    'Bonjour,',
    '',
    `Vous pouvez rejoindre le projet partagé "${state.project?.name || 'Projet'}".`,
    `Créé par : ${creatorName}`,
    ''
  ];
  if (hasInvitations) {
    bodyLines.push('Ouvrez NEXUS MDA et reliez le dossier partagé : une invitation s\'affiche en haut de l\'écran, cliquez sur « Rejoindre ».', '');
  }
  if (passphrase) {
    bodyLines.push(
      'Avec la phrase secrète : ouvrez Réglages › Dossier partagé, cliquez sur « Saisir une phrase secrète » et saisissez la phrase du projet.',
      includePassphrase ? `Phrase secrète : ${passphrase}` : 'Phrase secrète : envoyée séparément.',
      ''
    );
  }
  bodyLines.push('Cordialement,', String(currentUser?.name || 'Équipe projet'));
  openMailto({ to: '', bcc: recipients, subject, body: bodyLines.join('\n') });
  showToast(`Email préparé (${recipients.length} destinataire(s) en BCC)`);
}

window.sendInvitationEmail = async (inviteId) => {
  await projectMembersDomainRuntime?.sendInvitationEmail?.(inviteId);
};
window.updateInviteStatus = async (inviteId, status) => {
  await projectMembersDomainRuntime?.updateInviteStatus?.(inviteId, status);
};
window.selectProjectGroup = (groupId) => {
  projectMembersDomainRuntime?.selectProjectGroup?.(groupId);
};
window.deleteProjectGroup = async (groupId) => {
  await projectMembersDomainRuntime?.deleteProjectGroup?.(groupId);
};
window.removeProjectTheme = async (theme) => {
  await projectMembersDomainRuntime?.removeProjectTheme?.(theme);
};

function uniqueThemeNames(rawThemes) {
  const seen = new Set();
  const out = [];
  (rawThemes || []).forEach((item) => {
    const name = String(item || '').trim();
    if (!name) return;
    const key = normalizeCatalogKey(name);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(name);
  });
  return out.sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }));
}

function extractThemeTokens(rawValue) {
  return String(rawValue || '')
    .split(/[;\n,|]+/g)
    .map((value) => String(value || '').trim())
    .filter(Boolean);
}

function normalizeTaskThemeValue(rawValue, fallback = 'General') {
  const tokens = uniqueThemeNames(extractThemeTokens(rawValue));
  if (!tokens.length) return String(fallback || 'General').trim() || 'General';
  return tokens.join('; ');
}

window.removeProjectMember = async (userId) => {
  await projectMembersDomainRuntime?.removeProjectMember?.(userId);
};
window.inviteProjectMember = async (userId) => {
  await projectMembersDomainRuntime?.inviteProjectMember?.(userId);
};
window.setProjectMemberRole = async (userId, role) => {
  await projectMembersDomainRuntime?.setProjectMemberRole?.(userId, role);
};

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

function decorateProjectInlineEditableElement(el, field) {
  if (!el) return;
  el.dataset.inlineProjectField = field;
  el.classList.toggle('task-detail-inline-editable', !!currentProjectInlineCanEdit);
  if (currentProjectInlineCanEdit) {
    el.setAttribute('title', 'Cliquer pour modifier');
    el.setAttribute('tabindex', '0');
    el.setAttribute('role', 'button');
  } else {
    el.removeAttribute('title');
    el.removeAttribute('tabindex');
    el.removeAttribute('role');
  }
}

function refreshProjectInlineDisplay(field, value) {
  if (field === 'title') {
    const titleEl = document.getElementById('project-title');
    if (titleEl) {
      titleEl.textContent = String(value || '').trim() || 'Projet';
      decorateProjectInlineEditableElement(titleEl, 'title');
    }
    return;
  }
  if (field === 'description') {
    renderProjectDescription(value || '');
    const descEl = document.getElementById('project-description-display');
    decorateProjectInlineEditableElement(descEl, 'description');
  }
}

async function persistProjectInlineField(projectId, field, value) {
  const changes = field === 'title' ? { name: value.trim() } : { description: sanitizeRichTextHtmlPreserve(value) };
  const saved = await nexusApi.projects.update(projectId, changes);
  if (!saved.ok) throw new Error(saved.message);
  if (currentProjectState?.project.projectId === projectId) currentProjectState = { ...currentProjectState, project: { ...currentProjectState.project, ...changes } };
}
