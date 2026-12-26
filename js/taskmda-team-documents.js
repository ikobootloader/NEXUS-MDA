/**
 * Documents : ouverture, aperçu, modification et rangement.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
 */

async function resolveDocumentByRef(refEncoded) {
  const ref = docPreviewModalUiRuntime.parseDocumentPreviewRef(refEncoded);
  const resolved = ref && await resolveDocumentPreviewContext(ref);
  if (!resolved?.doc) showToast('Document introuvable');
  return resolved?.doc;
}

/** Document désigné par la référence d'un lien. `back()` rouvre la fiche d'où l'on vient. */
async function openDocumentByRef(refEncoded, back) {
  const { sourceType, id, projectId, docId, taskId, attachmentIndex } = docPreviewModalUiRuntime.parseDocumentPreviewRef(refEncoded) || {};
  const inProject = { 'task-attachment': `${projectId}:${taskId}:${attachmentIndex}`, 'project-doc': `${projectId}:project-doc:${docId}` };
  await itemsRuntime.openDocument(inProject[sourceType] || id, back);
}

async function downloadDocumentByRef(refEncoded = '') {
  await runWithLoading(async () => {
    const doc = await resolveDocumentByRef(refEncoded);
    if (!doc) return;
    const href = sanitizeDownloadHref(doc.data || '', doc.type || '');
    if (!href) {
      showToast('Téléchargement indisponible');
      return;
    }
    const link = document.createElement('a');
    link.href = href;
    link.download = doc.name || 'document';
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
  });
}

async function renderGlobalDocs() {
  await listsRuntime.render('docs');
}

function getDocumentCategory(doc) {
  const type = (doc.type || '').toLowerCase();
  const name = (doc.name || '').toLowerCase();
  if (type.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg)$/.test(name)) return 'image';
  if (type.includes('pdf') || name.endsWith('.pdf')) return 'pdf';
  if (
    type.includes('spreadsheet') ||
    type.includes('word') ||
    type.includes('presentation') ||
    /\.(docx?|xlsx?|pptx?|odt|ods|odp)$/.test(name)
  ) return 'office';
  return 'other';
}

function isDocumentPreviewable(doc) {
  const category = getDocumentCategory(doc);
  return category === 'image' || category === 'pdf' || (doc.type || '').startsWith('text/');
}

function getDocumentFileExtension(doc) {
  const name = String(doc?.name || '').trim().toLowerCase();
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx + 1) : '';
}

function isDirectTextDocumentEditable(doc) {
  const type = String(doc?.type || '').toLowerCase();
  const ext = getDocumentFileExtension(doc);
  if (['md', 'markdown', 'txt'].includes(ext)) return true;
  if (type.startsWith('text/')) return true;
  return false;
}

function isMarkdownDocument(doc) {
  const type = String(doc?.type || '').toLowerCase();
  const ext = getDocumentFileExtension(doc);
  return ext === 'md'
    || ext === 'markdown'
    || type.includes('markdown')
    || type === 'text/x-markdown';
}

function isCssDocument(doc) {
  const type = String(doc?.type || '').toLowerCase();
  const ext = getDocumentFileExtension(doc);
  return ext === 'css' || type === 'text/css' || type.includes('/css');
}

function isXlsxDocument(doc) {
  const type = String(doc?.type || '').toLowerCase();
  const ext = getDocumentFileExtension(doc);
  return ext === 'xlsx' || ext === 'csv'
    || type.includes('spreadsheetml')
    || type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    || type === 'text/csv';
}

function isWordDocumentEditable(doc) {
  const type = String(doc?.type || '').toLowerCase();
  const ext = getDocumentFileExtension(doc);
  if (['doc', 'docx', 'odt', 'rtf'].includes(ext)) return true;
  return type.includes('msword')
    || type.includes('wordprocessingml')
    || type.includes('opendocument.text')
    || type.includes('rtf')
    || type.includes('word');
}

function isDocumentEditable(doc) {
  return isDirectTextDocumentEditable(doc) || isWordDocumentEditable(doc) || isCssDocument(doc) || isXlsxDocument(doc);
}

