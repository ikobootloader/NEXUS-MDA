/**
 * Compte : dossier, déconnexion, profil, mot de passe, mise à jour des noms.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
 */

async function handleSelectFolder() {
  return appInitRuntime?.handleSelectFolder
    ? await appInitRuntime.handleSelectFolder()
    : console.error('TaskMDAAppInit module not available');
}

async function handleContinueWithoutFolder() {
  return appInitRuntime?.handleContinueWithoutFolder
    ? await appInitRuntime.handleContinueWithoutFolder()
    : console.error('TaskMDAAppInit module not available');
}

async function handleLogout() {
  return appInitRuntime?.handleLogout
    ? await appInitRuntime.handleLogout()
    : console.error('TaskMDAAppInit module not available');
}

/** Projets du dossier dont ce poste n'a pas la clé. */
async function listLockedSharedProjectIds() {
  const ids = [];
  for (const id of projectFolders.keys()) {
    if (!localSharedKeyProjectIds.has(id) && await hasEncryptedSharedEvents(id)) ids.push(id);
  }
  return ids;
}

/** Rejoint les projets qu'ouvre `passphrase` ; renvoie un message si aucun ne s'ouvre. */
async function joinSharedProjects({ passphrase, projectId }) {
  if (!projectId && !sharedFolderHandle) return 'Reliez d’abord le dossier partagé, ou indiquez l’identifiant du projet.';
  try {
    showLoading(true);
    const joined = [];
    for (const id of projectId ? [projectId] : await listLockedSharedProjectIds()) {
      try {
        joined.push(await attachSharedProjectKeyFromPassphrase(id, passphrase.trim()));
      } catch (error) {
        if (error.message !== SHARED_KEY_REJECTED) throw error;
      }
    }
    if (!joined.length) return 'Cette phrase secrète n’ouvre aucun projet du dossier partagé. Si elle a été remplacée, demandez une invitation à un responsable du projet.';
    const loaded = joined.some((count) => count > 0);
    showToast(!loaded ? 'Phrase enregistrée. Le projet se chargera dès que ses données seront dans le dossier'
      : joined.length > 1 ? `${joined.length} projets rejoints` : 'Projet rejoint');
    return '';
  } catch (error) {
    console.error('Shared project attach failed:', error);
    return 'Impossible de rejoindre le projet : le dossier partagé ne répond pas.';
  } finally {
    showLoading(false);
  }
}

function askToJoinProject() {
  return window.TaskMDAUI.ask({
    title: 'Rejoindre un projet partagé',
    text: 'Saisissez la phrase secrète reçue d’un responsable : le projet est retrouvé dans le dossier partagé.',
    fields: [
      { name: 'passphrase', label: 'Phrase secrète', type: 'password', required: true },
      { name: 'projectId', label: 'Identifiant du projet (facultatif)', placeholder: 'Utile si le dossier n’est pas encore relié' }
    ],
    confirmLabel: 'Rejoindre',
    validate: joinSharedProjects
  });
}

async function deleteIndexedDbByName(dbName) {
  return await new Promise((resolve, reject) => {
    try {
      const req = indexedDB.deleteDatabase(dbName);
      req.onsuccess = () => resolve({ ok: true, blocked: false });
      req.onerror = () => reject(req.error || new Error(`Suppression impossible: ${dbName}`));
      req.onblocked = () => resolve({ ok: true, blocked: true });
    } catch (error) {
      reject(error);
    }
  });
}

