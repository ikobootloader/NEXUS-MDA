/**
 * Démarrage : dépendances, identifiants de ce poste et base locale chiffrée (IndexedDB).
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

// ============================================================================
// TASKMDA TEAM - STANDALONE VERSION
// Toutes les fonctionnalités event-sourcing dans un seul fichier HTML
// ============================================================================

// Vérifier que les dépendances sont chargées
function checkDependencies() {
  if (!window.idb || !window.marked || !window.TaskMDACoreUtils) {
    console.error('❌ Dépendances manquantes:', {
      idb: !!window.idb,
      marked: !!window.marked,
      TaskMDACoreUtils: !!window.TaskMDACoreUtils
    });
    alert('❌ Erreur: dépendances applicatives non chargées.\n\nVérifiez le dossier local `vendor/` et les scripts `js/`.');
    return false;
  }
  return true;
}

checkDependencies();

// Charger les dépendances
const uuidv4 = () => crypto.randomUUID();
const { openDB } = window.idb;
const coreUtils = window.TaskMDACoreUtils;
const {
  toCsv,
  formatExportDateTag: coreFormatExportDateTag,
  normalizeSearch,
  normalizeCatalogKey,
  normalizeTaskAutoArchiveMonths: coreNormalizeTaskAutoArchiveMonths,
  normalizeProjectPriority,
  getProjectPriorityLabel: coreGetProjectPriorityLabel,
  escapeHtml,
  callAttrs,
  normalizeCalendarYmd,
  parseYmdLocalToDate,
  normalizeSharingMode: coreNormalizeSharingMode,
  normalizeProjectReadAccess: coreNormalizeProjectReadAccess,
  sharingModeLabel,
  toYmd,
  formatFileSize,
  formatDate,
  matchesQuery,
  sanitizeFilenameSegment,
  normalizeTaskStatusValue,
  addDays,
  getInitials,
  stringToColor,
} = coreUtils;
const APP_DEBUG = localStorage.getItem('taskmda_debug') === '1';

function debugLog(...args) {
  if (!APP_DEBUG) return;
  console.log(...args);
}

const DB_NAME = 'taskmda-team-standalone';
const DB_VERSION = 24; // + proposals et proposalAnswers (propositions et avis)
const USER_ID_HISTORY_KEY = 'taskmda_user_id_history';
const LAST_ACCESSED_PROJECT_STORAGE_KEY = 'taskmda_last_accessed_project_id';
const DATA_EXPORT_STORES = {
  events: 'eventId',
  processedEvents: 'eventId',
  snapshots: 'snapshotId',
  localState: 'projectId',
  users: 'userId',
  sharedKeys: 'projectId',
  globalTasks: 'id',
  globalDocs: 'id',
  globalCalendarItems: 'id',
  globalMessages: 'messageId',
  globalPosts: 'postId',
  globalNotes: 'noteId',
  globalThemes: 'themeKey',
  globalGroups: 'groupKey',
  softwareVersions: 'softwareId',
  directoryUsers: 'userId',
  appSettings: 'key',
  workflowCommunities: 'id',
  workflowServices: 'id',
  workflowGroups: 'id',
  workflowAgents: 'id',
  workflowTasks: 'id',
  workflowProcedures: 'id',
  workflowSoftware: 'id',
  workflowJobTitles: 'id',
  workflowRoles: 'id',
  workflowProcesses: 'id',
  workflowProcessSteps: 'id',
  workflowFlows: 'id',
  workflowProcessTemplates: 'id',
  workflowMetrics: 'id',
  workflowLayout: 'id',
  workflowAudit: 'id',
  workflowHistory: 'id',
  workflowPermissionProfiles: 'id',
  workflowPermissionAssignments: 'id',
  workflowPermissionRequests: 'id',
  workflowPermissionReviews: 'id',
  workflowPermissionAudit: 'id',
  workflowContingencyPlans: 'id',
  workflowContingencyActions: 'id',
  workflowContingencyActivations: 'id',
  workflowContingencyExercises: 'id',
  workflowContingencyReviews: 'id',
  workflowContingencyAudit: 'id',
  workflowEvolutions: 'id',
  rgpdActivities: 'id',
  rgpdAssessments: 'id',
  rgpdTemplates: 'id',
  rgpdLinks: 'id',
  rgpdAudit: 'id',
  rgpdExports: 'id',
  proposals: 'id',
  proposalAnswers: 'id',
  sharedOutbox: 'key'
};
let dbInstance = null;
let nexusApi = null; // accès unifié aux données (js/taskmda-api.js)
let currentUserIdAliases = new Set();

function normalizeUserIdList(values) {
  return Array.from(new Set((Array.isArray(values) ? values : [])
    .map((value) => String(value || '').trim())
    .filter(Boolean)));
}

function loadUserIdHistory() {
  try {
    return normalizeUserIdList(JSON.parse(localStorage.getItem(USER_ID_HISTORY_KEY) || '[]'));
  } catch (_) {
    return [];
  }
}

function saveUserIdHistory(values) {
  const normalized = normalizeUserIdList(values);
  localStorage.setItem(USER_ID_HISTORY_KEY, JSON.stringify(normalized));
  return normalized;
}

function rememberUserId(userId) {
  const id = String(userId || '').trim();
  if (!id) return [];
  const merged = saveUserIdHistory([...loadUserIdHistory(), id]);
  currentUserIdAliases = new Set([...currentUserIdAliases, ...merged, id]);
  return merged;
}

function getLastAccessedProjectId() {
  try {
    return String(localStorage.getItem(LAST_ACCESSED_PROJECT_STORAGE_KEY) || '').trim();
  } catch (_) {
    return '';
  }
}

function rememberLastAccessedProjectId(projectId) {
  const normalized = String(projectId || '').trim();
  if (!normalized) return;
  try {
    localStorage.setItem(LAST_ACCESSED_PROJECT_STORAGE_KEY, normalized);
  } catch (_) {}
}

function getCurrentUserIdAliases(userId = getCurrentUserId()) {
  const primary = String(userId || '').trim();
  const aliases = new Set(loadUserIdHistory());
  for (const candidate of currentUserIdAliases) {
    const normalized = String(candidate || '').trim();
    if (normalized) aliases.add(normalized);
  }
  if (primary) aliases.add(primary);
  return aliases;
}

/** Mes seules identités successives : le magasin `users` contient aussi les collègues ajoutés aux projets. */
function refreshCurrentUserIdAliases() {
  currentUserIdAliases = new Set(saveUserIdHistory(Array.from(getCurrentUserIdAliases())));
  return currentUserIdAliases;
}

