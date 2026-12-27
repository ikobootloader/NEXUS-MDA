/**
 * Page d'un projet : modification sur place, partage, statut, archivage, navigation principale.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
 */

const isProjectInlineEditing = () => !!document.querySelector('#project-detail .is-inline-editing');

/** Modifie sur place le titre ou la description : enregistré en quittant le champ, abandonné avec Échap. */
function startProjectInlineEdit(triggerEl) {
  if (!currentProjectInlineCanEdit || isProjectInlineEditing()) return;
  const field = triggerEl.dataset.inlineProjectField;
  const key = field === 'title' ? 'name' : 'description';
  const projectId = currentProjectId;
  const startValue = String(currentProjectState?.project?.[key] || '');
  const editorId = `project-detail-inline-desc-${uuidv4()}`;
  triggerEl.classList.add('is-inline-editing');
  triggerEl.innerHTML = '';
  const wrap = document.createElement('span');
  wrap.className = 'task-detail-inline-editor-wrap task-detail-inline-block';
  triggerEl.appendChild(wrap);

  /** Sans `value`, rien n'est enregistré. */
  const finish = async (value) => {
    if (!isProjectInlineEditing()) return;
    triggerEl.classList.remove('is-inline-editing');
    projectDescriptionQuillEditors.delete(editorId);
    if (value !== undefined && value !== startValue) {
      setInlineSaveIndicator('saving');
      try {
        await runWithoutGlobalLoading(() => persistProjectInlineField(projectId, field, value));
        setInlineSaveIndicator('saved');
      } catch (error) {
        setInlineSaveIndicator('error');
        console.error('project inline save failed', error);
      }
    }
    refreshProjectInlineDisplay(field, currentProjectState?.project?.[key] || '');
  };
  const cancelOnEscape = (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    void finish();
  };

  if (field === 'description') {
    const host = document.createElement('div');
    host.id = editorId;
    host.className = 'task-detail-inline-quill-host';
    wrap.appendChild(host);
    const { clipboard, root } = ensureProjectDescriptionQuillEditor(editorId);
    clipboard.dangerouslyPasteHTML(sanitizeProjectDescriptionHtml(startValue) || '<p><br></p>');
    const pastedHtml = root.innerHTML;
    let interactingWithToolbar = false;
    wrap.querySelector('.ql-toolbar').addEventListener('pointerdown', () => {
      interactingWithToolbar = true;
      setTimeout(() => {
        interactingWithToolbar = false;
      }, 0);
    });
    root.addEventListener('keydown', cancelOnEscape);
    wrap.addEventListener('focusout', (event) => {
      if (interactingWithToolbar || wrap.contains(event.relatedTarget) || wrap.contains(document.activeElement)) return;
      void finish(root.innerHTML === pastedHtml ? undefined : root.innerHTML);
    });
    requestAnimationFrame(() => root.focus());
    return;
  }

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'task-detail-inline-input';
  input.value = startValue;
  wrap.appendChild(input);
  input.addEventListener('blur', () => void finish(input.value.trim() || undefined));
  input.addEventListener('keydown', (event) => {
    cancelOnEscape(event);
    if (event.key === 'Enter') input.blur();
  });
  requestAnimationFrame(() => {
    input.focus();
    input.select();
  });
}

function initProjectInlineEditing(canEdit = false) {
  if (!isProjectInlineEditing()) {
    currentProjectInlineCanEdit = !!canEdit;
    refreshProjectInlineDisplay('title', currentProjectState.project.name);
    refreshProjectInlineDisplay('description', currentProjectState.project.description);
  }

  const panel = document.getElementById('project-detail');
  if (panel.dataset.inlineProjectEditorBound === '1') return;
  panel.dataset.inlineProjectEditorBound = '1';
  panel.addEventListener('click', (event) => {
    const rawTarget = event.target;
    const clickTarget = rawTarget instanceof Element ? rawTarget : null;
    if (clickTarget?.closest('a[data-inline-ignore], a[href], button')) return;
    const trigger = clickTarget?.closest('[data-inline-project-field]');
    if (!trigger) return;
    if (trigger.querySelector('.task-detail-inline-editor-wrap')) return;
    startProjectInlineEdit(trigger);
  });
  panel.addEventListener('keydown', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const trigger = target?.closest('[data-inline-project-field]');
    if (!trigger) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    if (shouldIgnoreInlineActivationKeydown(target, trigger)) return;
    event.preventDefault();
    startProjectInlineEdit(trigger);
  });
}