function encodeTextToDataUrl(text, mimeType = 'text/plain;charset=utf-8') {
  const raw = String(text || '');
  const bytes = new TextEncoder().encode(raw);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return `data:${mimeType};base64,${btoa(binary)}`;
}

function resolveDocumentEditMode(doc) {
  if (isXlsxDocument(doc)) return 'spreadsheet-xlsx';
  if (isCssDocument(doc)) return 'spreadsheet-css';
  if (isDirectTextDocumentEditable(doc)) return 'text';
  if (isWordDocumentEditable(doc)) return 'word-replace';
  return 'none';
}

function encodeDocumentPreviewRef(doc = {}, fallbackProjectId = '') {
  try {
    const sourceType = String(doc?.sourceType || '').trim();
    const payload = {
      sourceType: sourceType === 'project' ? 'task-attachment' : sourceType,
      id: String(doc?.id || '').trim(),
      projectId: String(doc?.sourceProjectId || fallbackProjectId || '').trim(),
      docId: String(doc?.docId || '').trim(),
      taskId: String(doc?.taskId || '').trim(),
      attachmentIndex: Number.isFinite(Number(doc?.attachmentIndex)) ? Number(doc.attachmentIndex) : -1,
      sourceProjectName: String(doc?.sourceProjectName || '').trim()
    };
    // `encodeURIComponent` keeps `'()` untouched; force escaping to keep inline onclick string valid.
    return encodeURIComponent(JSON.stringify(payload)).replace(/[!'()]/g, (char) => {
      return `%${char.charCodeAt(0).toString(16).toUpperCase()}`;
    });
  } catch {
    return '';
  }
}

function canUseSharedFilesystemDocumentStorage() {
  return !!docStorageBindingRuntime?.canUseSharedFilesystemDocumentStorage?.();
}

function formatDocumentStoragePathForDisplay(doc = {}) {
  const formatStoragePath = docPreviewModalUiRuntime?.formatDocumentStoragePathForDisplay;
  if (formatStoragePath) return formatStoragePath(doc);
  const path = String(doc?.storagePath || '').trim();
  if (path) return path;
  if (String(doc?.storageMode || '').trim() === 'fs') return 'Stockage disque (chemin non disponible)';
  return 'Stockage local (IndexedDB)';
}

async function hydrateDocumentDataForRuntime(doc = {}) {
  return await docStorageBindingRuntime?.hydrateDocumentDataForRuntime?.(doc) || doc;
}

function inferStorageRubricFromPath(storagePath = '', fallback = 'document-upload') {
  return docStorageBindingRuntime?.inferStorageRubricFromPath?.(storagePath, fallback)
    || String(fallback || 'document-upload');
}

function inferStorageScopeFromPath(storagePath = '', fallback = 'project') {
  return docStorageBindingRuntime?.inferStorageScopeFromPath?.(storagePath, fallback)
    || String(fallback || 'project');
}

function inferStorageProjectFromPath(storagePath = '', fallback = 'global') {
  return docStorageBindingRuntime?.inferStorageProjectFromPath?.(storagePath, fallback)
    || String(fallback || 'global');
}

/** Range le fichier d'un document selon sa thématique et son projet ; renvoie son nouvel emplacement. */
function relocateDocumentFile(doc, changes, projectId, force) {
  return maybeRelocateStoredDocumentByTheme({ ...doc, name: changes.name || doc.name }, changes.theme || doc.theme, {
    scope: projectId ? 'project' : 'global',
    projectId: projectId || 'global',
    rubric: inferStorageRubricFromPath(doc.storagePath || '', projectId ? 'project-doc-upload' : 'global-doc-upload'),
    force
  });
}

async function maybeRelocateStoredDocumentByTheme(doc = {}, nextTheme = '', context = {}) {
  return await docStorageBindingRuntime?.maybeRelocateStoredDocumentByTheme?.(doc, nextTheme, context) || {};
}

/**
 * Résout le contexte complet d'un document pour prévisualisation:
 * source, droits, métadonnées et payload utile au lecteur.
 */
async function resolveDocumentPreviewContext(ref) {
  return docStorageBindingRuntime.resolveDocumentPreviewContext(ref);
}

