/* TaskMDA Doc Bundle (manual, no-build) */
/* Consolidates taskmda-doc-* modules */

/* --- taskmda-doc-storage-binding.js --- */
(function initTaskMdaDocStorageBindingModule(global) {
  'use strict';

  function createModule(options) {
    const opts = options || {};
    const state = opts.state || {};

    function getSharedFolderHandle() {
      return typeof state.getSharedFolderHandle === 'function' ? state.getSharedFolderHandle() : null;
    }

    const { getCurrentProjectId } = global.TaskMDACoreUtils.createStateAccessors(state);

    function canUseSharedFilesystemDocumentStorage() {
      return Boolean(getSharedFolderHandle());
    }

    function renderThumbnailDataUrlFromCanvas(canvas, mimeType = 'image/jpeg', quality = 0.82) {
      try {
        const dataUrl = canvas.toDataURL(mimeType, quality);
        return String(dataUrl || '');
      } catch (_) {
        try {
          return String(canvas.toDataURL('image/png') || '');
        } catch (_) {
          return '';
        }
      }
    }

    function drawContainThumbnail(sourceWidth, sourceHeight, drawFn) {
      const maxWidth = 220;
      const maxHeight = 160;
      const width = Number(sourceWidth || 0);
      const height = Number(sourceHeight || 0);
      if (!(width > 0) || !(height > 0)) return '';
      const scale = Math.min(maxWidth / width, maxHeight / height, 1);
      const targetWidth = Math.max(1, Math.round(width * scale));
      const targetHeight = Math.max(1, Math.round(height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return '';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetWidth, targetHeight);
      drawFn(ctx, targetWidth, targetHeight);
      return renderThumbnailDataUrlFromCanvas(canvas);
    }

    async function createDocumentThumbnailDataUrl(fileLike) {
      const file = fileLike;
      if (!file) return '';
      const type = String(file.type || '').toLowerCase().trim();
      try {
        if (type.startsWith('image/')) {
          const img = new Image();
          img.src = URL.createObjectURL(file);
          try {
            await img.decode();
            return drawContainThumbnail(img.naturalWidth || img.width, img.naturalHeight || img.height, (ctx, targetWidth, targetHeight) => {
              ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
            });
          } finally {
            URL.revokeObjectURL(img.src);
          }
        }
        if (type === 'application/pdf') {
          await global.loadLibrary('pdf');
          const pdfjs = global.pdfjsLib;
          const rawBytes = new Uint8Array(await file.arrayBuffer());
          if (!rawBytes.length) return '';
          const loadingTask = pdfjs.getDocument({ data: rawBytes, isEvalSupported: false });
          const pdfDoc = await loadingTask.promise;
          const firstPage = await pdfDoc.getPage(1);
          const viewport = firstPage.getViewport({ scale: 1 });
          const baseWidth = Number(viewport.width || 0);
          const baseHeight = Number(viewport.height || 0);
          if (!(baseWidth > 0) || !(baseHeight > 0)) return '';
          const maxWidth = 220;
          const scale = Math.min(maxWidth / baseWidth, 1);
          const targetViewport = firstPage.getViewport({ scale });
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.floor(targetViewport.width));
          canvas.height = Math.max(1, Math.floor(targetViewport.height));
          const ctx = canvas.getContext('2d');
          if (!ctx) return '';
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await firstPage.render({ canvasContext: ctx, viewport: targetViewport }).promise;
          return renderThumbnailDataUrlFromCanvas(canvas);
        }
      } catch (error) {
        console.info('Document thumbnail skipped:', error);
      }
      return '';
    }

    async function resolveDocumentDataForRuntime(doc) {
      if (String(doc?.data || '').trim()) return String(doc.data || '');
      if (String(doc?.storageMode || '').trim() === 'linked-file') {
        if (typeof opts.resolveLinkedDocumentDataForRuntime !== 'function') return '';
        try {
          const linkedData = await opts.resolveLinkedDocumentDataForRuntime(doc);
          return String(linkedData || '');
        } catch (error) {
          console.warn('Unable to load linked document data:', error);
          return '';
        }
      }
      if (!canUseSharedFilesystemDocumentStorage()) return '';
      if (String(doc?.storageMode || '').trim() !== 'fs') return '';
      const storagePath = String(doc?.storagePath || '').trim();
      if (!storagePath) return '';
      try {
        const dataUrl = await global.TaskMDADocumentStorage.readDataUrl(
          getSharedFolderHandle(),
          storagePath,
          String(doc?.type || 'application/octet-stream')
        );
        return String(dataUrl || '');
      } catch (error) {
        console.warn('Unable to load document from shared filesystem:', error);
        return '';
      }
    }

    async function hydrateDocumentDataForRuntime(doc) {
      if (!doc || typeof doc !== 'object') return doc;
      if (String(doc.data || '').trim()) return doc;
      const resolvedData = await resolveDocumentDataForRuntime(doc);
      if (!resolvedData) return doc;
      return { ...doc, data: resolvedData };
    }

    /** Rangement d'un fichier, lu dans son chemin : `documents/<rubrique>/<portée>/<projet>/…`. */
    function readStoragePath(storagePath) {
      const parts = String(storagePath || '').replace(/\\/g, '/').split('/').filter(Boolean);
      const [, rubric, scope, projectId] = parts.slice(parts.indexOf('documents'));
      return { rubric, scope, projectId };
    }

    async function maybeRelocateStoredDocumentByTheme(doc, nextTheme, context) {
      const safeContext = context && typeof context === 'object' ? context : {};
      const currentTheme = String(doc?.theme || '').trim() || 'General';
      const targetTheme = String(nextTheme || '').trim() || 'General';
      if (!canUseSharedFilesystemDocumentStorage()) return {};
      if (String(doc?.storageMode || '').trim() !== 'fs') return {};
      const oldStoragePath = String(doc?.storagePath || '').trim();
      if (!oldStoragePath) return {};
      const currentScope = readStoragePath(oldStoragePath).scope || 'project';
      const currentProjectId = readStoragePath(oldStoragePath).projectId || 'global';
      const targetScope = String(safeContext.scope || '').trim() || currentScope || 'project';
      const targetProjectId = String(safeContext.projectId || '').trim() || currentProjectId || 'global';
      const normalizeSearch = opts.normalizeSearch || ((value) => String(value || '').toLowerCase());
      const keepSameTheme = normalizeSearch(currentTheme) === normalizeSearch(targetTheme);
      const keepSameScope = normalizeSearch(currentScope) === normalizeSearch(targetScope);
      const keepSameProject = normalizeSearch(currentProjectId) === normalizeSearch(targetProjectId);
      const force = safeContext.force === true;
      if (keepSameTheme && keepSameScope && keepSameProject && !force) return {};
      const dataUrl = await resolveDocumentDataForRuntime(doc);
      if (!String(dataUrl || '').trim()) return {};
      const rubric = String(safeContext.rubric || '').trim() || readStoragePath(oldStoragePath).rubric || 'document-upload';
      try {
        const fsMeta = await global.TaskMDADocumentStorage.writeDataUrl(getSharedFolderHandle(), dataUrl, {
          rubric,
          scope: targetScope,
          projectId: targetProjectId,
          theme: targetTheme,
          fileName: String(doc?.name || 'document.bin')
        });
        return {
          storageMode: fsMeta.storageMode || 'fs',
          storageProvider: fsMeta.storageProvider || 'shared-folder',
          storagePath: fsMeta.storagePath || oldStoragePath,
          storedAt: Number(fsMeta.storedAt || Date.now()) || Date.now(),
          data: ''
        };
      } catch (error) {
        console.warn('Unable to relocate stored document for theme change:', error);
        return {};
      }
    }

    async function readDocumentFilesFromInput(inputId, options) {
      const input = document.getElementById(String(inputId || ''));
      return storeDocumentFiles(Array.from(input?.files || []), options);
    }

    /** Range des fichiers dans le dossier partagé ; renvoie les documents à enregistrer. */
    async function storeDocumentFiles(files, options) {
      if (!files.length) return [];
      const safeOptions = options && typeof options === 'object' ? options : {};
      const useFsStorage = canUseSharedFilesystemDocumentStorage();
      if (!useFsStorage) {
        opts.showToast('Reliez d’abord le dossier partagé dans Réglages : c’est là que les fichiers sont rangés');
        return [];
      }
      const fileScope = String(safeOptions.scope || 'project').trim() || 'project';
      const fileProjectId = String(safeOptions.projectId || getCurrentProjectId() || 'global').trim() || 'global';
      const fileTheme = String(safeOptions.theme || 'General').trim() || 'General';
      const fileRubric = String(safeOptions.rubric || 'document-upload').trim() || 'document-upload';
      const docs = [];
      for (const file of files) {
        let fsMeta;
        try {
          fsMeta = await global.TaskMDADocumentStorage.writeFile(getSharedFolderHandle(), file, {
            rubric: fileRubric,
            scope: fileScope,
            projectId: fileProjectId,
            theme: fileTheme
          });
        } catch (error) {
          if (error.name !== 'FileRefusedError') throw error;
          await global.TaskMDAUI.tell('Fichier non ajouté', error.message);
          continue;
        }
        docs.push({
          docId: opts.uuidv4(),
          name: file.name,
          type: file.type || 'application/octet-stream',
          size: file.size,
          uploadedAt: Date.now(),
          data: '',
          thumbnailDataUrl: await createDocumentThumbnailDataUrl(file),
          storageMode: fsMeta.storageMode,
          storageProvider: fsMeta.storageProvider,
          storagePath: fsMeta.storagePath,
          storedAt: fsMeta.storedAt
        });
      }
      return docs;
    }

    /** Document désigné par une référence, avec son contenu ; `null` s'il n'existe plus. */
    async function resolveDocument({ sourceType, id, projectId, docId, taskId, attachmentIndex }) {
      if (sourceType === 'standalone') {
        const row = await opts.documentsApi.get({ id });
        return row ? hydrateDocumentDataForRuntime(row) : null;
      }
      const projectState = await opts.getProjectState(projectId, { ignoreAccessCheck: true });
      const found = sourceType === 'project-doc'
        ? [...(projectState?.documents || []), ...(projectState?.removedDocuments || [])].find((item) => item.docId === docId)
        : projectState?.tasks?.find((item) => item.taskId === taskId)?.attachments?.[attachmentIndex];
      if (!projectState?.project || !found) return null;
      return hydrateDocumentDataForRuntime({ ...found, sourceProjectName: projectState.project.name });
    }

    return {
      canUseSharedFilesystemDocumentStorage,
      hydrateDocumentDataForRuntime,
      readStoragePath,
      maybeRelocateStoredDocumentByTheme,
      readDocumentFilesFromInput,
      storeDocumentFiles,
      resolveDocument
    };
  }

  global.TaskMDADocStorageBinding = { createModule };
})(window);


