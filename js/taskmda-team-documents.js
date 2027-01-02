/**
 * Documents : ouverture, aperçu, modification et rangement.
 *
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

// --- Référence d'un document, écrite dans un lien --------------------------------------------------------------------------

function parseDocumentPreviewRef(encoded) {
  try {
    return encoded ? JSON.parse(decodeURIComponent(encoded)) : null;
  } catch {
    return null;
  }
}

function encodeDocumentPreviewRef(doc, projectId = '') {
  const text = (value) => String(value || '').trim();
  const sourceType = text(doc.sourceType);
  return encodeURIComponent(JSON.stringify({
    sourceType: sourceType === 'project' ? 'task-attachment' : sourceType,
    id: text(doc.id),
    projectId: text(doc.sourceProjectId || projectId),
    docId: text(doc.docId),
    taskId: text(doc.taskId),
    attachmentIndex: Number(doc.attachmentIndex ?? -1),
    sourceProjectName: text(doc.sourceProjectName)
  })).replace(/[!'()]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** Document désigné par une référence, avec son contenu ; `null` s'il n'existe plus. */
async function resolveDocument({ sourceType, id, projectId, docId, taskId, attachmentIndex }) {
  if (sourceType === 'standalone') {
    const row = await nexusApi.documents.get({ id });
    return row ? hydrateDocumentDataForRuntime(row) : null;
  }
  const state = await getProjectState(projectId, { ignoreAccessCheck: true });
  const found = sourceType === 'project-doc'
    ? [...(state?.documents || []), ...(state?.removedDocuments || [])].find((item) => item.docId === docId)
    : state?.tasks?.find((item) => item.taskId === taskId)?.attachments?.[attachmentIndex];
  return state?.project && found ? hydrateDocumentDataForRuntime({ ...found, sourceProjectName: state.project.name }) : null;
}

async function resolveDocumentByRef(encoded) {
  const ref = parseDocumentPreviewRef(encoded);
  const doc = ref && await resolveDocument(ref);
  if (!doc) showToast('Document introuvable');
  return doc;
}

/** Ouvre la fiche d'un document cité dans un lien. `back()` rouvre la fiche d'où l'on vient. */
async function openDocumentByRef(encoded, back) {
  const { sourceType, id, projectId, docId, taskId, attachmentIndex } = parseDocumentPreviewRef(encoded) || {};
  const inProject = { 'task-attachment': `${projectId}:${taskId}:${attachmentIndex}`, 'project-doc': `${projectId}:project-doc:${docId}` };
  await itemsRuntime.openDocument(inProject[sourceType] || id, back);
}

async function downloadDocumentByRef(encoded) {
  await runWithLoading(async () => {
    const doc = await resolveDocumentByRef(encoded);
    if (doc?.problem) showToast(doc.problem);
    else if (doc) await downloadDataUrl(doc.data, doc.name || 'document', doc.type || '');
  });
}

const renderGlobalDocs = () => listsRuntime.render('docs');

// --- Formats -------------------------------------------------------------------------------------------------------------

const DOCUMENT_CATEGORIES = {
  image: /^image\/|\.(png|jpe?g|gif|webp|svg)$/,
  pdf: /^\.pdf$|\/.*pdf/,
  office: /spreadsheet|word|presentation|\.(docx?|xlsx?|pptx?|odt|ods|odp)$/
};
/** Façons de modifier un document dans NEXUS, de la plus précise à la plus générale. */
const DOCUMENT_EDITORS = {
  'spreadsheet-xlsx': /spreadsheetml|^text\/csv|\.(xlsx|csv)$/,
  'spreadsheet-css': /\/css|\.css$/,
  text: /^text\/|\.(md|markdown|txt)$/,
  'word-replace': /word|opendocument\.text|rtf|\.(docx?|odt|rtf)$/
};
/** Première sorte dont le modèle se reconnaît dans le type du document, ou dans l'extension de son nom. */
const matchDocument = (kinds, { type, name }) => {
  const extension = /\.[^.]*$/.exec(String(name || '').trim().toLowerCase())?.[0] || '';
  const parts = [String(type || '').toLowerCase(), extension];
  return Object.keys(kinds).find((kind) => parts.some((part) => kinds[kind].test(part)));
};
const getDocumentCategory = (doc) => matchDocument(DOCUMENT_CATEGORIES, doc) || 'other';
const resolveDocumentEditMode = (doc) => matchDocument(DOCUMENT_EDITORS, doc) || 'none';
const isDocumentEditable = (doc) => resolveDocumentEditMode(doc) !== 'none';
const isMarkdownDocument = (doc) => matchDocument({ markdown: /markdown|\.md$/ }, doc) === 'markdown';
const isDocumentPreviewable = (doc) => ['image', 'pdf'].includes(getDocumentCategory(doc)) || (doc.type || '').startsWith('text/');

