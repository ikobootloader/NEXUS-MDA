/**
 * Fichiers joints aux tâches et images dans les textes.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

/** Range les fichiers d'une tâche dans le dossier partagé, ou dans la tâche si aucun dossier n'est relié. */
async function storeTaskFiles(records, { projectId, theme }) {
  const stored = [];
  for (const { file, ...record } of records) {
    if (!file) stored.push(record);
    else if (canUseSharedFilesystemDocumentStorage()) {
      stored.push({
        ...record,
        data: '',
        ...await window.TaskMDADocumentStorage.writeFile(sharedFolderHandle, file, { rubric: 'task-attachment', scope: 'project', projectId: projectId || 'global', theme })
      });
    } else stored.push({ ...record, docId: uuidv4(), data: await coreUtils.readAsDataUrl(file), uploadedAt: Date.now() });
  }
  return stored;
}

function linkTaskDocument(projectId, docId, linkedTaskIds) {
  return nexusApi.documents.update({ projectId, docId }, { linkedTaskIds }, { system: true });
}

/** Aperçu dans la fiche du document si le format s'y prête, téléchargement sinon et hors projet. */
async function openTaskFile(file, { projectId, taskId, ...source }) {
  if (file.file) {
    downloadFile(file.file);
    return;
  }
  if (projectId && isDocumentPreviewable(file)) {
    const back = taskId && (() => openGlobalTaskDetails(buildGlobalTaskRef({ sourceType: 'project', sourceProjectId: projectId, taskId })));
    await openDocumentByRef(encodeDocumentPreviewRef({ ...source, taskId }, projectId), back);
    return;
  }
  await downloadStoredFile(file);
}

/** Télécharge un fichier rangé dans le dossier partagé, lié à ce poste, ou gardé dans la fiche. */
async function downloadStoredFile(file) {
  if (file.storagePath && file.storageMode !== 'linked-file') {
    await openStoredAttachmentFromPath(file.storagePath, file.name, file.type);
    return;
  }
  const { data, problem } = await hydrateDocumentDataForRuntime(file);
  if (problem) showToast(problem);
  else downloadDataUrl(data, file.name, file.type);
}

/** Image d'un fichier ou d'une adresse `data:`, prête à être dessinée ; une image illisible est une erreur. */
async function loadImage(source) {
  const url = source instanceof Blob ? URL.createObjectURL(source) : source;
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    return image;
  } finally {
    if (url !== source) URL.revokeObjectURL(url);
  }
}

const INLINE_IMAGE_SIZE = 1280;
const isImageFile = ({ type }) => /^image\//i.test(type || '');
const describeFile = ({ name, size, type }) => ({ name: name || 'piece-jointe', size: size || 0, type: type || 'application/octet-stream' });

/** Fichier gardé dans le message même ; une image y est réduite, en JPEG. */
async function readInlineFile(file) {
  const original = { ...describeFile(file), data: await coreUtils.readAsDataUrl(file) };
  const image = isImageFile(file) && await loadImage(original.data).catch(() => null);
  if (!image?.naturalWidth) return original;
  const scale = Math.min(1, INLINE_IMAGE_SIZE / image.naturalWidth, INLINE_IMAGE_SIZE / image.naturalHeight);
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(image.naturalWidth * scale) || 1, height: Math.round(image.naturalHeight * scale) || 1 });
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff'; // le JPEG n'a pas de transparence
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const data = canvas.toDataURL('image/jpeg', 0.82);
  return { name: `${original.name.replace(/(?!^)\.[^.]*$/, '')}.jpg`, size: estimateDataUrlBytes(data), type: 'image/jpeg', data };
}

/** Fichiers d'un message : déposés dans le dossier partagé ; sans lui, une image part dans le message, réduite. */
async function readMessageFiles(files, projectId) {
  if (!sharedFolderHandle && !files.every(isImageFile)) throw new Error('Versement indisponible: liez un dossier partagé.');
  const attachments = [];
  const rejected = [];
  for (const file of files) {
    try {
      attachments.push(sharedFolderHandle
        ? { ...describeFile(file), data: '', ...await window.TaskMDADocumentStorage.writeFile(sharedFolderHandle, file, { rubric: 'message-attachment', scope: 'project', projectId: projectId || 'global', theme: 'Messages' }) }
        : await readInlineFile(file));
    } catch (error) {
      rejected.push(error.name === 'FileRefusedError' ? error.message : `"${file.name}" est illisible`);
    }
  }
  if (rejected.length) showToast(`⚠ Pièce jointe ignorée: ${rejected[0]}${rejected.length > 1 ? ` (+${rejected.length - 1})` : ''}`);
  return attachments;
}

