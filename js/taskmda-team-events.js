/**
 * Projets : fabrication des changements, application à l'état d'un projet et droits de lecture.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

const EventTypes = {
  CREATE_PROJECT: 'CREATE_PROJECT',
  UPDATE_PROJECT: 'UPDATE_PROJECT',
  DELETE_PROJECT: 'DELETE_PROJECT',
  CREATE_TASK: 'CREATE_TASK',
  UPDATE_TASK: 'UPDATE_TASK',
  DELETE_TASK: 'DELETE_TASK',
  SEND_MESSAGE: 'SEND_MESSAGE',
  UPDATE_MESSAGE: 'UPDATE_MESSAGE',
  DELETE_MESSAGE: 'DELETE_MESSAGE',
  ADD_MEMBER: 'ADD_MEMBER',
  REMOVE_MEMBER: 'REMOVE_MEMBER',
  CREATE_INVITE: 'CREATE_INVITE',
  UPDATE_INVITE: 'UPDATE_INVITE',
  CREATE_GROUP: 'CREATE_GROUP',
  UPDATE_GROUP: 'UPDATE_GROUP',
  DELETE_GROUP: 'DELETE_GROUP',
  CREATE_USER_GROUP: 'CREATE_USER_GROUP',
  UPDATE_USER_GROUP: 'UPDATE_USER_GROUP',
  DELETE_USER_GROUP: 'DELETE_USER_GROUP',
  ADD_THEME: 'ADD_THEME',
  REMOVE_THEME: 'REMOVE_THEME',
  CREATE_DOCUMENT: 'CREATE_DOCUMENT',
  UPDATE_DOCUMENT: 'UPDATE_DOCUMENT',
  DELETE_DOCUMENT: 'DELETE_DOCUMENT',
  CREATE_NOTE: 'CREATE_NOTE',
  UPDATE_NOTE: 'UPDATE_NOTE',
  DELETE_NOTE: 'DELETE_NOTE',
  CREATE_EPIC: 'CREATE_EPIC',
  UPDATE_EPIC: 'UPDATE_EPIC',
  DELETE_EPIC: 'DELETE_EPIC',
  CREATE_FEATURE: 'CREATE_FEATURE',
  UPDATE_FEATURE: 'UPDATE_FEATURE',
  DELETE_FEATURE: 'DELETE_FEATURE',
  MOVE_FEATURE_TO_EPIC: 'MOVE_FEATURE_TO_EPIC',
  MOVE_TASK_TO_FEATURE: 'MOVE_TASK_TO_FEATURE',
  LOCK_RESOURCE: 'LOCK_RESOURCE',
  UNLOCK_RESOURCE: 'UNLOCK_RESOURCE'
};

const DEFAULT_LOCK_TTL_MS = 10 * 60 * 1000;

/**
 * Purge les verrous expirés d'une map de verrous ressources.
 * Utilisé pour maintenir un état local cohérent sans cleanup global coûteux.
 */
function pruneResourceLocksMap(lockMap, now = Date.now()) {
  const source = (lockMap && typeof lockMap === 'object') ? lockMap : {};
  const next = {};
  Object.entries(source).forEach(([key, value]) => {
    if (!value || typeof value !== 'object') return;
    const expiresAt = Number(value.expiresAt || 0);
    if (!Number.isFinite(expiresAt) || expiresAt <= now) return;
    next[key] = value;
  });
  return next;
}

/**
 * Fabrique un événement normalisé (event-sourcing) avec métadonnées runtime.
 */
function createEvent(type, projectId, author, payload) {
  return {
    eventId: uuidv4(),
    type,
    projectId,
    author,
    timestamp: Date.now(),
    payload,
    metadata: {
      appVersion: '3.0-standalone',
      clientId: getCurrentClientId()
    }
  };
}

const eventOrder = window.TaskMDAEventOrder;
let stateUpdateQueue = Promise.resolve();

/** Un seul changement d'état à la fois, tous onglets confondus : deux écritures simultanées s'écraseraient. */
function queueStateUpdate(work) {
  const done = stateUpdateQueue.then(() => navigator.locks.request('taskmda-state', work));
  stateUpdateQueue = done.catch(() => {});
  return done;
}

const readStateToUpdate = async (projectId) => await getDecrypted('localState', projectId, 'projectId') || createEmptyProjectState(projectId);

/** Publie un changement fait ici : daté, rangé dans le journal et appliqué. */
async function publishEvent(event) {
  const { state, applied } = await queueStateUpdate(async () => {
    const before = await readStateToUpdate(event.projectId);
    const touched = event.payload?.changes && readTouchedItems(before, event);
    if (touched) event.payload = { ...event.payload, touched };
    event.timestamp = Math.max(event.timestamp, eventOrder.getMinTime(before, event));
    const folded = await foldEvents(before, [event], { onFailure: (failed, error) => { throw error; } });
    await putAllEncrypted(folded.rows);
    return folded;
  });
  await announceEvents(state, applied);
  debugLog('Event published:', event.type);
}

