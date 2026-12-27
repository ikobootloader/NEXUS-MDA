/**
 * Démarrage : dépendances, identifiants de ce poste et base locale chiffrée (IndexedDB).
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
 */

// ============================================================================
// TASKMDA TEAM - STANDALONE VERSION
// Toutes les fonctionnalités event-sourcing dans un seul fichier HTML
// ============================================================================

// Vérifier que les dépendances sont chargées
function checkDependencies() {
  if (!window.uuidv4 || !window.idb || !window.marked || !window.TaskMDACoreUtils) {
    console.error('❌ Dépendances manquantes:', {
      uuidv4: !!window.uuidv4,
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
const uuidv4 = window.uuidv4;
const { openDB } = window.idb;
const coreUtils = window.TaskMDACoreUtils;
const {
  normalizeWorkflowActionButtonsMode,
  toCsv,
  formatExportDateTag: coreFormatExportDateTag,
  normalizeSearch,
  normalizeCatalogKey,
  normalizeTaskAutoArchiveMonths: coreNormalizeTaskAutoArchiveMonths,
  normalizeTaskAutoArchiveSettings: coreNormalizeTaskAutoArchiveSettings,
  normalizeProjectPriority,
  getProjectPriorityLabel: coreGetProjectPriorityLabel,
  escapeHtml,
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
  normalizeActionButtonLabel,
  normalizeActionToken,
  addDays,
  getInitials,
  stringToColor,
  normalizeViaAnnuaireLiveDomain,
  normalizeViaAnnuaireDepartmentCode,
  normalizeViaAnnuaireLiveSortKey,
  buildViaAnnuaireLiveResultRef,
  sortViaAnnuaireLiveResults,
  buildViaAnnuairePublicFicheUrl,
  normalizeViaAnnuaireComparableText,
  normalizeViaAnnuaireComparablePhone,
  normalizeViaAnnuaireComparableEmail,
  tokenizeViaAnnuaireComparableText,
  computeViaAnnuaireTokenOverlap,
  buildViaAnnuaireRecommendedAddress,
  computeViaAnnuaireDiceSimilarity,
  normalizeViaAnnuaireRorEndpoint,
  normalizeViaAnnuaireRorSettings,
  extractViaAnnuaireRorEmailFromPayload,
  extractViaAnnuaireRorOrganizationFromPayload,
  extractViaAnnuaireRorTelecomValue,
  extractViaAnnuaireRorOrganizationAddress,
  buildViaAnnuaireRorLookupUrlsFromEndpoint: coreBuildViaAnnuaireRorLookupUrlsFromEndpoint,
  getViaAnnuaireAuditBadgeMeta: coreGetViaAnnuaireAuditBadgeMeta,
  computeViaAnnuaireAuditBreakdown,
  normalizeViaAnnuaireTextForMatch,
  isViaAnnuaireDomainMatch
} = coreUtils;
const APP_DEBUG = localStorage.getItem('taskmda_debug') === '1';

function debugLog(...args) {
  if (!APP_DEBUG) return;
  console.log(...args);
}

// ----------------------------------------------------------------------------
// FRONT MODULE BOUNDARIES (maintenabilite)
// - taskmda-ui.js: helpers UI generiques (modales, editeur, utilitaires visuels)
// - taskmda-theme.js: theming, dark mode, tokens visuels
// - taskmda-notifications.js: centre de notifications + persistance
// - taskmda-tasks.js: rendu/operations taches (listes, kanban, timeline)
// - taskmda-messenger.js, taskmda-feed.js: messagerie et fil d'info
// - taskmda-team.js: orchestration applicative, data flow, synchronisation FSA
// ----------------------------------------------------------------------------

const DB_NAME = 'taskmda-team-standalone';
const DB_VERSION = 23; // + workflowEvolutions (évolutions métier de l'État du SI)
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

/**
 * Initialise la base IndexedDB (singleton).
 * Cette fonction est le point d'entrée de la topologie des stores/index.
 * Toute évolution de schéma doit rester centralisée ici.
 */
async function initDatabase() {
  if (!dbInstance) {
    dbInstance = await openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        // Events store
        if (!db.objectStoreNames.contains('events')) {
          const eventsStore = db.createObjectStore('events', { keyPath: 'eventId' });
          eventsStore.createIndex('timestamp', 'timestamp');
          eventsStore.createIndex('projectId', 'projectId');
          eventsStore.createIndex('projectId_timestamp', ['projectId', 'timestamp']);
        }

        // Processed events
        if (!db.objectStoreNames.contains('processedEvents')) {
          db.createObjectStore('processedEvents', { keyPath: 'eventId' });
        }

        // Snapshots
        if (!db.objectStoreNames.contains('snapshots')) {
          const snapshotsStore = db.createObjectStore('snapshots', { keyPath: 'snapshotId' });
          snapshotsStore.createIndex('projectId', 'projectId');
          snapshotsStore.createIndex('timestamp', 'timestamp');
        }

        // Local state
        if (!db.objectStoreNames.contains('localState')) {
          db.createObjectStore('localState', { keyPath: 'projectId' });
        }

        // Users
        if (!db.objectStoreNames.contains('users')) {
          db.createObjectStore('users', { keyPath: 'userId' });
        }

        // Annuaire local des utilisateurs connus (sync + local)
        if (!db.objectStoreNames.contains('directoryUsers')) {
          const directoryUsers = db.createObjectStore('directoryUsers', { keyPath: 'userId' });
          directoryUsers.createIndex('name', 'name');
          directoryUsers.createIndex('lastSeenAt', 'lastSeenAt');
        }

        // Shared keys (pour chiffrement E2E)
        if (!db.objectStoreNames.contains('sharedKeys')) {
          db.createObjectStore('sharedKeys', { keyPath: 'projectId' });
        }

        // Tâches hors projet (vue transverse)
        if (!db.objectStoreNames.contains('globalTasks')) {
          const globalTasks = db.createObjectStore('globalTasks', { keyPath: 'id' });
          globalTasks.createIndex('createdAt', 'createdAt');
          globalTasks.createIndex('status', 'status');
          globalTasks.createIndex('theme', 'theme');
        }

        // Documents hors projet (classement thématique)
        if (!db.objectStoreNames.contains('globalDocs')) {
          const globalDocs = db.createObjectStore('globalDocs', { keyPath: 'id' });
          globalDocs.createIndex('createdAt', 'createdAt');
          globalDocs.createIndex('theme', 'theme');
        }

        // Informations calendrier hors projet (agenda transverse)
        if (!db.objectStoreNames.contains('globalCalendarItems')) {
          const globalCalendarItems = db.createObjectStore('globalCalendarItems', { keyPath: 'id' });
          globalCalendarItems.createIndex('createdAt', 'createdAt');
          globalCalendarItems.createIndex('date', 'date');
          globalCalendarItems.createIndex('theme', 'theme');
        }

        // Messagerie hors projet (directe entre agents connus)
        if (!db.objectStoreNames.contains('globalMessages')) {
          const globalMessages = db.createObjectStore('globalMessages', { keyPath: 'messageId' });
          globalMessages.createIndex('createdAt', 'createdAt');
          globalMessages.createIndex('conversationId', 'conversationId');
          globalMessages.createIndex('toUserId', 'toUserId');
          globalMessages.createIndex('fromUserId', 'fromUserId');
        }

        // Fil d'information transverse (micro-posts + mentions + references)
        if (!db.objectStoreNames.contains('globalPosts')) {
          const globalPosts = db.createObjectStore('globalPosts', { keyPath: 'postId' });
          globalPosts.createIndex('createdAt', 'createdAt');
          globalPosts.createIndex('authorUserId', 'authorUserId');
        }

        // Notes transverses/privees (hors projet)
        if (!db.objectStoreNames.contains('globalNotes')) {
          const globalNotes = db.createObjectStore('globalNotes', { keyPath: 'noteId' });
          globalNotes.createIndex('createdAt', 'createdAt');
          globalNotes.createIndex('updatedAt', 'updatedAt');
          globalNotes.createIndex('createdBy', 'createdBy');
          globalNotes.createIndex('visibility', 'visibility');
          globalNotes.createIndex('theme', 'theme');
        }

        // Catalogue global des thematiques reutilisables
        if (!db.objectStoreNames.contains('globalThemes')) {
          const globalThemes = db.createObjectStore('globalThemes', { keyPath: 'themeKey' });
          globalThemes.createIndex('name', 'name');
          globalThemes.createIndex('updatedAt', 'updatedAt');
        }

        // Catalogue global des groupes reutilisables
        if (!db.objectStoreNames.contains('globalGroups')) {
          const globalGroups = db.createObjectStore('globalGroups', { keyPath: 'groupKey' });
          globalGroups.createIndex('name', 'name');
          globalGroups.createIndex('updatedAt', 'updatedAt');
        }

        // Registre global des versions logicielles metier
        if (!db.objectStoreNames.contains('softwareVersions')) {
          const softwareVersions = db.createObjectStore('softwareVersions', { keyPath: 'softwareId' });
          softwareVersions.createIndex('softwareName', 'softwareName');
          softwareVersions.createIndex('updatedAt', 'updatedAt');
        }

        // Parametres globaux de l'application (branding + admin)
        if (!db.objectStoreNames.contains('appSettings')) {
          db.createObjectStore('appSettings', { keyPath: 'key' });
        }

        // Workflow: communities/services/groups/agents/tasks/procedures/software/layout/audit
        if (!db.objectStoreNames.contains('workflowCommunities')) {
          const store = db.createObjectStore('workflowCommunities', { keyPath: 'id' });
          store.createIndex('name', 'name');
          store.createIndex('order', 'order');
        }
        if (!db.objectStoreNames.contains('workflowServices')) {
          const store = db.createObjectStore('workflowServices', { keyPath: 'id' });
          store.createIndex('communityId', 'communityId');
          store.createIndex('name', 'name');
        }
        if (!db.objectStoreNames.contains('workflowGroups')) {
          const store = db.createObjectStore('workflowGroups', { keyPath: 'id' });
          store.createIndex('serviceId', 'serviceId');
          store.createIndex('name', 'name');
        }
        if (!db.objectStoreNames.contains('workflowAgents')) {
          const store = db.createObjectStore('workflowAgents', { keyPath: 'id' });
          store.createIndex('serviceId', 'serviceId');
          store.createIndex('displayName', 'displayName');
        }
        if (!db.objectStoreNames.contains('workflowTasks')) {
          const store = db.createObjectStore('workflowTasks', { keyPath: 'id' });
          store.createIndex('serviceId', 'serviceId');
          store.createIndex('ownerAgentId', 'ownerAgentId');
          store.createIndex('status', 'status');
        }
        if (!db.objectStoreNames.contains('workflowProcedures')) {
          const store = db.createObjectStore('workflowProcedures', { keyPath: 'id' });
          store.createIndex('title', 'title');
          store.createIndex('updatedAt', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('workflowSoftware')) {
          const store = db.createObjectStore('workflowSoftware', { keyPath: 'id' });
          store.createIndex('name', 'name');
          store.createIndex('category', 'category');
        }
        if (!db.objectStoreNames.contains('workflowJobTitles')) {
          const store = db.createObjectStore('workflowJobTitles', { keyPath: 'id' });
          store.createIndex('name', 'name');
          store.createIndex('category', 'category');
          store.createIndex('active', 'active');
        }
        if (!db.objectStoreNames.contains('workflowRoles')) {
          const store = db.createObjectStore('workflowRoles', { keyPath: 'id' });
          store.createIndex('name', 'name');
          store.createIndex('serviceId', 'serviceId');
        }
        if (!db.objectStoreNames.contains('workflowProcesses')) {
          const store = db.createObjectStore('workflowProcesses', { keyPath: 'id' });
          store.createIndex('title', 'title');
          store.createIndex('serviceId', 'serviceId');
          store.createIndex('status', 'status');
        }
        if (!db.objectStoreNames.contains('workflowProcessSteps')) {
          const store = db.createObjectStore('workflowProcessSteps', { keyPath: 'id' });
          store.createIndex('processId', 'processId');
          store.createIndex('serviceId', 'serviceId');
          store.createIndex('ownerAgentId', 'ownerAgentId');
        }
        if (!db.objectStoreNames.contains('workflowFlows')) {
          const store = db.createObjectStore('workflowFlows', { keyPath: 'id' });
          store.createIndex('processId', 'processId');
          store.createIndex('fromStepId', 'fromStepId');
          store.createIndex('toStepId', 'toStepId');
        }
        if (!db.objectStoreNames.contains('workflowProcessTemplates')) {
          const store = db.createObjectStore('workflowProcessTemplates', { keyPath: 'id' });
          store.createIndex('name', 'name');
          store.createIndex('serviceId', 'serviceId');
          store.createIndex('updatedAt', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('workflowMetrics')) {
          const store = db.createObjectStore('workflowMetrics', { keyPath: 'id' });
          store.createIndex('metricKey', 'metricKey');
          store.createIndex('periodKey', 'periodKey');
          store.createIndex('updatedAt', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('workflowLayout')) {
          db.createObjectStore('workflowLayout', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('workflowAudit')) {
          const store = db.createObjectStore('workflowAudit', { keyPath: 'id' });
          store.createIndex('createdAt', 'createdAt');
          store.createIndex('entityType', 'entityType');
        }
        if (!db.objectStoreNames.contains('workflowHistory')) {
          const store = db.createObjectStore('workflowHistory', { keyPath: 'id' });
          store.createIndex('createdAt', 'createdAt');
          store.createIndex('entityType_entityId', ['entityType', 'entityId']);
          store.createIndex('action', 'action');
        }
        if (!db.objectStoreNames.contains('workflowPermissionProfiles')) {
          const store = db.createObjectStore('workflowPermissionProfiles', { keyPath: 'id' });
          store.createIndex('softwareId', 'softwareId');
          store.createIndex('name', 'name');
          store.createIndex('updatedAt', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('workflowPermissionAssignments')) {
          const store = db.createObjectStore('workflowPermissionAssignments', { keyPath: 'id' });
          store.createIndex('softwareId', 'softwareId');
          store.createIndex('beneficiaryType', 'beneficiaryType');
          store.createIndex('beneficiaryId', 'beneficiaryId');
          store.createIndex('status', 'status');
          store.createIndex('reviewDate', 'reviewDate');
        }
        if (!db.objectStoreNames.contains('workflowPermissionRequests')) {
          const store = db.createObjectStore('workflowPermissionRequests', { keyPath: 'id' });
          store.createIndex('softwareId', 'softwareId');
          store.createIndex('beneficiaryType', 'beneficiaryType');
          store.createIndex('beneficiaryId', 'beneficiaryId');
          store.createIndex('status', 'status');
          store.createIndex('requestedAt', 'requestedAt');
        }
        if (!db.objectStoreNames.contains('workflowPermissionReviews')) {
          const store = db.createObjectStore('workflowPermissionReviews', { keyPath: 'id' });
          store.createIndex('softwareId', 'softwareId');
          store.createIndex('assignmentId', 'assignmentId');
          store.createIndex('decision', 'decision');
          store.createIndex('reviewedAt', 'reviewedAt');
        }
        if (!db.objectStoreNames.contains('workflowPermissionAudit')) {
          const store = db.createObjectStore('workflowPermissionAudit', { keyPath: 'id' });
          store.createIndex('softwareId', 'softwareId');
          store.createIndex('entityType', 'entityType');
          store.createIndex('createdAt', 'createdAt');
        }
        if (!db.objectStoreNames.contains('workflowContingencyPlans')) {
          const store = db.createObjectStore('workflowContingencyPlans', { keyPath: 'id' });
          store.createIndex('title', 'title');
          store.createIndex('status', 'status');
          store.createIndex('criticality', 'criticality');
          store.createIndex('ownerAgentId', 'ownerAgentId');
          store.createIndex('serviceId', 'serviceId');
          store.createIndex('processId', 'processId');
          store.createIndex('softwareId', 'softwareId');
          store.createIndex('updatedAt', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('workflowContingencyActions')) {
          const store = db.createObjectStore('workflowContingencyActions', { keyPath: 'id' });
          store.createIndex('planId', 'planId');
          store.createIndex('status', 'status');
          store.createIndex('ownerAgentId', 'ownerAgentId');
          store.createIndex('order', 'order');
          store.createIndex('updatedAt', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('workflowContingencyActivations')) {
          const store = db.createObjectStore('workflowContingencyActivations', { keyPath: 'id' });
          store.createIndex('planId', 'planId');
          store.createIndex('status', 'status');
          store.createIndex('startedAt', 'startedAt');
          store.createIndex('closedAt', 'closedAt');
        }
        if (!db.objectStoreNames.contains('workflowContingencyExercises')) {
          const store = db.createObjectStore('workflowContingencyExercises', { keyPath: 'id' });
          store.createIndex('planId', 'planId');
          store.createIndex('result', 'result');
          store.createIndex('exerciseDate', 'exerciseDate');
          store.createIndex('updatedAt', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('workflowContingencyReviews')) {
          const store = db.createObjectStore('workflowContingencyReviews', { keyPath: 'id' });
          store.createIndex('planId', 'planId');
          store.createIndex('status', 'status');
          store.createIndex('reviewDate', 'reviewDate');
          store.createIndex('nextReviewDate', 'nextReviewDate');
        }
        if (!db.objectStoreNames.contains('workflowContingencyAudit')) {
          const store = db.createObjectStore('workflowContingencyAudit', { keyPath: 'id' });
          store.createIndex('planId', 'planId');
          store.createIndex('eventType', 'eventType');
          store.createIndex('createdAt', 'createdAt');
        }

        if (!db.objectStoreNames.contains('rgpdActivities')) {
          const store = db.createObjectStore('rgpdActivities', { keyPath: 'id' });
          store.createIndex('status', 'status');
          store.createIndex('sourceType', 'sourceType');
          store.createIndex('riskLevel', 'riskLevel');
          store.createIndex('updatedAt', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('rgpdAssessments')) {
          const store = db.createObjectStore('rgpdAssessments', { keyPath: 'id' });
          store.createIndex('activityId', 'activityId');
          store.createIndex('createdAt', 'createdAt');
          store.createIndex('confidenceScore', 'confidenceScore');
        }
        if (!db.objectStoreNames.contains('rgpdTemplates')) {
          const store = db.createObjectStore('rgpdTemplates', { keyPath: 'id' });
          store.createIndex('name', 'name');
          store.createIndex('updatedAt', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('rgpdLinks')) {
          const store = db.createObjectStore('rgpdLinks', { keyPath: 'id' });
          store.createIndex('activityId', 'activityId');
          store.createIndex('entityType', 'entityType');
          store.createIndex('entityId', 'entityId');
        }
        if (!db.objectStoreNames.contains('rgpdAudit')) {
          const store = db.createObjectStore('rgpdAudit', { keyPath: 'id' });
          store.createIndex('activityId', 'activityId');
          store.createIndex('createdAt', 'createdAt');
          store.createIndex('action', 'action');
        }
        if (!db.objectStoreNames.contains('rgpdExports')) {
          const store = db.createObjectStore('rgpdExports', { keyPath: 'id' });
          store.createIndex('createdAt', 'createdAt');
          store.createIndex('format', 'format');
        }

        // File Watcher: surveillance de fichiers avec polling
        if (!db.objectStoreNames.contains('fileWatchers')) {
          const store = db.createObjectStore('fileWatchers', { keyPath: 'id' });
          store.createIndex('name', 'name');
          store.createIndex('enabled', 'enabled');
          store.createIndex('createdAt', 'createdAt');
          store.createIndex('createdBy', 'createdBy');
        }
        if (!db.objectStoreNames.contains('fileWatcherSnapshots')) {
          const store = db.createObjectStore('fileWatcherSnapshots', { keyPath: 'id' });
          store.createIndex('watcherId', 'watcherId');
          store.createIndex('filePath', 'filePath');
          store.createIndex('status', 'status');
          store.createIndex('lastCheckedAt', 'lastCheckedAt');
        }
        if (!db.objectStoreNames.contains('fileWatcherEvents')) {
          const store = db.createObjectStore('fileWatcherEvents', { keyPath: 'id' });
          store.createIndex('watcherId', 'watcherId');
          store.createIndex('eventType', 'eventType');
          store.createIndex('detectedAt', 'detectedAt');
          store.createIndex('notified', 'notified');
        }
        if (!db.objectStoreNames.contains('sharedOutbox')) {
          db.createObjectStore('sharedOutbox', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('workflowEvolutions')) {
          db.createObjectStore('workflowEvolutions', { keyPath: 'id' });
        }

        debugLog('Database initialized');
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
const PLAIN_ROW_FIELDS = ['_encrypted', '_isEncrypted', 'projectId', 'timestamp', 'type', 'author'];

/** Jusqu'en décembre 2026, une déconnexion pendant une réception pouvait laisser des lignes en clair : chiffrées une fois pour toutes. */
async function encryptPlainRows() {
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
 * Forme enregistrée d'une ligne : chiffrée, avec certains champs d'index conservés en clair pour les requêtes
 * IndexedDB (ex : events.projectId). Session verrouillée : `encryptForDB` échoue, et rien n'est écrit.
 */
async function encryptRowForStore(storeName, obj, idField, encryptRow = window.TaskMDACrypto.encryptForDB) {
  const encrypted = await encryptRow(obj, idField);
  if (storeName === 'events') {
    encrypted.projectId = String(obj?.projectId || '').trim();
    encrypted.timestamp = Number(obj?.timestamp || 0) || Date.now();
    encrypted.type = String(obj?.type || '').trim();
    encrypted.author = String(obj?.author || '').trim();
  } else if (storeName === 'snapshots') {
    encrypted.projectId = String(obj?.projectId || '').trim();
    encrypted.timestamp = Number(obj?.timestamp || 0) || Date.now();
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
async function getAllFromIndexDecrypted(storeName, indexName, query, idField) {
  return decryptRows(storeName, await getDatabase().getAllFromIndex(storeName, indexName, query), idField);
}
