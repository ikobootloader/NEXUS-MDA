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

    const getCurrentProjectId = (global.TaskMDACoreUtils && typeof global.TaskMDACoreUtils.createStateAccessors === 'function')
      ? global.TaskMDACoreUtils.createStateAccessors(state).getCurrentProjectId
      : () => (typeof state.getCurrentProjectId === 'function' ? state.getCurrentProjectId() : null);

    function canUseSharedFilesystemDocumentStorage() {
      return Boolean(getSharedFolderHandle() && global.TaskMDADocumentStorage?.isAvailable?.());
    }

    const DOCUMENT_UPLOAD_POLICY = Object.freeze({
      // Requirement: no size limit at import time.
      enforceSizeLimit: false
    });

    function normalizeDocumentUploadFile(file) {
      if (!file) return null;
      return {
        name: String(file.name || '').trim() || `document-${Date.now()}.bin`,
        type: String(file.type || 'application/octet-stream').trim() || 'application/octet-stream',
        size: Number(file.size || 0) || 0,
        raw: file
      };
    }

    function readFileAsDataUrl(file) {
      return new Promise((resolve, reject) => {
        try {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(reader.error || new Error('file-read-error'));
          reader.readAsDataURL(file);
        } catch (error) {
          reject(error);
        }
      });
    }

    function readFileAsUint8Array(file) {
      return new Promise((resolve, reject) => {
        try {
          const reader = new FileReader();
          reader.onload = () => {
            const buffer = reader.result;
            if (buffer instanceof ArrayBuffer) {
              resolve(new Uint8Array(buffer));
              return;
            }
            resolve(new Uint8Array());
          };
          reader.onerror = () => reject(reader.error || new Error('file-read-error'));
          reader.readAsArrayBuffer(file);
        } catch (error) {
          reject(error);
        }
      });
    }

    function loadImageFromDataUrl(dataUrl) {
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('image-load-error'));
        img.src = String(dataUrl || '');
      });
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
          const imageDataUrl = await readFileAsDataUrl(file);
          if (!imageDataUrl) return '';
          const img = await loadImageFromDataUrl(imageDataUrl);
          return drawContainThumbnail(img.naturalWidth || img.width, img.naturalHeight || img.height, (ctx, targetWidth, targetHeight) => {
            ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
          });
        }
        if (type === 'application/pdf') {
          const pdfjs = global.pdfjsLib;
          if (!pdfjs || typeof pdfjs.getDocument !== 'function') return '';
          const rawBytes = await readFileAsUint8Array(file);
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

    function inferStorageRubricFromPath(storagePath, fallback) {
      const normalized = String(storagePath || '').replace(/\\/g, '/');
      const parts = normalized.split('/').filter(Boolean);
      const idx = parts.findIndex((part) => part === 'documents');
      const rubric = idx >= 0 ? String(parts[idx + 1] || '').trim() : '';
      return rubric || String(fallback || 'document-upload');
    }

    function inferStorageScopeFromPath(storagePath, fallback) {
      const normalized = String(storagePath || '').replace(/\\/g, '/');
      const parts = normalized.split('/').filter(Boolean);
      const idx = parts.findIndex((part) => part === 'documents');
      const scope = idx >= 0 ? String(parts[idx + 2] || '').trim() : '';
      return scope || String(fallback || 'project');
    }

    function inferStorageProjectFromPath(storagePath, fallback) {
      const normalized = String(storagePath || '').replace(/\\/g, '/');
      const parts = normalized.split('/').filter(Boolean);
      const idx = parts.findIndex((part) => part === 'documents');
      const projectId = idx >= 0 ? String(parts[idx + 3] || '').trim() : '';
      return projectId || String(fallback || 'global');
    }

    async function maybeRelocateStoredDocumentByTheme(doc, nextTheme, context) {
      const safeContext = context && typeof context === 'object' ? context : {};
      const currentTheme = String(doc?.theme || '').trim() || 'General';
      const targetTheme = String(nextTheme || '').trim() || 'General';
      if (!canUseSharedFilesystemDocumentStorage()) return {};
      if (String(doc?.storageMode || '').trim() !== 'fs') return {};
      const oldStoragePath = String(doc?.storagePath || '').trim();
      if (!oldStoragePath) return {};
      const currentScope = inferStorageScopeFromPath(oldStoragePath, 'project');
      const currentProjectId = inferStorageProjectFromPath(oldStoragePath, 'global');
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
      const rubric = String(safeContext.rubric || '').trim() || inferStorageRubricFromPath(oldStoragePath, 'document-upload');
      try {
        const fsMeta = await global.TaskMDADocumentStorage.writeDataUrl(getSharedFolderHandle(), dataUrl, {
          rubric,
          scope: targetScope,
          projectId: targetProjectId,
          theme: targetTheme,
          fileName: String(doc?.name || 'document.bin')
        });
        try {
          await global.TaskMDADocumentStorage.removeFile(getSharedFolderHandle(), oldStoragePath);
        } catch (_) {}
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
        opts.showToast?.('Versement indisponible: liez un dossier partagé pour stocker les documents (sans base64 en base).');
        return [];
      }
      const fileScope = String(safeOptions.scope || 'project').trim() || 'project';
      const fileProjectId = String(safeOptions.projectId || getCurrentProjectId() || 'global').trim() || 'global';
      const fileTheme = String(safeOptions.theme || 'General').trim() || 'General';
      const fileRubric = String(safeOptions.rubric || 'document-upload').trim() || 'document-upload';
      const docs = [];
      for (const file of files) {
        const normalized = normalizeDocumentUploadFile(file);
        if (!normalized) continue;
        const baseDoc = {
          docId: opts.uuidv4?.() || String(Date.now()),
          name: normalized.name,
          type: normalized.type,
          size: normalized.size,
          uploadedAt: Date.now()
        };
        if (DOCUMENT_UPLOAD_POLICY.enforceSizeLimit) {
          // Intentionally unused for now (no import size cap).
        }
        let fsMeta;
        try {
          fsMeta = await global.TaskMDADocumentStorage.writeFile(getSharedFolderHandle(), normalized.raw, {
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
        const thumbnailDataUrl = await createDocumentThumbnailDataUrl(normalized.raw);
        docs.push({
          ...baseDoc,
          data: '',
          thumbnailDataUrl,
          storageMode: fsMeta.storageMode,
          storageProvider: fsMeta.storageProvider,
          storagePath: fsMeta.storagePath,
          storedAt: fsMeta.storedAt
        });
      }
      return docs;
    }

    async function resolveDocumentPreviewContext(ref) {
      const safeRef = ref && typeof ref === 'object' ? ref : {};
      const sourceType = String(safeRef.sourceType || '').trim();
      if (sourceType === 'standalone' && safeRef.id) {
        const row = await opts.documentsApi.get({ id: safeRef.id });
        if (!row) return null;
        const hydrated = await hydrateDocumentDataForRuntime(row);
        return {
          ...safeRef,
          sourceType: 'standalone',
          docRef: String(safeRef.id || ''),
          doc: hydrated,
          canEdit: true
        };
      }
      if (sourceType === 'project-doc' && safeRef.projectId && safeRef.docId) {
        const stateSnapshot = await opts.getProjectState?.(safeRef.projectId, { ignoreAccessCheck: true });
        const doc = [...(stateSnapshot?.documents || []), ...(stateSnapshot?.removedDocuments || [])]
          .find((item) => String(item.docId || '') === String(safeRef.docId || ''));
        if (!stateSnapshot?.project || !doc) return null;
        const hydrated = await hydrateDocumentDataForRuntime({
          ...doc,
          sourceProjectName: stateSnapshot.project.name
        });
        return {
          ...safeRef,
          sourceType: 'project-doc',
          docRef: `${safeRef.projectId}:project-doc:${doc.docId}`,
          doc: hydrated,
          canEdit: !doc.removedAt && opts.canManageProjectDocument(doc, stateSnapshot)
        };
      }
      if ((sourceType === 'project' || sourceType === 'task-attachment') && safeRef.projectId && safeRef.taskId && Number.isFinite(Number(safeRef.attachmentIndex))) {
        const stateSnapshot = await opts.getProjectState?.(safeRef.projectId, { ignoreAccessCheck: true });
        const task = (stateSnapshot?.tasks || []).find((item) => String(item.taskId || '') === String(safeRef.taskId || ''));
        const idx = Number(safeRef.attachmentIndex);
        const attachment = task?.attachments?.[idx];
        if (!stateSnapshot?.project || !task || !attachment) return null;
        const hydrated = await hydrateDocumentDataForRuntime({
          ...attachment,
          sourceProjectName: stateSnapshot.project.name,
          sharingMode: opts.normalizeSharingMode?.(stateSnapshot.project.sharingMode, 'shared') || 'shared'
        });
        return {
          ...safeRef,
          sourceType: 'task-attachment',
          docRef: `${safeRef.projectId}:${task.taskId}:${idx}`,
          doc: hydrated,
          canEdit: !!opts.canEditTaskInProject?.(task, stateSnapshot)
        };
      }
      return null;
    }

    return {
      canUseSharedFilesystemDocumentStorage,
      resolveDocumentDataForRuntime,
      hydrateDocumentDataForRuntime,
      inferStorageRubricFromPath,
      inferStorageScopeFromPath,
      inferStorageProjectFromPath,
      maybeRelocateStoredDocumentByTheme,
      readDocumentFilesFromInput,
      storeDocumentFiles,
      resolveDocumentPreviewContext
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

      if (!data) {
        const p = document.createElement('p');
        p.className = 'text-sm text-slate-500';
        p.textContent = 'Aucun contenu disponible pour ce document.';
        contentEl.appendChild(p);
        return;
      }

      if (type.startsWith('image/')) {
        const safeSrc = opts.sanitizeUrlForDom?.(data, {
          allowHttp: true,
          allowBlob: true,
          allowData: true,
          allowDataMimePrefixes: ['image/']
        }) || '';
        if (!safeSrc) {
          const p = document.createElement('p');
          p.className = 'text-sm text-slate-500';
          p.textContent = 'Prévisualisation bloquée (source non sure).';
          contentEl.appendChild(p);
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
        const safeSrc = opts.sanitizeUrlForDom?.(data, {
          allowHttp: true,
          allowBlob: true,
          allowData: true,
          allowDataMimePrefixes: ['application/pdf']
        }) || '';
        if (!safeSrc) {
          const p = document.createElement('p');
          p.className = 'text-sm text-slate-500';
          p.textContent = 'Prévisualisation PDF indisponible pour ce document.';
          contentEl.appendChild(p);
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
        const safeSrc = opts.sanitizeUrlForDom?.(data, {
          allowHttp: false,
          allowBlob: true,
          allowData: true,
          allowDataMimePrefixes: ['text/']
        }) || '';
        if (!safeSrc) {
          const p = document.createElement('p');
          p.className = 'text-sm text-slate-500';
          p.textContent = 'Prévisualisation bloquée (source non sure).';
          contentEl.appendChild(p);
          return;
        }
        const frame = document.createElement('iframe');
        frame.src = safeSrc;
        frame.className = 'w-full rounded-lg border border-slate-200 bg-white';
        frame.title = name || 'Texte';
        contentEl.appendChild(frame);
        return;
      }

      const p = document.createElement('p');
      p.className = 'text-sm text-slate-500';
      p.textContent = 'Prévisualisation non disponible. Utilisez Télécharger.';
      contentEl.appendChild(p);
    }

    return {
      parseDocumentPreviewRef,
      formatDocumentStoragePathForDisplay,
      renderPreviewContent
    };
  }

  global.TaskMDADocPreviewModalUI = { createModule };
})(window);
