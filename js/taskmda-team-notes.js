/**
 * Notes de projet et notes hors projet.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

const getProjectNotePostId = (projectId, noteId) => `project-note-${projectId}-${noteId}`;
const getProjectNotesForState = (state = currentProjectState) => nexusApi.applyPendingNotes(state?.project?.projectId, state?.notes || []);
const getProjectDocumentsForState = (state = currentProjectState) => nexusApi.applyPendingDocuments(state?.project?.projectId, state?.documents || []);
const findProjectNote = (state, noteId) => getProjectNotesForState(state).find((note) => note.noteId === noteId);

const canCreateProjectNote = canSendProjectMessage;

function canManageProjectNote(note, state = currentProjectState) {
  return Boolean(note && state?.project) && (canEditProjectMeta(state) || (canSendProjectMessage(state) && note.createdBy === currentUser?.userId));
}

async function copyTextToClipboard(text) {
  if (!text?.trim()) return false;
  try {
    await navigator.clipboard.writeText(text.trim());
    return true;
  } catch (_) {
    return false;
  }
}

/** Ajoute à une description un passage choisi dans une note (`{ text, html }`) ; vide si le passage l'est. */
function appendPassage(existingHtml, { text, html }) {
  const added = sanitizeRichTextHtmlPreserve(html?.trim() || (text?.trim() ? plainTextToRichHtml(text.trim()) : ''));
  const existing = sanitizeRichTextHtmlPreserve(existingHtml || '');
  return added && existing ? `${existing}<p><br></p>${added}` : added;
}

async function appendProjectNoteSelectionToProjectDescription(passage, { projectId = currentProjectId } = {}) {
  const state = await getProjectState(projectId);
  if (!state?.project) return false;
  const description = appendPassage(state.project.description, passage);
  const problem = !description ? 'Aucun texte sélectionné' : !canEditProjectMeta(state) ? 'Action non autorisée' : '';
  if (!problem) {
    await persistProjectInlineField(projectId, 'description', description);
    if (projectId === currentProjectId) refreshProjectInlineDisplay('description', description);
  }
  showToast(problem || 'Texte copié dans la description du projet');
  return !problem;
}

async function appendProjectNoteSelectionToTaskDescription(taskId, passage, { projectId = currentProjectId } = {}) {
  const state = await getProjectState(projectId);
  const task = state?.tasks.find((row) => row.taskId === taskId);
  const descriptionHtml = task && appendPassage(task.descriptionHtml?.trim() || plainTextToRichHtml(task.description || ''), passage);
  const problem = !task ? 'Tâche introuvable' : !descriptionHtml ? 'Aucun texte sélectionné' : !canEditTaskInProject(task, state) ? 'Action non autorisée' : '';
  if (problem) {
    showToast(problem);
    return false;
  }
  const saved = await nexusApi.tasks.update({ projectId, taskId }, { descriptionHtml, description: getProjectDescriptionPlainText(descriptionHtml).trim() });
  if (!saved.ok) return false;
  if (projectId === currentProjectId) {
    currentProjectState = await getProjectState(projectId);
    if (workspaceMode === 'project') projectScreenRuntime.render();
  }
  showToast('Texte copié dans la description de la tâche');
  return true;
}

/** Publie ou met à jour l'information du Fil d'info qui présente une note. */
async function saveNotePost(postId, note, title, refs, sourceEventId) {
  const existing = await getDecrypted('globalPosts', postId, 'postId');
  const authorUserId = note.createdBy || currentUser.userId;
  const content = String(note.content || '').trim();
  await nexusApi.posts.saveRecord({
    postId,
    authorUserId,
    authorName: resolveKnownUserIdentity(authorUserId, note.createdByName).name,
    importance: window.TaskMDACoreUtils.normalizeImportance(note.importance),
    content: `🗒️ ${title}${content ? `\n\n${content}` : ''}`,
    mentions: [],
    refs,
    createdAt: Number(existing?.createdAt || note.createdAt) || Date.now(),
    updatedAt: Date.now(),
    source: sharedFolderHandle ? 'shared' : 'local',
    isAuto: false,
    sourceEventId,
    deletedAt: null
  });
}

