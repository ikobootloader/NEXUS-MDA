/**
 * Synchronisation des projets avec le dossier partagé : envoi, lecture, relecture dans l'ordre.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

/**
 * Écriture immédiate d'un événement dans l'espace partagé (mode chiffré E2E).
 * Retourne `true` si le fichier est écrit, `false` sinon.
 */
async function writeEventToSharedFolderNow(projectId, event) {
  const folders = projectFolders.get(projectId);
  if (!folders) return false;
  try {
    // Récupérer la clé partagée du projet
    const sharedKeyData = await getDecrypted('sharedKeys', projectId, 'projectId');

    if (!sharedKeyData?.sharedKey) {
      console.warn('Shared key unavailable, encrypted write refused:', projectId, event?.type);
      return false;
    }

    const sharedKey = await window.TaskMDACrypto.importSharedKey(sharedKeyData.sharedKey);

    // Chiffrer l'événement avec la clé partagée
    const isMine = event.author === currentUser.userId && !event.signature;
    const signedEvent = isMine ? { ...event, signature: await signatures.sign(`event:${projectId}`, event) } : event;
    const encryptedEvent = await window.TaskMDACrypto.encryptWithSharedKey(signedEvent, sharedKey);

    // Wrapper pour le fichier JSON
    const wrapper = {
      eventId: event.eventId,
      projectId: event.projectId,
      timestamp: event.timestamp,
      encrypted: encryptedEvent,
      version: 'v1-e2e-encrypted'
    };

    const fileName = `${event.timestamp}_${event.eventId}.json`;
    const fileHandle = await folders.eventsDir.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(JSON.stringify(wrapper));
    await writable.close();

    knownEventIds.add(event.eventId);
    debugLog('E2E encrypted event written to shared folder:', fileName);
    return true;
  } catch (error) {
    console.error('Error writing encrypted event:', error);
    return false;
  }
}

/**
 * La signature couvre le projet : un changement recopié d'un autre projet n'est pas valable. Sans signature, et d'une personne dont
 * la clé n'est pas connue, l'auteur n'est qu'un nom écrit dans le fichier : dans un projet déjà suivi, il faut au moins qu'il ait ce droit.
 */
async function isAuthenticEvent(projectId, { signature, ...content }, isLate) {
  if (!signature && isLate && !await invitations.getSigner(content.author)) {
    const state = await getDecrypted('localState', projectId, 'projectId');
    try {
      if (rights.findProblem(state, content)) return false;
    } catch {
      return false; // mal formé
    }
  }
  return signatures.check({ context: `event:${projectId}`, content, signature, author: content.author, time: content.timestamp, isLate, itemId: content.eventId });
}

/**
 * Synchronise le bootstrap d'un nouveau projet partagé:
 * - enregistrement dossier projet,
 * - persistance clé partagée locale,
 * - copie initiale des événements.
 */
async function syncProjectBootstrapToSharedSpace(projectId, sharedKeyHex, events = []) {
  if (getSharedFolderName() === null || !projectId) {
    return { total: 0, synced: 0, failed: 0 };
  }
  const existingSharedKey = await getDecrypted('sharedKeys', projectId, 'projectId');
  if (!existingSharedKey?.sharedKey && String(sharedKeyHex || '').trim()) {
    await putEncrypted('sharedKeys', {
      projectId,
      sharedKey: String(sharedKeyHex || '').trim(),
      passphrase: null,
      createdAt: Date.now()
    }, 'projectId');
    localSharedKeyProjectIds.add(projectId);
  }
  // Du plus ancien au plus récent : un collègue peut lire le dossier pendant l'envoi.
  await queueProjectEvents(projectId, [...events].sort((a, b) => a.timestamp - b.timestamp));
  await sharedOutbox.flush();
  invitations.checkMembers();
  const waiting = new Set((await sharedOutbox.list()).map((item) => item.key));
  const failed = events.filter((event) => waiting.has(`project:${event.eventId}`)).length;
  return { total: events.length, synced: events.length - failed, failed };
}