async function renderPdfPreviewInModal(contentEl, dataUrl, fileName = 'PDF') {
  if (!contentEl) return false;
  const bytes = decodeDataUrlToBytes(dataUrl);
  if (!(bytes instanceof Uint8Array) || bytes.length === 0) return false;
  if (!await ensurePdfJsDigestReady()) return false;

  const root = document.createElement('div');
  root.className = 'space-y-3';

  const toolbar = document.createElement('div');
  toolbar.className = 'flex flex-wrap items-center justify-between gap-2 p-2 border border-slate-200 rounded-lg bg-white';

  const left = document.createElement('div');
  left.className = 'flex items-center gap-2';
  const zoomOutBtn = document.createElement('button');
  zoomOutBtn.type = 'button';
  zoomOutBtn.className = 'px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold';
  zoomOutBtn.textContent = 'Zoom -';
  const zoomResetBtn = document.createElement('button');
  zoomResetBtn.type = 'button';
  zoomResetBtn.className = 'px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold';
  zoomResetBtn.textContent = '100%';
  const zoomInBtn = document.createElement('button');
  zoomInBtn.type = 'button';
  zoomInBtn.className = 'px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold';
  zoomInBtn.textContent = 'Zoom +';
  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold';
  prevBtn.textContent = 'Page -';
  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold';
  nextBtn.textContent = 'Page +';
  const pageLabel = document.createElement('span');
  pageLabel.className = 'text-xs text-slate-600 font-semibold';
  pageLabel.textContent = 'Page 1 / 1';
  left.append(zoomOutBtn, zoomResetBtn, zoomInBtn, prevBtn, pageLabel, nextBtn);

  const right = document.createElement('div');
  right.className = 'text-xs text-slate-500 truncate max-w-[60%]';
  right.textContent = String(fileName || 'PDF');
  toolbar.append(left, right);

  const frame = document.createElement('div');
  frame.className = 'pdf-frame rounded-lg border border-slate-200 bg-white p-2 overflow-auto';
  const canvas = document.createElement('canvas');
  canvas.className = 'max-w-full h-auto mx-auto block';
  frame.appendChild(canvas);
  root.append(toolbar, frame);

  contentEl.innerHTML = '';
  contentEl.appendChild(root);

  let pdf = null;
  try {
    pdf = await globalThis.pdfjsLib.getDocument({ data: bytes, isEvalSupported: false }).promise;
  } catch (error) {
    console.warn('pdf preview load failed:', error);
    return false;
  }

  let currentPage = 1;
  let rendering = false;
  let pendingPage = null;
  let zoomScale = 1;
  const totalPages = Math.max(1, Number(pdf?.numPages || 1));
  const dpr = Math.max(1, Number(window.devicePixelRatio || 1));

  const renderPage = async (pageNumber) => {
    if (!pdf) return;
    const bounded = Math.min(totalPages, Math.max(1, Number(pageNumber || 1)));
    if (rendering) {
      pendingPage = bounded;
      return;
    }
    rendering = true;
    try {
      const page = await pdf.getPage(bounded);
      const baseViewport = page.getViewport({ scale: 1 });
      frame.classList.toggle('is-zoomed', zoomScale > 1);
      const frameWidth = Math.max(360, frame.clientWidth - 16);
      const fitScale = Math.max(0.7, Math.min(2.2, frameWidth / Math.max(1, baseViewport.width)));
      const finalScale = Math.max(0.5, Math.min(4, fitScale * zoomScale));
      const viewport = page.getViewport({ scale: finalScale });

      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.maxWidth = zoomScale > 1 ? 'none' : ''; // agrandie, la page dépasse et le cadre défile

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      await page.render({ canvasContext: ctx, viewport }).promise;
      currentPage = bounded;
      pageLabel.textContent = `Page ${currentPage} / ${totalPages} • ${Math.round(zoomScale * 100)}%`;
      prevBtn.disabled = currentPage <= 1;
      nextBtn.disabled = currentPage >= totalPages;
      zoomOutBtn.disabled = zoomScale <= 0.5;
      zoomInBtn.disabled = zoomScale >= 4 || finalScale >= 4;
    } catch (error) {
      console.warn('pdf preview render failed:', error);
    } finally {
      rendering = false;
      if (pendingPage != null && pendingPage !== currentPage) {
        const next = pendingPage;
        pendingPage = null;
        await renderPage(next);
      } else {
        pendingPage = null;
      }
    }
  };

  prevBtn.addEventListener('click', () => {
    if (currentPage > 1) void renderPage(currentPage - 1);
  });
  nextBtn.addEventListener('click', () => {
    if (currentPage < totalPages) void renderPage(currentPage + 1);
  });
  zoomOutBtn.addEventListener('click', () => {
    zoomScale = Math.max(0.5, Number((zoomScale - 0.1).toFixed(2)));
    void renderPage(currentPage);
  });
  zoomInBtn.addEventListener('click', () => {
    zoomScale = Math.min(4, Number((zoomScale + 0.1).toFixed(2)));
    void renderPage(currentPage);
  });
  zoomResetBtn.addEventListener('click', () => {
    zoomScale = 1;
    void renderPage(currentPage);
  });

  await renderPage(1);
  return true;
}