// --- Contenu -------------------------------------------------------------------------------------------------------------

const decodeDataUrlToBytes = (dataUrl) => coreUtils.parseDataUrl(dataUrl)?.bytes || new Uint8Array();
const estimateDataUrlBytes = (dataUrl) => decodeDataUrlToBytes(dataUrl).length;

function encodeBytesToDataUrl(content, type = 'application/octet-stream') {
  const bytes = content instanceof Uint8Array ? content : new Uint8Array(content || []);
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return `data:${type};base64,${btoa(binary)}`;
}

const encodeTextToDataUrl = (text, type = 'text/plain;charset=utf-8') => encodeBytesToDataUrl(new TextEncoder().encode(String(text || '')), type);

const canUseSharedFilesystemDocumentStorage = () => Boolean(sharedFolderHandle);

/** Contenu d'un document, lu sur ce poste ou dans le dossier partagé ; vide s'il n'est pas accessible. */
async function readDocumentContent({ data, storageMode, storagePath, type }) {
  if (data) return data;
  if (storageMode !== 'fs' || !sharedFolderHandle) return '';
  try {
    return await window.TaskMDADocumentStorage.readDataUrl(sharedFolderHandle, storagePath, type);
  } catch (error) {
    console.warn('Unable to load document content:', error);
    return '';
  }
}

/** Document avec son contenu, `data`. Un fichier lié qui ne s'ouvre pas dit pourquoi, dans `problem`. */
async function hydrateDocumentDataForRuntime(doc) {
  if (doc.storageMode === 'linked-file') return { ...doc, ...await readLinkedFile(doc) };
  const data = await readDocumentContent(doc);
  return data ? { ...doc, data } : doc;
}

const DOCUMENT_THUMBNAIL = { width: 220, height: 160 };

/** `draw(canvas, context, scale)` peint une page de `width` sur `height`, réduite à la taille d'une vignette. */
async function drawThumbnail({ width, height }, maxHeight, draw) {
  if (!(width > 0 && height > 0)) return '';
  const scale = Math.min(DOCUMENT_THUMBNAIL.width / width, maxHeight / height, 1);
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) });
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  await draw(canvas, context, scale);
  return canvas.toDataURL('image/jpeg', 0.82);
}

async function drawPdfThumbnail(file) {
  await loadLibrary('pdf');
  const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  try {
    const page = await pdf.getPage(1);
    return await drawThumbnail(page.getViewport({ scale: 1 }), Infinity, (canvas, context, scale) => page.render({ canvas, viewport: page.getViewport({ scale }) }).promise);
  } finally {
    void pdf.loadingTask.destroy();
  }
}

/** Vignette d'une image ou d'un PDF ; vide pour un autre fichier, ou s'il est illisible. */
async function createDocumentThumbnail(file) {
  const type = file.type.toLowerCase();
  try {
    if (type === 'application/pdf') return await drawPdfThumbnail(file);
    if (!type.startsWith('image/')) return '';
    const image = await loadImage(file);
    return await drawThumbnail({ width: image.naturalWidth, height: image.naturalHeight }, DOCUMENT_THUMBNAIL.height, (canvas, context) => context.drawImage(image, 0, 0, canvas.width, canvas.height));
  } catch (error) {
    console.info('Document thumbnail skipped:', error);
    return '';
  }
}

// --- Rangement dans le dossier partagé -------------------------------------------------------------------------------------

/** Rangement d'un fichier, lu dans son chemin : `documents/<rubrique>/<portée>/<projet>/…`. */
function readStoragePath(storagePath) {
  const parts = String(storagePath || '').split(/[\\/]+/).filter(Boolean);
  const [, rubric, scope, projectId] = parts.slice(parts.indexOf('documents'));
  return { rubric, scope, projectId };
}

/** Range des fichiers dans le dossier partagé ; renvoie les documents à enregistrer. Un fichier lié à un poste y reste. */
async function storeDocumentFiles(files, { scope = 'project', projectId = currentProjectId || 'global', theme = 'General', rubric = 'document-upload' } = {}) {
  const docs = files.filter((file) => !(file instanceof File));
  if (docs.length === files.length) return docs;
  if (!sharedFolderHandle) {
    showToast('Reliez d’abord le dossier partagé dans Réglages : c’est là que les fichiers sont rangés');
    return docs;
  }
  for (const file of files.filter((item) => item instanceof File)) {
    try {
      docs.push({
        docId: uuidv4(), name: file.name, type: file.type || 'application/octet-stream', size: file.size, uploadedAt: Date.now(), data: '',
        ...await window.TaskMDADocumentStorage.writeFile(sharedFolderHandle, file, { rubric, scope, projectId, theme }),
        thumbnailDataUrl: await createDocumentThumbnail(file)
      });
    } catch (error) {
      if (error.name !== 'FileRefusedError') throw error;
      await window.TaskMDAUI.tell('Fichier non ajouté', error.message);
    }
  }
  return docs;
}

