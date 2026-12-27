/**
 * Dossier partagé : liaison, clés de projet et chiffrement des fichiers joints.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
 */

function isFileSystemSupported() {
  return 'showDirectoryPicker' in window;
}

function registerDuplicateTaskCreateDiagnostic(taskId, event, reason = 'duplicate-task-id') {
  const normalizedTaskId = String(taskId || '').trim();
  const normalizedEventId = String(event?.eventId || '').trim();
  if (!normalizedTaskId) return;
  const key = `${normalizedTaskId}:${reason}`;
  const now = Date.now();
  const marker = duplicateTaskCreateDiagnostics.get(key) || { count: 0, warnedAt: 0 };
  marker.count += 1;
  if ((now - Number(marker.warnedAt || 0)) > 120000) {
    console.warn('[TaskMDA][Diag] Duplicate CREATE_TASK ignored', {
      reason,
      projectId: String(event?.projectId || '').trim(),
      taskId: normalizedTaskId,
      eventId: normalizedEventId || null,
      author: String(event?.author || '').trim() || null,
      count: marker.count
    });
    marker.warnedAt = now;
  }
  duplicateTaskCreateDiagnostics.set(key, marker);
}

const FOLDER_ACCESS = { mode: 'readwrite' };

async function selectSharedFolder() {
  if (!isFileSystemSupported()) {
    throw new Error('File System Access API non supporté');
  }

  const savedHandle = await getSavedSharedFolderHandle();
  const dirHandle = await window.showDirectoryPicker({ id: 'nexus-mda-partage', ...FOLDER_ACCESS, ...(savedHandle && { startIn: savedHandle }) });
  const permission = await dirHandle.requestPermission(FOLDER_ACCESS);

  if (permission !== 'granted') {
    throw new Error('Permission refusée');
  }

  await saveSharedFolderHandle(dirHandle);

  debugLog('Shared folder selected:', dirHandle.name);
  return dirHandle;
}

async function saveSharedFolderHandle(handle) {
  if (!handle) return;
  try {
    const db = await openDB('taskmda-handles', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('handles')) {
          db.createObjectStore('handles', { keyPath: 'key' });
        }
      }
    });
    await runWithLoading(async () => db.put('handles', { key: 'sharedFolder', handle }));
  } catch (error) {
    console.warn('Could not save handle:', error);
  }
}

async function clearSavedSharedFolderHandle() {
  try {
    const db = await openDB('taskmda-handles', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('handles')) {
          db.createObjectStore('handles', { keyPath: 'key' });
        }
      }
    });
    await runWithLoading(async () => db.delete('handles', 'sharedFolder'));
  } catch (error) {
    console.warn('Could not clear saved handle:', error);
  }
}

async function registerProject(projectId) {
  if (!sharedFolderHandle) return;

  try {
    const projectsDir = await sharedFolderHandle.getDirectoryHandle('projects', { create: true });
    const projectDir = await projectsDir.getDirectoryHandle(projectId, { create: true });
    const eventsDir = await projectDir.getDirectoryHandle('events', { create: true });
    const snapshotsDir = await projectDir.getDirectoryHandle('snapshots', { create: true });

    projectFolders.set(projectId, { projectDir, eventsDir, snapshotsDir });
    debugLog('Project registered:', projectId);
  } catch (error) {
    console.error('Error registering project:', error);
  }
}

async function detectLegacySharedKeyFile(projectId) {
  if (!projectId) return false;
  const folders = projectFolders.get(projectId);
  if (!folders?.projectDir) return false;
  try {
    await folders.projectDir.getFileHandle('shared-key.json', { create: false });
    return true;
  } catch (error) {
    if (error?.name === 'NotFoundError') return false;
    console.warn('Unable to check legacy shared key file:', error);
    return false;
  }
}

async function refreshLocalSharedKeyProjectIds() {
  try {
    const rows = await getAllDecrypted('sharedKeys', 'projectId');
    localSharedKeyProjectIds.clear();
    projectKeysToRenew.clear();
    for (const row of rows || []) {
      const projectId = String(row?.projectId || '').trim();
      const sharedKey = String(row?.sharedKey || '').trim();
      if (projectId && sharedKey) {
        localSharedKeyProjectIds.add(projectId);
        if (row.renew) projectKeysToRenew.add(projectId);
      }
    }
  } catch (error) {
    console.warn('Unable to refresh local shared key cache:', error);
  }
}

async function hasEncryptedSharedEvents(projectId) {
  if (!projectId) return false;
  const folders = projectFolders.get(projectId);
  if (!folders?.eventsDir) return false;
  try {
    for await (const entry of folders.eventsDir.values()) {
      if (entry.kind !== 'file' || !entry.name.endsWith('.json')) continue;
      try {
        const file = await entry.getFile();
        const content = await file.text();
        const wrapper = JSON.parse(content || '{}');
        if (wrapper?.version === 'v1-e2e-encrypted' && typeof wrapper?.encrypted === 'string') {
          return true;
        }
      } catch (_) {
        // ignorer fichiers invalides
      }
    }
  } catch (error) {
    console.warn('Unable to inspect shared events encryption format:', error);
  }
  return false;
}

