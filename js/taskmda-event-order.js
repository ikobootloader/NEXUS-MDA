/**
 * Ordre des changements d'un projet partagé. Ils arrivent dans le désordre (dossier lent, fichier verrouillé, poste resté
 * hors connexion) et chacun est appliqué dès sa réception. Quand un retardataire change ce qui a déjà été décidé, le projet
 * est relu en entier, dans l'ordre des dates : tous les postes arrivent au même résultat.
 * Tenu dans l'état du projet : `latestAt`, `authorTimes` (dernier changement reçu, en tout et par personne) et `setAside`
 * (changements reçus mais non appliqués : `{ eventId, at, itemId, reason }`, sans `reason` si l'élément visé est inconnu).
 */
(function (global) {
  'use strict';

  const MAX_SET_ASIDE = 500;

  // Listes du projet où chercher l'élément visé, et son identifiant.
  const KINDS = {
    TASK: [['tasks'], 'taskId'], NOTE: [['notes'], 'noteId'], DOCUMENT: [['documents', 'removedDocuments'], 'docId'], MESSAGE: [['messages'], 'messageId'],
    EPIC: [['epics'], 'epicId'], FEATURE: [['features'], 'featureId'], GROUP: [['groups'], 'groupId'], USER_GROUP: [['userGroups'], 'groupId'], INVITE: [['invites'], 'inviteId']
  };

  /** `{ kind, itemId, isNew }`, ou `null` si le changement ne porte pas sur un élément du projet. */
  function readTarget({ type, eventId, payload }) {
    if (type === 'SEND_MESSAGE') return { kind: 'MESSAGE', itemId: payload.messageId || eventId, isNew: true };
    const [, action, kind] = /^(CREATE|UPDATE|DELETE|MOVE)_(USER_GROUP|[A-Z]+)/.exec(type) || [];
    return KINDS[kind] ? { kind, itemId: payload[KINDS[kind][1]], isNew: action === 'CREATE' } : null;
  }

  function findItem(state, { kind, itemId }) {
    const [lists, idField] = KINDS[kind];
    return lists.flatMap((list) => state[list] || []).find((item) => item[idField] === itemId);
  }

  /** Date du dernier changement de rôle de la personne, ou de son retrait. */
  function getRoleTime(state, userId) {
    return Math.max(state.fieldTimes?.[`ADD_MEMBER:${userId}`]?.role || 0,
      state.members.find((item) => item.userId === userId)?.joinedAt || 0,
      state.removedMembers?.find((item) => item.userId === userId)?.at || 0);
  }

  const getLatestTime = (state, key) => Math.max(0, ...Object.values(state.fieldTimes?.[key] || {}));

  /** Un changement part toujours après ce dont il dépend et après mes précédents, même si l'horloge d'un collègue avance sur celle de ce poste. */
  function getMinTime(state, event) {
    const target = readTarget(event);
    const item = target && !target.isNew && findItem(state, target);
    return 1 + Math.max(state.project?.createdAt || 0, state.authorTimes?.[event.author] || 0, getRoleTime(state, event.author), getLatestTime(state, 'UPDATE_PROJECT:'),
      event.payload?.userId ? getRoleTime(state, event.payload.userId) : 0,
      ...(item ? [item.movedAt || item.createdAt || item.timestamp || 0, getLatestTime(state, `UPDATE_${target.kind}:${target.itemId}`)] : []));
  }

  /** Projet ou élément visé absent : sa création n'est pas encore arrivée, ou il a été supprimé. Rien ne précède la création d'un projet. */
  function isTargetUnknown(state, event) {
    if (!state.project && event.signature) return event.type !== 'CREATE_PROJECT';
    const target = readTarget(event);
    return !!target && !target.isNew && !findItem(state, target);
  }

  /** `reason` : droit qui manque à l'auteur, ou `null`. `state` : le projet avant ce changement. */
  function needsReplay(state, event, reason) {
    const { type, author, timestamp, payload } = event;
    if (!(timestamp < state.latestAt)) return false;
    if (reason || ['CREATE_PROJECT', 'ADD_THEME', 'REMOVE_THEME'].includes(type)) return true;
    // Ses droits, ou l'archivage du projet, ont changé depuis.
    if (getRoleTime(state, author) > timestamp || state.fieldTimes?.['UPDATE_PROJECT:']?.archivedForAllAt > timestamp) return true;
    if (type === 'ADD_MEMBER' || type === 'REMOVE_MEMBER') return Math.max(state.authorTimes[payload.userId] || 0, getRoleTime(state, payload.userId)) > timestamp;
    const theme = payload.theme || payload.changes?.theme;
    if (theme && !state.themes?.includes(theme)) return true; // retirée depuis, peut-être
    if (type === 'UPDATE_PROJECT') return 'archivedForAllAt' in (payload.changes || {});
    const itemId = readTarget(event)?.itemId;
    return !!itemId && state.setAside.some((item) => item.itemId === itemId && item.at > timestamp);
  }

  function noteReceived(state, { author, timestamp }) {
    state.latestAt = Math.max(state.latestAt || 0, timestamp);
    state.authorTimes = { ...state.authorTimes, [author]: Math.max(state.authorTimes?.[author] || 0, timestamp) };
    state.setAside ||= [];
  }

  function setAside(state, event, reason) {
    const item = { eventId: event.eventId, at: event.timestamp, itemId: readTarget(event)?.itemId || null, reason };
    state.setAside = [...state.setAside, item].slice(-MAX_SET_ASIDE);
  }

  /** À date égale, le même ordre sur tous les postes ; un projet et ses premiers éléments ont parfois la même. */
  const isCreation = (event) => event.type === 'CREATE_PROJECT';
  const compare = (a, b) => a.timestamp - b.timestamp || isCreation(b) - isCreation(a) || (a.eventId < b.eventId ? -1 : 1);

  global.TaskMDAEventOrder = { getMinTime, isTargetUnknown, needsReplay, noteReceived, setAside, compare };
}(window));