/** Renvoie `true` si le nom du créateur vient d'être publié. */
async function maybeBackfillProjectCreatorIdentity(state) {
  const projectId = String(state?.project?.projectId || state?.projectId || '').trim();
  const creatorId = String(state?.project?.createdBy || '').trim();
  const currentId = String(currentUser?.userId || '').trim();
  const currentName = String(currentUser?.name || '').trim();
  if (!projectId || !creatorId || !currentId || !currentName) return;
  const aliasIds = getCurrentUserIdAliases(currentId);
  if (!aliasIds.has(creatorId)) return;
  // Sous une autre identité, seul un propriétaire peut le faire pour toute l'équipe.
  if (creatorId !== currentId && !isProjectOwner(state)) return;
  if (creatorIdentityBackfillProjects.has(projectId)) return;

  const existingMember = (state?.members || []).find((member) => String(member?.userId || '').trim() === creatorId);
  const existingName = String(existingMember?.displayName || state?.project?.createdByName || '').trim();
  if (existingName && normalizeSearch(existingName) === normalizeSearch(currentName)) return;

  creatorIdentityBackfillProjects.add(projectId);
  try {
    await nexusApi.publish(projectId, EventTypes.ADD_MEMBER, {
      userId: creatorId,
      role: String(existingMember?.role || 'owner'),
      roleKey: existingMember?.roleKey || null,
      roleLabel: existingMember?.roleLabel || null,
      displayName: currentName
    });
    return true;
  } catch (error) {
    console.warn('Creator identity backfill failed:', error);
  }
}

async function showProjectDetail(projectId, options = {}) {
  const isSameProjectContext = workspaceMode === 'project' && currentProjectId === projectId;
  const shouldResetScroll = options.resetScroll === true
    || (!isSameProjectContext && options.resetScroll !== false);
  if (shouldResetScroll) {
    resetWorkspaceScrollTop();
  }
  workspaceMode = 'project';
  applyWorkspaceWidthMode();
  const previousProjectId = currentProjectId;
  currentProjectId = projectId;
  if (previousProjectId !== projectId) {
    if (isProjectInlineEditing()) document.activeElement.blur(); // enregistre la saisie dans le projet quitté
    void closeOtherSheets();
    projectScreenRuntime.reset();
    if (activeProjectView === 'team') activeProjectView = 'overview';
  }
  let state = await getProjectState(projectId);
  if (currentProjectId !== projectId) return; // un autre écran a été demandé entre-temps
  shellUiRuntime?.closeMobileSidebar?.();

  if (!state || !state.project) {
    showToast('Accès refusé ou projet introuvable');
    showDashboard();
    return;
  }
  if (state.project.deletedAt) {
    showToast('❌ Ce projet a été supprimé');
    showDashboard();
    return;
  }
  if (await maybeBackfillProjectCreatorIdentity(state)) state = await getProjectState(projectId);
  rememberLastAccessedProjectId(projectId);
  await refreshKnownUsersCache();
  if (currentProjectId !== projectId) return;

  showMainPanel('project-detail');

  // Update project info
  document.getElementById('project-kpi-messages').textContent = String((state.messages || []).length);
  await renderProjectRgpdCard(state.project);
  await renderProjectCollaborationPanels(state, { includeExtended: true });
  renderProjectHierarchy(state);
  await syncProjectTaxonomyToGlobal(state);
  await loadHomePinnedProjectId();
  if (currentProjectId !== projectId) return;
  updateProjectPinHeaderButton(projectId);
  renderProjectActions(state);
  const projectLockWarning = document.getElementById('project-lock-warning');
  if (projectLockWarning) {
    const lock = getProjectResourceLock(state, LOCK_SCOPE_PROJECT, projectId);
    if (lock && String(lock.ownerUserId || '') !== String(currentUser?.userId || '')) {
      projectLockWarning.textContent = `${formatLockOwner(lock)} modifie les informations du projet en ce moment. Les actions destructives sont temporairement bloquées.`;
      projectLockWarning.classList.remove('hidden');
    } else {
      projectLockWarning.textContent = '';
      projectLockWarning.classList.add('hidden');
    }
  }

  currentProjectState = state;
  initProjectInlineEditing(canEditProjectMeta(state));
  const canSendChat = canSendProjectMessage(state);
  const btnSendMessage = document.getElementById('btn-send-message');
  const messageInput = document.getElementById('message-input');
  const messageFiles = document.getElementById('message-files');
  const btnToggleEmojiPicker = document.getElementById('btn-toggle-emoji-picker');
  const btnToggleMessageFiles = document.getElementById('btn-toggle-message-files');
  if (btnSendMessage) {
    btnSendMessage.disabled = !canSendChat;
    btnSendMessage.classList.toggle('opacity-50', !canSendChat);
    btnSendMessage.title = canSendChat ? '' : 'Réservé aux membres du projet';
  }
  if (messageInput) {
    messageInput.contentEditable = String(canSendChat);
    messageInput.setAttribute('aria-disabled', String(!canSendChat));
    messageInput.dataset.placeholder = canSendChat ? 'Tapez votre message...' : 'Lecture seule (droits insuffisants)';
  }
  if (messageFiles) {
    messageFiles.disabled = !canSendChat;
  }
  if (!canSendChat) {
    toggleComposerPanel('message-files', false);
  }
  if (btnToggleEmojiPicker) {
    btnToggleEmojiPicker.disabled = !canSendChat;
    btnToggleEmojiPicker.classList.toggle('opacity-50', !canSendChat);
  }
  if (btnToggleMessageFiles) {
    btnToggleMessageFiles.disabled = !canSendChat;
    btnToggleMessageFiles.classList.toggle('opacity-50', !canSendChat);
  }
  renderMessages(state.messages);
  const events = await getProjectEvents(projectId);
  if (currentProjectId !== projectId) return;
  currentProjectEvents = events;
  setProjectView(activeProjectView);
}