/** Applique des changements reçus d'un projet, en une seule écriture ; renvoie les nouveaux. */
async function receiveEvents(events) {
  if (!events.length) return [];
  const { state, applied, received } = await queueStateUpdate(async () => {
    const folded = await foldEvents(await readStateToUpdate(events[0].projectId), events);
    if (folded.received.length) await putAllEncrypted(folded.rows);
    return folded;
  });
  await announceEvents(state, applied);
  return received;
}

/**
 * Applique des changements à l'état d'un projet. `isReplay` : l'état est reconstruit, les changements déjà traités comptent aussi.
 * Renvoie les lignes à écrire ensemble (état, journal, marques « traité »), les changements nouveaux (`received`), ceux qui
 * s'appliquent pour la première fois (`applied`), et les miens qui ne valent plus (`refused`).
 */
async function foldEvents(state, events, { isReplay = false, wereApart = new Set(), onFailure = reportUnusableEvent } = {}) {
  const db = getDatabase();
  const rows = [['localState', state]];
  const received = [];
  const applied = [];
  const refused = [];
  for (const event of events) {
    const isReceived = !!await db.get('processedEvents', event.eventId);
    if (isReceived) knownEventIds.add(event.eventId);
    if (isReceived && !isReplay) continue;
    const isNew = !isReceived || wereApart.has(event.eventId);
    let isApplied;
    try {
      isApplied = await foldEvent(state, event, isNew);
    } catch (error) {
      if (!window.TaskMDACrypto.isUnlocked()) throw error;
      onFailure(event, error);
      continue;
    }
    knownEventIds.add(event.eventId);
    if (isApplied && isNew) applied.push(event);
    else if (!isNew && !isApplied && event.author === currentUser.userId && state.setAside.at(-1).reason) refused.push(event);
    if (!isReceived) {
      received.push(event);
      rows.push(['processedEvents', { eventId: event.eventId, processedAt: Date.now() }]);
    }
    if (event.signature !== AT_SENDING && !await db.getKey('events', event.eventId)) rows.push(['events', event]);
  }
  return { state, rows, received, applied, refused };
}

// Signature de mes changements pas encore envoyés, le temps d'une relecture.
const AT_SENDING = 'at-sending';

async function announceEvents(state, events) {
  await rememberPeople(events.flatMap(({ type, author, payload }) => [
    { userId: author, name: payload?.authorName }, ...(type === EventTypes.ADD_MEMBER ? [{ userId: payload.userId, name: payload.displayName }] : [])
  ]));
  events.forEach((event) => maybeNotifyCollaboratorEvent(event, state));
}

/** Archivage d'un projet sur ce poste, dans la même file que les événements pour ne pas en écraser un. */
function writeProjectArchive(projectId, changes) {
  return queueStateUpdate(async () => {
    const state = await getProjectState(projectId, { ignoreAccessCheck: true });
    await putEncrypted('localState', { ...state, project: { ...state.project, ...changes } }, 'projectId');
  });
}

async function mirrorCreationEventToGlobalFeed(event, state) {
  if (!event || !state?.project || state.project.deletedAt) return;
  const isProjectCreate = event.type === EventTypes.CREATE_PROJECT;
  const isTaskCreate = event.type === EventTypes.CREATE_TASK;
  if (!isProjectCreate && !isTaskCreate) return;
  if (!hasProjectAccess(state)) return;

  const sourceEventId = String(event.eventId || '').trim();
  if (!sourceEventId) return;
  const postId = `auto-event-${sourceEventId}`;
  const existing = await getDecrypted('globalPosts', postId, 'postId');
  if (existing) return;

  const projectName = String(state.project.name || 'Projet').trim() || 'Projet';
  const authorUserId = String(event.author || '').trim();
  const authorIdentity = resolveKnownUserIdentity(authorUserId, fallbackDirectoryName(authorUserId));
  const authorName = authorIdentity?.name || fallbackDirectoryName(authorUserId);

  const refs = [{ type: 'project', id: event.projectId, label: projectName }];
  let content = `Nouveau projet créé: ${projectName}`;
  let autoKind = 'project-created';

  if (isTaskCreate) {
    const taskId = String(event.payload?.taskId || '').trim();
    const createdTask = (state.tasks || []).find((task) => String(task.taskId || '') === taskId);
    const taskTitle = String(createdTask?.title || event.payload?.title || 'Tâche').trim() || 'Tâche';
    const taskRef = buildGlobalTaskRef({
      sourceType: 'project',
      sourceProjectId: event.projectId,
      taskId,
      id: null
    });
    refs.push({ type: 'task', id: taskRef, label: `${taskTitle} • ${projectName}` });
    content = taskTitle;
    autoKind = 'task-created';
  }

  // Toute l'équipe lit le fil du dossier partagé : seul un projet qu'elle peut lire y est annoncé.
  const announce = getSharedFolderName() !== null && isOpenToTeam(state.project);
  const autoPost = {
    postId,
    authorUserId,
    authorName,
    content,
    mentions: [],
    refs,
    createdAt: Number(event.timestamp || Date.now()),
    source: announce ? 'shared' : 'local',
    isAuto: true,
    autoKind,
    sourceEventId
  };

  // Réécrite par un collègue, l'annonce porterait la mauvaise signature : seul son auteur l'envoie.
  await nexusApi.posts.saveRecord(autoPost, { share: announce && authorUserId === currentUser.userId });
  if (isGlobalViewActive('feed')) {
    await renderGlobalFeed();
  }
}