/** Réglages : les autres identités tenues pour miennes, avec de quoi les reconnaître. */
async function listOtherIdentities() {
  const others = loadUserIdHistory().filter((id) => id !== currentUser.userId);
  const states = others.length ? await getAllDecrypted('localState', 'projectId') : [];
  return others.map((id) => {
    const projects = states
      .filter((state) => state.project && !state.project.deletedAt
        && (state.project.createdBy === id || (state.members || []).some((member) => member.userId === id)))
      .map((state) => state.project.name);
    const more = projects.length > 3 ? ` et ${projects.length - 3} autre${projects.length > 4 ? 's' : ''}` : '';
    return {
      id,
      name: resolveKnownUserIdentity(id).name,
      text: projects.length ? `Projets : ${projects.slice(0, 3).join(', ')}${more}` : 'Aucun projet sur ce poste'
    };
  });
}

async function refreshAfterIdentityChange() {
  await saveEncryptedConfig();
  await renderGlobalSettings();
  await refreshHome();
  if (workspaceMode === 'dashboard') await renderProjects();
}

async function forgetUserIdentity(id) {
  saveUserIdHistory(loadUserIdHistory().filter((known) => known !== id));
  currentUserIdAliases.delete(id);
  await refreshAfterIdentityChange();
  window.TaskMDAUI.showUndo('Identité retirée', {
    undo: async () => {
      rememberUserId(id);
      await refreshAfterIdentityChange();
    }
  });
}