/** Menu du projet et bandeau d'archivage : seules les actions permises sont proposées. */
function renderProjectActions(state) {
  const { project } = state;
  const canEdit = canEditProjectMeta(state);
  const isDone = project.status === 'termine';
  const isArchived = Boolean(getProjectArchiveDate(project));
  const canRestore = canRestoreProject(state);
  const setVisible = (id, visible) => document.getElementById(id).classList.toggle('hidden', !visible);
  setVisible('btn-add-task', canCreateTaskInProject(state));
  setVisible('btn-edit-project', canEdit);
  setVisible('btn-mark-project-done', canEdit);
  setVisible('btn-archive-project', !isArchived);
  setVisible('btn-archive-project-all', !isArchived && canEdit && project.sharingMode === 'shared');
  setVisible('btn-delete-project', canDeleteProjectMeta(state));
  setVisible('btn-restore-project', canRestore);
  setVisible('project-archive-notice', isArchived);
  setVisible('project-readonly-banner', isProjectReadOnly(state));
  const [doneIcon, doneLabel] = document.getElementById('btn-mark-project-done').children;
  doneIcon.textContent = isDone ? 'undo' : 'task_alt';
  doneLabel.textContent = isDone ? 'Reprendre le projet' : 'Marquer comme réalisé';
  document.getElementById('btn-restore-project').title = project.archivedForAllAt ? 'Restaurer pour tous les membres' : 'Restaurer le projet';
  document.getElementById('project-overview-badges').textContent = getProjectArchiveLabel(project);
  document.getElementById('project-readonly-banner').textContent = `Projet archivé pour tous : il se consulte, mais ne se modifie plus. ${canRestore
    ? 'Restaurez-le pour y travailler.'
    : 'Un responsable du projet peut le restaurer.'}`;
}

/** Après une action sur une tâche : seules les vues de tâches et l'activité du projet affiché sont mises à jour. */
async function refreshProjectTasks(projectId) {
  const [state, events] = await Promise.all([getProjectState(projectId), getProjectEvents(projectId)]);
  if (currentProjectId !== projectId || !state?.project) return;
  currentProjectState = state;
  currentProjectEvents = events;
  projectScreenRuntime.render();
  renderProjectHierarchy(state);
}

const isProjectDisplayed = (projectId) => !!projectId && workspaceMode === 'project' && currentProjectId === projectId;

async function quickAddTaskToProject(projectId) {
  if (!projectId) return;
  await showProjectDetail(projectId, { resetScroll: true });
  if (!currentProjectState?.project || !canCreateTaskInProject(currentProjectState)) {
    showToast('Création de tâche non autorisée sur ce projet');
    return;
  }
  composeTask({}, projectId);
}

async function deleteCurrentProject(projectId = currentProjectId) {
  if (!projectId) return;
  const project = await nexusApi.projects.get(projectId);
  if (project && !await window.TaskMDAUI.askDelete(`Supprimer définitivement ${project.name || 'ce projet'} ?`)) return;
  const removed = await nexusApi.projects.removeLater(projectId);
  if (!removed.ok) return;
  offerUndo('Projet supprimé', removed, refreshProjectViews);
  if (isProjectDisplayed(projectId)) showDashboard();
  await refreshProjectViews({ projectId });
}

/** Clé de chiffrement d'un projet partagé, créée au premier partage : tirée au hasard, ou de la phrase secrète. */
async function ensureProjectSharedKey(projectId, passphrase = '') {
  const known = await getDecrypted('sharedKeys', projectId, 'projectId');
  if (known?.sharedKey) return known;
  const sharedKey = await window.TaskMDACrypto.exportSharedKey(passphrase
    ? await window.TaskMDACrypto.deriveSharedKeyFromPassphrase(passphrase, projectId)
    : await window.TaskMDACrypto.generateSharedKey());
  const privateFileKey = await readPrivateFileKey(projectId);
  const row = { projectId, sharedKey, previousKeys: privateFileKey ? [privateFileKey] : [], passphrase: passphrase || null, createdAt: Date.now() };
  await putEncrypted('sharedKeys', row, 'projectId');
  return row;
}