async function upsertProjectNoteGlobalFeedPost(projectId, state, note) {
  const title = String(note.title || '').trim() || 'Note projet';
  const projectName = state.project.name || 'Projet';
  const tasks = (note.linkedTaskIds || []).map((taskId) => (state.tasks || []).find((task) => task.taskId === taskId)).filter(Boolean);
  await saveNotePost(getProjectNotePostId(projectId, note.noteId), note, title, [
    { type: 'project', id: projectId, label: projectName },
    { type: 'project-note', id: `${projectId}:${note.noteId}`, label: title },
    ...tasks.map((task) => ({
      type: 'task',
      id: buildGlobalTaskRef({ sourceType: 'project', sourceProjectId: projectId, taskId: task.taskId }),
      label: `${task.title || 'Tâche'} • ${projectName}`
    }))
  ], `project-note:${projectId}:${note.noteId}`);
}

async function removeProjectNoteFromGlobalFeed(projectId, noteId) {
  await nexusApi.posts.remove(getProjectNotePostId(projectId, noteId), { system: true, silent: true });
}

async function syncProjectNoteGlobalFeed(projectId, noteId) {
  const state = await getProjectState(projectId);
  if (!state?.project) return;
  const note = findProjectNote(state, noteId);
  await (note?.shareToGlobalFeed && !note.archivedAt ? upsertProjectNoteGlobalFeedPost(projectId, state, note) : removeProjectNoteFromGlobalFeed(projectId, noteId));
}

const currentProjectNoteTarget = (noteId) => ({ projectId: currentProjectId, noteId });

/** Note commencée dans l'ancienne fenêtre et jamais enregistrée : elle est reprise une fois. */
async function openNewProjectNote() {
  const key = `${PROJECT_NOTE_DRAFT_STORAGE_KEY}:${currentProjectId}:new`;
  const draft = JSON.parse(localStorage.getItem(key) || 'null');
  localStorage.removeItem(key);
  if (!draft) {
    await itemsRuntime.createNote(currentProjectId);
    return;
  }
  const { savedAt, ...note } = draft;
  const created = await nexusApi.notes.create(note, { projectId: currentProjectId });
  if (!created.ok) return;
  await itemsRuntime.openNote({ projectId: created.projectId, noteId: created.note.noteId });
  await refreshNoteViews(created);
  showToast('Votre brouillon est devenu une note');
}

/** Écrans à redessiner quand une modification de note apparaît ou est retirée. */
function renderNoteViews(projectId) {
  if (isGlobalViewActive('notes')) void renderGlobalNotes();
  else if (projectId && projectId === currentProjectId) projectScreenRuntime.render();
}

async function refreshNoteViews({ projectId }) {
  if (projectId && projectId === currentProjectId) {
    currentProjectState = await getProjectState(projectId);
    projectScreenRuntime.render();
  }
  if (isGlobalViewActive('notes')) await renderGlobalNotes();
  if (isGlobalViewActive('feed')) await renderGlobalFeed();
}

async function convertProjectNoteToTask(noteId) {
  const projectId = currentProjectId;
  const state = await getProjectState(projectId);
  const note = findProjectNote(state, noteId);
  if (!note) return;
  if (!canManageProjectNote(note, state)) {
    showToast('Action non autorisée');
    return;
  }
  const created = await nexusApi.tasks.create({
    title: note.title?.trim() || 'Tâche issue d’une note',
    description: String(note.content || '').trim(),
    status: 'todo',
    urgency: 'medium',
    dueDate: null,
    requestDate: toYmd(new Date()),
    assignee: '',
    assignees: [],
    theme: note.theme || note.tags?.[0] || 'General',
    subtasks: [],
    attachments: []
  }, { projectId });
  if (!created.ok) return;
  const linked = await nexusApi.notes.update(currentProjectNoteTarget(noteId), { linkedTaskIds: [...new Set([...(note.linkedTaskIds || []), created.task.taskId])] });
  if (!linked.ok) return;
  await refreshNoteViews(linked);
  showToast('Tâche créée depuis la note');
}

const getGlobalNotePostId = (noteId) => `global-note-${noteId}`;
const canManageGlobalNote = (note) => Boolean(note) && (isAppAdmin() || note.createdBy === currentUser?.userId);
const normalizeGlobalNoteVisibility = (value) => (String(value || '').trim().toLowerCase() === 'transverse' ? 'transverse' : 'private');

