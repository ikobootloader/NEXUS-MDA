/* TaskMDA Project Domain Bundle (manual, no-build) */
/* Consolidates taskmda-project-* UI modules + layout toggles */

/* --- taskmda-project-notes.js --- */

(function initTaskMDAProjectNotesModule(global) {
  'use strict';

  function matchByMode(note, mode, currentUserId) {
    const key = String(mode || 'all').trim();
    if (key === 'archived') return Number(note?.archivedAt || 0) > 0;
    if (Number(note?.archivedAt || 0) > 0) return false;
    if (key === 'pinned') return Number(note?.pinnedAt || 0) > 0;
    if (key === 'mine') return String(note?.createdBy || '') === String(currentUserId || '');
    if (key === 'linked') return Array.isArray(note?.linkedTaskIds) && note.linkedTaskIds.length > 0;
    if (key === 'published') return !!note?.shareToGlobalFeed;
    return true;
  }

  global.TaskMDAProjectNotes = { matchByMode };
}(window));


/* --- taskmda-attachments-ui.js --- */
(function initTaskMdaAttachmentsUiModule(global) {
  'use strict';

  const isImage = ({ type }) => /^image\//i.test(type || '');
  const describeFile = ({ name, size, type }) => ({ name: name || 'piece-jointe', size: size || 0, type: type || 'application/octet-stream' });

  function createModule(opts) {
    const storeAttachmentFile = (file, place) => global.TaskMDADocumentStorage.writeFile(opts.getSharedFolderHandle(), file, place);

    /** Une image part dans le message : réduite, en JPEG. */
    async function readInlineFile(file) {
      const original = { ...describeFile(file), data: await opts.fileToDataUrl(file) };
      const data = isImage(file) && await opts.resizeImageDataUrl(original.data, { maxWidth: 1280, maxHeight: 1280, quality: 0.82, outputType: 'image/jpeg' });
      return data ? { name: `${original.name.replace(/(?!^)\.[^.]*$/, '')}.jpg`, size: opts.estimateDataUrlBytes(data) || original.size, type: 'image/jpeg', data } : original;
    }

    /** Dépose les fichiers dans le dossier partagé ; sans lui, une image part dans le message, réduite. */
    async function readMessageFiles(files, projectId) {
      const isStored = Boolean(opts.getSharedFolderHandle());
      if (!isStored && !files.every(isImage)) throw new Error('Versement indisponible: liez un dossier partagé.');
      const attachments = [];
      const rejected = [];
      for (const file of files) {
        try {
          attachments.push(isStored
            ? { ...describeFile(file), data: '', ...await storeAttachmentFile(file, { rubric: 'message-attachment', scope: 'project', projectId: projectId || 'global', theme: 'Messages' }) }
            : await readInlineFile(file));
        } catch (error) {
          rejected.push(error.name === 'FileRefusedError' ? error.message : `"${file.name}" est illisible`);
        }
      }
      if (rejected.length) opts.showToast(`⚠ Pièce jointe ignorée: ${rejected[0]}${rejected.length > 1 ? ` (+${rejected.length - 1})` : ''}`);
      return attachments;
    }

    async function insertImageFilesIntoDiscussionInput(input, files) {
      if (!input?.isContentEditable) return 0;
      let inserted = 0;
      for (const file of [...files].filter(isImage)) {
        try {
          const { data } = await readInlineFile(file);
          opts.insertHtmlAtCursor(input, `<p><img src="${opts.escapeHtml(data)}" alt="${opts.escapeHtml((file.name || 'image').slice(0, 120))}" class="desc-img-align-center discussion-inline-image" data-desc-image-width="58" style="width:58%;max-width:100%;height:auto"></p>`);
          inserted += 1;
        } catch {
          // une image illisible n'empêche pas les autres
        }
      }
      return inserted;
    }

    return { storeAttachmentFile, readMessageFiles, insertImageFilesIntoDiscussionInput };
  }

  global.TaskMDAAttachmentsUI = {
    createModule
  };
}(window));
