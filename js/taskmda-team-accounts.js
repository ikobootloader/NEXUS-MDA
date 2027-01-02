/**
 * Compte : dossier, déconnexion, profil, mot de passe, mise à jour des noms.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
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
    stopBackgroundWork();
    window.TaskMDACrypto.lock();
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

/** Identifiant de mention pas encore pris : « lea.martin », puis « lea.martin.2 ». */
function buildUniqueWorkflowAgentHandle(name, agents) {
  const base = normalizeMentionHandle(name) || 'agent';
  const taken = new Set(agents.map(({ handle }) => handle));
  let handle = base;
  for (let suffix = 2; taken.has(handle); suffix += 1) handle = `${base}.${suffix}`;
  return handle;
}

/** Met à jour l'agent Workflow de la personne d'après son profil, ou le crée si elle a indiqué sa fonction. */
async function upsertWorkflowAgentFromCurrentUserProfile() {
  const { userId } = currentUser;
  const clean = (value) => String(value || '').trim();
  const displayName = clean(currentUser.name) || fallbackDirectoryName(userId);
  const title = clean(currentUser.workflowAgentRole);
  const email = normalizeIdentityEmail(currentUser.email);
  const agents = await getAllDecrypted('workflowAgents', 'id');
  const mine = agents.filter(({ metadata }) => metadata?.userId === userId);
  if (!mine.length && !title) return;
  // Une fonction connue du référentiel y rattache l'agent ; sinon, elle reste une saisie libre et le rattachement ne change pas.
  const job = title && (await getAllDecrypted('workflowJobTitles', 'id')).find((row) => row.active !== false && normalizeSearch(row.name).trim() === normalizeSearch(title));
  if (!mine.length) {
    const now = Date.now();
    mine.push({
      id: `wf-agent-${uuidv4()}`, displayName, handle: buildUniqueWorkflowAgentHandle(displayName, agents), title, titleRefId: job?.id || null, email,
      serviceId: null, groupIds: [], managerAgentId: null, mission: '', responsibilities: [], skills: [], tools: [], canEditWorkflow: false,
      metadata: { userId, source: 'profile_auto_link' }, createdAt: now, updatedAt: now
    });
  }
  const changed = mine.map((agent) => {
    const next = { ...correctRow(agent, { displayName, titleRefId: job?.id }), ...((agent.email || '') !== email && { email }) };
    // Intitulé choisi par la personne elle-même : il ne doit pas changer ses droits.
    return title && title !== clean(agent.title) ? { ...next, title, canEditWorkflow: window.TaskMDAWorkflow.canAgentEditWorkflow(agent) } : next;
  }).filter((agent) => !agents.includes(agent) && JSON.stringify(agent) !== JSON.stringify(agents.find(({ id }) => id === agent.id)));
  if (changed.length) await changeSharedRows(['workflowAgents'], (tx) => changed.forEach((agent) => tx.put('workflowAgents', agent)));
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

const HARD_SYNC_COUNTS = { usersResolved: 'utilisateur(s)', updatedLocalMembers: 'membre(s)', updatedLocalTasks: 'tâche(s) projet', updatedGlobalTasks: 'tâche(s) globale(s)', updatedWorkflowAgents: 'agent(s) workflow' };
const formatHardSyncGlobalAuditStats = (stats) => Object.entries(HARD_SYNC_COUNTS).map(([name, label]) => `${stats?.[name] || 0} ${label}`).join(' • ');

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
    text: `Au moins ${window.TaskMDACrypto.PASSWORD_RULE}. Une nouvelle clé de récupération vous sera donnée ensuite : l’ancienne ne fonctionnera plus.`,
    fields: [
      { name: 'current', label: 'Mot de passe actuel', type: 'password', required: true },
      { name: 'password', label: 'Nouveau mot de passe', type: 'password', required: true },
      { name: 'confirmation', label: 'Nouveau mot de passe, une seconde fois', type: 'password', required: true }
    ],
    validate: ({ password, confirmation }) => {
      if (password !== confirmation) return 'Les deux nouveaux mots de passe ne sont pas identiques.';
      return window.TaskMDACrypto.explainWeakPassword(password);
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
    dismissWarnings(RECOVERY_KEY_WARNING, WEAK_PASSWORD_WARNING);
    showRecoveryKeyInstructions(recoveryCode, 'Mot de passe changé : nouvelle clé de récupération');
  });
}

async function renewRecoveryKey() {
  if (window.TaskMDACrypto.hasRecoveryKey() && !await window.TaskMDAUI.askConfirm(
    'Créer une nouvelle clé de récupération ?\n\nL’ancienne ne fonctionnera plus.', { confirmLabel: 'Créer' }
  )) return;
  showRecoveryKeyInstructions(await window.TaskMDACrypto.setupRecoveryForCurrentKey(), 'Nouvelle clé de récupération');
  dismissWarnings(RECOVERY_KEY_WARNING);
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

const WEAK_PASSWORD_WARNING = 'weak-password';

/** Mot de passe choisi avant la règle actuelle : il ouvre toujours la session, mais se devinerait sur une copie des données. */
function warnAboutWeakPassword() {
  if (notifications.some((item) => item.dedupeKey === WEAK_PASSWORD_WARNING)) return;
  addNotification('Mot de passe à renforcer', `Le vôtre est trop facile à deviner. Changez-le dans Réglages › Mot de passe et sauvegarde : au moins ${window.TaskMDACrypto.PASSWORD_RULE}.`, null, {
    actorName: 'Système', allowSelf: true, targetView: 'profile', dedupeKey: WEAK_PASSWORD_WARNING
  });
}

function dismissWarnings(...keys) {
  updateNotifications(notifications.filter(({ dedupeKey }) => !keys.includes(dedupeKey)));
}

async function importBackupFromSettings(file) {
  const confirmed = await window.TaskMDAUI.askConfirm(
    'Restaurer cette sauvegarde ?\n\nElle remplacera les données actuelles de ce poste.', { confirmLabel: 'Restaurer', danger: true }
  );
  if (confirmed) await runWithLoading(() => restoreBackupFile(file));
}