async function resetAllLocalTestData() {
  if (!isAppAdmin()) {
    showToast('Action réservée à l\'admin application');
    return;
  }
  const accepted = await window.TaskMDAUI.ask({
    title: 'Effacer toutes les données de ce poste ?',
    text: 'Projets, tâches, messages et réglages de cet ordinateur seront perdus, sauf ce qui se trouve dans le dossier partagé ou dans une sauvegarde.',
    fields: [{ name: 'word', label: 'Écrivez EFFACER pour confirmer', required: true }],
    validate: ({ word }) => (word.toUpperCase() === 'EFFACER' ? '' : 'Écrivez EFFACER pour confirmer.'),
    confirmLabel: 'Tout effacer',
    danger: true
  });
  if (!accepted) return;
  try {
    showLoading(true);
    stopPolling();
    stopDueReminders();
    stopBackupReminders();
    stopTaskAutoArchiveScheduler();
    if (window.TaskMDACrypto && typeof window.TaskMDACrypto.lock === 'function') {
      window.TaskMDACrypto.lock();
    }

    await deleteIndexedDbByName('taskmda-team-standalone');
    await deleteIndexedDbByName('taskmda-handles');
    localStorage.clear();
    sessionStorage.clear();
    location.reload();
  } catch (error) {
    console.error('Reset local test data failed:', error);
    showToast(`Erreur réinitialisation: ${error.message}`);
    showLoading(false);
  }
}

function buildUniqueWorkflowAgentHandle(baseLabel, existingAgents = [], currentAgentId = '') {
  const raw = normalizeMentionHandle(baseLabel || 'agent');
  const taken = new Set(
    (Array.isArray(existingAgents) ? existingAgents : [])
      .filter((row) => String(row?.id || '') !== String(currentAgentId || ''))
      .map((row) => String(row?.handle || '').trim())
      .filter(Boolean)
  );
  let next = raw || 'agent';
  let suffix = 2;
  while (taken.has(next)) {
    next = `${raw}.${suffix++}`;
  }
  return next;
}

/** Poste actif du référentiel Workflow dont le nom correspond au libellé (casse et accents ignorés). */
function findReferentialJobTitle(jobTitles, label) {
  const key = normalizeSearch(label || '').trim();
  if (!key) return null;
  return (jobTitles || []).find((row) => row?.active !== false && normalizeSearch(row?.name || '').trim() === key) || null;
}

async function upsertWorkflowAgentFromCurrentUserProfile() {
  const userId = String(currentUser?.userId || '').trim();
  if (!userId) return null;
  const displayName = String(currentUser?.name || fallbackDirectoryName(userId)).trim() || fallbackDirectoryName(userId);
  const desiredRole = String(currentUser?.workflowAgentRole || '').trim();
  const desiredEmail = String(currentUser?.email || '').trim().toLowerCase();
  const existingAgents = await getAllDecrypted('workflowAgents', 'id');
  // Rôle reconnu dans le référentiel des postes → rattachement (sinon, saisie libre seule ; rattachement existant conservé).
  const referentialJobTitle = findReferentialJobTitle(await getAllDecrypted('workflowJobTitles', 'id'), desiredRole);
  const linkedAgents = (existingAgents || []).filter((row) => String(row?.metadata?.userId || '').trim() === userId);

  if (!linkedAgents.length && !desiredRole) return null;

  if (linkedAgents.length) {
    let firstId = null;
    const changedAgents = [];
    for (const linked of linkedAgents) {
      const next = { ...linked };
      let changed = false;
      if (String(next.displayName || '').trim() !== displayName) {
        next.displayName = displayName;
        changed = true;
      }
      if (desiredRole && String(next.title || '').trim() !== desiredRole) {
        // Intitulé choisi par la personne elle-même : il ne doit pas changer ses droits.
        next.canEditWorkflow = window.TaskMDAWorkflow.canAgentEditWorkflow(linked);
        next.title = desiredRole;
        changed = true;
      }
      if (referentialJobTitle && String(next.titleRefId || '') !== String(referentialJobTitle.id)) {
        next.titleRefId = referentialJobTitle.id;
        changed = true;
      }
      if (String(next.email || '').trim().toLowerCase() !== desiredEmail) {
        next.email = desiredEmail;
        changed = true;
      }
      const currentMetadataUserId = String(next?.metadata?.userId || '').trim();
      if (currentMetadataUserId !== userId) {
        next.metadata = { ...(next.metadata || {}), userId };
        changed = true;
      }
      if (changed) changedAgents.push(next);
      if (!firstId) firstId = String(next.id || '').trim() || null;
    }
    if (changedAgents.length) await changeSharedRows(['workflowAgents'], (tx) => changedAgents.forEach((agent) => tx.put('workflowAgents', agent)));
    return firstId;
  }

  const nowTs = Date.now();
  const created = {
    id: `wf-agent-${uuidv4()}`,
    displayName,
    handle: buildUniqueWorkflowAgentHandle(displayName, existingAgents || []),
    title: desiredRole || 'Agent',
    titleRefId: referentialJobTitle?.id || null,
    email: desiredEmail,
    serviceId: null,
    groupIds: [],
    managerAgentId: null,
    mission: '',
    responsibilities: [],
    skills: [],
    tools: [],
    canEditWorkflow: false,
    metadata: { userId, source: 'profile_auto_link' },
    createdAt: nowTs,
    updatedAt: nowTs
  };
  await changeSharedRows(['workflowAgents'], (tx) => tx.put('workflowAgents', created));
  return String(created.id || '').trim() || null;
}

function normalizeIdentityEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function syncTaskAssigneeSnapshotsForUser(task, userId, displayName, email = '') {
  if (!task || typeof task !== 'object') return { task, changed: false };
  const safeUserId = String(userId || '').trim();
  if (!safeUserId) return { task, changed: false };
  const safeDisplayName = String(displayName || '').trim();
  const safeEmail = normalizeIdentityEmail(email);
  let changed = false;
  const next = { ...task };

  if (Array.isArray(next.assignees) && next.assignees.length > 0) {
    const syncedAssignees = next.assignees.map((entry) => {
      const row = entry && typeof entry === 'object' ? { ...entry } : {};
      const rowUserId = String(row.userId || '').trim();
      if (rowUserId !== safeUserId) return row;
      if (safeDisplayName && String(row.name || '').trim() !== safeDisplayName) {
        row.name = safeDisplayName;
        changed = true;
      }
      if (safeEmail && normalizeIdentityEmail(row.email) !== safeEmail) {
        row.email = safeEmail;
        changed = true;
      }
      return row;
    });
    if (changed) next.assignees = syncedAssignees;
  }

  if (String(next.assigneeUserId || '').trim() === safeUserId) {
    if (safeDisplayName && String(next.assignee || '').trim() !== safeDisplayName) {
      next.assignee = safeDisplayName;
      changed = true;
    }
  }

  return { task: next, changed };
}

function syncTaskAssigneeSnapshotsWithIdentityMap(task, identityByUserId) {
  if (!task || typeof task !== 'object') return { task, changed: false };
  if (!(identityByUserId instanceof Map) || identityByUserId.size === 0) return { task, changed: false };
  let changed = false;
  const next = { ...task };

  if (Array.isArray(next.assignees) && next.assignees.length > 0) {
    const syncedAssignees = next.assignees.map((entry) => {
      const row = entry && typeof entry === 'object' ? { ...entry } : {};
      const rowUserId = String(row.userId || '').trim();
      if (!rowUserId) return row;
      const identity = identityByUserId.get(rowUserId);
      if (!identity) return row;
      const mappedName = String(identity.name || '').trim();
      const mappedEmail = normalizeIdentityEmail(identity.email || '');
      if (mappedName && String(row.name || '').trim() !== mappedName) {
        row.name = mappedName;
        changed = true;
      }
      if (mappedEmail && normalizeIdentityEmail(row.email) !== mappedEmail) {
        row.email = mappedEmail;
        changed = true;
      }
      return row;
    });
    if (changed) next.assignees = syncedAssignees;
  }

  const legacyUserId = String(next.assigneeUserId || '').trim();
  if (legacyUserId) {
    const identity = identityByUserId.get(legacyUserId);
    const mappedName = String(identity?.name || '').trim();
    if (mappedName && String(next.assignee || '').trim() !== mappedName) {
      next.assignee = mappedName;
      changed = true;
    }
  }

  return { task: next, changed };
}