/** Importe les clés d'un projet : l'actuelle, puis les anciennes, nécessaires pour relire son historique. */
function importProjectKeys({ sharedKey, previousKeys = [] }) {
  return Promise.all([sharedKey, ...previousKeys].map((key) => window.TaskMDACrypto.importSharedKey(key)));
}

async function decryptWithProjectKeys(encrypted, keys, decrypt = window.TaskMDACrypto.decryptWithSharedKey) {
  let refused = null;
  for (const key of keys) {
    try {
      return await decrypt(encrypted, key);
    } catch (error) {
      if (error?.name !== 'OperationError' && error?.name !== 'DataError') throw error;
      refused = error;
    }
  }
  throw refused;
}

const MAX_ENCRYPTED_FILE_SIZE = 300 * 1024 * 1024;

function refuseFile(message) {
  return Object.assign(new Error(message), { name: 'FileRefusedError' });
}

const PRIVATE_FILE_KEY_PREFIX = 'file-key:';

async function readPrivateFileKey(projectId) {
  return (await getDecrypted('appSettings', PRIVATE_FILE_KEY_PREFIX + projectId, 'key'))?.fileKey || null;
}

/** Clé des fichiers d'un projet privé, créée au premier fichier. Elle ne quitte ce poste que dans ses sauvegardes. */
function getPrivateFileKey(projectId) {
  return navigator.locks.request('taskmda-file-key', async () => {
    const known = await readPrivateFileKey(projectId);
    if (known) return known;
    const fileKey = await window.TaskMDACrypto.exportSharedKey(await window.TaskMDACrypto.generateSharedKey());
    await putEncrypted('appSettings', { key: PRIVATE_FILE_KEY_PREFIX + projectId, fileKey }, 'key');
    return fileKey;
  });
}

async function getTeamFileKey() {
  const { state, key } = await teamExchange.getKey();
  if (state === 'locked') throw refuseFile('Saisissez d’abord le mot de passe d’équipe (Réglages › Dossier partagé)');
  return key;
}

/**
 * Clé pour chiffrer un fichier : celle du projet, ou celle de l'équipe hors projet (`global`). `null` seulement hors
 * projet, si l'équipe n'a pas de mot de passe : un fichier de projet n'est jamais écrit en clair.
 */
async function getFileEncryptionKey(owner) {
  if (owner === 'global') return getTeamFileKey();
  const project = (await getProjectState(owner, { ignoreAccessCheck: true }))?.project;
  if (!project) throw refuseFile('Fichier non ajouté : projet introuvable sur ce poste');
  if (project.sharingMode !== 'shared') return window.TaskMDACrypto.importSharedKey(await getPrivateFileKey(owner));
  const row = await getDecrypted('sharedKeys', owner, 'projectId');
  if (!row?.sharedKey) throw refuseFile('Fichier non ajouté : ce poste n’a pas la clé du projet partagé');
  return window.TaskMDACrypto.importSharedKey(row.sharedKey);
}

/** Toutes les clés qui ont pu servir : un projet a pu changer de clé, ou passer de privé à partagé. */
async function getFileDecryptionKeys(owner) {
  if (owner === 'global') return [await getTeamFileKey()].filter(Boolean);
  const row = await getDecrypted('sharedKeys', owner, 'projectId');
  const privateKey = await readPrivateFileKey(owner);
  return [
    ...(row?.sharedKey ? await importProjectKeys(row) : []),
    ...(privateKey ? [await window.TaskMDACrypto.importSharedKey(privateKey)] : [])
  ];
}

window.TaskMDADocumentStorage.useProtection({
  async encrypt(owner, file) {
    const key = await getFileEncryptionKey(owner);
    if (!key) return null;
    // Au-delà, l'application ne saurait plus rouvrir le fichier.
    if (file.size > MAX_ENCRYPTED_FILE_SIZE) throw refuseFile(`« ${file.name} » est trop volumineux pour être chiffré (300 Mo maximum)`);
    return window.TaskMDACrypto.encryptBytesWithSharedKey(await file.arrayBuffer(), key);
  },
  async decrypt(owner, bytes) {
    const keys = await getFileDecryptionKeys(owner);
    if (!keys.length) throw new Error('Clé du projet absente de ce poste');
    return decryptWithProjectKeys(bytes, keys, window.TaskMDACrypto.decryptBytesWithSharedKey);
  }
});

/** Chemins de tous les fichiers cités par un enregistrement : documents, pièces jointes de tâches et de messages. */
function listStoragePaths(record) {
  const paths = new Set();
  JSON.stringify(record, (_, value) => {
    if (value?.storageMode === 'fs' && value.storagePath) paths.add(value.storagePath);
    return value;
  });
  return paths;
}

