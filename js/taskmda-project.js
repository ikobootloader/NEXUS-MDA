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

/* --- taskmda-projects-ui.js --- */

(function initTaskMdaProjectsUiModule(global) {
  // Module role: UI/domain boundary for TaskMdaProjectsUiModule.
  'use strict';

  function bind(options) {
    const opts = options || {};
    if (global.__taskMdaProjectsUiBound) return;
    global.__taskMdaProjectsUiBound = true;

    document.getElementById('btn-back-to-dashboard')?.addEventListener('click', async () => {
      await opts.showProjectsWorkspace?.();
    });

    document.getElementById('nav-projects')?.addEventListener('click', async (e) => {
      e.preventDefault();
      await opts.showProjectsWorkspace?.();
      opts.closeMobileSidebar?.();
    });

    document.getElementById('nav-tasks')?.addEventListener('click', async (e) => {
      e.preventDefault();
      await opts.showGlobalWorkspace?.('tasks');
      opts.closeMobileSidebar?.();
    });

  }

  global.TaskMDAProjectsUI = {
    bind
  };
}(window));

/* --- taskmda-project-composer-ui.js --- */
(function initTaskMdaProjectComposerUiModule(global) {
  // Module role: UI/domain boundary for TaskMdaProjectComposerUiModule.
  'use strict';

  function createModule(options) {
    // Injected dependencies: callbacks/state accessors provided by taskmda-team orchestrator.
    const opts = options || {};
    let bound = false;

    function bindDom() {
      // DOM bindings are attached once; module remains idempotent across repeated init calls.
      if (bound) return;
      bound = true;

      document.getElementById('message-input')?.addEventListener('input', () => {
        const currentTimer = opts.getMessageMarkdownDebounceTimer?.();
        if (currentTimer) clearTimeout(currentTimer);
        const nextTimer = setTimeout(() => {
          const current = opts.getDiscussionInputPlainText?.(document.getElementById('message-input'));
          const rendered = opts.renderSafeMarkdown?.(current);
          opts.setMessageRenderedDraftHtml?.(rendered);
        }, 280);
        opts.setMessageMarkdownDebounceTimer?.(nextTimer);
      });

      document.getElementById('message-input')?.addEventListener('paste', async (event) => {
        const files = Array.from(event.clipboardData?.files || []);
        if (!files.length) return;
        const input = event.currentTarget;
        const inserted = await opts.insertImageFilesIntoDiscussionInput?.(input, files);
        if ((Number(inserted) || 0) > 0) {
          event.preventDefault();
          opts.showToast?.(String(inserted) + ' image(s) inseree(s) dans le message');
        }
      });

      document.getElementById('message-input')?.addEventListener('drop', async (event) => {
        const files = Array.from(event.dataTransfer?.files || []);
        if (!files.length) return;
        event.preventDefault();
        event.stopPropagation();
        const input = event.currentTarget;
        const inserted = await opts.insertImageFilesIntoDiscussionInput?.(input, files);
        if ((Number(inserted) || 0) > 0) {
          opts.showToast?.(String(inserted) + ' image(s) inseree(s) dans le message');
        }
      });

      document.getElementById('btn-toggle-emoji-picker')?.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        opts.toggleEmojiPicker?.();
      });

      document.getElementById('btn-toggle-message-files')?.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        opts.toggleProjectMessageFilesPanel?.();
      });

      document.getElementById('emoji-picker-panel')?.addEventListener('click', (event) => {
        const button = event.target?.closest?.('[data-emoji]');
        if (!button) return;
        const input = document.getElementById('message-input');
        opts.insertTextAtCursor?.(input, button.dataset.emoji || '');
      });

      document.getElementById('messages-container')?.addEventListener('click', (event) => {
        const img = event.target?.closest?.('.markdown-content img');
        if (!img) return;
        const src = String(img.getAttribute('src') || '').trim();
        if (!src) return;
        event.preventDefault();
        opts.openMessageImagePreview?.(src, img.getAttribute('alt') || 'Image message');
      });

      document.getElementById('btn-clear-project-message-reply')?.addEventListener('click', () => {
        opts.clearProjectMessageReply?.();
      });
    }

    return {
      bindDom
    };
  }

  global.TaskMDAProjectComposerUI = {
    createModule
  };
}(window));