function decodeDataUrlToBytes(dataUrl) {
  const value = String(dataUrl || '');
  const commaIdx = value.indexOf(',');
  if (commaIdx < 0) return new Uint8Array(0);
  const meta = value.slice(0, commaIdx).toLowerCase();
  const payload = value.slice(commaIdx + 1);
  try {
    if (meta.includes(';base64')) {
      const binary = atob(payload);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      return bytes;
    }
    return new TextEncoder().encode(decodeURIComponent(payload));
  } catch {
    return new Uint8Array(0);
  }
}

function encodeBytesToDataUrl(bytes, mimeType = 'application/octet-stream') {
  const safeBytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  let binary = '';
  safeBytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return `data:${mimeType};base64,${btoa(binary)}`;
}

/** Enregistre le nouveau contenu d'un document, d'où qu'il vienne : `{ dataUrl, size }`, ou un fichier choisi `{ file, name, type, size }`. */
async function saveDocumentContent({ record, projectId, projectName, tasks, isAttachment }, content) {
  if (!canUseSharedFilesystemDocumentStorage()) {
    showToast('Reliez d’abord le dossier partagé dans Réglages');
    return { ok: false };
  }
  const stored = await runWithLoading(() => persistEditedDocumentToSharedStorage(record, { name: record.name, type: record.type, ...content }, {
    rubric: isAttachment ? 'task-attachment' : projectId ? 'project-doc' : 'document-edit', scope: projectId ? 'project' : 'global', projectId: projectId || 'global',
    theme: record.theme || projectName || 'General'
  }));
  if (isAttachment) {
    const attachments = tasks[0].attachments.map((file, index) => (index === record.attachmentIndex ? { ...file, ...stored } : file));
    return nexusApi.tasks.update({ projectId, taskId: record.taskId }, { attachments });
  }
  return nexusApi.documents.update(projectId ? { projectId, docId: record.docId } : { id: record.id }, projectId ? { ...stored, uploadedAt: Date.now() } : stored);
}

async function persistEditedDocumentToSharedStorage(sourceDoc = {}, payload = {}, context = {}) {
  if (!canUseSharedFilesystemDocumentStorage() || !sharedFolderHandle) {
    throw new Error('Stockage partagé requis pour enregistrer ce document.');
  }
  const safePayload = payload && typeof payload === 'object' ? payload : {};
  const safeContext = context && typeof context === 'object' ? context : {};
  const oldPath = String(sourceDoc?.storagePath || '').trim();
  const rubric = inferStorageRubricFromPath(oldPath, String(safeContext.rubric || 'document-edit').trim() || 'document-edit');
  const scope = String(safeContext.scope || '').trim() || inferStorageScopeFromPath(oldPath, 'project');
  const projectId = String(safeContext.projectId || '').trim() || inferStorageProjectFromPath(oldPath, 'global');
  const theme = String(safeContext.theme || sourceDoc?.theme || 'General').trim() || 'General';
  const fileName = String(safePayload.name || sourceDoc?.name || 'document').trim() || 'document';

  let fsMeta = null;
  if (safePayload.file) {
    fsMeta = await window.TaskMDADocumentStorage.writeFile(sharedFolderHandle, safePayload.file, {
      rubric,
      scope,
      projectId,
      theme
    });
  } else {
    fsMeta = await window.TaskMDADocumentStorage.writeDataUrl(sharedFolderHandle, String(safePayload.dataUrl || ''), {
      rubric,
      scope,
      projectId,
      theme,
      fileName
    });
  }

  const nextPath = String(fsMeta?.storagePath || '').trim();
  if (oldPath && nextPath && oldPath !== nextPath && window.TaskMDADocumentStorage?.removeFile) {
    try {
      await window.TaskMDADocumentStorage.removeFile(sharedFolderHandle, oldPath);
    } catch (_) {}
  }

  return {
    name: fileName,
    type: String(safePayload.type || sourceDoc?.type || 'application/octet-stream').trim() || 'application/octet-stream',
    size: Number(safePayload.size || 0) || 0,
    data: '',
    storageMode: String(fsMeta?.storageMode || 'fs').trim() || 'fs',
    storageProvider: String(fsMeta?.storageProvider || 'shared-folder').trim() || 'shared-folder',
    storagePath: nextPath,
    storedAt: Number(fsMeta?.storedAt || Date.now()) || Date.now()
  };
}

