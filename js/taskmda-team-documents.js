/**
 * Documents : ouverture, aperçu, modification et rangement.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

async function resolveDocumentByRef(refEncoded) {
  const ref = docPreviewModalUiRuntime.parseDocumentPreviewRef(refEncoded);
  const doc = ref && await docStorageBindingRuntime.resolveDocument(ref);
  if (!doc) showToast('Document introuvable');
  return doc;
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
    if (doc?.problem) showToast(doc.problem);
    else if (doc) downloadDataUrl(doc.data, doc.name || 'document', doc.type || '');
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
  return encodeBytesToDataUrl(new TextEncoder().encode(String(text || '')), mimeType);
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

const canUseSharedFilesystemDocumentStorage = () => docStorageBindingRuntime.canUseSharedFilesystemDocumentStorage();

function formatDocumentStoragePathForDisplay(doc = {}) {
  return docPreviewModalUiRuntime.formatDocumentStoragePathForDisplay(doc);
}

const hydrateDocumentDataForRuntime = (doc) => docStorageBindingRuntime.hydrateDocumentDataForRuntime(doc);

/** Range le fichier d'un document selon sa thématique et son projet ; renvoie son nouvel emplacement. */
function relocateDocumentFile(doc, changes, projectId, force) {
  return docStorageBindingRuntime.relocateDocument({ ...doc, name: changes.name || doc.name }, {
    theme: changes.theme || doc.theme,
    scope: projectId ? 'project' : 'global',
    projectId: projectId || 'global',
    rubric: docStorageBindingRuntime.readStoragePath(doc.storagePath).rubric || (projectId ? 'project-doc-upload' : 'global-doc-upload'),
    force
  });
}

/** Faux si le PDF ne peut pas être lu ici : le navigateur essaie alors de l'afficher. */
async function renderPdfPreviewInModal(contentEl, dataUrl) {
  const bytes = decodeDataUrlToBytes(dataUrl);
  if (!bytes.length || !await ensurePdfJsDigestReady()) return false;
  try {
    await window.TaskMDAPdfReader.open(contentEl, bytes);
    return true;
  } catch (error) {
    console.warn('pdf preview load failed:', error);
    return false;
  }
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

/** Où ranger un nouveau fichier du document : à côté de l'ancien. */
function readDocumentPlace({ record, projectId, projectName, isAttachment }) {
  return {
    rubric: docStorageBindingRuntime.readStoragePath(record.storagePath).rubric || (isAttachment ? 'task-attachment' : projectId ? 'project-doc' : 'document-edit'),
    scope: projectId ? 'project' : 'global', projectId: projectId || 'global', theme: record.theme || projectName || 'General'
  };
}

const toDocumentRef = ({ record, projectId }) => (projectId ? { projectId, docId: record.docId } : { id: record.id });

/** Un ancien document gardé dans la base n'a pas encore de fichier : il en reçoit un, pour rester comme première version. */
const storeFormerContent = async (item) => (item.record.data ? storeContent(item, { dataUrl: item.record.data, size: item.record.size }) : {});

/** Enregistre le nouveau contenu d'un document, d'où qu'il vienne : `{ dataUrl, size }`, ou un fichier choisi `{ file, name, type, size }`. */
async function saveDocumentContent(item, content) {
  const { record, projectId, tasks, isAttachment } = item;
  if (!canUseSharedFilesystemDocumentStorage()) {
    showToast('Reliez d’abord le dossier partagé dans Réglages');
    return { ok: false };
  }
  const stored = await runWithLoading(() => storeContent(item, content));
  if (isAttachment) {
    const attachments = tasks[0].attachments.map((file, index) => (index === record.attachmentIndex ? { ...file, ...stored } : file));
    const saved = await nexusApi.tasks.update({ projectId, taskId: record.taskId }, { attachments });
    if (saved.ok) await nexusApi.documents.eraseFormerFile(projectId, record, stored.storagePath);
    return saved;
  }
  const saved = await nexusApi.documents.addVersion(toDocumentRef(item), projectId ? { ...stored, uploadedAt: Date.now() } : stored, { isEdit: !content.file, former: await storeFormerContent(item) });
  await saved.commit?.();
  return saved;
}

/** Nouvelle version déposée depuis la fiche. Le document garde son nom ; « Annuler » revient à la précédente. */
async function addDocumentVersion(item, file, note) {
  const [stored] = await runWithLoading(() => docStorageBindingRuntime.storeDocumentFiles([file], readDocumentPlace(item)));
  if (!stored) return { ok: false };
  const { docId, uploadedAt, ...fields } = stored;
  const name = window.TaskMDADocumentVersions.withExtensionOf(item.record.name, file.name);
  return nexusApi.documents.addVersion(toDocumentRef(item), { ...fields, name, ...(item.projectId ? { uploadedAt } : {}) }, { note, former: await storeFormerContent(item) });
}

/** Contenu d'une version, prêt à montrer ou à télécharger ; `null` si son fichier n'est pas accessible. */
async function readDocumentVersion({ record }, version) {
  const { data } = await hydrateDocumentDataForRuntime({ ...version, data: '' });
  return data ? { name: window.TaskMDADocumentVersions.nameWithNumber(record.name, version), type: version.type, size: version.size, data } : null;
}

async function restoreDocumentVersion(item, version) {
  const found = await runWithLoading(() => readDocumentVersion(item, version));
  if (!found) {
    showToast('Le fichier de cette version n’est pas accessible');
    return { ok: false };
  }
  const thumbnailDataUrl = await docStorageBindingRuntime.createDocumentThumbnailDataUrl(new File([decodeDataUrlToBytes(found.data)], item.record.name, { type: version.type }));
  return nexusApi.documents.restoreVersion(toDocumentRef(item), version.id, { thumbnailDataUrl });
}

const removeDocumentVersion = (item, version) => nexusApi.documents.removeVersion(toDocumentRef(item), version.id);

/** Range un contenu ; renvoie les champs à enregistrer. */
async function storeContent(item, { file, dataUrl, name = item.record.name, type = item.record.type, size = 0 }) {
  const place = { ...readDocumentPlace(item), fileName: name };
  const storage = window.TaskMDADocumentStorage;
  const stored = await (file ? storage.writeFile(sharedFolderHandle, file, place) : storage.writeDataUrl(sharedFolderHandle, dataUrl, place));
  return { name, type: type || 'application/octet-stream', size, data: '', ...stored };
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