/* --- taskmda-project-outside-click-ui.js --- */
(function initTaskMdaProjectOutsideClickUiModule(global) {
  // Module role: UI/domain boundary for TaskMdaProjectOutsideClickUiModule.
  'use strict';

  function createModule(options) {
    // Injected dependencies: callbacks/state accessors provided by taskmda-team orchestrator.
    const opts = options || {};
    let bound = false;

    function bindDom() {
      // DOM bindings are attached once; module remains idempotent across repeated init calls.
      if (bound) return;
      bound = true;

      document.addEventListener('click', (event) => {
        const target = event.target;
        if (opts.isProjectEditorEmojiPickerOpen?.()) {
          const projectPanel = document.getElementById('project-editor-emoji-panel');
          const anchorId = String(opts.getProjectEditorEmojiAnchorId?.() || '');
          const anchor = anchorId ? document.getElementById(anchorId) : null;
          if (!projectPanel?.contains(target) && !anchor?.contains(target)) {
            opts.toggleProjectEditorEmojiPicker?.(null, null, false);
          }
        }
        if (!opts.isEmojiPickerOpen?.()) return;
        const panel = document.getElementById('emoji-picker-panel');
        const trigger = document.getElementById('btn-toggle-emoji-picker');
        if (panel?.contains(target) || trigger?.contains(target)) return;
        opts.toggleEmojiPicker?.(false);
      });

      document.addEventListener('click', (event) => {
        if (!opts.isProjectMessageFilesPanelOpen?.()) return;
        const target = event.target;
        const panel = document.getElementById('message-files-panel');
        const trigger = document.getElementById('btn-toggle-message-files');
        const composer = document.getElementById('project-discussion-composer');
        if (panel?.contains(target) || trigger?.contains(target) || composer?.contains(target)) return;
        opts.toggleProjectMessageFilesPanel?.(false);
      });

      document.addEventListener('click', (event) => {
        const button = event.target?.closest?.('#project-editor-emoji-panel [data-emoji]');
        const targetId = String(opts.getProjectEditorEmojiTarget?.() || '');
        if (!button || !targetId) return;
        const editor = document.getElementById(targetId);
        if (!editor) return;
        const quill = window.Quill?.find(editor);
        if (quill) {
          const { index } = quill.getSelection(true);
          quill.insertText(index, button.dataset.emoji, 'user');
          quill.setSelection(index + button.dataset.emoji.length, 0, 'user');
        } else {
          editor.focus();
          document.execCommand('insertText', false, button.dataset.emoji || '');
        }
        opts.toggleProjectEditorEmojiPicker?.(null, null, false);
      });

      document.addEventListener('click', (event) => {
        const target = event.target;
        const activeImage = opts.getActiveProjectEditorImage?.();
        const activeEditorId = String(opts.getActiveProjectEditorId?.() || '');
        if (!activeImage || !activeEditorId) return;
        const editor = document.getElementById(activeEditorId);
        if (!editor) {
          opts.clearProjectEditorImageSelection?.();
          return;
        }
        const overlay = editor.querySelector('.project-editor-image-overlay');
        if (editor.contains(target) || overlay?.contains(target)) return;
        opts.clearProjectEditorImageSelection?.();
      });

      window.addEventListener('resize', () => {
        const activeImage = opts.getActiveProjectEditorImage?.();
        const activeEditorId = String(opts.getActiveProjectEditorId?.() || '');
        if (!activeImage || !activeEditorId) return;
        const editor = document.getElementById(activeEditorId);
        if (!editor || !editor.contains(activeImage)) {
          opts.clearProjectEditorImageSelection?.();
          return;
        }
        opts.updateProjectEditorImageOverlayPosition?.(editor);
      });
    }

    return {
      bindDom
    };
  }

  global.TaskMDAProjectOutsideClickUI = {
    createModule
  };
}(window));

