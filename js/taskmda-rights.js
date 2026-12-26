/**
 * Droits de l'auteur d'un changement de projet, vérifiés à la réception. Simple observation : le changement est appliqué
 * comme avant, et noté s'il dépasse les droits de la personne. Seuls les changements signés comptent : l'auteur des autres
 * n'est pas prouvé. Les règles sont celles de l'écran (`can…` dans `taskmda-team.js`), appliquées à une autre personne.
 */
(function (global) {
  'use strict';

  const MAX_ITEMS = 100;

  const isOnly = (changes, fields) => Object.keys(changes || {}).every((field) => fields.includes(field));

  // Ce qu'un responsable de tâche peut changer sans en être l'auteur ; une tâche récurrente terminée est replanifiée.
  const TASK_PROGRESS_FIELDS = ['subtasks', 'attachments', 'status', 'completedAt', 'archivedAt', 'dueDate', 'deadlineMode', 'deadlineDate', 'deadlineAt', 'deadlineMonth', 'deadlineYear', 'deadlineStart', 'deadlineEnd'];
  // L'archivage automatique des tâches terminées part du premier poste qui le fait, quelle que soit la personne.
  const TASK_ARCHIVE_FIELDS = ['status', 'completedAt', 'archivedAt'];
  const DOCUMENT_RESTORE_FIELDS = ['removedAt', 'removedBy', 'removedByName', 'removalReason'];

  /**
   * - `isSuperAdmin(userId)`, `readRole({ role, roleKey })` : `owner`, `manager` ou `member` ;
   * - `isAssigned(task, userId, state)`, `isDone(task)` ;
   * - `read()`, `write(items)` : liste gardée sur ce poste.
   */
  function createModule(opts) {
    let items = null;

    function getRole(state, userId) {
      if (opts.isSuperAdmin(userId)) return 'owner';
      const member = state.members.find((item) => item.userId === userId);
      if (member) return opts.readRole(member);
      const isRemoved = (state.removedMembers || []).some((item) => item.userId === userId);
      return !isRemoved && state.project.createdBy === userId ? 'owner' : null;
    }

    /** Écrit avant le dernier changement de rôle de la personne, ou son retrait : ses droits d'alors ne sont plus connus. */
    function isOlderThanRole(state, { author, timestamp }) {
      const removed = (state.removedMembers || []).find((item) => item.userId === author);
      return timestamp < Math.max(state.fieldTimes?.[`ADD_MEMBER:${author}`]?.role || 0, removed?.at || 0);
    }

    function isAfterArchive(state, { timestamp }) {
      return !!state.project.archivedForAllAt && timestamp > (state.fieldTimes?.['UPDATE_PROJECT:']?.archivedForAllAt || 0);
    }

    function wasReassignedSince(state, { payload, timestamp }) {
      return Object.entries(state.fieldTimes?.[`UPDATE_TASK:${payload.taskId}`] || {})
        .some(([field, time]) => field.startsWith('assignee') && time > timestamp);
    }

    function checkMemberChange(state, { type, author, payload }, role) {
      const member = state.members.find((item) => item.userId === payload.userId);
      const current = member && opts.readRole(member);
      const next = type === 'ADD_MEMBER' ? (payload.role ? opts.readRole(payload) : current || 'member') : null;
      // Mise à jour de son propre nom, sans changement de rôle.
      if (payload.userId === author && next === (current || role)) return null;
      if (role === 'owner') return null;
      if (role === 'member') return 'manager';
      return (current || 'member') === 'member' && (next || 'member') === 'member' ? null : 'owner';
    }

    /** Changement d'une tâche, d'une note, d'un message ou d'un document par quelqu'un qui n'en est pas l'auteur. */
    function checkItemChange(state, event) {
      const { type, author, payload } = event;
      if (payload.taskId) {
        const task = state.tasks.find((item) => item.taskId === payload.taskId);
        if (!task || task.createdBy === author) return null;
        if (type === 'UPDATE_TASK' && isOnly(payload.changes, TASK_PROGRESS_FIELDS)
          && (opts.isAssigned(task, author, state) || wasReassignedSince(state, event))) return null;
        return 'author';
      }
      if (payload.messageId) {
        const message = state.messages.find((item) => item.messageId === payload.messageId);
        return !message || 'reaction' in payload || message.author === author ? null : 'author';
      }
      if (payload.noteId) {
        const note = state.notes.find((item) => item.noteId === payload.noteId);
        return !note || note.createdBy === author ? null : 'author';
      }
      const document = [...state.documents, ...(state.removedDocuments || [])].find((item) => item.docId === payload.docId);
      if (!document || document.createdBy === author) return null;
      if (type === 'UPDATE_DOCUMENT') {
        if (isOnly(payload.changes, ['linkedTaskIds'])) return null;
        if (document.removedBy === author && isOnly(payload.changes, DOCUMENT_RESTORE_FIELDS)) return null;
      }
      return 'author';
    }

    function isAutomaticArchive(state, { type, payload }) {
      return type === 'UPDATE_TASK' && !!payload.changes?.archivedAt && isOnly(payload.changes, TASK_ARCHIVE_FIELDS)
        && state.tasks.some((item) => item.taskId === payload.taskId && opts.isDone(item));
    }

    function findMissingRight(state, event) {
      const { type, author, payload } = event;
      const role = getRole(state, author);
      if (type === 'CREATE_PROJECT') return state.project.createdBy === author ? null : 'owner';
      if (isAutomaticArchive(state, event)) return null;
      if (!role) return 'member';
      if (type === 'DELETE_PROJECT') return role === 'owner' ? null : 'owner';
      if (type === 'LOCK_RESOURCE' || type === 'UNLOCK_RESOURCE') return (payload.ownerUserId || author) === author ? null : 'author';
      const isRestore = type === 'UPDATE_PROJECT' && payload.changes?.archivedForAllAt === null;
      if (isAfterArchive(state, event) && !isRestore) return 'archived';
      if (type === 'ADD_MEMBER' || type === 'REMOVE_MEMBER') return checkMemberChange(state, event, role);
      if (type === 'CREATE_INVITE' && role === 'manager') return opts.readRole(payload) === 'member' ? null : 'owner';
      if (role !== 'member') return null;
      if (['CREATE_TASK', 'CREATE_NOTE', 'CREATE_DOCUMENT', 'SEND_MESSAGE'].includes(type)) {
        return [payload.createdBy, payload.author].every((userId) => !userId || userId === author) ? null : 'author';
      }
      if (/^(UPDATE|DELETE)_(TASK|NOTE|DOCUMENT|MESSAGE)$/.test(type)) return checkItemChange(state, event);
      return 'manager';
    }

    /**
     * Droit qui manque à l'auteur, ou `null` : `member`, `manager` ou `owner`, rôle nécessaire ; `author`, élément d'une autre
     * personne ; `archived`, projet archivé pour tous. `state` : le projet avant ce changement.
     */
    function findProblem(state, event) {
      if (!state.project) return null;
      const right = findMissingRight(state, event);
      return right && right !== 'archived' && isOlderThanRole(state, event) ? null : right;
    }

    async function save(next) {
      items = next;
      await opts.write(next);
    }

    /** Un projet relu depuis le début est jugé dans l'ordre : un doute dû à l'ordre d'arrivée disparaît alors. */
    async function watch(state, event) {
      if (!event.signature) return;
      const { eventId, projectId, author, type, timestamp } = event;
      const reason = findProblem(state, event);
      items ||= await opts.read();
      const known = items.find((item) => item.eventId === eventId);
      if (known?.reason === (reason || undefined)) return;
      const others = items.filter((item) => item !== known);
      if (!reason) return save(others);
      const item = { eventId, projectId, projectName: state.project.name || '', author, type, reason, at: timestamp };
      return save([item, ...others].sort((a, b) => b.at - a.at).slice(0, MAX_ITEMS));
    }

    /** Du plus récent au plus ancien. */
    async function list() {
      items ||= await opts.read();
      return items.filter((item) => !item.isHidden);
    }

    /** Masqués plutôt qu'effacés : un projet partagé est relu depuis le début à chaque connexion, et ils reviendraient. */
    async function clear() {
      items ||= await opts.read();
      await save(items.map((item) => ({ ...item, isHidden: true })));
    }

    return { findProblem, watch, list, clear };
  }

  global.TaskMDARights = { createModule };
}(window));
