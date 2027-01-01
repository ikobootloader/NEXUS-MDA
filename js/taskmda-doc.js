/* TaskMDA Doc Bundle (manual, no-build) */
/* Consolidates taskmda-doc-* modules */

/* --- taskmda-doc-storage-binding.js --- */
(function initTaskMdaDocStorageBindingModule(global) {
  'use strict';

  const THUMBNAIL = { width: 220, height: 160 };

  function createModule(opts) {
    const { getSharedFolderHandle, getCurrentProjectId } = opts.state;
    const canUseSharedFilesystemDocumentStorage = () => Boolean(getSharedFolderHandle());

    /** `draw(canvas, context)` peint une image de `width` sur `height`, réduite à la taille d'une vignette. */
    async function drawThumbnail(width, height, maxHeight, draw) {
      if (!(width > 0) || !(height > 0)) return '';
      const scale = Math.min(THUMBNAIL.width / width, maxHeight / height, 1);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext('2d');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      await draw(canvas, context, scale);
      return canvas.toDataURL('image/jpeg', 0.82);
    }

    async function drawImageThumbnail(file) {
      const image = new Image();
      image.src = URL.createObjectURL(file);
      try {
        await image.decode();
        return await drawThumbnail(image.naturalWidth, image.naturalHeight, THUMBNAIL.height, (canvas, context) => context.drawImage(image, 0, 0, canvas.width, canvas.height));
      } finally {
        URL.revokeObjectURL(image.src);
      }
    }

    async function drawPdfThumbnail(file) {
      await global.loadLibrary('pdf');
      const pdf = await global.pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
      try {
        const page = await pdf.getPage(1);
        const { width, height } = page.getViewport({ scale: 1 });
        return await drawThumbnail(width, height, Infinity, (canvas, context, scale) => page.render({ canvas, viewport: page.getViewport({ scale }) }).promise);
      } finally {
        void pdf.loadingTask.destroy();
      }
    }

    /** Vignette d'une image ou d'un PDF ; vide pour un autre fichier, ou s'il est illisible. */
    async function createDocumentThumbnailDataUrl(file) {
      const type = file.type.toLowerCase();
      try {
        if (type.startsWith('image/')) return await drawImageThumbnail(file);
        if (type === 'application/pdf') return await drawPdfThumbnail(file);
      } catch (error) {
        console.info('Document thumbnail skipped:', error);
      }
      return '';
    }

    /** Contenu d'un document, lu sur ce poste ou dans le dossier partagé ; vide s'il n'est pas accessible. */
    async function readContent({ data, storageMode, storagePath, type }) {
      if (data) return data;
      try {
        if (storageMode === 'fs' && canUseSharedFilesystemDocumentStorage()) return await global.TaskMDADocumentStorage.readDataUrl(getSharedFolderHandle(), storagePath, type);
      } catch (error) {
        console.warn('Unable to load document content:', error);
      }
      return '';
    }

    /** Document avec son contenu, `data`. Un fichier lié qui ne s'ouvre pas dit pourquoi, dans `problem`. */
    async function hydrateDocumentDataForRuntime(doc) {
      if (doc.storageMode === 'linked-file') return { ...doc, ...await opts.readLinkedFile(doc) };
      const data = await readContent(doc);
      return data ? { ...doc, data } : doc;
    }

    /** Rangement d'un fichier, lu dans son chemin : `documents/<rubrique>/<portée>/<projet>/…`. */
    function readStoragePath(storagePath) {
      const parts = String(storagePath || '').replace(/\\/g, '/').split('/').filter(Boolean);
      const [, rubric, scope, projectId] = parts.slice(parts.indexOf('documents'));
      return { rubric, scope, projectId };
    }

    /** Range un fichier selon sa thématique et son projet ; renvoie son nouvel emplacement, ou `{}` s'il reste où il est. */
    async function relocateDocument(doc, { theme, scope, projectId, rubric, force = false }) {
      if (!canUseSharedFilesystemDocumentStorage() || doc.storageMode !== 'fs' || !doc.storagePath) return {};
      const place = readStoragePath(doc.storagePath);
      const isSame = (a, b, fallback) => opts.normalizeSearch(a || fallback) === opts.normalizeSearch(b || fallback);
      if (!force && isSame(doc.theme, theme, 'General') && isSame(place.scope, scope, 'project') && isSame(place.projectId, projectId, 'global')) return {};
      const content = await readContent(doc);
      if (!content) return {};
      try {
        return { ...await global.TaskMDADocumentStorage.writeDataUrl(getSharedFolderHandle(), content, { rubric, scope, projectId, theme: theme || 'General', fileName: doc.name || 'document.bin' }), data: '' };
      } catch (error) {
        console.warn('Unable to relocate stored document:', error);
        return {};
      }
    }

    /** Range des fichiers dans le dossier partagé ; renvoie les documents à enregistrer. Un fichier lié à un poste y reste. */
    async function storeDocumentFiles(files, { scope = 'project', projectId = getCurrentProjectId() || 'global', theme = 'General', rubric = 'document-upload' } = {}) {
      const linked = files.filter((file) => !(file instanceof File));
      if (linked.length === files.length) return linked;
      if (!canUseSharedFilesystemDocumentStorage()) {
        opts.showToast('Reliez d’abord le dossier partagé dans Réglages : c’est là que les fichiers sont rangés');
        return linked;
      }
      const docs = linked;
      for (const file of files.filter((item) => item instanceof File)) {
        try {
          docs.push({
            docId: opts.uuidv4(), name: file.name, type: file.type || 'application/octet-stream', size: file.size, uploadedAt: Date.now(), data: '',
            ...await global.TaskMDADocumentStorage.writeFile(getSharedFolderHandle(), file, { rubric, scope, projectId, theme }),
            thumbnailDataUrl: await createDocumentThumbnailDataUrl(file)
          });
        } catch (error) {
          if (error.name !== 'FileRefusedError') throw error;
          await global.TaskMDAUI.tell('Fichier non ajouté', error.message);
        }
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
      relocateDocument,
      storeDocumentFiles,
      createDocumentThumbnailDataUrl,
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
    let activePptxViewer = null;
    let previewRequest = 0;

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

    function hardenPreviewLinks(root) {
      root.querySelectorAll('a[href]').forEach((link) => {
        const href = String(link.getAttribute('href') || '').trim();
        if (href.startsWith('#')) return;
        let url;
        try { url = new URL(href, global.location.href); } catch { link.removeAttribute('href'); return; }
        if (!['http:', 'https:', 'mailto:'].includes(url.protocol)) {
          link.removeAttribute('href');
          return;
        }
        link.href = url.href;
        if (url.protocol === 'http:' || url.protocol === 'https:') {
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
        }
      });
    }

    async function renderEmailPreview(contentEl, bytes, request) {
      await global.loadLibrary('mail');
      if (request !== previewRequest) return;
      const mail = await global.TaskMDAFeedDigestMime.parseMail(bytes, { includeAttachments: true });
      if (request !== previewRequest) return;
      const { escapeHtml: escape, formatFileSize, formatMailDate, parseHtmlInert } = global.TaskMDACoreUtils;
      const attachments = mail.attachments || [];
      const message = parseHtmlInert(mail.html);
      message.querySelectorAll('style,script,title,iframe,form,object,embed').forEach((element) => element.remove()); // leur contenu s'afficherait comme du texte
      message.querySelectorAll('img[src^="cid:"]').forEach((image) => {
        const cid = image.getAttribute('src').slice(4).replace(/^<|>$/g, '').toLowerCase();
        const attachment = attachments.find((item) => item.contentId.replace(/^<|>$/g, '').toLowerCase() === cid && item.mimeType.toLowerCase().startsWith('image/'));
        if (attachment?.content) image.setAttribute('src', opts.encodeBytes(attachment.content, attachment.mimeType));
        else image.removeAttribute('src');
      });
      const safeHtml = opts.sanitizeHtml(message.innerHTML);
      const row = (label, value) => value ? `<div class="eml-header-row"><dt>${label}</dt><dd>${escape(value)}</dd></div>` : '';
      const attachmentRows = attachments.map((attachment, index) => `<li><button type="button" class="eml-attachment" data-eml-attachment="${index}"><span class="material-symbols-outlined" aria-hidden="true">attach_file</span><span>${escape(attachment.filename)}</span><small>${escape(formatFileSize(attachment.content?.byteLength || attachment.content?.length || 0))}</small></button></li>`).join('');
      contentEl.innerHTML = `<article class="eml-reader"><header class="eml-header"><h2>${escape(mail.title || 'Message sans objet')}</h2><dl>${row('De', mail.author)}${row('À', mail.recipients)}${row('Date', mail.date && formatMailDate(mail.date))}</dl></header><div class="eml-body markdown-content">${safeHtml || (mail.text ? `<pre>${escape(mail.text)}</pre>` : '<p>Aucun message détecté.</p>')}</div>${attachmentRows ? `<section class="eml-attachments"><h3>Pièces jointes (${attachments.length})</h3><ul>${attachmentRows}</ul></section>` : ''}</article>`;
      hardenPreviewLinks(contentEl);
      contentEl.querySelector('.eml-reader').addEventListener('click', ({ target }) => {
        const index = Number(target.closest('[data-eml-attachment]')?.dataset.emlAttachment);
        const attachment = attachments[index];
        if (attachment && Number.isInteger(index)) {
          void opts.downloadAttachment(attachment);
        }
      });
    }

    async function renderPreviewContent(contentEl, payload) {
      if (!contentEl) return;
      const request = ++previewRequest;
      activePptxViewer?.destroy();
      activePptxViewer = null;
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
        const rendered = await opts.renderPdfPreviewInModal(contentEl, data);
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
        const safeSrc = opts.sanitizeUrlForDom(data, ['text/']);
        if (!safeSrc) {
          tell('Prévisualisation bloquée (source non sure).');
          return;
        }
        const frame = document.createElement('iframe');
        frame.setAttribute('sandbox', ''); // ni script, ni formulaire, ni fenêtre : une page jointe peut être un piège
        frame.src = safeSrc;
        frame.className = 'w-full rounded-lg border border-slate-200 bg-white';
        frame.title = name || 'Texte';
        contentEl.appendChild(frame);
        return;
      }

      const extension = name.toLowerCase();
      if (extension.endsWith('.docx')) {
        tell('Chargement de l’aperçu Word…');
        try {
          await global.loadLibrary('docxPreview');
          if (request !== previewRequest) return;
          await global.TaskMDAWordReader.open(contentEl, opts.decodeBytes(data), () => request === previewRequest);
          hardenPreviewLinks(contentEl);
        } catch {
          if (request === previewRequest) tell('Aperçu Word indisponible. Téléchargez le document pour le consulter.');
        }
        return;
      }

      if (extension.endsWith('.pptx')) {
        tell('Chargement de l’aperçu PowerPoint…');
        let viewer = null;
        try {
          await global.loadLibrary('pptx');
          if (request !== previewRequest) return;
          const host = document.createElement('div');
          host.className = 'pptx-preview-host';
          contentEl.replaceChildren(host);
          viewer = new global.PPTXjs.PptxViewer(host, {
            mode: 'list', scale: 'fit', keyboard: false,
            mediaProcess: false, externalMedia: false,
            limits: { maxUncompressedSize: 160 * 1024 * 1024, maxEntries: 10000 }
          });
          activePptxViewer = viewer;
          await viewer.load(opts.decodeBytes(data));
          hardenPreviewLinks(host);
          if (request !== previewRequest) viewer.destroy();
        } catch {
          viewer?.destroy();
          if (activePptxViewer === viewer) activePptxViewer = null;
          if (request === previewRequest) tell('Aperçu PowerPoint indisponible. Téléchargez la présentation pour la consulter.');
        }
        return;
      }

      if (extension.endsWith('.eml') || type.toLowerCase() === 'message/rfc822') {
        tell('Chargement du message…');
        try {
          await renderEmailPreview(contentEl, opts.decodeBytes(data), request);
        } catch {
          if (request === previewRequest) tell('Lecture du message impossible. Téléchargez le fichier pour le consulter.');
        }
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