const isOpenToTeam = ({ sharingMode, readAccess }) => normalizeSharingMode(sharingMode, 'private') === 'shared' && normalizeProjectReadAccess(readAccess) === 'public';

/** Mes annonces de projets que l'équipe ne peut pas lire quittent le dossier : elles étaient envoyées jusqu'en décembre 2026. */
async function withdrawPrivateAnnouncements() {
  for (const post of await getAllDecrypted('globalPosts', 'postId')) {
    const projectId = post.isAuto && post.source === 'shared' && !post.deletedAt && post.refs?.find(({ type }) => type === 'project')?.id;
    if (!projectId || post.authorUserId !== currentUser.userId) continue;
    const state = await getDecrypted('localState', projectId, 'projectId');
    if (state?.project && !isOpenToTeam(state.project)) await nexusApi.posts.remove(post.postId, { system: true, silent: true });
  }
}

/** L'annonce automatique d'une tâche disparaît du fil avec elle ; elle n'est retirée du dossier que si elle y était. */
async function removeTaskAnnouncement(task) {
  const ref = buildGlobalTaskRef(task);
  const post = (await getAllDecrypted('globalPosts', 'postId')).find((item) => item.isAuto && !item.deletedAt
    && item.autoKind === 'task-created' && item.refs?.some(({ type, id }) => type === 'task' && id === ref));
  if (!post) return;
  if (post.source === 'local') await deleteFromStore('globalPosts', post.postId);
  else await nexusApi.posts.remove(post.postId, { system: true, silent: true });
  if (isGlobalViewActive('feed')) await renderGlobalFeed();
}

/**
 * Applique un événement à l'état local projeté (`localState`).
 * Cœur du moteur event-sourcing côté client.
 */
const CHANGED_ITEM_ID_FIELDS = ['taskId', 'featureId', 'epicId', 'docId', 'noteId', 'messageId', 'inviteId', 'groupId', 'userId'];

/** Champs modifiés par un événement, et date du dernier changement connu de chacun (`state.fieldTimes`). */
function readFieldTimes(state, { type, payload, author }) {
  let fields = Object.keys(payload?.changes || {});
  if (type === EventTypes.ADD_MEMBER && payload.role) fields = ['role'];
  if (type.startsWith('MOVE_')) fields = ['parent'];
  if (type === EventTypes.UPDATE_MESSAGE && 'reaction' in payload) fields = [`reaction:${author}`];
  const idField = CHANGED_ITEM_ID_FIELDS.find((field) => payload?.[field]);
  const key = `${type}:${idField ? payload[idField] : ''}`;
  return { key, fields, times: state?.fieldTimes?.[key] || {} };
}

/** Élément visé par un événement dont les listes se fusionnent élément par élément. */
function findItemWithLists(state, { type, payload }) {
  if (type === EventTypes.UPDATE_TASK) return state?.tasks?.find((task) => task.taskId === payload.taskId);
  if (type === EventTypes.UPDATE_NOTE) return state?.notes?.find((note) => note.noteId === payload.noteId);
  if (type === EventTypes.UPDATE_USER_GROUP) return state?.userGroups?.find((group) => group.groupId === payload.groupId);
  if (type !== EventTypes.UPDATE_DOCUMENT) return null;
  return [...(state?.documents || []), ...(state?.removedDocuments || [])].find((doc) => doc.docId === payload.docId);
}

/** Pour chaque liste modifiée, clés des éléments que l'auteur a ajoutés, modifiés ou retirés. */
function readTouchedItems(state, event) {
  const item = findItemWithLists(state, event);
  const lists = item ? Object.entries(event.payload.changes).filter(([, value]) => Array.isArray(value)) : [];
  return lists.length
    ? Object.fromEntries(lists.map(([field, value]) => [field, window.TaskMDAListMerge.getChangedKeys(item[field], value)]))
    : null;
}

/** Reporte une liste reçue : chaque élément garde son changement le plus récent. Met à jour `times` et l'ordre retenu. */
function mergeReceivedList(state, key, field, current, event, times) {
  const { getKeys, mergeItems } = window.TaskMDAListMerge;
  const source = event.payload.changes[field];
  // Sans `touched` (ancienne version), la liste reçue remplace tout ce qui est plus ancien qu'elle.
  const touched = event.payload.touched?.[field];
  const timeOf = (itemKey) => Math.max(times[`${field}/${itemKey}`] || 0, times[field] || 0);
  const keys = (touched || [...new Set([...getKeys(current), ...getKeys(source)])]).filter((itemKey) => timeOf(itemKey) <= event.timestamp);
  if (touched) keys.forEach((itemKey) => { times[`${field}/${itemKey}`] = event.timestamp; });
  else times[field] = Math.max(times[field] || 0, event.timestamp);
  const known = state.listOrders?.[key]?.[field];
  const order = known?.time > event.timestamp ? known : { time: event.timestamp, keys: getKeys(source) };
  state.listOrders = { ...state.listOrders, [key]: { ...state.listOrders?.[key], [field]: order } };
  return mergeItems(current, source, keys, { order: order.keys, timeOf });
}