/** Partage un projet, ou le réserve à son auteur. */
async function setProjectSharing(projectId, sharingMode, passphrase = '') {
  const state = await getProjectState(projectId);
  if (!canEditProjectMeta(state)) {
    showToast('Action non autorisée');
    return { ok: false };
  }
  if (sharingMode !== 'shared') return nexusApi.projects.update(projectId, { sharingMode, joinPassphrase: null }, { share: false });
  const key = await ensureProjectSharedKey(projectId, passphrase);
  const saved = await nexusApi.projects.update(projectId, { sharingMode, joinPassphrase: state.project.joinPassphrase || key.passphrase || null }, { share: false });
  if (!saved.ok) return saved;
  if (sharedFolderHandle && await prepareFilesForMembers(projectId)) {
    showToast('Certains fichiers n’ont pas pu être préparés pour les membres du projet');
  }
  void syncProjectBootstrapToSharedSpace(projectId, key.sharedKey, await getProjectEvents(projectId));
  return saved;
}

/** Ajoute des documents à un projet : fichiers à ranger dans le dossier partagé, ou fichiers liés de ce poste. */
async function addFilesToProject(projectId, files, step = 'edit') {
  const { project } = await getProjectState(projectId, { ignoreAccessCheck: true });
  const stored = await docStorageBindingRuntime.storeDocumentFiles(files.filter((file) => file instanceof File), {
    projectId, scope: 'project', rubric: `project-${step}-upload`, theme: project.name || 'General'
  });
  const added = [];
  for (const file of [...stored, ...files.filter((item) => !(item instanceof File))]) {
    const created = await nexusApi.documents.create({
      ...file,
      linkedTaskIds: [],
      origin: `project-${step}-upload`
    }, { projectId });
    if (!created.ok) break;
    added.push(created.document.docId);
  }
  return {
    ok: added.length > 0,
    projectId,
    docIds: added,
    async undo() {
      for (const docId of added) await nexusApi.documents.remove({ projectId, docId });
      return { ok: true, projectId };
    }
  };
}

async function setProjectTheme(projectId, theme, isAdded) {
  if (!isAdded) return nexusApi.projects.removeTheme(projectId, theme);
  const added = await nexusApi.projects.addTheme(projectId, theme);
  if (!added.ok) return added;
  await upsertGlobalTheme(added.theme);
  await refreshGlobalTaxonomyCache();
  return added;
}

/** Enregistre des champs du projet ; les images d'une description sont aussi rangées dans ses documents. */
async function updateProjectFields(projectId, changes) {
  const saved = await nexusApi.projects.update(projectId, changes);
  if (!saved.ok || !('description' in changes)) return saved;
  const syncImages = async () => {
    const state = await getProjectState(projectId, { ignoreAccessCheck: true });
    await syncDescriptionImagesAsProjectDocs(projectId, state, state.project.description || '');
  };
  await syncImages();
  return {
    ...saved,
    async undo() {
      const undone = await saved.undo();
      if (undone.ok) await syncImages();
      return undone;
    }
  };
}

async function loadProjectForSheet(projectId) {
  const state = await getProjectState(projectId);
  if (!state?.project || state.project.deletedAt || !canEditProjectMeta(state)) return null;
  const [members, key, people] = await Promise.all([getProjectMembersResolved(state), getDecrypted('sharedKeys', projectId, 'projectId'), listPeopleToChoose()]);
  return {
    state,
    project: { ...state.project, sharingMode: normalizeSharingMode(state.project.sharingMode, 'private') },
    members: members.map((member) => ({
      userId: member.userId, name: people.find(({ userId }) => userId === member.userId)?.choice || member.displayNameResolved, isMe: member.userId === currentUser.userId, canRemove: canManageProjectMember(member, null, state)
    })),
    groups: (state.groups || []).map((group) => ({ value: group.groupId, name: group.name })),
    themes: state.themes || [],
    documentCount: getProjectDocumentsForState(state).length,
    hasKey: Boolean(key?.sharedKey),
    phrase: String(state.project.joinPassphrase || key?.passphrase || '')
  };
}

async function loadProjectSheetChoices() {
  const [people] = await Promise.all([listPeopleToChoose(), refreshGlobalTaxonomyCache()]);
  const byName = (a, b) => a.localeCompare(b, 'fr');
  const users = people.filter((user) => user.userId !== currentUser.userId);
  return {
    people: users.map((user) => user.choice).sort(byName),
    homonyms: people.filter(({ name, choice }) => choice !== name).map(({ name }) => name),
    groups: groupCatalog.filter((group) => group.groupKey && group.name).map((group) => ({ value: `global:${group.groupKey}`, name: group.name })),
    themes: uniqueThemeNames(globalThemeCatalog.map((theme) => theme.name)).sort(byName)
  };
}