async function hardSyncIdentitySnapshotsForUser(userId, displayName, email = '') {
  const safeUserId = String(userId || '').trim();
  const safeDisplayName = String(displayName || '').trim();
  if (!safeUserId || !safeDisplayName) {
    return { updatedLocalStates: 0, updatedLocalTasks: 0, updatedGlobalTasks: 0 };
  }

  let updatedLocalStates = 0;
  let updatedLocalTasks = 0;
  await queueStateUpdate(async () => {
    const localStates = await getAllDecrypted('localState', 'projectId');
    for (const stateRow of (localStates || [])) {
      if (!stateRow || typeof stateRow !== 'object') continue;
      const nextState = { ...stateRow };
      let rowChanged = false;

      if (Array.isArray(nextState.members) && nextState.members.length > 0) {
        const nextMembers = nextState.members.map((member) => {
          const row = member && typeof member === 'object' ? { ...member } : {};
          if (String(row.userId || '').trim() !== safeUserId) return row;
          if (String(row.displayName || '').trim() === safeDisplayName) return row;
          row.displayName = safeDisplayName;
          rowChanged = true;
          return row;
        });
        if (rowChanged) nextState.members = nextMembers;
      }

      if (Array.isArray(nextState.tasks) && nextState.tasks.length > 0) {
        const nextTasks = nextState.tasks.map((task) => {
          const synced = syncTaskAssigneeSnapshotsForUser(task, safeUserId, safeDisplayName, email);
          if (synced.changed) {
            rowChanged = true;
            updatedLocalTasks += 1;
          }
          return synced.task;
        });
        if (rowChanged) nextState.tasks = nextTasks;
      }

      if (!rowChanged) continue;
      nextState.updatedAt = Date.now();
      await putEncrypted('localState', nextState, 'projectId');
      updatedLocalStates += 1;
    }
  });

  let updatedGlobalTasks = 0;
  const globalTasks = await getAllDecrypted('globalTasks', 'id');
  for (const task of (globalTasks || [])) {
    const synced = syncTaskAssigneeSnapshotsForUser(task, safeUserId, safeDisplayName, email);
    if (!synced.changed) continue;
    const nextTask = { ...synced.task, updatedAt: Date.now() };
    await nexusApi.tasks.saveStandaloneRecord(nextTask);
    updatedGlobalTasks += 1;
  }

  return { updatedLocalStates, updatedLocalTasks, updatedGlobalTasks };
}

