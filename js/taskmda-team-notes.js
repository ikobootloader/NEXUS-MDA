/**
 * Notes de projet et notes hors projet.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
 */

function getProjectNotePostId(projectId, noteId) {
  return `project-note-${String(projectId || '').trim()}-${String(noteId || '').trim()}`;
}

function getProjectNotesForState(state = currentProjectState) {
  return Array.isArray(state?.notes) ? nexusApi.applyPendingNotes(state.project?.projectId, state.notes) : [];
}

function getProjectDocumentsForState(state = currentProjectState) {
  return nexusApi.applyPendingDocuments(state?.project?.projectId, state?.documents || []);
}

function canCreateProjectNote(state = currentProjectState) {
  return canSendProjectMessage(state);
}

function canManageProjectNote(note, state = currentProjectState) {
  if (!note || !state?.project) return false;
  if (canEditProjectMeta(state)) return true;
  if (!canSendProjectMessage(state)) return false;
  return String(note.createdBy || '') === String(currentUser?.userId || '');
}

async function copyTextToClipboard(text) {
  const value = String(text || '').trim();
  if (!value) return false;
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch (_) {}
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', 'readonly');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '-9999px';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return Boolean(ok);
  } catch (_) {
    return false;
  }
}

function normalizeProjectNoteSelectionSnippet(snippetValue = null) {
  if (!snippetValue) return { text: '', html: '' };
  if (typeof snippetValue === 'string') {
    const text = String(snippetValue || '').trim();
    return {
      text,
      html: text ? sanitizeRichTextHtmlPreserve(plainTextToRichHtml(text)) : ''
    };
  }
  const text = String(snippetValue.text || '').trim();
  let html = sanitizeRichTextHtmlPreserve(String(snippetValue.html || '').trim());
  if (!html && text) html = sanitizeRichTextHtmlPreserve(plainTextToRichHtml(text));
  return { text, html };
}

function buildSnippetAppendHtml(existingHtml = '', snippetValue = null) {
  const safeExisting = sanitizeRichTextHtmlPreserve(String(existingHtml || ''));
  const snippet = normalizeProjectNoteSelectionSnippet(snippetValue);
  const snippetHtml = String(snippet.html || '').trim();
  if (!snippetHtml) return safeExisting;
  if (!safeExisting) return snippetHtml;
  return `${safeExisting}<p><br></p>${snippetHtml}`;
}

async function appendProjectNoteSelectionToProjectDescription(snippetValue, options = {}) {
  const silent = Boolean(options && options.silent);
  const projectId = options.projectId || currentProjectId;
  if (!projectId) return false;
  const snippet = normalizeProjectNoteSelectionSnippet(snippetValue);
  if (!snippet.text && !snippet.html) {
    if (!silent) showToast('Aucun texte sélectionné');
    return false;
  }
  const state = await getProjectState(projectId);
  if (!state?.project) return false;
  if (!canEditProjectMeta(state)) {
    if (!silent) showToast('Action non autorisée');
    return false;
  }
  const nextHtml = buildSnippetAppendHtml(state.project.description || '', snippet);
  await persistProjectInlineField(projectId, 'description', nextHtml, { force: true });
  if (currentProjectState?.project && String(currentProjectState.project.projectId || '') === projectId) {
    currentProjectState.project.description = nextHtml;
  }
  refreshProjectInlineDisplay('description', nextHtml);
  if (!silent) showToast('Texte copié dans la description du projet');
  return true;
}

