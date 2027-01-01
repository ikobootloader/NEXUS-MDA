/**
 * Événements, documents et notes de l'application : ce que montrent les rubriques Calendrier, Documents et Notes,
 * et ce que leur fiche enregistre. Tout passe par NexusAPI.
 */
(function (global) {
  'use strict';

  const DEFAULT_THEMES = ['General', 'Général'];
  const DEFAULT_THEME = DEFAULT_THEMES[0];
  const REFUSED = { ok: false };

  function createModule(opts) {
    const { api, escapeHtml, notify, normalizeSearch } = opts;

    /** Thématiques affichées : celle posée d'office, ou le nom du projet, n'en est pas une. */
    const readThemes = (theme, projectName = '') => opts.extractThemes(theme || '').filter((name) => !DEFAULT_THEMES.includes(name) && name !== projectName);
    const isMine = (record) => !record.createdBy || opts.isMe(record.createdBy);
    const isPersonal = (kind, record) => (kind === 'note' ? record.visibility !== 'transverse' : record.sharingMode !== 'shared');
    const toSharing = (kind, isShared) => (kind === 'note' ? { visibility: isShared ? 'transverse' : 'private' } : { sharingMode: isShared ? 'shared' : 'private' });
    const authorOf = (record) => (record.createdBy ? opts.getUserName(record.createdBy, record.createdByName) : '');

    const REFRESH = { event: opts.refreshCalendar, document: opts.refreshDocuments, note: opts.refreshNotes };
    const offerUndo = (kind, message, result) => opts.offerUndo(message, result, REFRESH[kind]);

    /** Applique, propose d'annuler et met l'écran à jour. Renvoie `false` si c'est refusé. */
    async function run(kind, message, result) {
      if (!result.ok) return false;
      offerUndo(kind, message, result);
      await REFRESH[kind](result);
      return true;
    }

    // --- Événements ----------------------------------------------------------------------------------------------------

    const readEventDates = (item) => ({ start: opts.getStartDate(item), end: opts.getEndDate(item) });
    const findEvent = async (id) => (await api.calendar.list()).find((item) => item.id === id);
    const toUndoableEvent = (created) => ({ ...created, undo: () => api.calendar.remove(created.calendarItem.id) });

    async function loadCalendar() {
      const { toEntry } = global.TaskMDAAgenda;
      const [events, { tasks, stateByProjectId }] = await Promise.all([api.calendar.list(), opts.listTasks()]);
      const eventEntries = events.filter((item) => opts.getStartDate(item)).map((item) => {
        const { start, end } = readEventDates(item);
        return toEntry('event', item, {
          title: item.title, text: item.notes || '', theme: item.theme || '', source: 'Hors projet', author: authorOf(item), start, end, from: opts.getStartTime(item), to: opts.getEndTime(item),
          isPersonal: isPersonal('event', item), isMine: isMine(item), isArchived: Boolean(item.archivedAt), canEdit: opts.canManage(item)
        });
      });
      const taskEntries = tasks.filter((task) => !task.archivedAt).flatMap((task) => {
        const state = stateByProjectId.get(task.sourceProjectId);
        const period = opts.getTaskPeriod(task);
        const due = opts.getTaskDueKey(task);
        if (!period && !due) return [];
        return [toEntry('task', task, {
          title: task.title || 'Tâche', text: opts.toPlainText(task.descriptionHtml || task.description || ''), theme: task.theme || '', source: state?.project.name || 'Hors projet',
          start: period?.start || due, end: period?.end || due, isPersonal: opts.isTaskPersonal(task, state), isMine: opts.isTaskMine(task, state),
          isDone: opts.isTaskDone(task), isLate: opts.isTaskLate(task), canEdit: opts.canEditTask(task, state)
        })];
      });
      return [...eventEntries, ...taskEntries];
    }

    /** Dupliqué pour soi : une copie n'est partagée que si on le demande. */
    async function duplicateEvent(item) {
      const { title, date, startDate, endDate, startTime, endTime, theme, notes } = item;
      const created = await api.calendar.create({ title: `${title} (copie)`, date, startDate, endDate, startTime, endTime, theme, notes, ...toSharing('event', false) });
      if (await run('event', 'Événement dupliqué', created.ok ? toUndoableEvent(created) : created)) await sheet.open('event', created.calendarItem.id);
    }

    const removeEvent = async (id) => run('event', 'Événement supprimé', await api.calendar.removeLater(id));
    const archiveEvent = async (id) => run('event', 'Événement archivé', await api.calendar.archive(id));

    const agenda = {
      load: loadCalendar,
      openEvent: (id) => sheet.open('event', id),
      openTask: (task) => opts.openTask(opts.buildTaskRef(task)),
      createEvent: (day) => sheet.compose('event', { date: day, startDate: day, endDate: day }),
      duplicate: duplicateEvent,
      archive: archiveEvent,
      restore: async (id) => run('event', 'Événement restauré', await api.calendar.restore(id)),
      remove: removeEvent,
      moveEvent: async (item, start, end) => run('event', 'Événement déplacé', await api.calendar.update(item.id, { date: start, startDate: start, endDate: end }))
    };

    // --- Documents -----------------------------------------------------------------------------------------------------

    const toDocumentTarget = (doc) => (doc.sourceType === 'project-doc' ? { projectId: doc.sourceProjectId, docId: doc.docId } : { id: doc.id });
    const toDocumentId = (saved) => (saved.projectId ? `${saved.projectId}:project-doc:${saved.document.docId}` : saved.document.id);
    const toTask = (state, taskId) => state.tasks.find((task) => task.taskId === taskId);

    async function loadDocuments() {
      const [docs, states, { themes }, removedCount] = await Promise.all([opts.listDocuments(), opts.listProjectStates(), opts.loadThemes(), opts.trash.count(), refreshEditableProjects()]);
      const stateByProjectId = new Map(states.map((state) => [state.project.projectId, state]));
      const documents = docs.flatMap((record) => {
        const state = stateByProjectId.get(record.sourceProjectId);
        if (record.sourceProjectId && !state) return [];
        return [describeDocument(record, state)];
      });
      return { documents, themes, removedCount };
    }

    function describeDocument(record, state) {
      const isAttachment = record.sourceType === 'project';
      const projectName = state?.project.name || '';
      const themes = readThemes(record.theme, projectName);
      const tasks = state ? (isAttachment ? [toTask(state, record.taskId)] : (record.linkedTaskIds || []).map((taskId) => toTask(state, taskId))).filter(Boolean) : [];
      const canEditAttachment = isAttachment && opts.canEditTask(tasks[0], state);
      const canManage = isAttachment ? false : state ? opts.canManageProjectDocument(record, state) : opts.canManage(record);
      return {
        id: record.id, record, name: record.name || 'Document', theme: themes.join(', '), themes, projectId: record.sourceProjectId || null, projectName,
        isPersonal: !state && isPersonal('document', record), isMine: !isAttachment && isMine(record), author: isAttachment ? '' : authorOf(record), tasks,
        size: Number(record.size) || 0, at: Number(record.createdAt) || 0, canEdit: canManage, isAttachment, canRemove: canManage || canEditAttachment,
        versions: isAttachment ? [] : global.TaskMDADocumentVersions.list(record), canVersion: canManage && (!state || opts.canEditProject(state)),
        // Le contenu d'un document de projet se modifie avec les droits sur le projet ; celui d'une pièce jointe, avec ceux sur la tâche.
        isEditable: opts.isDocumentEditable(record) && (isAttachment ? canEditAttachment : canManage && (!state || opts.canEditProject(state)))
      };
    }

    const findDocument = async (id) => {
      const record = (await opts.listDocuments({ withUnlisted: true })).find((doc) => doc.id === id);
      return record && describeDocument(record, record.sourceProjectId ? await opts.getProjectState(record.sourceProjectId) : null);
    };

    /** Enregistre des champs d'un document. Son fichier peut changer de place : revenir en arrière, c'est réenregistrer les anciennes valeurs. */
    async function updateDocument(item, changes) {
      const { record, tasks, projectId, isAttachment } = item;
      if (isAttachment) {
        const attachments = tasks[0].attachments.map((file, index) => (index === record.attachmentIndex ? { ...file, name: changes.name } : file));
        return api.tasks.update({ projectId, taskId: record.taskId }, { attachments });
      }
      const target = toDocumentTarget(record);
      const stored = 'theme' in changes ? { ...changes, theme: changes.theme || DEFAULT_THEME } : changes;
      const saved = await api.documents.update(target, stored, { renameFile: true });
      const previous = Object.fromEntries(Object.keys(stored).map((field) => [field, record[field] ?? (field === 'linkedTaskIds' ? [] : '')]));
      return saved.ok ? { ...saved, undo: () => api.documents.update(target, previous, { renameFile: true }) } : saved;
    }

    /** Les tâches liées appartiennent au projet quitté : le lien tombe, et revient avec « Annuler ». */
    async function moveDocument({ record, isAttachment, projectId }, nextProjectId) {
      if (isAttachment) return REFUSED;
      if ((nextProjectId || null) === projectId) return { ok: true, unchanged: true };
      const moved = await api.documents.move(toDocumentTarget(record), nextProjectId);
      if (!moved.ok) return moved;
      return {
        ...moved,
        target: toDocumentId(moved),
        async undo() {
          const undone = await api.documents.move({ projectId: moved.projectId, docId: moved.document.docId, id: moved.document.id }, projectId, { linkedTaskIds: record.linkedTaskIds || [] });
          return undone.ok ? { ...undone, target: toDocumentId(undone) } : undone;
        }
      };
    }

    async function removeAttachment({ record, tasks, projectId }) {
      const attachments = tasks[0].attachments.filter((_, index) => index !== record.attachmentIndex);
      await run('document', 'Pièce jointe supprimée', await api.tasks.update({ projectId, taskId: record.taskId }, { attachments }));
    }

    async function removeDocument(item) {
      if (item.isAttachment) return removeAttachment(item);
      if (!await opts.deleteDocument(toDocumentTarget(item.record))) return false;
      return opts.refreshDocuments({ projectId: item.projectId });
    }

    async function addDocuments(files, { projectId, theme }) {
      if (projectId) {
        const added = await opts.addFilesToProject(projectId, files);
        const isAdded = await run('document', files.length > 1 ? 'Documents ajoutés au projet' : 'Document ajouté au projet', added);
        if (isAdded && added.docIds.length === 1) await sheet.open('document', `${projectId}:project-doc:${added.docIds[0]}`);
        return;
      }
      const stored = await opts.storeFiles(files, { projectId: 'global', scope: 'global', rubric: 'global-doc-upload', theme: theme || DEFAULT_THEME });
      if (!stored.length) return;
      const ids = await opts.createStandaloneDocuments(stored, { theme: theme || DEFAULT_THEME, ...toSharing('document', false) });
      await run('document', ids.length > 1 ? `${ids.length} documents ajoutés` : 'Document ajouté', {
        ok: true,
        projectId: null,
        async undo() {
          await opts.eraseStandaloneDocuments(ids);
          return { ok: true, projectId: null };
        }
      });
      if (ids.length === 1) await sheet.open('document', ids[0]);
    }

    /** Un seul téléchargement pour plusieurs fichiers. */
    async function downloadDocuments(items) {
      const files = [];
      for (const { record } of items) {
        const doc = await opts.resolveDocument(record);
        if (doc?.data) files.push({ name: `${String(files.length + 1).padStart(2, '0')}_${record.name}`, data: await opts.readBytes(doc.data), mtime: Number(record.createdAt) || Date.now() });
      }
      const missing = items.length - files.length;
      if (files.length) opts.downloadZip(files, 'documents');
      if (missing) notify(`${missing > 1 ? `${missing} documents n’ont` : 'Un document n’a'} pas pu être téléchargé${missing > 1 ? 's' : ''}`);
    }

    async function copyDocumentPath({ record }) {
      notify(await opts.copyText(opts.describeStorage(record)) ? 'Emplacement copié' : 'Copie impossible');
    }

    const openDocumentTask = ({ record }) => opts.openTask(opts.buildTaskRef({ sourceType: 'project', sourceProjectId: record.sourceProjectId, taskId: record.taskId }));

    // --- Notes ---------------------------------------------------------------------------------------------------------

    const toNoteTarget = (note) => (note.sourceProjectId ? { projectId: note.sourceProjectId, noteId: note.noteId } : note.noteId);
    const toTargetNote = ({ projectId, note }) => (projectId ? { projectId, noteId: note.noteId } : note.noteId);
    const readNoteText = (note) => (note.content || opts.toPlainText(note.contentHtml || '')).trim();
    const readNoteHtml = (note) => note.contentHtml || opts.toHtml(note.content || '');

    /** Notes lisibles hors projet, et notes des projets que la personne a créés. */
    async function loadNotes() {
      await opts.prepareNotes();
      const [{ notes, stateByProjectId }, { documents }, { themes }, events] = await Promise.all([api.notes.list(), api.documents.list(), opts.loadThemes(), api.calendar.list()]);
      const filesByNote = new Map();
      documents.forEach((doc) => (doc.linkedNoteIds || []).forEach((noteId) => filesByNote.set(noteId, (filesByNote.get(noteId) || 0) + 1)));
      const shown = notes.filter((note) => !note.archivedAt && (!note.sourceProjectId || opts.isMe(stateByProjectId.get(note.sourceProjectId).project.createdBy)));
      return {
        themes,
        notes: shown.map((note) => {
          const state = stateByProjectId.get(note.sourceProjectId);
          const found = readThemes(note.theme, state?.project.name);
          const [target, text] = [toNoteTarget(note), readNoteText(note)];
          return {
            id: note.noteId, target, record: note, name: note.title || 'Sans titre', text, ...readCalendar(target, note, text, events),
            theme: found.join(', '), themes: found, tags: note.tags || [], projectId: note.sourceProjectId || null, projectName: state?.project.name || '',
            isPersonal: !state && isPersonal('note', note), isMine: isMine(note), isFavorite: Boolean(note.favoriteAt), isPublished: Boolean(note.shareToGlobalFeed), importance: global.TaskMDACoreUtils.normalizeImportance(note.importance),
            files: filesByNote.get(note.noteId) || 0, author: authorOf(note), at: Number(note.updatedAt || note.createdAt) || 0, canEdit: state ? opts.canManageProjectNote(note, state) : opts.canManageNote(note)
          };
        })
      };
    }

    /** Événement tiré d'une note, parmi ceux que la personne voit, sinon la date écrite dans son texte. */
    function readCalendar(target, note, text, events) {
      const postId = opts.getNotePostId(target);
      const event = events.find(({ sourcePostId, archivedAt }) => sourcePostId === postId && !archivedAt) || null;
      return { event, moment: event ? null : global.TaskMDAQuickEntry.findMoment(`${note.title || ''}. ${text}`, new Date(Number(note.createdAt) || Date.now()), new Date()) };
    }

    /** Ouvre l'événement tiré de la note, ou en propose un déjà rempli. Le texte d'une note de projet, réservé à ses membres, n'est pas recopié. */
    async function openNoteCalendar(target, back = null) {
      const found = await LOADERS.note(target);
      if (!found) notify('Note introuvable');
      else if (found.event) await sheet.open('event', found.event.id, back);
      else {
        const title = found.record.title || 'Note';
        const text = found.projectId ? '' : readNoteText(found.record);
        await sheet.compose('event', { ...global.TaskMDAFeed.toEvent({ moment: found.moment, title, text }), sourcePostId: opts.getNotePostId(target), sourcePostTitle: title, sourceNote: target }, { back });
      }
    }

    /** Ouvre une proposition pré-remplie depuis la note. Le texte et les fichiers d'une note de projet, réservés à ses membres, ne sont pas recopiés. */
    async function openNoteProposal(target) {
      await sheet.close();
      const record = await api.notes.get(target);
      if (!record) return notify('Note introuvable');
      const projectId = target?.projectId || null;
      await opts.composeProposal({
        title: record.title || '',
        content: projectId ? '' : readNoteText(record),
        docIds: projectId ? [] : [...(record.linkedDocIds || [])]
      });
    }

    async function toggleFavorite(target, isFavorite) {
      await run('note', isFavorite ? 'Note retirée des favoris' : 'Note ajoutée aux favoris', await api.notes.update(target, { favoriteAt: isFavorite ? null : Date.now() }));
    }

    const pinNote = async (target, { pinnedAt }) => run('note', pinnedAt ? 'Note désépinglée' : 'Note épinglée', await api.notes.update(target, { pinnedAt: pinnedAt ? null : Date.now() }));
    const archiveNote = async (target) => run('note', 'Note archivée', await api.notes.archive(target));
    const restoreNote = async (target) => run('note', 'Note restaurée', await api.notes.restore(target));
    const removeNote = async (target) => run('note', 'Note supprimée', await api.notes.removeLater(target));

    async function composeNote(projectId = null) {
      const state = projectId && await opts.getProjectState(projectId);
      await sheet.compose('note', {}, state ? { projectId, projectName: state.project.name, tasks: listTaskChoices(state) } : {});
    }

    /** Une note commencée par un fichier ou un e-mail : son contenu arrive dans la nouvelle fiche. */
    async function importNote() {
      await sheet.compose('note');
      await opts.importIntoNote();
    }

    /** Le texte le plus récent passe en tête de l'autre note, qui reçoit aussi étiquettes et fichiers. */
    async function mergeNotes(fromId, intoId) {
      const [from, into] = [await api.notes.get(fromId), await api.notes.get(intoId)];
      if (!from || !into) return REFUSED;
      const contentHtml = [readNoteHtml(from), readNoteHtml(into)].filter((html) => opts.toPlainText(html).trim() || /<img/.test(html)).join('<hr>');
      const linkedDocIds = [...new Set([...(into.linkedDocIds || []), ...(from.linkedDocIds || [])])];
      const merged = await api.notes.update(intoId, {
        contentHtml, content: opts.toPlainText(contentHtml), linkedDocIds, theme: into.theme || from.theme || '', tags: [...new Set([...(into.tags || []), ...(from.tags || [])])]
      });
      return merged.ok ? api.notes.remove(fromId) : merged;
    }

    async function addNoteFiles(target, files, { projectId, record }) {
      const theme = record.theme || DEFAULT_THEME;
      const noteId = projectId ? target.noteId : target;
      const stored = await opts.storeFiles(files, projectId
        ? { projectId, scope: 'project', rubric: 'project-note-upload', theme } : { projectId: 'global', scope: 'global', rubric: 'global-note-attachment', theme });
      if (!stored.length) return REFUSED;
      if (!projectId) {
        const ids = await opts.createStandaloneDocuments(stored, { theme, linkedNoteIds: [noteId], ...toSharing('document', !isPersonal('note', record)) });
        const note = await api.notes.get(noteId);
        const saved = await api.notes.update(noteId, { linkedDocIds: [...(note.linkedDocIds || []), ...ids] });
        return { ...saved, undo: null };
      }
      for (const file of stored) {
        const created = await api.documents.create({ ...file, theme, linkedNoteIds: [noteId], linkedTaskIds: record.linkedTaskIds || [], origin: 'project-note-upload' }, { projectId });
        if (!created.ok) return created;
      }
      return { ok: true, projectId };
    }

    /** Le fichier reste dans Documents ; seul son lien avec la note est retiré. */
    async function removeNoteFile(target, id) {
      if (!target.projectId) {
        const note = await api.notes.get(target);
        return api.notes.update(target, { linkedDocIds: (note.linkedDocIds || []).filter((docId) => docId !== id) });
      }
      return linkNoteDocument(target, id.split(':project-doc:')[1], false);
    }

    /** Lie un document du projet à une note, ou retire ce lien. Comme pour une tâche, modifier la note suffit : le document n'est pas touché. */
    async function linkNoteDocument({ projectId, noteId }, docId, isLinked = true) {
      const doc = { projectId, docId };
      const { linkedNoteIds = [] } = await api.documents.get(doc);
      const write = (ids) => api.documents.update(doc, { linkedNoteIds: ids }, { system: true });
      const saved = await write([...linkedNoteIds.filter((id) => id !== noteId), ...(isLinked ? [noteId] : [])]);
      return saved.ok ? { ...saved, undo: () => write(linkedNoteIds) } : saved;
    }

    const library = {
      loadDocuments,
      openDocument: (id) => sheet.open('document', id),
      setDocumentTheme: async (item, theme) => run('document', 'Thématique modifiée', await updateDocument(item, { theme })),
      removeDocument,
      openRemovedDocuments: () => opts.trash.open(),
      listEditableProjects: () => editableProjects,
      documentsApi: {
        setTheme: (item, theme) => (item.canEdit ? updateDocument(item, { theme }) : REFUSED),
        move: (item, projectId) => (item.canEdit ? moveDocument(item, projectId) : REFUSED),
        remove(item, choice) {
          if (item.isAttachment) return REFUSED;
          const target = toDocumentTarget(item.record);
          return item.projectId ? opts.trash.removeOne(target, choice) : api.documents.removeLater(target, { silent: true });
        }
      },
      askDocumentsRemoval(items) {
        const inProjects = items.filter(({ projectId, isAttachment }) => projectId && !isAttachment);
        return opts.trash.askMany(inProjects.map(({ record }) => toDocumentTarget(record)), items.filter(({ projectId }) => !projectId).length);
      },
      downloadDocuments,
      downloadDocument: ({ record }) => opts.downloadDocument(record),
      async editDocument(id) {
        await sheet.open('document', id);
        await sheet.editContent();
      },
      copyDocumentPath,
      openTask: openDocumentTask,
      pickLinkedFiles: opts.pickLinkedFiles,
      addDocuments,
      loadNotes,
      openNote: (target) => sheet.open('note', target),
      createNote: () => composeNote(),
      setNoteTheme: async ({ target }, theme) => run('note', 'Thématique modifiée', await api.notes.update(target, { theme })),
      removeNote,
      openNoteCalendar,
      openNoteProposal,
      importNote,
      exportNotes: opts.exportNotes,
      toggleFavorite: ({ target, isFavorite }) => toggleFavorite(target, isFavorite),
      openProject: opts.openProject,
      notesApi: api.notes
    };
    let editableProjects = [];

    /** Versions à montrer dans la fiche, la plus récente d'abord. */
    const describeVersions = ({ record, versions }) => versions.map((version) => ({
      id: version.id, number: version.number, name: global.TaskMDADocumentVersions.nameWithNumber(record.name, version), note: version.note || '', isCurrent: global.TaskMDADocumentVersions.isCurrent(record, version),
      details: [version.savedAt && global.TaskMDAFeed.describeMoment(version.savedAt), version.savedBy && opts.getUserName(version.savedBy, version.savedByName), version.size && opts.formatFileSize(version.size)].filter(Boolean).join(', ')
    })).reverse();

    /** Agit sur une version, relue à l'instant : un collègue a pu en ajouter ou en effacer. */
    async function onVersion(target, versionId, act) {
      const item = await findDocument(target);
      const version = item?.versions.find(({ id }) => id === versionId);
      if (version) return act(item, version);
      notify('Cette version n’existe plus');
      return null;
    }

    /** Projets où la personne peut ranger un document. */
    async function refreshEditableProjects() {
      editableProjects = (await opts.listProjectStates()).filter((state) => !state.project.archivedAt && opts.canCreateDocument(state))
        .map((state) => [state.project.projectId, state.project.name || 'Projet']).sort((a, b) => a[1].localeCompare(b[1], 'fr'));
      return editableProjects;
    }

    // --- Fiche ---------------------------------------------------------------------------------------------------------

    const LOADERS = {
      async event(id) {
        const record = await findEvent(id);
        return record && !record.archivedAt ? { record: { ...record, theme: readThemes(record.theme).join(', ') }, canEdit: opts.canManage(record), projectId: null, tasks: [], files: [], hasSource: !record.sourceNote || Boolean(await api.notes.get(record.sourceNote)) } : null;
      },
      async document(id) {
        const [item, projects] = [await findDocument(id), await refreshEditableProjects()];
        if (!item) return null;
        const { record, projectId, projectName, isAttachment, canEdit, canRemove, isEditable, canVersion } = item;
        const state = projectId ? await opts.getProjectState(projectId) : null;
        return {
          item, record: { ...record, theme: item.theme }, projectId, projectName, isAttachment, canEdit: canEdit || (isAttachment && canRemove), canEditContent: isEditable, canVersion, versions: describeVersions(item),
          projects: projectId && !projects.some(([key]) => key === projectId) ? [...projects, [projectId, projectName]] : projects,
          tasks: isAttachment ? item.tasks.map((task) => [task.taskId, task.title]) : state ? state.tasks.filter((task) => !task.archivedAt || (record.linkedTaskIds || []).includes(task.taskId)).map((task) => [task.taskId, task.title || 'Tâche']) : [],
          files: [],
          summary: [global.TaskMDALibrary.KINDS[global.TaskMDALibrary.readKind(record)][0], item.size && opts.formatFileSize(item.size), item.at && `ajouté le ${new Date(item.at).toLocaleDateString('fr-FR')}`, item.author && `par ${item.author}`, global.TaskMDALibrary.describeLinkedFile(record).replace('Fichier lié', 'lié')].filter(Boolean).join(', ')
        };
      },
      async note(target, isFresh) {
        const record = await api.notes.get(target);
        const projectId = target.projectId || null;
        if (!record || (record.archivedAt && !projectId)) return null;
        const state = projectId ? await opts.getProjectState(projectId) : null;
        const documents = projectId ? opts.listProjectDocuments(state) : (await api.documents.list({ projects: false })).documents;
        const isLinked = (doc) => (doc.linkedNoteIds || []).includes(record.noteId);
        const files = documents.filter(isLinked).map(({ id, docId, name, size, storageMode, linked }) => ({ id: projectId ? `${projectId}:project-doc:${docId}` : id, name, size, storageMode, linked }));
        return {
          record, projectId, ...readCalendar(target, record, readNoteText(record), await api.calendar.list()), projectName: state?.project.name || '', canEdit: !record.archivedAt && (state ? opts.canManageProjectNote(record, state) : opts.canManageNote(record)), files,
          freeDocuments: projectId ? documents.filter((doc) => !isLinked(doc)).map(({ docId, name }) => [docId, name]) : [],
          canRestore: Boolean(record.archivedAt) && opts.canManageProjectNote(record, state),
          tasks: state ? listTaskChoices(state) : [], twin: isFresh && record.title && !projectId ? await findTwin(record) : null
        };
      },
      /** Fichier qui n'est pas dans Documents : image d'un message, document retiré. `source` : `{ name, type, data }`, ou `{ name, read() }`. */
      file: async (source) => ({ record: { name: source.name }, source, canEdit: false, projectId: null, tasks: [], files: [], summary: '' })
    };

    const listTaskChoices = (state) => state.tasks.map((task) => [task.taskId, task.title || 'Tâche']);

    /** Autre note de même titre que la personne peut modifier. */
    async function findTwin({ noteId, title }) {
      const { notes } = await api.notes.list({ projects: false });
      return notes.find((note) => note.noteId !== noteId && !note.archivedAt && normalizeSearch(note.title || '') === normalizeSearch(title) && opts.canManageNote(note)) || null;
    }

    async function create(kind, record, { hasFiles = false, projectId } = {}) {
      if (kind === 'event') {
        const created = await api.calendar.create({ ...record, theme: record.theme || DEFAULT_THEME });
        return created.ok ? { ...toUndoableEvent(created), target: created.calendarItem.id } : created;
      }
      const { visibility, ...shared } = record; // dans un projet, la note est visible par ses membres
      const created = await api.notes.create(projectId ? shared : record, { hasDocuments: hasFiles, projectId });
      return created.ok ? { ...created, target: toTargetNote(created) } : created;
    }

    async function update(kind, target, changes) {
      if (kind === 'event') return api.calendar.update(target, 'theme' in changes ? { ...changes, theme: changes.theme || DEFAULT_THEME } : changes);
      if (kind === 'note') return api.notes.update(target, changes);
      return updateDocument(await findDocument(target), changes);
    }

    /** Copie d'un passage de la note vers la description du projet ou d'une tâche. */
    async function copyPassage({ projectId, tasks }, passage) {
      const answer = await global.TaskMDAUI.ask({
        title: 'Copier dans une description', confirmLabel: 'Copier', fields: [
          { name: 'place', label: 'Ajouter à la description', type: 'select', value: '', options: [{ value: '', label: 'Du projet' }, ...tasks.map(([value, label]) => ({ value, label: `De la tâche : ${label}` }))] },
          ...(tasks.length ? [{ name: 'both', label: 'Et aussi à celle du projet, si une tâche est choisie', type: 'checkbox' }] : [])
        ]
      });
      if (!answer) return;
      await opts.appendToDescription(projectId, answer.place, passage);
      if (answer.place && answer.both) await opts.appendToDescription(projectId, '', passage);
    }

    function listActions({ kind, target, record, item, canEdit, canRestore, projectId, projectName, tasks }, passage) {
      const close = (action) => async () => { if (await action() !== false) await sheet.close(); };
      if (kind === 'event') {
        return [['content_copy', 'Dupliquer', () => duplicateEvent(record)], ...(canEdit ? [null, ['archive', 'Archiver', close(() => archiveEvent(target))], ['delete', 'Supprimer', close(() => removeEvent(target)), true]] : [])];
      }
      if (kind === 'document') {
        return [
          ['content_copy', 'Copier l’emplacement du fichier', () => copyDocumentPath(item)],
          ...(projectId ? [['folder_open', 'Ouvrir le projet', () => opts.openProject(projectId)]] : []),
          ...(item.isAttachment && !item.canRemove ? [] : [null, ['delete', projectId && !item.isAttachment ? 'Retirer…' : 'Supprimer', close(() => removeDocument(item)), true]])
        ];
      }
      return [
        ...(canEdit || !projectId ? [['star', record.favoriteAt ? 'Retirer des favoris' : 'Ajouter aux favoris', () => toggleFavorite(target, Boolean(record.favoriteAt))]] : []),
        ...(target && !record.archivedAt ? [['how_to_vote', 'Créer une proposition…', () => openNoteProposal(target)]] : []),
        ['ios_share', 'Exporter…', () => opts.exportNotes([record])],
        ...(canEdit ? [['mail', 'Insérer un e-mail ou un fichier', opts.importIntoNote]] : []),
        ...(projectId ? [['content_paste_go', passage ? 'Copier le passage choisi…' : 'Copier toute la note…', () => copyPassage({ projectId, tasks }, passage || { text: opts.toPlainText(readNoteHtml(record)), html: readNoteHtml(record) })],
          ['folder_open', `Ouvrir le projet ${projectName}`, () => opts.openProject(projectId)]] : []),
        ...(canRestore ? [['unarchive', 'Restaurer', async () => {
          await sheet.close();
          if (await restoreNote(target)) await sheet.open('note', target);
        }]] : []),
        ...(canEdit && projectId ? [
          ['push_pin', record.pinnedAt ? 'Désépingler du projet' : 'Épingler dans le projet', () => pinNote(target, record)], ['archive', 'Archiver', close(() => archiveNote(target))]
        ] : []),
        ...(canEdit ? [null, ['delete', 'Supprimer', close(() => removeNote(target)), true]] : [])
      ];
    }

    /** Document avec son contenu : `{ name, type, data }`. */
    const readDocument = async ({ kind, record, source }) => (kind !== 'file' ? await opts.resolveDocument(record) : source.data ? source : source.read());

    /** Projet d'une cible : `{ projectId, noteId }`, ou identifiant `projet:…` d'un document. */
    const readProjectId = (target) => target?.projectId || (typeof target === 'string' && target.includes(':') ? target.split(':')[0] : null);

    const sheet = global.TaskMDAItemSheet.createModule({
      escapeHtml, normalizeSearch, notify,
      toYmd: opts.toYmd, parseYmd: opts.parseYmd, toPlainText: opts.toPlainText, sanitizeText: opts.sanitizeHtml, subscribe: api.subscribe,
      showUndo: global.TaskMDAUI.showUndo,
      offerUndo: (message, result, kind) => offerUndo(kind, message, result),
      setMenuCompact: opts.setMenuCompact, closeOthers: opts.closeOtherSheets, getSharingIssue: opts.getSharingIssue, editor: opts.noteEditor,
      readEventDates, readThemes, readNoteHtml, isPersonal, toSharing, create, update, mergeNotes, addNoteFiles, removeNoteFile, linkNoteDocument, listActions,
      blank: (kind) => (kind === 'event'
        ? { title: '', startTime: '', endTime: '', theme: '', notes: '', ...toSharing('event', false) }
        : { title: '', content: '', contentHtml: '', theme: '', tags: [], shareToGlobalFeed: false, ...toSharing('note', false) }),
      load: (kind, target, isFresh) => LOADERS[kind](target, isFresh),
      async loadChoices(kind) {
        const [{ themes }, { notes }] = await Promise.all([opts.loadThemes(), kind === 'note' ? api.notes.list() : { notes: [] }]);
        const used = notes.flatMap((note) => readThemes(note.theme));
        const byName = (a, b) => a.localeCompare(b, 'fr');
        return { themes: [...new Set([...themes, ...used])].sort(byName), tags: [...new Set(notes.flatMap((note) => note.tags || []))].sort(byName) };
      },
      moveDocument: async (target, projectId) => moveDocument(await findDocument(target), projectId),
      pickLinkedFiles: opts.pickLinkedFiles,
      openPost: opts.openPost, openNoteCalendar,
      openTask: ({ item, projectId, tasks }, taskId) => opts.openTask(opts.buildTaskRef({ sourceType: 'project', sourceProjectId: projectId, taskId: taskId || item?.record.taskId || tasks[0][0] })),
      renderPreview: async (element, sheet) => opts.renderPreview(element, await readDocument(sheet)),
      download: async (sheet) => (sheet.kind === 'file' ? opts.downloadFile(await readDocument(sheet)) : opts.downloadDocument(sheet.record)),
      askConfirm: global.TaskMDAUI.askConfirm,
      readDocument, openContent: opts.openContent,
      addVersion: async (target, file, note) => opts.addDocumentVersion(await findDocument(target), file, note),
      readVersion: (target, versionId) => onVersion(target, versionId, opts.readDocumentVersion),
      restoreVersion: async (target, versionId) => await onVersion(target, versionId, opts.restoreDocumentVersion) || REFUSED,
      removeVersion: async (target, versionId) => await onVersion(target, versionId, opts.removeDocumentVersion) || REFUSED,
      askNewVersion: ({ record }, file) => global.TaskMDAUI.ask({
        title: 'Déposer une nouvelle version', confirmLabel: 'Déposer',
        text: `Fichier : ${file.name}\n« ${global.TaskMDADocumentVersions.withExtensionOf(record.name, file.name)} » aura ce contenu. La version précédente reste consultable ; NEXUS garde les ${global.TaskMDADocumentVersions.MAX} dernières.`,
        fields: [{ name: 'note', label: 'Commentaire (facultatif)', placeholder: 'Ce qui change' }]
      }),
      askDelete: global.TaskMDAUI.askDelete,
      saveContent: async (target, content) => opts.saveDocumentContent(await findDocument(target), content),
      refresh: (kind, target) => REFRESH[kind]({ projectId: readProjectId(target) })
    });

    return {
      sheet,
      createSections: (tools) => [global.TaskMDAAgenda.createSection(tools, { ...opts.calendarOptions, ...agenda }), ...global.TaskMDALibrary.createSections(tools, { ...opts.libraryOptions, ...library })],
      createEvent: (day = opts.toYmd(new Date())) => agenda.createEvent(day),
      composeEvent: (values) => sheet.compose('event', values),
      createNote: composeNote,
      openEvent: agenda.openEvent,
      openNote: library.openNote,
      openNoteCalendar,
      openNoteProposal,
      openDocument: (id, back) => sheet.open('document', id, back),
      openFile: (source) => sheet.open('file', source),
      editDocument: library.editDocument,
      pinNote, archiveNote, restoreNote, removeNote,
      publishNote: async (target, isPublished) => run('note', isPublished ? 'Note retirée du fil d’info' : 'Note publiée dans le fil d’info', await api.notes.update(target, { shareToGlobalFeed: !isPublished })),
      addToProject: (projectId, files) => addDocuments(files, { projectId })
    };
  }

  global.TaskMDAItems = { createModule };
}(window));