async function hardSyncIdentitySnapshotsForAllUsers() {
  const [users, directoryUsers] = await Promise.all([
    getAllDecrypted('users', 'userId'),
    getAllDecrypted('directoryUsers', 'userId')
  ]);

  const identityByUserId = new Map();
  const mergeIdentity = (userId, name, email = '') => {
    const id = String(userId || '').trim();
    if (!id) return;
    const cleanName = String(name || '').trim();
    const cleanEmail = normalizeIdentityEmail(email);
    const existing = identityByUserId.get(id) || { userId: id, name: '', email: '' };
    identityByUserId.set(id, {
      userId: id,
      name: cleanName || existing.name || fallbackDirectoryName(id),
      email: cleanEmail || existing.email || ''
    });
  };

  (directoryUsers || []).forEach((row) => {
    mergeIdentity(row?.userId, row?.name, row?.email || '');
  });
  (users || []).forEach((row) => {
    mergeIdentity(row?.userId, row?.name, row?.email || '');
  });
  if (currentUser?.userId) {
    mergeIdentity(currentUser.userId, currentUser.name, currentUser.email || '');
  }

  if (identityByUserId.size === 0) {
    return {
      usersResolved: 0,
      updatedLocalStates: 0,
      updatedLocalMembers: 0,
      updatedLocalTasks: 0,
      updatedGlobalTasks: 0,
      updatedWorkflowAgents: 0
    };
  }

  let updatedLocalStates = 0;
  let updatedLocalMembers = 0;
  let updatedLocalTasks = 0;
  await queueStateUpdate(async () => {
    const localStates = await getAllDecrypted('localState', 'projectId');
    for (const stateRow of (localStates || [])) {
      if (!stateRow || typeof stateRow !== 'object') continue;
      const nextState = { ...stateRow };
      let rowChanged = false;

      if (Array.isArray(nextState.members) && nextState.members.length > 0) {
        nextState.members = nextState.members.map((member) => {
          const row = member && typeof member === 'object' ? { ...member } : {};
          const id = String(row.userId || '').trim();
          if (!id) return row;
          const identity = identityByUserId.get(id);
          if (!identity) return row;
          const mappedName = String(identity.name || '').trim();
          if (mappedName && String(row.displayName || '').trim() !== mappedName) {
            row.displayName = mappedName;
            rowChanged = true;
            updatedLocalMembers += 1;
          }
          return row;
        });
      }

      if (Array.isArray(nextState.tasks) && nextState.tasks.length > 0) {
        nextState.tasks = nextState.tasks.map((task) => {
          const synced = syncTaskAssigneeSnapshotsWithIdentityMap(task, identityByUserId);
          if (synced.changed) {
            rowChanged = true;
            updatedLocalTasks += 1;
          }
          return synced.task;
        });
      }

      if (!rowChanged) continue;
      nextState.updatedAt = Date.now();
      await putEncrypted('localState', nextState, 'projectId');
      updatedLocalStates += 1;
    }
  });

  let updatedGlobalTasks = 0;
  const globalTasks = await getAllDecrypted('globalTasks', 'id');
  for (const task of (globalTasks || [])) {
    const synced = syncTaskAssigneeSnapshotsWithIdentityMap(task, identityByUserId);
    if (!synced.changed) continue;
    const nextTask = { ...synced.task, updatedAt: Date.now() };
    await nexusApi.tasks.saveStandaloneRecord(nextTask);
    updatedGlobalTasks += 1;
  }

  const renamedAgents = [];
  const workflowAgents = await getAllDecrypted('workflowAgents', 'id');
  for (const agent of (workflowAgents || [])) {
    if (!agent || typeof agent !== 'object') continue;
    const userId = String(agent?.metadata?.userId || '').trim();
    if (!userId) continue;
    const identity = identityByUserId.get(userId);
    if (!identity) continue;
    let changed = false;
    const nextAgent = { ...agent };
    const mappedName = String(identity.name || '').trim();
    const mappedEmail = normalizeIdentityEmail(identity.email || '');
    if (mappedName && String(nextAgent.displayName || '').trim() !== mappedName) {
      nextAgent.displayName = mappedName;
      changed = true;
    }
    if (mappedEmail && normalizeIdentityEmail(nextAgent.email) !== mappedEmail) {
      nextAgent.email = mappedEmail;
      changed = true;
    }
    if (!changed) continue;
    renamedAgents.push(nextAgent);
  }
  if (renamedAgents.length) await changeSharedRows(['workflowAgents'], (tx) => renamedAgents.forEach((agent) => tx.put('workflowAgents', agent)));

  return {
    usersResolved: identityByUserId.size,
    updatedLocalStates,
    updatedLocalMembers,
    updatedLocalTasks,
    updatedGlobalTasks,
    updatedWorkflowAgents: renamedAgents.length
  };
}

function normalizeHardSyncGlobalAuditEntries(value) {
  return (Array.isArray(value) ? value : [])
    .map((entry) => {
      const row = entry && typeof entry === 'object' ? entry : {};
      return {
        id: String(row.id || `audit-${uuidv4()}`).trim(),
        createdAt: Number(row.createdAt || 0) || Date.now(),
        status: String(row.status || 'success').trim() || 'success',
        adminUserId: String(row.adminUserId || '').trim(),
        adminName: String(row.adminName || '').trim(),
        errorMessage: String(row.errorMessage || '').trim(),
        stats: {
          usersResolved: Number(row.stats?.usersResolved || 0) || 0,
          updatedLocalStates: Number(row.stats?.updatedLocalStates || 0) || 0,
          updatedLocalMembers: Number(row.stats?.updatedLocalMembers || 0) || 0,
          updatedLocalTasks: Number(row.stats?.updatedLocalTasks || 0) || 0,
          updatedGlobalTasks: Number(row.stats?.updatedGlobalTasks || 0) || 0,
          updatedWorkflowAgents: Number(row.stats?.updatedWorkflowAgents || 0) || 0
        }
      };
    })
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
}

