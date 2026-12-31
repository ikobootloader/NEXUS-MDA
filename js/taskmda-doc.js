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
      const escape = global.TaskMDACoreUtils.escapeHtml;
      const attachments = mail.attachments || [];
      let html = String(mail.html || '');
      if (html) {
        const parsed = new DOMParser().parseFromString(html, 'text/html');
        parsed.querySelectorAll('style,script,title').forEach((element) => element.remove()); // leur contenu s'afficherait comme du texte
        parsed.querySelectorAll('img[src^="cid:"]').forEach((image) => {
          const cid = String(image.getAttribute('src') || '').slice(4).replace(/^<|>$/g, '').toLowerCase();
          const attachment = attachments.find((item) => item.contentId.replace(/^<|>$/g, '').toLowerCase() === cid && item.mimeType.toLowerCase().startsWith('image/'));
          const content = attachment?.content;
          if (attachment && content && opts.encodeBytes) image.setAttribute('src', opts.encodeBytes(content, attachment.mimeType));
          else image.removeAttribute('src');
        });
        html = parsed.body.innerHTML;
      }
      let safeHtml = html && opts.sanitizeHtml ? opts.sanitizeHtml(html) : '';
      if (safeHtml) {
        const parsed = new DOMParser().parseFromString(`<div>${safeHtml}</div>`, 'text/html');
        parsed.querySelectorAll('iframe,form,object,embed').forEach((element) => element.remove());
        safeHtml = parsed.body.firstElementChild?.innerHTML || '';
      }
      const dateValue = new Date(mail.date);
      const date = mail.date ? (Number.isNaN(dateValue.getTime()) ? mail.date : dateValue.toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })) : '';
      const row = (label, value) => value ? `<div class="eml-header-row"><dt>${label}</dt><dd>${escape(value)}</dd></div>` : '';
      const attachmentRows = attachments.map((attachment, index) => `<li><button type="button" class="eml-attachment" data-eml-attachment="${index}"><span class="material-symbols-outlined" aria-hidden="true">attach_file</span><span>${escape(attachment.filename)}</span><small>${escape(global.TaskMDACoreUtils.formatFileSize(attachment.content?.byteLength || attachment.content?.length || 0))}</small></button></li>`).join('');
      contentEl.innerHTML = `<article class="eml-reader"><header class="eml-header"><h2>${escape(mail.title || 'Message sans objet')}</h2><dl>${row('De', mail.author)}${row('À', mail.recipients)}${row('Date', date)}</dl></header><div class="eml-body markdown-content">${safeHtml || (mail.text ? `<pre>${escape(mail.text)}</pre>` : '<p>Aucun message détecté.</p>')}</div>${attachmentRows ? `<section class="eml-attachments"><h3>Pièces jointes (${attachments.length})</h3><ul>${attachmentRows}</ul></section>` : ''}</article>`;
      hardenPreviewLinks(contentEl);
      contentEl.querySelector('.eml-reader').addEventListener('click', ({ target }) => {
        const index = Number(target.closest('[data-eml-attachment]')?.dataset.emlAttachment);
        const attachment = attachments[index];
        if (attachment && Number.isInteger(index)) {
          const filename = String(attachment.filename || 'piece-jointe').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim() || 'piece-jointe';
          opts.downloadAttachment?.({ ...attachment, filename });
        }
      });
    }

    async function openWordReader(host, bytes, request) {
      const zooms = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
      const button = (action, symbol, label) => `<button type="button" class="project-icon-btn" data-word-reader="${action}" aria-label="${label}" title="${label}"><span class="material-symbols-outlined" aria-hidden="true">${symbol}</span></button>`;
      host.innerHTML = `<div class="docx-reader">
        <div class="pdf-bar" role="toolbar" aria-label="Lecture du document Word">
          ${button('previous', 'keyboard_arrow_up', 'Page précédente')}${button('next', 'keyboard_arrow_down', 'Page suivante')}
          <label>Page <input class="project-input" type="number" min="1" value="1" aria-label="Numéro de page"> sur <span data-word-reader-pages></span></label>
          <span class="pdf-zoom" aria-label="Zoom du document"><span class="pdf-wheel-hint">Ctrl + molette</span>${button('out', 'zoom_out', 'Réduire')}<button type="button" class="home-link" data-word-reader="fit" title="Revenir à la largeur de page"></button>${button('in', 'zoom_in', 'Agrandir')}${button('find', 'search', 'Rechercher dans le document (Ctrl + F)')}${button('full', 'fullscreen', 'Plein écran')}</span>
        </div>
        <div class="pdf-bar pdf-find" role="search" hidden>
          <input class="project-input is-search" type="search" placeholder="Rechercher dans le document" aria-label="Rechercher dans le document">
          <span role="status"></span>${button('found-previous', 'keyboard_arrow_up', 'Résultat précédent')}${button('found-next', 'keyboard_arrow_down', 'Résultat suivant')}${button('find-close', 'close', 'Fermer la recherche')}
        </div>
        <div class="pdf-pages docx-pages" tabindex="0" role="document" aria-label="Pages du document Word"><div class="docx-preview-style-host"></div><div class="docx-preview-body"></div></div>
      </div>`;
      const reader = host.firstElementChild;
      const frame = reader.querySelector('.docx-pages');
      const body = reader.querySelector('.docx-preview-body');
      const styleHost = reader.querySelector('.docx-preview-style-host');
      const pageInput = reader.querySelector('[type="number"]');
      const find = reader.querySelector('.pdf-find');
      const query = find.querySelector('input');
      let pages = [];
      let results = [];
      let chosen = -1;
      let zoom = 1;
      let basePageWidth = 1;
      let timer = 0;
      let resizeObserver;

      await global.docx.renderAsync(bytes, body, styleHost, {
        className: 'nexus-docx-preview', inWrapper: true, breakPages: true,
        ignoreLastRenderedPageBreak: false, renderAltChunks: false, useBase64URL: true
      });
      if (request !== previewRequest || !reader.isConnected) return;
      hardenPreviewLinks(body);
      pages = [...body.querySelectorAll('.nexus-docx-preview-wrapper > section')];
      if (!pages.length) throw new Error('Aucune page Word rendue');
      basePageWidth = pages[0].getBoundingClientRect().width || 1;
      pageInput.max = pages.length;
      reader.querySelector('[data-word-reader-pages]').textContent = pages.length;

      const fold = (text) => global.TaskMDACoreUtils.normalizeSearch(text).replace(/[’‘]/g, "'");
      const pageTop = (page) => page.getBoundingClientRect().top - frame.getBoundingClientRect().top + frame.scrollTop;
      const currentPage = () => Math.max(1, pages.findLastIndex((page) => pageTop(page) <= frame.scrollTop + frame.clientHeight / 3) + 1);
      const goTo = (number) => { frame.scrollTop = pageTop(pages[Math.min(pages.length, Math.max(1, number)) - 1]) - 8; };
      const paintBar = () => {
        if (document.activeElement !== pageInput) pageInput.value = currentPage();
        reader.querySelector('[data-word-reader="previous"]').disabled = currentPage() === 1 && frame.scrollTop < 9;
        reader.querySelector('[data-word-reader="next"]').disabled = currentPage() === pages.length;
        reader.querySelector('[data-word-reader="out"]').disabled = zoom === zooms[0];
        reader.querySelector('[data-word-reader="in"]').disabled = zoom === zooms.at(-1);
        reader.querySelector('[data-word-reader="fit"]').textContent = `${Math.round(zoom * 100)} %`;
      };
      const setZoom = (value) => {
        if (!value) return;
        zoom = value;
        const fit = Math.max(0.25, (frame.clientWidth - 16) / basePageWidth);
        body.style.zoom = String(fit * zoom);
        paintBar();
      };
      const zoomBy = (step) => setZoom(zooms[zooms.indexOf(zoom) + step]);
      const clearHighlights = () => {
        global.CSS?.highlights?.delete('docx-found');
        global.CSS?.highlights?.delete('docx-chosen');
      };
      const readPage = (page) => {
        const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
        const positions = [];
        let text = '';
        let node;
        while ((node = walker.nextNode())) {
          const value = node.nodeValue || '';
          for (let offset = 0; offset < value.length;) {
            const char = String.fromCodePoint(value.codePointAt(offset));
            const end = offset + char.length;
            for (const raw of fold(char)) {
              const normalized = /\s/.test(raw) ? ' ' : raw;
              if (normalized === ' ' && text.endsWith(' ')) continue;
              text += normalized;
              positions.push({ node, start: offset, end });
            }
            offset = end;
          }
        }
        return { text, positions };
      };
      const makeRange = (positions, first, last) => {
        const start = positions[first];
        const end = positions[last];
        if (!start || !end) return null;
        const range = document.createRange();
        range.setStart(start.node, start.start);
        range.setEnd(end.node, end.end);
        return range;
      };
      const paintFound = () => {
        if (!global.CSS?.highlights || typeof global.Highlight !== 'function') return;
        const ranges = results.map((item) => item.range).filter(Boolean);
        const current = ranges[chosen];
        global.CSS.highlights.set('docx-found', new global.Highlight(...ranges.filter((range) => range !== current)));
        global.CSS.highlights.set('docx-chosen', new global.Highlight(...(current ? [current] : [])));
      };
      const paintCount = (empty = '') => {
        find.querySelector('[role="status"]').textContent = results.length ? `${chosen + 1} sur ${results.length}` : empty;
        find.querySelectorAll('[data-word-reader^="found-"]').forEach((item) => { item.disabled = !results.length; });
      };
      const choose = (index) => {
        if (!results.length) return;
        chosen = (index + results.length) % results.length;
        const box = results[chosen].range.getBoundingClientRect();
        const view = frame.getBoundingClientRect();
        if (box.top < view.top || box.bottom > view.bottom) frame.scrollTop += box.top - view.top - frame.clientHeight / 3;
        if (box.left < view.left || box.right > view.right) frame.scrollLeft += box.left - view.left - frame.clientWidth / 3;
        paintFound();
        paintCount();
      };
      const search = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          clearHighlights();
          results = [];
          chosen = -1;
          const wanted = find.hidden ? '' : fold(query.value).trim().replace(/\s+/g, ' ');
          if (wanted.length < 2) { paintCount(); return; }
          pages.forEach((page) => {
            const { text, positions } = readPage(page);
            for (let at = text.indexOf(wanted); at >= 0; at = text.indexOf(wanted, at + wanted.length)) {
              const range = makeRange(positions, at, at + wanted.length - 1);
              if (range) results.push({ range });
            }
          });
          if (results.length) choose(0);
          else paintCount('Aucun résultat');
          paintFound();
        }, 120);
      };
      const openFind = () => { const wasHidden = find.hidden; find.hidden = false; query.focus(); query.select(); if (wasHidden) search(); };
      const closeFind = () => { find.hidden = true; clearHighlights(); results = []; chosen = -1; frame.focus({ preventScroll: true }); paintCount(); };
      const onShortcut = (event) => {
        if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'f' || event.target === query || !reader.isConnected) return;
        event.preventDefault(); openFind();
      };
      const paintFull = () => {
        const full = reader.querySelector('[data-word-reader="full"]');
        const isFull = document.fullscreenElement === reader;
        full.title = isFull ? 'Quitter le plein écran (Échap)' : 'Plein écran';
        full.setAttribute('aria-label', full.title);
        full.firstElementChild.textContent = isFull ? 'fullscreen_exit' : 'fullscreen';
      };
      reader.addEventListener('click', ({ target }) => {
        const action = target.closest('[data-word-reader]')?.dataset.wordReader;
        if (action === 'previous') goTo(currentPage() - 1);
        else if (action === 'next') goTo(currentPage() + 1);
        else if (action === 'out') zoomBy(-1);
        else if (action === 'in') zoomBy(1);
        else if (action === 'fit') setZoom(1);
        else if (action === 'find') find.hidden ? openFind() : closeFind();
        else if (action === 'find-close') closeFind();
        else if (action === 'found-previous') choose(chosen - 1);
        else if (action === 'found-next') choose(chosen + 1);
        else if (action === 'full') void (document.fullscreenElement === reader ? document.exitFullscreen() : reader.requestFullscreen());
      });
      pageInput.addEventListener('change', () => goTo(Math.round(Number(pageInput.value)) || currentPage()));
      query.addEventListener('input', search);
      find.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') choose(chosen + (event.shiftKey ? -1 : 1));
        else if (event.key === 'Escape') { event.stopPropagation(); closeFind(); }
      });
      frame.addEventListener('scroll', paintBar, { passive: true });
      frame.addEventListener('wheel', (event) => {
        if (!event.ctrlKey) return;
        event.preventDefault(); zoomBy(event.deltaY < 0 ? 1 : -1);
      }, { passive: false });
      reader.addEventListener('fullscreenchange', paintFull);
      document.addEventListener('keydown', onShortcut);
      resizeObserver = new ResizeObserver(() => {
        if (!reader.isConnected) {
          resizeObserver.disconnect();
          document.removeEventListener('keydown', onShortcut);
          clearHighlights();
          return;
        }
        if (zoom === 1) setZoom(1);
        paintBar();
      });
      resizeObserver.observe(frame);
      setZoom(1);
      paintBar();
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

      const extension = name.toLowerCase();
      if (extension.endsWith('.docx')) {
        tell('Chargement de l’aperçu Word…');
        try {
          await global.loadLibrary('docxPreview');
          if (request !== previewRequest) return;
          await openWordReader(contentEl, opts.decodeBytes(data), request);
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
