/**
 * Projets : vues, membres, courriels et thématiques.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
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

async function collectProjectRecipientEmails(state = currentProjectState, options = {}) {
  const recipients = new Set();
  const includeInvites = options.includeInvites !== false;
  const includeProjectAssignees = options.includeProjectAssignees === true;
  const task = options.task || null;

  if (includeInvites) {
    (state?.invites || []).forEach((inv) => {
      const email = String(inv?.email || '').trim().toLowerCase();
      if (inv?.status === 'declined') return;
      if (isValidEmailAddress(email)) recipients.add(email);
    });
  }

  const users = await getAllDecrypted('users', 'userId');
  const directoryUsers = await getAllDecrypted('directoryUsers', 'userId');
  const emailByUserId = new Map();
  (directoryUsers || []).forEach((user) => {
    const id = String(user?.userId || '').trim();
    const email = String(user?.email || '').trim().toLowerCase();
    if (id && isValidEmailAddress(email)) emailByUserId.set(id, email);
  });
  (users || []).forEach((user) => {
    const id = String(user?.userId || '').trim();
    const email = String(user?.email || '').trim().toLowerCase();
    if (id && isValidEmailAddress(email)) emailByUserId.set(id, email);
  });

  (state?.members || []).forEach((member) => {
    const memberEmail = String(member?.email || '').trim().toLowerCase();
    if (isValidEmailAddress(memberEmail)) recipients.add(memberEmail);
    const mapped = emailByUserId.get(String(member?.userId || '').trim());
    if (mapped) recipients.add(mapped);
  });

  const addAssigneeEmail = (entry) => {
    if (!entry) return;
    const directEmail = String(entry?.email || '').trim().toLowerCase();
    if (isValidEmailAddress(directEmail)) recipients.add(directEmail);
    const mappedById = emailByUserId.get(String(entry?.userId || '').trim());
    if (mappedById) recipients.add(mappedById);
    const parsedFromName = parseAssigneeToken(entry?.name || '');
    if (isValidEmailAddress(parsedFromName?.email || '')) {
      recipients.add(String(parsedFromName.email).toLowerCase());
    }
  };

  if (task) {
    getTaskAssigneeEntries(task, state).forEach(addAssigneeEmail);
  } else if (includeProjectAssignees) {
    (state?.tasks || []).forEach((projectTask) => {
      getTaskAssigneeEntries(projectTask, state).forEach(addAssigneeEmail);
    });
  }

  return Array.from(recipients);
}

function normalizeMailText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\u2026/g, '...');
}

function openMailto({ to = [], cc = [], bcc = [], subject = '', body = '' }) {
  const normalizeCsv = (value) => (Array.isArray(value) ? value.join(',') : String(value || ''));
  const toValue = normalizeCsv(to);
  const ccValue = normalizeCsv(cc);
  const bccValue = normalizeCsv(bcc);
  // Outlook/clients Windows can misread UTF-8 percent-encoding in mailto.
  // We normalize to ASCII-safe text to avoid mojibake in generated drafts.
  const safeSubject = normalizeMailText(subject);
  const safeBody = normalizeMailText(body);
  const queryParts = [];
  if (ccValue) queryParts.push(`cc=${encodeURIComponent(ccValue)}`);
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
  const recipients = await collectProjectRecipientEmails(state, { includeProjectAssignees: false });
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
  void closeOtherSheets(taskSheetRuntime);
  void taskSheetRuntime.compose(prefill, projectId);
}

/** Listes proposées dans la fiche de tâche ; `state` est vide hors projet, `isDraft` ajoute le choix du projet. */
async function loadTaskChoices(state, isDraft) {
  const [{ people, themes }, software, tasks, projects] = await Promise.all([
    loadQuickEntryContext(state), siRuntime.listNames(), getGlobalTasksList(), isDraft ? getAllProjectStates() : [], refreshKnownUsersCache()
  ]);
  const roles = new Map((state?.members || []).map((member) => [member.userId, getProjectRoleLabel(member.role)]));
  const describe = (person) => {
    if (person.agentId) return 'Agent';
    return roles.get(person.userId) || 'Vous';
  };
  const named = new Set(people.map((person) => normalizeSearch(person.name)));
  const colleagues = Array.from(knownUsersCache.values()).filter(({ name }) => name && !named.has(normalizeSearch(name)));
  const projectGroups = state?.groups || [];
  const groupKeys = new Set(projectGroups.map((group) => normalizeCatalogKey(group.name)));
  const lots = (state?.features || []).filter((feature) => feature.status !== 'archived');
  const lotsOf = (epicId) => lots.filter((feature) => (feature.epicId || '') === epicId).map((feature) => [feature.featureId, feature.name || 'Lot']);
  const epics = state?.epics || [];
  const orphans = lots.filter((feature) => !epics.some((epic) => epic.epicId === feature.epicId)).map((feature) => [feature.featureId, feature.name || 'Lot']);
  return {
    people: [
      ...people.map((person) => ({ ...person, label: describe(person) })),
      ...colleagues.map(({ name }) => ({ name, label: 'Collègue' }))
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

function resetProjectInlineEditingState() {
  for (const timer of projectInlineDebounceTimers.values()) clearTimeout(timer);
  for (const timer of projectInlineFinalizeTimers.values()) clearTimeout(timer);
  projectInlineDebounceTimers.clear();
  projectInlineFinalizeTimers.clear();
  projectInlineLastSavedValues.clear();
}

function normalizeProjectInlineFieldValue(field, rawValue) {
  const value = rawValue === null || rawValue === undefined ? '' : String(rawValue);
  if (field === 'title') return value.trim();
  if (field === 'description') return sanitizeRichTextHtmlPreserve(value || '');
  return value.trim();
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

async function persistProjectInlineField(projectId, field, rawValue, options = {}) {
  const normalizedValue = normalizeProjectInlineFieldValue(field, rawValue);
  const saveKey = `${projectId}::${field}`;
  const signature = `${field}::${normalizedValue}`;
  if (!options.force && projectInlineLastSavedValues.get(saveKey) === signature) return normalizedValue;
  let changes = null;
  if (field === 'title') {
    if (!normalizedValue) return normalizedValue;
    changes = { name: normalizedValue };
  } else if (field === 'description') {
    changes = { description: normalizedValue };
  } else {
    return normalizedValue;
  }

  const saved = await nexusApi.projects.update(projectId, changes);
  if (!saved.ok) throw new Error(saved.message);

  if (currentProjectState?.project && currentProjectState.project.projectId === projectId) {
    currentProjectState = {
      ...currentProjectState,
      project: {
        ...currentProjectState.project,
        ...changes
      }
    };
  }

  projectInlineLastSavedValues.set(saveKey, signature);
  return normalizedValue;
}

async function scheduleProjectInlineSave(field, rawValue, options = {}) {
  const projectId = String(currentProjectId || '').trim();
  if (!projectId) return;
  const normalizedValue = normalizeProjectInlineFieldValue(field, rawValue);
  if (projectInlineDebounceTimers.has(field)) {
    clearTimeout(projectInlineDebounceTimers.get(field));
  }
  projectInlineDebounceTimers.set(field, setTimeout(() => {
    setInlineSaveIndicator('project-inline', 'saving');
    runWithoutGlobalLoading(() => persistProjectInlineField(projectId, field, normalizedValue))
      .then(() => setInlineSaveIndicator('project-inline', 'saved'))
      .catch((error) => {
        setInlineSaveIndicator('project-inline', 'error');
        console.error('project inline save failed', error);
      });
  }, options.immediate ? 0 : 220));
  if (projectInlineFinalizeTimers.has(field)) {
    clearTimeout(projectInlineFinalizeTimers.get(field));
  }
  projectInlineFinalizeTimers.set(field, setTimeout(() => {
    setInlineSaveIndicator('project-inline', 'saving');
    runWithoutGlobalLoading(() => persistProjectInlineField(projectId, field, normalizedValue, { force: true }))
      .then(() => setInlineSaveIndicator('project-inline', 'saved'))
      .catch((error) => {
        setInlineSaveIndicator('project-inline', 'error');
        console.error('project inline finalize save failed', error);
      });
  }, 900));
}