async function getHardSyncGlobalAuditEntries() {
  const row = await getDecrypted('appSettings', HARD_SYNC_GLOBAL_AUDIT_SETTINGS_KEY, 'key');
  return normalizeHardSyncGlobalAuditEntries(row?.entries || []);
}

function formatHardSyncGlobalAuditStats(stats) {
  return [
    `${Number(stats?.usersResolved || 0)} utilisateur(s)`,
    `${Number(stats?.updatedLocalMembers || 0)} membre(s)`,
    `${Number(stats?.updatedLocalTasks || 0)} tâche(s) projet`,
    `${Number(stats?.updatedGlobalTasks || 0)} tâche(s) globale(s)`,
    `${Number(stats?.updatedWorkflowAgents || 0)} agent(s) workflow`
  ].join(' • ');
}

async function appendHardSyncGlobalAuditEntry(payload = {}) {
  const existing = await getHardSyncGlobalAuditEntries();
  const entry = {
    id: `hard-sync-global-audit-${uuidv4()}`,
    createdAt: Date.now(),
    status: String(payload.status || 'success').trim() || 'success',
    adminUserId: String(payload.adminUserId || currentUser?.userId || '').trim(),
    adminName: String(payload.adminName || currentUser?.name || '').trim(),
    errorMessage: String(payload.errorMessage || '').trim(),
    stats: {
      usersResolved: Number(payload.stats?.usersResolved || 0) || 0,
      updatedLocalStates: Number(payload.stats?.updatedLocalStates || 0) || 0,
      updatedLocalMembers: Number(payload.stats?.updatedLocalMembers || 0) || 0,
      updatedLocalTasks: Number(payload.stats?.updatedLocalTasks || 0) || 0,
      updatedGlobalTasks: Number(payload.stats?.updatedGlobalTasks || 0) || 0,
      updatedWorkflowAgents: Number(payload.stats?.updatedWorkflowAgents || 0) || 0
    }
  };
  const nextEntries = normalizeHardSyncGlobalAuditEntries([entry, ...existing]).slice(0, HARD_SYNC_GLOBAL_AUDIT_MAX_ENTRIES);
  await putEncrypted('appSettings', {
    key: HARD_SYNC_GLOBAL_AUDIT_SETTINGS_KEY,
    entries: nextEntries,
    updatedAt: Date.now()
  }, 'key');
  return entry;
}

/** Remet à jour partout les noms et e-mails recopiés dans les membres, les tâches et les agents. */
async function refreshIdentitiesEverywhere() {
  const confirmed = await window.TaskMDAUI.askConfirm(
    'Mettre à jour les noms et e-mails partout ?\n\nLes membres, les tâches et les agents reprendront les noms et e-mails actuels de chaque personne.',
    { confirmLabel: 'Mettre à jour' }
  );
  if (!confirmed) return;
  await runWithLoading(async () => {
    try {
      const stats = await hardSyncIdentitySnapshotsForAllUsers();
      await appendHardSyncGlobalAuditEntry({ status: 'success', stats });
      await refreshKnownUsersCache();
      showToast(`Mise à jour terminée : ${formatHardSyncGlobalAuditStats(stats)}`);
    } catch (error) {
      console.error('Global hard sync failed:', error);
      await appendHardSyncGlobalAuditEntry({ status: 'failed', errorMessage: String(error?.message || error) });
      showToast('La mise à jour n’a pas pu se terminer');
    }
  });
}

async function showIdentityRefreshHistory() {
  const lines = (await getHardSyncGlobalAuditEntries()).slice(0, 8).map((entry) => {
    const when = new Date(entry.createdAt).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
    const result = entry.status === 'success' ? formatHardSyncGlobalAuditStats(entry.stats) : `Échec : ${entry.errorMessage}`;
    return `${when}, par ${entry.adminName || fallbackDirectoryName(entry.adminUserId)}\n${result}`;
  });
  void window.TaskMDAUI.tell('Mises à jour des noms et e-mails', lines.join('\n\n'));
}