async function upsertGlobalNoteFeedPost(note) {
  const title = String(note.title || '').trim() || 'Note transverse';
  await saveNotePost(getGlobalNotePostId(note.noteId), note, title, [{ type: 'global-note', id: note.noteId, label: title }], `global-note:${note.noteId}`);
}

async function removeGlobalNoteFromFeed(noteId) {
  await nexusApi.posts.remove(getGlobalNotePostId(noteId), { system: true, silent: true });
}

async function syncGlobalNoteFeed(note) {
  const isPublished = normalizeGlobalNoteVisibility(note.visibility) === 'transverse' && !note.archivedAt && note.shareToGlobalFeed === true;
  await (isPublished ? upsertGlobalNoteFeedPost(note) : removeGlobalNoteFromFeed(note.noteId));
}

/** Les fichiers joints à une note hors projet sont lus par les mêmes personnes qu'elle, sauf s'ils servent ailleurs. */
async function followNoteSharing(note) {
  const sharingMode = normalizeGlobalNoteVisibility(note.visibility) === 'transverse' ? 'shared' : 'private';
  for (const id of note.linkedDocIds || []) {
    const doc = await nexusApi.documents.get(id);
    const isElsewhere = (doc?.linkedNoteIds || []).some((noteId) => noteId !== note.noteId);
    if (doc && doc.sharingMode !== sharingMode && !(sharingMode === 'private' && isElsewhere)) await nexusApi.documents.update(id, { sharingMode }, { silent: true });
  }
}

/** Après l'enregistrement d'une note : documents liés et Fil d'info. */
async function syncNoteLinks({ projectId, note, removed }, changes) {
  if (projectId) {
    await (removed ? removeProjectNoteFromGlobalFeed(projectId, note.noteId) : syncProjectNoteGlobalFeed(projectId, note.noteId));
    return;
  }
  if (removed || 'linkedDocIds' in changes) await syncGlobalNoteLinkedDocuments(note.noteId, removed ? [] : note.linkedDocIds);
  if (!removed && 'visibility' in changes) await followNoteSharing(note);
  await (removed ? removeGlobalNoteFromFeed(note.noteId) : syncGlobalNoteFeed(note));
}

/** Une fois par poste : les documents autrefois insérés dans le texte d'une note deviennent des fichiers joints. */
async function migrateLegacyInlineGlobalNoteAttachmentsOnce() {
  if (globalNotesInlineDocsMigrationDone) return;
  globalNotesInlineDocsMigrationDone = true;
  if (localStorage.getItem(GLOBAL_NOTES_INLINE_DOCS_MIGRATION_KEY) === '1') return;
  const [notes, docs] = await Promise.all([getAllDecrypted('globalNotes', 'noteId'), getAllDecrypted('globalDocs', 'id')]);
  let changedCount = 0;
  for (const note of notes) {
    const before = String(note.contentHtml || '').trim();
    const contentHtml = sanitizeRichTextHtmlPreserve(stripInlineAttachedDocumentBlocksFromHtml(before));
    const known = note.linkedDocIds || [];
    const linkedDocIds = [...new Set([...known, ...extractLinkedGlobalDocIdsFromHtml(before), ...docs.filter((doc) => doc.linkedNoteIds?.includes(note.noteId)).map(({ id }) => id)])];
    if (contentHtml === before && linkedDocIds.length === known.length) continue;
    await putEncrypted('globalNotes', { ...note, contentHtml, content: getProjectDescriptionPlainText(contentHtml), linkedDocIds }, 'noteId');
    await syncGlobalNoteLinkedDocuments(note.noteId, linkedDocIds);
    changedCount += 1;
  }
  localStorage.setItem(GLOBAL_NOTES_INLINE_DOCS_MIGRATION_KEY, '1');
  if (changedCount) showToast(`Notes hors projet : ${changedCount} mise(s) au nouveau format`);
}

const renderGlobalNotes = () => listsRuntime.render('notes');

const NOTE_MODES = {
  pinned: (note) => note.pinnedAt > 0,
  mine: (note) => note.createdBy === currentUser?.userId,
  linked: (note) => note.linkedTaskIds?.length > 0,
  published: (note) => Boolean(note.shareToGlobalFeed)
};
/** Filtre des notes d'un projet ; les notes archivées ne se voient qu'avec le leur. */
const matchesNoteMode = (note, mode) => (note.archivedAt > 0 ? mode === 'archived' : mode !== 'archived' && (NOTE_MODES[mode]?.(note) ?? true));