/* --- taskmda-project-chat-filters-ui.js --- */
(function initTaskMdaProjectChatFiltersUiModule(global) {
  // Module role: UI/domain boundary for TaskMdaProjectChatFiltersUiModule.
  'use strict';

  function createModule(options) {
    // Injected dependencies: callbacks/state accessors provided by taskmda-team orchestrator.
    const opts = options || {};
    let bound = false;

    function renderCurrentMessages() {
      opts.renderMessages?.(opts.getCurrentProjectMessages?.() || []);
    }

    function bindDom() {
      // DOM bindings are attached once; module remains idempotent across repeated init calls.
      if (bound) return;
      bound = true;

      document.getElementById('chat-search-input')?.addEventListener('input', () => {
        const value = String(document.getElementById('chat-search-input')?.value || '');
        opts.setMessageFilters?.({
          query: value
        });
        renderCurrentMessages();
      });

      document.getElementById('chat-filter-mine')?.addEventListener('change', () => {
        const onlyMine = !!document.getElementById('chat-filter-mine')?.checked;
        opts.setMessageFilters?.({
          onlyMine
        });
        renderCurrentMessages();
      });
    }

    return {
      bindDom
    };
  }

  global.TaskMDAProjectChatFiltersUI = {
    createModule
  };
}(window));

/* --- taskmda-file-inputs-ui.js --- */
(function initTaskMdaFileInputsUiModule(global) {
  // Module role: UI/domain boundary for TaskMdaFileInputsUiModule.
  'use strict';

  function createModule(options) {
    // Injected dependencies: callbacks/state accessors provided by taskmda-team orchestrator.
    const opts = options || {};
    let bound = false;

    function assignFilesToInput(input, files) {
      if (!input || !files) return;
      const dt = new DataTransfer();
      Array.from(files || []).forEach((file) => {
        if (file) dt.items.add(file);
      });
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function initFileDropInputs() {
      const inputs = Array.from(document.querySelectorAll('.js-file-drop-input'));
      inputs.forEach((input) => {
        if (input.dataset.dropBound) return;
        const decorateDropHost = input.dataset.dropDecor !== 'false';
        const customHostSelector = String(input.dataset.dropHost || '').trim();
        const host = (customHostSelector && input.closest(customHostSelector))
          || input.closest('.space-y-1')
          || input.parentElement;
        if (!host) return;
        if (decorateDropHost) {
          host.classList.add('file-drop-host');
          const title = document.createElement('div');
          title.className = 'file-drop-title';
          title.innerHTML = '<span class="material-symbols-outlined">upload_file</span><span>Zone de dépôt</span>';
          host.insertBefore(title, input);
          const hint = document.createElement('p');
          hint.className = 'file-drop-hint';
          hint.textContent = input.dataset.dropLabel || 'Glissez-déposez des fichiers ici ou cliquez pour sélectionner.';
          host.appendChild(hint);
        }

        const toggleHover = (on) => host.classList.toggle('is-drag-over', !!on);
        ['dragenter', 'dragover'].forEach((evtName) => {
          host.addEventListener(evtName, (event) => {
            event.preventDefault();
            event.stopPropagation();
            toggleHover(true);
          });
        });
        ['dragleave', 'dragend', 'drop'].forEach((evtName) => {
          host.addEventListener(evtName, (event) => {
            event.preventDefault();
            event.stopPropagation();
            toggleHover(false);
          });
        });
        host.addEventListener('drop', (event) => {
          const files = Array.from(event.dataTransfer?.files || []);
          if (!files.length) return;
          assignFilesToInput(input, files);
          opts.showToast?.(String(files.length) + ' fichier(s) ajouté(s)');
        });
        input.dataset.dropBound = '1';
      });
    }

    function bindDom() {
      // DOM bindings are attached once; module remains idempotent across repeated init calls.
      if (bound) return;
      bound = true;

      document.getElementById('message-files')?.addEventListener('change', () => {
        const input = document.getElementById('message-files');
        const list = document.getElementById('message-files-list');
        if (!input || !list) return;
        const files = Array.from(input.files || []);
        if (files.length === 0) {
          list.textContent = 'Aucun fichier sélectionné';
          return;
        }
        list.textContent = files.map((file) => String(file.name || '') + ' (' + opts.formatFileSize?.(file.size) + ')').join(' • ');
      });

      document.getElementById('global-message-files')?.addEventListener('change', () => {
        const input = document.getElementById('global-message-files');
        const list = document.getElementById('global-message-files-list');
        if (!input || !list) return;
        const files = Array.from(input.files || []);
        if (files.length === 0) {
          list.textContent = 'Aucun fichier sélectionné';
          return;
        }
        list.textContent = files.map((file) => String(file.name || '') + ' (' + opts.formatFileSize?.(file.size) + ')').join(' • ');
      });

      initFileDropInputs();
    }

    return {
      bindDom
    };
  }

  global.TaskMDAFileInputsUI = {
    createModule
  };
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
      return Boolean(getSharedFolderHandle() && global.TaskMDADocumentStorage?.isAvailable?.());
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
      optimizeMessageAttachment,
      renameFileExtension,
      buildInlineMessageImageHtml,
      insertImageFilesIntoDiscussionInput
    };
  }

  global.TaskMDAAttachmentsUI = {
    createModule
  };
}(window));