/** Crée le projet décrit par la fiche, le partage, puis invite son équipe. Renvoie `null` si rien n'est créé. */
async function createProjectFromSheet({ project, people, groups, themes, files, phrase }) {
  const projectId = `project-${Date.now()}`;
  const isShared = project.sharingMode === 'shared';
  const passphrase = isShared ? phrase : '';
  let created;
  try {
    let key = null;
    if (isShared) {
      key = await ensureProjectSharedKey(projectId, passphrase);
      localSharedKeyProjectIds.add(projectId);
    }
    created = await nexusApi.projects.create({ ...project, joinPassphrase: passphrase || null }, { projectId, themes });
    if (!created.ok) return null;
    for (const theme of themes) await upsertGlobalTheme(theme);
    const messages = ['Projet créé'];
    if (isShared) {
      // La copie initiale précède les invitations : la personne invitée trouve le projet complet.
      const copied = await syncProjectBootstrapToSharedSpace(projectId, key.sharedKey, created.events);
      if (Number(copied?.failed || 0) > 0) messages.push('Il sera partagé dès que le dossier répondra');
      else if (!copied?.total) messages.push('Il pourra être partagé dès qu’un dossier sera relié');
      for (const name of people) await projectMembersDomainRuntime.addMemberByName(await getProjectState(projectId), name);
      for (const group of groups) await joinTaskGroup(projectId, group.value);
      messages.push(await projectMembersDomainRuntime.inviteNewMembers(await getProjectState(projectId)));
    }
    if (files.length) await addFilesToProject(projectId, files, 'create');
    await syncDescriptionImagesAsProjectDocs(projectId, await getProjectState(projectId), project.description);
    return { projectId, message: messages.filter(Boolean).join('. ') };
  } catch (error) {
    console.error('Project creation failed:', error);
    showToast(created?.ok ? 'Projet créé, mais une partie de ses informations n’a pas pu être ajoutée' : '❌ Erreur lors de la création du projet');
    return created?.ok ? { projectId, message: '' } : null;
  }
}

async function showCreatedProject({ projectId, message }) {
  await showProjectDetail(projectId);
  if (!message) return;
  window.TaskMDAUI.showUndo(message, {
    async undo() {
      if (!(await nexusApi.projects.remove(projectId)).ok) return;
      if (isProjectDisplayed(projectId)) await showProjectsWorkspace();
      await refreshProjectViews({ projectId });
    }
  });
}

/** Change le statut d'un projet, avec « Annuler » ; renvoie `false` si c'est refusé. */
async function setProjectStatus(projectId, status) {
  const saved = await nexusApi.projects.update(projectId, { status });
  if (!saved.ok) return false;
  offerUndo(status === 'termine' ? 'Projet marqué comme réalisé' : 'Statut du projet modifié', saved, refreshProjectViews);
  await refreshProjectViews(saved);
  return true;
}

async function toggleProjectDone(projectId) {
  const project = await nexusApi.projects.get(projectId);
  await setProjectStatus(projectId, project?.status === 'termine' ? 'en-cours' : 'termine');
}

async function sendProjectStatusEmail(doneOnly = false) {
  if (!currentProjectId) return;
  const state = await getProjectState(currentProjectId);
  if (!state?.project) return;
  const tasks = state.tasks || [];
  const done = tasks.filter(t => t.status === 'termine').length;
  const inProgress = tasks.filter(t => t.status === 'en-cours').length;
  const todo = tasks.filter(t => (t.status || 'todo') === 'todo').length;
  const recipients = await collectProjectRecipientEmails(state, { includeProjectAssignees: true });
  const subject = doneOnly
    ? `[NEXUS MDA] Projet achevé: ${state.project.name}`
    : `[NEXUS MDA] Point statut projet: ${state.project.name}`;
  const body = doneOnly
    ? [
        `Bonjour,`,
        '',
        `Le projet "${state.project.name}" est déclaré achevé.`,
        '',
        `Synthèse finale:`,
        `- Tâches totales: ${tasks.length}`,
        `- Terminées: ${done}`,
        '',
        `Date de clôture: ${new Date().toLocaleDateString('fr-FR')}`,
        `Responsable: ${currentUser?.name || 'N/A'}`
      ].join('\n')
    : [
        `Bonjour,`,
        '',
        `Point de situation pour le projet "${state.project.name}":`,
        '',
        `- Tâches à faire: ${todo}`,
        `- Tâches en cours: ${inProgress}`,
        `- Tâches terminées: ${done}`,
        '',
        `Statut projet: ${state.project.status || 'en-cours'}`,
        `Date du point: ${new Date().toLocaleDateString('fr-FR')}`,
        '',
        `Cordialement,`,
        `${currentUser?.name || 'Équipe projet'}`
      ].join('\n');
  openMailto({ to: recipients, subject, body });
}

// ====================================================================
// FONCTIONS D'ARCHIVAGE DE PROJETS
// ====================================================================

/** Date d'archivage d'un projet, pour tous ses membres ou sur ce seul poste ; `null` s'il est actif. */
function getProjectArchiveDate(project) {
  return project.archivedForAllAt || project.archivedAt || null;
}

function canRestoreProject(state) {
  return isProjectReadOnly(state) ? isProjectManagerOrOwner(state) : !!state.project.archivedAt;
}

