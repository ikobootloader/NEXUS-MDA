/**
 * NexusAPI : point d'accès unique aux données pour les rubriques de l'application.
 * Domaines disponibles : `projects` et leurs `members`, `groups`, `epics` (chantiers), `features` (lots) et `invites` (invitations par e-mail), ainsi que `tasks`, `notes`, `documents` et `messages`, de projet et hors projet, `calendar`, `posts` (le Fil d'info) et `workflow`.
 *
 * Une tâche se désigne par sa référence (`buildGlobalTaskRef`) ou par `{ projectId, taskId }` / `{ id }`,
 * une note par `{ projectId, noteId }`, un document par `{ projectId, docId }` ou, hors projet, par leur identifiant.
 * Chaque écriture contrôle droits, verrou et contenu, enregistre, partage, puis renvoie
 * `{ ok: true, task | note | document | project, ... }` ou `{ ok: false, reason, message }`
 * (`reason` : not-found | forbidden | locked | invalid | failed).
 * Une modification est visible dans `list()` avant la fin de l'enregistrement ; son résultat porte `undo()`.
 *
 * Options communes :
 * - `silent` : ne pas afficher le motif d'un refus ;
 * - `system` : traitement automatique ou déjà autorisé par l'appelant (ni droit, ni verrou, ni animation).
 */