/** Tout ce qui cite des fichiers sur ce poste, et pour chaque chemin, les projets qui le citent (`global` hors projet). */
async function readFileOwners() {
  const stores = ['localState', 'globalTasks', 'globalDocs', 'globalNotes', 'globalPosts', 'globalMessages'];
  const records = (await Promise.all(stores.map((storeName) => getAllDecrypted(storeName, DATA_EXPORT_STORES[storeName])))).flat();
  const ownersByPath = new Map();
  for (const record of records) {
    const owner = record.project?.projectId || 'global';
    listStoragePaths(record).forEach((path) => ownersByPath.set(path, (ownersByPath.get(path) || new Set()).add(owner)));
  }
  // Un fichier cité à deux endroits garde sa clé : en changer le rendrait illisible à ceux qui n'ont que l'autre lien.
  const files = [...ownersByPath].filter(([, owners]) => owners.size === 1).map(([storagePath, [owner]]) => ({ owner, storagePath }));
  return { files, states: records.filter((record) => record.project) };
}

/** La personne peut-elle chiffrer les anciens fichiers de ce projet ? Partagé, c'est l'affaire de ses responsables. */
async function canEncryptFilesOf(state) {
  const { projectId, sharingMode } = state.project;
  if (!filterVisibleProjectStates([state]).length) return false;
  if (sharingMode !== 'shared') return true;
  return isProjectManagerOrOwner(state) && !!(await getDecrypted('sharedKeys', projectId, 'projectId'))?.sharedKey;
}

/** Fichiers encore en clair dans le dossier partagé, que la personne peut chiffrer. */
async function listReadableFiles() {
  const { files, states } = await readFileOwners();
  const encryptable = new Set((await teamExchange.getKey()).state === 'ready' ? ['global'] : []);
  for (const state of states) if (await canEncryptFilesOf(state)) encryptable.add(state.project.projectId);
  const found = [];
  for (const file of files) {
    if (!encryptable.has(file.owner)) continue;
    try {
      if (!await window.TaskMDADocumentStorage.isFileSealed(sharedFolderHandle, file.storagePath)) found.push(file);
    } catch (error) {
      if (error.name !== 'NotFoundError') throw error;
    }
  }
  return found;
}

/** Chiffre ces fichiers sur place avec la clé actuelle ; renvoie le nombre de ceux qui n'ont pas pu l'être. */
async function encryptFiles(files) {
  let failed = 0;
  for (const { owner, storagePath } of files) {
    try {
      await window.TaskMDADocumentStorage.sealStoredFile(sharedFolderHandle, storagePath, owner);
    } catch (error) {
      if (error.name === 'NotFoundError') continue;
      console.warn('File encryption failed:', storagePath, error);
      failed += 1;
    }
  }
  return failed;
}

/** Projet qui devient partagé : ses fichiers, chiffrés ou non jusqu'ici, passent à la clé que ses membres recevront. */
async function prepareFilesForMembers(projectId) {
  return encryptFiles((await readFileOwners()).files.filter((file) => file.owner === projectId));
}

/** Pièces jointes recopiées pour un autre projet : ses membres n'ont pas la clé du projet d'origine. */
function copyAttachmentsToProject(attachments, projectId) {
  return Promise.all(attachments.map(async (attachment) => {
    if (attachment.storageMode !== 'fs' || !sharedFolderHandle) return attachment;
    try {
      const content = await window.TaskMDADocumentStorage.readFile(sharedFolderHandle, attachment.storagePath);
      const file = new File([content], attachment.name, { type: attachment.type });
      return { ...attachment, ...await window.TaskMDADocumentStorage.writeFile(sharedFolderHandle, file, { rubric: 'task-attachment', scope: 'project', projectId }) };
    } catch (error) {
      console.warn('Attachment copy failed:', attachment.storagePath, error);
      return attachment;
    }
  }));
}

/** Réglages › Dossier partagé : chiffre les fichiers versés avant que l'application ne le fasse d'office. */
async function encryptOlderFiles() {
  if (!sharedFolderHandle) return showToast('Reliez d’abord un dossier partagé');
  const files = await runWithLoading(listReadableFiles);
  if (!files.length) {
    const isTeamProtected = teamExchange.getState() === 'ready';
    return showToast(`Aucun fichier à chiffrer${isTeamProtected ? '' : '. Ceux hors projet demandent d’abord un mot de passe d’équipe.'}`);
  }
  const projectIds = [...new Set(files.map((file) => file.owner))].filter((owner) => owner !== 'global');
  const late = new Set((await Promise.all(projectIds.map((projectId) => listMembersMissingUpdate(projectId)))).flat());
  const many = files.length > 1;
  const accepted = await window.TaskMDAUI.askConfirm(
    `Chiffrer ${many ? `${files.length} fichiers` : 'un fichier'} ?\n`
    + 'Les fichiers d’un projet ne s’ouvriront plus que pour ses membres, les autres pour l’équipe. Ils s’ouvriront depuis l’application, et non plus depuis l’Explorateur Windows. Leur nom reste visible dans le dossier.\n\n'
    + (late.size ? `L’application n’est pas à jour chez ${[...late].join(', ')} : ces fichiers y seront illisibles d’ici là.` : 'Mettez d’abord tous les postes à jour : une version plus ancienne ne sait pas ouvrir ces fichiers.'),
    { confirmLabel: 'Chiffrer', cancelLabel: 'Annuler' }
  );
  if (!accepted) return;
  const failed = await runWithLoading(() => encryptFiles(files));
  showToast(failed ? `${failed} fichier(s) sur ${files.length} non chiffré(s) : réessayez plus tard` : `Fichier${many ? 's chiffrés' : ' chiffré'}`);
}