/**
 * Le changement le plus récent d'un champ, ou d'un élément de liste, l'emporte sur tous les postes, quel que soit
 * l'ordre d'arrivée. Renvoie l'événement sans ses champs dépassés, ou `null` s'il n'en reste rien.
 */
function keepLatestChanges(state, event) {
  const { key, fields, times: knownTimes } = readFieldTimes(state, event);
  if (!fields.length) return event;
  // Deux changements à la même date : la relecture du projet les départage, de la même façon sur tous les postes.
  if (fields.some((field) => knownTimes[field] === event.timestamp)) projectsToReplay.set(event.projectId, 0);
  const times = { ...knownTimes };
  const item = findItemWithLists(state, event);
  const lists = item ? fields.filter((field) => Array.isArray(event.payload.changes[field])) : [];
  const merged = Object.fromEntries(lists.map((field) => [field, mergeReceivedList(state, key, field, item[field], event, times)]));
  const kept = fields.filter((field) => !lists.includes(field) && !(times[field] > event.timestamp));
  kept.forEach((field) => { times[field] = event.timestamp; });
  state.fieldTimes = { ...state.fieldTimes, [key]: times };
  if (kept.length === fields.length) return event;
  if (event.type === EventTypes.ADD_MEMBER) return { ...event, payload: { ...event.payload, role: '', roleKey: '' } };
  if (!kept.length && !lists.length) return null;
  const changes = { ...Object.fromEntries(kept.map((field) => [field, event.payload.changes[field]])), ...merged };
  if (merged.assignees && event.payload.touched) {
    // Le responsable principal est le premier de la liste.
    changes.assignee = merged.assignees[0]?.name || '';
    changes.assigneeUserId = merged.assignees[0]?.userId || null;
  }
  return { ...event, payload: { ...event.payload, changes } };
}

async function createEmptyProjectState(projectId, creatorId = null) {
  return {
    projectId,
    creatorId: creatorId || (await getDecrypted('sharedKeys', projectId, 'projectId'))?.creatorId || null,
    tasks: [],
    messages: [],
    members: [],
    invites: [],
    groups: [],
    userGroups: [],
    themes: [],
    documents: [],
    notes: [],
    epics: [],
    features: [],
    resourceLocks: {},
    project: null
  };
}

/**
 * Applique un changement à `state`. Renvoie `false` s'il est refusé, ou s'il vise un élément absent du projet.
 * `isNew` : faux pour un changement déjà appliqué, relu ; le catalogue des thématiques et le fil d'info l'ont déjà reçu.
 */