async function appendProjectNoteSelectionToTaskDescription(taskId, snippetValue, options = {}) {
  const silent = Boolean(options && options.silent);
  const projectId = options.projectId || currentProjectId;
  const tid = String(taskId || '').trim();
  if (!projectId || !tid) return false;
  const snippet = normalizeProjectNoteSelectionSnippet(snippetValue);
  if (!snippet.text && !snippet.html) {
    if (!silent) showToast('Aucun texte sélectionné');
    return false;
  }
  const state = await getProjectState(projectId);
  if (!state?.project) return false;
  const task = (state.tasks || []).find((row) => String(row?.taskId || '') === tid);
  if (!task) {
    if (!silent) showToast('Tâche introuvable');
    return false;
  }
  if (!canEditTaskInProject(task, state)) {
    if (!silent) showToast('Action non autorisée');
    return false;
  }
  const baseHtml = String(task.descriptionHtml || '').trim() || plainTextToRichHtml(String(task.description || '').trim());
  const nextHtml = buildSnippetAppendHtml(baseHtml, snippet);
  const changes = {
    descriptionHtml: nextHtml,
    description: getProjectDescriptionPlainText(nextHtml).trim()
  };
  const saved = await nexusApi.tasks.update({ projectId, taskId: tid }, changes, { silent });
  if (!saved.ok) return false;
  if (String(currentProjectId || '') === projectId) {
    currentProjectState = await getProjectState(projectId);
  }
  if (workspaceMode === 'project' && String(currentProjectId || '') === projectId && currentProjectState?.project) {
    projectScreenRuntime.render();
  }
  if (!silent) showToast('Texte copié dans la description de la tâche');
  return true;
}

async function upsertProjectNoteGlobalFeedPost(projectId, state, note) {
  if (!projectId || !state?.project || !note) return;
  const noteId = String(note.noteId || '').trim();
  if (!noteId) return;
  const postId = getProjectNotePostId(projectId, noteId);
  const existing = await getDecrypted('globalPosts', postId, 'postId');
  const noteTitle = String(note.title || '').trim() || 'Note projet';
  const noteContent = String(note.content || '').trim();
  const refs = [
    { type: 'project', id: projectId, label: state.project.name || 'Projet' },
    { type: 'project-note', id: `${projectId}:${noteId}`, label: noteTitle }
  ];
  (Array.isArray(note.linkedTaskIds) ? note.linkedTaskIds : []).forEach((taskId) => {
    const task = (state.tasks || []).find((item) => String(item.taskId || '') === String(taskId || ''));
    if (!task) return;
    refs.push({
      type: 'task',
      id: buildGlobalTaskRef({
        sourceType: 'project',
        sourceProjectId: projectId,
        taskId: task.taskId
      }),
      label: `${task.title || 'Tâche'} • ${state.project.name || 'Projet'}`
    });
  });
  const authorIdentity = resolveKnownUserIdentity(
    String(note.createdBy || ''),
    String(note.createdByName || fallbackDirectoryName(note.createdBy || ''))
  );
  const post = {
    postId,
    authorUserId: String(note.createdBy || currentUser?.userId || ''),
    authorName: String(authorIdentity?.name || note.createdByName || currentUser?.name || 'Utilisateur'),
    content: `🗒️ ${noteTitle}${noteContent ? `\n\n${noteContent}` : ''}`,
    mentions: [],
    refs,
    createdAt: Number(existing?.createdAt || note.createdAt || Date.now()) || Date.now(),
    updatedAt: Date.now(),
    source: sharedFolderHandle ? 'shared' : 'local',
    isAuto: false,
    sourceEventId: `project-note:${projectId}:${noteId}`,
    deletedAt: null
  };
  await nexusApi.posts.saveRecord(post);
}

async function removeProjectNoteFromGlobalFeed(projectId, noteId) {
  await nexusApi.posts.remove(getProjectNotePostId(projectId, noteId), { system: true, silent: true });
}

async function syncProjectNoteGlobalFeed(projectId, noteId) {
  const state = await getProjectState(projectId);
  if (!state?.project) return;
  const note = getProjectNotesForState(state).find((item) => String(item.noteId || '') === String(noteId || ''));
  if (!note) {
    await removeProjectNoteFromGlobalFeed(projectId, noteId);
    return;
  }
  if (note.shareToGlobalFeed && !note.archivedAt) {
    await upsertProjectNoteGlobalFeedPost(projectId, state, note);
  } else {
    await removeProjectNoteFromGlobalFeed(projectId, note.noteId);
  }
}