function getProjectArchiveLabel(project) {
  if (!getProjectArchiveDate(project)) return '';
  const date = new Date(getProjectArchiveDate(project)).toLocaleDateString('fr-FR');
  if (!project.archivedForAllAt) return `Archivé pour vous le ${date}`;
  return `Archivé pour tous le ${date} par ${project.archivedForAllByName}${project.archiveReason ? ` : ${project.archiveReason}` : ''}`;
}

/**
 * Archive un projet, pour soi ou, au choix d'un responsable de projet partagé, pour tous ses membres.
 * `scope` : `me` ou `all` quand le choix est déjà fait.
 */
async function archiveProject(projectId, scope = '') {
  const state = await getProjectState(projectId);
  let choice = { scope: 'me' };
  if (scope === 'all') {
    choice = await window.TaskMDAUI.ask({
      title: `Archiver « ${state.project.name} » pour tous`,
      text: 'Les membres du projet sont prévenus. Il reste consultable dans les archives et un responsable peut le restaurer.',
      fields: [{ name: 'reason', label: 'Raison (facultative)' }],
      confirmLabel: 'Archiver pour tous'
    });
    if (!choice) return;
    choice.scope = 'all';
  } else if (!scope && state?.project.sharingMode === 'shared' && canEditProjectMeta(state)) {
    choice = await window.TaskMDAUI.ask({
      title: `Archiver « ${state.project.name} »`,
      fields: [
        {
          name: 'scope', label: 'Pour qui ?', type: 'radio', value: 'me',
          options: [
            { value: 'me', label: 'Archiver pour moi', hint: 'Le projet est rangé sur ce poste. Vos collègues continuent de le voir actif.' },
            { value: 'all', label: 'Archiver pour tous', hint: 'Les membres du projet sont prévenus. Il reste consultable dans les archives et un responsable peut le restaurer.' }
          ]
        },
        { name: 'reason', label: 'Raison, si vous archivez pour tous (facultative)' }
      ],
      confirmLabel: 'Archiver'
    });
    if (!choice) return;
  }
  const forAll = choice.scope === 'all';
  const archived = forAll ? await nexusApi.projects.archiveForAll(projectId, choice.reason) : await nexusApi.projects.archive(projectId);
  if (!archived.ok) return;
  offerUndo(forAll ? 'Projet archivé pour tous' : 'Projet archivé pour vous', archived, refreshProjectViews);
  if (isProjectDisplayed(projectId)) showDashboard();
  await refreshProjectViews(archived);
}

/**
 * Restaure un projet archivé, pour tous si c'est ainsi qu'il l'a été
 */
async function restoreProject(projectId) {
  const project = await nexusApi.projects.get(projectId);
  if (project?.archivedForAllAt && !(await nexusApi.projects.restoreForAll(projectId)).ok) return;
  const restored = await nexusApi.projects.restore(projectId);
  if (!restored.ok) return;
  showToast(project.archivedForAllAt ? 'Projet restauré pour tous' : 'Projet restauré');
  await refreshProjectViews(restored);
}

/**
 * Initialise les event listeners pour l'archivage
 */
function initProjectArchives() {
  // Boutons d'archivage/restauration dans la vue détail
  const btnArchive = document.getElementById('btn-archive-project');
  const btnRestore = document.getElementById('btn-restore-project');

  if (btnArchive) {
    btnArchive.addEventListener('click', () => archiveProject(currentProjectId, 'me'));
  }
  document.getElementById('btn-archive-project-all').addEventListener('click', () => archiveProject(currentProjectId, 'all'));

  if (btnRestore) {
    btnRestore.addEventListener('click', async () => {
      if (currentProjectId) {
        await restoreProject(currentProjectId);
      }
    });
  }
}

function normalizeTaskEmailTemplate(value) {
  const key = String(value || '').trim().toLowerCase();
  if (key === 'demande' || key === 'relance' || key === 'conclusion') return key;
  return 'auto';
}

function resolveTaskEmailTemplate(task, requestedTemplate = 'auto') {
  const requested = normalizeTaskEmailTemplate(requestedTemplate);
  if (requested !== 'auto') return requested;

  const status = String(task?.status || 'todo').trim().toLowerCase();
  const closedStatuses = new Set(['termine', 'done', 'approved']);
  if (closedStatuses.has(status)) return 'conclusion';

  const dueInfo = getTaskDueStatus(task || {});
  const relanceStatuses = new Set(['en-cours', 'in_progress', 'suspendu', 'blocked', 'ready_for_review']);
  if (dueInfo.isOverdue || relanceStatuses.has(status)) return 'relance';

  return 'demande';
}