/* --- taskmda-doc-preview-modal-ui.js --- */
(function initTaskMdaDocPreviewModalUiModule(global) {
  'use strict';

  function createModule(options) {
    const opts = options || {};

    function parseDocumentPreviewRef(refEncoded) {
      try {
        if (!refEncoded) return null;
        return JSON.parse(decodeURIComponent(refEncoded));
      } catch {
        return null;
      }
    }

    function formatDocumentStoragePathForDisplay(doc) {
      const safeDoc = doc && typeof doc === 'object' ? doc : {};
      const path = String(safeDoc.storagePath || '').trim();
      if (path) return path;
      if (String(safeDoc.storageMode || '').trim() === 'fs') return 'Stockage disque (chemin non disponible)';
      return 'Stockage local (IndexedDB)';
    }

    async function renderPreviewContent(contentEl, payload) {
      if (!contentEl) return;
      const safePayload = payload && typeof payload === 'object' ? payload : {};
      const data = String(safePayload.data || '');
      const type = String(safePayload.type || '');
      const name = String(safePayload.name || 'document');
      contentEl.innerHTML = '';
      const tell = (text) => { contentEl.innerHTML = `<p class="text-sm text-slate-500">${text}</p>`; };

      if (!data) {
        tell('Aucun contenu disponible pour ce document.');
        return;
      }

      if (type.startsWith('image/')) {
        const safeSrc = opts.sanitizeUrlForDom(data, ['image/']);
        if (!safeSrc) {
          tell('Prévisualisation bloquée (source non sure).');
          return;
        }
        const img = document.createElement('img');
        img.src = safeSrc;
        img.alt = name || 'image';
        img.className = 'max-w-full h-auto rounded-lg mx-auto';
        contentEl.appendChild(img);
        return;
      }

      if (type.includes('pdf') || name.toLowerCase().endsWith('.pdf')) {
        const rendered = await opts.renderPdfPreviewInModal?.(contentEl, data, name);
        if (rendered) return;
        const safeSrc = opts.sanitizeUrlForDom(data, ['application/pdf']);
        if (!safeSrc) {
          tell('Prévisualisation PDF indisponible pour ce document.');
          return;
        }
        const frame = document.createElement('iframe');
        frame.src = safeSrc;
        frame.className = 'w-full rounded-lg border border-slate-200';
        frame.title = name || 'PDF';
        contentEl.appendChild(frame);
        return;
      }

      if (type.startsWith('text/') && !type.startsWith('text/html')) {
        const text = document.createElement('pre');
        text.className = 'item-sheet-preview-text';
        text.textContent = opts.readText(data);
        contentEl.appendChild(text);
        return;
      }

      if (type.startsWith('text/html')) {
        const safeSrc = opts.sanitizeUrlForDom(data, ['text/'], { allowHttp: false });
        if (!safeSrc) {
          tell('Prévisualisation bloquée (source non sure).');
          return;
        }
        const frame = document.createElement('iframe');
        frame.src = safeSrc;
        frame.className = 'w-full rounded-lg border border-slate-200 bg-white';
        frame.title = name || 'Texte';
        contentEl.appendChild(frame);
        return;
      }

      tell('Prévisualisation non disponible. Utilisez Télécharger.');
    }

    return {
      parseDocumentPreviewRef,
      formatDocumentStoragePathForDisplay,
      renderPreviewContent
    };
  }

  global.TaskMDADocPreviewModalUI = { createModule };
})(window);
