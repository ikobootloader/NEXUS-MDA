/**
 * Versions d'un document : la liste `versions` les contient toutes, l'actuelle comprise. Celle-ci se reconnaît à son fichier.
 * Deux dépôts simultanés y laissent ainsi chacun le leur. Un document jamais remplacé n'a pas de liste.
 */
(function (global) {
  'use strict';

  const MAX = 10; // au-delà, la plus ancienne est effacée
  const SAME_EDIT = 3600000; // une personne qui enregistre plusieurs fois dans l'heure ne fait qu'une version
  const FILE_FIELDS = ['name', 'type', 'size', 'storageMode', 'storageProvider', 'storagePath', 'storedAt'];

  const pickFile = (source) => Object.fromEntries(FILE_FIELDS.filter((field) => source[field] !== undefined).map((field) => [field, source[field]]));
  const isCurrent = (document, version) => version.storagePath === document.storagePath;
  const lastNumber = (versions) => Math.max(0, ...versions.map(({ number }) => number));

  /** Liste enregistrée, qui a pu être écrite par un autre poste : ce qui n'est pas une version y est ignoré. */
  const read = ({ versions }) => (Array.isArray(versions) ? versions : [])
    .filter((version) => typeof version?.storagePath === 'string' && version.storageMode === 'fs')
    .map((version) => ({ ...version, number: Number(version.number) || 0, savedAt: Number(version.savedAt) || 0 }));

  /** Versions de la plus ancienne à la plus récente. L'actuelle y est ajoutée si aucune version ne la cite. */
  function list(document) {
    const versions = read(document).sort((a, b) => a.number - b.number || a.savedAt - b.savedAt);
    if (document.storageMode !== 'fs' || !document.storagePath || versions.some((version) => isCurrent(document, version))) return versions;
    // L'auteur du document n'a déposé, à coup sûr, que la première.
    const { createdBy = '', createdByName = '' } = versions.length ? {} : document;
    const number = lastNumber(versions) + 1;
    return [...versions, {
      id: `depot-${number}`, number, // le même sur tous les postes, et sans le chemin du fichier, qui paraîtrait encore cité
      ...pickFile(document),
      savedAt: Number(document.uploadedAt || document.createdAt) || 0, savedBy: createdBy, savedByName: createdByName, note: ''
    }];
  }

  /** `isEdit` : contenu modifié dans NEXUS, par opposition à un fichier déposé. */
  function add(document, file, { id, note = '', isEdit = false, savedBy, savedByName }) {
    const versions = list(document);
    const now = Date.now();
    const current = versions.find((version) => isCurrent(document, version));
    if (isEdit && current?.isEdit && current.savedBy === savedBy && now - current.savedAt < SAME_EDIT) {
      return versions.map((version) => (version === current ? { ...current, ...pickFile(file), savedAt: now } : version));
    }
    return [...versions, { id, number: lastNumber(versions) + 1, ...pickFile(file), savedAt: now, savedBy, savedByName, note, isEdit }].slice(-MAX);
  }

  /** Le fichier actuel a été rangé ailleurs : sa version le suit. */
  const follow = (document, file) => read(document).map((version) => (isCurrent(document, version) ? { ...version, ...pickFile(file) } : version));

  const listPaths = (document) => [...new Set([document, ...read(document)].map(({ storagePath }) => storagePath).filter(Boolean))];

  const splitName = (name) => /^(.+?)(\.[^.\s]{1,8})?$/.exec(String(name || 'document')).slice(1);
  /** Le document garde son nom ; son extension suit le fichier. */
  const withExtensionOf = (name, fileName) => `${splitName(name)[0]}${splitName(fileName)[1] || splitName(name)[1] || ''}`;
  const nameWithNumber = (name, version) => withExtensionOf(`${splitName(name)[0]} (version ${version.number})`, version.name || name);

  global.TaskMDADocumentVersions = { MAX, pickFile, isCurrent, read, list, add, follow, listPaths, withExtensionOf, nameWithNumber };
}(window));