/** Ouvre la base ; un magasin ajouté à `DATA_EXPORT_STORES` se crée en augmentant `DB_VERSION`. */
async function initDatabase() {
  if (!dbInstance) {
    dbInstance = await openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        const createMissing = (storeName, keyPath) => (db.objectStoreNames.contains(storeName) ? null : db.createObjectStore(storeName, { keyPath }));
        // Les lignes étant chiffrées, seul un champ laissé en clair peut servir d'index.
        Object.entries(DATA_EXPORT_STORES).forEach(([storeName, idField]) => {
          const store = createMissing(storeName, idField);
          if (storeName === 'events') store?.createIndex('projectId', 'projectId');
        });
        // Dossiers surveillés, propres à ce poste ; les deux derniers ne servent plus qu'à reprendre les anciennes lignes.
        createMissing('fileWatchers', 'id');
        ['fileWatcherSnapshots', 'fileWatcherEvents'].forEach((storeName) => createMissing(storeName, 'id')?.createIndex('watcherId', 'watcherId'));
      },
      blocked() {
        showToast('Mise à jour en attente : fermez les autres onglets de NEXUS MDA.');
      }
    });
  }
  return dbInstance;
}

/**
 * Retourne l'instance DB initialisée.
 * Lève une erreur explicite si `initDatabase()` n'a pas encore été appelé.
 */
function getDatabase() {
  if (!dbInstance) {
    throw new Error('Database not initialized. Call initDatabase() first.');
  }
  return dbInstance;
}

// ============================================================================
// DATABASE CRYPTO WRAPPERS
// ============================================================================

/**
 * Valide une clé IndexedDB avant accès store.
 * Évite les appels `db.get/delete` avec identifiants invalides.
 */
function isValidIdbKey(key) {
  if (key === null || key === undefined) return false;
  if (typeof key === 'number') return Number.isFinite(key);
  if (key instanceof Date) return Number.isFinite(key.getTime());
  if (Array.isArray(key)) return key.length > 0 && key.every(isValidIdbKey);
  return true;
}

/**
 * Écrit une ligne en base avec chiffrement conditionnel.
 * Conserve certains index en clair quand requis (ex: `events.projectId`).
 */
async function putEncrypted(storeName, obj, idField) {
  const db = getDatabase();
  const key = await runWithLoading(() => withCurrentKey(async () => db.put(storeName, await encryptRowForStore(storeName, obj, idField))));
  nexusApi?.storeChanged(storeName);
  return key;
}

/** Écrit plusieurs lignes, `[magasin, ligne]`, toutes ensemble ou aucune. */
async function putAllEncrypted(rows) {
  const storeNames = [...new Set(rows.map(([storeName]) => storeName))];
  await runWithLoading(() => withCurrentKey(async () => {
    const encrypted = await Promise.all(rows.map(([storeName, row]) => encryptRowForStore(storeName, row, DATA_EXPORT_STORES[storeName])));
    await writeRows(storeNames, (tx) => encrypted.map((row, index) => tx.objectStore(rows[index][0]).put(row)));
  }));
  storeNames.forEach((storeName) => nexusApi?.storeChanged(storeName));
}

// Clé des données de la base, dans la base elle-même : elles ne peuvent changer qu'ensemble. Propre à ce poste.
const KEY_CONFIG_ROW = 'key-config';
const KEY_LOCK = 'taskmda-key';
const readKeyConfig = async () => {
  const config = await getDatabase().get('appSettings', KEY_CONFIG_ROW);
  return config?.saltConfig ? config : null; // recopiée sans être comprise par une version précédente : à ignorer
};
const writeKeyConfig = (config) => getDatabase().put('appSettings', { ...config, key: KEY_CONFIG_ROW });

/** Écriture qui attend la fin d'un changement de mot de passe, refusée si un autre onglet l'a fait : elle serait illisible. */
function withCurrentKey(write) {
  return navigator.locks.request(KEY_LOCK, { mode: 'shared' }, async () => {
    const config = await readKeyConfig();
    if (config && config.saltConfig.saltHex !== window.TaskMDACrypto.getKeyId()) throw new Error('Session verrouillée, ou mot de passe changé dans un autre onglet');
    return write();
  });
}