/* --- taskmda-discussion-input-ui.js --- */
(function initTaskMdaDiscussionInputUiModule(global) {
  // Module role: UI/domain boundary for TaskMdaDiscussionInputUiModule.
  'use strict';

  function createModule(options) {
    // Injected dependencies: callbacks/state accessors provided by taskmda-team orchestrator.
    // Shared discussion input helpers (contenteditable + textarea):
    // extracted to reduce orchestrator size and centralize cursor logic.
    const opts = options || {};

    function insertTextAtCursor(input, text) {
      if (!input) return;
      if (input.isContentEditable) {
        input.focus();
        const selection = window.getSelection();
        if (selection && selection.rangeCount > 0) {
          const range = selection.getRangeAt(0);
          range.deleteContents();
          const node = document.createTextNode(String(text || ''));
          range.insertNode(node);
          range.setStartAfter(node);
          range.setEndAfter(node);
          selection.removeAllRanges();
          selection.addRange(range);
        } else {
          input.appendChild(document.createTextNode(String(text || '')));
        }
        input.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
      const start = typeof input.selectionStart === 'number' ? input.selectionStart : input.value.length;
      const end = typeof input.selectionEnd === 'number' ? input.selectionEnd : input.value.length;
      const before = input.value.slice(0, start);
      const after = input.value.slice(end);
      input.value = before + text + after;
      const nextPos = start + String(text || '').length;
      input.selectionStart = nextPos;
      input.selectionEnd = nextPos;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
    }

    function setDiscussionInputPlaceholder(input, text) {
      if (!input) return;
      const value = String(text || '').trim();
      if (input.isContentEditable) {
        input.setAttribute('data-placeholder', value || 'Taper un message...');
      } else {
        input.placeholder = value || 'Taper un message...';
      }
    }

    function getDiscussionInputPlainText(input) {
      if (!input) return '';
      if (input.isContentEditable) {
        return String(input.textContent || '').replace(/\u00a0/g, ' ').trim();
      }
      return String(input.value || '').trim();
    }

    function getDiscussionInputHtml(input) {
      if (!input) return '';
      const raw = input.isContentEditable
        ? String(input.innerHTML || '')
        : opts.plainTextToRichHtml?.(String(input.value || ''));
      return opts.sanitizeProjectDescriptionHtml?.(raw || '') || '';
    }

    function clearDiscussionInput(input) {
      if (!input) return;
      if (input.isContentEditable) {
        input.innerHTML = '';
      } else {
        input.value = '';
      }
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }

    return {
      insertTextAtCursor,
      setDiscussionInputPlaceholder,
      getDiscussionInputPlainText,
      getDiscussionInputHtml,
      clearDiscussionInput
    };
  }

  global.TaskMDADiscussionInputUI = {
    createModule
  };
}(window));
