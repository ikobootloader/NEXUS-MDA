/**
 * Dossier partagé : liaison, clés de projet et chiffrement des fichiers joints.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

function isFileSystemSupported() {
  return 'showDirectoryPicker' in window;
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
    const db = await getHandlesDb();
    await runWithLoading(async () => db.put('handles', { key: 'sharedFolder', handle }));
  } catch (error) {
    console.warn('Could not save handle:', error);
  }
}

async function clearSavedSharedFolderHandle() {
  try {
    const db = await getHandlesDb();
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

    projectFolders.set(projectId, { projectDir, eventsDir });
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

const RESEALED_PREFIX = 'resealed:'; // clé avec laquelle tout un projet a été rechiffré

async function refreshLocalSharedKeyProjectIds() {
  try {
    const rows = await getAllDecrypted('sharedKeys', 'projectId');
    localSharedKeyProjectIds.clear();
    [projectKeysToRenew, projectKeysToCheck, projectsToReseal].forEach((projects) => projects.clear());
    for (const row of rows || []) {
      const projectId = String(row?.projectId || '').trim();
      const sharedKey = String(row?.sharedKey || '').trim();
      if (projectId && sharedKey) {
        localSharedKeyProjectIds.add(projectId);
        projectKeysToCheck.add(projectId);
        if (row.renew) projectKeysToRenew.add(projectId);
        if (row.previousKeys?.length && (await getDecrypted('appSettings', RESEALED_PREFIX + projectId, 'key'))?.sharedKey !== sharedKey) projectsToReseal.add(projectId);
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

/** `onFormerKey` : appelé si ce n'est pas la première clé, la clé actuelle, qui a ouvert ce contenu. */
async function decryptWithProjectKeys(encrypted, keys, { decrypt = window.TaskMDACrypto.decryptWithSharedKey, onFormerKey } = {}) {
  let refused = null;
  for (const key of keys) {
    try {
      const content = await decrypt(encrypted, key);
      if (refused) onFormerKey?.(content);
      return content;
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

async function getTeamFileKeys() {
  const { state, key, formerKeys } = await teamExchange.getKey();
  if (state === 'locked') throw refuseFile('Saisissez d’abord le mot de passe d’équipe (Réglages › Dossier partagé)');
  return key && [key, ...formerKeys];
}

const TEAM_FILES_PENDING = 'team-files-pending';

/**
 * Clé pour chiffrer un fichier : celle du projet, ou celle de l'équipe hors projet (`global`). Sans mot de passe d'équipe,
 * une clé propre à ce poste la remplace, jusqu'à `sealFilesForTeam`. Aucun fichier n'est jamais écrit en clair.
 */
async function getFileEncryptionKey(owner) {
  if (owner === 'global') {
    const teamKeys = await getTeamFileKeys();
    if (teamKeys) return teamKeys[0];
    await putEncrypted('appSettings', { key: TEAM_FILES_PENDING }, 'key');
    return window.TaskMDACrypto.importSharedKey(await getPrivateFileKey(owner));
  }
  const project = (await getProjectState(owner, { ignoreAccessCheck: true }))?.project;
  if (!project) throw refuseFile('Fichier non ajouté : projet introuvable sur ce poste');
  if (project.sharingMode !== 'shared') return window.TaskMDACrypto.importSharedKey(await getPrivateFileKey(owner));
  const row = await getDecrypted('sharedKeys', owner, 'projectId');
  if (!row?.sharedKey) throw refuseFile('Fichier non ajouté : ce poste n’a pas la clé du projet partagé');
  return window.TaskMDACrypto.importSharedKey(row.sharedKey);
}

/** Toutes les clés qui ont pu servir : l'équipe ou un projet a pu changer de clé, un projet passer de privé à partagé. */
async function getFileDecryptionKeys(owner) {
  const teamKeys = owner === 'global' && await getTeamFileKeys();
  const row = await getDecrypted('sharedKeys', owner, 'projectId');
  const privateKey = await readPrivateFileKey(owner);
  return [
    ...(teamKeys || []),
    ...(row?.sharedKey ? await importProjectKeys(row) : []),
    ...(privateKey ? [await window.TaskMDACrypto.importSharedKey(privateKey)] : [])
  ];
}

window.TaskMDADocumentStorage.useProtection({
  async encrypt(owner, file) {
    const key = await getFileEncryptionKey(owner);
    // Au-delà, l'application ne saurait plus rouvrir le fichier.
    if (file.size > MAX_ENCRYPTED_FILE_SIZE) throw refuseFile(`« ${file.name} » est trop volumineux pour être chiffré (300 Mo maximum)`);
    return window.TaskMDACrypto.encryptBytesWithSharedKey(await file.arrayBuffer(), key);
  },
  async decrypt(owner, bytes, onFormerKey) {
    const keys = await getFileDecryptionKeys(owner);
    if (!keys.length) throw new Error('Clé du projet absente de ce poste');
    return decryptWithProjectKeys(bytes, keys, { decrypt: window.TaskMDACrypto.decryptBytesWithSharedKey, onFormerKey });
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

/** L'équipe a un nouveau mot de passe : les fichiers hors projet versés avant, sous la clé de ce poste, une clé d'avant ou en clair, passent à la clé d'équipe. */
async function sealFilesForTeam() {
  if (!await getDecrypted('appSettings', TEAM_FILES_PENDING, 'key')) return;
  if (!await encryptFiles((await readFileOwners()).files.filter((file) => file.owner === 'global'))) await deleteFromStore('appSettings', TEAM_FILES_PENDING);
}

/** Projet qui devient partagé : ses fichiers, chiffrés ou non jusqu'ici, passent à la clé que ses membres recevront. */
async function prepareFilesForMembers(projectId) {
  return encryptFiles((await readFileOwners()).files.filter((file) => file.owner === projectId));
}

/** Pièces jointes recopiées pour un autre projet : ses membres n'ont pas la clé du projet d'origine, `sourceId`. */
function copyAttachmentsToProject(attachments, projectId, sourceId) {
  return Promise.all(attachments.map(async (attachment) => {
    if (attachment.storageMode !== 'fs' || !sharedFolderHandle) return attachment;
    try {
      if (await window.TaskMDADocumentStorage.isSealedForOther(sharedFolderHandle, attachment.storagePath, sourceId || 'global')) throw new Error('File of another project');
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

const readPassphraseKey = async (passphrase, projectId, isFormer) => window.TaskMDACrypto.exportSharedKey(
  await window.TaskMDACrypto.deriveSharedKeyFromPassphrase(passphrase, projectId, isFormer)
);

async function attachSharedProjectKeyFromPassphrase(projectId, passphrase) {
  const formerKey = await readPassphraseKey(passphrase, projectId, true);
  try {
    return await attachSharedProjectKey(projectId, await readPassphraseKey(passphrase, projectId), { passphrase, formerKey });
  } catch (error) {
    if (error.message !== SHARED_KEY_REJECTED) throw error;
    return attachSharedProjectKey(projectId, formerKey, { passphrase });
  }
}

/**
 * Projet rejoint par sa phrase secrète sans avoir pu l'essayer : laquelle des deux clés qu'elle donne est la sienne ?
 * La question se pose jusqu'à ce que le dossier contienne un changement à ouvrir.
 */
async function chooseProjectKey(row) {
  if (!row?.formerKey) return row;
  const { formerKey, ...known } = row;
  for (const sharedKey of [row.sharedKey, formerKey]) {
    const { tested, validated } = await validateSharedKeyAgainstProjectEvents(row.projectId, await importProjectKeys({ sharedKey }));
    if (!tested || !validated) continue;
    await putEncrypted('sharedKeys', { ...known, sharedKey }, 'projectId');
    return { ...known, sharedKey };
  }
  return row;
}

/** Conserve la clé d'un projet partagé après l'avoir essayée sur ses données, puis charge le projet. Renvoie le nombre d'événements lus. */
async function attachSharedProjectKey(projectId, sharedKey, { passphrase = null, formerKey = null, previousKeys = [], creatorId = null } = {}) {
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
    ...(formerKey && { formerKey }),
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
  if (known.size > heldPrevious.length) projectsToReseal.add(projectId);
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
    .filter(({ userId }) => userId !== removedUserId && !isMyUserId(userId) && !invitations.isUpToDate(userId))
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

// Projets qui attendent le poste d'un membre, et leur ancienne clé : elle n'est pas recalculée à chaque passage.
const waitingFormerKeys = new Map();

/**
 * Avant janvier 2027, la clé tirée d'une phrase secrète se devinait six fois plus vite. Un responsable la remplace par une clé
 * tirée au hasard, que les membres reçoivent sans rien faire ; la phrase, peut-être devinée dans une copie du dossier, ne sert plus.
 */
async function retireFormerPassphraseKeys() {
  if (teamExchange.getState() !== 'ready') return;
  for (const projectId of projectKeysToCheck) {
    const state = await getProjectState(projectId);
    const row = await getDecrypted('sharedKeys', projectId, 'projectId');
    const passphrase = row?.passphrase || state?.project?.joinPassphrase;
    if (!passphrase || !isProjectManagerOrOwner(state) || !isProjectMember(state, currentUser.userId) || state.project.deletedAt || !await hasReplaceableKey(state)
      || (waitingFormerKeys.get(projectId) || await readPassphraseKey(passphrase, projectId, true)) !== row.sharedKey) {
      projectKeysToCheck.delete(projectId);
      continue;
    }
    if (unreadableEventFiles.has(projectId)) continue; // un autre responsable vient de la remplacer : la nouvelle arrive
    const { name } = state.project;
    const details = { actorName: 'Système', allowSelf: true, targetView: 'list', dedupeKey: `former-passphrase:${projectId}` };
    const late = await listMembersMissingUpdate(projectId);
    if (late.length) {
      if (!waitingFormerKeys.has(projectId)) {
        addNotification('Clé à renforcer', `« ${name} » aura une clé plus sûre quand tous ses membres auront ouvert la dernière version de NEXUS. Il manque : ${late.join(', ')}. Retirez du projet les personnes qui ne sont plus concernées.`, projectId, details);
      }
      waitingFormerKeys.set(projectId, row.sharedKey);
      continue;
    }
    projectKeysToCheck.delete(projectId);
    await requestProjectKeyRenewal(projectId);
    addNotification('Clé renforcée', `« ${name} » a une clé plus sûre, et ses membres la reçoivent sans rien faire. Sa phrase secrète ne sert plus : pour faire entrer une personne, ajoutez-la aux membres du projet.`, projectId, details);
  }
}

/** Une des anciennes clés de ce projet vient-elle d'une phrase secrète d'avant janvier 2027 ? La phrase retirée reste citée dans l'historique. */
async function hadFormerPassphraseKey(projectId, { previousKeys = [] }) {
  const phrases = new Set((await getProjectEvents(projectId)).map(({ payload }) => payload?.joinPassphrase || payload?.changes?.joinPassphrase).filter(Boolean));
  for (const phrase of phrases) if (previousKeys.includes(await readPassphraseKey(phrase, projectId, true))) return true;
  return false;
}

/**
 * Rechiffre un changement écrit avec une ancienne clé du projet ; son contenu et sa signature restent les mêmes. Un départ garde
 * l'ancienne clé : la personne retirée doit pouvoir l'apprendre.
 */
async function resealEventFile(entry, content, keys) {
  const wrapper = JSON.parse(content);
  if (!wrapper.encrypted) return;
  let isCurrent = true;
  const event = await decryptWithProjectKeys(wrapper.encrypted, keys, { onFormerKey: () => { isCurrent = false; } });
  if (isCurrent || event.type === EventTypes.REMOVE_MEMBER) return;
  const encrypted = await window.TaskMDACrypto.encryptWithSharedKey(event, keys[0]);
  await window.TaskMDADocumentStorage.writeContent(entry, JSON.stringify({ ...wrapper, encrypted }));
}

/** Rechiffre avec la clé actuelle l'historique et les fichiers d'un projet ; renvoie le nombre de ceux qui n'ont pas pu l'être. */
async function resealProject(projectId, { eventsDir }, row) {
  const keys = await importProjectKeys(row);
  const entries = [];
  for await (const entry of eventsDir.values()) if (entry.kind === 'file' && entry.name.endsWith('.json')) entries.push(entry);
  let failed = 0;
  for await (const [entry, content, failure] of readInBatches(entries)) {
    try {
      if (failure) throw failure;
      await resealEventFile(entry, content, keys);
    } catch (error) {
      if (error?.name === 'OperationError' || error?.name === 'DataError') continue; // aucune clé de ce poste ne l'ouvre
      console.warn('Project change not re-encrypted:', projectId, entry.name, error);
      failed += 1;
    }
  }
  return failed + await prepareFilesForMembers(projectId);
}

/**
 * En arrière-plan, chez les responsables : sans cela, l'ancienne phrase secrète ouvrirait encore tout le passé du projet. Interrompu
 * ou incomplet, le travail reprend à la prochaine liaison du dossier ; ce qui est déjà fait n'est pas réécrit.
 */
let isResealing = false;
async function resealProjects() {
  if (isResealing || teamExchange.getState() !== 'ready') return;
  isResealing = true;
  const root = sharedFolderHandle;
  try {
    for (const projectId of projectsToReseal) {
      const row = await getDecrypted('sharedKeys', projectId, 'projectId');
      const state = await getProjectState(projectId);
      const folders = projectFolders.get(projectId);
      if (!folders || projectKeysToRenew.has(projectId)) continue; // au prochain passage
      projectsToReseal.delete(projectId);
      if (!isProjectManagerOrOwner(state) || !await hasReplaceableKey(state) || (await listMembersMissingUpdate(projectId)).length) continue;
      const failed = await hadFormerPassphraseKey(projectId, row) ? await resealProject(projectId, folders, row) : 0;
      if (root !== sharedFolderHandle) return;
      if (!failed) await putEncrypted('appSettings', { key: RESEALED_PREFIX + projectId, sharedKey: row.sharedKey }, 'key');
    }
  } catch (error) {
    console.warn('Project re-encryption interrupted:', error);
  } finally {
    isResealing = false;
  }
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
    projectsToReseal.add(projectId);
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
    const handlesDb = await getHandlesDb();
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

const APP_IN_SHARED_FOLDER_KEY = 'taskmda_app_in_shared_folder'; // emplacement déjà signalé sur ce poste

/** Rangée dans le dossier partagé, l'application est modifiable par tous : un seul poste infecté l'atteindrait chez chacun. Signalé une fois par emplacement. */
async function warnIfAppIsShared(handle) {
  const hasApp = (folder) => folder.getDirectoryHandle('js').then((scripts) => scripts.getFileHandle('taskmda-crypto.js')).then(() => true, () => false);
  let place = await hasApp(handle) ? handle.name : '';
  for await (const entry of handle.values()) {
    if (!place && entry.kind === 'directory' && await hasApp(entry)) place = `${handle.name} › ${entry.name}`;
  }
  if (localStorage.getItem(APP_IN_SHARED_FOLDER_KEY) === place) return;
  localStorage.setItem(APP_IN_SHARED_FOLDER_KEY, place); // vide : corrigé, un retour serait de nouveau signalé
  if (!place) return;
  addNotification(
    'Sécurité',
    `Le dossier partagé contient NEXUS (« ${place} ») : toute personne qui peut y écrire, ou un virus sur son poste, pourrait le modifier pour toute l’équipe. Placez l’application sur chaque poste, ou dans un dossier que seul l’administrateur peut modifier.`,
    null,
    { actorName: 'Système', allowSelf: true, targetView: 'settings', dedupeKey: 'app-in-shared-folder' }
  );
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
    updateNotifications(notifications.filter(({ dedupeKey }) => dedupeKey !== 'shared-folder-missing'));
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
      void offerUnsharedProjects();
    }
    void warnIfAppIsShared(handle).catch((error) => console.warn('Shared folder check failed:', error));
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
  if (!await getSavedSharedFolderHandle()) return linkSharedFolder();
  if (!await runWithLoading(tryConnectSavedFolder)) await explainClosedFolder();
}

let closedReason = null; // dernier échec de la reconnexion : réponse du navigateur, ou erreur

/** La personne a demandé l'ouverture : elle apprend toujours pourquoi le dossier reste fermé, et quoi faire. */
async function explainClosedFolder() {
  const name = `« ${getSharedFolderName()} »`;
  if (closedReason === 'late') return; // `offerFolderReopening` pose déjà la question
  if (closedReason === 'prompt') return showToast('Accès non accordé : le dossier partagé reste fermé');
  if (closedReason === 'denied') {
    await window.TaskMDAUI.tell(`Votre navigateur bloque l’accès au dossier ${name}`,
      'Cliquez sur l’icône à gauche de l’adresse de la page, ouvrez les paramètres du site et autorisez la modification de fichiers. Rechargez ensuite NEXUS.\n\nVos changements restent sur ce poste d’ici là.');
    return;
  }
  const accepted = await window.TaskMDAUI.askConfirm(
    `${closedReason?.name === 'NotFoundError' ? `Le dossier partagé ${name} est introuvable` : `Le dossier partagé ${name} ne s’ouvre pas`}\n\n` +
    'Il a peut-être été déplacé, renommé ou supprimé, ou le réseau est coupé. Vos changements restent sur ce poste.\n\nSi vous savez où il se trouve, choisissez-le. Sinon, NEXUS réessaie tout seul.',
    { confirmLabel: 'Choisir le dossier', cancelLabel: 'Plus tard' }
  );
  if (accepted) await linkSharedFolder();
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
      closedReason = access;
      updateFolderButtons();
      if (access === 'late') void offerFolderReopening();
      return false;
    }
    // En reconnexion automatique, ne pas reconstruire le local par défaut.
    // La reconstruction complète reste possible via liaison manuelle.
    await connectSharedFolderHandle(savedHandle, false, { rebuildLocal: false });
    return true;
  } catch (error) {
    closedReason = error;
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