/** Essaie les clés sur l'événement le plus récent : une clé remplacée depuis n'ouvre plus que le début de l'historique. */
async function validateSharedKeyAgainstProjectEvents(projectId, keys) {
  const folders = projectFolders.get(projectId);
  if (!folders?.eventsDir) return { validated: false, tested: false };
  try {
    const entries = [];
    for await (const entry of folders.eventsDir.values()) entries.push(entry);
    for (const entry of entries.sort((a, b) => b.name.localeCompare(a.name, 'en', { numeric: true }))) {
      if (entry.kind !== 'file' || !entry.name.endsWith('.json')) continue;
      try {
        const file = await entry.getFile();
        const content = await file.text();
        const wrapper = JSON.parse(content || '{}');
        if (!(wrapper?.version === 'v1-e2e-encrypted' && typeof wrapper?.encrypted === 'string')) continue;
        await decryptWithProjectKeys(wrapper.encrypted, keys);
        return { validated: true, tested: true };
      } catch (error) {
        if (error?.name === 'OperationError' || error?.name === 'DataError') {
          return { validated: false, tested: true };
        }
        // fichier invalide: continuer
      }
    }
  } catch (error) {
    console.warn('Unable to validate shared key against project events:', error);
  }
  return { validated: true, tested: false };
}

const SHARED_KEY_REJECTED = 'La clé n’ouvre pas ce projet partagé';

async function attachSharedProjectKeyFromPassphrase(projectId, passphrase) {
  const sharedKey = await window.TaskMDACrypto.deriveSharedKeyFromPassphrase(passphrase, projectId);
  return attachSharedProjectKey(projectId, await window.TaskMDACrypto.exportSharedKey(sharedKey), { passphrase });
}

/** Conserve la clé d'un projet partagé après l'avoir essayée sur ses données, puis charge le projet. Renvoie le nombre d'événements lus. */
async function attachSharedProjectKey(projectId, sharedKey, { passphrase = null, previousKeys = [], creatorId = null } = {}) {
  if (sharedFolderHandle) {
    await registerProject(projectId);
    const keyValidation = await validateSharedKeyAgainstProjectEvents(projectId, await importProjectKeys({ sharedKey, previousKeys }));
    if (keyValidation.tested && !keyValidation.validated) throw new Error(SHARED_KEY_REJECTED);
  }
  await putEncrypted('sharedKeys', {
    projectId,
    sharedKey,
    previousKeys,
    creatorId,
    passphrase,
    createdAt: Date.now()
  }, 'projectId');
  localSharedKeyProjectIds.add(projectId);
  if (!sharedFolderHandle) return 0;

  const events = await readEventsFromSharedFolder(projectId, false);
  await receiveEvents(events);
  await refreshHome();
  if (isProjectsListViewActive()) {
    await renderProjects();
  }
  return events.length;
}

/**
 * Clé reçue d'un membre pour un projet déjà ouvert. Toutes les clés connues sont gardées ; les envois utilisent la plus
 * récente, c'est-à-dire celle qui cite l'autre parmi ses anciennes clés. Si deux responsables ont changé la clé en même
 * temps, tous les postes retiennent la même.
 */
async function adoptProjectKey(projectId, { sharedKey, previousKeys = [] }) {
  const held = await getDecrypted('sharedKeys', projectId, 'projectId');
  const heldPrevious = held.previousKeys || [];
  const replaces = previousKeys.includes(held.sharedKey) || (!heldPrevious.includes(sharedKey) && sharedKey > held.sharedKey);
  const current = replaces ? sharedKey : held.sharedKey;
  const known = new Set([sharedKey, ...previousKeys, held.sharedKey, ...heldPrevious]);
  known.delete(current);
  await putEncrypted('sharedKeys', {
    ...held, sharedKey: current, previousKeys: [...known], passphrase: replaces ? null : held.passphrase
  }, 'projectId');
  unreadableEventFiles.delete(projectId);
}