async function saveUserProfile({ name, email, job, photo }) {
  if (email && !isValidEmailAddress(email)) {
    showToast('Cette adresse e-mail n’est pas valable');
    return false;
  }
  const changes = Object.entries({ name, email, workflowAgentRole: job, avatarDataUrl: photo }).filter(([, value]) => value !== undefined);
  Object.assign(currentUser, Object.fromEntries(changes));
  await putEncrypted('users', currentUser, 'userId');
  await upsertDirectoryUser({
    userId: currentUser.userId,
    name: currentUser.name,
    email: currentUser.email || '',
    source: 'user_rename',
    lastSeenAt: Date.now()
  });
  await refreshKnownUsersCache();
  await saveEncryptedConfig();
  if (photo === undefined) {
    await upsertWorkflowAgentFromCurrentUserProfile();
    await hardSyncIdentitySnapshotsForUser(currentUser.userId, currentUser.name, currentUser.email || '');
  }
  updateUserInfo();
  return true;
}

async function changePassword() {
  const answer = await window.TaskMDAUI.ask({
    title: 'Changer de mot de passe',
    text: 'Une nouvelle clé de récupération vous sera donnée ensuite : l’ancienne ne fonctionnera plus.',
    fields: [
      { name: 'current', label: 'Mot de passe actuel', type: 'password', required: true },
      { name: 'password', label: 'Nouveau mot de passe (8 caractères au moins)', type: 'password', required: true },
      { name: 'confirmation', label: 'Nouveau mot de passe, une seconde fois', type: 'password', required: true }
    ],
    validate: ({ password, confirmation }) => {
      if (password.length < 8) return 'Le nouveau mot de passe doit contenir au moins 8 caractères.';
      return password === confirmation ? '' : 'Les deux nouveaux mots de passe ne sont pas identiques.';
    },
    confirmLabel: 'Changer'
  });
  if (!answer) return;
  await runWithLoading(async () => {
    if (!await window.TaskMDACrypto.verifyPassword(answer.current)) {
      showToast('Le mot de passe actuel n’est pas le bon');
      return;
    }
    const { recoveryCode } = await window.TaskMDACrypto.rotatePassword(answer.password);
    dismissRecoveryKeyWarning();
    showRecoveryKeyInstructions(recoveryCode, 'Mot de passe changé : nouvelle clé de récupération');
  });
}

async function renewRecoveryKey() {
  if (window.TaskMDACrypto.hasRecoveryKey() && !await window.TaskMDAUI.askConfirm(
    'Créer une nouvelle clé de récupération ?\n\nL’ancienne ne fonctionnera plus.', { confirmLabel: 'Créer' }
  )) return;
  showRecoveryKeyInstructions(await window.TaskMDACrypto.setupRecoveryForCurrentKey(), 'Nouvelle clé de récupération');
  dismissRecoveryKeyWarning();
}

const RECOVERY_KEY_WARNING = 'recovery-key';

/** Une clé de récupération créée avant décembre 2026 a pu cesser de fonctionner, sans que rien ne permette de le savoir. */
function warnAboutRecoveryKey() {
  if (!window.TaskMDACrypto.hasRecoveryKey() || window.TaskMDACrypto.isRecoveryKeyCurrent()) return;
  if (notifications.some((item) => item.dedupeKey === RECOVERY_KEY_WARNING)) return;
  addNotification('Clé de récupération', 'La vôtre est ancienne et ne fonctionne peut-être plus. Créez-en une nouvelle dans Réglages › Mot de passe et sauvegarde.', null, {
    actorName: 'Système', allowSelf: true, targetView: 'profile', dedupeKey: RECOVERY_KEY_WARNING
  });
}

function dismissRecoveryKeyWarning() {
  notifications = notifications.filter((item) => item.dedupeKey !== RECOVERY_KEY_WARNING);
  saveNotifications();
  renderNotifications();
}

async function importBackupFromSettings(file) {
  const confirmed = await window.TaskMDAUI.askConfirm(
    'Restaurer cette sauvegarde ?\n\nElle remplacera les données actuelles de ce poste.', { confirmLabel: 'Restaurer', danger: true }
  );
  if (confirmed) await runWithLoading(() => restoreBackupFile(file));
}