const currentProjectNoteTarget = (noteId) => ({ projectId: currentProjectId, noteId: String(noteId || '') });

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
  if (isGlobalNotesViewActive()) void renderGlobalNotes();
  else if (projectId && projectId === currentProjectId) projectScreenRuntime.render();
}

async function refreshNoteViews({ projectId }) {
  if (projectId && projectId === currentProjectId) {
    currentProjectState = await getProjectState(projectId);
    projectScreenRuntime.render();
  }
  if (isGlobalNotesViewActive()) await renderGlobalNotes();
  if (isGlobalFeedViewActive()) await renderGlobalFeed();
}

async function convertProjectNoteToTask(noteId) {
  if (!currentProjectId) return;
  const state = await getProjectState(currentProjectId);
  if (!state?.project) return;
  const note = getProjectNotesForState(state).find((item) => String(item.noteId || '') === String(noteId || ''));
  if (!note) return;
  if (!canManageProjectNote(note, state)) {
    showToast('Action non autorisée');
    return;
  }
  const title = String(note.title || '').trim() || 'Tâche issue d’une note';
  const created = await nexusApi.tasks.create(
    {
      title,
      description: String(note.content || '').trim(),
      status: 'todo',
      urgency: 'medium',
      dueDate: null,
      requestDate: toYmd(new Date()),
      assignee: '',
      assignees: [],
      theme: String(note.theme || (Array.isArray(note.tags) && note.tags.length > 0 ? note.tags[0] : 'General') || 'General'),
      subtasks: [],
      attachments: []
    },
    { projectId: currentProjectId }
  );
  if (!created.ok) return;
  const linked = await nexusApi.notes.update(currentProjectNoteTarget(note.noteId), {
    linkedTaskIds: Array.from(new Set([...(note.linkedTaskIds || []), created.task.taskId]))
  });
  if (!linked.ok) return;
  await refreshNoteViews(linked);
  showToast('Tâche créée depuis la note');
}

function getGlobalNotePostId(noteId) {
  return `global-note-${String(noteId || '').trim()}`;
}

function canManageGlobalNote(note) {
  if (!note) return false;
  if (isAppAdmin(currentUser?.userId)) return true;
  return String(note.createdBy || '').trim() === String(currentUser?.userId || '').trim();
}

function normalizeGlobalNoteVisibility(value) {
  return String(value || '').trim().toLowerCase() === 'transverse' ? 'transverse' : 'private';
}

// ========================================
// EXPORT DOCX - FONCTION PRINCIPALE
// ========================================

async function upsertGlobalNoteFeedPost(note) {
  const noteId = String(note?.noteId || '').trim();
  if (!noteId) return;
  const postId = getGlobalNotePostId(noteId);
  const existing = await getDecrypted('globalPosts', postId, 'postId');
  const title = String(note?.title || '').trim() || 'Note transverse';
  const content = String(note?.content || '').trim();
  const authorIdentity = resolveKnownUserIdentity(
    String(note?.createdBy || ''),
    String(note?.createdByName || fallbackDirectoryName(note?.createdBy || ''))
  );
  const post = {
    postId,
    authorUserId: String(note?.createdBy || currentUser?.userId || ''),
    authorName: String(authorIdentity?.name || note?.createdByName || currentUser?.name || 'Utilisateur'),
    content: `🗒️ ${title}${content ? `\n\n${content}` : ''}`,
    mentions: [],
    refs: [{ type: 'global-note', id: noteId, label: title }],
    createdAt: Number(existing?.createdAt || note?.createdAt || Date.now()) || Date.now(),
    updatedAt: Date.now(),
    source: sharedFolderHandle ? 'shared' : 'local',
    isAuto: false,
    sourceEventId: `global-note:${noteId}`,
    deletedAt: null
  };
  await nexusApi.posts.saveRecord(post);
}

async function removeGlobalNoteFromFeed(noteId) {
  await nexusApi.posts.remove(getGlobalNotePostId(noteId), { system: true, silent: true });
}