/** La clé d'un projet ouvert à tous en lecture ne change pas : une personne retirée peut encore le consulter. */
async function hasReplaceableKey(state) {
  const { projectId, sharingMode, readAccess } = state.project;
  return sharingMode === 'shared' && readAccess !== 'public' && !!(await getDecrypted('sharedKeys', projectId, 'projectId'))?.sharedKey;
}

/** Noms des membres dont le poste ne saurait pas recevoir une nouvelle clé après le retrait de `removedUserId`. */
async function listMembersMissingUpdate(projectId, removedUserId) {
  const state = await getProjectState(projectId);
  if (teamExchange.getState() !== 'ready' || !await hasReplaceableKey(state)) return [];
  return state.members
    .filter(({ userId }) => userId !== removedUserId && !getCurrentUserIdAliases().has(userId) && !invitations.isUpToDate(userId))
    .map(({ userId, displayName }) => resolveKnownUserIdentity(userId, displayName).name);
}

/**
 * Après le retrait d'un membre : la clé du projet doit changer, pour que cette personne ne puisse plus lire la suite.
 * Renvoie ce qu'il faut dire à l'utilisateur si le changement ne peut pas se faire maintenant.
 */
async function requestProjectKeyRenewal(projectId) {
  const state = await getProjectState(projectId);
  if (!await hasReplaceableKey(state)) return '';
  if (!isProjectMember(state, currentUser.userId)) return 'La clé du projet n’a pas changé : seul un membre du projet peut la remplacer';
  await putEncrypted('sharedKeys', { ...await getDecrypted('sharedKeys', projectId, 'projectId'), renew: true }, 'projectId');
  projectKeysToRenew.add(projectId);
  return {
    none: 'La clé du projet changera dès que l’administrateur aura choisi un mot de passe d’équipe (Réglages › Dossier partagé)',
    locked: 'La clé du projet changera quand vous aurez saisi le mot de passe d’équipe (Réglages › Dossier partagé)'
  }[teamExchange.getState()] || '';
}

async function renewProjectKeys() {
  if (!projectKeysToRenew.size || teamExchange.getState() !== 'ready') return;
  // Ce qui précède part d'abord avec l'ancienne clé : la personne retirée doit apprendre son départ.
  const waiting = new Set((await sharedOutbox.list()).map((item) => item.projectId));
  for (const projectId of [...projectKeysToRenew]) {
    if (waiting.has(projectId)) continue;
    projectKeysToRenew.delete(projectId);
    const { renew, ...row } = await getDecrypted('sharedKeys', projectId, 'projectId');
    const sharedKey = await window.TaskMDACrypto.exportSharedKey(await window.TaskMDACrypto.generateSharedKey());
    await putEncrypted('sharedKeys', { ...row, sharedKey, previousKeys: [row.sharedKey, ...(row.previousKeys || [])], passphrase: null }, 'projectId');
    await invitations.shareKeys(projectId);
    const state = await getProjectState(projectId);
    if (state?.project.joinPassphrase) await nexusApi.projects.update(projectId, { joinPassphrase: null }, { silent: true });
  }
}

const LEGACY_SHARED_KEY_AUDIT_STORAGE_KEY = 'taskmda_legacy_shared_key_audited_projects_v1';

function loadLegacySharedKeyAuditedProjects() {
  try {
    const parsed = JSON.parse(localStorage.getItem(LEGACY_SHARED_KEY_AUDIT_STORAGE_KEY) || '[]');
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.map((id) => String(id || '').trim()).filter(Boolean));
  } catch (_) {
    return new Set();
  }
}

function saveLegacySharedKeyAuditedProjects(ids) {
  const values = Array.from(ids || [])
    .map((id) => String(id || '').trim())
    .filter(Boolean);
  localStorage.setItem(LEGACY_SHARED_KEY_AUDIT_STORAGE_KEY, JSON.stringify(values));
}

function markLegacySharedKeyProjectsAsAudited(projectIds = []) {
  const audited = loadLegacySharedKeyAuditedProjects();
  const ids = Array.isArray(projectIds) ? projectIds : [];
  let added = 0;
  ids.forEach((id) => {
    const normalized = String(id || '').trim();
    if (!normalized || audited.has(normalized)) return;
    audited.add(normalized);
    added += 1;
  });
  saveLegacySharedKeyAuditedProjects(audited);
  return added;
}