/**
 * Synchronise un lot d'événements projet vers l'espace partagé.
 * Garde-fou: n'écrit que pour les projets en mode collaboratif.
 */
async function syncProjectEventsToSharedSpace(projectId, events = []) {
  if (getSharedFolderName() === null || !projectId) return;
  const state = await getProjectState(projectId, { ignoreAccessCheck: true });
  if (normalizeSharingMode(state?.project?.sharingMode, 'private') !== 'shared') return;
  await queueProjectEvents(projectId, events);
}

async function queueProjectEvents(projectId, events) {
  await Promise.all(events.map((event) => sharedOutbox.add('project', event.eventId, event, projectId)));
  if (sharedFolderHandle && !isPolling) startPolling();
}

// Identifiants reçus du dossier partagé : enregistrement ignoré si un identifiant contient " ` \ < > ou un
// caractère de contrôle (défense en profondeur ; tout est échappé à l'affichage ; l'apostrophe,
// fréquente dans les clés de thématiques, est donc acceptée).
const SHARED_ID_KEY_PATTERN = /^(id|mentions)$|Id$|Ids$/;
const UNSAFE_SHARED_ID_CHARS = /["`\\<>\u0000-\u001f\u2028\u2029]/;
// Une liste ou un texte d'une autre nature ferait échouer l'affichage de toute la rubrique.
const SHARED_LIST_KEY_PATTERN = /^(subtasks|attachments|files|assignees|tags|validators|voices|audienceUnits|checklist|steps|versions|mentions|refs|inputs|outputs)$|Ids$/;
const SHARED_TEXT_KEY_PATTERN = /^(title|name|displayName|content|contentHtml|description|descriptionHtml|theme|version)$|Date$/;
const rejectedSharedRecordFiles = new Set();

const isMalformed = (key, value) => (value ?? null) !== null
  && ((SHARED_LIST_KEY_PATTERN.test(key) && !Array.isArray(value)) || (SHARED_TEXT_KEY_PATTERN.test(key) && typeof value === 'object'));

function findUnsafeSharedIdentifier(value, depth = 0) {
  if (!value || typeof value !== 'object' || depth > 8) return '';
  for (const [key, child] of Object.entries(value)) {
    if (isMalformed(key, child)) return key;
    if (SHARED_ID_KEY_PATTERN.test(key)) {
      const ids = Array.isArray(child) ? child : [child];
      if (ids.some((id) => typeof id === 'string' && UNSAFE_SHARED_ID_CHARS.test(id))) return key;
    }
    const nested = findUnsafeSharedIdentifier(child, depth + 1);
    if (nested) return nested;
  }
  return '';
}

function isUnsafeSharedRecord(filePath, record) {
  const key = findUnsafeSharedIdentifier(record);
  if (!key) return false;
  if (!rejectedSharedRecordFiles.has(filePath)) {
    rejectedSharedRecordFiles.add(filePath);
    console.warn(`[Sync] Fichier partagé ignoré (champ "${key}" invalide):`, filePath);
  }
  return true;
}

const rejectedPlainEventFiles = new Set();
const unusableEventIds = new Set();

/** Changement qui ne ressemble à rien de connu : signalé une fois et laissé de côté, pour ne pas bloquer ce qui suit. */
function reportUnusableEvent(event, error) {
  if (unusableEventIds.has(event.eventId)) return;
  unusableEventIds.add(event.eventId);
  console.warn('[Sync] Changement inutilisable ignoré :', event.projectId, event.type, event.eventId, error);
}

/** Identifiant d'événement porté par le nom de fichier (« <horodatage>_<eventId>.json »), sinon chaîne vide. */
function parseSharedEventFileId(fileName) {
  const match = /^\d+_(.+)\.json$/.exec(String(fileName || ''));
  return match ? match[1] : '';
}

/**
 * Ré-écrit chiffré un ancien événement en JSON clair (déjà accepté par ce poste) puis retire le fichier en clair.
 * Un échec laisse le fichier en place : il sera repris au cycle suivant.
 */
async function migrateLegacyPlainEventFile(projectId, folders, fileName, event) {
  const written = await writeEventToSharedFolderNow(projectId, event);
  if (!written || fileName === `${event.timestamp}_${event.eventId}.json`) return;
  try {
    await folders.eventsDir.removeEntry(fileName);
  } catch (error) {
    if (error?.name !== 'NotFoundError') console.warn('[Sync] Ancien evenement en clair non retire:', fileName, error);
  }
}

const FILES_READ_TOGETHER = 16;

/** Lit des fichiers par lots, car chacun se fait attendre sur un dossier réseau ; les rend un à un, dans l'ordre reçu. */
async function* readInBatches(entries) {
  for (let start = 0; start < entries.length; start += FILES_READ_TOGETHER) {
    yield* await Promise.all(entries.slice(start, start + FILES_READ_TOGETHER).map(async (entry) => {
      try {
        return [entry, await (await entry.getFile()).text()];
      } catch (error) {
        return [entry, '', error];
      }
    }));
  }
}

/** Fichier à ne pas relire à chaque passage. */
function holdEventFile(projectId, fileName) {
  if (!heldEventFiles.has(projectId)) heldEventFiles.set(projectId, new Set());
  heldEventFiles.get(projectId).add(fileName);
}

/**
 * Lit les événements depuis l'espace partagé d'un projet.
 * - déchiffre les payloads `v1-e2e-encrypted` si clé locale disponible,
 * - un ancien événement en clair n'est relu que si ce poste l'a déjà accepté,
 * - essaie aussi les anciennes clés du projet, et retient les fichiers qu'aucune n'ouvre.
 * `failedIds` : reçoit les identifiants des fichiers illisibles pour le moment (verrouillés, en cours d'écriture), et `null` si le dossier lui-même ne répond pas.
 */
async function readEventsFromSharedFolder(projectId, onlyNew = true, { knownIds = knownEventIds, failedIds = [] } = {}) {
  const folders = projectFolders.get(projectId);
  if (!folders) return [];

  const events = [];
  const normalizedProjectId = String(projectId || '').trim();
  if (!onlyNew) {
    unreadableEventFiles.delete(normalizedProjectId);
    heldEventFiles.delete(normalizedProjectId);
  }

  // Récupérer la clé partagée du projet
  const sharedKeyData = await chooseProjectKey(await getDecrypted('sharedKeys', projectId, 'projectId'));
  const projectKeys = sharedKeyData?.sharedKey ? await importProjectKeys(sharedKeyData) : null;
  const isFollowed = Boolean(await getDatabase().getKey('localState', projectId));

  try {
    const entries = [];
    for await (const entry of folders.eventsDir.values()) {
      if (entry.kind !== 'file' || !entry.name.endsWith('.json')) continue;
      if (unreadableEventFiles.get(normalizedProjectId)?.has(entry.name) || heldEventFiles.get(normalizedProjectId)?.has(entry.name)) continue;
      // Polling : événement déjà traité ignoré avant lecture (nom « <horodatage>_<eventId>.json »)...
      const fileEventId = parseSharedEventFileId(entry.name);
      if (onlyNew && fileEventId && knownIds.has(fileEventId)) continue;
      entries.push(entry);
    }
    for await (const [entry, content, failure] of readInBatches(entries)) {
      const fileEventId = parseSharedEventFileId(entry.name);
      try {
        if (failure) throw failure;
        const wrapper = JSON.parse(content);
        // ... ou avant déchiffrement (identifiant en clair dans l'enveloppe, anciens noms de fichier).
        if (onlyNew && wrapper?.eventId && knownIds.has(String(wrapper.eventId))) continue;

        let event = null;

        // Vérifier le format
        if (wrapper.version === 'v1-e2e-encrypted' && wrapper.encrypted) {
          // Nouveau format : chiffré E2E
          if (!projectKeys) { // pas membre : illisible tant que la clé n'est pas reçue
            holdEventFile(normalizedProjectId, entry.name);
            continue;
          }
          event = await decryptWithProjectKeys(wrapper.encrypted, projectKeys, { onFormerKey: ({ type }) => { if (type !== EventTypes.REMOVE_MEMBER) projectsToReseal.add(normalizedProjectId); } });
        } else if (wrapper.eventId && wrapper.type) {
          // Ancien format : JSON clair. Toute personne ayant accès au dossier pourrait en déposer un, même dans un projet privé
          // dont elle voit l'identifiant : seul compte celui que ce poste a accepté avant ce contrôle.
          if (await getDecrypted('processedEvents', wrapper.eventId, 'eventId')) {
            if (projectKeys) await migrateLegacyPlainEventFile(projectId, folders, entry.name, wrapper); // re-chiffré pour les autres postes
            event = wrapper;
          } else {
            if (!rejectedPlainEventFiles.has(`${normalizedProjectId}/${entry.name}`)) {
              rejectedPlainEventFiles.add(`${normalizedProjectId}/${entry.name}`);
              console.warn('[Sync] Evenement en clair ignore:', normalizedProjectId, entry.name);
            }
            continue;
          }
        }
        if (event && isUnsafeSharedRecord(`projects/${normalizedProjectId}/events/${entry.name}`, event)) continue;
        // Un changement ne vaut que pour le projet dont il vient : sinon, le membre d'un projet agirait sur tous les autres.
        if (event && event.projectId !== normalizedProjectId) {
          console.warn('[Sync] Changement destine a un autre projet, ignore:', normalizedProjectId, entry.name);
          holdEventFile(normalizedProjectId, entry.name);
          continue;
        }
        if (event && !await isAuthenticEvent(normalizedProjectId, event, isFollowed && !await getDatabase().getKey('processedEvents', event.eventId))) {
          holdEventFile(normalizedProjectId, entry.name);
          failedIds.push(fileEventId);
          continue;
        }

        // Si onlyNew=false, charger tous les événements (lors de la découverte initiale)
        // Si onlyNew=true, charger uniquement les nouveaux (polling)
        if (event && (!onlyNew || !knownIds.has(event.eventId))) {
          events.push(event);
        }
      } catch (error) {
        if (error?.name === 'OperationError' || error?.name === 'DataError') {
          if (!unreadableEventFiles.has(normalizedProjectId)) {
            console.warn('Encrypted events skipped for project (unknown key):', normalizedProjectId);
            unreadableEventFiles.set(normalizedProjectId, new Set());
          }
          unreadableEventFiles.get(normalizedProjectId).add(entry.name);
          failedIds.push(fileEventId);
        } else {
          failedIds.push(fileEventId);
          console.warn('Unreadable shared event file skipped:', entry.name, error);
        }
      }
    }
  } catch (error) {
    failedIds.push(null); // le dossier n'a pas pu être lu en entier
    console.error('Error reading encrypted events:', error);
  }

  return events.sort(eventOrder.compare);
}

// Projets dont un changement reçu en retard oblige à revoir l'ordre, et nombre d'essais.
const projectsToReplay = new Map();
const MAX_REPLAY_ATTEMPTS = 5;

async function replayLateProjects() {
  for (const [projectId, attempts] of [...projectsToReplay]) {
    projectsToReplay.delete(projectId);
    if (!await replayProject(projectId, { keepsMine: true })) {
      if (attempts + 1 < MAX_REPLAY_ATTEMPTS) projectsToReplay.set(projectId, attempts + 1);
    } else await notifyNewEvent(projectId);
  }
}

/**
 * Reconstruit un projet depuis le dossier, dans l'ordre des dates. Renvoie `false`, sans rien changer, si un changement
 * déjà appliqué ici n'a pas pu être relu. `keepsMine` : garde tous mes changements, même absents du dossier ; sinon,
 * seulement ceux qui attendent leur envoi.
 */
async function replayProject(projectId, { keepsMine = false } = {}) {
  const readWaiting = async () => (keepsMine ? await getProjectEvents(projectId)
    : (await sharedOutbox.list()).filter((item) => item.kind === 'project' && item.projectId === projectId).map((item) => item.payload));
  const failedIds = [];
  const waiting = await readWaiting();
  const events = new Map((await readEventsFromSharedFolder(projectId, false, { failedIds })).map((event) => [event.eventId, event]));
  const result = await queueStateUpdate(async () => {
    // Ce qui a été fait ou reçu pendant la lecture.
    // Signés seulement à l'envoi, mes changements sont jugés ici comme ils le seront chez mes collègues.
    const myIds = getCurrentUserIdAliases();
    [...waiting, ...await readWaiting()].filter((event) => !events.has(event.eventId))
      .forEach((event) => events.set(event.eventId, myIds.has(event.author) ? { signature: AT_SENDING, ...event } : event));
    for (const event of await readEventsFromSharedFolder(projectId, true, { knownIds: events, failedIds })) events.set(event.eventId, event);
    if (failedIds.includes(null)) return null;
    const before = await getDecrypted('localState', projectId, 'projectId');
    if (![...events.values()].some((event) => event.type === EventTypes.CREATE_PROJECT)) return null;
    for (const id of before ? failedIds : []) if (!events.has(id) && await getDatabase().get('processedEvents', id)) return null;
    const wereApart = new Set((before?.setAside || []).map((item) => item.eventId));
    const state = await createEmptyProjectState(projectId, before?.project?.createdBy);
    const folded = await foldEvents(state, [...events.values()].sort(eventOrder.compare), { isReplay: true, wereApart });
    // L'archivage pour soi seul n'est pas partagé : il n'est que sur ce poste.
    if (before?.project && state.project) Object.assign(state.project, { archivedAt: before.project.archivedAt, archivedBy: before.project.archivedBy });
    await putAllEncrypted(folded.rows);
    projectsToReplay.delete(projectId);
    return folded;
  });
  if (!result) return false;
  await announceEvents(result.state, result.applied);
  if (result.refused.length) reportMyRefusedChanges(projectId, result.refused);
  return true;
}

/**
 * Démarre le polling collaboratif:
 * - ingestion événements projet,
 * - sync messages/feed/workflow transverses.
 */
let pollTickRunning = false;

async function startPolling() {
  if (isPolling) return;
  isPolling = true;
  await shareExistingThemesOnce().catch((error) => console.warn('Existing themes not shared yet:', error));
  if (!isPolling) return; // arrêté entre-temps

  pollInterval = setInterval(async () => {
    // Un passage n'est pas relancé tant que le précédent n'est pas terminé (dossier réseau lent) :
    // évite les traitements en double d'un même événement.
    if (pollTickRunning) return;
    pollTickRunning = true;
    try {
      // Le navigateur peut retirer l'accès à un onglet resté longtemps en arrière-plan.
      if (await sharedFolderHandle.queryPermission(FOLDER_ACCESS) !== 'granted') {
        await releaseSharedFolder();
        void offerFolderReopening();
        return;
      }
      for (const [projectId] of projectFolders) {
        if ((await receiveEvents(await readEventsFromSharedFolder(projectId))).length) await notifyNewEvent(projectId);
      }
      await replayLateProjects();
      await syncTeamExchanges();
    } catch (error) {
      console.warn('Shared folder polling cycle failed:', error);
    } finally {
      pollTickRunning = false;
      void sharedOutbox.flush();
    }
  }, 5000); // 5 secondes

  debugLog('Polling started');
}

/**
 * Arrête proprement le polling collaboratif local.
 */
function stopPolling() {
  clearInterval(pollInterval);
  pollInterval = null;
  isPolling = false;
  cancelReconnection();
}