async function foldEvent(state, receivedEvent, isNew = true) {
  ['messages', 'members', 'invites', 'groups', 'userGroups', 'themes', 'documents', 'notes'].forEach((list) => { state[list] ||= []; });
  state.resourceLocks = pruneResourceLocksMap(state.resourceLocks || {});
  window.TaskMDAHierarchy.ensureStateShape(state);
  const themesToUpsert = [];
  const registerTheme = (rawTheme) => {
    extractThemeTokens(rawTheme).forEach((theme) => {
      if (!state.themes.find(t => normalizeSearch(t) === normalizeSearch(theme))) {
        state.themes.push(theme);
      }
      if (!themesToUpsert.some(t => normalizeSearch(t) === normalizeSearch(theme))) {
        themesToUpsert.push(theme);
      }
    });
  };

  const reason = await rights.check(state, receivedEvent);
  if (eventOrder.needsReplay(state, receivedEvent, reason)) projectsToReplay.set(receivedEvent.projectId, 0);
  eventOrder.noteReceived(state, receivedEvent);
  if (reason || eventOrder.isTargetUnknown(state, receivedEvent)) {
    eventOrder.setAside(state, receivedEvent, reason);
    return false;
  }
  rights.keepFormerAssignees(state, receivedEvent);
  const event = keepLatestChanges(state, receivedEvent);
  if (!event) return true;

  // Appliquer selon le type
  switch (event.type) {
    case EventTypes.CREATE_PROJECT:
      state.project = {
        projectId: event.projectId,
        ...event.payload,
        createdBy: event.author,
        createdAt: event.timestamp
      };
      break;
    case EventTypes.UPDATE_PROJECT:
      if (state.project) {
        state.project = { ...state.project, ...event.payload.changes, updatedAt: Math.max(state.project.updatedAt || 0, event.timestamp) };
      }
      break;

    case EventTypes.DELETE_PROJECT:
      if (state.project) {
        state.project = { ...state.project, deletedAt: event.timestamp, status: 'deleted' };
      }
      break;

    case EventTypes.CREATE_TASK:
    {
      const createdTask = {
        taskId: event.payload.taskId || uuidv4(),
        ...event.payload,
        createdBy: event.payload.createdBy || event.author,
        // Déplacée, elle garde sa date ; `movedAt` sert alors à ordonner les changements.
        createdAt: (event.payload.movedAt && Number(event.payload.createdAt)) || event.timestamp,
        ...(event.payload.movedAt && { movedAt: event.timestamp })
      };
      const normalizedTaskId = String(createdTask.taskId || '').trim();
      if (normalizedTaskId && state.tasks.some((task) => String(task?.taskId || '').trim() === normalizedTaskId)) {
        break;
      }
      if (normalizeTaskStatusValue(createdTask.status) === 'termine') {
        createdTask.completedAt = Number(createdTask.completedAt || event.timestamp) || event.timestamp;
      } else {
        delete createdTask.completedAt;
      }
      state.tasks.push(createdTask);
    }
      registerTheme(event.payload?.theme);
      break;

    case EventTypes.UPDATE_TASK:
      state.tasks = state.tasks.map((t) => {
        if (t.taskId !== event.payload.taskId) return t;
        const nextTask = { ...t, ...event.payload.changes, updatedAt: Math.max(t.updatedAt || 0, event.timestamp) };
        const nextStatus = normalizeTaskStatusValue(nextTask.status);
        const prevStatus = normalizeTaskStatusValue(t.status);
        const isArchiveTransition = Number(nextTask.archivedAt || event.payload?.changes?.archivedAt || 0) > 0;
        if (prevStatus !== 'termine' && nextStatus === 'termine' && !isArchiveTransition) {
          const transition = buildTaskStatusTransitionChanges(t, nextStatus, {
            nowTs: Number(event.timestamp || Date.now()) || Date.now(),
            archivedAt: Number(nextTask.archivedAt || 0) || 0
          });
          if (transition.recurringRolloverApplied) {
            return {
              ...nextTask,
              ...transition.changes
            };
          }
        }
        if (nextStatus === 'termine') {
          if (prevStatus !== 'termine') {
            queueTaskCompletionFx({
              sourceType: 'project',
              projectId: event.projectId,
              taskId: nextTask.taskId,
              eventTs: event.timestamp
            });
            nextTask.completedAt = Number(event.payload.changes?.completedAt) || event.timestamp;
          } else if (!(Number(nextTask.completedAt || 0) > 0)) {
            nextTask.completedAt = Number(t.completedAt || event.timestamp) || event.timestamp;
          }
        } else {
          delete nextTask.completedAt;
        }
        return nextTask;
      });
      registerTheme(event.payload?.changes?.theme);
      break;

    case EventTypes.DELETE_TASK:
      state.tasks = state.tasks.filter(t => t.taskId !== event.payload.taskId);
      break;

    case EventTypes.SEND_MESSAGE:
      state.messages.push({ messageId: event.eventId, author: event.author, ...event.payload, timestamp: event.timestamp });
      break;

    case EventTypes.UPDATE_MESSAGE:
      if ('reaction' in event.payload) {
        state.messages = state.messages.map((m) => (m.messageId === event.payload.messageId
          ? { ...m, reactions: window.TaskMDAListMerge.setReaction(normalizeMessageReactions(m.reactions), event.author, String(event.payload.reaction || '')) }
          : m));
        break;
      }
      state.messages = state.messages.map(m =>
        m.messageId === event.payload.messageId
          ? {
              ...m,
              ...(event.payload.changes && typeof event.payload.changes === 'object'
                ? event.payload.changes
                : { content: event.payload.content }),
              editedAt: (
                (event.payload.changes && typeof event.payload.changes === 'object' && Object.prototype.hasOwnProperty.call(event.payload.changes, 'content'))
                || typeof event.payload.content === 'string'
              ) ? event.timestamp : m.editedAt
            }
          : m
      );
      break;

    case EventTypes.DELETE_MESSAGE:
      state.messages = state.messages.filter(m => m.messageId !== event.payload.messageId);
      break;

    case EventTypes.ADD_MEMBER:
      state.removedMembers = (state.removedMembers || []).filter((m) => m.userId !== event.payload.userId
        && (!m.displayName || normalizeSearch(m.displayName) !== normalizeSearch(event.payload.displayName)));
      if (!state.members.find(m => m.userId === event.payload.userId)) {
        state.members.push({
          ...event.payload,
          ...readMemberRole(event.payload),
          joinedAt: event.timestamp
        });
      } else {
        state.members = state.members.map((member) => {
          if (member.userId !== event.payload.userId) return member;
          const merged = {
            ...member,
            ...(event.payload.role ? readMemberRole(event.payload) : {})
          };
          const nextDisplayName = String(event.payload?.displayName || '').trim();
          if (nextDisplayName) merged.displayName = nextDisplayName;
          return merged;
        });
      }
      if (state.project) {
        const creatorId = String(state.project.createdBy || '').trim();
        const memberId = String(event.payload?.userId || '').trim();
        const nextDisplayName = String(event.payload?.displayName || '').trim();
        if (creatorId && memberId && creatorId === memberId && nextDisplayName) {
          state.project.createdByName = nextDisplayName;
        }
      }
      break;

    case EventTypes.REMOVE_MEMBER:
      state.removedMembers = [
        ...(state.removedMembers || []).filter((m) => m.userId !== event.payload.userId),
        { userId: event.payload.userId, displayName: state.members.find(m => m.userId === event.payload.userId)?.displayName || '', at: event.timestamp }
      ];
      state.members = state.members.filter(m => m.userId !== event.payload.userId);
      state.userGroups = state.userGroups.map(g => ({
        ...g,
        memberUserIds: (g.memberUserIds || []).filter(id => id !== event.payload.userId)
      }));
      break;

    case EventTypes.CREATE_INVITE:
      if (!state.invites.find(i => i.inviteId === event.payload.inviteId)) {
        state.invites.push({ ...event.payload, invitedAt: event.timestamp });
      }
      break;

    case EventTypes.UPDATE_INVITE:
      state.invites = state.invites.map(inv =>
        inv.inviteId === event.payload.inviteId
          ? { ...inv, ...event.payload.changes, updatedAt: Math.max(inv.updatedAt || 0, event.timestamp) }
          : inv
      );
      break;

    case EventTypes.CREATE_GROUP:
      if (!state.groups.find(g => g.groupId === event.payload.groupId)) {
        state.groups.push({ ...event.payload, createdAt: event.timestamp });
      }
      break;

    case EventTypes.UPDATE_GROUP:
      state.groups = state.groups.map(g =>
        g.groupId === event.payload.groupId
          ? { ...g, ...event.payload.changes, updatedAt: Math.max(g.updatedAt || 0, event.timestamp) }
          : g
      );
      break;

    case EventTypes.DELETE_GROUP:
      state.groups = state.groups.filter(g => g.groupId !== event.payload.groupId);
      state.tasks = state.tasks.map(t => t.groupId === event.payload.groupId ? { ...t, groupId: null } : t);
      break;

    case EventTypes.CREATE_USER_GROUP:
      if (!state.userGroups.find(g => g.groupId === event.payload.groupId)) {
        state.userGroups.push({
          groupId: event.payload.groupId,
          name: event.payload.name,
          memberUserIds: Array.isArray(event.payload.memberUserIds) ? [...new Set(event.payload.memberUserIds)] : [],
          createdAt: event.timestamp
        });
      }
      break;

    case EventTypes.UPDATE_USER_GROUP:
      state.userGroups = state.userGroups.map(g =>
        g.groupId === event.payload.groupId
          ? { ...g, ...event.payload.changes, updatedAt: Math.max(g.updatedAt || 0, event.timestamp) }
          : g
      );
      break;

    case EventTypes.DELETE_USER_GROUP:
      state.userGroups = state.userGroups.filter(g => g.groupId !== event.payload.groupId);
      break;

    case EventTypes.ADD_THEME:
      registerTheme(event.payload?.theme);
      break;

    case EventTypes.REMOVE_THEME:
      extractThemeTokens(event.payload.theme).forEach((removedTheme) => {
        state.themes = state.themes.filter(t => normalizeSearch(t) !== normalizeSearch(removedTheme));
      });
      break;

    case EventTypes.CREATE_DOCUMENT:
      if (![...state.documents, ...(state.removedDocuments || [])].find(d => d.docId === event.payload.docId)) {
        state.documents.push({
          ...event.payload,
          createdBy: event.author,
          createdAt: event.timestamp
        });
        registerTheme(event.payload?.theme);
      }
      break;

    case EventTypes.UPDATE_DOCUMENT: {
      const documents = [...state.documents, ...(state.removedDocuments || [])].map((d) =>
        d.docId === event.payload.docId
          ? { ...d, ...(event.payload.changes || {}), updatedAt: Math.max(d.updatedAt || 0, event.timestamp) }
          : d
      );
      // La corbeille est tenue à part : un document retiré disparaît ainsi de toutes les lectures.
      state.documents = documents.filter((d) => !d.removedAt);
      state.removedDocuments = documents.filter((d) => d.removedAt);
      registerTheme(event.payload?.changes?.theme);
      break;
    }

    case EventTypes.DELETE_DOCUMENT:
      state.documents = state.documents.filter(d => d.docId !== event.payload.docId);
      state.removedDocuments = (state.removedDocuments || []).filter(d => d.docId !== event.payload.docId);
      break;

    case EventTypes.CREATE_NOTE: {
      const nextNote = {
        noteId: event.payload.noteId || uuidv4(),
        title: String(event.payload.title || '').trim(),
        theme: String(event.payload.theme || '').trim(),
        content: String(event.payload.content || '').trim(),
        contentHtml: sanitizeProjectDescriptionHtml(event.payload.contentHtml || ''),
        tags: Array.isArray(event.payload.tags) ? event.payload.tags : [],
        linkedTaskIds: Array.isArray(event.payload.linkedTaskIds) ? event.payload.linkedTaskIds : [],
        pinnedAt: Number(event.payload.pinnedAt || 0) || null,
        shareToGlobalFeed: event.payload.shareToGlobalFeed === true,
        createdBy: event.payload.createdBy || event.author,
        createdByName: String(event.payload.createdByName || '').trim(),
        createdAt: event.timestamp,
        updatedAt: event.timestamp,
        archivedAt: null
      };
      state.notes.push(nextNote);
      break;
    }

    case EventTypes.UPDATE_NOTE:
      state.notes = (state.notes || []).map((note) => (
        note.noteId === event.payload.noteId
            ? {
              ...note,
              ...(event.payload.changes || {}),
              contentHtml: Object.prototype.hasOwnProperty.call((event.payload.changes || {}), 'contentHtml')
                ? sanitizeProjectDescriptionHtml(event.payload.changes.contentHtml || '')
                : sanitizeProjectDescriptionHtml(note.contentHtml || ''),
              updatedAt: Math.max(note.updatedAt || 0, event.timestamp)
            }
          : note
      ));
      break;

    case EventTypes.DELETE_NOTE:
      state.notes = (state.notes || []).filter((note) => note.noteId !== event.payload.noteId);
      break;

    case EventTypes.CREATE_EPIC:
    case EventTypes.UPDATE_EPIC:
    case EventTypes.DELETE_EPIC:
    case EventTypes.CREATE_FEATURE:
    case EventTypes.UPDATE_FEATURE:
    case EventTypes.DELETE_FEATURE:
    case EventTypes.MOVE_FEATURE_TO_EPIC:
    case EventTypes.MOVE_TASK_TO_FEATURE:
      window.TaskMDAHierarchy.applyEventToState(state, event);
      break;

    case EventTypes.LOCK_RESOURCE: {
      const resourceType = String(event.payload?.resourceType || '').trim();
      const resourceId = String(event.payload?.resourceId || '').trim();
      if (!resourceType || !resourceId) break;
      const key = `${resourceType}:${resourceId}`;
      const ttlMs = Math.max(30 * 1000, Math.min(60 * 60 * 1000, Number(event.payload?.ttlMs || 0) || DEFAULT_LOCK_TTL_MS));
      const lockId = String(event.payload?.lockId || '').trim() || uuidv4();
      state.resourceLocks[key] = {
        resourceType,
        resourceId,
        lockId,
        ownerUserId: String(event.payload?.ownerUserId || event.author || '').trim(),
        ownerName: String(event.payload?.ownerName || '').trim(),
        scope: String(event.payload?.scope || '').trim(),
        updatedAt: event.timestamp,
        expiresAt: event.timestamp + ttlMs
      };
      break;
    }

    case EventTypes.UNLOCK_RESOURCE: {
      const resourceType = String(event.payload?.resourceType || '').trim();
      const resourceId = String(event.payload?.resourceId || '').trim();
      if (!resourceType || !resourceId) break;
      const key = `${resourceType}:${resourceId}`;
      const existing = state.resourceLocks[key];
      if (!existing) break;
      const wantedLockId = String(event.payload?.lockId || '').trim();
      const ownerUserId = String(event.payload?.ownerUserId || event.author || '').trim();
      if (wantedLockId && String(existing.lockId || '') !== wantedLockId) break;
      if (ownerUserId && String(existing.ownerUserId || '') !== ownerUserId) break;
      delete state.resourceLocks[key];
      break;
    }
  }

  state.lastUpdated = Date.now();
  if (!isNew) return true;
  for (const theme of themesToUpsert) {
    await upsertGlobalTheme(theme);
  }
  await mirrorCreationEventToGlobalFeed(event, state);
  if (event.type === EventTypes.DELETE_TASK) await removeTaskAnnouncement({ sourceType: 'project', sourceProjectId: event.projectId, taskId: event.payload.taskId });
  return true;
}