// Rechargement robuste des projets collaboratifs
async function discoverAndLoadExistingProjects(options = {}) {
  const stats = {
    projectsFound: 0,
    projectsLoaded: 0,
    projectsSkippedMissingKey: 0,
    eventsLoaded: 0,
    legacySharedKeyFilesDetected: 0,
    legacySharedKeyProjectIds: [],
    rebuildSkippedProjects: []
  };
  if (!sharedFolderHandle) return stats;
  const shouldRebuildLocal = options.rebuildLocal === true;

  debugLog('Discovering existing projects...');

  try {
    const projectsDir = await sharedFolderHandle.getDirectoryHandle('projects', { create: true });
    const auditedLegacySharedKeys = loadLegacySharedKeyAuditedProjects();

    for await (const entry of projectsDir.values()) {
      if (entry.kind !== 'directory') continue;
      stats.projectsFound += 1;

      const projectId = entry.name;
      if (isUnsafeSharedRecord(`projects/${projectId}`, { projectId })) continue;
      debugLog('Found project:', projectId);
      await registerProject(projectId);
      if (await detectLegacySharedKeyFile(projectId)) {
        if (!auditedLegacySharedKeys.has(projectId)) {
          stats.legacySharedKeyFilesDetected += 1;
          stats.legacySharedKeyProjectIds.push(projectId);
        }
        if (!loggedLegacySharedKeyProjectIds.has(projectId)) {
          console.info('Legacy shared-key.json detected and ignored for security:', projectId);
          loggedLegacySharedKeyProjectIds.add(projectId);
        }
      }

      const sharedKeyData = await getDecrypted('sharedKeys', projectId, 'projectId');

      // Seul le nouveau est lu ; tout l'est si mes clés n'ouvrent pas le plus récent, pour savoir ce qui manque.
      const isReadable = !sharedKeyData?.sharedKey || (await validateSharedKeyAgainstProjectEvents(projectId, await importProjectKeys(sharedKeyData))).validated;
      const events = await readEventsFromSharedFolder(projectId, isReadable);
      debugLog(`Loading ${events.length} events from project ${projectId}`);
      stats.eventsLoaded += events.length;
      if (events.some((event) => event.type === EventTypes.CREATE_PROJECT)) rememberSharedProject(projectId);
      if (events.length > 0 || await getDatabase().getKey('localState', projectId)) {
        stats.projectsLoaded += 1;
      } else if (!sharedKeyData) {
        stats.projectsSkippedMissingKey += 1;
      }

      if (!shouldRebuildLocal || !await replayProject(projectId)) {
        if (shouldRebuildLocal) {
          console.warn('Rebuild skipped, local state kept:', projectId);
          stats.rebuildSkippedProjects.push({ projectId, reason: events.length ? 'incomplete-history' : 'unreadable-shared-events' });
        }
        await receiveEvents(events);
      }

      const refreshedState = await getProjectState(projectId, { ignoreAccessCheck: true });
      if (refreshedState && !hasProjectAccess(refreshedState)) {
        if (!loggedInaccessibleSharedProjectIds.has(projectId)) {
          console.info('Project loaded from shared folder is currently not accessible for this user, keeping local state:', projectId);
          loggedInaccessibleSharedProjectIds.add(projectId);
        }
      }
    }

    debugLog('All existing projects loaded');
  } catch (error) {
    if (error?.name === 'NotFoundError') {
      throw error;
    }
    console.error('Error discovering projects:', error);
  }
  return stats;
}

async function getSavedSharedFolderHandle() {
  try {
    const handlesDb = await openDB('taskmda-handles', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('handles')) {
          db.createObjectStore('handles', { keyPath: 'key' });
        }
      }
    });
    const row = await handlesDb.get('handles', 'sharedFolder');
    return row?.handle || null;
  } catch (error) {
    console.warn('Could not load saved handle:', error);
    return null;
  }
}

/** Des envois attendent un dossier d'un autre nom : est-ce le même, renommé ou déplacé ? */
async function askFolderRenamed(name) {
  const waiting = (await sharedOutbox.list()).filter(({ folder }) => folder !== name);
  for (const former of new Set(waiting.map(({ folder }) => folder))) {
    const count = waiting.filter(({ folder }) => folder === former).length;
    const isSame = await window.TaskMDAUI.askConfirm(
      `« ${name} » est-il le dossier « ${former} », renommé ou déplacé ?\n\n${count} modification${count > 1 ? 's' : ''} en attente ${count > 1 ? 'partiront' : 'partira'} alors dans ce dossier. Sinon, elle${count > 1 ? 's restent' : ' reste'} sur ce poste jusqu’au retour de « ${former} ».`,
      { confirmLabel: 'Oui, c’est le même', cancelLabel: 'Non, c’est un autre dossier' }
    );
    if (isSame) await sharedOutbox.redirect(former, name);
  }
}

