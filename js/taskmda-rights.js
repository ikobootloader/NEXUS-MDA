/**
 * Droits de l'auteur d'un changement de projet, vérifiés à la réception : un changement qui les dépasse n'est pas appliqué,
 * et il est noté. Seuls les changements signés comptent : l'auteur des autres n'est pas prouvé. Les règles sont celles de
 * l'écran (`can…` dans `taskmda-team.js`), appliquées à une autre personne. L'ordre d'arrivée est l'affaire de
 * `taskmda-event-order.js`.
 */
(function (global) {
  'use strict';

  const MAX_ITEMS = 100;

  const isOnly = (changes, fields) => Object.keys(changes || {}).every((field) => fields.includes(field));

  // Ce qu'un responsable de tâche peut changer sans en être l'auteur ; une tâche récurrente terminée est replanifiée.
  const TASK_PROGRESS_FIELDS = ['subtasks', 'attachments', 'status', 'completedAt', 'archivedAt', 'dueDate', 'deadlineMode', 'deadlineDate', 'deadlineAt', 'deadlineMonth', 'deadlineYear', 'deadlineStart', 'deadlineEnd'];
  // L'archivage automatique des tâches terminées part du premier poste qui le fait, quelle que soit la personne.
  const TASK_ARCHIVE_FIELDS = ['status', 'completedAt', 'archivedAt'];
  const PROJECT_IDENTITY_FIELDS = ['projectId', 'createdBy', 'createdAt', 'deletedAt'];
  // Ce qui dit de qui est un élément, et lequel il est : personne ne le change après coup, quel que soit son rôle.
  const ITEM_IDENTITY_FIELDS = ['taskId', 'noteId', 'docId', 'messageId', 'author', 'authorName', 'createdBy', 'createdByName', 'createdAt', 'timestamp'];
  const DOCUMENT_RESTORE_FIELDS = ['removedAt', 'removedBy', 'removedByName', 'removalReason'];

  /**
   * - `isSuperAdmin(userId, time)` : l'était-il à cette date ? `readRole({ role, roleKey })` : `owner`, `manager` ou `member` ;
   * - `getAssigneeIds(task, state)` : `null` pour un responsable désigné par son seul nom ; `isDone(task)` ;
   * - `read()`, `write(items)` : liste gardée sur ce poste.
   */
  function createModule(opts) {
    let items = null;

    /** `owner`, `manager`, `member`, ou `null` si la personne n'est pas du projet. */
    function getRole(state, { author: userId, timestamp }) {
      if (opts.isSuperAdmin(userId, timestamp)) return 'owner';
      const member = state.members.find((item) => item.userId === userId);
      if (member) return opts.readRole(member);
      const isRemoved = (state.removedMembers || []).some((item) => item.userId === userId);
      return !isRemoved && state.project.createdBy === userId ? 'owner' : null;
    }

    /** Un nom seul ne prouve rien, ni dans un sens ni dans l'autre : le doute profite à l'auteur. */
    const isAssigned = (state, task, userId) => opts.getAssigneeIds(task, state).some((id) => !id || id === userId)
      || !!state.formerAssignees?.[task.taskId]?.includes(userId);

    /** Une personne à qui la tâche vient d'être retirée ne le sait pas toujours : son avancement reste accepté. */
    function keepFormerAssignees(state, { type, payload }) {
      const task = type === 'UPDATE_TASK' && 'assignees' in (payload.changes || {}) && state.tasks.find((item) => item.taskId === payload.taskId);
      if (!task) return;
      const ids = [...(state.formerAssignees?.[task.taskId] || []), ...opts.getAssigneeIds(task, state).filter(Boolean)];
      state.formerAssignees = { ...state.formerAssignees, [task.taskId]: [...new Set(ids)] };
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

    function findItem(state, { taskId, noteId, docId, messageId }) {
      if (taskId) return state.tasks.find((item) => item.taskId === taskId);
      if (noteId) return state.notes.find((item) => item.noteId === noteId);
      if (messageId) return state.messages.find((item) => item.messageId === messageId);
      return [...state.documents, ...(state.removedDocuments || [])].find((item) => item.docId === docId);
    }

    /** Écrire au nom d'une autre personne : dès la création pour un message ou une note, ou en changeant l'auteur ensuite. */
    function isForged(state, { type, author, payload }) {
      if (type === 'SEND_MESSAGE' || type === 'CREATE_NOTE') return [payload.author, payload.createdBy].some((userId) => userId && userId !== author);
      if (!/^UPDATE_(TASK|NOTE|DOCUMENT|MESSAGE)$/.test(type) || !payload.changes) return false;
      const item = findItem(state, payload);
      return !!item && ITEM_IDENTITY_FIELDS.some((field) => field in payload.changes && (payload.changes[field] ?? '') !== (item[field] ?? ''));
    }

    /** Changement d'une tâche, d'une note, d'un message ou d'un document par quelqu'un qui n'en est pas l'auteur. */
    function checkItemChange(state, event) {
      const { type, author, payload } = event;
      const item = findItem(state, payload);
      if (!item || (payload.messageId ? item.author : item.createdBy) === author) return null;
      if (type === 'UPDATE_TASK' && isOnly(payload.changes, TASK_PROGRESS_FIELDS) && isAssigned(state, item, author)) return null;
      if (type === 'UPDATE_MESSAGE' && 'reaction' in payload) return null;
      if (type === 'UPDATE_DOCUMENT') {
        if (isOnly(payload.changes, ['linkedTaskIds'])) return null;
        if (item.removedBy === author && isOnly(payload.changes, DOCUMENT_RESTORE_FIELDS)) return null;
      }
      return 'author';
    }

    function isAutomaticArchive(state, { type, payload }) {
      return type === 'UPDATE_TASK' && !!payload.changes?.archivedAt && isOnly(payload.changes, TASK_ARCHIVE_FIELDS)
        && state.tasks.some((item) => item.taskId === payload.taskId && opts.isDone(item));
    }

    function findMissingRight(state, event) {
      const { type, author, payload } = event;
      const role = getRole(state, event);
      if (isAutomaticArchive(state, event)) return null;
      if (!role) return 'member';
      if (type === 'DELETE_PROJECT' || (type === 'UPDATE_PROJECT' && PROJECT_IDENTITY_FIELDS.some((field) => field in (payload.changes || {})))) return role === 'owner' ? null : 'owner';
      if (type === 'LOCK_RESOURCE' || type === 'UNLOCK_RESOURCE') return (payload.ownerUserId || author) === author ? null : 'author';
      const isRestore = type === 'UPDATE_PROJECT' && payload.changes?.archivedForAllAt === null;
      if (state.project.archivedForAllAt && !isRestore) return 'archived';
      if (isForged(state, event)) return 'author';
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
     * personne ; `archived`, projet archivé pour tous. `state` : le projet avant ce changement ; `state.creatorId` : son
     * créateur, tel que ce poste ou la personne qui l'a invité le connaît, contre une fausse création antidatée.
     */
    function findProblem(state, event) {
      if (event.type === 'CREATE_PROJECT') {
        const creatorId = state.creatorId || state.project?.createdBy;
        return !creatorId || creatorId === event.author ? null : 'owner';
      }
      return state.project ? findMissingRight(state, event) : null;
    }

    async function save(next) {
      items = next;
      await opts.write(next);
    }

    /** Note ce changement refusé ; sans `reason`, le retire de la liste. */
    async function note(change, reason) {
      items ||= await opts.read();
      const known = items.find((item) => item.eventId === change.eventId);
      if (known?.reason === (reason || undefined)) return;
      const others = items.filter((item) => item !== known);
      await save(reason ? [{ ...change, reason }, ...others].sort((a, b) => b.at - a.at).slice(0, MAX_ITEMS) : others);
    }

    /** Même réponse que `findProblem`, notée dans la liste ; un projet relu dans l'ordre peut lever une note. */
    async function check(state, event) {
      if (!event.signature) return null;
      const { eventId, projectId, author, type, timestamp } = event;
      const reason = findProblem(state, event);
      await note({ eventId, projectId, projectName: state.project?.name || '', author, type, at: timestamp }, reason);
      return reason;
    }

    /** Du plus récent au plus ancien. */
    async function list() {
      items ||= await opts.read();
      return items.filter((item) => !item.isHidden);
    }

    /** Masqués plutôt qu'effacés : ils reviendraient quand le projet est relu depuis le début. */
    async function clear() {
      items ||= await opts.read();
      await save(items.map((item) => ({ ...item, isHidden: true })));
    }

    return { getRole, findProblem, check, note, keepFormerAssignees, list, clear };
  }

  global.TaskMDARights = { createModule };
}(window));