/** Images collées ou déposées dans la zone de message ; renvoie leur nombre. */
async function insertImageFilesIntoDiscussionInput(input, files) {
  let inserted = 0;
  for (const file of [...files].filter(isImageFile)) {
    const image = await readInlineFile(file).catch(() => null); // une image illisible n'empêche pas les autres
    if (!image) continue;
    insertHtmlAtCursor(input, `<p><img src="${escapeHtml(image.data)}" alt="${escapeHtml((file.name || 'image').slice(0, 120))}" class="desc-img-align-center discussion-inline-image" data-desc-image-width="58" style="width:58%;max-width:100%;height:auto"></p>`);
    inserted += 1;
  }
  return inserted;
}

async function getHandlesDb() {
  return openDB('taskmda-handles', 1, {
    upgrade(db) { if (!db.objectStoreNames.contains('handles')) db.createObjectStore('handles', { keyPath: 'key' }); }
  });
}

/** Fichiers choisis sur ce poste, à lier sans les copier : NEXUS ne garde que l'accès à chacun, dans ce navigateur. */
async function pickLinkedDocuments() {
  if (typeof window.showOpenFilePicker !== 'function') {
    showToast('Votre navigateur ne supporte pas la liaison directe de fichiers');
    return [];
  }
  let handles;
  try {
    handles = await window.showOpenFilePicker({ multiple: true });
  } catch (error) {
    if (error.name === 'AbortError') return []; // choix abandonné
    throw error;
  }
  const db = await getHandlesDb();
  return Promise.all(handles.map(async (handle) => {
    const { name, type, size } = await handle.getFile();
    const handleKey = `linked-doc:${uuidv4()}`;
    await db.put('handles', { key: handleKey, handle, updatedAt: Date.now() });
    return {
      name, type: type || 'application/octet-stream', size, data: '', storageMode: 'linked-file', storagePath: name, storedAt: Date.now(),
      linked: { handleKey, ownerId: currentUser.userId, ownerName: currentUser.name }
    };
  }));
}

/** Contenu d'un fichier lié : `{ data }`, ou `{ problem }` qui dit pourquoi il ne s'ouvre pas et quoi faire. */
async function readLinkedFile({ name, linked }) {
  const row = linked?.handleKey && await (await getHandlesDb()).get('handles', linked.handleKey);
  if (!row) {
    return { problem: isMyUserId(linked?.ownerId)
      ? `« ${name} » a été lié depuis un autre de vos postes. Pour l’ouvrir ici, joignez-le.`
      : `« ${name} » est sur le poste de ${linked?.ownerName || 'la personne qui l’a ajouté'} : NEXUS n’en a que le lien. Demandez-lui de le joindre.` };
  }
  const { handle } = row;
  const access = { mode: 'read' };
  try {
    // Chrome oublie cet accord à sa fermeture, et ne le redemande que dans les secondes qui suivent un clic.
    const isAllowed = await handle.queryPermission(access) === 'granted' || await handle.requestPermission(access).catch(() => 'denied') === 'granted';
    if (!isAllowed) return { problem: `Le navigateur demande votre accord pour lire « ${name} ». Ouvrez-le de nouveau, puis acceptez.` };
    return { data: await coreUtils.readAsDataUrl(await handle.getFile()) };
  } catch (error) {
    console.warn('Fichier lié illisible:', error);
    return { problem: error.name === 'NotFoundError' ? `« ${name} » a été déplacé, renommé ou supprimé. Liez-le de nouveau.` : `« ${name} » est illisible. Est-il ouvert dans un autre logiciel ?` };
  }
}

// Fichier joint cité dans le texte d'une tâche: référence persistante dans la description.
const TASK_INLINE_ATTACHMENT_HREF_PREFIX = '#task-attachment:';

function buildTaskInlineAttachmentHref(attachmentId) {
  return `${TASK_INLINE_ATTACHMENT_HREF_PREFIX}${attachmentId}`;
}

function parseTaskInlineAttachmentId(href) {
  const raw = String(href || '').trim();
  if (!raw.startsWith(TASK_INLINE_ATTACHMENT_HREF_PREFIX)) return '';
  const id = raw.slice(TASK_INLINE_ATTACHMENT_HREF_PREFIX.length);
  return /^[a-z0-9-]{1,80}$/i.test(id) ? id : '';
}