(function initNexusApiModule(global) {
  'use strict';

  const CHANNEL_NAME = 'nexus-mda-data';
  const TASK_STORES = ['localState', 'globalTasks'];
  const CACHED_STORES = [...TASK_STORES, 'globalNotes', 'globalDocs', 'globalMessages', 'globalCalendarItems', 'globalPosts', 'rgpdActivities', 'proposals', 'proposalAnswers'];
  // Magasins du Workflow, avec leur clé. Les versions de logiciels et les évolutions métier sont celles de l'État du SI ; les tâches et documents hors projet sont seulement lus ici.
  const WORKFLOW_STORES = {
    ...Object.fromEntries(['Communities', 'Services', 'Groups', 'Agents', 'Roles', 'JobTitles', 'Processes', 'ProcessSteps', 'Flows', 'ProcessTemplates', 'Tasks', 'Procedures', 'Software',
      'PermissionProfiles', 'PermissionAssignments', 'PermissionRequests', 'PermissionReviews', 'PermissionAudit',
      'ContingencyPlans', 'ContingencyActions', 'ContingencyActivations', 'ContingencyExercises', 'ContingencyReviews', 'ContingencyAudit',
      'Metrics', 'Audit', 'History'].map((name) => [`workflow${name}`, 'id'])),
    softwareVersions: 'softwareId', workflowEvolutions: 'id',
    globalTasks: 'id', globalDocs: 'id', globalThemes: 'themeKey', globalGroups: 'groupKey'
  };
  const WORKFLOW_LOGS = ['workflowAudit', 'workflowHistory', 'workflowPermissionAudit', 'workflowContingencyAudit'];
  const PROTECTED_FIELDS = ['id', 'taskId', 'createdAt', 'createdBy'];
  // Champs ouverts aux responsables de la tâche, même s'ils ne peuvent pas la modifier entièrement.
  const CONTRIBUTOR_FIELDS = new Set(['subtasks', 'attachments']);
  const NOTE_PROTECTED_FIELDS = ['noteId', 'createdAt', 'createdBy', 'createdByName'];
  // Classement personnel d'une note : sans effet sur le Fil d'info.
  const NOTE_SORT_FIELDS = new Set(['favoriteAt', 'pinnedAt']);
  const isPersonal = (changes) => Object.keys(changes).every((field) => NOTE_SORT_FIELDS.has(field));
  const DOCUMENT_PROTECTED_FIELDS = ['id', 'docId', 'createdAt', 'createdBy', 'removedAt', 'removedBy', 'removedByName', 'removalReason', 'versions'];
  // Rubriques où un fichier du dossier partagé peut être cité.
  const FILE_STORES = ['localState', 'globalTasks', 'globalDocs', 'globalNotes', 'globalPosts', 'globalMessages'];
  const PROJECT_PROTECTED_FIELDS = ['projectId', 'createdAt', 'createdBy', 'deletedAt', 'archivedAt', 'archivedBy', 'archivedForAllAt', 'archivedForAllBy', 'archivedForAllByName', 'archiveReason'];
  const REFUSALS = {
    forbidden: 'Action non autorisée',
    failed: 'Enregistrement impossible, la modification est annulée'
  };
  const ARCHIVED_PROJECT = 'Projet archivé pour tous : il doit être restauré pour être modifié';
  const { normalizeImportance } = global.TaskMDACoreUtils;
  const TASK_REFUSALS = { 'not-found': 'Tâche introuvable', invalid: 'Le titre est requis' };
  const NOTE_REFUSALS = { 'not-found': 'Note introuvable', invalid: 'Ajoutez un titre ou un contenu' };
  const DOCUMENT_REFUSALS = { 'not-found': 'Document introuvable', invalid: 'Le nom du document est requis' };
  const MESSAGE_REFUSALS = { 'not-found': 'Message introuvable', invalid: 'Le message ne peut pas être vide' };
  const POST_REFUSALS = { 'not-found': 'Information introuvable', invalid: 'Écrivez un texte ou joignez un fichier' };
  const POST_PROTECTED_FIELDS = ['postId', 'createdAt', 'authorUserId', 'authorName', 'deletedAt'];
  const PROPOSAL_REFUSALS = { 'not-found': 'Proposition introuvable', invalid: 'Il faut un titre et au moins un validateur', forbidden: 'Une proposition acceptée ou retirée ne se modifie plus' };
  const CALENDAR_REFUSALS = { 'not-found': 'Information introuvable', invalid: 'Titre et date de début requis, fin non antérieure au début' };
  const MEMBER_REFUSALS = { 'not-found': 'Membre introuvable', invalid: 'Rôle inconnu' };
  const GROUP_REFUSALS = { 'not-found': 'Groupe introuvable', invalid: 'Nom de groupe requis' };
  const EPIC_REFUSALS = { 'not-found': 'Chantier introuvable', invalid: 'Nom du chantier requis' };
  const FEATURE_REFUSALS = { 'not-found': 'Lot introuvable', invalid: 'Nom du lot requis' };
  const INVITE_REFUSALS = { 'not-found': 'Invitation introuvable', invalid: 'Nom invité requis' };
  const INVITE_STATUSES = ['pending', 'sent', 'accepted', 'declined'];
  const PROJECT_REFUSALS = { 'not-found': 'Projet introuvable', invalid: 'Le nom du projet est requis' };

  function createModule(opts) {
    const cache = new Map();
    const listeners = new Set();
    const channel = typeof global.BroadcastChannel === 'function' ? new global.BroadcastChannel(CHANNEL_NAME) : null;

    // ------------------------------------------------------------------ Lecture

    function readStore(storeName) {
      if (!opts.isUnlocked()) {
        cache.clear();
        return Promise.resolve([]);
      }
      if (!cache.has(storeName)) {
        const reading = opts.readAll(storeName);
        cache.set(storeName, reading);
        reading.catch(() => {
          if (cache.get(storeName) === reading) cache.delete(storeName);
        });
      }
      return cache.get(storeName);
    }

    function emit(change) {
      listeners.forEach((listener) => {
        try {
          listener(change);
        } catch (error) {
          console.error('[NexusAPI] abonné en erreur', error);
        }
      });
    }

    /** Appelé par la couche de stockage après chaque écriture, d'où qu'elle vienne. */
    function storeChanged(storeName) {
      if (!CACHED_STORES.includes(storeName)) return;
      cache.delete(storeName);
      channel?.postMessage(storeName);
      emit({ storeName, origin: 'local' });
    }

    channel?.addEventListener('message', ({ data: storeName }) => {
      if (!CACHED_STORES.includes(storeName)) return;
      cache.delete(storeName);
      emit({ storeName, origin: 'tab' });
    });

    /**
     * `listener({ origin, storeName })` après une écriture (origin : local | tab), ou
     * `listener({ origin: 'pending', kind: 'task' | 'note' | 'document' | 'project' | 'member' | 'message' | 'calendarItem' | 'post' | 'activity' | 'proposal' | 'workflow', projectId })` quand une modification en attente apparaît ou est retirée.
     * Renvoie la fonction de désabonnement.
     */
    function subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }

    /** États des projets accessibles, modifications en cours comprises ; un projet en cours de suppression n'y est plus. */
    async function readVisibleStates() {
      const waiting = new Map(projectWriter.pending);
      return applyPendingProjects(opts.filterVisibleStates(await readStore('localState')), waiting);
    }

    function applyPendingProjects(states, source = projectWriter.pending) {
      if (!source.size) return states;
      return states.flatMap((state) => projectWriter.applyPending(null, [state.project], source)
        .map((project) => (project === state.project ? state : { ...state, project })));
    }

    // --------------------------------------------- Écriture commune aux domaines

    function refuse(reason, options, message = REFUSALS[reason]) {
      // Le verrou est déjà signalé par `checkLock`, avec le nom de la personne.
      if (!options.silent && reason !== 'locked') opts.notify(message);
      return { ok: false, reason, message };
    }

    /** Refus faute de droit ; un projet archivé pour tous en est la raison la plus probable. */
    function forbid(state, options) {
      return refuse('forbidden', options, state?.project?.archivedForAllAt ? ARCHIVED_PROJECT : REFUSALS.forbidden);
    }

    async function publish(projectId, type, payload, options = {}) {
      const event = opts.createEvent(type, projectId, opts.getUserId(), payload);
      await opts.publishEvent(event);
      if (options.share !== false) void opts.share(projectId, [event]);
      return event;
    }

    /**
     * Affichage immédiat, enregistrement, puis retour arrière en cas d'échec.
     * - `kind` : nom de l'enregistrement dans les résultats (`task`, `note`, `document`, `project`, `member`, `message`, `calendarItem`, `post`, `activity`, `proposal`) ;
     * - `keyOf(projectId, record)` : clé unique ;
     * - `recheck(found, options)` : relit l'enregistrement et revérifie les droits avant une annulation ;
     * - `persist(found, changes, options)` et `remove(found, options)` : écriture réelle.
     */
    function createWriter({ kind, keyOf, recheck, persist, remove }) {
      // Modifications affichées mais pas encore enregistrées : clé -> { changes } ou { removed }.
      const pending = new Map();

      /** Applique à des enregistrements lus dans le stockage les modifications en cours. */
      function applyPending(projectId, records, source = pending) {
        if (!source.size) return records;
        return records.flatMap((record) => {
          const entry = source.get(keyOf(projectId, record));
          if (!entry) return [record];
          return entry.removed ? [] : [{ ...record, ...entry.changes }];
        });
      }

      function showPending(found, entry) {
        const key = keyOf(found.projectId, found[kind]);
        const announce = () => emit({ origin: 'pending', kind, projectId: found.projectId || null });
        pending.set(key, entry);
        announce();
        return {
          settle: () => { if (pending.get(key) === entry) pending.delete(key); },
          revert() { this.settle(); announce(); }
        };
      }

      /** Affiche la modification, l'enregistre, et la retire de l'écran si l'enregistrement échoue. */
      async function write(found, changes, options) {
        if (options.system) return persist(found, changes, options);
        const shown = showPending(found, { changes });
        try {
          const saved = await persist(found, changes, options);
          shown.settle();
          return { ...saved, undo: () => undo(found, changes, options) };
        } catch (error) {
          console.error('[NexusAPI] enregistrement impossible', error);
          shown.revert();
          return refuse('failed', options);
        }
      }

      /** Remet les seuls champs modifiés à leur valeur précédente. */
      async function undo(before, changes, options) {
        const current = await recheck(before, options);
        if (!current.ok) return current;
        const previous = Object.entries(changes).map(([field, value]) => [field, before[kind][field] ?? (Array.isArray(value) ? [] : null)]);
        return write(current, global.TaskMDAListMerge.keepOthersItems(current[kind], Object.fromEntries(previous), changes), options);
      }

      /** Masque l'enregistrement, ou affiche `entry` ; rien n'est effacé ni partagé avant `commit()`. */
      function removeLater(found, options, entry = { removed: true }) {
        const shown = showPending(found, entry);
        return {
          ...found,
          async undo() {
            shown.revert();
            return found;
          },
          async commit() {
            let removed;
            try {
              removed = await remove(found, options);
            } catch (error) {
              console.error('[NexusAPI] suppression impossible', error);
              removed = refuse('failed', options);
            }
            if (removed.ok) shown.settle();
            else shown.revert();
            return removed;
          }
        };
      }

      return { pending, applyPending, write, removeLater };
    }

    // -------------------------------------------------------------------- Tâches

    const taskWriter = createWriter({
      kind: 'task',
      keyOf: (projectId, task) => (projectId ? `${projectId}/${task.taskId}` : task.id),
      recheck: (before, options) => check(before.ref, 'contribute', { ...options, label: 'Annulation' }),
      persist,
      remove: (found, options) => remove(found.ref, options)
    });
    const { applyPending, write } = taskWriter;

    /** Tâches visibles, projets et hors projet, de la plus récente à la plus ancienne. Lecture seule. */
    async function list() {
      // Photographié avant la lecture : une écriture qui s'achève entre-temps reste prise en compte.
      const waiting = new Map(taskWriter.pending);
      const [states, standaloneTasks] = await Promise.all([readVisibleStates(), readStore('globalTasks')]);
      const tasks = states.flatMap((state) => applyPending(state.project.projectId, state.tasks || [], waiting).map((task) => ({
        ...task,
        sourceType: 'project',
        sourceProjectId: state.project.projectId,
        sourceProjectName: state.project.name,
        theme: task.theme || state.project.name,
        sharingMode: state.project.sharingMode || 'shared'
      }))).concat(applyPending(null, standaloneTasks, waiting).map((task) => ({
        ...task,
        sourceType: 'standalone',
        sourceProjectId: null,
        sourceProjectName: 'Hors projet',
        theme: task.theme || 'Général',
        sharingMode: task.sharingMode || 'private'
      })));
      tasks.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      return { tasks, stateByProjectId: new Map(states.map((state) => [state.project.projectId, state])) };
    }

    function toRef(target) {
      if (typeof target === 'string') return target;
      const projectId = target?.projectId || null;
      return opts.buildRef({
        sourceType: projectId ? 'project' : 'standalone',
        sourceProjectId: projectId,
        taskId: target?.taskId || null,
        id: target?.id || null
      });
    }

    const RIGHTS = {
      edit: opts.canEdit,
      contribute: opts.canChangeStatus,
      remove: opts.canDelete
    };

    /** Vérifie qu'une action (`edit`, `contribute`, `remove`) est possible, sans rien enregistrer. */
    async function check(target, right, options = {}) {
      const ref = toRef(target);
      const found = await opts.resolve(ref);
      if (!found?.task) return refuse('not-found', options, TASK_REFUSALS['not-found']);
      if (found.sourceType === 'project' && !options.system) {
        if (!RIGHTS[right](found.task, found.state)) return forbid(found.state, options);
        if (!opts.checkLock(found.state, found.task.taskId, options.label || 'Modification')) {
          return refuse('locked', options, 'Tâche en cours de modification par une autre personne');
        }
      }
      return { ok: true, ref, ...found };
    }

    /** Un formulaire renvoie tous ses champs : seuls ceux qui changent partent, pour ne pas annuler ceux d'un collègue. */
    function onlyChanged(before, changes) {
      return Object.fromEntries(Object.entries(changes)
        .filter(([field, value]) => JSON.stringify(value) !== JSON.stringify(before[field])));
    }

    async function persist(found, changes, options = {}) {
      const { task } = found;
      if (found.sourceType === 'project') {
        const event = await publish(found.projectId, opts.EventTypes.UPDATE_TASK, {
          taskId: task.taskId, changes: onlyChanged(task, changes), ...(options.handover ? { handover: true } : {})
        });
        return { ...found, event, task: { ...task, ...changes, updatedAt: event.timestamp } };
      }
      const next = { ...task, ...changes, updatedAt: Date.now() };
      if (changes.status && !('completedAt' in changes)) {
        next.completedAt = changes.status === 'termine' ? (task.completedAt || Date.now()) : null;
      }
      await opts.writeStandalone(next);
      return { ...found, task: next };
    }

    function celebrate(found, options) {
      if (found.sourceType === 'standalone' && !options.system) opts.onStandaloneCompleted(found.task.id);
    }

    const isDone = (task) => opts.normalizeStatus(task.status) === 'termine';
    const isBlank = (value) => !String(value || '').trim();

    /** `options.seen` : listes telles qu'elles étaient affichées ; ce que des collègues y ont changé depuis est gardé. */
    async function update(target, rawChanges, options = {}) {
      const changes = { ...rawChanges };
      PROTECTED_FIELDS.forEach((field) => delete changes[field]);
      const right = Object.keys(changes).every((field) => CONTRIBUTOR_FIELDS.has(field)) ? 'contribute' : 'edit';
      const found = await check(target, right, options);
      if (!found.ok) return found;
      if ('title' in changes && isBlank(changes.title)) return refuse('invalid', options, TASK_REFUSALS.invalid);
      if ('status' in changes) changes.status = opts.normalizeStatus(changes.status);
      return write(found, global.TaskMDAListMerge.keepOthersItems(found.task, changes, options.seen), options);
    }

    /** Change le statut ; une tâche récurrente terminée est replanifiée (`transition.nextDueDate`). */
    async function setStatus(target, status, options = {}) {
      const found = await check(target, 'contribute', { label: 'Changement de statut', ...options });
      if (!found.ok) return found;
      if (opts.normalizeStatus(found.task.status) === opts.normalizeStatus(status)) return { ...found, unchanged: true };
      const transition = opts.buildStatusTransition(found.task, status);
      if (transition.didCompleteOccurrence) celebrate(found, options);
      return { ...await write(found, transition.changes, options), transition };
    }

    async function archive(target, options = {}) {
      const found = await check(target, 'edit', { label: 'Archivage', ...options });
      if (!found.ok) return found;
      if (!isDone(found.task)) celebrate(found, options);
      const now = Date.now();
      return write(found, {
        status: 'termine',
        completedAt: Number(options.completedAt || found.task.completedAt) || now,
        archivedAt: now,
        ...options.changes
      }, options);
    }

    async function restore(target, options = {}) {
      const found = await check(target, 'contribute', { label: 'Restauration', ...options });
      return found.ok ? write(found, { archivedAt: null }, options) : found;
    }

    /** Crée une tâche hors projet, ou dans `options.projectId`. `share: false` : l'appelant partage l'événement renvoyé. */
    async function create(data, options = {}) {
      try {
        return await insert(data, options);
      } catch (error) {
        if (options.system) throw error;
        console.error('[NexusAPI] création impossible', error);
        return refuse('failed', options, "Enregistrement impossible, la tâche n'est pas créée");
      }
    }

    async function insert(data, options) {
      if (isBlank(data?.title)) return refuse('invalid', options, TASK_REFUSALS.invalid);
      const status = opts.normalizeStatus(data.status);
      const { projectId } = options;
      if (!projectId) {
        const now = Date.now();
        const createdAt = (data.movedAt && Number(data.createdAt)) || now; // déplacée, elle garde sa date
        const task = { ...data, status, id: opts.uuid(), createdAt, updatedAt: now };
        if (status === 'termine') task.completedAt = data.completedAt || now;
        await opts.writeStandalone(task);
        return { ok: true, task, ref: toRef({ id: task.id }), sourceType: 'standalone' };
      }
      const state = await opts.getProjectState(projectId);
      if (!state?.project) return refuse('not-found', options, PROJECT_REFUSALS['not-found']);
      if (!options.system && !opts.canCreate(state)) return forbid(state, options);
      const taskId = data.taskId || opts.uuid();
      const event = await publish(projectId, opts.EventTypes.CREATE_TASK, {
        createdBy: opts.getUserId(), ...data, status, taskId
      }, options);
      return { ok: true, event, task: event.payload, ref: toRef({ projectId, taskId }), sourceType: 'project', projectId };
    }

    /** Suppression définitive et immédiate. La demande de confirmation reste à la charge de l'écran. */
    async function remove(target, options = {}) {
      const found = await check(target, 'remove', { label: 'Suppression', ...options });
      if (!found.ok) return found;
      if (found.sourceType === 'project') {
        await publish(found.projectId, opts.EventTypes.DELETE_TASK, { taskId: found.task.taskId });
      } else {
        await opts.deleteStandalone(found.task.id);
      }
      return found;
    }

    /**
     * Suppression différée : la tâche disparaît des listes, mais rien n'est effacé ni partagé
     * avant `commit()`. `undo()` la fait réapparaître.
     */
    async function removeLater(target, options = {}) {
      const found = await check(target, 'remove', { label: 'Suppression', ...options });
      return found.ok ? taskWriter.removeLater(found, options) : found;
    }

    /** Déplace une tâche vers un autre projet, ou hors projet si `projectId` est vide. `undo()` la remet à sa place, sous sa première référence. */
    async function move(target, projectId = null, options = {}) {
      const found = await check(target, 'remove', { label: 'Déplacement', ...options });
      if (!found.ok) return found;
      const { task } = found;
      const sourceProjectId = found.projectId || null;
      const nextProjectId = projectId || null;
      if (nextProjectId === sourceProjectId) return { ...found, unchanged: true };
      const state = nextProjectId ? await opts.getProjectState(nextProjectId) : null;
      if (nextProjectId && !state?.project) return refuse('not-found', options, PROJECT_REFUSALS['not-found']);
      if (nextProjectId && !opts.canCreate(state)) return refuse('forbidden', options, 'Action non autorisée sur le projet cible');
      const attachments = await opts.copyAttachments(task.attachments || [], nextProjectId || 'global', sourceProjectId);
      // Restée à sa place, une pièce jointe garde la clé de son projet d'origine, que les membres de l'autre n'ont pas.
      if (attachments.some(({ storageMode, storagePath }, index) => storageMode === 'fs' && storagePath === task.attachments[index].storagePath)) {
        return refuse('offline', options, 'Déplacement impossible : une pièce jointe du dossier partagé ne peut pas être recopiée');
      }
      const { id, taskId, updatedAt, sharingMode, featureId, linkedDocIds, groupId, groupName, ...content } = task;
      const created = await create({
        ...content,
        ...opts.readAssignees(task, found.state),
        createdBy: task.createdBy || opts.getUserId(),
        theme: task.theme || state?.themes?.[0] || 'General',
        attachments,
        movedFrom: [...(task.movedFrom || []), opts.buildMovedKey({ sourceProjectId, taskId, id })],
        movedAt: Date.now(),
        ...(nextProjectId ? {} : { sharingMode: 'private' }) // hors projet, une tâche reste sur ce poste
      }, { ...options, projectId: nextProjectId });
      if (!created.ok) return created;
      await remove(found.ref, { system: true });
      return {
        ...created,
        sourceProjectId,
        async undo() {
          if (sourceProjectId) await create({ ...task, movedAt: Date.now() }, { projectId: sourceProjectId, system: true });
          else await opts.writeStandalone(task);
          await remove(created.ref, { system: true, silent: true });
          return { ok: true, ref: found.ref, projectId: sourceProjectId, sourceProjectId: nextProjectId };
        }
      };
    }

    /** Enregistre telle quelle une tâche hors projet complète (import, reprise d'identités). */
    async function saveStandaloneRecord(task) {
      if (!task?.id) throw new Error('Tâche sans identifiant');
      await opts.writeStandalone(task);
    }

    // --------------------------------------------------------------------- Notes

    const isEmptyNote = (note) => isBlank(note.title) && isBlank(note.content);
    const noteWriter = createWriter({
      kind: 'note',
      keyOf: (projectId, note) => (projectId ? `${projectId}/${note.noteId}` : note.noteId),
      recheck: (before, options) => checkNote(before, options, true),
      persist: persistNote,
      remove: removeNote
    });

    /**
     * Notes visibles : hors projet, puis celles des projets accessibles (`sourceProjectId`).
     * `projects: false` s'en tient aux notes hors projet. Lecture seule.
     */
    async function listNotes({ projects = true } = {}) {
      const waiting = new Map(noteWriter.pending);
      const [standaloneNotes, states] = await Promise.all([readStore('globalNotes'), projects ? readVisibleStates() : []]);
      return {
        notes: noteWriter.applyPending(null, standaloneNotes, waiting).filter(opts.canReadNote)
          .concat(states.flatMap((state) => noteWriter.applyPending(state.project.projectId, state.notes || [], waiting)
            .map((note) => ({ ...note, sourceProjectId: state.project.projectId })))),
        stateByProjectId: new Map(states.map((state) => [state.project.projectId, state]))
      };
    }

    async function findNote(target) {
      const projectId = target?.projectId || null;
      const noteId = String(target?.noteId || target?.note?.noteId || (typeof target === 'string' ? target : ''));
      const isWanted = (note) => String(note.noteId) === noteId;
      if (projectId) {
        const state = await opts.getProjectState(projectId);
        return { projectId, state, note: (state?.project && state.notes || []).find(isWanted) };
      }
      return { projectId, note: (await readStore('globalNotes')).filter(opts.canReadNote).find(isWanted) };
    }

    /** Lit une note visible, ou `null`. */
    async function getNote(target) {
      const { projectId, note } = await findNote(target);
      return note ? noteWriter.applyPending(projectId, [note])[0] || null : null;
    }

    /** `personal` : classement personnel d'une note hors projet, ouvert à toute personne qui peut la lire. */
    async function checkNote(target, options, personal = false) {
      const found = await findNote(target);
      if (!found.note) return refuse('not-found', options, NOTE_REFUSALS['not-found']);
      if (!(personal && !found.projectId) && !opts.canManageNote(found.note, found.state)) return forbid(found.state, options);
      return { ok: true, ...found };
    }

    /** Fil d'info et documents liés suivent la note ; leur échec n'annule pas l'enregistrement de celle-ci. */
    async function syncNoteLinks(found, changes) {
      try {
        await opts.onNoteSaved(found, changes);
      } catch (error) {
        console.error('[NexusAPI] liens de la note non mis à jour', error);
        opts.notify("Note enregistrée, mais le Fil d'info ou ses documents n'ont pas pu être mis à jour");
      }
    }

    async function persistNote(found, changes) {
      let updatedAt = Date.now();
      if (found.projectId) {
        const event = await publish(found.projectId, opts.EventTypes.UPDATE_NOTE, { noteId: found.note.noteId, changes: onlyChanged(found.note, changes) });
        updatedAt = event.timestamp;
      } else {
        await opts.writeNote({ ...found.note, ...changes, updatedAt });
      }
      const saved = { ...found, note: { ...found.note, ...changes, updatedAt } };
      if (!isPersonal(changes)) await syncNoteLinks(saved, changes);
      return saved;
    }

    async function updateNote(target, rawChanges, options = {}) {
      const changes = { ...rawChanges };
      if ('importance' in changes) changes.importance = normalizeImportance(changes.importance);
      NOTE_PROTECTED_FIELDS.forEach((field) => delete changes[field]);
      const found = await checkNote(target, options, isPersonal(changes));
      if (!found.ok) return found;
      if (isEmptyNote({ ...found.note, ...changes }) && !isEmptyNote(found.note)) return refuse('invalid', options, NOTE_REFUSALS.invalid);
      return noteWriter.write(found, changes, options);
    }

    /** Crée une note hors projet, ou dans `options.projectId`. `hasDocuments` autorise une note sans texte. */
    async function createNote(data, options = {}) {
      if (isEmptyNote(data) && !options.hasDocuments) return refuse('invalid', options, NOTE_REFUSALS.invalid);
      const { projectId = null } = options;
      const state = projectId ? await opts.getProjectState(projectId) : null;
      if (projectId && !state?.project) return refuse('not-found', options, PROJECT_REFUSALS['not-found']);
      if (projectId && !opts.canCreateNote(state)) return forbid(state, options);
      const note = { ...data, importance: normalizeImportance(data.importance), noteId: data.noteId || opts.uuid(), ...opts.getAuthor() };
      try {
        if (projectId) {
          await publish(projectId, opts.EventTypes.CREATE_NOTE, note);
        } else {
          const now = Date.now();
          Object.assign(note, { createdAt: now, updatedAt: now, archivedAt: null });
          await opts.writeNote(note);
        }
      } catch (error) {
        console.error('[NexusAPI] création impossible', error);
        return refuse('failed', options, "Enregistrement impossible, la note n'est pas créée");
      }
      await syncNoteLinks({ projectId, note }, note);
      return { ok: true, projectId, note };
    }

    async function archiveNote(target, options = {}) {
      return updateNote(target, { archivedAt: Date.now(), pinnedAt: null, shareToGlobalFeed: false }, options);
    }

    async function removeNote(target, options = {}) {
      const found = await checkNote(target, options);
      if (!found.ok) return found;
      if (found.projectId) await publish(found.projectId, opts.EventTypes.DELETE_NOTE, { noteId: found.note.noteId });
      else await opts.deleteNote(found.note.noteId);
      await syncNoteLinks({ ...found, removed: true }, {});
      return found;
    }

    async function removeNoteLater(target, options = {}) {
      const found = await checkNote(target, options);
      return found.ok ? noteWriter.removeLater(found, options) : found;
    }

    // ----------------------------------------------------------------- Documents

    const documentWriter = createWriter({
      kind: 'document',
      keyOf: (projectId, document) => (projectId ? `${projectId}/${document.docId}` : document.id),
      recheck: (before, options) => checkDocument(before, options),
      persist: persistDocument,
      remove: (found, options) => (options.trash ? persistTrash(found, options) : removeDocument(found, options))
    });

    const hiddenKey = (projectId, document) => `${projectId}/${document.docId}`;

    /** Documents d'un projet à afficher : sans ceux en cours de retrait, ni ceux que la personne a retirés de sa vue. */
    function shownDocuments(projectId, documents, waiting) {
      const hidden = opts.readHiddenDocuments();
      return documentWriter.applyPending(projectId, documents, waiting).filter((document) => !hidden.has(hiddenKey(projectId, document)));
    }

    /**
     * Documents visibles : hors projet, puis ceux des projets accessibles (`sourceProjectId`).
     * `projects: false` s'en tient aux documents hors projet. Les pièces jointes appartiennent à leur tâche. Lecture seule.
     */
    async function listDocuments({ projects = true } = {}) {
      const waiting = new Map(documentWriter.pending);
      const [standaloneDocuments, states] = await Promise.all([readStore('globalDocs'), projects ? readVisibleStates() : []]);
      return {
        documents: documentWriter.applyPending(null, standaloneDocuments, waiting)
          .concat(states.flatMap((state) => shownDocuments(state.project.projectId, state.documents || [], waiting)
            .map((document) => ({ ...document, sourceProjectId: state.project.projectId })))),
        stateByProjectId: new Map(states.map((state) => [state.project.projectId, state]))
      };
    }

    /** `removed` : cherche dans la corbeille du projet. */
    async function findDocument(target, removed = false) {
      const projectId = target?.projectId || null;
      if (projectId) {
        const docId = String(target.docId || target.document?.docId || '');
        const state = await opts.getProjectState(projectId);
        const documents = state?.project && (removed ? state.removedDocuments : state.documents) || [];
        return { projectId, state, document: documents.find((item) => String(item.docId) === docId) };
      }
      const id = String(target?.id || target?.document?.id || (typeof target === 'string' ? target : ''));
      return { projectId, document: (await readStore('globalDocs')).find((item) => String(item.id) === id) };
    }

    /** Lit un document visible, ou `null`. */
    async function getDocument(target) {
      const { projectId, document } = await findDocument(target);
      return document ? documentWriter.applyPending(projectId, [document])[0] || null : null;
    }

    async function checkDocument(target, options) {
      const found = await findDocument(target);
      if (!found.document) return refuse('not-found', options, DOCUMENT_REFUSALS['not-found']);
      if (!options.system && !opts.canManageDocument(found.document, found.state)) return forbid(found.state, options);
      return { ok: true, ...found };
    }

    async function persistDocument(found, changes) {
      let updatedAt = Date.now();
      if (found.projectId) {
        const event = await publish(found.projectId, opts.EventTypes.UPDATE_DOCUMENT, { docId: found.document.docId, changes: onlyChanged(found.document, changes) });
        updatedAt = event.timestamp;
      } else {
        await opts.writeDocument({ ...found.document, ...changes, updatedAt });
      }
      return { ...found, document: { ...found.document, ...changes, updatedAt } };
    }

    /**
     * Modifie un document. Son fichier suit la thématique dans le dossier partagé, et son nom avec `renameFile`.
     * Pas d'`undo()` : le fichier a pu changer de place.
     */
    async function updateDocument(target, rawChanges, options = {}) {
      const changes = { ...rawChanges };
      DOCUMENT_PROTECTED_FIELDS.forEach((field) => delete changes[field]);
      if ('name' in changes && isBlank(changes.name)) return refuse('invalid', options, DOCUMENT_REFUSALS.invalid);
      const found = await checkDocument(target, options);
      if (!found.ok) return found;
      const renamed = options.renameFile && 'name' in changes && changes.name !== found.document.name;
      if (renamed || 'theme' in changes) Object.assign(changes, await opts.relocateDocument(found.document, changes, found.projectId, renamed));
      if (changes.storagePath && found.document.versions) changes.versions = versionTools().follow(found.document, changes);
      const { undo, ...saved } = await documentWriter.write(found, changes, options);
      if (saved.ok) await eraseFormerFile(found.projectId, found.document, changes.storagePath);
      return saved;
    }

    /** Crée un document hors projet, ou dans `options.projectId`. `share: false` : l'appelant partage l'événement renvoyé. */
    async function createDocument(data, options = {}) {
      if (isBlank(data?.name)) return refuse('invalid', options, DOCUMENT_REFUSALS.invalid);
      const { projectId = null } = options;
      if (projectId && !options.system) {
        const state = await opts.getProjectState(projectId);
        if (!state?.project) return refuse('not-found', options, PROJECT_REFUSALS['not-found']);
        if (!opts.canCreateDocument(state)) return forbid(state, options);
      }
      try {
        if (projectId) {
          const event = await publish(projectId, opts.EventTypes.CREATE_DOCUMENT, { ...data, docId: data.docId || opts.uuid() }, options);
          return { ok: true, projectId, event, document: event.payload };
        }
        const { docId, uploadedAt, ...content } = data;
        const now = Date.now();
        const document = { ...content, ...opts.getAuthor(), id: opts.uuid(), createdAt: now, updatedAt: now };
        await opts.writeDocument(document);
        return { ok: true, projectId, document };
      } catch (error) {
        console.error('[NexusAPI] création impossible', error);
        return refuse('failed', options, "Enregistrement impossible, le document n'est pas ajouté");
      }
    }

    /** Déplace un document vers un autre projet, ou hors projet si `projectId` est vide. Rien n'est touché avant la vérification des droits. */
    async function moveDocument(target, projectId, changes = {}, options = {}) {
      const found = await checkDocument(target, options);
      if (!found.ok) return found;
      const state = projectId ? await opts.getProjectState(projectId) : null;
      if (projectId && (!state?.project || !opts.canCreateDocument(state))) return refuse('forbidden', options, 'Action non autorisée sur le projet cible');
      const { id, docId, createdAt, createdBy, updatedAt, linkedTaskIds, versions, ...content } = found.document;
      const stored = await opts.relocateDocument(found.document, changes, projectId || null, true, found.projectId);
      // Resté à sa place, le fichier garde la clé de son projet d'origine, que les membres de l'autre n'ont pas.
      if (content.storageMode === 'fs' && !stored.storagePath && found.projectId && state?.project.sharingMode === 'shared') {
        return refuse('offline', options, 'Déplacement impossible : le fichier n’est pas accessible dans le dossier partagé');
      }
      const moved = { ...content, ...changes, ...stored };
      if (versions) moved.versions = await relocateVersions(found.document, stored, changes, projectId || null, found.projectId);
      const created = await createDocument(moved, { ...options, projectId: projectId || null });
      if (!created.ok) return created;
      const removed = await removeDocument(found, { ...options, system: true });
      if (!removed.ok) return removed;
      await eraseUnusedFiles(found, listGonePaths(found.document, moved));
      return created;
    }

    /** Supprime la fiche du document ; son fichier reste dans le dossier partagé, sans ses versions précédentes, que rien d'autre ne montre. */
    async function removeDocument(target, options = {}) {
      const found = await checkDocument(target, options);
      if (!found.ok) return found;
      if (found.projectId) await publish(found.projectId, opts.EventTypes.DELETE_DOCUMENT, { docId: found.document.docId });
      else {
        await opts.deleteDocument(found.document.id);
        if (!options.system) await eraseUnusedFiles(found, listGonePaths(found.document, { storagePath: found.document.storagePath }));
      }
      return found;
    }

    // -------------------------------------------------------------- Versions d'un document

    const versionTools = () => global.TaskMDADocumentVersions;

    function listGonePaths(before, after) {
      const kept = versionTools().listPaths(after);
      return versionTools().listPaths(before).filter((path) => !kept.includes(path));
    }

    /** Efface des fichiers qu'un document ne cite plus, sauf ceux qui servent ailleurs. */
    async function eraseUnusedFiles(found, paths) {
      for (const path of paths) {
        try {
          if (!await isFileUsedElsewhere(found, path)) await opts.eraseDocumentFile(path);
        } catch (error) {
          console.warn('[NexusAPI] ancien fichier non effacé', error);
        }
      }
    }

    /** Les versions précédentes suivent le document dans son nouveau projet, avec la clé de celui-ci. */
    async function relocateVersions(document, stored, changes, projectId, sourceId) {
      const versions = stored.storagePath ? versionTools().follow(document, stored) : versionTools().read(document);
      const next = [];
      for (const version of versions) {
        const isPlaced = versionTools().isCurrent(stored.storagePath ? stored : document, version);
        const place = isPlaced ? {} : await opts.relocateDocument({ ...version, name: document.name, theme: document.theme }, changes, projectId, true, sourceId);
        next.push({ ...version, ...versionTools().pickFile(place) });
      }
      return next;
    }

    /** `commit()` efface les fichiers sortis de la liste ; `undo()` remet tout, et efface le fichier ajouté. */
    async function writeVersions(target, found, changes, options) {
      const { undo, ...saved } = await documentWriter.write(found, changes, options);
      if (!saved.ok) return saved;
      const before = found.document;
      return {
        ...saved,
        commit: () => eraseUnusedFiles(found, listGonePaths(before, saved.document)),
        async undo() {
          const current = await checkDocument(target, options);
          if (!current.ok) return current;
          const previous = Object.fromEntries(Object.keys(changes).map((field) => [field, before[field] ?? (field === 'versions' ? [] : null)]));
          const { undo: redo, ...undone } = await documentWriter.write(current, previous, options);
          if (undone.ok) await eraseUnusedFiles(found, listGonePaths(saved.document, undone.document));
          return undone;
        }
      };
    }

    /**
     * Donne un nouveau fichier au document : `file` contient ses champs, déjà rangé dans le dossier partagé. `former` : fichier
     * d'un ancien document gardé jusqu'ici dans la base, rangé à cette occasion. L'appelant appelle `commit()`, ou propose `undo()`.
     */
    async function addVersion(target, file, { note = '', isEdit = false, former = {} } = {}, options = {}) {
      const found = await checkDocument(target, options);
      if (!found.ok) return found;
      const { createdBy: savedBy, createdByName: savedByName } = opts.getAuthor();
      const versions = versionTools().add({ ...found.document, ...former }, file, { id: opts.uuid(), note, isEdit, savedBy, savedByName });
      return writeVersions(target, found, { ...file, data: '', versions }, options);
    }

    async function findVersion(target, versionId, options) {
      const found = await checkDocument(target, options);
      if (!found.ok) return found;
      const version = versionTools().list(found.document).find(({ id }) => id === versionId);
      return version ? { ...found, version } : refuse('not-found', options, 'Cette version n’existe plus');
    }

    /** Une version précédente redevient l'actuelle ; les autres restent. `extra` : champs qui en dépendent, comme la vignette. */
    async function restoreVersion(target, versionId, extra = {}, options = {}) {
      const { version, ...found } = await findVersion(target, versionId, options);
      if (!found.ok) return found;
      const versions = versionTools().list(found.document);
      const name = versionTools().withExtensionOf(found.document.name, version.name);
      return writeVersions(target, found, { ...versionTools().pickFile(version), name, ...extra, data: '', versions }, options);
    }

    /** Efface définitivement une version précédente et son fichier. */
    async function removeVersion(target, versionId, options = {}) {
      const { version, ...found } = await findVersion(target, versionId, options);
      if (!found.ok) return found;
      if (versionTools().isCurrent(found.document, version)) return refuse('invalid', options, 'La version actuelle ne s’efface pas');
      const versions = versionTools().list(found.document).filter(({ id }) => id !== versionId);
      const { undo, ...saved } = await documentWriter.write(found, { versions }, options);
      if (!saved.ok) return saved;
      try {
        const fileKept = await isFileUsedElsewhere(found, version.storagePath);
        if (fileKept || await opts.eraseDocumentFile(version.storagePath)) return { ...saved, fileKept };
      } catch (error) {
        console.error('[NexusAPI] effacement impossible', error);
      }
      // Le fichier est toujours là : la version revient, pour pouvoir être effacée plus tard.
      const current = await checkDocument(target, options);
      if (current.ok) await documentWriter.write(current, { versions: versionTools().list(found.document) }, options);
      return refuse('offline', options, 'Effacement impossible : le dossier partagé n’est pas accessible');
    }

    async function removeDocumentLater(target, options = {}) {
      const found = await checkDocument(target, options);
      return found.ok ? documentWriter.removeLater(found, options) : found;
    }

    // ------------------------------------------ Documents de projet : retrait et corbeille

    /** Met un document à la corbeille du projet, pour tous ses membres, à l'appel de `commit()`. La raison est facultative. */
    async function trashDocument(target, reason = '', options = {}) {
      const found = await checkDocument(target, options);
      return found.ok ? documentWriter.removeLater(found, { ...options, trash: { reason: String(reason).trim() } }) : found;
    }

    async function persistTrash(target, options) {
      const found = await checkDocument(target, options);
      if (!found.ok) return found;
      return persistDocument(found, {
        removedAt: Date.now(),
        removedBy: opts.getUserId(),
        removedByName: opts.getAuthor().createdByName,
        removalReason: options.trash.reason
      });
    }

    const canErase = (document, state) => opts.canManageDocument(document, state);
    /** La personne qui a retiré un document peut toujours revenir en arrière. */
    const canRestore = (document, state) => canErase(document, state) || document.removedBy === opts.getUserId();

    async function checkRemovedDocument(target, allowed, options) {
      const found = await findDocument(target, true);
      if (!found.document) return refuse('not-found', options, DOCUMENT_REFUSALS['not-found']);
      return allowed(found.document, found.state) ? { ok: true, ...found } : forbid(found.state, options);
    }

    async function restoreDocument(target, options = {}) {
      const found = await checkRemovedDocument(target, canRestore, options);
      if (!found.ok) return found;
      const { undo, ...saved } = await documentWriter.write(found, { removedAt: null, removedBy: null, removedByName: null, removalReason: null }, options);
      return saved;
    }

    /** Le fichier est-il cité ailleurs que par ce document, dans ce qui est présent sur ce poste ? */
    async function isFileUsedElsewhere({ projectId, document }, path = document.storagePath) {
      const quoted = JSON.stringify(path);
      const stores = await Promise.all(FILE_STORES.map((storeName) => opts.readAll(storeName)));
      return stores.flat().some((record) => {
        const others = record.project?.projectId === projectId
          ? { ...record, removedDocuments: (record.removedDocuments || []).filter((item) => item.docId !== document.docId) }
          : record;
        return JSON.stringify(others).includes(quoted);
      });
    }

    /** Un nouveau fichier est enregistré : l'ancien s'efface, sauf s'il est encore cité, par exemple dans une information publiée. */
    async function eraseFormerFile(projectId, document, nextPath) {
      if (!document.storagePath || !nextPath || nextPath === document.storagePath) return;
      try {
        if (!await isFileUsedElsewhere({ projectId, document })) await opts.eraseDocumentFile(document.storagePath);
      } catch (error) {
        console.warn('[NexusAPI] ancien fichier non effacé', error);
      }
    }

    /** Efface pour tous un document de la corbeille et son fichier. `fileKept` : le fichier sert encore ailleurs. */
    async function eraseDocument(target, options = {}) {
      const found = await checkRemovedDocument(target, canErase, options);
      if (!found.ok) return found;
      try {
        let fileKept = false;
        for (const path of versionTools().listPaths(found.document)) {
          const isKept = await isFileUsedElsewhere(found, path);
          fileKept ||= isKept;
          if (!isKept && !await opts.eraseDocumentFile(path)) {
            return refuse('offline', options, 'Connectez le dossier partagé pour effacer aussi le fichier');
          }
        }
        await publish(found.projectId, opts.EventTypes.DELETE_DOCUMENT, { docId: found.document.docId });
        return { ...found, fileKept };
      } catch (error) {
        console.error('[NexusAPI] effacement impossible', error);
        return refuse('failed', options, 'Effacement impossible, le document reste dans la corbeille');
      }
    }

    /** Retire un document de la seule vue de la personne, ou l'y remet. Rien n'est partagé. */
    async function setDocumentHidden(target, isHidden, options = {}) {
      const found = await findDocument(target);
      if (!found.projectId || !found.document) return refuse('not-found', options, DOCUMENT_REFUSALS['not-found']);
      const hidden = opts.readHiddenDocuments();
      hidden[isHidden ? 'add' : 'delete'](hiddenKey(found.projectId, found.document));
      opts.writeHiddenDocuments(hidden);
      emit({ origin: 'pending', kind: 'document', projectId: found.projectId });
      return { ok: true, ...found, undo: () => setDocumentHidden(target, !isHidden, options) };
    }

    /** Documents mis à l'écart dans les projets accessibles : `removed` (corbeille) et `hidden` (pour soi seul). Lecture seule. */
    async function listSetAside() {
      const states = await readVisibleStates();
      const hiddenKeys = opts.readHiddenDocuments();
      const fromStates = (pick) => states.flatMap((state) => pick(state).map((document) => ({
        ...document,
        sourceType: 'project-doc',
        sourceProjectId: state.project.projectId,
        sourceProjectName: state.project.name,
        canRestore: !!document.removedAt && canRestore(document, state),
        canErase: !!document.removedAt && canErase(document, state)
      })));
      return {
        removed: fromStates((state) => state.removedDocuments || []).sort((a, b) => b.removedAt - a.removedAt),
        hidden: fromStates((state) => (state.documents || []).filter((document) => hiddenKeys.has(hiddenKey(state.project.projectId, document))))
      };
    }

    // ------------------------------------------------------------------ Messages

    const messageWriter = createWriter({
      kind: 'message',
      keyOf: (projectId, message) => (projectId ? `${projectId}/${message.messageId}` : message.messageId),
      recheck: (before, options) => checkMessage(before, opts.canManageMessage, options),
      persist: persistMessage,
      remove: removeMessage
    });

    /** Messages hors projet que la personne peut lire. Ceux d'un projet se lisent dans son état. Lecture seule. */
    async function listMessages() {
      const waiting = new Map(messageWriter.pending);
      const messages = await readStore('globalMessages');
      return messageWriter.applyPending(null, messages, waiting).filter((message) => !message.deletedAt && opts.canReadMessage(message));
    }

    async function checkMessage(target, allowed, options) {
      const projectId = target?.projectId || null;
      const messageId = String(target?.messageId || target?.message?.messageId || '');
      const state = projectId ? await opts.getProjectState(projectId) : null;
      const messages = projectId ? (state?.project && state.messages) || [] : await readStore('globalMessages');
      const message = messages.find((item) => String(item.messageId) === messageId && !item.deletedAt);
      if (!message) return refuse('not-found', options, MESSAGE_REFUSALS['not-found']);
      return allowed(message, state) ? { ok: true, projectId, state, message } : forbid(state, options);
    }

    async function persistMessage(found, changes) {
      const { projectId, message } = found;
      const me = opts.getUserId();
      // Seule la réaction de la personne est transmise à part : deux réactions simultanées sont gardées.
      const reaction = changes.reactions && global.TaskMDAListMerge.getReaction(changes.reactions, me);
      if (projectId) {
        await publish(projectId, opts.EventTypes.UPDATE_MESSAGE, { messageId: message.messageId, changes, ...(changes.reactions && { reaction }) });
        return { ...found, message: { ...message, ...changes } };
      }
      const now = Date.now();
      const next = { ...message, ...changes, ...('content' in changes ? { editedAt: now } : {}), updatedAt: now };
      if (changes.reactions) {
        next.reactions = global.TaskMDAListMerge.setReaction(message.reactions, me, reaction);
        next.reactionTimes = { ...message.reactionTimes, [me]: now };
      }
      await opts.writeMessage(next);
      opts.shareMessage(next);
      return { ...found, message: next };
    }

    /** Envoie un message dans `options.projectId`, ou hors projet (`data` porte alors la conversation et ses destinataires). */
    async function sendMessage(data, options = {}) {
      if (isBlank(data.content) && isBlank(data.contentHtml) && !data.attachments?.length) return refuse('invalid', options, MESSAGE_REFUSALS.invalid);
      const { projectId = null } = options;
      if (projectId) {
        const state = await opts.getProjectState(projectId);
        if (!state?.project || !opts.canSendMessage(state)) return forbid(state, options);
      }
      const { createdBy, createdByName } = opts.getAuthor();
      try {
        if (projectId) {
          const event = await publish(projectId, opts.EventTypes.SEND_MESSAGE, { ...data, authorName: createdByName, reactions: {} });
          return { ok: true, projectId, message: { ...event.payload, messageId: event.eventId } };
        }
        const now = Date.now();
        const message = { ...data, messageId: opts.uuid(), fromUserId: createdBy, fromName: createdByName, reactions: {}, createdAt: now, updatedAt: now };
        await opts.writeMessage(message);
        opts.shareMessage(message);
        return { ok: true, projectId, message };
      } catch (error) {
        console.error('[NexusAPI] envoi impossible', error);
        return refuse('failed', options, "Enregistrement impossible, le message n'est pas envoyé");
      }
    }

    /** Remplace le texte d'un message ; sa mise en forme d'origine ne correspondrait plus. */
    async function updateMessage(target, content, options = {}) {
      if (isBlank(content)) return refuse('invalid', options, MESSAGE_REFUSALS.invalid);
      const found = await checkMessage(target, opts.canManageMessage, options);
      return found.ok ? messageWriter.write(found, { content, contentHtml: '' }, options) : found;
    }

    /** Pose, remplace ou retire la réaction de la personne : une seule par message. */
    async function reactToMessage(target, emoji, options = {}) {
      const found = await checkMessage(target, opts.canReactToMessage, options);
      if (!found.ok) return found;
      const me = opts.getUserId();
      const before = opts.normalizeReactions(found.message.reactions);
      const reactions = global.TaskMDAListMerge.setReaction(before, me, before[emoji]?.includes(me) ? '' : emoji);
      return messageWriter.write(found, { reactions }, options);
    }

    /** Un message hors projet supprimé garde sa trace, sans son contenu, pour disparaître aussi des autres postes. */
    async function removeMessage(target, options = {}) {
      const found = await checkMessage(target, opts.canManageMessage, options);
      if (!found.ok) return found;
      if (found.projectId) {
        await publish(found.projectId, opts.EventTypes.DELETE_MESSAGE, { messageId: found.message.messageId });
        return found;
      }
      const now = Date.now();
      const emptied = { ...found.message, content: '', contentHtml: '', attachments: [], reactions: {}, replyTo: null, deletedAt: now, updatedAt: now };
      await opts.writeMessage(emptied);
      opts.shareMessage(emptied);
      return found;
    }

    async function removeMessageLater(target, options = {}) {
      const found = await checkMessage(target, opts.canManageMessage, options);
      return found.ok ? messageWriter.removeLater(found, options) : found;
    }

    // -------------------------------------------------------------- Fil d'info

    const postWriter = createWriter({
      kind: 'post',
      keyOf: (projectId, post) => post.postId,
      recheck: (before, options) => checkPost(before.post.postId, options),
      persist: persistPost,
      remove: (found, options) => removePost(found.post.postId, options)
    });
    const isEmptyPost = ({ title, content, linkedDocIds }) => isBlank(title) && !linkedDocIds?.length
      && isBlank(String(content || '').replace(/<(?!img|video|iframe)[^>]*>|&nbsp;/gi, ''));

    /** Informations que la personne peut lire : toute l'équipe, ou une unité dont elle fait partie. Lecture seule. */
    async function listPosts() {
      const waiting = new Map(postWriter.pending);
      const posts = postWriter.applyPending(null, await readStore('globalPosts'), waiting);
      return opts.filterReadablePosts(posts.filter((post) => !post.deletedAt));
    }

    async function getPost(postId) {
      return (await listPosts()).find((post) => post.postId === postId) || null;
    }

    async function checkPost(postId, options) {
      const post = (await readStore('globalPosts')).find((item) => item.postId === postId && !item.deletedAt);
      if (!post) return refuse('not-found', options, POST_REFUSALS['not-found']);
      return options.system || opts.canManagePost(post) ? { ok: true, post } : refuse('forbidden', options);
    }

    async function savePost(post, { share = true } = {}) {
      await opts.writePost(post);
      if (share) opts.sharePost(post);
    }

    async function persistPost(found, changes) {
      const post = { ...found.post, ...changes, updatedAt: Date.now() };
      await savePost(post);
      return { ...found, post };
    }

    /** Publie une information. `undo()` la retire de tous les postes. */
    async function createPost(data, options = {}) {
      if (isEmptyPost(data)) return refuse('invalid', options, POST_REFUSALS.invalid);
      const { createdBy, createdByName } = opts.getAuthor();
      const now = Date.now();
      const post = { mentions: [], refs: [], audienceUnits: [], ...data, importance: normalizeImportance(data.importance), postId: opts.uuid(), authorUserId: createdBy, authorName: createdByName, createdAt: now, updatedAt: now };
      try {
        await savePost(post);
      } catch (error) {
        console.error('[NexusAPI] publication impossible', error);
        return refuse('failed', options, "Enregistrement impossible, l'information n'est pas publiée");
      }
      return { ok: true, post, undo: () => removePost(post.postId, options) };
    }

    async function updatePost(postId, rawChanges, options = {}) {
      const changes = { ...rawChanges, editedAt: Date.now() };
      if ('importance' in changes) changes.importance = normalizeImportance(changes.importance);
      POST_PROTECTED_FIELDS.forEach((field) => delete changes[field]);
      const found = await checkPost(postId, options);
      if (!found.ok) return found;
      if (isEmptyPost({ ...found.post, ...changes })) return refuse('invalid', options, POST_REFUSALS.invalid);
      return postWriter.write(found, changes, options);
    }

    /** Une information supprimée garde sa trace, sans son contenu, pour disparaître aussi des autres postes. */
    async function removePost(postId, options = {}) {
      const found = await checkPost(postId, options);
      if (!found.ok) return found;
      const now = Date.now();
      await savePost({ ...found.post, title: '', content: '', mentions: [], refs: [], linkedDocIds: [], files: [], relay: null, deletedAt: now, updatedAt: now });
      return found;
    }

    async function removePostLater(postId, options = {}) {
      const found = await checkPost(postId, options);
      return found.ok ? postWriter.removeLater(found, options) : found;
    }

    // ---------------------------------------- Informations de calendrier hors projet

    const calendarWriter = createWriter({
      kind: 'calendarItem',
      keyOf: (projectId, item) => item.id,
      recheck: (before, options) => checkCalendarItem(before.calendarItem.id, options),
      persist: persistCalendarItem,
      remove: (found, options) => removeCalendarItem(found.calendarItem.id, options)
    });

    /** Informations présentes sur ce poste, archives comprises. Lecture seule. */
    async function listCalendarItems() {
      const waiting = new Map(calendarWriter.pending);
      return calendarWriter.applyPending(null, await readStore('globalCalendarItems'), waiting);
    }

    async function checkCalendarItem(id, options) {
      const calendarItem = (await readStore('globalCalendarItems')).find((item) => item.id === id);
      if (!calendarItem) return refuse('not-found', options, CALENDAR_REFUSALS['not-found']);
      if (!opts.canManageCalendarItem(calendarItem)) return refuse('forbidden', options);
      return { ok: true, calendarItem };
    }

    function isValidCalendarItem(item) {
      const start = item.startDate || item.date; // une information ancienne peut n'avoir que `date`
      return !isBlank(item.title) && !isBlank(start) && (item.endDate || start) >= start;
    }

    async function persistCalendarItem(found, changes) {
      const calendarItem = { ...found.calendarItem, ...changes, updatedAt: Date.now() };
      await opts.writeCalendarItem(calendarItem);
      return { ...found, calendarItem };
    }

    async function createCalendarItem(data, options = {}) {
      if (!isValidCalendarItem(data)) return refuse('invalid', options, CALENDAR_REFUSALS.invalid);
      const now = Date.now();
      try {
        return await persistCalendarItem({ ok: true, calendarItem: { ...data, ...opts.getAuthor(), id: opts.uuid(), createdAt: now, archivedAt: null } }, {});
      } catch (error) {
        console.error('[NexusAPI] création impossible', error);
        return refuse('failed', options, "Enregistrement impossible, l'information n'est pas ajoutée");
      }
    }

    async function updateCalendarItem(id, changes, options = {}) {
      const found = await checkCalendarItem(id, options);
      if (!found.ok) return found;
      const checked = ['title', 'startDate', 'endDate'].some((field) => field in changes);
      if (checked && !isValidCalendarItem({ ...found.calendarItem, ...changes })) return refuse('invalid', options, CALENDAR_REFUSALS.invalid);
      return calendarWriter.write(found, changes, options);
    }

    async function removeCalendarItem(id, options = {}) {
      const found = await checkCalendarItem(id, options);
      if (found.ok) await opts.deleteCalendarItem(id);
      return found;
    }

    async function removeCalendarItemLater(id, options = {}) {
      const found = await checkCalendarItem(id, { label: 'Suppression', ...options });
      return found.ok ? calendarWriter.removeLater(found, options) : found;
    }

    // ------------------------------------------------------------ Registre RGPD

    const activityWriter = createWriter({
      kind: 'activity',
      keyOf: (projectId, activity) => activity.id,
      recheck: (before, options) => checkActivity(before.activity.id, options),
      persist: persistActivity,
      remove: (found, options) => removeActivity(found.activity.id, options)
    });

    /** Activités du registre, archives comprises. Lecture seule. */
    async function listActivities() {
      const waiting = new Map(activityWriter.pending);
      return activityWriter.applyPending(null, await readStore('rgpdActivities'), waiting);
    }

    async function checkActivity(id, options) {
      const activity = (await readStore('rgpdActivities')).find((item) => item.id === id);
      return activity ? { ok: true, activity } : refuse('not-found', options, 'Cette activité n’existe plus');
    }

    async function persistActivity(found, changes) {
      const activity = opts.applyActivityChanges(found.activity, changes);
      await opts.writeActivity(activity);
      return { ...found, activity };
    }

    /** Une activité est au registre de l'équipe dès sa création. */
    async function createActivity(data, options = {}) {
      if (isBlank(data.title)) return refuse('invalid', options, 'Donnez un nom à l’activité');
      const id = `rgpd-activity-${opts.uuid()}`;
      try {
        const saved = await persistActivity({ ok: true, id, activity: { ...data, ...opts.getAuthor(), id, sharingMode: 'shared', ownerUserId: opts.getUserId() || '' } }, {});
        return { ...saved, undo: () => removeActivity(id, options) };
      } catch (error) {
        console.error('[NexusAPI] création impossible', error);
        return refuse('failed', options, 'Enregistrement impossible, l’activité n’est pas ajoutée');
      }
    }

    async function updateActivity(id, changes, options = {}) {
      const found = await checkActivity(id, options);
      if (!found.ok) return found;
      if ('title' in changes && isBlank(changes.title)) return refuse('invalid', options, 'Donnez un nom à l’activité');
      return activityWriter.write(found, changes, options);
    }

    async function removeActivity(id, options = {}) {
      const found = await checkActivity(id, options);
      if (found.ok) await opts.deleteActivity(found.activity);
      return found;
    }

    async function removeActivityLater(id, options = {}) {
      const found = await checkActivity(id, options);
      return found.ok ? activityWriter.removeLater(found, options) : found;
    }

    // ------------------------------------------------------------ Propositions

    const proposalWriter = createWriter({
      kind: 'proposal',
      keyOf: (projectId, proposal) => proposal.id,
      recheck: (before, options) => checkProposal(before.proposal.id, options),
      persist: persistProposal,
      remove: (found, options) => removeProposal(found.proposal.id, options)
    });
    const isCompleteProposal = ({ title, validators }) => !isBlank(title) && validators?.length > 0;

    /** Propositions, archives comprises, avec leurs avis (`voices`), leur `status` et leur date de décision. Lecture seule. */
    async function listProposals() {
      const waiting = new Map(proposalWriter.pending);
      const [proposals, answers] = await Promise.all([readStore('proposals'), readStore('proposalAnswers')]);
      return proposalWriter.applyPending(null, proposals, waiting).map((proposal) => withState(proposal, answers));
    }

    const withState = (proposal, answers) => ({ ...proposal, ...global.TaskMDAProposals.readState(proposal, answers.filter(({ proposalId }) => proposalId === proposal.id)) });

    /** `proposal` tel qu'il est enregistré, et `state` avec ses avis. */
    async function findProposal(id, options) {
      const [proposals, answers] = await Promise.all([readStore('proposals'), readStore('proposalAnswers')]);
      const proposal = proposals.find((item) => item.id === id);
      return proposal ? { ok: true, proposal, state: withState(proposal, answers), answers } : refuse('not-found', options, PROPOSAL_REFUSALS['not-found']);
    }

    async function checkProposal(id, options) {
      const found = await findProposal(id, options);
      return !found.ok || opts.canManageProposal(found.proposal) ? found : refuse('forbidden', options);
    }

    async function persistProposal(found, changes) {
      const proposal = { ...found.proposal, ...changes, updatedAt: Date.now() };
      await opts.writeProposal(proposal);
      return { ...found, proposal };
    }

    /** `validators` : `[{ key, label }]`, clé d'un compte (`user:`), d'un agent (`agent:`) ou d'une unité de Workflow ; `rule` : `all` ou `one`. */
    async function createProposal(data, options = {}) {
      if (!isCompleteProposal(data)) return refuse('invalid', options, PROPOSAL_REFUSALS.invalid);
      const now = Date.now();
      const id = opts.uuid();
      try {
        const saved = await persistProposal({ ok: true, id, proposal: {
          type: 'other', content: '', rule: 'all', dueDate: '', docIds: [], ...data, importance: normalizeImportance(data.importance), ...opts.getAuthor(), id, refs: [], archivedAt: null, sharingMode: 'shared', createdAt: now, textAt: now
        } }, {});
        return { ...saved, undo: () => removeProposal(id, options) };
      } catch (error) {
        console.error('[NexusAPI] création impossible', error);
        return refuse('failed', options, 'Enregistrement impossible, la proposition n’est pas envoyée');
      }
    }

    /** Changer ce que les validateurs ont lu remet les avis à zéro ; la date limite, les suites et l'archivage non. */
    async function updateProposal(id, rawChanges, options = {}) {
      const found = await checkProposal(id, options);
      if (!found.ok) return found;
      const changes = onlyChanged(found.proposal, rawChanges);
      if ('importance' in changes) changes.importance = normalizeImportance(changes.importance);
      if (!Object.keys(changes).length) return { ...found, id, unchanged: true };
      if (global.TaskMDAProposals.TEXT_FIELDS.some((field) => field in changes)) {
        if (found.state.status === 'accepted' || found.proposal.archivedAt) return refuse('forbidden', options, PROPOSAL_REFUSALS.forbidden);
        if (!isCompleteProposal({ ...found.proposal, ...changes })) return refuse('invalid', options, PROPOSAL_REFUSALS.invalid);
        changes.textAt = Date.now();
      }
      return { ...await proposalWriter.write(found, changes, options), id };
    }

    /** Mon avis, `yes`, `no` ou `question`, au nom des validateurs dont je fais partie ; les deux derniers ont un motif. `undo()` rend l'avis précédent. */
    async function answerProposal(id, { value, reason = '' }, options = {}) {
      const found = await findProposal(id, options);
      if (!found.ok) return found;
      const voices = global.TaskMDAProposals.listMyVoices(found.state, await opts.loadMyVoterKeys(), opts.isMe).map(({ key }) => key);
      if (!voices.length) return refuse('forbidden', options, 'Votre avis n’est pas, ou plus, attendu sur cette proposition');
      if (!['yes', 'no', 'question'].includes(value) || (value !== 'yes' && isBlank(reason))) return refuse('invalid', options, 'Donnez un motif');
      const answerId = `${id}-${opts.getUserId()}`;
      const before = found.answers.find((item) => item.id === answerId);
      const { textAt } = found.proposal;
      const now = Date.now();
      try {
        await opts.writeAnswer({
          ...opts.getAuthor(), id: answerId, proposalId: id, textAt, voices, value, reason: reason.trim(), sharingMode: 'shared', createdAt: before?.textAt === textAt ? before.createdAt : now, updatedAt: now
        });
      } catch (error) {
        console.error('[NexusAPI] avis impossible', error);
        return refuse('failed', options, 'Enregistrement impossible, votre avis n’est pas envoyé');
      }
      return {
        ok: true, id,
        async undo() {
          await (before ? opts.writeAnswer(before) : opts.deleteAnswer(answerId));
          return { ok: true };
        }
      };
    }

    /** Les avis disparaissent avec la proposition : chaque poste retire le sien. */
    async function removeProposal(id, options = {}) {
      const found = await checkProposal(id, options);
      if (found.ok) await opts.deleteProposal(id);
      return found;
    }

    async function removeProposalLater(id, options = {}) {
      const found = await checkProposal(id, options);
      return found.ok ? proposalWriter.removeLater(found, options) : found;
    }

    /** Éléments écartés des propositions, sur ce poste ; `ref` : `{ entityType, entityId }`. */
    const dismissalId = ({ entityType, entityId }) => `rgpd-dismissed-${entityType}-${entityId}`;
    const listDismissed = async () => (await opts.readAll('rgpdLinks')).filter(({ linkType }) => linkType === 'dismissed');

    async function dismissActivitySource({ entityType, entityId }, options = {}) {
      const id = dismissalId({ entityType, entityId });
      try {
        await opts.writeActivityLink({ id, activityId: null, entityType, entityId, linkType: 'dismissed', updatedAt: Date.now() });
        return { ok: true, id, undo: async () => { await opts.deleteActivityLink(id); return { ok: true, id }; } };
      } catch (error) {
        console.error('[NexusAPI] élément non écarté', error);
        return refuse('failed', options);
      }
    }

    // ------------------------------------------------------------------- Projets

    const PROJECT_RIGHTS = {
      edit: opts.canEditProject,
      remove: opts.canDeleteProject,
      restore: opts.canRestoreProject,
      // Archiver pour soi range le projet sur ce poste, sans effet pour les autres membres : l'accès au projet suffit.
      archive: () => true
    };
    const projectWriter = createWriter({
      kind: 'project',
      keyOf: (_, project) => project.projectId,
      recheck: (before, options) => checkProject(before.projectId, before.right, { ...options, label: 'Annulation' }),
      persist: persistProject,
      remove: (found, options) => (options.archive ? persistArchiveForAll(found, options) : removeProject(found.projectId, options))
    });

    /** Projets accessibles, archivés compris. Lecture seule. */
    async function listProjects() {
      const states = await readVisibleStates();
      return {
        projects: states.map((state) => state.project),
        stateByProjectId: new Map(states.map((state) => [state.project.projectId, state]))
      };
    }

    async function getProject(projectId) {
      return (await listProjects()).projects.find((project) => project.projectId === projectId) || null;
    }

    async function checkProject(projectId, right, options) {
      const state = await opts.getProjectState(projectId);
      if (!state?.project) return refuse('not-found', options, PROJECT_REFUSALS['not-found']);
      if (!PROJECT_RIGHTS[right](state)) return right === 'edit' ? forbid(state, options) : refuse('forbidden', options);
      if (right !== 'archive' && !opts.checkProjectLock(state, options.label || 'Modification du projet')) {
        return refuse('locked', options, 'Projet en cours de modification par une autre personne');
      }
      return { ok: true, projectId, right, state, project: state.project };
    }

    async function persistProject(found, changes, options = {}) {
      if (found.right === 'archive') {
        await opts.writeProjectArchive(found.projectId, changes);
        return { ...found, project: { ...found.project, ...changes } };
      }
      const event = await publish(found.projectId, opts.EventTypes.UPDATE_PROJECT, { changes: onlyChanged(found.project, changes) }, options);
      return { ...found, event, project: { ...found.project, ...changes, updatedAt: event.timestamp } };
    }

    /** `share: false` : l'appelant partage l'événement renvoyé (`event`). */
    async function updateProject(projectId, rawChanges, options = {}) {
      const changes = { ...rawChanges };
      PROJECT_PROTECTED_FIELDS.forEach((field) => delete changes[field]);
      if ('name' in changes && isBlank(changes.name)) return refuse('invalid', options, PROJECT_REFUSALS.invalid);
      const found = await checkProject(projectId, 'edit', options);
      return found.ok ? projectWriter.write(found, changes, options) : found;
    }

    async function setProjectArchive(projectId, changes, options) {
      const found = await checkProject(projectId, 'archive', options);
      return found.ok ? projectWriter.write(found, changes, options) : found;
    }

    /** Archive un projet pour tous ses membres, à l'appel de `commit()`. La raison est facultative. */
    async function archiveProjectForAll(projectId, reason = '', options = {}) {
      const found = await checkProject(projectId, 'edit', { label: 'Archivage du projet', ...options });
      if (!found.ok) return found;
      const archive = {
        archivedForAllAt: Date.now(),
        archivedForAllBy: opts.getUserId(),
        archivedForAllByName: opts.getAuthor().createdByName,
        archiveReason: String(reason).trim()
      };
      return projectWriter.removeLater(found, { ...options, archive }, { changes: archive });
    }

    async function persistArchiveForAll({ projectId }, options) {
      const found = await checkProject(projectId, 'edit', { label: 'Archivage du projet', ...options });
      return found.ok ? persistProject(found, options.archive, options) : found;
    }

    /** L'archivage personnel de chaque membre n'est pas modifié. */
    async function restoreProjectForAll(projectId, options = {}) {
      const found = await checkProject(projectId, 'restore', { label: 'Restauration du projet', ...options });
      if (!found.ok) return found;
      const changes = { archivedForAllAt: null, archivedForAllBy: null, archivedForAllByName: null, archiveReason: null };
      const { undo, ...saved } = await projectWriter.write(found, changes, options);
      return saved;
    }

    /**
     * Crée un projet dont l'utilisateur est propriétaire, avec ses groupes et thématiques.
     * Rien n'est partagé : l'appelant met en place la clé puis copie `events` dans le dossier partagé.
     */
    async function createProject(data, { projectId = opts.uuid(), groups = [], themes = [], ...options } = {}) {
      if (isBlank(data?.name)) return refuse('invalid', options, PROJECT_REFUSALS.invalid);
      const { EventTypes } = opts;
      const { createdBy, createdByName } = opts.getAuthor();
      const steps = [
        [EventTypes.CREATE_PROJECT, { createdByName, ...data }],
        [EventTypes.ADD_MEMBER, { userId: createdBy, role: 'owner', displayName: createdByName }],
        ...groups.map((group) => [EventTypes.CREATE_GROUP, { groupId: group.groupId || opts.uuid(), name: group.name, description: group.description || '' }]),
        ...themes.map((theme) => [EventTypes.ADD_THEME, { theme }])
      ];
      try {
        const events = [];
        for (const [type, payload] of steps) events.push(await publish(projectId, type, payload, { share: false }));
        return { ok: true, projectId, events };
      } catch (error) {
        console.error('[NexusAPI] création impossible', error);
        return refuse('failed', options, "Enregistrement impossible, le projet n'est pas créé");
      }
    }

    async function setProjectTheme(projectId, rawTheme, isAdded, options = {}) {
      const theme = String(rawTheme || '').trim();
      if (!theme) return refuse('invalid', options, 'Thématique requise');
      const found = await checkProject(projectId, 'edit', options);
      if (!found.ok) return found;
      if (isAdded && (found.state.themes || []).some((item) => opts.isSameName(item, theme))) return refuse('invalid', options, 'Thématique déjà présente');
      await publish(projectId, isAdded ? opts.EventTypes.ADD_THEME : opts.EventTypes.REMOVE_THEME, { theme }, options);
      return { ...found, theme, undo: () => setProjectTheme(projectId, theme, !isAdded, options) };
    }

    /** Suppression définitive, pour tous les membres. La demande de confirmation reste à la charge de l'écran. */
    async function removeProject(projectId, options = {}) {
      const found = await checkProject(projectId, 'remove', { label: 'Suppression du projet', ...options });
      if (!found.ok) return found;
      await publish(projectId, opts.EventTypes.DELETE_PROJECT, { reason: options.reason || 'manual_delete' });
      return found;
    }

    async function removeProjectLater(projectId, options = {}) {
      const found = await checkProject(projectId, 'remove', { label: 'Suppression du projet', ...options });
      return found.ok ? projectWriter.removeLater(found, options) : found;
    }

    // -------------------------------------------------------- Membres d'un projet

    const memberWriter = createWriter({
      kind: 'member',
      keyOf: (projectId, member) => `${projectId}/${member.userId}`,
      recheck: (before, options) => checkMember(before.projectId, before.member.userId, before.member.role, options),
      persist: persistMemberRole,
      remove: (found, options) => removeMember(found.projectId, found.member.userId, options)
    });

    /** `nextRole` : rôle après l'action, `null` pour un retrait. */
    async function checkMember(projectId, userId, nextRole, options) {
      const state = await opts.getProjectState(projectId);
      const member = (state?.members || []).find((item) => item.userId === userId);
      if (!member) return refuse('not-found', options, MEMBER_REFUSALS['not-found']);
      if (!opts.canManageMember(member, nextRole, state)) return forbid(state, options);
      const staysOwned = nextRole === 'owner' || state.members.some((item) => item !== member && item.role === 'owner');
      if (member.role === 'owner' && !staysOwned) return refuse('invalid', options, 'Le projet doit garder au moins un propriétaire');
      return { ok: true, projectId, member, members: state.members };
    }

    /** `roleKey` : comme pour `setRole`. Un projet partagé reste fermé à cette personne tant qu'elle n'est pas invitée. */
    async function addMember(projectId, { userId, displayName }, roleKey = 'member', options = {}) {
      const state = await opts.getProjectState(projectId);
      if (!state?.project) return refuse('not-found', options, PROJECT_REFUSALS['not-found']);
      const role = opts.resolveMemberRole(roleKey);
      if (!role) return refuse('invalid', options, MEMBER_REFUSALS.invalid);
      if ((state.members || []).some((item) => item.userId === userId)) return refuse('invalid', options, 'Ce membre est déjà dans le projet');
      const member = { userId, ...role, displayName };
      if (!opts.canManageMember({ userId, role: 'member' }, role.role, state)) return forbid(state, options);
      await publish(projectId, opts.EventTypes.ADD_MEMBER, member, options);
      return { ok: true, projectId, member };
    }

    /** `ADD_MEMBER` met à jour un membre déjà présent, y compris dans les versions précédentes de l'application. */
    async function persistMemberRole(found, changes) {
      const { userId, displayName } = found.member;
      await publish(found.projectId, opts.EventTypes.ADD_MEMBER, { userId, displayName, ...changes, roleChanged: true });
      return { ...found, member: { ...found.member, ...changes } };
    }

    /** `roleKey` : `owner`, `manager`, `member` ou une habilitation personnalisée. */
    async function setMemberRole(projectId, userId, roleKey, options = {}) {
      const changes = opts.resolveMemberRole(roleKey);
      if (!changes) return refuse('invalid', options, MEMBER_REFUSALS.invalid);
      const found = await checkMember(projectId, userId, changes.role, options);
      return found.ok ? memberWriter.write(found, changes, options) : found;
    }

    // ------------------------------------ Groupes, chantiers, lots et invitations

    /** Organisation du projet : réservée à ses propriétaires et managers. */
    async function checkOrganisation(projectId, options) {
      const state = await opts.getProjectState(projectId);
      if (!state?.project) return refuse('not-found', options, PROJECT_REFUSALS['not-found']);
      return opts.canEditProject(state) ? { ok: true, projectId, state } : forbid(state, options);
    }

    /** Les membres d'un groupe sont tenus à part, sous le même identifiant ou, pour les anciens groupes, sous le même nom. */
    const findGroupMembers = (state, { groupId, name }) => (state.userGroups || [])
      .find((item) => item.groupId === groupId || opts.isSameName(item.name, name));

    async function writeGroupMembers(projectId, linked, group, memberUserIds, options) {
      const ids = [...new Set(memberUserIds)];
      const { groupId, name } = group;
      if (linked) await publish(projectId, opts.EventTypes.UPDATE_USER_GROUP, { groupId: linked.groupId, changes: { name, memberUserIds: ids } }, options);
      else await publish(projectId, opts.EventTypes.CREATE_USER_GROUP, { groupId, name, memberUserIds: ids }, options);
    }

    /** Crée le groupe, ou le modifie si `groupId` est donné. */
    async function saveGroup(projectId, groupId, data, options = {}) {
      const found = await checkOrganisation(projectId, options);
      if (!found.ok) return found;
      const groups = found.state.groups || [];
      const before = groupId ? groups.find((item) => item.groupId === groupId) : null;
      if (groupId && !before) return refuse('not-found', options, GROUP_REFUSALS['not-found']);
      const name = String(data.name || '').trim();
      const description = String(data.description || '').trim();
      if (!name) return refuse('invalid', options, GROUP_REFUSALS.invalid);
      if (groups.some((item) => item !== before && opts.isSameName(item.name, name))) return refuse('invalid', options, 'Ce groupe existe déjà');
      const group = { ...before, groupId: groupId || opts.uuid(), name, description };
      if (before) await publish(projectId, opts.EventTypes.UPDATE_GROUP, { groupId, changes: { name, description } }, options);
      else await publish(projectId, opts.EventTypes.CREATE_GROUP, { groupId: group.groupId, name, description }, options);
      const linked = findGroupMembers(found.state, before || group);
      await writeGroupMembers(projectId, linked, group, data.memberUserIds || linked?.memberUserIds || [], options);
      return { ok: true, projectId, group };
    }

    async function removeGroup(projectId, groupId, options = {}) {
      const found = await checkOrganisation(projectId, options);
      if (!found.ok) return found;
      const group = (found.state.groups || []).find((item) => item.groupId === groupId);
      if (!group) return refuse('not-found', options, GROUP_REFUSALS['not-found']);
      const linked = (found.state.userGroups || []).filter((item) => item.groupId === groupId || opts.isSameName(item.name, group.name));
      await publish(projectId, opts.EventTypes.DELETE_GROUP, { groupId }, options);
      for (const item of linked) await publish(projectId, opts.EventTypes.DELETE_USER_GROUP, { groupId: item.groupId }, options);
      return { ok: true, projectId, group };
    }

    /**
     * Associe au projet le groupe choisi pour une tâche : il y est créé s'il vient du catalogue commun (sans `groupId`), et ses membres (`{ userId, displayName }`) rejoignent le projet.
     * Un membre sans droit de gestion peut choisir un groupe déjà présent et complet.
     */
    async function joinGroup(projectId, { groupId = null, name, description = '', members = [] }, options = {}) {
      const state = await opts.getProjectState(projectId);
      if (!state?.project) return refuse('not-found', options, PROJECT_REFUSALS['not-found']);
      if (!opts.canCreate(state)) return forbid(state, options);
      const canManage = opts.canEditProject(state);
      const newcomers = members.filter(({ userId }) => !(state.members || []).some((item) => item.userId === userId));
      let group = (state.groups || []).find((item) => (groupId ? item.groupId === groupId : opts.isSameName(item.name, name)));
      if (groupId && !group) return refuse('not-found', options, GROUP_REFUSALS['not-found']);
      if (!group && !canManage) return refuse('forbidden', options, 'Seuls Propriétaire/Manager peuvent associer un groupe global au projet.');
      if (newcomers.length && !canManage) {
        return refuse('forbidden', options, 'Le groupe contient des membres hors projet. Droits Propriétaire/Manager requis pour les ajouter.');
      }
      if (!group) {
        group = { groupId: opts.uuid(), name, description };
        await publish(projectId, opts.EventTypes.CREATE_GROUP, group, options);
      }
      const linked = findGroupMembers(state, group);
      const known = linked?.memberUserIds || [];
      if (members.some(({ userId }) => !known.includes(userId))) {
        await writeGroupMembers(projectId, linked, group, [...known, ...members.map(({ userId }) => userId)], options);
      }
      let addedCount = 0;
      for (const member of newcomers) if ((await addMember(projectId, member, 'member', options)).ok) addedCount += 1;
      return { ok: true, projectId, group, addedCount };
    }

    const isActive = (item) => item.status !== 'archived';
    const findEpic = (state, epicId) => (state.epics || []).find((item) => item.epicId === epicId && isActive(item));
    const findFeature = (state, featureId) => (state.features || []).find((item) => item.featureId === featureId && isActive(item));

    async function createEpic(projectId, { name, description = '' }, options = {}) {
      const found = await checkOrganisation(projectId, options);
      if (!found.ok) return found;
      if (isBlank(name)) return refuse('invalid', options, EPIC_REFUSALS.invalid);
      const epic = { epicId: opts.uuid(), name: name.trim(), description, status: 'active' };
      await publish(projectId, opts.EventTypes.CREATE_EPIC, epic, options);
      return { ok: true, projectId, epic };
    }

    async function checkEpic(projectId, epicId, options) {
      const found = await checkOrganisation(projectId, options);
      if (!found.ok) return found;
      const epic = findEpic(found.state, epicId);
      return epic ? { ok: true, projectId, epic } : refuse('not-found', options, EPIC_REFUSALS['not-found']);
    }

    async function updateEpic(projectId, epicId, changes, options = {}) {
      const found = await checkEpic(projectId, epicId, options);
      if (!found.ok) return found;
      if ('name' in changes && isBlank(changes.name)) return refuse('invalid', options, EPIC_REFUSALS.invalid);
      await publish(projectId, opts.EventTypes.UPDATE_EPIC, { epicId, changes: onlyChanged(found.epic, changes) }, options);
      return { ...found, epic: { ...found.epic, ...changes } };
    }

    /** Ses lots restent, sans chantier. */
    async function removeEpic(projectId, epicId, options = {}) {
      const found = await checkEpic(projectId, epicId, options);
      if (found.ok) await publish(projectId, opts.EventTypes.DELETE_EPIC, { epicId }, options);
      return found;
    }

    async function createFeature(projectId, { name, description = '', epicId = null }, options = {}) {
      const found = await checkOrganisation(projectId, options);
      if (!found.ok) return found;
      if (isBlank(name)) return refuse('invalid', options, FEATURE_REFUSALS.invalid);
      if (epicId && !findEpic(found.state, epicId)) return refuse('not-found', options, EPIC_REFUSALS['not-found']);
      const feature = { featureId: opts.uuid(), epicId: epicId || null, name: name.trim(), description, status: 'active' };
      await publish(projectId, opts.EventTypes.CREATE_FEATURE, feature, options);
      return { ok: true, projectId, feature };
    }

    /** `epicId` : chantier où ranger le lot, vide pour aucun. */
    async function checkFeature(projectId, featureId, epicId, options) {
      const found = await checkOrganisation(projectId, options);
      if (!found.ok) return found;
      const feature = findFeature(found.state, featureId);
      if (!feature) return refuse('not-found', options, FEATURE_REFUSALS['not-found']);
      if (epicId && !findEpic(found.state, epicId)) return refuse('not-found', options, EPIC_REFUSALS['not-found']);
      return { ok: true, projectId, feature };
    }

    async function updateFeature(projectId, featureId, changes, options = {}) {
      const found = await checkFeature(projectId, featureId, changes.epicId, options);
      if (!found.ok) return found;
      if ('name' in changes && isBlank(changes.name)) return refuse('invalid', options, FEATURE_REFUSALS.invalid);
      await publish(projectId, opts.EventTypes.UPDATE_FEATURE, { featureId, changes: onlyChanged(found.feature, changes) }, options);
      return { ...found, feature: { ...found.feature, ...changes } };
    }

    const moveFeature = (projectId, featureId, epicId, options) => updateFeature(projectId, featureId, { epicId: epicId || null }, options);

    /** Ses tâches restent, sans lot. */
    async function removeFeature(projectId, featureId, options = {}) {
      const found = await checkFeature(projectId, featureId, null, options);
      if (found.ok) await publish(projectId, opts.EventTypes.DELETE_FEATURE, { featureId }, options);
      return found;
    }

    /** Range une tâche dans un lot ; `featureId` vide la détache. */
    async function assignTaskToFeature(projectId, taskId, featureId, options = {}) {
      const found = await checkOrganisation(projectId, options);
      if (!found.ok) return found;
      if (!found.state.tasks.some((task) => task.taskId === taskId)) return refuse('not-found', options, TASK_REFUSALS['not-found']);
      if (featureId && !findFeature(found.state, featureId)) return refuse('not-found', options, FEATURE_REFUSALS['not-found']);
      await publish(projectId, opts.EventTypes.UPDATE_TASK, { taskId, changes: { featureId: featureId || null } }, options);
      return { ok: true, projectId, taskId };
    }

    /** Comme pour un ajout direct : un manager n'invite que de simples membres. */
    const canInviteAs = (roleKey, state) => opts.canManageMember({ role: 'member' }, (opts.resolveMemberRole(roleKey) || { role: 'member' }).role, state);

    /** Trace d'une invitation par e-mail ; l'envoi du message reste à la charge de l'écran. */
    async function createInvite(projectId, { displayName, email, inviteType, role = 'member' }, options = {}) {
      const found = await checkOrganisation(projectId, options);
      if (!found.ok) return found;
      if (!canInviteAs(role, found.state)) return refuse('forbidden', options);
      if (isBlank(displayName)) return refuse('invalid', options, INVITE_REFUSALS.invalid);
      const address = String(email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return refuse('invalid', options, 'Email professionnel invalide');
      if ((found.state.invites || []).some((item) => opts.isSameName(item.email, address))) return refuse('invalid', options, 'Cette adresse est déjà invitée');
      const invite = {
        inviteId: opts.uuid(), displayName: displayName.trim(), email: address, inviteType: inviteType === 'agent' ? 'agent' : 'user', role, status: 'pending'
      };
      await publish(projectId, opts.EventTypes.CREATE_INVITE, invite, options);
      return { ok: true, projectId, invite };
    }

    async function setInviteStatus(projectId, inviteId, status, options = {}) {
      const found = await checkOrganisation(projectId, options);
      if (!found.ok) return found;
      const invite = (found.state.invites || []).find((item) => item.inviteId === inviteId);
      if (!invite) return refuse('not-found', options, INVITE_REFUSALS['not-found']);
      if (!INVITE_STATUSES.includes(status)) return refuse('invalid', options, 'Statut inconnu');
      if (status === 'accepted' && !canInviteAs(invite.role, found.state)) return refuse('forbidden', options);
      const changes = { status, ...(status === 'sent' ? { lastSentAt: Date.now() } : {}) };
      await publish(projectId, opts.EventTypes.UPDATE_INVITE, { inviteId, changes }, options);
      return { ok: true, projectId, invite: { ...invite, ...changes } };
    }

    // Une tâche ancienne ou importée peut ne porter que le nom de la personne.
    const isMemberEntry = (entry, member) => (entry.userId || entry.agentId
      ? entry.userId === member.userId
      : opts.isSameName(entry.name, member.displayName));

    /** Tâches du projet, ni terminées ni archivées, attribuées à ce membre. */
    async function listMemberTasks(projectId, userId) {
      const state = await opts.getProjectState(projectId);
      const member = (state?.members || []).find((item) => item.userId === userId);
      if (!member) return [];
      return state.tasks.filter((task) => !isDone(task) && !task.archivedAt
        && opts.getAssignees(task, state).some((entry) => isMemberEntry(entry, member)));
    }

    /** Remplace ce membre par `newUserId` dans ses tâches en cours, ou le retire seulement si `newUserId` est `null`. */
    async function reassignTasks({ projectId, member }, newUserId, options) {
      const state = await opts.getProjectState(projectId);
      const next = newUserId && state.members.find((item) => item.userId === newUserId);
      let count = 0;
      const tasks = await listMemberTasks(projectId, member.userId);
      for (const task of tasks) {
        const entries = opts.getAssignees(task, state);
        const position = entries.findIndex((entry) => isMemberEntry(entry, member));
        const assignees = entries.filter((entry) => !isMemberEntry(entry, member));
        if (next && !assignees.some((entry) => entry.userId === newUserId)) {
          assignees.splice(position, 0, { agentId: null, userId: newUserId, name: next.displayName, email: '' });
        }
        const changes = { assignees, assignee: assignees[0]?.name || '', assigneeUserId: assignees[0]?.userId || null };
        if ((await update({ projectId, taskId: task.taskId }, changes, { ...options, label: 'Réattribution', handover: true })).ok) count += 1;
      }
      return { reassigned: count, notReassigned: tasks.length - count };
    }

    /** `reassignTo` : nouveau responsable des tâches en cours, `null` pour aucun ; sans cette option, elles ne changent pas. */
    async function checkRemoval(projectId, userId, options) {
      const found = await checkMember(projectId, userId, null, options);
      if (!found.ok || !options.reassignTo) return found;
      const isMember = options.reassignTo !== userId && found.members.some((item) => item.userId === options.reassignTo);
      return isMember ? found : refuse('invalid', options, 'Le nouveau responsable doit être membre du projet');
    }

    async function removeMember(projectId, userId, options = {}) {
      const found = await checkRemoval(projectId, userId, options);
      if (!found.ok) return found;
      const handover = 'reassignTo' in options ? await reassignTasks(found, options.reassignTo, options) : {};
      const entrusted = options.reassignTo && handover.reassigned ? { handover: { userId: options.reassignTo, count: handover.reassigned } } : {};
      await publish(projectId, opts.EventTypes.REMOVE_MEMBER, { userId, ...entrusted });
      return { ...found, ...handover };
    }

    async function removeMemberLater(projectId, userId, options = {}) {
      const found = await checkRemoval(projectId, userId, options);
      return found.ok ? memberWriter.removeLater(found, options) : found;
    }

    // ------------------------------------------------------------------ Workflow

    // Fiches lues, écritures en cours comprises : magasin -> liste. L'écran les lit directement.
    const workflowRows = new Map(Object.keys(WORKFLOW_STORES).map((storeName) => [storeName, []]));
    let workflowWrites = Promise.resolve();
    let workflowTurn = 0;

    const keyOfRow = (storeName, row) => String(row[WORKFLOW_STORES[storeName]]);
    const findWorkflowRow = (storeName, id) => workflowRows.get(storeName).find((row) => keyOfRow(storeName, row) === String(id)) || null;

    /** Remplace, ajoute ou retire (`row` nul) une fiche de la vue, sans modifier la liste que l'écran tient peut-être. */
    function showWorkflowRow(storeName, id, row) {
      const rows = workflowRows.get(storeName);
      const isSame = (item) => keyOfRow(storeName, item) === id;
      workflowRows.set(storeName, !row ? rows.filter((item) => !isSame(item)) : rows.some(isSame) ? rows.map((item) => (isSame(item) ? row : item)) : [...rows, row]);
    }

    /** Relit tout, ou seulement ces magasins. Une écriture commencée entre-temps fait recommencer : un ancien état ne doit pas revenir. */
    async function loadWorkflow(names = Object.keys(WORKFLOW_STORES)) {
      let turn;
      do {
        await workflowWrites;
        turn = workflowTurn;
        const lists = opts.isUnlocked() ? await Promise.all(names.map((storeName) => opts.readWorkflow(storeName, WORKFLOW_STORES[storeName]))) : names.map(() => []);
        if (turn === workflowTurn) names.forEach((storeName, index) => workflowRows.set(storeName, lists[index]));
      } while (turn !== workflowTurn);
    }

    const canEditWorkflow = () => opts.canEditWorkflow(workflowRows.get('workflowAgents'));

    /**
     * Change une ou plusieurs fiches d'un seul geste. `work(tx)` est synchrone : `tx.get(magasin, id)`, `tx.put(magasin, fiche)`, `tx.remove(magasin, id)`.
     * La vue change aussitôt ; les écritures suivent, dans l'ordre. En cas d'échec, tout le geste est annulé.
     */
    function runWorkflow(work, options = {}) {
      if (!options.system && !canEditWorkflow()) return Promise.resolve(refuse('forbidden', options, 'Lecture seule : l’administrateur et les gestionnaires Workflow peuvent modifier'));
      const steps = new Map(); // `magasin:id` -> { storeName, id, before, row }
      const note = (storeName, id, row) => {
        const key = `${storeName}:${id}`;
        if (!steps.has(key)) steps.set(key, { storeName, id, before: findWorkflowRow(storeName, id) });
        steps.get(key).row = row;
        showWorkflowRow(storeName, id, row);
      };
      work({
        get: findWorkflowRow,
        put(storeName, row) {
          const id = keyOfRow(storeName, row);
          const current = findWorkflowRow(storeName, id);
          const next = { ...row, updatedAt: Math.max(Date.now(), Number(current?.updatedAt || 0) + 1) };
          // Un intitulé modifié, ou une ancienne version rétablie, ne donne ni ne retire le droit de modifier.
          if (storeName === 'workflowAgents' && typeof row.canEditWorkflow !== 'boolean') next.canEditWorkflow = !!current && opts.canAgentEditWorkflow(current);
          note(storeName, id, next);
          return next;
        },
        remove: (storeName, id) => note(storeName, String(id), null)
      });
      const list = [...steps.values()].filter(({ before, row }) => before || row);
      if (!list.length) return Promise.resolve({ ok: true, undo: null });
      workflowTurn += 1;
      const saving = workflowWrites.then(() => saveWorkflowSteps(list));
      workflowWrites = saving.catch(() => null);
      emit({ origin: 'pending', kind: 'workflow' });
      return saving.then(() => ({ ok: true, undo: () => undoWorkflow(list) }), async (error) => {
        console.error('[NexusAPI] Workflow', error);
        await loadWorkflow();
        emit({ origin: 'pending', kind: 'workflow' });
        return refuse('failed', options, `Enregistrement impossible : ${error?.message || 'erreur inconnue'}`);
      });
    }

    async function writeWorkflowStep({ storeName, id }, row) {
      if (row) return opts.writeWorkflow(storeName, row, WORKFLOW_STORES[storeName]);
      await opts.deleteWorkflow(storeName, id);
      return null;
    }

    async function saveWorkflowSteps(steps) {
      const written = [];
      try {
        for (const step of steps) {
          step.saved = await writeWorkflowStep(step, step.row);
          written.push(step);
          // La fiche enregistrée garde aussi les changements de collègues, sauf si un autre geste l'a déjà remplacée.
          if (step.saved && findWorkflowRow(step.storeName, step.id) === step.row) showWorkflowRow(step.storeName, step.id, step.saved);
        }
      } catch (error) {
        for (const step of written.reverse()) await writeWorkflowStep(step, step.before && { ...step.before, updatedAt: Date.now() }).catch(() => null);
        throw error;
      }
    }

    /** Remet les fiches d'avant, si personne ne les a changées depuis. Les journaux restent, avec une ligne en plus. */
    async function undoWorkflow(steps) {
      const changed = steps.filter(({ storeName }) => !WORKFLOW_LOGS.includes(storeName));
      await workflowWrites;
      for (const { storeName, id, saved } of changed) {
        const stored = await opts.readWorkflowRow(storeName, id, WORKFLOW_STORES[storeName]);
        if ((stored?.updatedAt ?? null) !== (saved?.updatedAt ?? null)) return refuse('failed', {}, 'Annulation impossible : élément modifié entre-temps');
      }
      const { undo, ...result } = await runWorkflow((tx) => {
        changed.forEach(({ storeName, id, before }) => (before ? tx.put(storeName, before) : tx.remove(storeName, id)));
        const cause = steps.find(({ storeName }) => storeName === 'workflowAudit')?.row;
        if (cause) tx.put('workflowAudit', { ...cause, id: `wf-audit-${opts.uuid()}`, action: 'undo', payload: { action: cause.action }, byUserId: opts.getUserId(), createdAt: Date.now() });
      }, { system: true });
      return result;
    }

    return {
      // Réservations et corrections automatiques de l'application : ni droit ni refus, absent de `window.NexusAPI`.
      publish,
      storeChanged,
      subscribe,
      applyPending,
      applyPendingNotes: (projectId, notes) => noteWriter.applyPending(projectId, notes),
      applyPendingDocuments: (projectId, documents) => shownDocuments(projectId, documents),
      applyPendingProjects, readVisibleStates,
      applyPendingMembers: (projectId, members) => memberWriter.applyPending(projectId, members),
      applyPendingMessages: (projectId, messages) => messageWriter.applyPending(projectId, messages),
      clearCache: () => {
        cache.clear();
        workflowRows.forEach((rows, storeName) => workflowRows.set(storeName, []));
        [taskWriter, noteWriter, documentWriter, projectWriter, memberWriter, messageWriter, calendarWriter, postWriter, activityWriter].forEach((writer) => writer.pending.clear());
      },
      projects: Object.freeze({
        list: listProjects, get: getProject, create: createProject, update: updateProject,
        archive: (projectId, options = {}) => setProjectArchive(projectId, { archivedAt: Date.now(), archivedBy: opts.getUserId() }, options),
        restore: (projectId, options = {}) => setProjectArchive(projectId, { archivedAt: null, archivedBy: null }, options),
        archiveForAll: archiveProjectForAll, restoreForAll: restoreProjectForAll,
        remove: removeProject, removeLater: removeProjectLater,
        addTheme: (projectId, theme, options) => setProjectTheme(projectId, theme, true, options),
        removeTheme: (projectId, theme, options) => setProjectTheme(projectId, theme, false, options)
      }),
      members: Object.freeze({ add: addMember, setRole: setMemberRole, listOpenTasks: listMemberTasks, remove: removeMember, removeLater: removeMemberLater }),
      groups: Object.freeze({
        create: (projectId, data, options) => saveGroup(projectId, null, data, options), update: saveGroup, remove: removeGroup, join: joinGroup
      }),
      epics: Object.freeze({ create: createEpic, update: updateEpic, remove: removeEpic }),
      features: Object.freeze({ create: createFeature, update: updateFeature, move: moveFeature, remove: removeFeature, assignTask: assignTaskToFeature }),
      invites: Object.freeze({ create: createInvite, setStatus: setInviteStatus }),
      documents: Object.freeze({
        list: listDocuments, get: getDocument, create: createDocument, update: updateDocument, move: moveDocument,
        remove: removeDocument, removeLater: removeDocumentLater, eraseFormerFile,
        addVersion, restoreVersion, removeVersion,
        trash: trashDocument, restore: restoreDocument, erase: eraseDocument, listSetAside,
        hide: (target, options) => setDocumentHidden(target, true, options),
        show: (target, options) => setDocumentHidden(target, false, options)
      }),
      messages: Object.freeze({
        list: listMessages, send: sendMessage, update: updateMessage, react: reactToMessage, remove: removeMessage, removeLater: removeMessageLater
      }),
      posts: Object.freeze({
        list: listPosts, get: getPost, create: createPost, update: updatePost, remove: removePost, removeLater: removePostLater,
        // Annonce automatique, ou note montrée dans le fil : identifiant et auteur sont fixés par l'appelant.
        saveRecord: savePost
      }),
      calendar: Object.freeze({
        list: listCalendarItems, create: createCalendarItem, update: updateCalendarItem,
        archive: (id, options) => updateCalendarItem(id, { archivedAt: Date.now() }, { label: 'Archivage', ...options }),
        restore: (id, options) => updateCalendarItem(id, { archivedAt: null }, { label: 'Restauration', ...options }),
        remove: removeCalendarItem, removeLater: removeCalendarItemLater
      }),
      notes: Object.freeze({
        list: listNotes, get: getNote, create: createNote, update: updateNote, archive: archiveNote,
        restore: (target, options) => updateNote(target, { archivedAt: null }, options),
        remove: removeNote, removeLater: removeNoteLater
      }),
      rgpd: Object.freeze({ list: listActivities, create: createActivity, update: updateActivity, remove: removeActivity, removeLater: removeActivityLater, listDismissed, dismiss: dismissActivitySource }),
      proposals: Object.freeze({ list: listProposals, create: createProposal, update: updateProposal, answer: answerProposal, remove: removeProposal, removeLater: removeProposalLater }),
      workflow: Object.freeze({
        load: loadWorkflow, list: (storeName) => workflowRows.get(storeName), get: findWorkflowRow, run: runWorkflow, canEdit: canEditWorkflow
      }),
      tasks: Object.freeze({ list, create, update, setStatus, archive, restore, move, remove, removeLater, saveStandaloneRecord })
    };
  }

  global.TaskMDANexusApi = { createModule };
}(window));