async function readDocumentFilesFromInput(inputId, options = {}) {
  return await docStorageBindingRuntime?.readDocumentFilesFromInput?.(inputId, options) || [];
}

function estimateDataUrlBytes(dataUrl) {
  const base64 = String(dataUrl || '').split(',')[1] || '';
  const len = base64.length;
  if (!len) return 0;
  const padding = (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0);
  return Math.max(0, Math.floor((len * 3) / 4) - padding);
}

function extractDescriptionImageDocs(descriptionHtml = '') {
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${sanitizeProjectDescriptionHtml(descriptionHtml)}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return [];
  const images = Array.from(root.querySelectorAll('img[src^="data:image/"]'));
  return images.map((img, index) => {
    const src = String(img.getAttribute('src') || '');
    const mime = (src.match(/^data:([^;]+);base64,/i)?.[1] || 'image/png').toLowerCase();
    const ext = mime.split('/')[1] || 'png';
    const imageId = String(img.getAttribute('data-desc-image-id') || '').trim() || uuidv4();
    const alt = String(img.getAttribute('alt') || '').trim();
    const baseName = alt || `description-image-${index + 1}`;
    const safeBaseName = baseName.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').trim() || `description-image-${index + 1}`;
    const fileName = /\.[a-z0-9]{2,5}$/i.test(safeBaseName) ? safeBaseName : `${safeBaseName}.${ext}`;
    return {
      imageId,
      name: fileName,
      type: mime,
      size: estimateDataUrlBytes(src),
      data: src
    };
  });
}

async function syncDescriptionImagesAsProjectDocs(projectId, state, descriptionHtml) {
  if (!projectId || !state?.project) return;
  if (
    sharedFolderHandle
    && normalizeSharingMode(state?.project?.sharingMode, 'private') === 'shared'
    && !projectFolders.get(projectId)
  ) {
    await registerProject(projectId);
  }
  const extracted = extractDescriptionImageDocs(descriptionHtml);
  const extractedById = new Map(extracted.map(item => [item.imageId, item]));
  const existing = (state.documents || []).filter(d => d.origin === 'project-description-image');
  const existingByImageId = new Map(existing.map(d => [String(d.descriptionImageId || ''), d]));

  for (const item of extracted) {
    const matched = existingByImageId.get(item.imageId);
    if (matched && matched.data === item.data) continue;

    if (matched) await nexusApi.documents.remove({ projectId, docId: matched.docId }, { system: true });
    await nexusApi.documents.create({
      name: item.name,
      type: item.type,
      size: item.size,
      data: item.data,
      uploadedAt: Date.now(),
      linkedTaskIds: [],
      notes: 'Image intégrée dans la description du projet',
      origin: 'project-description-image',
      descriptionImageId: item.imageId
    }, { projectId, system: true });
  }

  for (const previous of existing) {
    const imageId = String(previous.descriptionImageId || '');
    if (!imageId || extractedById.has(imageId)) continue;
    await nexusApi.documents.remove({ projectId, docId: previous.docId }, { system: true });
  }
}

async function deleteProjectDocument(docId) {
  if (currentProjectId && docId) await deleteDocument({ projectId: currentProjectId, docId });
}