async function syncGlobalNoteFeed(note) {
  const shouldPublish = normalizeGlobalNoteVisibility(note.visibility) === 'transverse'
    && !Number(note.archivedAt || 0)
    && note.shareToGlobalFeed === true;
  if (shouldPublish) {
    await upsertGlobalNoteFeedPost(note);
  } else {
    await removeGlobalNoteFromFeed(note.noteId);
  }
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

async function migrateLegacyInlineGlobalNoteAttachmentsOnce() {
  if (globalNotesInlineDocsMigrationDone) return;
  globalNotesInlineDocsMigrationDone = true;
  try {
    if (localStorage.getItem(GLOBAL_NOTES_INLINE_DOCS_MIGRATION_KEY) === '1') return;
  } catch (_) {}
  const notes = await getAllDecrypted('globalNotes', 'noteId');
  if (!Array.isArray(notes) || notes.length === 0) {
    try { localStorage.setItem(GLOBAL_NOTES_INLINE_DOCS_MIGRATION_KEY, '1'); } catch (_) {}
    return;
  }
  const docs = await getAllDecrypted('globalDocs', 'id');
  const docsById = new Map((Array.isArray(docs) ? docs : [])
    .map((doc) => [String(doc?.id || '').trim(), doc])
    .filter(([id]) => !!id));
  let changedCount = 0;
  for (const note of notes) {
    const noteId = String(note?.noteId || '').trim();
    if (!noteId) continue;
    const rawContentHtml = String(note?.contentHtml || '').trim();
    const inlineDocIds = extractLinkedGlobalDocIdsFromHtml(rawContentHtml);
    const cleanedContentHtml = sanitizeRichTextHtmlPreserve(stripInlineAttachedDocumentBlocksFromHtml(rawContentHtml));
    const cleanedContentText = getProjectDescriptionPlainText(cleanedContentHtml);
    const storedLinked = Array.isArray(note?.linkedDocIds)
      ? note.linkedDocIds.map((id) => String(id || '').trim()).filter(Boolean)
      : [];
    const inferredLinked = (Array.isArray(docs) ? docs : [])
      .filter((doc) => Array.isArray(doc?.linkedNoteIds) && doc.linkedNoteIds.map((id) => String(id || '').trim()).includes(noteId))
      .map((doc) => String(doc?.id || '').trim())
      .filter(Boolean);
    const mergedLinked = Array.from(new Set([...storedLinked, ...inlineDocIds, ...inferredLinked]));
    const htmlChanged = cleanedContentHtml !== rawContentHtml;
    const linksChanged = mergedLinked.length !== storedLinked.length
      || mergedLinked.some((id) => !storedLinked.includes(id));
    if (!htmlChanged && !linksChanged) continue;
    const updatedNote = {
      ...note,
      contentHtml: cleanedContentHtml,
      content: cleanedContentText,
      linkedDocIds: mergedLinked
    };
    await putEncrypted('globalNotes', updatedNote, 'noteId');
    await syncGlobalNoteLinkedDocuments(noteId, mergedLinked);
    for (const docId of inlineDocIds) {
      const row = docsById.get(String(docId || '').trim());
      if (!row) continue;
      const currentLinks = Array.isArray(row?.linkedNoteIds)
        ? row.linkedNoteIds.map((id) => String(id || '').trim()).filter(Boolean)
        : [];
      if (!currentLinks.includes(noteId)) {
        await putEncrypted('globalDocs', {
          ...row,
          linkedNoteIds: Array.from(new Set([...currentLinks, noteId])),
          updatedAt: Date.now()
        }, 'id');
      }
    }
    changedCount += 1;
  }
  try { localStorage.setItem(GLOBAL_NOTES_INLINE_DOCS_MIGRATION_KEY, '1'); } catch (_) {}
  if (changedCount > 0) {
    showToast(`Nettoyage notes globales: ${changedCount} note(s) migrée(s)`);
  }
}

async function renderGlobalNotes() {
  await listsRuntime.render('notes');
}