/** Rechiffre la base pour une nouvelle clé, en une seule transaction. Une ligne illisible reste comme elle est. */
function reencryptDatabase(encryptRow, config) {
  return navigator.locks.request(KEY_LOCK, async () => {
    const db = getDatabase();
    const rows = [];
    for (const [storeName, idField] of Object.entries(DATA_EXPORT_STORES)) {
      for (const stored of await db.getAll(storeName)) {
        const row = stored.key !== KEY_CONFIG_ROW && await window.TaskMDACrypto.decryptFromDB(stored, idField).catch(() => null);
        if (row) rows.push([storeName, await encryptRowForStore(storeName, row, idField, encryptRow)]);
      }
    }
    await writeRows([...Object.keys(DATA_EXPORT_STORES)], (tx) => [
      ...rows.map(([storeName, row]) => tx.objectStore(storeName).put(row)),
      tx.objectStore('appSettings').put({ ...config, key: KEY_CONFIG_ROW })
    ]);
  });
}

/** `queue(tx)` renvoie toutes ses écritures : elles sont validées ensemble, ou pas du tout. */
async function writeRows(storeNames, queue) {
  const tx = getDatabase().transaction(storeNames, 'readwrite');
  let requests;
  try {
    requests = queue(tx);
  } catch (error) {
    tx.abort();
    await tx.done.catch(() => {});
    throw error;
  }
  await Promise.all([...requests, tx.done]);
}

const ROWS_CHECKED_KEY = 'taskmda_rows_checked';
// Les trois derniers étaient laissés en clair jusqu'en décembre 2026.
const PLAIN_ROW_FIELDS = ['_encrypted', '_isEncrypted', 'projectId', 'timestamp', 'type', 'author'];

/**
 * Jusqu'en décembre 2026, une déconnexion pendant une réception pouvait laisser des lignes en clair : chiffrées une fois pour toutes.
 * La clé d'accès à l'Annuaire Santé, dont la page n'existe plus depuis janvier 2027, est effacée.
 */
async function encryptPlainRows() {
  await getDatabase().delete('appSettings', 'viaAnnuaireRorSettings');
  if (localStorage.getItem(ROWS_CHECKED_KEY)) return;
  for (const [storeName, idField] of Object.entries(DATA_EXPORT_STORES)) {
    for (const stored of await getDatabase().getAll(storeName)) {
      const isPlain = !stored._isEncrypted || Object.keys(stored).some((field) => field !== idField && !PLAIN_ROW_FIELDS.includes(field));
      if (!isPlain || stored.key === KEY_CONFIG_ROW) continue;
      const row = await window.TaskMDACrypto.decryptFromDB(stored, idField).catch(() => null);
      if (row) await putEncrypted(storeName, row, idField);
    }
  }
  localStorage.setItem(ROWS_CHECKED_KEY, '1');
}

/**
 * Forme enregistrée d'une ligne : chiffrée, sauf le projet d'un changement, qui sert d'index. Session verrouillée : `encryptForDB` échoue, et rien n'est écrit.
 */
async function encryptRowForStore(storeName, obj, idField, encryptRow = window.TaskMDACrypto.encryptForDB) {
  const encrypted = await encryptRow(obj, idField);
  if (storeName === 'events') {
    encrypted.projectId = obj.projectId;
  }
  return encrypted;
}

/**
 * Remplace le contenu des stores exportables en une seule transaction IndexedDB : toutes les lignes sont
 * chiffrées d'abord, puis vidage et écriture sont validés ensemble. Un échec laisse la base intacte
 * (auparavant : stores vidés puis réécrits ligne par ligne, perte des données en cas d'erreur en cours de route).
 */
async function replaceStoresAtomically(rowsByStore) {
  const storeNames = Object.keys(DATA_EXPORT_STORES);
  await runWithLoading(() => withCurrentKey(async () => {
    const prepared = [];
    for (const [storeName, idField] of Object.entries(DATA_EXPORT_STORES)) {
      const rows = Array.isArray(rowsByStore?.[storeName]) ? rowsByStore[storeName] : [];
      for (const row of rows) prepared.push([storeName, await encryptRowForStore(storeName, row, idField)]);
    }
    const keyConfig = await readKeyConfig();
    if (keyConfig) prepared.push(['appSettings', keyConfig]);
    await writeRows(storeNames, (tx) => [
      ...storeNames.map((storeName) => tx.objectStore(storeName).clear()),
      ...prepared.map(([storeName, row]) => tx.objectStore(storeName).put(row))
    ]);
  }));
  storeNames.forEach((storeName) => nexusApi?.storeChanged(storeName));
}

