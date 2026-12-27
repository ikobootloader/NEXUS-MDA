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
  // Module role: UI/domain boundary for TaskMdaAttachmentsUiModule.
  'use strict';

  function createModule(options) {
    // Injected dependencies: callbacks/state accessors provided by taskmda-team orchestrator.
    // Attachment pipeline extracted from taskmda-team:
    // - task/doc attachments
    // - message attachments with image optimization
    // The module is stateless and relies on injected helpers.
    const opts = options || {};

    function getSharedFolderHandle() {
      return typeof opts.getSharedFolderHandle === 'function' ? opts.getSharedFolderHandle() : null;
    }

    function canUseSharedFilesystemStorage() {
      return Boolean(getSharedFolderHandle());
    }

    async function storeAttachmentFile(file, context = {}) {
      const theme = String(context.theme || 'General').trim() || 'General';
      const scope = String(context.scope || 'project').trim() || 'project';
      const rubric = String(context.rubric || 'attachment').trim() || 'attachment';
      const projectId = String(context.projectId || 'global').trim() || 'global';
      const fsMeta = await global.TaskMDADocumentStorage.writeFile(getSharedFolderHandle(), file, {
        rubric,
        scope,
        projectId,
        theme
      });
      return {
        storageMode: fsMeta.storageMode || 'fs',
        storageProvider: fsMeta.storageProvider || 'shared-folder',
        storagePath: fsMeta.storagePath || '',
        storedAt: Number(fsMeta.storedAt || Date.now()) || Date.now()
      };
    }

    function renameFileExtension(name, extensionWithDot) {
      const safeName = String(name || 'image').trim();
      const ext = String(extensionWithDot || '.jpg').trim() || '.jpg';
      const dot = safeName.lastIndexOf('.');
      if (dot <= 0) return safeName + ext;
      return safeName.slice(0, dot) + ext;
    }

    async function optimizeMessageAttachment(file, rawDataUrl) {
      const fallback = {
        name: String(file?.name || 'piece-jointe'),
        size: Number(file?.size || 0),
        type: String(file?.type || 'application/octet-stream') || 'application/octet-stream',
        data: rawDataUrl
      };
      const isImage = /^image\//i.test(String(file?.type || ''));
      if (!isImage) return fallback;

      const optimized = await opts.resizeImageDataUrl?.(rawDataUrl, {
        maxWidth: 1280,
        maxHeight: 1280,
        quality: 0.82,
        outputType: 'image/jpeg'
      });
      if (!optimized) return fallback;

      return {
        name: renameFileExtension(fallback.name, '.jpg'),
        size: opts.estimateDataUrlBytes?.(optimized) || fallback.size,
        type: 'image/jpeg',
        data: optimized
      };
    }

    /** Dépose les fichiers dans le dossier partagé ; sans lui, une image part dans le message, réduite. */
    async function readMessageFiles(files, projectId) {
      const isStored = canUseSharedFilesystemStorage();
      if (!isStored && files.some(({ type }) => !/^image\//i.test(type))) {
        throw new Error('Versement indisponible: liez un dossier partagé.');
      }

      const attachments = [];
      const rejected = [];
      for (const file of files) {
        try {
          if (!isStored) {
            attachments.push(await optimizeMessageAttachment(file, await opts.fileToDataUrl(file)));
            continue;
          }
          const fsMeta = await storeAttachmentFile(file, {
            rubric: 'message-attachment',
            scope: 'project',
            projectId: projectId || 'global',
            theme: 'Messages'
          });
          attachments.push({
            name: String(file.name || 'piece-jointe'),
            size: Number(file.size || 0) || 0,
            type: String(file.type || 'application/octet-stream') || 'application/octet-stream',
            data: '',
            storageMode: fsMeta.storageMode,
            storageProvider: fsMeta.storageProvider,
            storagePath: fsMeta.storagePath,
            storedAt: fsMeta.storedAt
          });
        } catch (error) {
          rejected.push(error.name === 'FileRefusedError' ? error.message : '"' + file.name + '" est illisible');
        }
      }
      if (rejected.length > 0) {
        // Keep legacy UX: first error + optional count suffix.
        const suffix = rejected.length > 1 ? ' (+' + (rejected.length - 1) + ')' : '';
        opts.showToast?.('⚠ Pièce jointe ignorée: ' + rejected[0] + suffix);
      }
      return attachments;
    }

    function buildInlineMessageImageHtml(dataUrl, altText) {
      const safeSrc = String(dataUrl || '').trim();
      if (!safeSrc) return '';
      const safeAlt = opts.escapeHtml?.(String(altText || 'image').slice(0, 120)) || 'image';
      return '<p><img src="' + safeSrc + '" alt="' + safeAlt + '" class="desc-img-align-center discussion-inline-image" data-desc-image-width="58" style="width:58%;max-width:100%;height:auto"></p>';
    }

    async function insertImageFilesIntoDiscussionInput(input, files) {
      if (!input || !input.isContentEditable) return 0;
      const list = Array.from(files || []).filter((file) => /^image\//i.test(String(file?.type || '')));
      if (!list.length) return 0;
      let inserted = 0;
      for (const file of list) {
        try {
          const rawData = await opts.fileToDataUrl?.(file);
          const optimized = await optimizeMessageAttachment(file, rawData);
          const imageHtml = buildInlineMessageImageHtml(optimized?.data || rawData, file.name || 'image');
          if (!imageHtml) continue;
          opts.insertHtmlAtCursor?.(input, imageHtml);
          inserted += 1;
        } catch (error) {
          // ignore one file failure to keep others
        }
      }
      return inserted;
    }

    return {
      storeAttachmentFile,
      readMessageFiles,
      insertImageFilesIntoDiscussionInput
    };
  }

  global.TaskMDAAttachmentsUI = {
    createModule
  };
}(window));
