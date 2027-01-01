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
        ...await attachmentsUiRuntime.storeAttachmentFile(file, { rubric: 'task-attachment', scope: 'project', projectId: projectId || 'global', theme })
      });
    } else stored.push({ ...record, docId: uuidv4(), data: await fileToDataUrl(file), uploadedAt: Date.now() });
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

async function readMessageFiles(files, projectId) {
  return attachmentsUiRuntime.readMessageFiles(files, projectId);
}

function resizeImageDataUrl(dataUrl, options = {}) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const srcW = Number(img.naturalWidth || img.width || 0);
        const srcH = Number(img.naturalHeight || img.height || 0);
        if (!srcW || !srcH) {
          resolve(dataUrl);
          return;
        }
        const maxW = Math.max(1, Number(options.maxWidth || 1280));
        const maxH = Math.max(1, Number(options.maxHeight || 1280));
        const scale = Math.min(1, maxW / srcW, maxH / srcH);
        const targetW = Math.max(1, Math.round(srcW * scale));
        const targetH = Math.max(1, Math.round(srcH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff'; // le JPEG n'a pas de transparence
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const outputType = String(options.outputType || 'image/jpeg');
        const quality = Math.max(0.5, Math.min(0.95, Number(options.quality || 0.82)));
        resolve(canvas.toDataURL(outputType, quality));
      } catch (error) {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

async function insertImageFilesIntoDiscussionInput(input, files) {
  return await attachmentsUiRuntime?.insertImageFilesIntoDiscussionInput?.(input, files) || 0;
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(`Impossible de lire le fichier "${file.name}"`));
    reader.readAsDataURL(file);
  });
}
async function getHandlesDb() {
  return openDB('taskmda-handles', 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('handles')) {
        db.createObjectStore('handles', { keyPath: 'key' });
      }
    }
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
    return { problem: getCurrentUserIdAliases().has(linked?.ownerId)
      ? `« ${name} » a été lié depuis un autre de vos postes. Pour l’ouvrir ici, joignez-le.`
      : `« ${name} » est sur le poste de ${linked?.ownerName || 'la personne qui l’a ajouté'} : NEXUS n’en a que le lien. Demandez-lui de le joindre.` };
  }
  const { handle } = row;
  const access = { mode: 'read' };
  try {
    // Chrome oublie cet accord à sa fermeture, et ne le redemande que dans les secondes qui suivent un clic.
    const isAllowed = await handle.queryPermission(access) === 'granted' || await handle.requestPermission(access).catch(() => 'denied') === 'granted';
    if (!isAllowed) return { problem: `Le navigateur demande votre accord pour lire « ${name} ». Ouvrez-le de nouveau, puis acceptez.` };
    return { data: await fileToDataUrl(await handle.getFile()) };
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

function getQuillIndexFromPoint(quill, x, y) {
  const range = document.caretRangeFromPoint?.(x, y);
  const node = range?.startContainer;
  if (!node || node.nodeType !== Node.TEXT_NODE || !quill.root.contains(node)) return null;
  const blot = window.Quill?.find?.(node, true);
  if (!blot || typeof blot.offset !== 'function') return null;
  return blot.offset(quill.scroll) + range.startOffset;
}

/**
 * Fichiers déposés dans le texte : les images y sont insérées, les autres y laissent un lien.
 * @returns {Promise<{ids: Map<File, string>, attachable: File[]}>} fichiers à joindre et identifiants cités dans le texte.
 */
async function insertFilesIntoTaskDescription(event, files) {
  const quill = getTaskQuill();
  const ids = new Map();
  if (!quill) return { ids, attachable: files };
  let index = getQuillIndexFromPoint(quill, event.clientX, event.clientY);
  if (!Number.isFinite(index)) index = quill.getSelection(true)?.index ?? Math.max(0, quill.getLength() - 1);
  for (const file of files) {
    if (String(file.type || '').startsWith('image/')) {
      try {
        const dataUrl = await fileToDataUrl(file);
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
  return !risk || window.TaskMDAUI.askConfirm(`Télécharger « ${name} » ?\nCe type de fichier peut contenir du code. Ne l’ouvrez que si vous l’attendiez, et n’activez pas ses macros sans avoir demandé à la personne qui l’a joint.`, { confirmLabel: 'Télécharger' });
}

async function downloadDataUrl(dataUrl, rawName, mimeType) {
  const fileName = coreUtils.cleanFileName(rawName);
  const href = sanitizeDownloadHref(dataUrl, mimeType);
  if (!href) {
    showToast('Fichier illisible');
    return;
  }
  if (!await confirmDownload(fileName)) return;
  const link = document.createElement('a');
  link.href = href;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

async function downloadFile(file) {
  const fileName = coreUtils.cleanFileName(file.name);
  if (!await confirmDownload(fileName)) return;
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function openTaskInlineAttachment(attachmentId) {
  const pendingFile = taskSheetRuntime.findDraftFile(attachmentId);
  if (pendingFile) {
    downloadFile(pendingFile);
    return;
  }
  const tasks = await getGlobalTasksList();
  for (const task of tasks) {
    const attachment = (task.attachments || []).find((item) => String(item?.id || '') === attachmentId);
    if (!attachment) continue;
    const name = String(attachment.name || 'fichier');
    const type = String(attachment.type || 'application/octet-stream');
    if (String(attachment.storagePath || '').trim()) {
      await openStoredAttachmentFromPath(attachment.storagePath, name, type);
    } else {
      downloadDataUrl(attachment.data || '', name, type);
    }
    return;
  }
  showToast('Pièce jointe introuvable (supprimée ou non encore enregistrée)');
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