/**
 * Range le fichier d'un document selon sa thématique et son projet ; renvoie son nouvel emplacement, ou `{}` s'il reste où il est.
 * `sourceId` : projet où se trouve ce document.
 */
async function relocateDocumentFile(doc, changes, projectId, force = false, sourceId = projectId) {
  if (!sharedFolderHandle || doc.storageMode !== 'fs' || !doc.storagePath) return {};
  const former = readStoragePath(doc.storagePath);
  const theme = changes.theme || doc.theme || 'General';
  const place = { rubric: former.rubric || (projectId ? 'project-doc-upload' : 'global-doc-upload'), scope: projectId ? 'project' : 'global', projectId: projectId || 'global', theme };
  const isSame = (a, b) => normalizeSearch(a) === normalizeSearch(b);
  if (!force && isSame(doc.theme || 'General', theme) && isSame(former.scope || 'project', place.scope) && isSame(former.projectId || 'global', place.projectId)) return {};
  if (await window.TaskMDADocumentStorage.isSealedForOther(sharedFolderHandle, doc.storagePath, sourceId || 'global').catch(() => true)) return {};
  const content = await readDocumentContent(doc);
  if (!content) return {};
  try {
    return { ...await window.TaskMDADocumentStorage.writeDataUrl(sharedFolderHandle, content, { ...place, fileName: changes.name || doc.name || 'document.bin' }), data: '' };
  } catch (error) {
    console.warn('Unable to relocate stored document:', error);
    return {};
  }
}

/** Où ranger un nouveau fichier du document : à côté de l'ancien. */
function readDocumentPlace({ record, projectId, projectName, isAttachment }) {
  return {
    rubric: readStoragePath(record.storagePath).rubric || (isAttachment ? 'task-attachment' : projectId ? 'project-doc' : 'document-edit'),
    scope: projectId ? 'project' : 'global', projectId: projectId || 'global', theme: record.theme || projectName || 'General'
  };
}

// --- Versions ------------------------------------------------------------------------------------------------------------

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
  const [stored] = await runWithLoading(() => storeDocumentFiles([file], readDocumentPlace(item)));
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
  const thumbnailDataUrl = await createDocumentThumbnail(new File([decodeDataUrlToBytes(found.data)], item.record.name, { type: version.type }));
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

/** Images d'une description, à ranger dans les documents du projet. */
function extractDescriptionImageDocs(descriptionHtml = '') {
  const root = coreUtils.parseHtmlInert(sanitizeProjectDescriptionHtml(descriptionHtml));
  return [...root.querySelectorAll('img[src^="data:image/"]')].map((image, index) => {
    const data = image.getAttribute('src');
    const type = (data.match(/^data:([^;]+);base64,/i)?.[1] || 'image/png').toLowerCase();
    const name = image.alt.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').trim() || `description-image-${index + 1}`;
    return {
      imageId: image.dataset.descImageId || uuidv4(), name: /\.[a-z0-9]{2,5}$/i.test(name) ? name : `${name}.${type.split('/')[1]}`,
      type, size: estimateDataUrlBytes(data), data
    };
  });
}

/** Range dans les documents du projet les images de sa description, et en retire celles qui n'y sont plus. */
async function syncDescriptionImagesAsProjectDocs(projectId, state, descriptionHtml) {
  if (!state?.project) return;
  if (sharedFolderHandle && state.project.sharingMode === 'shared' && !projectFolders.get(projectId)) await registerProject(projectId);
  const former = (state.documents || []).filter(({ origin }) => origin === 'project-description-image');
  const images = extractDescriptionImageDocs(descriptionHtml);
  const kept = former.filter((doc) => !doc.descriptionImageId || images.some(({ imageId, data }) => imageId === doc.descriptionImageId && data === doc.data));
  for (const doc of former) if (!kept.includes(doc)) await nexusApi.documents.remove({ projectId, docId: doc.docId }, { system: true });
  for (const { imageId, ...file } of images) {
    if (kept.some((doc) => doc.descriptionImageId === imageId)) continue;
    await nexusApi.documents.create({
      ...file, uploadedAt: Date.now(), linkedTaskIds: [], notes: 'Image intégrée dans la description du projet',
      origin: 'project-description-image', descriptionImageId: imageId
    }, { projectId, system: true });
  }
}

const deleteProjectDocument = (docId) => deleteDocument({ projectId: currentProjectId, docId });
