/** Fichiers rangés dans `documents/`, sous le dossier partagé : écriture, lecture, chiffrement et effacement. */
(function (global) {
  'use strict';

  const ROOT = 'documents';
  // Première ligne d'un fichier chiffré : elle dit de quel projet il est, ou `global` hors projet.
  const SEAL_MARK = 'NEXUS-MDA-CHIFFRE-1 ';
  const { describeFileRisk, normalizeSearch, parseDataUrl, readAsDataUrl, toYmd } = global.TaskMDACoreUtils;

  /**
   * `encrypt(owner, fichier)` renvoie le contenu chiffré, ou `null` si rien ne le protège ;
   * `decrypt(owner, octets, onFormerKey)` renvoie le contenu d'origine, et appelle `onFormerKey` si une ancienne clé l'a ouvert.
   */
  let protection = null;

  const toFolderName = (value, fallback) => normalizeSearch(value).trim().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || fallback;
  const toFileName = (name) => String(name || '').trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').slice(0, 180) || `document-${Date.now()}.bin`;
  const splitPath = (path) => String(path || '').split(/[\\/]/).map((part) => part.trim()).filter(Boolean);

  /** Dossiers puis nom d'un fichier joint ; `null` hors de `documents/`. Un chemin reçu ne doit mener ni aux échanges de l'équipe, ni à ses réglages. */
  function readDocumentPath(path) {
    const parts = splitPath(path);
    return parts.length > 1 && parts[0] === ROOT && parts.every((part) => part !== '.' && part !== '..' && !part.includes(':')) ? parts : null;
  }

  async function openFolder(root, names, create = false) {
    let folder = root;
    for (const name of names) folder = await folder.getDirectoryHandle(name, { create });
    return folder;
  }

  /** Fichier désigné par son chemin ; `null` sans dossier partagé ou hors de `documents/`. */
  async function findFile(root, path) {
    const parts = root && readDocumentPath(path);
    return parts ? (await openFolder(root, parts.slice(0, -1))).getFileHandle(parts.at(-1)) : null;
  }

  /** Nom encore libre dans ce dossier : « note.pdf », puis « note (2).pdf ». */
  async function findFreeName(folder, name) {
    const [, base, extension = ''] = /^(.+?)(\.[^.]+)?$/.exec(name);
    for (let number = 1; number < 5000; number += 1) {
      const candidate = number === 1 ? name : `${base} (${number})${extension}`;
      if (await folder.getFileHandle(candidate).then(() => false, () => true)) return candidate;
    }
    return `${base}-${Date.now()}${extension}`;
  }

  // --- Chiffrement -------------------------------------------------------------------------------------------------------

  async function seal(file, owner) {
    const content = await protection?.encrypt(owner, file);
    return content ? new Blob([`${SEAL_MARK}${owner}\n`, content]) : null;
  }

  async function readSealedOwner(file) {
    const head = await file.slice(0, 300).text();
    return head.startsWith(SEAL_MARK) ? head.slice(SEAL_MARK.length, head.indexOf('\n')) : '';
  }

  /** Contenu d'origine d'un fichier, chiffré ou non. */
  async function openSealed(file, onFormerKey) {
    const owner = await readSealedOwner(file);
    if (!owner) return file;
    const start = new Blob([`${SEAL_MARK}${owner}\n`]).size;
    return new Blob([await protection.decrypt(owner, await file.slice(start).arrayBuffer(), onFormerKey)]);
  }

  async function isFileSealed(root, path) {
    const handle = await findFile(root, path);
    return !handle || Boolean(await readSealedOwner(await handle.getFile())); // hors de `documents/`, rien à chiffrer
  }

  /** Chiffre sur place un fichier déjà présent avec la clé actuelle, s'il ne l'est pas déjà. Il est relu avec succès avant d'être remplacé. */
  async function sealStoredFile(root, path, owner) {
    const handle = await findFile(root, path);
    if (!handle) return;
    const file = await handle.getFile();
    let isCurrent = await readSealedOwner(file) === owner;
    const content = await openSealed(file, () => { isCurrent = false; });
    const sealed = !isCurrent && await seal(content, owner);
    if (!sealed) return;
    await openSealed(sealed);
    await writeContent(handle, sealed);
  }

  // --- Lecture, écriture, effacement ---------------------------------------------------------------------------------------

  /** Écrit un contenu entier ; en cas d'échec, le fichier précédent reste intact. */
  async function writeContent(handle, content) {
    const writable = await handle.createWritable();
    try {
      await writable.write(content);
    } catch (error) {
      await writable.abort().catch(() => {});
      throw error;
    }
    await writable.close();
  }

  /** Range un fichier selon `{ rubric, scope, projectId, theme }`. Chiffré, il ne laisse voir ni son contenu, ni son nom, ni sa thématique. */
  async function writeFile(root, file, { rubric, scope, projectId, theme } = {}) {
    // Chiffré, il échapperait à l'antivirus du serveur.
    if (describeFileRisk(file.name) === 'program') {
      throw Object.assign(new Error(`« ${file.name} » est un programme : NEXUS n’en garde pas dans le dossier partagé.`), { name: 'FileRefusedError' });
    }
    const sealed = await seal(file, projectId || 'global');
    const folders = [
      ROOT, toFolderName(rubric, 'misc'), toFolderName(scope, 'global'), toFolderName(projectId, 'none'), sealed ? 'chiffre' : toFolderName(theme, 'general'),
      ...toYmd(new Date()).split('-')
    ];
    const folder = await openFolder(root, folders, true);
    const name = await findFreeName(folder, sealed ? `${crypto.randomUUID()}.nexus` : toFileName(file.name));
    await writeContent(await folder.getFileHandle(name, { create: true }), sealed || file);
    return { storageMode: 'fs', storageProvider: 'shared-folder', storagePath: [...folders, name].join('/'), storedAt: Date.now() };
  }

  async function writeDataUrl(root, dataUrl, { fileName, ...place } = {}) {
    const content = parseDataUrl(dataUrl);
    if (!content) throw new Error('invalid-data-url');
    return writeFile(root, new File([content.bytes], toFileName(fileName), { type: content.type }), place);
  }

  async function readFile(root, path) {
    const handle = await findFile(root, path);
    return handle ? openSealed(await handle.getFile()) : null;
  }

  async function readDataUrl(root, path, type) {
    const file = await readFile(root, path);
    return file?.size ? readAsDataUrl(new Blob([file], { type: file.type || type || 'application/octet-stream' })) : '';
  }

  async function removeFile(root, path) {
    const parts = root && readDocumentPath(path);
    if (!parts) return false;
    await (await openFolder(root, parts.slice(0, -1))).removeEntry(parts.at(-1));
    return true;
  }

  global.TaskMDADocumentStorage = {
    useProtection(next) { protection = next; },
    readFile, writeContent, isFileSealed, sealStoredFile, writeFile, writeDataUrl, readDataUrl, removeFile
  };
}(window));