/**
 * Évalue les droits de lecture d'un projet pour l'utilisateur courant
 * (membres, mode privé/public, accès via clé partagée locale).
 */
function isProjectMember(state, userId) {
  const ids = getCurrentUserIdAliases().has(userId) ? getCurrentUserIdAliases() : new Set([userId]);
  return (state?.members || []).some((member) => ids.has(member.userId));
}

function hasProjectAccess(state, userId = getCurrentUserId()) {
  if (!state || !state.project || state.project.deletedAt) return false;
  if (String(userId || '') === String(currentUser?.userId || '') && isSuperAdmin()) return true;
  const members = Array.isArray(state.members) ? state.members : [];
  const aliasIds = getCurrentUserIdAliases(userId);
  const normalizedMode = normalizeSharingMode(state.project.sharingMode, 'private');
  const readAccess = normalizeProjectReadAccess(
    state.project.readAccess,
    normalizedMode === 'private' ? 'private' : 'members'
  );
  const isMember = members.some((m) => aliasIds.has(String(m?.userId || '').trim()));
  if (isMember) return true;
  const removedMembers = state.removedMembers || [];
  if (removedMembers.some((m) => aliasIds.has(m.userId))) return normalizedMode === 'shared' && readAccess === 'public';
  if (state.project.createdBy && aliasIds.has(String(state.project.createdBy || '').trim())) return true;
  if (members.length === 0 && !state.project.createdBy) return true; // compatibilité anciens jeux de données
  if (normalizedMode === 'private') {
    // Politique local-first: les projets privés restent visibles pour l'utilisateur local,
    // y compris quand le dossier collectif est connecté.
    return true;
  }
  if (readAccess === 'public') return true;
  const projectId = String(state.project.projectId || state.projectId || '').trim();
  // Un membre ajouté par son nom peut avoir un autre identifiant sur son propre poste : la clé ne suffit pas s'il a été retiré.
  const me = normalizeSearch(currentUser?.name || '');
  const isRemovedByName = !!me && removedMembers.some((m) => normalizeSearch(m.displayName) === me);
  if (projectId && localSharedKeyProjectIds.has(projectId) && !isRemovedByName) return true;
  return false;
}