/** Position dans le texte d'un point de l'écran ; `null` hors du texte. */
function getQuillIndexFromPoint(quill, x, y) {
  const { startContainer: node, startOffset } = document.caretRangeFromPoint(x, y) || {};
  if (node?.nodeType !== Node.TEXT_NODE || !quill.root.contains(node)) return null;
  const blot = window.Quill.find(node, true);
  return blot ? blot.offset(quill.scroll) + startOffset : null;
}

/**
 * Fichiers déposés dans le texte : les images y sont insérées, les autres y laissent un lien.
 * @returns {Promise<{ids: Map<File, string>, attachable: File[]}>} fichiers à joindre et identifiants cités dans le texte.
 */
async function insertFilesIntoTaskDescription(event, files) {
  const quill = getTaskQuill();
  const ids = new Map();
  if (!quill) return { ids, attachable: files };
  let index = getQuillIndexFromPoint(quill, event.clientX, event.clientY) ?? quill.getSelection(true)?.index ?? Math.max(0, quill.getLength() - 1);
  for (const file of files) {
    if (String(file.type || '').startsWith('image/')) {
      try {
        const dataUrl = await coreUtils.readAsDataUrl(file);
        quill.insertEmbed(index, 'image', dataUrl, 'user');
        index += 1;
      } catch (error) {
        showToast(`Image illisible : ${file.name}`);
        continue;
      }
    } else {
      const attachmentId = uuidv4();
      ids.set(file, attachmentId);
      const label = `📎 ${file.name}`;
      quill.insertText(index, label, { link: buildTaskInlineAttachmentHref(attachmentId) }, 'user');
      index += label.length;
    }
    quill.insertText(index, ' ', { link: false }, 'user');
    index += 1;
  }
  quill.setSelection(index, 0, 'user');
  // Sans dossier relié, une image est déjà enregistrée dans le texte.
  return { ids, attachable: canUseSharedFilesystemDocumentStorage() ? files : files.filter((file) => ids.has(file)) };
}

/** Un fichier reçu peut être un piège : un programme n'est jamais téléchargé, un document qui peut contenir du code l'est après une question. */
async function confirmDownload(name) {
  const risk = coreUtils.describeFileRisk(name);
  if (risk === 'program') {
    await window.TaskMDAUI.tell('Téléchargement bloqué', `« ${name} » est un programme. Un programme reçu peut prendre le contrôle du poste : NEXUS ne le télécharge pas.`);
    return false;
  }
  const advice = risk === 'page'
    ? 'Ouvert dans le navigateur, ce fichier peut se comporter comme une page web, et lire l’espace où sont gardées les données de NEXUS. Regardez-le plutôt dans l’aperçu de NEXUS, où il ne peut rien faire ; ne l’ouvrez que si vous savez d’où il vient.'
    : 'Ce type de fichier peut contenir du code. Ne l’ouvrez que si vous l’attendiez, et n’activez pas ses macros sans avoir demandé à la personne qui l’a joint.';
  return !risk || window.TaskMDAUI.askConfirm(`Télécharger « ${name} » ?\n${advice}`, { confirmLabel: 'Télécharger' });
}

/** Enregistre un fichier sur ce poste, après le contrôle de `confirmDownload`. `href` : adresse `data:` ou `blob:` déjà vérifiée. */
async function saveOnDisk(href, rawName) {
  const name = coreUtils.cleanFileName(rawName);
  if (!await confirmDownload(name)) return;
  const link = Object.assign(document.createElement('a'), { href, download: name });
  document.body.append(link);
  link.click();
  link.remove();
}

async function downloadDataUrl(dataUrl, name, type) {
  const href = sanitizeDownloadHref(dataUrl, type);
  if (href) await saveOnDisk(href, name);
  else showToast('Fichier illisible');
}

async function downloadFile(file) {
  const url = URL.createObjectURL(file);
  await saveOnDisk(url, file.name);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function openTaskInlineAttachment(attachmentId) {
  const pending = taskSheetRuntime.findDraftFile(attachmentId);
  if (pending) {
    await downloadFile(pending);
    return;
  }
  const attachment = (await getGlobalTasksList()).flatMap((task) => task.attachments || []).find(({ id }) => id === attachmentId);
  if (attachment) await downloadStoredFile(attachment);
  else showToast('Pièce jointe introuvable (supprimée ou non encore enregistrée)');
}

/** Écrit dans la zone de message, là où se trouve le curseur. */
function insertTextAtCursor(input, text) {
  input.focus();
  const selection = window.getSelection();
  const node = document.createTextNode(text);
  if (selection.rangeCount) {
    const range = selection.getRangeAt(0);
    range.deleteContents();
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
  } else input.appendChild(node);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function clearDiscussionInput(input) {
  input.innerHTML = '';
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