function buildTaskEmailPayload(task, template, options = {}) {
  const selectedTemplate = normalizeTaskEmailTemplate(template) === 'auto'
    ? resolveTaskEmailTemplate(task, 'auto')
    : normalizeTaskEmailTemplate(template);
  const sourceProjectName = String(options.sourceProjectName || 'Hors projet');
  const statusLabel = getTaskStatusMeta(task?.status || 'todo')?.label || 'À faire';
  const urgencyLabel = getTaskUrgencyMeta(task?.urgency || 'medium')?.label || 'Normale';
  const assigneeLabel = String(options.assigneeLabel || 'Aucun responsable');
  const groupLabel = String(options.groupLabel || 'Aucun groupe');
  const taskTitle = String(task?.title || 'Tâche');
  const theme = String(task?.theme || 'Non renseignée');
  const dueDate = formatTaskDeadline(task || {});
  const dateNow = new Date().toLocaleDateString('fr-FR');
  const taskDescription = String(task?.description || 'Aucune description');

  if (selectedTemplate === 'conclusion') {
    return {
      subject: `[NEXUS MDA] Conclusion - Tâche: ${taskTitle}`,
      body: [
        'Bonjour,',
        '',
        `La tâche "${taskTitle}" est considérée comme conclue.`,
        '',
        'Synthèse:',
        `- Projet: ${sourceProjectName}`,
        `- Statut final: ${statusLabel}`,
        `- Urgence: ${urgencyLabel}`,
        `- Thématique: ${theme}`,
        `- Groupe: ${groupLabel}`,
        `- Responsable: ${assigneeLabel}`,
        `- Date de conclusion: ${dateNow}`,
        '',
        `Description de référence: ${taskDescription}`,
        '',
        'Merci pour votre contribution.',
        `${currentUser?.name || 'Équipe projet'}`
      ].join('\n')
    };
  }

  if (selectedTemplate === 'relance') {
    return {
      subject: `[NEXUS MDA] Relance - Tâche: ${taskTitle}`,
      body: [
        'Bonjour,',
        '',
        `Relance concernant la tâche "${taskTitle}".`,
        '',
        'Rappel de contexte:',
        `- Projet: ${sourceProjectName}`,
        `- Statut actuel: ${statusLabel}`,
        `- Urgence: ${urgencyLabel}`,
        `- Date limite: ${dueDate}`,
        `- Responsable: ${assigneeLabel}`,
        '',
        'Merci de partager un retour sur:',
        '- avancement actuel,',
        '- points bloquants,',
        '- date cible de finalisation.',
        '',
        `Description de référence: ${taskDescription}`,
        '',
        'Merci d\'avance,',
        `${currentUser?.name || 'Équipe projet'}`
      ].join('\n')
    };
  }

  return {
    subject: `[NEXUS MDA] Demande d'informations complémentaires - Tâche: ${taskTitle}`,
    body: [
      'Bonjour,',
      '',
      `Dans le cadre de la tâche "${taskTitle}", merci de partager les informations complémentaires nécessaires.`,
      '',
      'Contexte:',
      `- Projet: ${sourceProjectName}`,
      `- Statut: ${statusLabel}`,
      `- Urgence: ${urgencyLabel}`,
      `- Thématique: ${theme}`,
      `- Groupe: ${groupLabel}`,
      `- Responsable: ${assigneeLabel}`,
      `- Date limite: ${dueDate}`,
      '',
      'Éléments attendus:',
      '- [À préciser]',
      '',
      `Description de référence: ${taskDescription}`,
      '',
      'Merci par avance,',
      `${currentUser?.name || 'Équipe projet'}`
    ].join('\n')
  };
}

async function sendTaskEmailByRef(taskRef, template = 'auto') {
  const resolved = await resolveGlobalTaskFromRef(taskRef);
  if (!resolved?.task) {
    showToast('Tâche introuvable');
    return;
  }
  const task = resolved.task;
  const state = resolved.sourceType === 'project' ? resolved.state : null;
  const recipients = await collectProjectRecipientEmails(state, { task });
  const payload = buildTaskEmailPayload(task, template, {
    sourceProjectName: state?.project?.name || 'Hors projet',
    assigneeLabel: getTaskAssigneeName(task, state) || 'Aucun responsable',
    groupLabel: getTaskGroupName(task, state) || task.groupName || 'Aucun groupe'
  });
  openMailto({ to: recipients, subject: payload.subject, body: payload.body });
}

let replacedSheet = null; // { element, isClosed } : fiche fermée, montrée jusqu'à ce que la suivante prenne sa place

/** Une seule fiche est ouverte à la fois : ferme les autres que `kept`, qui s'ouvre dès la fin de l'attente. */
async function closeOtherSheets(kept = null) {
  const element = document.querySelector('.task-sheet:not(.hidden)');
  if (kept && element && !replacedSheet) replacedSheet = { element, isClosed: false };
  const sheets = [taskSheetRuntime, projectSheetRuntime, itemsRuntime.sheet, feedRuntime.sheet, workflowRuntime?.sheet, sideSheet];
  try {
    await Promise.all(sheets.filter((sheet) => sheet && sheet !== kept).map((sheet) => sheet.close()));
  } finally {
    const replaced = replacedSheet;
    replacedSheet = null;
    if (replaced?.isClosed) {
      replaced.element.classList.add('hidden');
      initSidebarCollapsedState();
    }
  }
}