/**
 * Lecture déchiffrée depuis IndexedDB
 */
async function deleteFromStore(storeName, key) {
  const db = getDatabase();
  await runWithLoading(() => withCurrentKey(() => db.delete(storeName, key)));
  nexusApi?.storeChanged(storeName);
}

const corruptEncryptedRowsReported = new Set();
const cryptoCleanupSummary = {
  detectedByStore: new Map(),
  timer: null
};

/**
 * Agrège puis journalise les entrées illisibles détectées
 * pour limiter le bruit console lors de lots d'entrées illisibles.
 */
function scheduleCryptoCleanupSummaryLog() {
  if (cryptoCleanupSummary.timer) return;
  cryptoCleanupSummary.timer = setTimeout(() => {
    cryptoCleanupSummary.timer = null;
    const detectedEntries = Array.from(cryptoCleanupSummary.detectedByStore.entries());
    if (detectedEntries.length > 0) {
      const total = detectedEntries.reduce((sum, [, count]) => sum + Number(count || 0), 0);
      const detail = detectedEntries.map(([store, count]) => `${store}: ${count}`).join(', ');
      console.warn(`[Crypto] ${total} entrée(s) illisible(s) ignorée(s), conservée(s) en base (${detail})`);
    }
    cryptoCleanupSummary.detectedByStore.clear();
  }, 1200);
}

/**
 * Signale une ligne chiffrée illisible (une fois par session).
 * Aucune suppression : un échec de déchiffrement peut venir d'une clé transitoirement
 * différente (rechiffrement en cours), pas forcément d'une donnée corrompue.
 */
function reportUnreadableEncryptedRow(storeName, key) {
  const safeStore = String(storeName || '').trim();
  const safeKey = String(key || '').trim();
  if (!safeStore || !safeKey) return;
  const marker = `${safeStore}::${safeKey}`;
  if (corruptEncryptedRowsReported.has(marker)) return;
  corruptEncryptedRowsReported.add(marker);
  const detected = Number(cryptoCleanupSummary.detectedByStore.get(safeStore) || 0) + 1;
  cryptoCleanupSummary.detectedByStore.set(safeStore, detected);
  scheduleCryptoCleanupSummaryLog();
}

/** Ligne déchiffrée ; `null` si elle est illisible (signalée, jamais effacée) ou si la session est verrouillée. */
async function decryptRow(storeName, row, idField) {
  if (!row || !window.TaskMDACrypto.isUnlocked()) return null;
  try {
    return await window.TaskMDACrypto.decryptFromDB(row, idField);
  } catch {
    reportUnreadableEncryptedRow(storeName, row[idField]);
    return null;
  }
}

async function decryptRows(storeName, rows, idField) {
  const readable = await Promise.all(rows.filter((row) => row.key !== KEY_CONFIG_ROW).map((row) => decryptRow(storeName, row, idField)));
  return readable.filter(Boolean);
}

async function getDecrypted(storeName, id, idField) {
  return isValidIdbKey(id) ? decryptRow(storeName, await getDatabase().get(storeName, id), idField) : null;
}

/**
 * Lit toutes les lignes d'un store et déchiffre à la volée.
 * Les lignes corrompues sont exclues du résultat.
 */
async function getAllDecrypted(storeName, idField) {
  let rows = [];
  try {
    rows = await getDatabase().getAll(storeName);
  } catch (error) {
    if (error?.name !== 'NotFoundError') throw error;
    console.warn(`[IndexedDB] store introuvable: ${storeName}`);
  }
  return decryptRows(storeName, rows, idField);
}

/**
 * Lecture indexée + déchiffrement à la volée.
 * Variante optimisée pour les requêtes par index IndexedDB.
 */