async function connectSharedFolderHandle(handle, showNotice = true, options = {}) {
  if (!handle) return false;
  try {
    sharedFolderHandle = handle;
    projectFolders = new Map();
    // Déjà traités sur ce poste : leurs fichiers ne sont pas relus.
    knownEventIds = new Set(await getDatabase().getAllKeys('processedEvents'));
    unreadableEventFiles.clear();
    teamExchange.reset();
    invitations.reset();
    signatures.reset();
    releaseHeldChanges();
    const isOtherName = localStorage.getItem(SHARED_FOLDER_NAME_KEY) !== handle.name;
    localStorage.setItem(SHARED_FOLDER_NAME_KEY, getSharedFolderName());
    await teamExchange.refresh().catch((error) => {
      if (error?.name === 'NotFoundError') throw error;
      console.warn('Team exchange state unavailable, retried while polling:', error);
    });
    await refreshLocalSharedKeyProjectIds();
    await loadAppBrandingConfig();
    await readTeamSigners();
    await syncGlobalMessagesFromSharedFolder();
    await sharedItems.sync();
    if (isOtherName) await askFolderRenamed(handle.name);
    // Avant la lecture des projets : une reconstruction repart de ce que contient le dossier.
    await sharedOutbox.flush();
    const loadStats = await discoverAndLoadExistingProjects(options);
    await syncGlobalFeedFromSharedFolder();
    await withdrawPrivateAnnouncements();
    await yieldToTeamSettings();
    await syncWorkflowFromSharedFolder();
    await syncInvitations();
    if (!isPolling) startPolling();
    updateSyncStatus('connected');
    await refreshHome();
    if (isProjectsListViewActive()) {
      await renderProjects();
    }
    if (showNotice) {
      if ((loadStats?.projectsFound || 0) === 0) {
        showToast('Dossier connecté, aucun projet collaboratif détecté');
      } else {
        const loaded = Number(loadStats?.projectsLoaded || 0);
        const skipped = Number(loadStats?.projectsSkippedMissingKey || 0);
        showToast(`Dossier connecté: ${loaded} projet(s) chargé(s), ${skipped} ignoré(s)`);
        if (skipped > 0) {
          addNotification(
            'Synchronisation',
            'Certains projets partagés ne vous sont pas ouverts. Un de leurs responsables peut vous y inviter.',
            null,
            { actorName: 'Système', allowSelf: true, targetView: 'settings', dedupeKey: 'shared-missing-key' }
          );
        }
        const legacyKeyFiles = Number(loadStats?.legacySharedKeyFilesDetected || 0);
        if (legacyKeyFiles > 0) {
          showToast(`Alerte sécurité: ${legacyKeyFiles} fichier(s) shared-key.json historique(s) détecté(s)`);
          addNotification(
            'Sécurité',
            'Des fichiers shared-key.json historiques ont été détectés puis ignorés. Supprimez-les du dossier partagé après vérification de vos projets.',
            null,
            {
              actorName: 'Système',
              allowSelf: true,
              targetView: 'settings',
              actionType: 'mark-legacy-shared-key-treated',
              actionLabel: 'Marquer comme traité',
              actionPayload: { projectIds: loadStats?.legacySharedKeyProjectIds || [] },
              dedupeKey: `legacy-shared-key-alert:${(loadStats?.legacySharedKeyProjectIds || []).slice().sort().join('|')}`
            }
          );
        }
        const rebuildSkippedCount = Number(loadStats?.rebuildSkippedProjects?.length || 0);
        if (rebuildSkippedCount > 0) {
          const ids = (loadStats.rebuildSkippedProjects || [])
            .map((row) => String(row?.projectId || '').trim())
            .filter(Boolean);
          const joinedIds = ids.slice(0, 4).join(', ');
          const suffix = ids.length > 4 ? ' ...' : '';
          addNotification(
            'Synchronisation',
            `Reconstruction ignorée (historique incomplet) pour ${rebuildSkippedCount} projet(s): ${joinedIds}${suffix}`,
            null,
            { actorName: 'Système', allowSelf: true, targetView: 'settings', dedupeKey: `rebuild-skipped:${ids.sort().join('|')}` }
          );
        }
      }
      addNotification('Connexion', 'Dossier partagé connecté', null);
      void offerUnsharedProjects();
    }
    if (teamExchange.getState() === 'locked') void askTeamPassword();
    else void teamExchange.convert().catch((error) => console.warn('Team exchange protection pending:', error));
    return true;
  } catch (error) {
    // Jamais relié à moitié : ce qui serait envoyé partirait sans que rien ne soit reçu.
    await releaseSharedFolder();
    throw error;
  }
}

const RECONNECT_MS = 30000;
let reconnectTimer = null;

function cancelReconnection() {
  clearTimeout(reconnectTimer);
  reconnectTimer = null;
}

/** Réseau coupé ou dossier déplacé, rien ne les distingue : la liaison est gardée et retentée jusqu'à son retour. */
function retryConnection() {
  if (!notifications.some((item) => item.dedupeKey === 'shared-folder-missing')) {
    addNotification(
      'Dossier partagé',
      'Il ne répond pas. Vos changements restent sur ce poste et partiront dès son retour. S’il a été déplacé, choisissez-le de nouveau dans Réglages › Dossier partagé.',
      null,
      { actorName: 'Système', allowSelf: true, targetView: 'settings', dedupeKey: 'shared-folder-missing' }
    );
  }
  reconnectTimer = setTimeout(() => void tryConnectSavedFolder(), RECONNECT_MS);
}