/** Réduit le menu quand une fiche s'ouvre, le rend quand elle se ferme. */
function compactMenu(compact) {
  if (compact) applySidebarCollapsedState(true, false);
  else if (replacedSheet?.element.classList.contains('hidden')) {
    replacedSheet.isClosed = true;
    replacedSheet.element.classList.remove('hidden');
  } else initSidebarCollapsedState();
}

/** Affiche l'accueil, la liste des projets, un projet ou une rubrique ; un choix multiple ne survit pas au changement. */
function showMainPanel(panelId) {
  if (document.getElementById(panelId).classList.contains('hidden')) void closeOtherSheets();
  ['home', 'projects-list', 'project-detail', 'global-hub'].forEach((id) => {
    document.getElementById(id).classList.toggle('hidden', id !== panelId);
  });
  listsRuntime.endChoices();
}

function showDashboard() {
  resetWorkspaceScrollTop();
  shellUiRuntime?.closeMobileSidebar?.();
  projectScreenRuntime?.setFocus(false);
  workspaceMode = 'dashboard';
  applyWorkspaceWidthMode();
  showMainPanel('home');
  currentProjectId = null;
  currentProjectState = null;
  editingMessageId = null;
  editingMessageDraft = '';
  setActiveSidebarNav('dashboard');
  refreshHome();
  applyLiveSearchFilter();
}

async function showProjectsWorkspace() {
  resetWorkspaceScrollTop();
  shellUiRuntime?.closeMobileSidebar?.();
  projectScreenRuntime?.setFocus(false);
  workspaceMode = 'dashboard';
  applyWorkspaceWidthMode();
  showMainPanel('projects-list');
  currentProjectId = null;
  currentProjectState = null;
  editingMessageId = null;
  editingMessageDraft = '';
  setActiveSidebarNav('projects');
  await renderProjects();
  applyLiveSearchFilter();
}

function filterVisibleProjectStates(states) {
  return (states || []).filter((state) => hasProjectAccess(state));
}

async function getAllProjectStates() {
  return nexusApi.readVisibleStates();
}

/** Tâches accessibles, sans celles des projets archivés, qui restent visibles dans leur projet. */
async function listCurrentTasks() {
  const { tasks, stateByProjectId } = await nexusApi.tasks.list();
  const isCurrent = ({ sourceProjectId }) => !sourceProjectId || !getProjectArchiveDate(stateByProjectId.get(sourceProjectId).project);
  return { tasks: tasks.filter(isCurrent), stateByProjectId };
}

async function getGlobalTasksList() {
  return (await nexusApi.tasks.list()).tasks;
}

/**
 * Construit la liste transverse des documents:
 * - pièces jointes de tâches projet,
 * - documents projet dédiés,
 * - documents hors projet.
 * Retour trié du plus récent au plus ancien.
 */
/** `withUnlisted` : pièces jointes que leur tâche ne montre pas dans Documents. */
async function getGlobalDocumentsList({ withUnlisted = false } = {}) {
  const { documents, stateByProjectId } = await nexusApi.documents.list();
  const docs = [];
  stateByProjectId.forEach(state => {
    nexusApi.applyPending(state.project.projectId, state.tasks || []).forEach(task => {
      (task.attachments || []).forEach((file, attachmentIndex) => {
        if (withUnlisted || file.shareToDocs !== false) {
          docs.push({
            id: `${state.project.projectId}:${task.taskId}:${attachmentIndex}`,
            name: file.name,
            type: file.type,
            size: file.size,
            data: file.data,
            storageMode: file.storageMode || '',
            storageProvider: file.storageProvider || '',
            storagePath: file.storagePath || '',
            storedAt: Number(file.storedAt || 0) || null,
            theme: task.theme || state.project.name || 'Projet',
            sourceProjectName: state.project.name,
            sourceProjectId: state.project.projectId,
            taskId: task.taskId,
            attachmentIndex,
            sourceType: 'project',
            sharingMode: state.project.sharingMode || 'shared',
            createdAt: task.updatedAt || task.createdAt || state.project.createdAt || 0
          });
        }
      });
    });
  });

  documents.forEach((doc) => {
    const project = stateByProjectId.get(doc.sourceProjectId)?.project;
    docs.push(project ? {
      ...doc,
      id: `${project.projectId}:project-doc:${doc.docId}`,
      theme: doc.theme || project.name || 'Projet',
      sourceProjectName: project.name,
      sourceType: 'project-doc',
      sharingMode: normalizeSharingMode(doc.sharingMode, normalizeSharingMode(project.sharingMode, 'shared')),
      createdAt: doc.uploadedAt || doc.createdAt || project.createdAt || 0
    } : {
      ...doc,
      sourceProjectName: 'Hors projet',
      sharingMode: doc.sharingMode || 'private',
      sourceType: 'standalone'
    });
  });

  return docs.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}
