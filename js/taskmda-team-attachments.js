/**
 * Fichiers joints aux tâches et images dans les textes.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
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
  if (file.storagePath) {
    await openStoredAttachmentFromPath(file.storagePath, file.name, file.type);
    return;
  }
  const { data } = await hydrateDocumentDataForRuntime(file);
  downloadDataUrl(data, file.name, file.type);
}

async function readMessageFiles(files = [...document.getElementById('message-files').files], projectId = currentProjectId) {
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
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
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

async function pickLinkedDocuments(options = {}) {
  if (typeof window.showOpenFilePicker !== 'function') {
    showToast('Votre navigateur ne supporte pas la liaison directe de fichiers');
    return [];
  }
  let handles = [];
  try {
    handles = await window.showOpenFilePicker({ multiple: true });
  } catch (error) {
    // Cas normal: fermeture/annulation de la boite de dialogue par l utilisateur.
    if (error?.name === 'AbortError') return [];
    throw error;
  }
  if (!Array.isArray(handles) || handles.length === 0) return [];
  const scope = String(options.scope || 'global').trim() || 'global';
  const projectId = String(options.projectId || 'global').trim() || 'global';
  const rubric = String(options.rubric || 'document-link').trim() || 'document-link';
  const linkedDocs = [];
  const db = await getHandlesDb();
  for (const handle of handles) {
    if (!handle || handle.kind !== 'file') continue;
    const file = await handle.getFile();
    const handleKey = `linked-doc:${Date.now()}:${uuidv4()}`;
    await db.put('handles', {
      key: handleKey,
      handle,
      kind: 'linked-file',
      scope,
      projectId,
      rubric,
      updatedAt: Date.now()
    });
    linkedDocs.push({
      name: String(file?.name || 'Document lié').trim() || 'Document lié',
      type: String(file?.type || 'application/octet-stream').trim() || 'application/octet-stream',
      size: Number(file?.size || 0) || 0,
      data: '',
      storageMode: 'linked-file',
      storageProvider: 'local-fsa',
      storagePath: String(file?.name || '').trim(),
      storedAt: Date.now(),
      linked: {
        provider: 'local-fsa',
        linkMode: 'handle',
        handleKey,
        relativePath: String(file?.name || '').trim(),
        rootAlias: 'manual-file',
        spaceId: 'local'
      }
    });
  }
  return linkedDocs;
}

async function resolveLinkedDocumentDataForRuntime(doc = {}) {
  const linked = doc?.linked && typeof doc.linked === 'object' ? doc.linked : null;
  const handleKey = String(linked?.handleKey || '').trim();
  if (!handleKey) return '';
  const db = await getHandlesDb();
  const row = await db.get('handles', handleKey);
  const handle = row?.handle;
  if (!handle || handle.kind !== 'file') return '';
  const file = await handle.getFile();
  return String(await fileToDataUrl(file) || '');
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

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Lecture du fichier impossible'));
    reader.readAsDataURL(file);
  });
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
        const dataUrl = await readFileAsDataUrl(file);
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

function downloadDataUrl(dataUrl, fileName, mimeType) {
  const href = sanitizeDownloadHref(dataUrl, mimeType);
  if (!href) {
    showToast('Fichier illisible');
    return;
  }
  const link = document.createElement('a');
  link.href = href;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function downloadFile(file) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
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

function insertTextAtCursor(input, text) {
  const insertAtCursor = discussionInputUiRuntime?.insertTextAtCursor;
  if (insertAtCursor) return insertAtCursor(input, text);
  if (!input) return;
  const safeText = String(text || '');
  if (input.isContentEditable) input.textContent = `${String(input.textContent || '')}${safeText}`;
  else input.value = `${String(input.value || '')}${safeText}`;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function setDiscussionInputPlaceholder(input, text) {
  const setPlaceholder = discussionInputUiRuntime?.setDiscussionInputPlaceholder;
  if (setPlaceholder) return setPlaceholder(input, text);
  if (!input) return;
  const value = String(text || '').trim();
  if (input.isContentEditable) input.setAttribute('data-placeholder', value || 'Taper un message...');
  else input.placeholder = value || 'Taper un message...';
}

function getDiscussionInputPlainText(input) {
  const getPlainText = discussionInputUiRuntime?.getDiscussionInputPlainText;
  if (getPlainText) return getPlainText(input);
  if (!input) return '';
  if (input.isContentEditable) return String(input.textContent || '').replace(/\u00a0/g, ' ').trim();
  return String(input.value || '').trim();
}

function getDiscussionInputHtml(input) {
  const getInputHtml = discussionInputUiRuntime?.getDiscussionInputHtml;
  if (getInputHtml) return getInputHtml(input);
  if (!input) return '';
  const raw = input.isContentEditable ? String(input.innerHTML || '') : plainTextToRichHtml(String(input.value || ''));
  return sanitizeProjectDescriptionHtml(raw || '');
}

function clearDiscussionInput(input) {
  const clearInput = discussionInputUiRuntime?.clearDiscussionInput;
  if (clearInput) return clearInput(input);
  if (!input) return;
  if (input.isContentEditable) input.innerHTML = '';
  else input.value = '';
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