function askCollaborativeReload(sourceLabel = 'liaison') {
  return window.TaskMDAUI.askConfirm(
    `Recharger les projets et tâches collaboratifs (${sourceLabel}) ?\n\n` +
    'Les données de ce poste seront reconstruites depuis le dossier lié. Sinon, le dossier est connecté sans reconstruction immédiate.',
    { confirmLabel: 'Recharger', cancelLabel: 'Connecter seulement' }
  );
}

/** Accès au dossier mémorisé : `granted`, refusé, ou `late` si le navigateur ne peut plus poser la question. */
async function askFolderAccess(handle) {
  const permission = await handle.queryPermission(FOLDER_ACCESS);
  if (permission !== 'prompt') return permission;
  try {
    return await handle.requestPermission(FOLDER_ACCESS);
  } catch (error) {
    // Le navigateur n'accepte cette demande que dans les secondes qui suivent un geste.
    if (error.name === 'SecurityError') return 'late';
    throw error;
  }
}

let folderAccess = null; // demande posée à la connexion

/** Dès le mot de passe accepté : après le chargement des données, le navigateur refuserait de poser la question. */
function askFolderAccessOnLogin() {
  folderAccess = isFileSystemSupported()
    ? getSavedSharedFolderHandle().then((handle) => handle && askFolderAccess(handle)).catch(() => 'late') : null;
}

/** Un clic suffit pour que le navigateur puisse demander l'accès. */
async function offerFolderReopening() {
  const accepted = await window.TaskMDAUI.askConfirm(
    `Rouvrir le dossier partagé « ${getSharedFolderName()} » ?\n\nVotre navigateur demande ensuite votre accord : choisissez « Autoriser ». Sans lui, vos changements restent sur ce poste.`,
    { confirmLabel: 'Rouvrir', cancelLabel: 'Plus tard' }
  );
  if (accepted) await reopenSharedFolder();
}

async function reopenSharedFolder() {
  if (!await getSavedSharedFolderHandle()) return handleSelectFolder();
  await runWithLoading(tryConnectSavedFolder);
}

async function tryConnectSavedFolder() {
  cancelReconnection();
  const asked = folderAccess;
  folderAccess = null;
  if (!isFileSystemSupported()) return false;
  const savedHandle = await getSavedSharedFolderHandle();
  if (!savedHandle) {
    updateFolderButtons();
    return false;
  }
  try {
    const access = await (asked || askFolderAccess(savedHandle));
    if (access !== 'granted') {
      updateFolderButtons();
      if (access === 'late') void offerFolderReopening();
      return false;
    }
    // En reconnexion automatique, ne pas reconstruire le local par défaut.
    // La reconstruction complète reste possible via liaison manuelle.
    await connectSharedFolderHandle(savedHandle, false, { rebuildLocal: false });
    notifications = notifications.filter((item) => item.dedupeKey !== 'shared-folder-missing');
    saveNotifications();
    renderNotifications();
    return true;
  } catch (error) {
    console.warn('Saved folder re-connection failed:', error);
    updateFolderButtons();
    retryConnection();
    return false;
  }
}

async function disconnectSharedFolder(forgetSavedHandle = true) {
  await releaseSharedFolder(forgetSavedHandle);
  showToast('Visibilité privée active');
}

async function releaseSharedFolder(forgetSavedHandle = false) {
  sharedFolderHandle = null;
  projectFolders = new Map();
  knownEventIds = new Set();
  teamExchange.reset();
  invitations.reset();
  showTeamPasswordState();
  if (forgetSavedHandle) localStorage.removeItem(SHARED_FOLDER_NAME_KEY);
  void sharedOutbox.flush();
  stopPolling();
  if (forgetSavedHandle) {
    await clearSavedSharedFolderHandle();
  }
  updateSyncStatus('disconnected');
  updateFolderButtons();
  await refreshHome();
  if (isProjectsListViewActive()) {
    await renderProjects();
  }
}

async function loadAppBrandingConfig() {
  const local = await getAppBrandingConfig();
  if (local) {
    appBranding = local;
  } else {
    appBranding = normalizeAppBrandingConfig({
      appName: DEFAULT_APP_BRANDING.appName,
      appSubtitle: DEFAULT_APP_BRANDING.appSubtitle,
      adminUserId: currentUser?.userId || '',
      // Config générée par défaut: ne doit jamais primer sur une config partagée existante.
      updatedAt: 1
    });
    await saveAppBrandingConfig(appBranding, { sync: false });
  }

  if (sharedFolderHandle) {
    await syncAdminFile().catch((error) => console.warn('App branding shared config sync failed:', error));
  }

  if (!String(appBranding?.adminUserId || '').trim() && currentUser?.userId) {
    appBranding = normalizeAppBrandingConfig({
      ...(appBranding || {}),
      adminUserId: currentUser.userId,
      updatedAt: Date.now()
    });
    await saveAppBrandingConfig(appBranding, { sync: !!sharedFolderHandle });
  }
  await bindLegacySuperAdminIfEligible();

  applyAppBrandingToHeader();
  return appBranding;
}
