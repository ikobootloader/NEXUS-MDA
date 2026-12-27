/**
 * Compte : dossier, déconnexion, profil, mot de passe, mise à jour des noms.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
 */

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
    const joined = [];
    await runWithLoading(async () => {
      for (const id of projectId ? [projectId] : await listLockedSharedProjectIds()) {
        try {
          joined.push(await attachSharedProjectKeyFromPassphrase(id, passphrase.trim()));
        } catch (error) {
          if (error.message !== SHARED_KEY_REJECTED) throw error;
        }
      }
    });
    if (!joined.length) return 'Cette phrase secrète n’ouvre aucun projet du dossier partagé. Si elle a été remplacée, demandez une invitation à un responsable du projet.';
    const loaded = joined.some((count) => count > 0);
    showToast(!loaded ? 'Phrase enregistrée. Le projet se chargera dès que ses données seront dans le dossier'
      : joined.length > 1 ? `${joined.length} projets rejoints` : 'Projet rejoint');
    return '';
  } catch (error) {
    console.error('Shared project attach failed:', error);
    return 'Impossible de rejoindre le projet : le dossier partagé ne répond pas.';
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
    stopPolling();
    stopDueReminders();
    stopBackupReminders();
    window.TaskMdaFileWatcher.stopAll();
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
  }
}

function buildUniqueWorkflowAgentHandle(baseLabel, existingAgents = []) {
  const raw = normalizeMentionHandle(baseLabel || 'agent');
  const taken = new Set(
    (Array.isArray(existingAgents) ? existingAgents : [])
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
  if (!userId) return;
  const displayName = String(currentUser?.name || fallbackDirectoryName(userId)).trim() || fallbackDirectoryName(userId);
  const desiredRole = String(currentUser?.workflowAgentRole || '').trim();
  const desiredEmail = String(currentUser?.email || '').trim().toLowerCase();
  const existingAgents = await getAllDecrypted('workflowAgents', 'id');
  // Rôle reconnu dans le référentiel des postes → rattachement (sinon, saisie libre seule ; rattachement existant conservé).
  const referentialJobTitle = findReferentialJobTitle(await getAllDecrypted('workflowJobTitles', 'id'), desiredRole);
  const linkedAgents = (existingAgents || []).filter((row) => String(row?.metadata?.userId || '').trim() === userId);

  if (!linkedAgents.length && !desiredRole) return;

  if (linkedAgents.length) {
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
      if (changed) changedAgents.push(next);
    }
    if (changedAgents.length) await changeSharedRows(['workflowAgents'], (tx) => changedAgents.forEach((agent) => tx.put('workflowAgents', agent)));
    return;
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
}

function normalizeIdentityEmail(value) {
  return String(value || '').trim().toLowerCase();
}

/** La fiche, ou sa copie corrigée si l'une de ces valeurs a changé ; une valeur vide n'efface rien. */
function correctRow(row, values) {
  const changes = Object.entries(values).filter(([key, value]) => value && row[key] !== value);
  return changes.length ? { ...row, ...Object.fromEntries(changes) } : row;
}

function correctTaskPeople(task, identities) {
  const next = correctRow(task, { assignee: identities.get(task.assigneeUserId)?.name });
  const assignees = (task.assignees || []).map((person) => correctRow(person, identities.get(person.userId) || {}));
  return assignees.some((person, index) => person !== task.assignees[index]) ? { ...next, assignees } : next;
}

/** Corrige les noms et e-mails recopiés dans les membres, les tâches et les agents ; `identities` : identifiant → `{ name, email }`. */
async function syncIdentities(identities) {
  const stats = { usersResolved: identities.size, updatedLocalMembers: 0, updatedLocalTasks: 0, updatedGlobalTasks: 0, updatedWorkflowAgents: 0 };
  const correctAll = (rows = [], counter, correct) => rows.map((row) => {
    const next = correct(row);
    if (next !== row) stats[counter] += 1;
    return next;
  });
  await queueStateUpdate(async () => {
    for (const state of await getAllDecrypted('localState', 'projectId')) {
      const before = stats.updatedLocalMembers + stats.updatedLocalTasks;
      const members = correctAll(state.members, 'updatedLocalMembers', (member) => correctRow(member, { displayName: identities.get(member.userId)?.name }));
      const tasks = correctAll(state.tasks, 'updatedLocalTasks', (task) => correctTaskPeople(task, identities));
      if (stats.updatedLocalMembers + stats.updatedLocalTasks > before) await putEncrypted('localState', { ...state, members, tasks, updatedAt: Date.now() }, 'projectId');
    }
  });
  const globalTasks = await getAllDecrypted('globalTasks', 'id');
  for (const [index, task] of correctAll(globalTasks, 'updatedGlobalTasks', (row) => correctTaskPeople(row, identities)).entries()) {
    if (task !== globalTasks[index]) await nexusApi.tasks.saveStandaloneRecord({ ...task, updatedAt: Date.now() });
  }
  const agents = await getAllDecrypted('workflowAgents', 'id');
  const renamed = correctAll(agents, 'updatedWorkflowAgents', (agent) => {
    const { name, email } = identities.get(agent.metadata?.userId) || {};
    return correctRow(agent, { displayName: name, email });
  }).filter((agent, index) => agent !== agents[index]);
  if (renamed.length) await changeSharedRows(['workflowAgents'], (tx) => renamed.forEach((agent) => tx.put('workflowAgents', agent)));
  return stats;
}

/** Nom et e-mail actuels de chaque personne connue. */
async function readIdentities() {
  const identities = new Map();
  [...await getAllDecrypted('directoryUsers', 'userId'), ...await getAllDecrypted('users', 'userId'), currentUser].forEach(({ userId, name, email }) => {
    const known = identities.get(userId);
    identities.set(userId, { name: String(name || '').trim() || known?.name || '', email: normalizeIdentityEmail(email) || known?.email || '' });
  });
  return identities;
}

/** Dernières mises à jour, la plus récente d'abord. */
async function getHardSyncGlobalAuditEntries() {
  return (await getDecrypted('appSettings', HARD_SYNC_GLOBAL_AUDIT_SETTINGS_KEY, 'key'))?.entries || [];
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

async function appendHardSyncGlobalAuditEntry(result) {
  const entry = { id: `hard-sync-global-audit-${uuidv4()}`, createdAt: Date.now(), adminUserId: currentUser.userId, adminName: currentUser.name, ...result };
  await putEncrypted('appSettings', {
    key: HARD_SYNC_GLOBAL_AUDIT_SETTINGS_KEY,
    entries: [entry, ...await getHardSyncGlobalAuditEntries()].slice(0, HARD_SYNC_GLOBAL_AUDIT_MAX_ENTRIES),
    updatedAt: Date.now()
  }, 'key');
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
      const stats = await syncIdentities(await readIdentities());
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
  await rememberPeople([currentUser]);
  await refreshKnownUsersCache();
  await saveEncryptedConfig();
  if (photo === undefined) {
    await upsertWorkflowAgentFromCurrentUserProfile();
    await syncIdentities(new Map([[currentUser.userId, { name: currentUser.name, email: normalizeIdentityEmail(currentUser.email) }]]));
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