function isProjectAccessViaLocalSharedKey(state, userId = getCurrentUserId()) {
  if (!state || !state.project || state.project.deletedAt) return false;
  const normalizedMode = normalizeSharingMode(state.project.sharingMode, 'private');
  if (normalizedMode !== 'shared') return false;
  const readAccess = normalizeProjectReadAccess(state.project.readAccess, 'members');
  if (readAccess === 'public') return false;
  const members = Array.isArray(state.members) ? state.members : [];
  const aliasIds = getCurrentUserIdAliases(userId);
  const isMember = members.some((m) => aliasIds.has(String(m?.userId || '').trim()));
  if (isMember) return false;
  if (state.project.createdBy && aliasIds.has(String(state.project.createdBy || '').trim())) return false;
  const projectId = String(state.project.projectId || state.projectId || '').trim();
  return Boolean(projectId && localSharedKeyProjectIds.has(projectId));
}

/**
 * Retourne l'état projeté d'un projet, avec option de bypass du contrôle
 * d'accès pour les opérations techniques internes.
 */
async function getProjectState(projectId, options = {}) {
  if (!isValidIdbKey(projectId)) return null;
  const state = await getDecrypted('localState', projectId, 'projectId');
  if (!state) return null;
  if (!Array.isArray(state.notes)) state.notes = [];
  if (!state.resourceLocks || typeof state.resourceLocks !== 'object') {
    state.resourceLocks = {};
  } else {
    state.resourceLocks = pruneResourceLocksMap(state.resourceLocks);
  }
  if (options.ignoreAccessCheck) return state;
  return hasProjectAccess(state) ? state : null;
}

// Changements du dernier projet lu : ils ne se modifient jamais, seuls les nouveaux sont déchiffrés.
let projectJournal = { projectId: '', events: new Map() };

/**
 * Retourne l'historique d'événements d'un projet (plus récents d'abord).
 */
async function getProjectEvents(projectId) {
  try {
    const normalizedProjectId = String(projectId || '').trim();
    if (!normalizedProjectId) return [];
    if (projectJournal.projectId !== normalizedProjectId) projectJournal = { projectId: normalizedProjectId, events: new Map() };
    const { events: known } = projectJournal;
    const ids = await getDatabase().getAllKeysFromIndex('events', 'projectId', normalizedProjectId);
    const missing = await Promise.all(ids.filter((id) => !known.has(id)).map((id) => getDecrypted('events', id, 'eventId')));
    missing.forEach((event) => event && known.set(event.eventId, event));
    return [...known.values()].sort((a, b) => b.timestamp - a.timestamp);
  } catch (error) {
    console.error('Error getting project events:', error);
    return [];
  }
}

/**
 * Liste les projets visibles pour l'utilisateur.
 */
async function getAllProjects() {
  try {
    return (await getAllProjectStates()).map((state) => state.project);
  } catch (error) {
    console.error('Error getting projects:', error);
    return [];
  }
}

/** Reconstruit depuis le journal les projets dont l'état manque ou ne s'ouvre plus ; renvoie leur nombre. */
async function recoverLocalProjectsFromEvents() {
  try {
    const db = getDatabase();
    // D'anciennes lignes n'ont pas leur projet dans l'index : réécrites une fois pour toutes.
    if (await db.countFromIndex('events', 'projectId') < await db.count('events')) {
      for (const event of await getAllDecrypted('events', 'eventId')) await putEncrypted('events', event, 'eventId');
    }
    const known = new Set((await getAllDecrypted('localState', 'projectId')).map((state) => state.projectId));
    const missing = [];
    for (let cursor = await db.transaction('events').store.index('projectId').openKeyCursor(null, 'nextunique'); cursor; cursor = await cursor.continue()) {
      if (cursor.key && !known.has(cursor.key)) missing.push(cursor.key);
    }
    let rebuilt = 0;
    for (const projectId of missing) {
      const events = (await getProjectEvents(projectId)).sort(eventOrder.compare);
      if (!events.some((event) => event.type === EventTypes.CREATE_PROJECT)) continue;
      const { state } = await foldEvents(await createEmptyProjectState(projectId), events, { isReplay: true });
      if (!state.project || state.project.deletedAt) continue;
      await putEncrypted('localState', state, 'projectId');
      rebuilt += 1;
    }
    return rebuilt;
  } catch (error) {
    console.warn('Local project recovery from events failed:', error);
    return 0;
  }
}
