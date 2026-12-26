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
      normalizeWorkflowActionButtonsMode: coreNormalizeWorkflowActionButtonsMode,
      escapeCsvValue: coreEscapeCsvValue,
      toCsv: coreToCsv,
      formatExportDateTag: coreFormatExportDateTag,
      normalizeSearch: coreNormalizeSearch,
      normalizeCatalogKey: coreNormalizeCatalogKey,
      normalizeTaskAutoArchiveMonths: coreNormalizeTaskAutoArchiveMonths,
      normalizeTaskAutoArchiveSettings: coreNormalizeTaskAutoArchiveSettings,
      normalizeProjectPriority: coreNormalizeProjectPriority,
      getProjectPriorityLabel: coreGetProjectPriorityLabel,
      escapeHtml: coreEscapeHtml,
      normalizeCalendarYmd: coreNormalizeCalendarYmd,
      parseYmdLocalToDate: coreParseYmdLocalToDate,
      normalizeSharingMode: coreNormalizeSharingMode,
      normalizeProjectReadAccess: coreNormalizeProjectReadAccess,
      sharingModeLabel: coreSharingModeLabel,
      toYmd: coreToYmd,
      formatFileSize: coreFormatFileSize,
      formatDate: coreFormatDate,
      matchesQuery: coreMatchesQuery,
      sanitizeFilenameSegment: coreSanitizeFilenameSegment,
      normalizeTaskStatusValue: coreNormalizeTaskStatusValue,
      normalizeActionButtonLabel: coreNormalizeActionButtonLabel,
      normalizeActionToken: coreNormalizeActionToken,
      addDays: coreAddDays,
      getInitials: coreGetInitials,
      stringToColor: coreStringToColor,
      normalizeViaAnnuaireLiveDomain: coreNormalizeViaAnnuaireLiveDomain,
      normalizeViaAnnuaireDepartmentCode: coreNormalizeViaAnnuaireDepartmentCode,
      normalizeViaAnnuaireLiveSortKey: coreNormalizeViaAnnuaireLiveSortKey,
      buildViaAnnuaireLiveResultRef: coreBuildViaAnnuaireLiveResultRef,
      sortViaAnnuaireLiveResults: coreSortViaAnnuaireLiveResults,
      buildViaAnnuairePublicFicheUrl: coreBuildViaAnnuairePublicFicheUrl,
      normalizeViaAnnuaireComparableText: coreNormalizeViaAnnuaireComparableText,
      normalizeViaAnnuaireComparablePhone: coreNormalizeViaAnnuaireComparablePhone,
      normalizeViaAnnuaireComparableEmail: coreNormalizeViaAnnuaireComparableEmail,
      tokenizeViaAnnuaireComparableText: coreTokenizeViaAnnuaireComparableText,
      computeViaAnnuaireTokenOverlap: coreComputeViaAnnuaireTokenOverlap,
      buildViaAnnuaireRecommendedAddress: coreBuildViaAnnuaireRecommendedAddress,
      computeViaAnnuaireDiceSimilarity: coreComputeViaAnnuaireDiceSimilarity,
      normalizeViaAnnuaireRorEndpoint: coreNormalizeViaAnnuaireRorEndpoint,
      normalizeViaAnnuaireRorSettings: coreNormalizeViaAnnuaireRorSettings,
      extractViaAnnuaireRorEmailFromOrganization: coreExtractViaAnnuaireRorEmailFromOrganization,
      extractViaAnnuaireRorEmailFromPayload: coreExtractViaAnnuaireRorEmailFromPayload,
      extractViaAnnuaireRorOrganizationFromPayload: coreExtractViaAnnuaireRorOrganizationFromPayload,
      extractViaAnnuaireRorTelecomValue: coreExtractViaAnnuaireRorTelecomValue,
      extractViaAnnuaireRorOrganizationAddress: coreExtractViaAnnuaireRorOrganizationAddress,
      buildViaAnnuaireRorLookupUrlsFromEndpoint: coreBuildViaAnnuaireRorLookupUrlsFromEndpoint,
      getViaAnnuaireAuditBadgeMeta: coreGetViaAnnuaireAuditBadgeMeta,
      computeViaAnnuaireAuditBreakdown: coreComputeViaAnnuaireAuditBreakdown,
      normalizeViaAnnuaireTextForMatch: coreNormalizeViaAnnuaireTextForMatch,
      matchesViaAnnuaireAnyToken: coreMatchesViaAnnuaireAnyToken,
      isViaAnnuaireDomainMatch: coreIsViaAnnuaireDomainMatch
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

    // ============================================================================
    // MODULE 1: DATABASE (IndexedDB)
    // ============================================================================

    const DB_NAME = 'taskmda-team-standalone';
    const DB_VERSION = 22; // + sharedOutbox (envois en attente vers le dossier partagé)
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
      rgpdActivities: 'id',
      rgpdAssessments: 'id',
      rgpdTemplates: 'id',
      rgpdLinks: 'id',
      rgpdAudit: 'id',
      rgpdExports: 'id',
      fileWatchers: 'id',
      fileWatcherSnapshots: 'id',
      fileWatcherEvents: 'id',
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
      const key = await runWithLoading(async () => db.put(storeName, await encryptRowForStore(storeName, obj, idField)));
      nexusApi?.storeChanged(storeName);
      return key;
    }

    /**
     * Forme enregistrée d'une ligne : chiffrée si la session est déverrouillée (sinon telle quelle), avec certains
     * champs d'index conservés en clair pour les requêtes IndexedDB sur des stores chiffrés (ex : events.projectId).
     */
    async function encryptRowForStore(storeName, obj, idField) {
      if (!window.TaskMDACrypto || !window.TaskMDACrypto.isUnlocked()) return obj;
      const encrypted = await window.TaskMDACrypto.encryptForDB(obj, idField);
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
      const prepared = [];
      for (const [storeName, idField] of Object.entries(DATA_EXPORT_STORES)) {
        const rows = Array.isArray(rowsByStore?.[storeName]) ? rowsByStore[storeName] : [];
        const storedRows = [];
        for (const row of rows) storedRows.push(await encryptRowForStore(storeName, row, idField));
        prepared.push([storeName, storedRows]);
      }
      await runWithLoading(async () => {
        const tx = getDatabase().transaction(prepared.map(([storeName]) => storeName), 'readwrite');
        const requests = [];
        try {
          prepared.forEach(([storeName, storedRows]) => {
            const store = tx.objectStore(storeName);
            requests.push(store.clear());
            storedRows.forEach((row) => requests.push(store.put(row)));
          });
        } catch (error) {
          tx.abort();
          await tx.done.catch(() => {});
          throw error;
        }
        await Promise.all([...requests, tx.done]);
      });
      prepared.forEach(([storeName]) => nexusApi?.storeChanged(storeName));
    }

    /**
     * Lecture déchiffrée depuis IndexedDB
     */
    async function deleteFromStore(storeName, key) {
      const db = getDatabase();
      await runWithLoading(async () => db.delete(storeName, key));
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

    /**
     * Lit une ligne puis déchiffre si nécessaire.
     * En cas d'échec de déchiffrement, la ligne est ignorée et signalée.
     */
    async function getDecrypted(storeName, id, idField) {
      if (!isValidIdbKey(id)) return null;
      const db = getDatabase();
      const obj = await db.get(storeName, id);

      if (!obj) return null;

      if (window.TaskMDACrypto && window.TaskMDACrypto.isUnlocked() && obj._isEncrypted) {
        try {
          return await window.TaskMDACrypto.decryptFromDB(obj, idField);
        } catch (error) {
          reportUnreadableEncryptedRow(storeName, id);
          return null;
        }
      } else {
        return obj;
      }
    }

    /**
     * Lit toutes les lignes d'un store et déchiffre à la volée.
     * Les lignes corrompues sont exclues du résultat.
     */
    async function getAllDecrypted(storeName, idField) {
      const db = getDatabase();
      let objs = [];
      try {
        objs = await db.getAll(storeName);
      } catch (error) {
        if (error?.name === 'NotFoundError') {
          console.warn(`[IndexedDB] store introuvable: ${storeName}`);
          return [];
        }
        throw error;
      }

      if (!objs || objs.length === 0) return [];

      if (window.TaskMDACrypto && window.TaskMDACrypto.isUnlocked()) {
        const rows = await Promise.all(
          objs.map(obj => {
            if (obj._isEncrypted) {
              return window.TaskMDACrypto.decryptFromDB(obj, idField)
                .catch(() => {
                  reportUnreadableEncryptedRow(storeName, String(obj?.[idField] || obj?.id || obj?.key || 'unknown'));
                  return null;
                });
            }
            return obj;
          })
        );
        return rows.filter(Boolean);
      } else {
        return objs;
      }
    }

    /**
     * Lecture indexée + déchiffrement à la volée.
     * Variante optimisée pour les requêtes par index IndexedDB.
     */
    async function getAllFromIndexDecrypted(storeName, indexName, query, idField) {
      const db = getDatabase();
      const objs = await db.getAllFromIndex(storeName, indexName, query);

      if (!objs || objs.length === 0) return [];

      if (window.TaskMDACrypto && window.TaskMDACrypto.isUnlocked()) {
        const rows = await Promise.all(
          objs.map(obj => {
            if (obj._isEncrypted) {
              return window.TaskMDACrypto.decryptFromDB(obj, idField)
                .catch(() => {
                  reportUnreadableEncryptedRow(storeName, String(obj?.[idField] || obj?.id || obj?.key || 'unknown'));
                  return null;
                });
            }
            return obj;
          })
        );
        return rows.filter(Boolean);
      } else {
        return objs;
      }
    }

    // ============================================================================
    // MODULE 2: EVENT TYPES
    // ============================================================================

    const EventTypes = {
      CREATE_PROJECT: 'CREATE_PROJECT',
      UPDATE_PROJECT: 'UPDATE_PROJECT',
      DELETE_PROJECT: 'DELETE_PROJECT',
      CREATE_TASK: 'CREATE_TASK',
      UPDATE_TASK: 'UPDATE_TASK',
      DELETE_TASK: 'DELETE_TASK',
      SEND_MESSAGE: 'SEND_MESSAGE',
      UPDATE_MESSAGE: 'UPDATE_MESSAGE',
      DELETE_MESSAGE: 'DELETE_MESSAGE',
      ADD_MEMBER: 'ADD_MEMBER',
      REMOVE_MEMBER: 'REMOVE_MEMBER',
      CREATE_INVITE: 'CREATE_INVITE',
      UPDATE_INVITE: 'UPDATE_INVITE',
      CREATE_GROUP: 'CREATE_GROUP',
      UPDATE_GROUP: 'UPDATE_GROUP',
      DELETE_GROUP: 'DELETE_GROUP',
      CREATE_USER_GROUP: 'CREATE_USER_GROUP',
      UPDATE_USER_GROUP: 'UPDATE_USER_GROUP',
      DELETE_USER_GROUP: 'DELETE_USER_GROUP',
      ADD_THEME: 'ADD_THEME',
      REMOVE_THEME: 'REMOVE_THEME',
      CREATE_DOCUMENT: 'CREATE_DOCUMENT',
      UPDATE_DOCUMENT: 'UPDATE_DOCUMENT',
      DELETE_DOCUMENT: 'DELETE_DOCUMENT',
      CREATE_NOTE: 'CREATE_NOTE',
      UPDATE_NOTE: 'UPDATE_NOTE',
      DELETE_NOTE: 'DELETE_NOTE',
      CREATE_EPIC: 'CREATE_EPIC',
      UPDATE_EPIC: 'UPDATE_EPIC',
      DELETE_EPIC: 'DELETE_EPIC',
      CREATE_FEATURE: 'CREATE_FEATURE',
      UPDATE_FEATURE: 'UPDATE_FEATURE',
      DELETE_FEATURE: 'DELETE_FEATURE',
      MOVE_FEATURE_TO_EPIC: 'MOVE_FEATURE_TO_EPIC',
      MOVE_TASK_TO_FEATURE: 'MOVE_TASK_TO_FEATURE',
      LOCK_RESOURCE: 'LOCK_RESOURCE',
      UNLOCK_RESOURCE: 'UNLOCK_RESOURCE'
    };

    const DEFAULT_LOCK_TTL_MS = 10 * 60 * 1000;

    /**
     * Purge les verrous expirés d'une map de verrous ressources.
     * Utilisé pour maintenir un état local cohérent sans cleanup global coûteux.
     */
    function pruneResourceLocksMap(lockMap, now = Date.now()) {
      const source = (lockMap && typeof lockMap === 'object') ? lockMap : {};
      const next = {};
      Object.entries(source).forEach(([key, value]) => {
        if (!value || typeof value !== 'object') return;
        const expiresAt = Number(value.expiresAt || 0);
        if (!Number.isFinite(expiresAt) || expiresAt <= now) return;
        next[key] = value;
      });
      return next;
    }

    // ============================================================================
    // MODULE 3: EVENT STORE
    // ============================================================================

    /**
     * Fabrique un événement normalisé (event-sourcing) avec métadonnées runtime.
     */
    function createEvent(type, projectId, author, payload) {
      return {
        eventId: uuidv4(),
        type,
        projectId,
        author,
        timestamp: Date.now(),
        payload,
        metadata: {
          appVersion: '3.0-standalone',
          clientId: getCurrentClientId()
        }
      };
    }

    /**
     * Pipeline de publication d'événement:
     * 1) persistance locale,
     * 2) traitement immédiat (projection état).
     */
    async function publishEvent(event) {
      const state = await getDecrypted('localState', event.projectId, 'projectId');
      if (state) {
        const touched = event.payload?.changes && readTouchedItems(state, event);
        if (touched) event.payload = { ...event.payload, touched };
        event.timestamp = Math.max(event.timestamp, eventOrder.getMinTime(state, event));
      }
      // Sauvegarder localement (chiffré)
      await putEncrypted('events', event, 'eventId');

      // Traiter immédiatement
      await processEvent(event);

      debugLog('Event published:', event.type);
    }

    /**
     * Traite un événement idempotent:
     * - ignore les replays déjà marqués,
     * - applique l'événement à l'état projeté,
     * - marque l'événement comme traité.
     */
    const eventOrder = window.TaskMDAEventOrder;
    let stateUpdateQueue = Promise.resolve();

    /** Un seul changement d'état à la fois, tous onglets confondus : deux écritures simultanées s'écraseraient. */
    function queueStateUpdate(work) {
      const done = stateUpdateQueue.then(() => navigator.locks.request('taskmda-state', work));
      stateUpdateQueue = done.catch(() => {});
      return done;
    }

    async function processEvent(event) {
      const db = getDatabase();

      // Vérifier si déjà traité (pas besoin de déchiffrer, juste vérifier l'existence)
      const processed = await db.get('processedEvents', event.eventId);
      if (processed) {
        if (event?.type === EventTypes.CREATE_TASK) {
          const taskId = String(event?.payload?.taskId || '').trim();
          const eventId = String(event?.eventId || '').trim();
          if (taskId && eventId && !duplicateCreateEventReplayLogged.has(eventId)) {
            registerDuplicateTaskCreateDiagnostic(taskId, event, 'duplicate-event-id-replay');
            duplicateCreateEventReplayLogged.add(eventId);
          }
        }
        return;
      }

      const isApplied = await queueStateUpdate(async () => {
        // Pris entre-temps par une relecture du projet, ou par un autre onglet.
        if (await db.get('processedEvents', event.eventId)) return false;
        const result = await applyEventToState(event);
        await putEncrypted('processedEvents', { eventId: event.eventId, processedAt: Date.now() }, 'eventId');
        return result;
      });
      if (isApplied) {
        await ingestDirectoryFromEvent(event);
        await maybeNotifyCollaboratorEvent(event);
      }

      debugLog('Event processed:', event.type);
    }

    /** Archivage d'un projet sur ce poste, dans la même file que les événements pour ne pas en écraser un. */
    function writeProjectArchive(projectId, changes) {
      return queueStateUpdate(async () => {
        const state = await getProjectState(projectId, { ignoreAccessCheck: true });
        await putEncrypted('localState', { ...state, project: { ...state.project, ...changes } }, 'projectId');
      });
    }

    async function mirrorCreationEventToGlobalFeed(event, state) {
      if (!event || !state?.project || state.project.deletedAt) return;
      const isProjectCreate = event.type === EventTypes.CREATE_PROJECT;
      const isTaskCreate = event.type === EventTypes.CREATE_TASK;
      if (!isProjectCreate && !isTaskCreate) return;
      if (!hasProjectAccess(state)) return;

      const sourceEventId = String(event.eventId || '').trim();
      if (!sourceEventId) return;
      const postId = `auto-event-${sourceEventId}`;
      const existing = await getDecrypted('globalPosts', postId, 'postId');
      if (existing) return;

      const projectName = String(state.project.name || 'Projet').trim() || 'Projet';
      const authorUserId = String(event.author || '').trim();
      const authorIdentity = resolveKnownUserIdentity(authorUserId, fallbackDirectoryName(authorUserId));
      const authorName = authorIdentity?.name || fallbackDirectoryName(authorUserId);

      const refs = [{ type: 'project', id: event.projectId, label: projectName }];
      let content = `Nouveau projet créé: ${projectName}`;
      let autoKind = 'project-created';

      if (isTaskCreate) {
        const taskId = String(event.payload?.taskId || '').trim();
        const createdTask = (state.tasks || []).find((task) => String(task.taskId || '') === taskId);
        const taskTitle = String(createdTask?.title || event.payload?.title || 'Tâche').trim() || 'Tâche';
        const taskRef = buildGlobalTaskRef({
          sourceType: 'project',
          sourceProjectId: event.projectId,
          taskId,
          id: null
        });
        refs.push({ type: 'task', id: taskRef, label: `${taskTitle} • ${projectName}` });
        content = taskTitle;
        autoKind = 'task-created';
      }

      // Toute l'équipe lit le fil du dossier partagé : seul un projet qu'elle peut lire y est annoncé.
      const announce = getSharedFolderName() !== null && isOpenToTeam(state.project);
      const autoPost = {
        postId,
        authorUserId,
        authorName,
        content,
        mentions: [],
        refs,
        createdAt: Number(event.timestamp || Date.now()),
        source: announce ? 'shared' : 'local',
        isAuto: true,
        autoKind,
        sourceEventId
      };

      // Réécrite par un collègue, l'annonce porterait la mauvaise signature : seul son auteur l'envoie.
      await nexusApi.posts.saveRecord(autoPost, { share: announce && authorUserId === currentUser.userId });
      if (isGlobalFeedViewActive()) {
        await renderGlobalFeed();
      }
    }

    const isOpenToTeam = ({ sharingMode, readAccess }) => normalizeSharingMode(sharingMode, 'private') === 'shared' && normalizeProjectReadAccess(readAccess) === 'public';

    /** Mes annonces de projets que l'équipe ne peut pas lire quittent le dossier : elles étaient envoyées jusqu'en décembre 2026. */
    async function withdrawPrivateAnnouncements() {
      for (const post of await getAllDecrypted('globalPosts', 'postId')) {
        const projectId = post.isAuto && post.source === 'shared' && !post.deletedAt && post.refs?.find(({ type }) => type === 'project')?.id;
        if (!projectId || post.authorUserId !== currentUser.userId) continue;
        const state = await getDecrypted('localState', projectId, 'projectId');
        if (state?.project && !isOpenToTeam(state.project)) await nexusApi.posts.remove(post.postId, { system: true, silent: true });
      }
    }

    /** L'annonce automatique d'une tâche disparaît du fil avec elle ; elle n'est retirée du dossier que si elle y était. */
    async function removeTaskAnnouncement(task) {
      const ref = buildGlobalTaskRef(task);
      const post = (await getAllDecrypted('globalPosts', 'postId')).find((item) => item.isAuto && !item.deletedAt
        && item.autoKind === 'task-created' && item.refs?.some(({ type, id }) => type === 'task' && id === ref));
      if (!post) return;
      if (post.source === 'local') await deleteFromStore('globalPosts', post.postId);
      else await nexusApi.posts.remove(post.postId, { system: true, silent: true });
      if (isGlobalFeedViewActive()) await renderGlobalFeed();
    }

    /**
     * Applique un événement à l'état local projeté (`localState`).
     * Cœur du moteur event-sourcing côté client.
     */
    const CHANGED_ITEM_ID_FIELDS = ['taskId', 'featureId', 'epicId', 'docId', 'noteId', 'messageId', 'inviteId', 'groupId', 'userId'];

    /** Champs modifiés par un événement, et date du dernier changement connu de chacun (`state.fieldTimes`). */
    function readFieldTimes(state, { type, payload, author }) {
      let fields = Object.keys(payload?.changes || {});
      if (type === EventTypes.ADD_MEMBER && payload.role) fields = ['role'];
      if (type.startsWith('MOVE_')) fields = ['parent'];
      if (type === EventTypes.UPDATE_MESSAGE && 'reaction' in payload) fields = [`reaction:${author}`];
      const idField = CHANGED_ITEM_ID_FIELDS.find((field) => payload?.[field]);
      const key = `${type}:${idField ? payload[idField] : ''}`;
      return { key, fields, times: state?.fieldTimes?.[key] || {} };
    }

    /** Élément visé par un événement dont les listes se fusionnent élément par élément. */
    function findItemWithLists(state, { type, payload }) {
      if (type === EventTypes.UPDATE_TASK) return state?.tasks?.find((task) => task.taskId === payload.taskId);
      if (type === EventTypes.UPDATE_NOTE) return state?.notes?.find((note) => note.noteId === payload.noteId);
      if (type === EventTypes.UPDATE_USER_GROUP) return state?.userGroups?.find((group) => group.groupId === payload.groupId);
      if (type !== EventTypes.UPDATE_DOCUMENT) return null;
      return [...(state?.documents || []), ...(state?.removedDocuments || [])].find((doc) => doc.docId === payload.docId);
    }

    /** Pour chaque liste modifiée, clés des éléments que l'auteur a ajoutés, modifiés ou retirés. */
    function readTouchedItems(state, event) {
      const item = findItemWithLists(state, event);
      const lists = item ? Object.entries(event.payload.changes).filter(([, value]) => Array.isArray(value)) : [];
      return lists.length
        ? Object.fromEntries(lists.map(([field, value]) => [field, window.TaskMDAListMerge.getChangedKeys(item[field], value)]))
        : null;
    }

    /** Reporte une liste reçue : chaque élément garde son changement le plus récent. Met à jour `times` et l'ordre retenu. */
    function mergeReceivedList(state, key, field, current, event, times) {
      const { getKeys, mergeItems } = window.TaskMDAListMerge;
      const source = event.payload.changes[field];
      // Sans `touched` (ancienne version), la liste reçue remplace tout ce qui est plus ancien qu'elle.
      const touched = event.payload.touched?.[field];
      const timeOf = (itemKey) => Math.max(times[`${field}/${itemKey}`] || 0, times[field] || 0);
      const keys = (touched || [...new Set([...getKeys(current), ...getKeys(source)])]).filter((itemKey) => timeOf(itemKey) <= event.timestamp);
      if (touched) keys.forEach((itemKey) => { times[`${field}/${itemKey}`] = event.timestamp; });
      else times[field] = Math.max(times[field] || 0, event.timestamp);
      const known = state.listOrders?.[key]?.[field];
      const order = known?.time > event.timestamp ? known : { time: event.timestamp, keys: getKeys(source) };
      state.listOrders = { ...state.listOrders, [key]: { ...state.listOrders?.[key], [field]: order } };
      return mergeItems(current, source, keys, { order: order.keys, timeOf });
    }

    /**
     * Le changement le plus récent d'un champ, ou d'un élément de liste, l'emporte sur tous les postes, quel que soit
     * l'ordre d'arrivée. Renvoie l'événement sans ses champs dépassés, ou `null` s'il n'en reste rien.
     */
    function keepLatestChanges(state, event) {
      const { key, fields, times: knownTimes } = readFieldTimes(state, event);
      if (!fields.length) return event;
      const times = { ...knownTimes };
      const item = findItemWithLists(state, event);
      const lists = item ? fields.filter((field) => Array.isArray(event.payload.changes[field])) : [];
      const merged = Object.fromEntries(lists.map((field) => [field, mergeReceivedList(state, key, field, item[field], event, times)]));
      const kept = fields.filter((field) => !lists.includes(field) && !(times[field] > event.timestamp));
      kept.forEach((field) => { times[field] = event.timestamp; });
      state.fieldTimes = { ...state.fieldTimes, [key]: times };
      if (kept.length === fields.length) return event;
      if (event.type === EventTypes.ADD_MEMBER) return { ...event, payload: { ...event.payload, role: '', roleKey: '' } };
      if (!kept.length && !lists.length) return null;
      const changes = { ...Object.fromEntries(kept.map((field) => [field, event.payload.changes[field]])), ...merged };
      if (merged.assignees && event.payload.touched) {
        // Le responsable principal est le premier de la liste.
        changes.assignee = merged.assignees[0]?.name || '';
        changes.assigneeUserId = merged.assignees[0]?.userId || null;
      }
      return { ...event, payload: { ...event.payload, changes } };
    }

    async function applyEventToState(event) {
      const state = await getDecrypted('localState', event.projectId, 'projectId') || await createEmptyProjectState(event.projectId);
      const isApplied = await foldEvent(state, event);
      await putEncrypted('localState', state, 'projectId');
      return isApplied;
    }

    async function createEmptyProjectState(projectId, creatorId = null) {
      return {
        projectId,
        creatorId: creatorId || (await getDecrypted('sharedKeys', projectId, 'projectId'))?.creatorId || null,
        tasks: [],
        messages: [],
        members: [],
        invites: [],
        groups: [],
        userGroups: [],
        themes: [],
        documents: [],
        notes: [],
        epics: [],
        features: [],
        resourceLocks: {},
        project: null
      };
    }

    /**
     * Applique un changement à `state`. Renvoie `false` s'il est refusé, ou s'il vise un élément absent du projet.
     * `isNew` : faux pour un changement déjà appliqué, relu ; le catalogue des thématiques et le fil d'info l'ont déjà reçu.
     */
    async function foldEvent(state, receivedEvent, isNew = true) {
      if (!Array.isArray(state.tasks)) state.tasks = [];
      if (!Array.isArray(state.messages)) state.messages = [];
      if (!Array.isArray(state.members)) state.members = [];
      if (!Array.isArray(state.invites)) state.invites = [];
      if (!Array.isArray(state.groups)) state.groups = [];
      if (!Array.isArray(state.userGroups)) state.userGroups = [];
      if (!Array.isArray(state.themes)) state.themes = [];
      if (!Array.isArray(state.documents)) state.documents = [];
      if (!Array.isArray(state.notes)) state.notes = [];
      if (!Array.isArray(state.epics)) state.epics = [];
      if (!Array.isArray(state.features)) state.features = [];
      if (!state.resourceLocks || typeof state.resourceLocks !== 'object') state.resourceLocks = {};
      state.resourceLocks = pruneResourceLocksMap(state.resourceLocks);
      window.TaskMDAHierarchy?.ensureStateShape?.(state);
      const themesToUpsert = [];
      const registerTheme = (rawTheme) => {
        extractThemeTokens(rawTheme).forEach((theme) => {
          if (!state.themes.find(t => normalizeSearch(t) === normalizeSearch(theme))) {
            state.themes.push(theme);
          }
          if (!themesToUpsert.some(t => normalizeSearch(t) === normalizeSearch(theme))) {
            themesToUpsert.push(theme);
          }
        });
      };

      const reason = await rights.check(state, receivedEvent);
      if (eventOrder.needsReplay(state, receivedEvent, reason)) projectsToReplay.set(receivedEvent.projectId, 0);
      eventOrder.noteReceived(state, receivedEvent);
      if (reason || eventOrder.isTargetUnknown(state, receivedEvent)) {
        eventOrder.setAside(state, receivedEvent, reason);
        return false;
      }
      rights.keepFormerAssignees(state, receivedEvent);
      const event = keepLatestChanges(state, receivedEvent);
      if (!event) return true;

      // Appliquer selon le type
      switch (event.type) {
        case EventTypes.CREATE_PROJECT:
          state.project = {
            projectId: event.projectId,
            ...event.payload,
            createdBy: event.author,
            createdAt: event.timestamp
          };
          break;
        case EventTypes.UPDATE_PROJECT:
          if (state.project) {
            state.project = { ...state.project, ...event.payload.changes, updatedAt: Math.max(state.project.updatedAt || 0, event.timestamp) };
          }
          break;

        case EventTypes.DELETE_PROJECT:
          if (state.project) {
            state.project = { ...state.project, deletedAt: event.timestamp, status: 'deleted' };
          }
          break;

        case EventTypes.CREATE_TASK:
        {
          const createdTask = {
            taskId: event.payload.taskId || uuidv4(),
            ...event.payload,
            createdBy: event.payload.createdBy || event.author,
            createdAt: event.timestamp
          };
          const normalizedTaskId = String(createdTask.taskId || '').trim();
          if (normalizedTaskId && state.tasks.some((task) => String(task?.taskId || '').trim() === normalizedTaskId)) {
            registerDuplicateTaskCreateDiagnostic(normalizedTaskId, event, 'duplicate-task-id');
            break;
          }
          if (normalizeTaskStatusValue(createdTask.status) === 'termine') {
            createdTask.completedAt = Number(createdTask.completedAt || event.timestamp) || event.timestamp;
          } else {
            delete createdTask.completedAt;
          }
          state.tasks.push(createdTask);
        }
          registerTheme(event.payload?.theme);
          break;

        case EventTypes.UPDATE_TASK:
          state.tasks = state.tasks.map((t) => {
            if (t.taskId !== event.payload.taskId) return t;
            const nextTask = { ...t, ...event.payload.changes, updatedAt: Math.max(t.updatedAt || 0, event.timestamp) };
            const nextStatus = normalizeTaskStatusValue(nextTask.status);
            const prevStatus = normalizeTaskStatusValue(t.status);
            const isArchiveTransition = Number(nextTask.archivedAt || event.payload?.changes?.archivedAt || 0) > 0;
            if (prevStatus !== 'termine' && nextStatus === 'termine' && !isArchiveTransition) {
              const transition = buildTaskStatusTransitionChanges(t, nextStatus, {
                nowTs: Number(event.timestamp || Date.now()) || Date.now(),
                archivedAt: Number(nextTask.archivedAt || 0) || 0
              });
              if (transition.recurringRolloverApplied) {
                return {
                  ...nextTask,
                  ...transition.changes
                };
              }
            }
            if (nextStatus === 'termine') {
              if (prevStatus !== 'termine') {
                queueTaskCompletionFx({
                  sourceType: 'project',
                  projectId: event.projectId,
                  taskId: nextTask.taskId,
                  eventTs: event.timestamp
                });
                nextTask.completedAt = Number(event.payload.changes?.completedAt) || event.timestamp;
              } else if (!(Number(nextTask.completedAt || 0) > 0)) {
                nextTask.completedAt = Number(t.completedAt || event.timestamp) || event.timestamp;
              }
            } else {
              delete nextTask.completedAt;
            }
            return nextTask;
          });
          registerTheme(event.payload?.changes?.theme);
          break;

        case EventTypes.DELETE_TASK:
          state.tasks = state.tasks.filter(t => t.taskId !== event.payload.taskId);
          break;

        case EventTypes.SEND_MESSAGE:
          state.messages.push({ messageId: event.eventId, author: event.author, ...event.payload, timestamp: event.timestamp });
          break;

        case EventTypes.UPDATE_MESSAGE:
          if ('reaction' in event.payload) {
            state.messages = state.messages.map((m) => (m.messageId === event.payload.messageId
              ? { ...m, reactions: window.TaskMDAListMerge.setReaction(normalizeMessageReactions(m.reactions), event.author, String(event.payload.reaction || '')) }
              : m));
            break;
          }
          state.messages = state.messages.map(m =>
            m.messageId === event.payload.messageId
              ? {
                  ...m,
                  ...(event.payload.changes && typeof event.payload.changes === 'object'
                    ? event.payload.changes
                    : { content: event.payload.content }),
                  editedAt: (
                    (event.payload.changes && typeof event.payload.changes === 'object' && Object.prototype.hasOwnProperty.call(event.payload.changes, 'content'))
                    || typeof event.payload.content === 'string'
                  ) ? event.timestamp : m.editedAt
                }
              : m
          );
          break;

        case EventTypes.DELETE_MESSAGE:
          state.messages = state.messages.filter(m => m.messageId !== event.payload.messageId);
          break;

        case EventTypes.ADD_MEMBER:
          state.removedMembers = (state.removedMembers || []).filter((m) => m.userId !== event.payload.userId
            && (!m.displayName || normalizeSearch(m.displayName) !== normalizeSearch(event.payload.displayName)));
          if (!state.members.find(m => m.userId === event.payload.userId)) {
            state.members.push({
              ...event.payload,
              ...readMemberRole(event.payload),
              joinedAt: event.timestamp
            });
          } else {
            state.members = state.members.map((member) => {
              if (member.userId !== event.payload.userId) return member;
              const merged = {
                ...member,
                ...(event.payload.role ? readMemberRole(event.payload) : {})
              };
              const nextDisplayName = String(event.payload?.displayName || '').trim();
              if (nextDisplayName) merged.displayName = nextDisplayName;
              return merged;
            });
          }
          if (state.project) {
            const creatorId = String(state.project.createdBy || '').trim();
            const memberId = String(event.payload?.userId || '').trim();
            const nextDisplayName = String(event.payload?.displayName || '').trim();
            if (creatorId && memberId && creatorId === memberId && nextDisplayName) {
              state.project.createdByName = nextDisplayName;
            }
          }
          break;

        case EventTypes.REMOVE_MEMBER:
          state.removedMembers = [
            ...(state.removedMembers || []).filter((m) => m.userId !== event.payload.userId),
            { userId: event.payload.userId, displayName: state.members.find(m => m.userId === event.payload.userId)?.displayName || '', at: event.timestamp }
          ];
          state.members = state.members.filter(m => m.userId !== event.payload.userId);
          state.userGroups = state.userGroups.map(g => ({
            ...g,
            memberUserIds: (g.memberUserIds || []).filter(id => id !== event.payload.userId)
          }));
          break;

        case EventTypes.CREATE_INVITE:
          if (!state.invites.find(i => i.inviteId === event.payload.inviteId)) {
            state.invites.push({ ...event.payload, invitedAt: event.timestamp });
          }
          break;

        case EventTypes.UPDATE_INVITE:
          state.invites = state.invites.map(inv =>
            inv.inviteId === event.payload.inviteId
              ? { ...inv, ...event.payload.changes, updatedAt: Math.max(inv.updatedAt || 0, event.timestamp) }
              : inv
          );
          break;

        case EventTypes.CREATE_GROUP:
          if (!state.groups.find(g => g.groupId === event.payload.groupId)) {
            state.groups.push({ ...event.payload, createdAt: event.timestamp });
          }
          break;

        case EventTypes.UPDATE_GROUP:
          state.groups = state.groups.map(g =>
            g.groupId === event.payload.groupId
              ? { ...g, ...event.payload.changes, updatedAt: Math.max(g.updatedAt || 0, event.timestamp) }
              : g
          );
          break;

        case EventTypes.DELETE_GROUP:
          state.groups = state.groups.filter(g => g.groupId !== event.payload.groupId);
          state.tasks = state.tasks.map(t => t.groupId === event.payload.groupId ? { ...t, groupId: null } : t);
          break;

        case EventTypes.CREATE_USER_GROUP:
          if (!state.userGroups.find(g => g.groupId === event.payload.groupId)) {
            state.userGroups.push({
              groupId: event.payload.groupId,
              name: event.payload.name,
              memberUserIds: Array.isArray(event.payload.memberUserIds) ? [...new Set(event.payload.memberUserIds)] : [],
              createdAt: event.timestamp
            });
          }
          break;

        case EventTypes.UPDATE_USER_GROUP:
          state.userGroups = state.userGroups.map(g =>
            g.groupId === event.payload.groupId
              ? { ...g, ...event.payload.changes, updatedAt: Math.max(g.updatedAt || 0, event.timestamp) }
              : g
          );
          break;

        case EventTypes.DELETE_USER_GROUP:
          state.userGroups = state.userGroups.filter(g => g.groupId !== event.payload.groupId);
          break;

        case EventTypes.ADD_THEME:
          registerTheme(event.payload?.theme);
          break;

        case EventTypes.REMOVE_THEME:
          extractThemeTokens(event.payload.theme).forEach((removedTheme) => {
            state.themes = state.themes.filter(t => normalizeSearch(t) !== normalizeSearch(removedTheme));
          });
          break;

        case EventTypes.CREATE_DOCUMENT:
          if (![...state.documents, ...(state.removedDocuments || [])].find(d => d.docId === event.payload.docId)) {
            state.documents.push({
              ...event.payload,
              createdBy: event.author,
              createdAt: event.timestamp
            });
            registerTheme(event.payload?.theme);
          }
          break;

        case EventTypes.UPDATE_DOCUMENT: {
          const documents = [...state.documents, ...(state.removedDocuments || [])].map((d) =>
            d.docId === event.payload.docId
              ? { ...d, ...(event.payload.changes || {}), updatedAt: Math.max(d.updatedAt || 0, event.timestamp) }
              : d
          );
          // La corbeille est tenue à part : un document retiré disparaît ainsi de toutes les lectures.
          state.documents = documents.filter((d) => !d.removedAt);
          state.removedDocuments = documents.filter((d) => d.removedAt);
          registerTheme(event.payload?.changes?.theme);
          break;
        }

        case EventTypes.DELETE_DOCUMENT:
          state.documents = state.documents.filter(d => d.docId !== event.payload.docId);
          state.removedDocuments = (state.removedDocuments || []).filter(d => d.docId !== event.payload.docId);
          break;

        case EventTypes.CREATE_NOTE: {
          const nextNote = {
            noteId: event.payload.noteId || uuidv4(),
            title: String(event.payload.title || '').trim(),
            theme: String(event.payload.theme || '').trim(),
            content: String(event.payload.content || '').trim(),
            contentHtml: sanitizeProjectDescriptionHtml(event.payload.contentHtml || ''),
            tags: Array.isArray(event.payload.tags) ? event.payload.tags : [],
            linkedTaskIds: Array.isArray(event.payload.linkedTaskIds) ? event.payload.linkedTaskIds : [],
            pinnedAt: Number(event.payload.pinnedAt || 0) || null,
            shareToGlobalFeed: event.payload.shareToGlobalFeed === true,
            createdBy: event.payload.createdBy || event.author,
            createdByName: String(event.payload.createdByName || '').trim(),
            createdAt: event.timestamp,
            updatedAt: event.timestamp,
            archivedAt: null
          };
          state.notes.push(nextNote);
          break;
        }

        case EventTypes.UPDATE_NOTE:
          state.notes = (state.notes || []).map((note) => (
            note.noteId === event.payload.noteId
                ? {
                  ...note,
                  ...(event.payload.changes || {}),
                  contentHtml: Object.prototype.hasOwnProperty.call((event.payload.changes || {}), 'contentHtml')
                    ? sanitizeProjectDescriptionHtml(event.payload.changes.contentHtml || '')
                    : sanitizeProjectDescriptionHtml(note.contentHtml || ''),
                  updatedAt: Math.max(note.updatedAt || 0, event.timestamp)
                }
              : note
          ));
          break;

        case EventTypes.DELETE_NOTE:
          state.notes = (state.notes || []).filter((note) => note.noteId !== event.payload.noteId);
          break;

        case EventTypes.CREATE_EPIC:
        case EventTypes.UPDATE_EPIC:
        case EventTypes.DELETE_EPIC:
        case EventTypes.CREATE_FEATURE:
        case EventTypes.UPDATE_FEATURE:
        case EventTypes.DELETE_FEATURE:
        case EventTypes.MOVE_FEATURE_TO_EPIC:
        case EventTypes.MOVE_TASK_TO_FEATURE:
          window.TaskMDAHierarchy?.applyEventToState?.(state, event);
          break;

        case EventTypes.LOCK_RESOURCE: {
          const resourceType = String(event.payload?.resourceType || '').trim();
          const resourceId = String(event.payload?.resourceId || '').trim();
          if (!resourceType || !resourceId) break;
          const key = `${resourceType}:${resourceId}`;
          const ttlMs = Math.max(30 * 1000, Math.min(60 * 60 * 1000, Number(event.payload?.ttlMs || 0) || DEFAULT_LOCK_TTL_MS));
          const lockId = String(event.payload?.lockId || '').trim() || uuidv4();
          state.resourceLocks[key] = {
            resourceType,
            resourceId,
            lockId,
            ownerUserId: String(event.payload?.ownerUserId || event.author || '').trim(),
            ownerName: String(event.payload?.ownerName || '').trim(),
            scope: String(event.payload?.scope || '').trim(),
            updatedAt: event.timestamp,
            expiresAt: event.timestamp + ttlMs
          };
          break;
        }

        case EventTypes.UNLOCK_RESOURCE: {
          const resourceType = String(event.payload?.resourceType || '').trim();
          const resourceId = String(event.payload?.resourceId || '').trim();
          if (!resourceType || !resourceId) break;
          const key = `${resourceType}:${resourceId}`;
          const existing = state.resourceLocks[key];
          if (!existing) break;
          const wantedLockId = String(event.payload?.lockId || '').trim();
          const ownerUserId = String(event.payload?.ownerUserId || event.author || '').trim();
          if (wantedLockId && String(existing.lockId || '') !== wantedLockId) break;
          if (ownerUserId && String(existing.ownerUserId || '') !== ownerUserId) break;
          delete state.resourceLocks[key];
          break;
        }
      }

      state.lastUpdated = Date.now();
      if (!isNew) return true;
      for (const theme of themesToUpsert) {
        await upsertGlobalTheme(theme);
      }
      await mirrorCreationEventToGlobalFeed(event, state);
      if (event.type === EventTypes.DELETE_TASK) await removeTaskAnnouncement({ sourceType: 'project', sourceProjectId: event.projectId, taskId: event.payload.taskId });
      return true;
    }

    /**
     * Évalue les droits de lecture d'un projet pour l'utilisateur courant
     * (membres, mode privé/public, accès via clé partagée locale).
     */
    function isProjectMember(state, userId) {
      const ids = getCurrentUserIdAliases().has(userId) ? getCurrentUserIdAliases() : new Set([userId]);
      return (state?.members || []).some((member) => ids.has(member.userId));
    }

    function hasProjectAccess(state, userId = getCurrentUserId()) {
      if (!state || !state.project || state.project.deletedAt) return false;
      if (String(userId || '') === String(currentUser?.userId || '') && isSuperAdmin()) return true;
      const members = Array.isArray(state.members) ? state.members : [];
      const aliasIds = getCurrentUserIdAliases(userId);
      const normalizedMode = normalizeSharingMode(state.project.sharingMode, 'private');
      const readAccess = normalizeProjectReadAccess(
        state.project.readAccess,
        normalizedMode === 'private' ? 'private' : 'members'
      );
      const isMember = members.some((m) => aliasIds.has(String(m?.userId || '').trim()));
      if (isMember) return true;
      const removedMembers = state.removedMembers || [];
      if (removedMembers.some((m) => aliasIds.has(m.userId))) return normalizedMode === 'shared' && readAccess === 'public';
      if (state.project.createdBy && aliasIds.has(String(state.project.createdBy || '').trim())) return true;
      if (members.length === 0 && !state.project.createdBy) return true; // compatibilité anciens jeux de données
      if (normalizedMode === 'private') {
        // Politique local-first: les projets privés restent visibles pour l'utilisateur local,
        // y compris quand le dossier collectif est connecté.
        return true;
      }
      if (readAccess === 'public') return true;
      const projectId = String(state.project.projectId || state.projectId || '').trim();
      // Un membre ajouté par son nom peut avoir un autre identifiant sur son propre poste : la clé ne suffit pas s'il a été retiré.
      const me = normalizeSearch(currentUser?.name || '');
      const isRemovedByName = !!me && removedMembers.some((m) => normalizeSearch(m.displayName) === me);
      if (projectId && localSharedKeyProjectIds.has(projectId) && !isRemovedByName) return true;
      return false;
    }

    function isProjectAccessViaLocalSharedKey(state, userId = getCurrentUserId()) {
      if (!state || !state.project || state.project.deletedAt) return false;
      const normalizedMode = normalizeSharingMode(state.project.sharingMode, 'private');
      if (normalizedMode !== 'shared') return false;
      const readAccess = normalizeProjectReadAccess(state.project.readAccess, 'members');
      if (readAccess === 'public') return false;
      const members = Array.isArray(state.members) ? state.members : [];
      const aliasIds = getCurrentUserIdAliases(userId);
      const isMember = members.some((m) => aliasIds.has(String(m?.userId || '').trim()));
      if (isMember) return false;
      if (state.project.createdBy && aliasIds.has(String(state.project.createdBy || '').trim())) return false;
      const projectId = String(state.project.projectId || state.projectId || '').trim();
      return Boolean(projectId && localSharedKeyProjectIds.has(projectId));
    }

    /**
     * Retourne l'état projeté d'un projet, avec option de bypass du contrôle
     * d'accès pour les opérations techniques internes.
     */
    async function getProjectState(projectId, options = {}) {
      if (!isValidIdbKey(projectId)) return null;
      const state = await getDecrypted('localState', projectId, 'projectId');
      if (!state) return null;
      if (!Array.isArray(state.notes)) state.notes = [];
      if (!state.resourceLocks || typeof state.resourceLocks !== 'object') {
        state.resourceLocks = {};
      } else {
        state.resourceLocks = pruneResourceLocksMap(state.resourceLocks);
      }
      if (options.ignoreAccessCheck) return state;
      return hasProjectAccess(state) ? state : null;
    }

    /**
     * Retourne l'historique d'événements d'un projet (plus récents d'abord),
     * avec fallback compatibilité pour anciens enregistrements.
     */
    async function getProjectEvents(projectId) {
      try {
        const normalizedProjectId = String(projectId || '').trim();
        if (!normalizedProjectId) return [];
        let events = await getAllFromIndexDecrypted('events', 'projectId', normalizedProjectId, 'eventId');
        // Rétrocompatibilité: anciens événements chiffrés sans projectId en clair (index vide)
        if (!Array.isArray(events) || events.length === 0) {
          const allEvents = await getAllDecrypted('events', 'eventId');
          events = (allEvents || []).filter((evt) => String(evt?.projectId || '').trim() === normalizedProjectId);
        }
        return (events || []).sort((a, b) => Number(b?.timestamp || 0) - Number(a?.timestamp || 0));
      } catch (error) {
        console.error('Error getting project events:', error);
        return [];
      }
    }

    /**
     * Liste les projets visibles pour l'utilisateur.
     */
    async function getAllProjects() {
      try {
        return (await getAllProjectStates()).map((state) => state.project);
      } catch (error) {
        console.error('Error getting projects:', error);
        return [];
      }
    }

    async function recoverLocalProjectsFromEvents() {
      try {
        const states = await getAllDecrypted('localState', 'projectId');
        const existingProjectIds = new Set(
          (states || [])
            .map((state) => String(state?.project?.projectId || state?.projectId || '').trim())
            .filter(Boolean)
        );
        const events = await getAllDecrypted('events', 'eventId');
        if (!Array.isArray(events) || events.length === 0) {
          return { scanned: 0, rebuilt: 0 };
        }

        const byProjectId = new Map();
        for (const event of events) {
          const projectId = String(event?.projectId || '').trim();
          if (!projectId) continue;
          if (!byProjectId.has(projectId)) byProjectId.set(projectId, []);
          byProjectId.get(projectId).push(event);
        }

        let rebuilt = 0;
        let scanned = 0;
        for (const [projectId, projectEvents] of byProjectId.entries()) {
          scanned += 1;
          if (existingProjectIds.has(projectId)) continue;
          const ordered = (projectEvents || []).slice().sort((a, b) => Number(a?.timestamp || 0) - Number(b?.timestamp || 0));
          const hasCreateProject = ordered.some((event) => event?.type === EventTypes.CREATE_PROJECT);
          if (!hasCreateProject) continue;

          await deleteFromStore('localState', projectId);
          for (const event of ordered) {
            await applyEventToState(event);
          }

          const rebuiltState = await getProjectState(projectId, { ignoreAccessCheck: true });
          if (rebuiltState?.project && !rebuiltState.project.deletedAt) {
            rebuilt += 1;
            continue;
          }
          await deleteFromStore('localState', projectId);
        }

        return { scanned, rebuilt };
      } catch (error) {
        console.warn('Local project recovery from events failed:', error);
        return { scanned: 0, rebuilt: 0, error: String(error?.message || error) };
      }
    }

    // ============================================================================
    // MODULE 4: USERS
    // ============================================================================

    /**
     * Tente de déduire un nom lisible depuis le chemin local (best effort),
     * utilisé uniquement comme valeur initiale d'accueil.
     */
    function detectOsUsernameGuess() {
      try {
        const rawPath = decodeURIComponent(window.location.pathname || '');
        const normalized = rawPath.replace(/\\/g, '/');

        const windowsMatch = normalized.match(/\/Users\/([^/]+)/i);
        const unixMatch = normalized.match(/\/home\/([^/]+)/i);
        const picked = windowsMatch?.[1] || unixMatch?.[1] || '';
        if (!picked) return null;

        const clean = picked.replace(/[._-]+/g, ' ').trim();
        if (!clean) return null;

        return clean
          .split(' ')
          .filter(Boolean)
          .map(part => part.charAt(0).toUpperCase() + part.slice(1))
          .join(' ');
      } catch {
        return null;
      }
    }

    /**
     * Initialise l'identité utilisateur locale:
     * - récupère/crée `userId`,
     * - hydrate/crée le profil minimal,
     * - alimente l'historique d'alias.
     */
    async function initializeCurrentUser() {
      let userId = localStorage.getItem('userId');

      if (!userId) {
        userId = uuidv4();
        localStorage.setItem('userId', userId);
      }
      rememberUserId(userId);

      let user = await getDecrypted('users', userId, 'userId');

      if (!user) {
        const nameGuess = detectOsUsernameGuess();
        user = {
          userId,
          name: nameGuess || ('Utilisateur ' + Math.floor(Math.random() * 1000)),
          createdAt: Date.now()
        };
        await putEncrypted('users', user, 'userId');
      }

      rememberUserId(user.userId);

      return user;
    }

    const DEFAULT_APP_BRANDING = Object.freeze({
      appName: 'NEXUS MDA',
      appSubtitle: 'Espace collaboratif MDA',
      chromeBgLight: 'rgb(236 239 248)',
      chromeBgDark: 'rgb(15 21 37)',
      // Vide : le menu de gauche prend la couleur du bandeau.
      chromeMenuLight: '',
      chromeMenuDark: ''
    });

    const DEFAULT_PROJECT_ROLE_CATALOG = Object.freeze([
      { roleKey: 'owner', label: 'Propriétaire', baseRole: 'owner', isSystem: true },
      { roleKey: 'manager', label: 'Manager', baseRole: 'manager', isSystem: true },
      { roleKey: 'member', label: 'Membre', baseRole: 'member', isSystem: true }
    ]);

    /**
     * Normalise un rôle projet vers le socle RBAC minimal.
     */
    function normalizeProjectRoleBase(role) {
      return role === 'owner' || role === 'manager' || role === 'member' ? role : 'member';
    }

    /**
     * Normalise le catalogue de rôles projet:
     * - fusionne les rôles système par défaut,
     * - conserve les rôles custom,
     * - garantit un tri stable pour l'UI.
     */
    function normalizeProjectRoleCatalog(rawCatalog = []) {
      const defaultsByKey = new Map(DEFAULT_PROJECT_ROLE_CATALOG.map(item => [item.roleKey, item]));
      const merged = new Map(DEFAULT_PROJECT_ROLE_CATALOG.map(item => [item.roleKey, { ...item }]));
      (Array.isArray(rawCatalog) ? rawCatalog : []).forEach((item) => {
        const inputKey = String(item?.roleKey || '').trim();
        const fallbackKey = defaultsByKey.has(inputKey) || inputKey.startsWith('custom:') ? inputKey : `custom:${normalizeCatalogKey(item?.label || '')}`;
        const roleKey = fallbackKey || `custom:${uuidv4()}`;
        const baseRole = normalizeProjectRoleBase(item?.baseRole || roleKey);
        const defaultEntry = defaultsByKey.get(roleKey);
        const label = String(item?.label || defaultEntry?.label || '').trim() || (defaultEntry?.label || 'Rôle');
        if (defaultEntry) {
          merged.set(roleKey, {
            roleKey,
            label,
            baseRole,
            isSystem: true
          });
          return;
        }
        merged.set(roleKey, {
          roleKey,
          label,
          baseRole,
          isSystem: false
        });
      });
      return Array.from(merged.values())
        .filter(item => item && item.roleKey && item.label)
        .sort((a, b) => {
          if (a.isSystem && !b.isSystem) return -1;
          if (!a.isSystem && b.isSystem) return 1;
          return String(a.label || '').localeCompare(String(b.label || ''), 'fr');
        });
    }

    /**
     * Retourne le catalogue de rôles effectif (branding + defaults).
     */
    function getProjectRoleCatalog() {
      return normalizeProjectRoleCatalog(appBranding?.roleCatalog || []);
    }

    /**
     * Libellé UI du rôle RBAC de base.
     */
    function getBaseProjectRoleLabel(baseRole) {
      const normalized = normalizeProjectRoleBase(baseRole);
      if (normalized === 'owner') return 'Propriétaire';
      if (normalized === 'manager') return 'Manager';
      return 'Membre';
    }

    /**
     * Résout les métadonnées complètes d'un rôle (label/base/system/custom).
     */
    function getProjectRoleMeta(role) {
      const roleKey = String(role || '').trim();
      const catalog = getProjectRoleCatalog();
      const byKey = new Map(catalog.map(item => [String(item.roleKey || ''), item]));
      const exact = roleKey ? byKey.get(roleKey) : null;
      if (exact) {
        return {
          roleKey: exact.roleKey,
          label: exact.label,
          baseRole: normalizeProjectRoleBase(exact.baseRole),
          isSystem: Boolean(exact.isSystem)
        };
      }
      const baseRole = normalizeProjectRoleBase(roleKey);
      const base = byKey.get(baseRole) || DEFAULT_PROJECT_ROLE_CATALOG.find(item => item.roleKey === baseRole);
      return {
        roleKey: baseRole,
        label: base?.label || getBaseProjectRoleLabel(baseRole),
        baseRole,
        isSystem: true
      };
    }

    /**
     * Rôle à enregistrer pour un membre : droits (`role`), figés à l'attribution, et habilitation personnalisée éventuelle.
     * `null` si le rôle n'est pas au catalogue.
     */
    function resolveProjectRole(roleKey) {
      const item = getProjectRoleCatalog().find((entry) => entry.roleKey === roleKey);
      if (!item) return null;
      return { role: item.baseRole, roleKey: item.isSystem ? null : item.roleKey, roleLabel: item.isSystem ? null : item.label };
    }

    /** Rôle porté par un événement ; les anciens peuvent contenir la clé d'une habilitation à la place des droits. */
    function readMemberRole({ role, roleKey, roleLabel }) {
      if (roleKey) return { role: normalizeProjectRole(role), roleKey, roleLabel };
      return resolveProjectRole(role) || { role: 'member', roleKey: null, roleLabel: null };
    }

    /**
     * Helper court pour obtenir le libellé d'un rôle.
     */
    function getProjectRoleLabel(role) {
      return getProjectRoleMeta(role).label;
    }

    /**
     * Valide/nettoie une couleur CSS de branding.
     */
    function normalizeChromeBackgroundColor(rawValue, fallback = DEFAULT_APP_BRANDING.chromeBgLight) {
      const value = String(rawValue || '').trim();
      if (!value) return fallback;
      const probe = document.createElement('span');
      probe.style.color = '';
      probe.style.color = value;
      return probe.style.color ? value : fallback;
    }

    /**
     * Convertit une couleur CSS (`#hex` ou `rgb[a]`) vers `#rrggbb`.
     */
    function colorToHex(value, fallback = '#eceff8') {
      const input = String(value || '').trim();
      const hex = input.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
      if (hex) {
        const raw = hex[1];
        if (raw.length === 3) {
          return `#${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`.toLowerCase();
        }
        return `#${raw}`.toLowerCase();
      }
      const rgb = input.match(/^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})(?:[\s,\/]+[\d.]+)?\s*\)$/i);
      if (!rgb) return fallback;
      const clamp = (n) => Math.max(0, Math.min(255, Number(n) || 0));
      const toHex = (n) => clamp(n).toString(16).padStart(2, '0');
      return `#${toHex(rgb[1])}${toHex(rgb[2])}${toHex(rgb[3])}`;
    }

    /**
     * Normalise la configuration de branding applicatif persistée.
     */
    function normalizeAppBrandingConfig(raw = {}) {
      const appName = String(raw?.appName || '').trim() || DEFAULT_APP_BRANDING.appName;
      const appSubtitle = String(raw?.appSubtitle || '').trim() || DEFAULT_APP_BRANDING.appSubtitle;
      const chromeBgLight = normalizeChromeBackgroundColor(
        raw?.chromeBgLight || raw?.chromeBg || DEFAULT_APP_BRANDING.chromeBgLight,
        DEFAULT_APP_BRANDING.chromeBgLight
      );
      const chromeBgDark = normalizeChromeBackgroundColor(
        raw?.chromeBgDark || DEFAULT_APP_BRANDING.chromeBgDark,
        DEFAULT_APP_BRANDING.chromeBgDark
      );
      const chromeMenuLight = normalizeChromeBackgroundColor(raw?.chromeMenuLight, '');
      const chromeMenuDark = normalizeChromeBackgroundColor(raw?.chromeMenuDark, '');
      const adminUserId = String(raw?.adminUserId || '').trim() || '';
      const superAdminName = String(raw?.superAdminName || '').trim() || DEFAULT_SUPER_ADMIN_DISPLAY_NAME;
      const superAdminUserId = String(raw?.superAdminUserId || '').trim();
      const updatedAt = Number(raw?.updatedAt || 0) || Date.now();
      const roleCatalog = normalizeProjectRoleCatalog(raw?.roleCatalog || []);
      const superAdmins = keepSuperAdminPeriods(raw?.superAdmins, superAdminUserId, updatedAt);
      return { appName, appSubtitle, chromeBgLight, chromeBgDark, chromeMenuLight, chromeMenuDark, adminUserId, superAdminName, superAdminUserId, superAdmins, roleCatalog, updatedAt };
    }

    /** Super-administrateurs successifs (`{ userId, from, to }`) : ce que chacun a fait en son temps reste valable après lui. */
    function keepSuperAdminPeriods(periods, userId, time) {
      if (!Array.isArray(periods)) return userId ? [{ userId, from: 0 }] : [];
      const last = periods.at(-1);
      if ((last && !last.to ? last.userId : '') === userId) return periods;
      return [...periods.map((item) => (item.to ? item : { ...item, to: time })), ...(userId ? [{ userId, from: time }] : [])];
    }

    /**
     * Charge la configuration de branding depuis `appSettings`.
     */
    async function getAppBrandingConfig() {
      const row = await getDecrypted('appSettings', 'branding', 'key');
      return row ? normalizeAppBrandingConfig(row) : null;
    }

    /**
     * Sauvegarde le branding, applique l'effet UI local et synchronise
     * optionnellement la config vers l'espace partagé.
     */
    async function saveAppBrandingConfig(config, options = {}) {
      const normalized = normalizeAppBrandingConfig(config);
      await putEncrypted('appSettings', {
        key: 'branding',
        ...normalized
      }, 'key');
      appBranding = normalized;
      applyAppBrandingToHeader();
      if (options.sync !== false && sharedFolderHandle) {
        await adminFile.write(normalized).catch((error) => console.warn('App branding shared config write failed, retried at next connection:', error));
      }
      return normalized;
    }

    /**
     * Applique le branding effectif au header + variables CSS + titre document.
     */
    function applyAppBrandingToHeader() {
      const effective = normalizeAppBrandingConfig(appBranding || {});
      const titleEl = document.getElementById('app-header-name');
      const subtitleEl = document.getElementById('app-header-subtitle');
      if (titleEl) titleEl.textContent = effective.appName;
      if (subtitleEl) subtitleEl.textContent = effective.appSubtitle;
      document.documentElement.style.setProperty('--app-chrome-bg-light', effective.chromeBgLight);
      document.documentElement.style.setProperty('--app-chrome-bg-dark', effective.chromeBgDark);
      document.documentElement.style.setProperty('--app-chrome-menu-bg-light', effective.chromeMenuLight || effective.chromeBgLight);
      document.documentElement.style.setProperty('--app-chrome-menu-bg-dark', effective.chromeMenuDark || effective.chromeBgDark);
      document.title = `${effective.appName} | Privée et Collaborative`;
    }

    const DEFAULT_SUPER_ADMIN_DISPLAY_NAME = 'Frédérick MURAT';

    function normalizePersonName(value) {
      return normalizeSearch(value || '').replace(/\s+/g, ' ').trim();
    }

    /**
     * Super-administrateur : le compte désigné (`appBranding.superAdminUserId`), indépendamment de `adminUserId`.
     * Plus de reconnaissance par nom affiché : un utilisateur qui se renomme n'obtient aucun droit.
     */
    function isSuperAdmin(user = currentUser) {
      const superAdminUserId = String(appBranding?.superAdminUserId || '').trim();
      return !!superAdminUserId && String(user?.userId || '').trim() === superAdminUserId;
    }

    /**
     * Migration unique depuis la reconnaissance par nom : le compte qui porte le nom de super-admin configuré
     * (`superAdminName`, par défaut `DEFAULT_SUPER_ADMIN_DISPLAY_NAME`) ET qui est l'Admin application est désigné
     * super-admin. Dans tous les autres cas, l'Admin application le désigne dans Réglages › Personnes et droits.
     */
    async function bindLegacySuperAdminIfEligible() {
      const userId = String(currentUser?.userId || '').trim();
      if (!userId || String(appBranding?.superAdminUserId || '').trim()) return;
      if (String(appBranding?.adminUserId || '').trim() !== userId) return;
      const expectedName = normalizePersonName(String(appBranding?.superAdminName || '').trim() || DEFAULT_SUPER_ADMIN_DISPLAY_NAME);
      if (normalizePersonName(currentUser?.name) !== expectedName) return;
      appBranding = normalizeAppBrandingConfig({ ...(appBranding || {}), superAdminUserId: userId, updatedAt: Date.now() });
      await saveAppBrandingConfig(appBranding, { sync: !!sharedFolderHandle });
    }

    /**
     * Vérifie si un utilisateur possède le rôle admin applicatif global.
     */
    function isAppAdmin(userId = currentUser?.userId) {
      if (!userId) return false;
      if (String(userId) === String(currentUser?.userId || '') && isSuperAdmin()) return true;
      return String(appBranding?.adminUserId || '') === String(userId);
    }

    /**
     * Retourne l'identifiant utilisateur courant persistant.
     */
    function getCurrentUserId() {
      return localStorage.getItem('userId');
    }

    /**
     * Retourne l'identifiant client (poste/navigateur) persistant.
     */
    function getCurrentClientId() {
      let clientId = localStorage.getItem('clientId');
      if (!clientId) {
        clientId = uuidv4();
        localStorage.setItem('clientId', clientId);
      }
      return clientId;
    }

    function getInitials(name) {
      return coreGetInitials(name);
    }

    function stringToColor(str) {
      return coreStringToColor(str);
    }

    /**
     * Fallback lisible quand l'annuaire ne connaît pas encore l'identité.
     */
    function fallbackDirectoryName(userId) {
      const raw = String(userId || '').trim();
      if (!raw) return 'Utilisateur';
      return `Utilisateur ${raw.slice(0, 8)}`;
    }

    /**
     * Upsert d'un utilisateur dans l'annuaire local consolidé.
     * Maintient `firstSeenAt/lastSeenAt` pour le tri et la fiabilité des suggestions.
     */
    async function upsertDirectoryUser({ userId, name, email = '', source = 'unknown', lastSeenAt = Date.now() }) {
      const id = String(userId || '').trim();
      if (!id) return;
      const existing = await getDecrypted('directoryUsers', id, 'userId');
      const cleanName = String(name || '').trim();
      const mergedName = cleanName || existing?.name || fallbackDirectoryName(id);
      await putEncrypted('directoryUsers', {
        userId: id,
        name: mergedName,
        email: String(email || existing?.email || '').trim(),
        source: source || existing?.source || 'unknown',
        firstSeenAt: existing?.firstSeenAt || Date.now(),
        lastSeenAt: Math.max(Number(existing?.lastSeenAt || 0), Number(lastSeenAt || Date.now()))
      }, 'userId');
    }

    /**
     * Ingestion annuaire à partir d'un événement métier.
     * Permet de garder une vue identitaire fraîche sans job de fond coûteux.
     */
    async function ingestDirectoryFromEvent(event) {
      if (!event) return;
      await upsertDirectoryUser({
        userId: event.author,
        name: event.payload?.authorName || '',
        source: 'event',
        lastSeenAt: event.timestamp || Date.now()
      });
      if (event.type === EventTypes.ADD_MEMBER && event.payload?.userId) {
        await upsertDirectoryUser({
          userId: event.payload.userId,
          name: event.payload.displayName || '',
          source: 'event_add_member',
          lastSeenAt: event.timestamp || Date.now()
        });
      }
    }

    /**
     * Rebuild progressif de l'annuaire local depuis les sources persistées
     * (users + états projet/messages/membres).
     */
    async function refreshDirectoryFromKnownSources() {
      const users = await getAllDecrypted('users', 'userId');
      for (const user of users || []) {
        await upsertDirectoryUser({
          userId: user.userId,
          name: user.name,
          email: user.email,
          source: 'users_store',
          lastSeenAt: user.updatedAt || user.createdAt || Date.now()
        });
      }

      const states = await getAllDecrypted('localState', 'projectId');
      for (const state of states || []) {
        for (const member of state?.members || []) {
          await upsertDirectoryUser({
            userId: member.userId,
            name: member.displayName || '',
            source: 'project_member',
            lastSeenAt: member.joinedAt || Date.now()
          });
        }
        for (const msg of state?.messages || []) {
          await upsertDirectoryUser({
            userId: msg.author,
            name: msg.authorName || '',
            source: 'message',
            lastSeenAt: msg.timestamp || Date.now()
          });
        }
      }
    }

    /**
     * Reconstruit le cache mémoire des utilisateurs connus pour
     * résolution rapide des identités dans l'UI.
     */
    async function refreshKnownUsersCache() {
      const [users, directoryUsers] = await Promise.all([
        getAllDecrypted('users', 'userId'),
        getAllDecrypted('directoryUsers', 'userId')
      ]);
      const map = new Map();
      (users || []).forEach(user => {
        if (!user?.userId) return;
        map.set(user.userId, {
          userId: user.userId,
          name: String(user.name || '').trim(),
          avatarDataUrl: String(user.avatarDataUrl || '').trim()
        });
      });
      (directoryUsers || []).forEach(user => {
        if (!user?.userId) return;
        const existing = map.get(user.userId) || {};
        map.set(user.userId, {
          userId: user.userId,
          name: existing.name || String(user.name || '').trim(),
          avatarDataUrl: existing.avatarDataUrl || ''
        });
      });
      if (currentUser?.userId) {
        const existing = map.get(currentUser.userId) || {};
        map.set(currentUser.userId, {
          userId: currentUser.userId,
          name: String(currentUser.name || existing.name || '').trim(),
          avatarDataUrl: String(currentUser.avatarDataUrl || existing.avatarDataUrl || '').trim()
        });
      }
      knownUsersCache = map;
    }

    /**
     * Résout une identité affichable à partir d'un userId avec fallback robuste.
     */
    function resolveKnownUserIdentity(userId, fallbackName = '') {
      const id = String(userId || '').trim();
      const known = id ? knownUsersCache.get(id) : null;
      const name = String(known?.name || fallbackName || (id ? fallbackDirectoryName(id) : 'Utilisateur')).trim();
      return {
        userId: id,
        name,
        avatarDataUrl: String(known?.avatarDataUrl || '').trim()
      };
    }

    function renderParticipantsStack(participants, maxVisible = 3) {
      const normalized = [];
      const seen = new Set();
      (participants || []).forEach(item => {
        const uid = String(item?.userId || '').trim();
        const key = uid || `name:${normalizeSearch(item?.name || '')}`;
        if (!key || seen.has(key)) return;
        seen.add(key);
        normalized.push(resolveKnownUserIdentity(uid, String(item?.name || '').trim()));
      });
      if (normalized.length === 0) return '';
      const visible = normalized.slice(0, Math.max(1, maxVisible));
      const extra = Math.max(0, normalized.length - visible.length);
      return `
        <div class="participants-stack" title="${escapeHtml(normalized.map(p => p.name).join(', '))}">
          ${visible.map((p, idx) => {
            const style = safeAvatarInlineStyle(
              p.avatarDataUrl,
              stringToColor(p.userId || p.name || String(idx))
            );
            return `<span class="participant-chip" style="${style}" aria-label="${escapeHtml(p.name)}">${escapeHtml(getInitials(p.name))}</span>`;
          }).join('')}
          ${extra > 0 ? `<span class="participant-chip participant-chip-more">+${extra}</span>` : ''}
        </div>
      `;
    }

    // ============================================================================
    // MODULE 5: FILE SYSTEM (Synchronisation)
    // ============================================================================

    let sharedFolderHandle = null;
    let projectFolders = new Map();
    let isPolling = false;
    let pollInterval = null;
    let knownEventIds = new Set();
    // Projet -> fichiers du dossier partagé qu'aucune clé de ce poste n'ouvre.
    const unreadableEventFiles = new Map();
    // Projet -> fichiers mis de côté : signature absente, inconnue ou fausse.
    const heldEventFiles = new Map();
    const projectKeysToRenew = new Set();
    const loggedLegacySharedKeyProjectIds = new Set();
    const loggedInaccessibleSharedProjectIds = new Set();
    const localSharedKeyProjectIds = new Set();
    const duplicateTaskCreateDiagnostics = new Map();
    const duplicateCreateEventReplayLogged = new Set();
    const creatorIdentityBackfillProjects = new Set();
    // Dossier auquel ce poste est relié, même momentanément injoignable ; effacé par une déconnexion volontaire.
    const SHARED_FOLDER_NAME_KEY = 'taskmda_shared_folder_name';

    function getSharedFolderName() {
      return sharedFolderHandle ? String(sharedFolderHandle.name || '') : localStorage.getItem(SHARED_FOLDER_NAME_KEY);
    }

    const sharedOutbox = window.TaskMDAOutbox.createModule({
      getFolderName: getSharedFolderName,
      isConnected: () => !!sharedFolderHandle,
      read: () => getAllDecrypted('sharedOutbox', 'key'),
      write: (item) => putEncrypted('sharedOutbox', item, 'key'),
      remove: (key) => deleteFromStore('sharedOutbox', key),
      send: {
        project: async ({ projectId, payload }) => {
          if (!projectFolders.has(projectId)) await registerProject(projectId);
          const written = await writeEventToSharedFolderNow(projectId, payload);
          if (written && payload.type === EventTypes.CREATE_PROJECT) rememberSharedProject(projectId);
          return written;
        },
        // La version actuelle du message, qui a pu recevoir entre-temps la réaction d'un collègue.
        message: async ({ payload }) => {
          const { state } = await teamExchange.getKey().catch(() => ({}));
          if (!state) return false; // dossier injoignable : on ne sait pas si l'équipe a un mot de passe
          const message = await signatures.signMessage(normalizeSharedMessage(await getDecrypted('globalMessages', payload.messageId, 'messageId') || payload));
          const { messageId, createdAt } = message;
          return teamExchange.write('messages', state === 'ready' && isPrivateMessage(message)
            ? { messageId, createdAt, ...await invitations.sealFor(message, getMessageParticipantIds(message)) }
            : message);
        },
        post: ({ payload }) => teamExchange.write('feed', payload),
        workflow: ({ payload }) => teamExchange.write('workflow', payload),
        item: ({ payload }) => sharedItems.send(payload)
      },
      onChange: showSharedOutboxState
    });
    let sharedOutboxAlerted = false;

    function showSharedOutboxState(status) {
      updateBackgroundSyncStatus(status);
      if (status.state === 'idle') sharedOutboxAlerted = false;
      if (status.sentLate) showToast(`${status.sentLate} modification${status.sentLate > 1 ? 's' : ''} en attente partagée${status.sentLate > 1 ? 's' : ''}`);
      if (!status.late || sharedOutboxAlerted) return;
      sharedOutboxAlerted = true;
      addNotification('Partage en attente', teamExchange.getState() === 'none'
        ? 'Ce que vous destinez à toute l’équipe attend un mot de passe d’équipe (Réglages › Dossier partagé). D’ici là, rien ne quitte ce poste.'
        : 'Des modifications n’ont pas pu être écrites dans le dossier partagé. Elles restent sur ce poste et partiront automatiquement dès qu’il répondra.', null, {
        actorName: 'Système',
        allowSelf: true,
        dedupeKey: 'shared-outbox-waiting'
      });
    }

    // Échanges hors projet du dossier partagé, chiffrés si l'équipe a choisi un mot de passe.
    const TEAM_KEY_PREFIX = 'team-key:';
    // Dossier pour lequel la protection a déjà été suggérée à l'administrateur : une seule fois par dossier.
    const TEAM_PASSWORD_SUGGESTED_KEY = 'taskmda_team_password_suggested';
    const teamExchange = window.TaskMDATeamExchange.createModule({
      getRoot: () => sharedFolderHandle,
      getFolderName: getSharedFolderName,
      crypto: window.TaskMDACrypto,
      uuid: uuidv4,
      readKey: (folder) => getDecrypted('appSettings', TEAM_KEY_PREFIX + folder, 'key'),
      findKey: async (keyId) => (await getAllDecrypted('appSettings', 'key')).find((row) => String(row.key).startsWith(TEAM_KEY_PREFIX) && row.keyId === keyId),
      saveKey: (record) => putEncrypted('appSettings', { ...record, key: TEAM_KEY_PREFIX + record.folder }, 'key'),
      isUnsafe: isUnsafeSharedRecord,
      sign: (name, payload) => (name === 'messages' ? null : signatures.sign(name, payload)),
      verify: verifyTeamItem,
      channels: {
        messages: {
          type: 'taskmda_global_message',
          idOf: (message) => message.messageId,
          resend: async ({ messageId, fromUserId }) => {
            const mine = getCurrentUserIdAliases().has(fromUserId) && await getDecrypted('globalMessages', messageId, 'messageId');
            if (mine) await shareGlobalMessage(mine);
            return !!mine;
          }
        },
        feed: {
          type: 'taskmda_global_post',
          idOf: (post) => post.postId,
          resend: async ({ postId, authorUserId }) => {
            const mine = getCurrentUserIdAliases().has(authorUserId) && await getDecrypted('globalPosts', postId, 'postId');
            if (mine) await shareGlobalFeedPost(mine);
            return !!mine;
          }
        },
        workflow: {
          type: 'taskmda_workflow_change',
          idOf: (change) => change.changeId,
          immutable: true,
          resend: async (change) => {
            const storeName = resolveSharedWorkflowStore(String(change.entityType || ''), change.entityId);
            if (!storeName || !getCurrentUserIdAliases().has(change.byUserId)) return false;
            const entity = await getDecrypted(storeName, change.entityId, WORKFLOW_SHARED_ID_FIELDS[storeName] || 'id');
            // Une suppression n'est renvoyée que si l'élément est bien absent de ce poste.
            if ((change.action === 'delete') === !!entity) return false;
            await shareWorkflowChange({ ...change, entity: entity || null, byUserId: currentUser.userId });
            return true;
          }
        },
        items: { type: 'taskmda_shared_item', idOf: window.TaskMDASharedItems.idOf, sealedOnly: true },
        people: { type: 'taskmda_person', idOf: (person) => person.userId, sealedOnly: true },
        invitations: { type: 'taskmda_invitation', idOf: window.TaskMDAInvitations.idOf, sealedOnly: true }
      },
      onStateChange: showTeamPasswordState,
      onPlainIgnored: () => addNotification('Échanges non protégés', 'Des éléments non chiffrés ont été trouvés dans le dossier partagé et écartés. L’application d’un collègue n’est sans doute pas à jour.', null, {
        actorName: 'Système',
        allowSelf: true,
        dedupeKey: 'team-plain-ignored'
      })
    });

    const signatures = window.TaskMDASignatures.createModule({
      crypto: window.TaskMDACrypto,
      getUserId: () => currentUser.userId,
      getMyKeys: () => invitations.getSigningKeys(),
      findSigner: (userId) => invitations.getSigner(userId),
      learnSigner: (userId, key, since) => invitations.learnSignKeys({ [userId]: key }, since),
      isManager: (userId) => [appBranding?.adminUserId, appBranding?.superAdminUserId].includes(userId),
      onHeld: reportHeldChange
    });

    /** Qui dit avoir écrit cet élément (`author`), à qui il appartient (`owner`), et depuis quand il est ainsi (`time`). */
    const TEAM_ITEM_AUTHORS = {
      // L'annonce d'une tâche ou d'une note se retire avec elle, quelle que soit la personne qui la supprime.
      feed: (post) => ({ owner: post.authorUserId, time: getPostVersion(post), isOpen: !!post.deletedAt && (!!post.isAuto || isNotePost(post)) }),
      workflow: ({ byUserId, createdAt }) => ({ author: byUserId, time: createdAt }),
      items: ({ kind, version, byUserId, record }) => ({ author: byUserId, owner: record?.createdBy, time: version, isOpen: kind === 'activity' }),
      // Sans signature, la fiche d'une personne qui signe d'habitude n'est jamais valable : elle porte ses clés.
      people: ({ userId }) => ({ author: userId, time: Infinity }),
      invitations: ({ fromUserId, toUserId, status, createdAt, answeredAt }) => ({
        author: ['sent', 'withdrawn'].includes(status) ? fromUserId : toUserId, time: answeredAt || createdAt
      })
    };

    /** Élément reçu, ou `null` s'il est mis de côté. */
    async function verifyTeamItem(name, payload, signature) {
      if (name !== 'messages') return await signatures.check({ context: name, content: payload, signature, ...TEAM_ITEM_AUTHORS[name](payload) }) ? payload : null;
      const known = await getDecrypted('globalMessages', payload.messageId, 'messageId');
      // Jusqu'en décembre 2026, chaque poste gardait aussi les messages privés des autres.
      if (known && !isMyMessage(known)) await deleteFromStore('globalMessages', known.messageId);
      const content = payload.sealed ? await invitations.openSealed(payload) : payload;
      if (!content || content.messageId !== payload.messageId) return null;
      const message = normalizeSharedMessage(content);
      if (!message.messageId || !message.fromUserId || !message.toUserId || !message.conversationId || !isMyMessage(message)) return null;
      const checked = await signatures.checkMessage(message, known && normalizeSharedMessage(known));
      const isExposed = !payload.sealed && isPrivateMessage(message) && teamExchange.getState() === 'ready';
      if (checked && (isExposed || await signatures.isMineUnsigned(message))) await shareGlobalMessage(checked);
      return checked;
    }

    const reportedHolds = new Set();

    /** Changement mis de côté : signalé une fois. */
    function reportHeldChange({ userId, reason, key = '', by }) {
      const dedupeKey = `held:${userId}:${reason}:${key || by || ''}`;
      if (reportedHolds.has(dedupeKey) || notifications.some((item) => item.dedupeKey === dedupeKey)) return;
      reportedHolds.add(dedupeKey);
      const { name } = resolveKnownUserIdentity(userId);
      const isMe = getCurrentUserIdAliases().has(userId);
      const changes = `Des changements ${isMe ? 'en votre nom' : `au nom de ${name}`}`;
      const advice = isMe ? 'acceptez-les seulement s’ils viennent de vous.' : 'vérifiez auprès de cette personne avant d’accepter.';
      const body = {
        key: `${changes} portent une signature que ce poste ne connaît pas. Cela arrive après une réinstallation ou avec un second ordinateur : ${advice}`,
        unsigned: `${changes} ne sont pas signés. L’application n’est peut-être pas à jour sur un autre ordinateur : ${advice}`,
        altered: `${changes} ont été modifiés dans le dossier partagé, sans passer par l’application.`,
        other: `${changes} ont été écrits par ${by ? resolveKnownUserIdentity(by).name : 'une autre personne'}.`
      }[reason];
      const canAccept = reason === 'key' || reason === 'unsigned';
      addNotification('Changements mis de côté', `${body}${canAccept ? '' : ' Ils sont ignorés sur ce poste.'}`, null, {
        actorName: 'Système', allowSelf: true, dedupeKey,
        ...(canAccept && { actionType: 'accept-signer', actionLabel: 'Accepter', actionPayload: { userId, name, key } })
      });
    }

    /** Fait de bonne foi avant d'apprendre un retrait, un changement de rôle ou un archivage. */
    async function reportMyRefusedChanges(projectId, events) {
      const { project } = await getProjectState(projectId, { ignoreAccessCheck: true });
      const [subject, end] = events.length > 1 ? [`${events.length} de vos changements`, 'n’ont pas été retenus'] : ['Un de vos changements', 'n’a pas été retenu'];
      addNotification('Changement non retenu', `${subject} dans « ${project.name} » ${end} : vos droits ou l’état du projet avaient changé entre-temps.`, projectId, {
        actorName: 'Système', allowSelf: true, dedupeKey: `refused:${events.at(-1).eventId}`
      });
    }

    /** Ce qui était mis de côté est à relire, au prochain passage. */
    function releaseHeldChanges() {
      reportedHolds.clear();
      heldEventFiles.clear();
      teamExchange.releaseHeld();
    }


    /** Reconnaît une nouvelle clé. Un responsable de l'application le fait pour toute l'équipe. */
    async function acceptSignKey(userId, key) {
      await invitations.learnSignKeys({ [userId]: key });
      signatures.settle(userId);
      if (sharedFolderHandle && isAppAdmin() && await adminFile.canSign()) {
        await adminFile.write(appBranding, { confirmed: { [userId]: (await invitations.getSigner(userId)).keys } });
      }
      releaseHeldChanges();
    }

    /** Avant une invitation ou un rôle : une nouvelle clé de cette personne attend-elle un accord ? `false` s'il est refusé. */
    async function settlePendingKey(userId, ask) {
      const key = signatures.getPendingKey(userId);
      if (!key) return true;
      if (!await ask(resolveKnownUserIdentity(userId).name)) return false;
      await acceptSignKey(userId, key);
      return true;
    }

    const confirmInvitedKey = (name) => window.TaskMDAUI.askConfirm(
      `Inviter ${name} malgré le changement de sa clé ?\n\nCela arrive après une réinstallation. Vérifiez auprès de cette personne avant de lui donner accès au projet.`,
      { confirmLabel: 'Inviter', cancelLabel: 'Ne pas inviter' }
    );

    /** `null` si la personne renonce. */
    async function acceptSigner({ userId, name, key }) {
      if (!await window.TaskMDAUI.askConfirm(
        `Accepter les changements faits au nom de ${name} ?\n\nVérifiez d’abord qu’ils viennent bien de cette personne.${key && isAppAdmin() ? ' Votre accord vaudra pour toute l’équipe.' : ''}`,
        { confirmLabel: 'Accepter' }
      )) return null;
      if (key) await acceptSignKey(userId, key);
      else {
        await invitations.acceptUnsigned(userId);
        releaseHeldChanges();
      }
      return true;
    }

    const sharedItems = window.TaskMDASharedItems.createModule({
      exchange: teamExchange,
      read: getDecrypted,
      readAll: getAllDecrypted,
      write: (...args) => putEncrypted(...args),
      remove: deleteFromStore,
      hasFolder: () => getSharedFolderName() !== null,
      queue: (id, item) => sharedOutbox.add('item', id, item),
      listQueued: async () => (await sharedOutbox.list()).filter(({ kind }) => kind === 'item').map(({ payload }) => payload),
      getAuthor: getItemAuthor,
      // Le registre RGPD est tenu par toute l'équipe ; le reste appartient à son auteur.
      canManage: (record, kind) => kind === 'activity' || canManageStandaloneItem(record),
      clean: (kind, record) => {
        if (kind === 'activity') return window.TaskMDARgpd.normalize(record);
        return kind === 'note' ? { ...record, contentHtml: sanitizeRichTextHtmlPreserve(record.contentHtml || '') } : record;
      },
      onRemoved: async (kind, record, byUserId) => {
        if (kind === 'activity') await logRgpd('delete', record, byUserId);
      },
      onReceived: () => {
        refreshAfterOtherTabChange();
        void refreshHome();
      }
    });

    function getItemAuthor() {
      return { createdBy: String(currentUser?.userId || ''), createdByName: String(currentUser?.name || '') };
    }

    /** Événement ou document hors projet : son auteur et l'administrateur. Sans auteur, il date d'avant le partage : il est à ce poste. */
    function canManageStandaloneItem(record) {
      return !record.createdBy || getCurrentUserIdAliases().has(record.createdBy) || isAppAdmin();
    }

    async function syncTeamExchanges() {
      await teamExchange.refresh();
      await readTeamSigners();
      await sharedItems.sync();
      await syncGlobalMessagesFromSharedFolder();
      await syncGlobalFeedFromSharedFolder();
      await syncWorkflowFromSharedFolder();
      await syncInvitations();
      if (adminFile.mustConfirm()) await loadAppBrandingConfig();
    }

    const RIGHTS_RECORD_KEY = 'rights-watch';
    const rights = window.TaskMDARights.createModule({
      isSuperAdmin: (userId, time) => !!appBranding?.superAdmins?.some((item) => item.userId === userId && item.from <= time && (!item.to || time <= item.to)),
      readRole: (member) => normalizeProjectRole(readMemberRole(member).role),
      getAssigneeIds: (task, state) => getTaskAssigneeEntries(task, state).map((entry) => entry.userId),
      isDone: (task) => normalizeTaskStatusValue(task.status) === 'termine',
      read: async () => (await getDecrypted('appSettings', RIGHTS_RECORD_KEY, 'key'))?.items || [],
      write: (items) => putEncrypted('appSettings', { key: RIGHTS_RECORD_KEY, items }, 'key')
    });

    const INVITATION_RECORD_KEY = 'invitation-keys';
    // À augmenter quand un changement du partage oblige tous les postes à se mettre à jour. 2 : clé de projet remplaçable. 4 : messages privés. 5 : changements au-delà des droits refusés.
    const SHARING_VERSION = 5;
    const invitations = window.TaskMDAInvitations.createModule({
      exchange: teamExchange,
      crypto: window.TaskMDACrypto,
      version: SHARING_VERSION,
      onNewerVersion: (version) => addNotification(
        'Mise à jour',
        'Vos collègues utilisent une version plus récente de l’application. Mettez ce poste à jour pour continuer à tout recevoir.',
        null,
        { actorName: 'Système', allowSelf: true, dedupeKey: `sharing-version:${version}` }
      ),
      readRecord: () => getDecrypted('appSettings', INVITATION_RECORD_KEY, 'key'),
      saveRecord: (record) => putEncrypted('appSettings', { ...record, key: INVITATION_RECORD_KEY }, 'key'),
      getUser: () => currentUser,
      isMe: (userId) => getCurrentUserIdAliases().has(userId),
      normalizeName: normalizeSearch,
      readProjectKeys: async (projectId) => {
        const row = await getDecrypted('sharedKeys', projectId, 'projectId');
        const state = await getProjectState(projectId, { ignoreAccessCheck: true });
        return row?.sharedKey ? { sharedKey: row.sharedKey, previousKeys: row.previousKeys || [], creatorId: state?.project?.createdBy || null } : null;
      },
      joinProject: (projectId, { sharedKey, previousKeys, creatorId }) => attachSharedProjectKey(projectId, sharedKey, { previousKeys, creatorId }),
      adoptKeys: adoptProjectKey,
      isMember: async (projectId, userId) => isProjectMember(await getProjectState(projectId, { ignoreAccessCheck: true }), userId),
      canOpen: async (projectId) => !!await getProjectState(projectId),
      listUnreadableProjects: () => [...unreadableEventFiles].map(([projectId, files]) => ({ projectId, count: files.size })),
      listManagedProjects: async () => (await getAllProjectStates())
        .filter((state) => normalizeSharingMode(state.project.sharingMode, 'private') === 'shared' && isProjectManagerOrOwner(state))
        .map((state) => ({
          projectId: state.project.projectId,
          projectName: state.project.name,
          members: (state.members || [])
            .filter((member) => member.userId !== currentUser.userId)
            .map((member) => ({
              userId: member.userId,
              roleLabel: member.roleLabel || getProjectRoleLabel(member.role),
              canInvite: canManageProjectMember(member, null, state)
            }))
        })),
      confirmNewKey: confirmInvitedKey,
      hasPendingKey: (userId) => !!signatures.getPendingKey(userId),
      settlePendingKey: (userId) => settlePendingKey(userId, confirmInvitedKey),
      onPerson: async ({ userId, name }, isNew) => {
        await upsertDirectoryUser({ userId, name, source: 'team' });
        if (!isNew) return;
        // Mes messages privés avec cette personne partent de nouveau : elle peut maintenant les ouvrir.
        for (const message of await getAllDecrypted('globalMessages', 'messageId')) {
          if (isPrivateMessage(message) && getMessageParticipantIds(message).includes(userId)) await shareGlobalMessage(message);
        }
      },
      onProposal: ({ id, fromUserId, fromName, projectName }) => addNotification('Invitation', `${fromName} vous invite dans « ${projectName} »`, null, {
        actorUserId: fromUserId, actorName: fromName, targetView: 'dashboard', dedupeKey: `invitation:${id}`
      }),
      onAnswer: ({ projectId, projectName, name, status }) => addNotification(
        'Invitation',
        status === 'accepted' ? `${name} a rejoint « ${projectName} »` : `${name} a décliné l’invitation dans « ${projectName} »`,
        projectId,
        { actorName: name, allowSelf: true }
      ),
      onKeyRequested: async (projectId) => addNotification(
        'Projet partagé',
        `La clé de « ${(await getProjectState(projectId, { ignoreAccessCheck: true })).project.name} » a changé. Elle a été demandée aux responsables du projet : les nouveautés s’afficheront à leur prochaine connexion.`,
        projectId,
        { actorName: 'Système', allowSelf: true, dedupeKey: `key-requested:${projectId}` }
      ),
      onKeyRequest: ({ projectId, projectName, userId, name }) => addNotification(
        'Projet partagé',
        `${name} demande la clé de « ${projectName} ». Pour l’envoyer, ajoutez cette personne aux membres du projet.`,
        projectId,
        { actorUserId: userId, actorName: name, dedupeKey: `key-request:${projectId}:${userId}` }
      ),
      onChange: () => {
        renderReceivedInvitations();
        if (currentProjectId) void refreshMemberViews({ projectId: currentProjectId });
      }
    });

    const ADMIN_TRUST_PREFIX = 'admin-trust:';
    const adminFile = window.TaskMDAAdminFile.createModule({
      getRoot: () => sharedFolderHandle,
      crypto: window.TaskMDACrypto,
      isUnsafe: isUnsafeSharedRecord,
      getUserId: () => currentUser.userId,
      getMyKeys: invitations.getSigningKeys,
      findKey: async (userId) => (await invitations.getSigner(userId))?.keys[0] || null,
      readTrust: () => getDecrypted('appSettings', ADMIN_TRUST_PREFIX + getSharedFolderName(), 'key'),
      saveTrust: async (trust) => {
        await putEncrypted('appSettings', { ...trust, key: ADMIN_TRUST_PREFIX + getSharedFolderName() }, 'key');
        await invitations.learnSignKeys(trust.file.confirmed || {});
        await invitations.learnSignKeys(trust.signers);
      }
    });

    /** Réglages communs du dossier : appliqués s'ils viennent de l'administrateur, sinon laissés de côté et signalés. */
    async function syncAdminFile() {
      const local = appBranding;
      const found = await adminFile.read({ local, isNew: local.updatedAt <= 1 });
      if (found.status === 'altered' || found.status === 'unknown') return reportAdminFile(found);
      if (found.payload) appBranding = normalizeAppBrandingConfig(found.payload);
      const isManager = isAppAdmin();
      // Changement fait hors connexion : il reste à envoyer.
      const keepsLocal = local.updatedAt > appBranding.updatedAt && (found.status === 'plain' || isManager);
      if (keepsLocal) appBranding = local;
      await saveAppBrandingConfig(appBranding, { sync: false });
      if (isManager && (keepsLocal || await adminFile.mustSign())) await adminFile.write(appBranding, { isFirst: found.status === 'absent' });
      else if (found.status === 'absent') await adminFile.writeUnsigned(appBranding);
    }

    function reportAdminFile({ status, by, isRestored, id }) {
      const { name } = resolveKnownUserIdentity(by, 'Une personne inconnue');
      const outcome = isRestored ? 'Vos réglages ont été remis en place.' : 'Ce poste garde les réglages précédents.';
      const isPending = status === 'unknown' && !isRestored;
      let body = `Le fichier qui désigne l’administrateur a été modifié sans son accord. ${outcome}`;
      if (status === 'unknown') body = `${name} a pris l’administration de l’équipe, mais ce poste ne reconnaît pas sa signature. ${outcome}`;
      if (isPending) body += ' Cela arrive aussi après une réinstallation : vérifiez auprès de cette personne avant d’accepter.';
      addNotification('Sécurité', body, null, {
        actorName: 'Système', allowSelf: true, targetView: 'settings', dedupeKey: `admin-file:${id}`,
        ...(isPending && { actionType: 'accept-admin', actionLabel: 'Accepter', actionPayload: { id, name } })
      });
    }

    /** `null` si la personne renonce, `false` si le fichier a changé entre-temps. */
    async function acceptAdmin({ id, name }) {
      if (!sharedFolderHandle) {
        showToast('Reliez d’abord le dossier partagé');
        return null;
      }
      if (!await window.TaskMDAUI.askConfirm(
        `Accepter ${name} comme responsable de l’application ?\n\nCette personne pourra modifier les réglages de l’équipe. Vérifiez d’abord auprès d’elle.`,
        { confirmLabel: 'Accepter' }
      )) return null;
      const accepted = await adminFile.acceptUnknown(id);
      if (!accepted) return false;
      await saveAppBrandingConfig(accepted.payload, { sync: false });
      releaseHeldChanges();
      return true;
    }

    /** Clés des collègues, à connaître avant de lire leurs changements. */
    async function readTeamSigners() {
      await invitations.readPeople().catch((error) => console.warn('Team signers unavailable, retried while polling:', error));
    }

    async function syncInvitations() {
      try {
        await invitations.sync();
        await renewProjectKeys();
      } catch (error) {
        console.warn('Invitations sync failed:', error);
      }
    }

    /** Invitations reçues : visibles sur tous les écrans jusqu'à la réponse. */
    function renderReceivedInvitations() {
      const container = document.getElementById('project-invitations');
      const received = invitations.list();
      container.classList.toggle('hidden', !received.length);
      container.innerHTML = received.map(({ id, fromName, projectName, roleLabel }) => `
        <div class="project-invitation" data-invitation-id="${escapeHtml(id)}">
          <span class="material-symbols-outlined" aria-hidden="true">group_add</span>
          <p><strong>${escapeHtml(fromName)}</strong> vous invite dans « ${escapeHtml(projectName)} » <span class="project-invitation-role">${escapeHtml(roleLabel)}</span></p>
          <button type="button" class="project-invitation-decline" data-action-utility="excluded" data-invitation-answer="decline">Décliner</button>
          <button type="button" class="btn-primary px-4 py-2 rounded-lg text-white text-sm font-semibold" data-action-utility="excluded" data-invitation-answer="accept">Rejoindre</button>
        </div>`).join('');
    }

    async function answerInvitation(event) {
      const button = event.target.closest('[data-invitation-answer]');
      if (!button) return;
      const { invitationId } = button.closest('[data-invitation-id]').dataset;
      const { projectName } = invitations.list().find((item) => item.id === invitationId);
      button.disabled = true;
      try {
        if (button.dataset.invitationAnswer === 'decline') {
          showToast(await invitations.decline(invitationId) ? 'Invitation déclinée' : 'Réponse non envoyée : le dossier partagé ne répond pas');
          return;
        }
        const projectId = await runWithLoading(() => invitations.accept(invitationId));
        showToast(`Vous avez rejoint « ${projectName} »`);
        await showProjectDetail(projectId);
      } catch (error) {
        console.error('Invitation answer failed:', error);
        button.disabled = false;
        showToast('Impossible de rejoindre ce projet pour le moment. Réessayez, ou demandez une nouvelle invitation.');
      }
    }

    function showTeamPasswordState() {
      const state = sharedFolderHandle ? teamExchange.getState() : '';
      const alerts = {
        locked: ['Mot de passe d’équipe', 'Les échanges de l’équipe sont maintenant protégés. Saisissez le mot de passe d’équipe dans Réglages › Dossier partagé ; d’ici là, vos messages restent en attente sur ce poste.'],
        none: isAppAdmin() && localStorage.getItem(TEAM_PASSWORD_SUGGESTED_KEY) !== getSharedFolderName() && ['Échanges non chiffrés', 'Les messages, le fil d’info et Workflow sont lisibles par toute personne ayant accès au dossier partagé. Vous pouvez les protéger par un mot de passe d’équipe dans Réglages › Dossier partagé.']
      };
      if (state === 'ready') {
        notifications = notifications.filter((item) => !String(item.dedupeKey || '').startsWith('team-password:'));
        saveNotifications();
        renderNotifications();
      }
      if (!alerts[state]) return;
      if (state === 'none') localStorage.setItem(TEAM_PASSWORD_SUGGESTED_KEY, getSharedFolderName());
      addNotification(...alerts[state], null, {
        actorName: 'Système', allowSelf: true, targetView: 'settings', dedupeKey: `team-password:${state}`
      });
    }

    /** Demande le mot de passe d'équipe jusqu'à ce qu'il convienne ou que la personne reporte. */
    async function askTeamPassword() {
      let text = `Les messages, le fil d’info, Workflow et les événements, notes et documents de l’équipe sont chiffrés dans le dossier « ${getSharedFolderName()} ». Demandez ce mot de passe à votre administrateur ; il ne sera demandé qu’une fois sur ce poste.`;
      for (;;) {
        const answer = await window.TaskMDAUI.ask({
          title: 'Mot de passe d’équipe',
          text,
          fields: [{ name: 'password', label: 'Mot de passe', type: 'password', required: true }],
          cancelLabel: 'Plus tard'
        });
        if (!answer) return;
        if (await runWithLoading(() => teamExchange.unlock(answer.password))) break;
        text = 'Ce mot de passe ne convient pas. Vérifiez-le auprès de votre administrateur.';
      }
      await syncTeamExchanges();
      void sharedOutbox.flush();
      showToast('Échanges de l’équipe accessibles');
    }

    /** Réglages › Dossier partagé : saisir, choisir ou changer le mot de passe d'équipe, selon l'état du dossier relié. */
    async function openTeamPassword() {
      if (!sharedFolderHandle) return showToast('Reliez d’abord un dossier partagé');
      try {
        await teamExchange.refresh();
      } catch (error) {
        console.warn('Team exchange state unavailable:', error);
        return showToast('Le dossier partagé ne répond pas');
      }
      if (teamExchange.getState() === 'locked') return askTeamPassword();
      const isProtected = teamExchange.getState() === 'ready';
      if (!isAppAdmin()) {
        return window.TaskMDAUI.tell('Mot de passe d’équipe', `${isProtected ? 'Les échanges de l’équipe sont protégés.' : 'Les échanges de l’équipe ne sont pas protégés.'} Seul l’administrateur peut choisir ou changer ce mot de passe.`);
      }
      const answer = await window.TaskMDAUI.ask({
        title: isProtected ? 'Changer le mot de passe d’équipe' : 'Protéger les échanges de l’équipe',
        text: isProtected
          ? 'Les postes déjà autorisés continuent de fonctionner. Le nouveau mot de passe sera demandé sur les prochains postes.'
          : 'Les messages, le fil d’info, Workflow et les événements, notes et documents de l’équipe seront chiffrés dans le dossier partagé. Chaque collègue saisira ce mot de passe une seule fois sur son poste.\n\nMettez d’abord tous les postes à jour : une version plus ancienne ne verrait plus ces échanges.',
        fields: [
          { name: 'password', label: 'Mot de passe (12 caractères minimum)', type: 'password', required: true, minlength: 12 },
          { name: 'confirmation', label: 'Confirmez le mot de passe', type: 'password', required: true }
        ],
        validate: ({ password, confirmation }) => (password === confirmation ? '' : 'Les mots de passe ne correspondent pas'),
        confirmLabel: isProtected ? 'Changer' : 'Protéger'
      });
      if (!answer) return;
      try {
        const done = await runWithLoading(() => teamExchange.protect(answer.password));
        showToast(done ? (isProtected ? 'Mot de passe d’équipe changé' : 'Échanges de l’équipe protégés') : 'Un autre mot de passe vient d’être choisi pour ce dossier');
      } catch (error) {
        console.error('Team password failed:', error);
        showToast(isProtected ? 'Mot de passe non changé : le dossier partagé ne répond pas' : 'La protection se terminera dès que le dossier partagé répondra');
      }
    }

    // Projets dont la création est déjà dans un dossier partagé.
    const SHARED_PROJECT_IDS_KEY = 'taskmda_shared_project_ids';

    function loadSharedProjectIds() {
      return new Set(JSON.parse(localStorage.getItem(SHARED_PROJECT_IDS_KEY) || '[]'));
    }

    function rememberSharedProject(projectId) {
      localStorage.setItem(SHARED_PROJECT_IDS_KEY, JSON.stringify([...loadSharedProjectIds().add(projectId)]));
    }

    /** Projets partagés créés sur ce poste et jamais envoyés, par exemple faute de dossier relié à ce moment-là. */
    async function listUnsharedProjects() {
      const shared = loadSharedProjectIds();
      const waiting = new Set((await sharedOutbox.list()).map((item) => item.key));
      const myIds = getCurrentUserIdAliases();
      const found = [];
      for (const state of filterVisibleProjectStates(await getAllDecrypted('localState', 'projectId'))) {
        const { projectId, name, sharingMode } = state.project;
        if (normalizeSharingMode(sharingMode, 'private') !== 'shared' || shared.has(projectId)) continue;
        if (!localSharedKeyProjectIds.has(projectId) || unreadableEventFiles.has(projectId)) continue;
        // Contenu d'un collègue : projet déjà partagé ailleurs, dont ce poste n'a pas tout l'historique.
        const authors = [...state.tasks, ...state.documents, ...state.notes].map((item) => item.createdBy)
          .concat(state.messages.map((message) => message.author));
        if (authors.some((id) => id && !myIds.has(id))) continue;
        const events = await getProjectEvents(projectId);
        const creation = events.find((event) => event.type === EventTypes.CREATE_PROJECT);
        if (creation && !waiting.has(`project:${creation.eventId}`)) found.push({ projectId, name, events });
      }
      return found;
    }

    async function offerUnsharedProjects() {
      const projects = await listUnsharedProjects();
      if (!projects.length) return;
      const many = projects.length > 1;
      const names = projects.map(({ name }) => `« ${name} »`).join(', ');
      const accepted = await window.TaskMDAUI.askConfirm(
        `Partager ${many ? 'ces projets' : 'ce projet'} dans le dossier « ${getSharedFolderName()} » ?\n`
        + `${names}\n\nVos collègues ne ${many ? 'les' : 'le'} voient pas encore. Les membres recevront une invitation.`,
        { confirmLabel: 'Partager', cancelLabel: 'Pas maintenant' }
      );
      if (!accepted) return;
      let failed = 0;
      for (const { projectId, events } of projects) {
        failed += (await syncProjectBootstrapToSharedSpace(projectId, null, events)).failed;
      }
      if (failed) showToast('Le partage se terminera dès que le dossier répondra.');
      else showToast(many ? `${projects.length} projets partagés` : 'Projet partagé');
    }

    function shareGlobalMessage(message) {
      return sharedOutbox.add('message', message.messageId, message);
    }

    function shareGlobalFeedPost(post) {
      return sharedOutbox.add('post', post.postId, post);
    }

    function shareWorkflowChange(change) {
      return sharedOutbox.add('workflow', change.changeId, change);
    }

    function isFileSystemSupported() {
      return 'showDirectoryPicker' in window;
    }

    function registerDuplicateTaskCreateDiagnostic(taskId, event, reason = 'duplicate-task-id') {
      const normalizedTaskId = String(taskId || '').trim();
      const normalizedEventId = String(event?.eventId || '').trim();
      if (!normalizedTaskId) return;
      const key = `${normalizedTaskId}:${reason}`;
      const now = Date.now();
      const marker = duplicateTaskCreateDiagnostics.get(key) || { count: 0, warnedAt: 0 };
      marker.count += 1;
      if ((now - Number(marker.warnedAt || 0)) > 120000) {
        console.warn('[TaskMDA][Diag] Duplicate CREATE_TASK ignored', {
          reason,
          projectId: String(event?.projectId || '').trim(),
          taskId: normalizedTaskId,
          eventId: normalizedEventId || null,
          author: String(event?.author || '').trim() || null,
          count: marker.count
        });
        marker.warnedAt = now;
      }
      duplicateTaskCreateDiagnostics.set(key, marker);
    }

    async function selectSharedFolder() {
      if (!isFileSystemSupported()) {
        throw new Error('File System Access API non supporté');
      }

      const dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
      const permission = await dirHandle.requestPermission({ mode: 'readwrite' });

      if (permission !== 'granted') {
        throw new Error('Permission refusée');
      }

      sharedFolderHandle = dirHandle;

      await saveSharedFolderHandle(dirHandle);

      debugLog('Shared folder selected:', dirHandle.name);
      return dirHandle;
    }

    async function saveSharedFolderHandle(handle) {
      if (!handle) return;
      try {
        const db = await openDB('taskmda-handles', 1, {
          upgrade(db) {
            if (!db.objectStoreNames.contains('handles')) {
              db.createObjectStore('handles', { keyPath: 'key' });
            }
          }
        });
        await runWithLoading(async () => db.put('handles', { key: 'sharedFolder', handle }));
      } catch (error) {
        console.warn('Could not save handle:', error);
      }
    }

    async function clearSavedSharedFolderHandle() {
      try {
        const db = await openDB('taskmda-handles', 1, {
          upgrade(db) {
            if (!db.objectStoreNames.contains('handles')) {
              db.createObjectStore('handles', { keyPath: 'key' });
            }
          }
        });
        await runWithLoading(async () => db.delete('handles', 'sharedFolder'));
      } catch (error) {
        console.warn('Could not clear saved handle:', error);
      }
    }

    async function registerProject(projectId) {
      if (!sharedFolderHandle) return;

      try {
        const projectsDir = await sharedFolderHandle.getDirectoryHandle('projects', { create: true });
        const auditedLegacySharedKeys = loadLegacySharedKeyAuditedProjects();
        const projectDir = await projectsDir.getDirectoryHandle(projectId, { create: true });
        const eventsDir = await projectDir.getDirectoryHandle('events', { create: true });
        const snapshotsDir = await projectDir.getDirectoryHandle('snapshots', { create: true });

        projectFolders.set(projectId, { projectDir, eventsDir, snapshotsDir });
        debugLog('Project registered:', projectId);
      } catch (error) {
        console.error('Error registering project:', error);
      }
    }

    async function detectLegacySharedKeyFile(projectId) {
      if (!projectId) return false;
      const folders = projectFolders.get(projectId);
      if (!folders?.projectDir) return false;
      try {
        await folders.projectDir.getFileHandle('shared-key.json', { create: false });
        return true;
      } catch (error) {
        if (error?.name === 'NotFoundError') return false;
        console.warn('Unable to check legacy shared key file:', error);
        return false;
      }
    }

    async function refreshLocalSharedKeyProjectIds() {
      try {
        const rows = await getAllDecrypted('sharedKeys', 'projectId');
        localSharedKeyProjectIds.clear();
        projectKeysToRenew.clear();
        for (const row of rows || []) {
          const projectId = String(row?.projectId || '').trim();
          const sharedKey = String(row?.sharedKey || '').trim();
          if (projectId && sharedKey) {
            localSharedKeyProjectIds.add(projectId);
            if (row.renew) projectKeysToRenew.add(projectId);
          }
        }
      } catch (error) {
        console.warn('Unable to refresh local shared key cache:', error);
      }
    }

    async function hasEncryptedSharedEvents(projectId) {
      if (!projectId) return false;
      const folders = projectFolders.get(projectId);
      if (!folders?.eventsDir) return false;
      try {
        for await (const entry of folders.eventsDir.values()) {
          if (entry.kind !== 'file' || !entry.name.endsWith('.json')) continue;
          try {
            const file = await entry.getFile();
            const content = await file.text();
            const wrapper = JSON.parse(content || '{}');
            if (wrapper?.version === 'v1-e2e-encrypted' && typeof wrapper?.encrypted === 'string') {
              return true;
            }
          } catch (_) {
            // ignorer fichiers invalides
          }
        }
      } catch (error) {
        console.warn('Unable to inspect shared events encryption format:', error);
      }
      return false;
    }

    /** Importe les clés d'un projet : l'actuelle, puis les anciennes, nécessaires pour relire son historique. */
    function importProjectKeys({ sharedKey, previousKeys = [] }) {
      return Promise.all([sharedKey, ...previousKeys].map((key) => window.TaskMDACrypto.importSharedKey(key)));
    }

    async function decryptWithProjectKeys(encrypted, keys, decrypt = window.TaskMDACrypto.decryptWithSharedKey) {
      let refused = null;
      for (const key of keys) {
        try {
          return await decrypt(encrypted, key);
        } catch (error) {
          if (error?.name !== 'OperationError' && error?.name !== 'DataError') throw error;
          refused = error;
        }
      }
      throw refused;
    }

    const MAX_ENCRYPTED_FILE_SIZE = 300 * 1024 * 1024;

    function refuseFile(message) {
      return Object.assign(new Error(message), { name: 'FileRefusedError' });
    }

    const PRIVATE_FILE_KEY_PREFIX = 'file-key:';

    async function readPrivateFileKey(projectId) {
      return (await getDecrypted('appSettings', PRIVATE_FILE_KEY_PREFIX + projectId, 'key'))?.fileKey || null;
    }

    /** Clé des fichiers d'un projet privé, créée au premier fichier. Elle ne quitte ce poste que dans ses sauvegardes. */
    function getPrivateFileKey(projectId) {
      return navigator.locks.request('taskmda-file-key', async () => {
        const known = await readPrivateFileKey(projectId);
        if (known) return known;
        const fileKey = await window.TaskMDACrypto.exportSharedKey(await window.TaskMDACrypto.generateSharedKey());
        await putEncrypted('appSettings', { key: PRIVATE_FILE_KEY_PREFIX + projectId, fileKey }, 'key');
        return fileKey;
      });
    }

    async function getTeamFileKey() {
      const { state, key } = await teamExchange.getKey();
      if (state === 'locked') throw refuseFile('Saisissez d’abord le mot de passe d’équipe (Réglages › Dossier partagé)');
      return key;
    }

    /**
     * Clé pour chiffrer un fichier : celle du projet, ou celle de l'équipe hors projet (`global`). `null` seulement hors
     * projet, si l'équipe n'a pas de mot de passe : un fichier de projet n'est jamais écrit en clair.
     */
    async function getFileEncryptionKey(owner) {
      if (owner === 'global') return getTeamFileKey();
      const project = (await getProjectState(owner, { ignoreAccessCheck: true }))?.project;
      if (!project) throw refuseFile('Fichier non ajouté : projet introuvable sur ce poste');
      if (project.sharingMode !== 'shared') return window.TaskMDACrypto.importSharedKey(await getPrivateFileKey(owner));
      const row = await getDecrypted('sharedKeys', owner, 'projectId');
      if (!row?.sharedKey) throw refuseFile('Fichier non ajouté : ce poste n’a pas la clé du projet partagé');
      return window.TaskMDACrypto.importSharedKey(row.sharedKey);
    }

    /** Toutes les clés qui ont pu servir : un projet a pu changer de clé, ou passer de privé à partagé. */
    async function getFileDecryptionKeys(owner) {
      if (owner === 'global') return [await getTeamFileKey()].filter(Boolean);
      const row = await getDecrypted('sharedKeys', owner, 'projectId');
      const privateKey = await readPrivateFileKey(owner);
      return [
        ...(row?.sharedKey ? await importProjectKeys(row) : []),
        ...(privateKey ? [await window.TaskMDACrypto.importSharedKey(privateKey)] : [])
      ];
    }

    window.TaskMDADocumentStorage.useProtection({
      async encrypt(owner, file) {
        const key = await getFileEncryptionKey(owner);
        if (!key) return null;
        // Au-delà, l'application ne saurait plus rouvrir le fichier.
        if (file.size > MAX_ENCRYPTED_FILE_SIZE) throw refuseFile(`« ${file.name} » est trop volumineux pour être chiffré (300 Mo maximum)`);
        return window.TaskMDACrypto.encryptBytesWithSharedKey(await file.arrayBuffer(), key);
      },
      async decrypt(owner, bytes) {
        const keys = await getFileDecryptionKeys(owner);
        if (!keys.length) throw new Error('Clé du projet absente de ce poste');
        return decryptWithProjectKeys(bytes, keys, window.TaskMDACrypto.decryptBytesWithSharedKey);
      }
    });

    /** Chemins de tous les fichiers cités par un enregistrement : documents, pièces jointes de tâches et de messages. */
    function listStoragePaths(record) {
      const paths = new Set();
      JSON.stringify(record, (_, value) => {
        if (value?.storageMode === 'fs' && value.storagePath) paths.add(value.storagePath);
        return value;
      });
      return paths;
    }

    /** Tout ce qui cite des fichiers sur ce poste, et pour chaque chemin, les projets qui le citent (`global` hors projet). */
    async function readFileOwners() {
      const stores = ['localState', 'globalTasks', 'globalDocs', 'globalNotes', 'globalPosts', 'globalMessages'];
      const records = (await Promise.all(stores.map((storeName) => getAllDecrypted(storeName, DATA_EXPORT_STORES[storeName])))).flat();
      const ownersByPath = new Map();
      for (const record of records) {
        const owner = record.project?.projectId || 'global';
        listStoragePaths(record).forEach((path) => ownersByPath.set(path, (ownersByPath.get(path) || new Set()).add(owner)));
      }
      // Un fichier cité à deux endroits garde sa clé : en changer le rendrait illisible à ceux qui n'ont que l'autre lien.
      const files = [...ownersByPath].filter(([, owners]) => owners.size === 1).map(([storagePath, [owner]]) => ({ owner, storagePath }));
      return { files, states: records.filter((record) => record.project) };
    }

    /** La personne peut-elle chiffrer les anciens fichiers de ce projet ? Partagé, c'est l'affaire de ses responsables. */
    async function canEncryptFilesOf(state) {
      const { projectId, sharingMode } = state.project;
      if (!filterVisibleProjectStates([state]).length) return false;
      if (sharingMode !== 'shared') return true;
      return isProjectManagerOrOwner(state) && !!(await getDecrypted('sharedKeys', projectId, 'projectId'))?.sharedKey;
    }

    /** Fichiers encore en clair dans le dossier partagé, que la personne peut chiffrer. */
    async function listReadableFiles() {
      const { files, states } = await readFileOwners();
      const encryptable = new Set((await teamExchange.getKey()).state === 'ready' ? ['global'] : []);
      for (const state of states) if (await canEncryptFilesOf(state)) encryptable.add(state.project.projectId);
      const found = [];
      for (const file of files) {
        if (!encryptable.has(file.owner)) continue;
        try {
          if (!await window.TaskMDADocumentStorage.isFileSealed(sharedFolderHandle, file.storagePath)) found.push(file);
        } catch (error) {
          if (error.name !== 'NotFoundError') throw error;
        }
      }
      return found;
    }

    /** Chiffre ces fichiers sur place avec la clé actuelle ; renvoie le nombre de ceux qui n'ont pas pu l'être. */
    async function encryptFiles(files) {
      let failed = 0;
      for (const { owner, storagePath } of files) {
        try {
          await window.TaskMDADocumentStorage.sealStoredFile(sharedFolderHandle, storagePath, owner);
        } catch (error) {
          if (error.name === 'NotFoundError') continue;
          console.warn('File encryption failed:', storagePath, error);
          failed += 1;
        }
      }
      return failed;
    }

    /** Projet qui devient partagé : ses fichiers, chiffrés ou non jusqu'ici, passent à la clé que ses membres recevront. */
    async function prepareFilesForMembers(projectId) {
      return encryptFiles((await readFileOwners()).files.filter((file) => file.owner === projectId));
    }

    /** Pièces jointes recopiées pour un autre projet : ses membres n'ont pas la clé du projet d'origine. */
    function copyAttachmentsToProject(attachments, projectId) {
      return Promise.all(attachments.map(async (attachment) => {
        if (attachment.storageMode !== 'fs' || !sharedFolderHandle) return attachment;
        try {
          const content = await window.TaskMDADocumentStorage.readFile(sharedFolderHandle, attachment.storagePath);
          const file = new File([content], attachment.name, { type: attachment.type });
          return { ...attachment, ...await window.TaskMDADocumentStorage.writeFile(sharedFolderHandle, file, { rubric: 'task-attachment', scope: 'project', projectId }) };
        } catch (error) {
          console.warn('Attachment copy failed:', attachment.storagePath, error);
          return attachment;
        }
      }));
    }

    /** Réglages › Dossier partagé : chiffre les fichiers versés avant que l'application ne le fasse d'office. */
    async function encryptOlderFiles() {
      if (!sharedFolderHandle) return showToast('Reliez d’abord un dossier partagé');
      const files = await runWithLoading(listReadableFiles);
      if (!files.length) {
        const isTeamProtected = teamExchange.getState() === 'ready';
        return showToast(`Aucun fichier à chiffrer${isTeamProtected ? '' : '. Ceux hors projet demandent d’abord un mot de passe d’équipe.'}`);
      }
      const projectIds = [...new Set(files.map((file) => file.owner))].filter((owner) => owner !== 'global');
      const late = new Set((await Promise.all(projectIds.map((projectId) => listMembersMissingUpdate(projectId)))).flat());
      const many = files.length > 1;
      const accepted = await window.TaskMDAUI.askConfirm(
        `Chiffrer ${many ? `${files.length} fichiers` : 'un fichier'} ?\n`
        + 'Les fichiers d’un projet ne s’ouvriront plus que pour ses membres, les autres pour l’équipe. Ils s’ouvriront depuis l’application, et non plus depuis l’Explorateur Windows. Leur nom reste visible dans le dossier.\n\n'
        + (late.size ? `L’application n’est pas à jour chez ${[...late].join(', ')} : ces fichiers y seront illisibles d’ici là.` : 'Mettez d’abord tous les postes à jour : une version plus ancienne ne sait pas ouvrir ces fichiers.'),
        { confirmLabel: 'Chiffrer', cancelLabel: 'Annuler' }
      );
      if (!accepted) return;
      const failed = await runWithLoading(() => encryptFiles(files));
      showToast(failed ? `${failed} fichier(s) sur ${files.length} non chiffré(s) : réessayez plus tard` : `Fichier${many ? 's chiffrés' : ' chiffré'}`);
    }

    /** Essaie les clés sur l'événement le plus récent : une clé remplacée depuis n'ouvre plus que le début de l'historique. */
    async function validateSharedKeyAgainstProjectEvents(projectId, keys) {
      const folders = projectFolders.get(projectId);
      if (!folders?.eventsDir) return { validated: false, tested: false };
      try {
        const entries = [];
        for await (const entry of folders.eventsDir.values()) entries.push(entry);
        for (const entry of entries.sort((a, b) => b.name.localeCompare(a.name, 'en', { numeric: true }))) {
          if (entry.kind !== 'file' || !entry.name.endsWith('.json')) continue;
          try {
            const file = await entry.getFile();
            const content = await file.text();
            const wrapper = JSON.parse(content || '{}');
            if (!(wrapper?.version === 'v1-e2e-encrypted' && typeof wrapper?.encrypted === 'string')) continue;
            await decryptWithProjectKeys(wrapper.encrypted, keys);
            return { validated: true, tested: true };
          } catch (error) {
            if (error?.name === 'OperationError' || error?.name === 'DataError') {
              return { validated: false, tested: true };
            }
            // fichier invalide: continuer
          }
        }
      } catch (error) {
        console.warn('Unable to validate shared key against project events:', error);
      }
      return { validated: true, tested: false };
    }

    const SHARED_KEY_REJECTED = 'La clé n’ouvre pas ce projet partagé';

    async function attachSharedProjectKeyFromPassphrase(projectId, passphrase) {
      const sharedKey = await window.TaskMDACrypto.deriveSharedKeyFromPassphrase(passphrase, projectId);
      return attachSharedProjectKey(projectId, await window.TaskMDACrypto.exportSharedKey(sharedKey), { passphrase });
    }

    /** Conserve la clé d'un projet partagé après l'avoir essayée sur ses données, puis charge le projet. Renvoie le nombre d'événements lus. */
    async function attachSharedProjectKey(projectId, sharedKey, { passphrase = null, previousKeys = [], creatorId = null } = {}) {
      if (sharedFolderHandle) {
        await registerProject(projectId);
        const keyValidation = await validateSharedKeyAgainstProjectEvents(projectId, await importProjectKeys({ sharedKey, previousKeys }));
        if (keyValidation.tested && !keyValidation.validated) throw new Error(SHARED_KEY_REJECTED);
      }
      await putEncrypted('sharedKeys', {
        projectId,
        sharedKey,
        previousKeys,
        creatorId,
        passphrase,
        createdAt: Date.now()
      }, 'projectId');
      localSharedKeyProjectIds.add(projectId);
      if (!sharedFolderHandle) return 0;

      const events = await readEventsFromSharedFolder(projectId, false);
      for (const event of events) {
        await processEvent(event);
        knownEventIds.add(event.eventId);
      }
      await refreshHome();
      if (isProjectsListViewActive()) {
        await renderProjects();
      }
      return events.length;
    }

    /**
     * Clé reçue d'un membre pour un projet déjà ouvert. Toutes les clés connues sont gardées ; les envois utilisent la plus
     * récente, c'est-à-dire celle qui cite l'autre parmi ses anciennes clés. Si deux responsables ont changé la clé en même
     * temps, tous les postes retiennent la même.
     */
    async function adoptProjectKey(projectId, { sharedKey, previousKeys = [] }) {
      const held = await getDecrypted('sharedKeys', projectId, 'projectId');
      const heldPrevious = held.previousKeys || [];
      const replaces = previousKeys.includes(held.sharedKey) || (!heldPrevious.includes(sharedKey) && sharedKey > held.sharedKey);
      const current = replaces ? sharedKey : held.sharedKey;
      const known = new Set([sharedKey, ...previousKeys, held.sharedKey, ...heldPrevious]);
      known.delete(current);
      await putEncrypted('sharedKeys', {
        ...held, sharedKey: current, previousKeys: [...known], passphrase: replaces ? null : held.passphrase
      }, 'projectId');
      unreadableEventFiles.delete(projectId);
    }

    /** La clé d'un projet ouvert à tous en lecture ne change pas : une personne retirée peut encore le consulter. */
    async function hasReplaceableKey(state) {
      const { projectId, sharingMode, readAccess } = state.project;
      return sharingMode === 'shared' && readAccess !== 'public' && !!(await getDecrypted('sharedKeys', projectId, 'projectId'))?.sharedKey;
    }

    /** Noms des membres dont le poste ne saurait pas recevoir une nouvelle clé après le retrait de `removedUserId`. */
    async function listMembersMissingUpdate(projectId, removedUserId) {
      const state = await getProjectState(projectId);
      if (teamExchange.getState() !== 'ready' || !await hasReplaceableKey(state)) return [];
      return state.members
        .filter(({ userId }) => userId !== removedUserId && !getCurrentUserIdAliases().has(userId) && !invitations.isUpToDate(userId))
        .map(({ userId, displayName }) => resolveKnownUserIdentity(userId, displayName).name);
    }

    /**
     * Après le retrait d'un membre : la clé du projet doit changer, pour que cette personne ne puisse plus lire la suite.
     * Renvoie ce qu'il faut dire à l'utilisateur si le changement ne peut pas se faire maintenant.
     */
    async function requestProjectKeyRenewal(projectId) {
      const state = await getProjectState(projectId);
      if (!await hasReplaceableKey(state)) return '';
      if (!isProjectMember(state, currentUser.userId)) return 'La clé du projet n’a pas changé : seul un membre du projet peut la remplacer';
      await putEncrypted('sharedKeys', { ...await getDecrypted('sharedKeys', projectId, 'projectId'), renew: true }, 'projectId');
      projectKeysToRenew.add(projectId);
      return {
        none: 'La clé du projet changera dès que l’administrateur aura choisi un mot de passe d’équipe (Réglages › Dossier partagé)',
        locked: 'La clé du projet changera quand vous aurez saisi le mot de passe d’équipe (Réglages › Dossier partagé)'
      }[teamExchange.getState()] || '';
    }

    async function renewProjectKeys() {
      if (!projectKeysToRenew.size || teamExchange.getState() !== 'ready') return;
      // Ce qui précède part d'abord avec l'ancienne clé : la personne retirée doit apprendre son départ.
      const waiting = new Set((await sharedOutbox.list()).map((item) => item.projectId));
      for (const projectId of [...projectKeysToRenew]) {
        if (waiting.has(projectId)) continue;
        projectKeysToRenew.delete(projectId);
        const { renew, ...row } = await getDecrypted('sharedKeys', projectId, 'projectId');
        const sharedKey = await window.TaskMDACrypto.exportSharedKey(await window.TaskMDACrypto.generateSharedKey());
        await putEncrypted('sharedKeys', { ...row, sharedKey, previousKeys: [row.sharedKey, ...(row.previousKeys || [])], passphrase: null }, 'projectId');
        await invitations.shareKeys(projectId);
        const state = await getProjectState(projectId);
        if (state?.project.joinPassphrase) await nexusApi.projects.update(projectId, { joinPassphrase: null }, { silent: true });
      }
    }

    const LEGACY_SHARED_KEY_AUDIT_STORAGE_KEY = 'taskmda_legacy_shared_key_audited_projects_v1';

    function loadLegacySharedKeyAuditedProjects() {
      try {
        const parsed = JSON.parse(localStorage.getItem(LEGACY_SHARED_KEY_AUDIT_STORAGE_KEY) || '[]');
        if (!Array.isArray(parsed)) return new Set();
        return new Set(parsed.map((id) => String(id || '').trim()).filter(Boolean));
      } catch (_) {
        return new Set();
      }
    }

    function saveLegacySharedKeyAuditedProjects(ids) {
      const values = Array.from(ids || [])
        .map((id) => String(id || '').trim())
        .filter(Boolean);
      localStorage.setItem(LEGACY_SHARED_KEY_AUDIT_STORAGE_KEY, JSON.stringify(values));
    }

    function markLegacySharedKeyProjectsAsAudited(projectIds = []) {
      const audited = loadLegacySharedKeyAuditedProjects();
      const ids = Array.isArray(projectIds) ? projectIds : [];
      let added = 0;
      ids.forEach((id) => {
        const normalized = String(id || '').trim();
        if (!normalized || audited.has(normalized)) return;
        audited.add(normalized);
        added += 1;
      });
      saveLegacySharedKeyAuditedProjects(audited);
      return added;
    }

    // Rechargement robuste des projets collaboratifs
    async function discoverAndLoadExistingProjects(options = {}) {
      const stats = {
        projectsFound: 0,
        projectsLoaded: 0,
        projectsSkippedMissingKey: 0,
        eventsLoaded: 0,
        legacySharedKeyFilesDetected: 0,
        legacySharedKeyProjectIds: [],
        rebuildSkippedProjects: []
      };
      if (!sharedFolderHandle) return stats;
      const shouldRebuildLocal = options.rebuildLocal === true;

      debugLog('Discovering existing projects...');

      try {
        const projectsDir = await sharedFolderHandle.getDirectoryHandle('projects', { create: true });
        const auditedLegacySharedKeys = loadLegacySharedKeyAuditedProjects();

        for await (const entry of projectsDir.values()) {
          if (entry.kind !== 'directory') continue;
          stats.projectsFound += 1;

          const projectId = entry.name;
          if (isUnsafeSharedRecord(`projects/${projectId}`, { projectId })) continue;
          debugLog('Found project:', projectId);
          await registerProject(projectId);
          if (await detectLegacySharedKeyFile(projectId)) {
            if (!auditedLegacySharedKeys.has(projectId)) {
              stats.legacySharedKeyFilesDetected += 1;
              stats.legacySharedKeyProjectIds.push(projectId);
            }
            if (!loggedLegacySharedKeyProjectIds.has(projectId)) {
              console.info('Legacy shared-key.json detected and ignored for security:', projectId);
              loggedLegacySharedKeyProjectIds.add(projectId);
            }
          }

          const sharedKeyData = await getDecrypted('sharedKeys', projectId, 'projectId');

          const events = await readEventsFromSharedFolder(projectId, false);
          debugLog(`Loading ${events.length} events from project ${projectId}`);
          stats.eventsLoaded += events.length;
          if (events.some((event) => event.type === EventTypes.CREATE_PROJECT)) rememberSharedProject(projectId);
          if (events.length > 0) {
            stats.projectsLoaded += 1;
          } else if (!sharedKeyData) {
            stats.projectsSkippedMissingKey += 1;
          }

          if (!shouldRebuildLocal || !await replayProject(projectId)) {
            if (shouldRebuildLocal) {
              console.warn('Rebuild skipped, local state kept:', projectId);
              stats.rebuildSkippedProjects.push({ projectId, reason: events.length ? 'incomplete-history' : 'unreadable-shared-events' });
            }
            for (const event of events) {
              await processEvent(event);
              knownEventIds.add(event.eventId);
            }
          }

          const refreshedState = await getProjectState(projectId, { ignoreAccessCheck: true });
          if (refreshedState && !hasProjectAccess(refreshedState)) {
            if (!loggedInaccessibleSharedProjectIds.has(projectId)) {
              console.info('Project loaded from shared folder is currently not accessible for this user, keeping local state:', projectId);
              loggedInaccessibleSharedProjectIds.add(projectId);
            }
          }
        }

        debugLog('All existing projects loaded');
      } catch (error) {
        if (error?.name === 'NotFoundError') {
          throw error;
        }
        console.error('Error discovering projects:', error);
      }
      return stats;
    }

    async function getSavedSharedFolderHandle() {
      try {
        const handlesDb = await openDB('taskmda-handles', 1, {
          upgrade(db) {
            if (!db.objectStoreNames.contains('handles')) {
              db.createObjectStore('handles', { keyPath: 'key' });
            }
          }
        });
        const row = await handlesDb.get('handles', 'sharedFolder');
        return row?.handle || null;
      } catch (error) {
        console.warn('Could not load saved handle:', error);
        return null;
      }
    }

    /** Des envois attendent un dossier d'un autre nom : est-ce le même, renommé ou déplacé ? */
    async function askFolderRenamed(name) {
      const waiting = (await sharedOutbox.list()).filter(({ folder }) => folder !== name);
      for (const former of new Set(waiting.map(({ folder }) => folder))) {
        const count = waiting.filter(({ folder }) => folder === former).length;
        const isSame = await window.TaskMDAUI.askConfirm(
          `« ${name} » est-il le dossier « ${former} », renommé ou déplacé ?\n\n${count} modification${count > 1 ? 's' : ''} en attente ${count > 1 ? 'partiront' : 'partira'} alors dans ce dossier. Sinon, elle${count > 1 ? 's restent' : ' reste'} sur ce poste jusqu’au retour de « ${former} ».`,
          { confirmLabel: 'Oui, c’est le même', cancelLabel: 'Non, c’est un autre dossier' }
        );
        if (isSame) await sharedOutbox.redirect(former, name);
      }
    }

    async function connectSharedFolderHandle(handle, showNotice = true, options = {}) {
      if (!handle) return false;
      try {
        sharedFolderHandle = handle;
        projectFolders = new Map();
        knownEventIds = new Set();
        teamExchange.reset();
        invitations.reset();
        signatures.reset();
        releaseHeldChanges();
        const isOtherName = localStorage.getItem(SHARED_FOLDER_NAME_KEY) !== handle.name;
        localStorage.setItem(SHARED_FOLDER_NAME_KEY, getSharedFolderName());
        await teamExchange.refresh().catch((error) => {
          if (error?.name === 'NotFoundError') throw error;
          console.warn('Team exchange state unavailable, retried while polling:', error);
        });
        await refreshLocalSharedKeyProjectIds();
        await loadAppBrandingConfig();
        await readTeamSigners();
        await syncGlobalMessagesFromSharedFolder();
        await sharedItems.sync();
        if (isOtherName) await askFolderRenamed(handle.name);
        // Avant la lecture des projets : une reconstruction repart de ce que contient le dossier.
        await sharedOutbox.flush();
        const loadStats = await discoverAndLoadExistingProjects(options);
        await syncGlobalFeedFromSharedFolder();
        await withdrawPrivateAnnouncements();
        await yieldToTeamSettings();
        await syncWorkflowFromSharedFolder();
        await syncInvitations();
        if (!isPolling) startPolling();
        updateSyncStatus('connected');
        await refreshHome();
        if (isProjectsListViewActive()) {
          await renderProjects();
        }
        ensureAutoEncryptedUserBackupToSharedFolder({ force: true, silent: true });
        if (showNotice) {
          if ((loadStats?.projectsFound || 0) === 0) {
            showToast('Dossier connecté, aucun projet collaboratif détecté');
          } else {
            const loaded = Number(loadStats?.projectsLoaded || 0);
            const skipped = Number(loadStats?.projectsSkippedMissingKey || 0);
            showToast(`Dossier connecté: ${loaded} projet(s) chargé(s), ${skipped} ignoré(s)`);
            if (skipped > 0) {
              addNotification(
                'Synchronisation',
                'Certains projets partagés ne vous sont pas ouverts. Un de leurs responsables peut vous y inviter.',
                null,
                { actorName: 'Système', allowSelf: true, targetView: 'settings', dedupeKey: 'shared-missing-key' }
              );
            }
            const legacyKeyFiles = Number(loadStats?.legacySharedKeyFilesDetected || 0);
            if (legacyKeyFiles > 0) {
              showToast(`Alerte sécurité: ${legacyKeyFiles} fichier(s) shared-key.json historique(s) détecté(s)`);
              addNotification(
                'Sécurité',
                'Des fichiers shared-key.json historiques ont été détectés puis ignorés. Supprimez-les du dossier partagé après vérification de vos projets.',
                null,
                {
                  actorName: 'Système',
                  allowSelf: true,
                  targetView: 'settings',
                  actionType: 'mark-legacy-shared-key-treated',
                  actionLabel: 'Marquer comme traité',
                  actionPayload: { projectIds: loadStats?.legacySharedKeyProjectIds || [] },
                  dedupeKey: `legacy-shared-key-alert:${(loadStats?.legacySharedKeyProjectIds || []).slice().sort().join('|')}`
                }
              );
            }
            const rebuildSkippedCount = Number(loadStats?.rebuildSkippedProjects?.length || 0);
            if (rebuildSkippedCount > 0) {
              const ids = (loadStats.rebuildSkippedProjects || [])
                .map((row) => String(row?.projectId || '').trim())
                .filter(Boolean);
              const joinedIds = ids.slice(0, 4).join(', ');
              const suffix = ids.length > 4 ? ' ...' : '';
              addNotification(
                'Synchronisation',
                `Reconstruction ignorée (historique incomplet) pour ${rebuildSkippedCount} projet(s): ${joinedIds}${suffix}`,
                null,
                { actorName: 'Système', allowSelf: true, targetView: 'settings', dedupeKey: `rebuild-skipped:${ids.sort().join('|')}` }
              );
            }
          }
          addNotification('Connexion', 'Dossier partagé connecté', null);
          void offerUnsharedProjects();
        }
        if (teamExchange.getState() === 'locked') void askTeamPassword();
        else void teamExchange.convert().catch((error) => console.warn('Team exchange protection pending:', error));
        return true;
      } catch (error) {
        if (error?.name === 'NotFoundError') {
          console.warn('Shared folder is no longer available, unlinking saved handle:', error);
          await clearSavedSharedFolderHandle();
          await disconnectSharedFolder(false);
          showToast('Le dossier collaboratif a été supprimé ou déplacé. Liaison retirée.');
          addNotification(
            'Connexion',
            'Le dossier collaboratif n\'existe plus. Veuillez sélectionner un nouveau dossier.',
            null,
            { actorName: 'Système', allowSelf: true, targetView: 'settings', dedupeKey: 'shared-folder-missing' }
          );
          return false;
        }
        throw error;
      }
    }

    function askCollaborativeReload(sourceLabel = 'liaison') {
      return window.TaskMDAUI.askConfirm(
        `Recharger les projets et tâches collaboratifs (${sourceLabel}) ?\n\n` +
        'Les données de ce poste seront reconstruites depuis le dossier lié. Sinon, le dossier est connecté sans reconstruction immédiate.',
        { confirmLabel: 'Recharger', cancelLabel: 'Connecter seulement' }
      );
    }

    async function tryConnectSavedFolder() {
      if (!isFileSystemSupported()) return false;
      const savedHandle = await getSavedSharedFolderHandle();
      if (!savedHandle) {
        updateFolderButtons();
        return false;
      }
      try {
        let permission = await savedHandle.queryPermission({ mode: 'readwrite' });
        if (permission === 'prompt') {
          permission = await savedHandle.requestPermission({ mode: 'readwrite' });
        }
        if (permission !== 'granted') {
          updateFolderButtons();
          return false;
        }
        // En reconnexion automatique, ne pas reconstruire le local par défaut.
        // La reconstruction complète reste possible via liaison manuelle.
        await connectSharedFolderHandle(savedHandle, false, { rebuildLocal: false });
        return true;
      } catch (error) {
        console.warn('Saved folder re-connection failed:', error);
        await clearSavedSharedFolderHandle();
        updateFolderButtons();
        return false;
      }
    }

    async function disconnectSharedFolder(forgetSavedHandle = true) {
      sharedFolderHandle = null;
      projectFolders = new Map();
      knownEventIds = new Set();
      teamExchange.reset();
      invitations.reset();
      showTeamPasswordState();
      if (forgetSavedHandle) localStorage.removeItem(SHARED_FOLDER_NAME_KEY);
      void sharedOutbox.flush();
      stopPolling();
      if (forgetSavedHandle) {
        await clearSavedSharedFolderHandle();
      }
      updateSyncStatus('disconnected');
      updateFolderButtons();
      await refreshHome();
      if (isProjectsListViewActive()) {
        await renderProjects();
      }
      showToast('Visibilité privée active');
    }

    async function loadAppBrandingConfig() {
      const local = await getAppBrandingConfig();
      if (local) {
        appBranding = local;
      } else {
        appBranding = normalizeAppBrandingConfig({
          appName: DEFAULT_APP_BRANDING.appName,
          appSubtitle: DEFAULT_APP_BRANDING.appSubtitle,
          adminUserId: currentUser?.userId || '',
          // Config générée par défaut: ne doit jamais primer sur une config partagée existante.
          updatedAt: 1
        });
        await saveAppBrandingConfig(appBranding, { sync: false });
      }

      if (sharedFolderHandle) {
        await syncAdminFile().catch((error) => console.warn('App branding shared config sync failed:', error));
      }

      if (!String(appBranding?.adminUserId || '').trim() && currentUser?.userId) {
        appBranding = normalizeAppBrandingConfig({
          ...(appBranding || {}),
          adminUserId: currentUser.userId,
          updatedAt: Date.now()
        });
        await saveAppBrandingConfig(appBranding, { sync: !!sharedFolderHandle });
      }
      await bindLegacySuperAdminIfEligible();

      applyAppBrandingToHeader();
      return appBranding;
    }

    const VIEW_SECTION_META = {
      globalHub: {
        label: 'Navigation transverse',
        tabs: {
          tasks: { label: 'Tâches', buttonId: 'nav-tasks' },
          notes: { label: 'Notes', buttonId: 'nav-notes' },
          workflow: { label: 'Workflow', buttonId: 'nav-workflow' },
          calendar: { label: 'Calendrier', buttonId: 'nav-calendar' },
          docs: { label: 'Documents', buttonId: 'nav-docs' },
          messages: { label: 'Messagerie', buttonId: 'nav-messages' },
          feed: { label: "Fil d'info", buttonId: 'nav-feed' },
          rgpd: { label: 'RGPD', buttonId: 'nav-rgpd' },
          si: { label: 'État du SI', buttonId: 'nav-si' },
          cartography: { label: 'Cartographie', buttonId: 'nav-cartography' },
          settings: { label: 'Réglages', buttonId: 'nav-settings' }
        }
      },
      globalTasks: {
        label: 'Tâches transverses',
        tabs: {
          kanban: { label: 'Tableau', buttonId: 'global-tasks-view-kanban' },
          list: { label: 'Liste', buttonId: 'global-tasks-view-list' },
          cards: { label: 'Cartes', buttonId: 'global-tasks-view-cards' },
          calendar: { label: 'Calendrier', buttonId: 'global-tasks-view-calendar' },
          archives: { label: 'Archives', buttonId: 'global-tasks-view-archives' }
        }
      },
      globalNotes: {
        label: 'Notes',
        tabs: {
          cards: { label: 'Cartes', buttonId: 'global-notes-view-cards' },
          list: { label: 'Liste', buttonId: 'global-notes-view-list' }
        }
      },
      project: {
        label: 'Projet',
        tabs: {
          overview: { label: 'Aperçu', buttonId: 'view-overview' },
          cards: { label: 'Cartes', buttonId: 'view-cards' },
          list: { label: 'Liste', buttonId: 'view-list' },
          kanban: { label: 'Tableau', buttonId: 'view-kanban' },
          gantt: { label: 'Planning', buttonId: 'view-gantt' },
          timeline: { label: 'Calendrier', buttonId: 'view-timeline' },
          notes: { label: 'Notes', buttonId: 'view-notes' },
          chat: { label: 'Discussion', buttonId: 'view-chat' },
          docs: { label: 'Documents', buttonId: 'view-docs' },
          activity: { label: 'Journal', buttonId: 'view-activity' },
          archives: { label: 'Tâches archivées', buttonId: 'view-archives' }
        }
      },
      workflow: {
        label: 'Workflow',
        tabs: {
          organigram: { label: 'Organigramme', buttonId: 'workflow-view-organigram' },
          organization: { label: 'Arbre', buttonId: 'workflow-view-organization' },
          agents: { label: 'Agents', buttonId: 'workflow-view-agents' },
          map: { label: 'Liens', buttonId: 'workflow-view-map' },
          processes: { label: 'Processus', buttonId: 'workflow-view-processes' },
          templates: { label: 'Modèles', buttonId: 'workflow-view-templates' },
          tasks: { label: 'Tâches en liste', buttonId: 'workflow-view-tasks' },
          kanban: { label: 'Tâches en tableau', buttonId: 'workflow-view-kanban' },
          timeline: { label: 'Tâches en calendrier', buttonId: 'workflow-view-timeline' },
          procedures: { label: 'Procédures', buttonId: 'workflow-view-procedures' },
          software: { label: 'Logiciels', buttonId: 'workflow-view-software' },
          jobTitles: { label: 'Postes', buttonId: 'workflow-view-jobTitles' },
          roles: { label: 'Rôles', buttonId: 'workflow-view-roles' },
          contingency: { label: 'Contingence', buttonId: 'workflow-view-contingency' },
          governance: { label: 'À traiter', buttonId: 'workflow-view-governance' },
          analytics: { label: 'Chiffres', buttonId: 'workflow-view-analytics' },
          permissions: { label: 'Habilitations', buttonId: 'workflow-view-permissions' },
          journal: { label: 'Journal', buttonId: 'workflow-view-journal' }
        }
      },
      globalCalendar: {
        label: 'Calendrier',
        tabs: {
          grid: { label: 'Mois', buttonId: 'global-calendar-view-grid' },
          week: { label: 'Semaine', buttonId: 'global-calendar-view-week' },
          year: { label: 'Année', buttonId: 'global-calendar-view-year' },
          list: { label: 'Liste', buttonId: 'global-calendar-view-list' }
        }
      },
      globalFeed: {
        label: "Fil d'info",
        tabs: {
          all: { label: 'Tout', buttonId: 'global-feed-view-all' },
          manual: { label: 'Publications', buttonId: 'global-feed-view-manual' },
          auto: { label: 'Activité', buttonId: 'global-feed-view-auto' }
        }
      }
    };

    const DEFAULT_VIEW_OPTIONS = {
      sections: {
        globalHub: { defaultTab: 'tasks', tabs: { tasks: true, notes: true, workflow: true, calendar: true, docs: true, messages: true, feed: true, rgpd: true, settings: true } },
        globalTasks: { defaultTab: 'kanban', tabs: { kanban: true, list: true, cards: true, calendar: true, archives: true } },
        globalNotes: { defaultTab: 'cards', tabs: { cards: true, list: true } },
        project: { defaultTab: 'kanban', tabs: { overview: true, cards: true, list: true, kanban: true, gantt: true, timeline: true, notes: true, chat: true, docs: true, activity: true, archives: true } },
        workflow: { defaultTab: 'organigram', tabs: { map: true, organization: true, organigram: true, agents: true, processes: true, templates: true, tasks: true, kanban: true, timeline: true, procedures: true, software: true, jobTitles: true, roles: true, contingency: true, analytics: true, governance: true, permissions: true, journal: true } },
        globalCalendar: { defaultTab: 'grid', tabs: { grid: true, week: true, year: true, list: true } },
        globalFeed: { defaultTab: 'all', tabs: { all: true, manual: true, auto: true } }
      },
      ui: {
        workflowActionButtons: 'icon',
        feedSummaryAutoEnabled: true,
        wide: true
      }
    };

    let viewOptions = DEFAULT_VIEW_OPTIONS;

    function normalizeWorkflowActionButtonsMode(rawMode) {
      return coreNormalizeWorkflowActionButtonsMode(rawMode);
    }

    function getWorkflowActionButtonsMode() {
      return normalizeWorkflowActionButtonsMode(viewOptions?.ui?.workflowActionButtons);
    }

    function isFeedSummaryAutoEnabled() {
      return viewOptions?.ui?.feedSummaryAutoEnabled !== false;
    }

    function applyWorkspaceWidthMode() {
      const workspace = document.querySelector('.workspace');
      if (!workspace) return;
      const shouldUseWideLayout = viewOptions.ui.wide;
      workspace.classList.toggle('max-w-7xl', !shouldUseWideLayout);
      workspace.classList.toggle('mx-auto', !shouldUseWideLayout);
      workspace.setAttribute('data-workspace-width', shouldUseWideLayout ? 'wide' : 'default');
    }

    function applyWorkflowActionButtonsModeToUI() {
      document.documentElement.setAttribute('data-wf-action-buttons', getWorkflowActionButtonsMode());
    }

    function normalizeActionButtonLabel(value) {
      return coreNormalizeActionButtonLabel(value);
    }

    function normalizeActionToken(value) {
      return coreNormalizeActionToken(value);
    }

    const actionUiHarmonizer = window.TaskMDAActionUiHarmonizer?.create?.({
      normalizeActionButtonLabel,
      normalizeActionToken,
      getWorkflowActionButtonsMode
    }) || null;

    function scheduleActionButtonsDecorate() {
      if (!actionUiHarmonizer?.scheduleActionButtonsDecorate) return;
      actionUiHarmonizer.scheduleActionButtonsDecorate();
    }

    function ensureActionButtonsObserver() {
      if (!actionUiHarmonizer?.ensureActionButtonsObserver) return;
      actionUiHarmonizer.ensureActionButtonsObserver();
    }

    function deepClone(value) {
      try {
        return JSON.parse(JSON.stringify(value));
      } catch (_) {
        return value;
      }
    }

    function ensureViewSectionIntegrity(sectionKey, sectionOptions) {
      const meta = VIEW_SECTION_META[sectionKey];
      const safe = sectionOptions && typeof sectionOptions === 'object' ? sectionOptions : {};
      const result = { defaultTab: '', tabs: {}, pinned: {} };
      const keys = Object.keys(meta?.tabs || {});
      keys.forEach((tabKey) => {
        let val = safe.tabs?.[tabKey] !== false;
        // Forcer la visibilité des rubriques critiques dans la sidebar pour éviter le blocage utilisateur
        if (sectionKey === 'globalHub' && (tabKey === 'settings' || tabKey === 'dashboard')) {
          val = true;
        }
        result.tabs[tabKey] = val;
      });
      const enabledKeys = keys.filter((tabKey) => result.tabs[tabKey]);
      if (enabledKeys.length === 0 && keys.length > 0) {
        result.tabs[keys[0]] = true;
        enabledKeys.push(keys[0]);
      }
      
      keys.forEach((tabKey) => {
        // Le menu n'a pas de « Plus » : une rubrique y reste visible tant que l'Admin ne l'a pas détachée.
        // Ailleurs, les 4 premiers onglets activés sont visibles, les autres sous « Plus ».
        const enabledIndex = enabledKeys.indexOf(tabKey);
        result.pinned[tabKey] = sectionKey === 'globalHub' ? safe.pinned?.[tabKey] !== false : enabledIndex >= 0 && enabledIndex < 4;
      });

      const enabledAfterFix = keys.filter((tabKey) => result.tabs[tabKey]);
      // L'ancienne chronologie des tâches est devenue la liste groupée par échéance.
      const requestedDefault = sectionKey === 'globalTasks' && safe.defaultTab === 'timeline' ? 'list' : String(safe.defaultTab || '');
      result.defaultTab = enabledAfterFix.includes(requestedDefault) ? requestedDefault : (enabledAfterFix[0] || keys[0] || '');
      return result;
    }

    function normalizeViewOptions(raw = {}) {
      const defaults = deepClone(DEFAULT_VIEW_OPTIONS);
      const hasSections = raw && typeof raw === 'object' && raw.sections && typeof raw.sections === 'object';
      const next = hasSections ? { sections: {} } : defaults;
      if (hasSections) {
        Object.keys(VIEW_SECTION_META).forEach((sectionKey) => {
          next.sections[sectionKey] = ensureViewSectionIntegrity(sectionKey, raw.sections?.[sectionKey]);
        });
      } else {
        next.sections.globalTasks.tabs.list = Boolean(raw?.globalTasksList !== false);
        next.sections.project.tabs.list = Boolean(raw?.projectTasksList !== false);
        next.sections.globalCalendar.tabs.list = Boolean(raw?.calendarList !== false);
        Object.keys(VIEW_SECTION_META).forEach((sectionKey) => {
          next.sections[sectionKey] = ensureViewSectionIntegrity(sectionKey, next.sections[sectionKey]);
        });
      }
      next.ui = {
        workflowActionButtons: normalizeWorkflowActionButtonsMode(raw?.ui?.workflowActionButtons || defaults?.ui?.workflowActionButtons),
        feedSummaryAutoEnabled: raw?.ui?.feedSummaryAutoEnabled !== false,
        // Avant, une case par page : celle des projets vaut pour toutes.
        wide: raw?.ui?.wide ?? (raw?.ui?.workspaceWideSections?.projects !== false)
      };
      return next;
    }

    function getEnabledTabs(sectionKey) {
      const section = viewOptions?.sections?.[sectionKey];
      const metaTabs = Object.keys(VIEW_SECTION_META[sectionKey]?.tabs || {});
      return metaTabs.filter((tabKey) => section?.tabs?.[tabKey] !== false);
    }

    function getDefaultTab(sectionKey) {
      const enabled = getEnabledTabs(sectionKey);
      const requested = String(viewOptions?.sections?.[sectionKey]?.defaultTab || '');
      return enabled.includes(requested) ? requested : (enabled[0] || '');
    }

    function isTabEnabled(sectionKey, tabKey) {
      return viewOptions?.sections?.[sectionKey]?.tabs?.[tabKey] !== false;
    }

    function isTabPinned(sectionKey, tabKey) {
      if (sectionKey !== 'globalHub') return true;
      if (tabKey === 'settings') return true;
      return viewOptions?.sections?.[sectionKey]?.pinned?.[tabKey] !== false;
    }

    /** Les rubriques et leurs onglets viennent de l'équipe, le reste de chacun. */
    async function getViewOptions() {
      const own = (await getDecrypted('appSettings', 'viewOptions', 'key'))?.value;
      return normalizeViewOptions({ ...own, sections: await readTeamSetting('team:menu') });
    }

    async function loadViewOptions() {
      viewOptions = await getViewOptions();
      applyViewOptionsToUI();
      return viewOptions;
    }

    // Dernier onglet d'ouverture appliqué : l'écran le suit tant que la personne n'en a pas choisi un autre.
    const appliedDefaultTabs = { globalNotes: 'cards', globalCalendar: 'grid', globalFeed: 'all' };

    function followDefaultTab(sectionKey, current) {
      const next = getDefaultTab(sectionKey);
      const isFollowing = current === appliedDefaultTabs[sectionKey] || !isTabEnabled(sectionKey, current);
      appliedDefaultTabs[sectionKey] = next;
      return isFollowing ? next : current;
    }

    function applyViewOptionsToUI() {
      applyWorkflowActionButtonsModeToUI();
      scheduleActionButtonsDecorate();
      Object.entries(VIEW_SECTION_META).forEach(([sectionKey, sectionMeta]) => {
        Object.entries(sectionMeta.tabs).forEach(([tabKey, tabMeta]) => {
          const btn = document.getElementById(tabMeta.buttonId);
          if (!btn) return;
          // Le pinning ne concerne que la barre laterale transverse (globalHub).
          // Les onglets internes restent accessibles tant qu'ils sont actives.
          const visible = sectionKey === 'globalHub'
            ? (isTabEnabled(sectionKey, tabKey) && isTabPinned(sectionKey, tabKey))
            : isTabEnabled(sectionKey, tabKey);
          btn.classList.toggle('hidden', !visible);
        });
      });
      shellUiRuntime?.refreshNavGroups();
      document.querySelectorAll('#create-menu [data-hub-tab]').forEach((item) => {
        item.classList.toggle('hidden', !isTabEnabled('globalHub', item.dataset.hubTab));
      });

      const chosenTasksView = localStorage.getItem('taskmda_global_tasks_view');
      globalTasksViewMode = [chosenTasksView === 'timeline' ? 'list' : chosenTasksView, getDefaultTab('globalTasks'), ...GLOBAL_TASK_VIEWS]
        .find((view) => GLOBAL_TASK_VIEWS.includes(view) && isTabEnabled('globalTasks', view)) || 'list';
      globalNotesViewMode = followDefaultTab('globalNotes', globalNotesViewMode);
      globalCalendarViewMode = followDefaultTab('globalCalendar', globalCalendarViewMode);
      globalFeedViewMode = followDefaultTab('globalFeed', globalFeedViewMode);
      if (workspaceMode === 'global' && !isTabEnabled('globalHub', globalWorkspaceView)) {
        const fallbackWorkspace = getDefaultTab('globalHub') || 'tasks';
        showGlobalWorkspace(fallbackWorkspace).catch(() => null);
        return;
      }

      if (workspaceMode === 'project') setProjectView(activeProjectView);

      workflowRuntime?.screen.draw();

      if (isGlobalTasksViewActive()) {
        renderGlobalTasks().catch(() => null);
      }
      if (workspaceMode === 'global' && globalWorkspaceView === 'calendar') {
        renderGlobalCalendar().catch(() => null);
      }
      if (workspaceMode === 'global' && globalWorkspaceView === 'notes') {
        renderGlobalNotes().catch(() => null);
      }
      if (isGlobalFeedViewActive()) {
        renderGlobalFeed().catch(() => null);
      }
      renderGlobalSettings().catch(() => null);
      applyWorkspaceWidthMode();
    }

    /**
     * Écriture immédiate d'un événement dans l'espace partagé (mode chiffré E2E).
     * Retourne `true` si le fichier est écrit, `false` sinon.
     */
    async function writeEventToSharedFolderNow(projectId, event) {
      const folders = projectFolders.get(projectId);
      if (!folders) return false;
      try {
        // Récupérer la clé partagée du projet
        const sharedKeyData = await getDecrypted('sharedKeys', projectId, 'projectId');

        if (!sharedKeyData?.sharedKey) {
          console.warn('Shared key unavailable, encrypted write refused:', projectId, event?.type);
          return false;
        }

        const sharedKey = await window.TaskMDACrypto.importSharedKey(sharedKeyData.sharedKey);

        // Chiffrer l'événement avec la clé partagée
        const isMine = event.author === currentUser.userId && !event.signature;
        const signedEvent = isMine ? { ...event, signature: await signatures.sign(`event:${projectId}`, event) } : event;
        const encryptedEvent = await window.TaskMDACrypto.encryptWithSharedKey(signedEvent, sharedKey);

        // Wrapper pour le fichier JSON
        const wrapper = {
          eventId: event.eventId,
          projectId: event.projectId,
          timestamp: event.timestamp,
          encrypted: encryptedEvent,
          version: 'v1-e2e-encrypted'
        };

        const fileName = `${event.timestamp}_${event.eventId}.json`;
        const fileHandle = await folders.eventsDir.getFileHandle(fileName, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(JSON.stringify(wrapper));
        await writable.close();

        knownEventIds.add(event.eventId);
        debugLog('E2E encrypted event written to shared folder:', fileName);
        return true;
      } catch (error) {
        console.error('Error writing encrypted event:', error);
        return false;
      }
    }

    /** La signature couvre le projet : un changement recopié d'un autre projet n'est pas valable. */
    function isAuthenticEvent(projectId, { signature, ...content }) {
      return signatures.check({ context: `event:${projectId}`, content, signature, author: content.author, time: content.timestamp });
    }

    /**
     * Synchronise le bootstrap d'un nouveau projet partagé:
     * - enregistrement dossier projet,
     * - persistance clé partagée locale,
     * - copie initiale des événements.
     */
    async function syncProjectBootstrapToSharedSpace(projectId, sharedKeyHex, events = []) {
      if (getSharedFolderName() === null || !projectId) {
        return { total: 0, synced: 0, failed: 0 };
      }
      const existingSharedKey = await getDecrypted('sharedKeys', projectId, 'projectId');
      if (!existingSharedKey?.sharedKey && String(sharedKeyHex || '').trim()) {
        await putEncrypted('sharedKeys', {
          projectId,
          sharedKey: String(sharedKeyHex || '').trim(),
          passphrase: null,
          createdAt: Date.now()
        }, 'projectId');
        localSharedKeyProjectIds.add(projectId);
      }
      // Du plus ancien au plus récent : un collègue peut lire le dossier pendant l'envoi.
      await queueProjectEvents(projectId, [...events].sort((a, b) => a.timestamp - b.timestamp));
      await sharedOutbox.flush();
      invitations.checkMembers();
      const waiting = new Set((await sharedOutbox.list()).map((item) => item.key));
      const failed = events.filter((event) => waiting.has(`project:${event.eventId}`)).length;
      return { total: events.length, synced: events.length - failed, failed };
    }

    /**
     * Synchronise un lot d'événements projet vers l'espace partagé.
     * Garde-fou: n'écrit que pour les projets en mode collaboratif.
     */
    async function syncProjectEventsToSharedSpace(projectId, events = []) {
      if (getSharedFolderName() === null || !projectId) return;
      const state = await getProjectState(projectId, { ignoreAccessCheck: true });
      if (normalizeSharingMode(state?.project?.sharingMode, 'private') !== 'shared') return;
      await queueProjectEvents(projectId, events);
    }

    async function queueProjectEvents(projectId, events) {
      await Promise.all(events.map((event) => sharedOutbox.add('project', event.eventId, event, projectId)));
      if (sharedFolderHandle && !isPolling) startPolling();
    }

    // Identifiants reçus du dossier partagé : enregistrement ignoré si un identifiant contient " ` \ < > ou un
    // caractère de contrôle (défense en profondeur ; les gestionnaires en ligne passent par `jsArg`, l'apostrophe,
    // fréquente dans les clés de thématiques, est donc acceptée).
    const SHARED_ID_KEY_PATTERN = /^(id|mentions)$|Id$|Ids$/;
    const UNSAFE_SHARED_ID_CHARS = /["`\\<>\u0000-\u001f\u2028\u2029]/;
    const rejectedSharedRecordFiles = new Set();

    function findUnsafeSharedIdentifier(value, depth = 0) {
      if (!value || typeof value !== 'object' || depth > 8) return '';
      for (const [key, child] of Object.entries(value)) {
        if (SHARED_ID_KEY_PATTERN.test(key)) {
          const ids = Array.isArray(child) ? child : [child];
          if (ids.some((id) => typeof id === 'string' && UNSAFE_SHARED_ID_CHARS.test(id))) return key;
        }
        const nested = findUnsafeSharedIdentifier(child, depth + 1);
        if (nested) return nested;
      }
      return '';
    }

    function isUnsafeSharedRecord(filePath, record) {
      const key = findUnsafeSharedIdentifier(record);
      if (!key) return false;
      if (!rejectedSharedRecordFiles.has(filePath)) {
        rejectedSharedRecordFiles.add(filePath);
        console.warn(`[Sync] Fichier partagé ignoré (identifiant "${key}" invalide):`, filePath);
      }
      return true;
    }

    const rejectedPlainEventFiles = new Set();

    /** Identifiant d'événement porté par le nom de fichier (« <horodatage>_<eventId>.json »), sinon chaîne vide. */
    function parseSharedEventFileId(fileName) {
      const match = /^\d+_(.+)\.json$/.exec(String(fileName || ''));
      return match ? match[1] : '';
    }

    /**
     * Ré-écrit chiffré un ancien événement en JSON clair (déjà accepté par ce poste) puis retire le fichier en clair.
     * Un échec laisse le fichier en place : il sera repris au cycle suivant.
     */
    async function migrateLegacyPlainEventFile(projectId, folders, fileName, event) {
      const written = await writeEventToSharedFolderNow(projectId, event);
      if (!written || fileName === `${event.timestamp}_${event.eventId}.json`) return;
      try {
        await folders.eventsDir.removeEntry(fileName);
      } catch (error) {
        if (error?.name !== 'NotFoundError') console.warn('[Sync] Ancien evenement en clair non retire:', fileName, error);
      }
    }

    /**
     * Lit les événements depuis l'espace partagé d'un projet.
     * - déchiffre les payloads `v1-e2e-encrypted` si clé locale disponible,
     * - conserve une compatibilité legacy JSON clair,
     * - essaie aussi les anciennes clés du projet, et retient les fichiers qu'aucune n'ouvre.
     * `failedIds` : reçoit les identifiants des fichiers illisibles pour le moment (verrouillés, en cours d'écriture).
     */
    async function readEventsFromSharedFolder(projectId, onlyNew = true, { knownIds = knownEventIds, failedIds = [] } = {}) {
      const folders = projectFolders.get(projectId);
      if (!folders) return [];

      const events = [];
      const normalizedProjectId = String(projectId || '').trim();
      if (!onlyNew) {
        unreadableEventFiles.delete(normalizedProjectId);
        heldEventFiles.delete(normalizedProjectId);
      }

      // Récupérer la clé partagée du projet
      const sharedKeyData = await getDecrypted('sharedKeys', projectId, 'projectId');
      const projectKeys = sharedKeyData?.sharedKey ? await importProjectKeys(sharedKeyData) : null;

      try {
        for await (const entry of folders.eventsDir.values()) {
          if (entry.kind !== 'file' || !entry.name.endsWith('.json')) continue;
          if (unreadableEventFiles.get(normalizedProjectId)?.has(entry.name) || heldEventFiles.get(normalizedProjectId)?.has(entry.name)) continue;
          // Polling : événement déjà traité ignoré avant lecture (nom « <horodatage>_<eventId>.json »)...
          const fileEventId = parseSharedEventFileId(entry.name);
          if (onlyNew && fileEventId && knownIds.has(fileEventId)) continue;
          try {
            const file = await entry.getFile();
            const content = await file.text();
            const wrapper = JSON.parse(content);
            // ... ou avant déchiffrement (identifiant en clair dans l'enveloppe, anciens noms de fichier).
            if (onlyNew && wrapper?.eventId && knownIds.has(String(wrapper.eventId))) continue;

            let event = null;

            // Vérifier le format
            if (wrapper.version === 'v1-e2e-encrypted' && wrapper.encrypted) {
              // Nouveau format : chiffré E2E
              if (!projectKeys) continue;
              event = await decryptWithProjectKeys(wrapper.encrypted, projectKeys);
            } else if (wrapper.eventId && wrapper.type) {
              // Ancien format : JSON clair. Accepté seulement pour un projet sans clé partagée : sinon, tout membre
              // ayant accès au dossier pourrait injecter un événement en clair dans un projet chiffré.
              if (!projectKeys) {
                event = wrapper;
              } else if (await getDecrypted('processedEvents', wrapper.eventId, 'eventId')) {
                // Ancien événement clair déjà accepté par ce poste avant ce contrôle : re-chiffré pour les autres postes.
                await migrateLegacyPlainEventFile(projectId, folders, entry.name, wrapper);
                event = wrapper;
              } else {
                if (!rejectedPlainEventFiles.has(`${normalizedProjectId}/${entry.name}`)) {
                  rejectedPlainEventFiles.add(`${normalizedProjectId}/${entry.name}`);
                  console.warn('[Sync] Evenement en clair ignore dans un projet chiffre:', normalizedProjectId, entry.name);
                }
                continue;
              }
            }
            if (event && isUnsafeSharedRecord(`projects/${normalizedProjectId}/events/${entry.name}`, event)) continue;
            if (event && !await isAuthenticEvent(normalizedProjectId, event)) {
              if (!heldEventFiles.has(normalizedProjectId)) heldEventFiles.set(normalizedProjectId, new Set());
              heldEventFiles.get(normalizedProjectId).add(entry.name);
              failedIds.push(fileEventId);
              continue;
            }

            // Si onlyNew=false, charger tous les événements (lors de la découverte initiale)
            // Si onlyNew=true, charger uniquement les nouveaux (polling)
            if (event && (!onlyNew || !knownIds.has(event.eventId))) {
              events.push(event);
            }
          } catch (error) {
            if (error?.name === 'OperationError' || error?.name === 'DataError') {
              if (!unreadableEventFiles.has(normalizedProjectId)) {
                console.warn('Encrypted events skipped for project (unknown key):', normalizedProjectId);
                unreadableEventFiles.set(normalizedProjectId, new Set());
              }
              unreadableEventFiles.get(normalizedProjectId).add(entry.name);
              failedIds.push(fileEventId);
            } else {
              failedIds.push(fileEventId);
              console.warn('Unreadable shared event file skipped:', entry.name, error);
            }
          }
        }
      } catch (error) {
        console.error('Error reading encrypted events:', error);
      }

      return events.sort(eventOrder.compare);
    }

    // Projets dont un changement reçu en retard oblige à revoir l'ordre, et nombre d'essais.
    const projectsToReplay = new Map();
    const MAX_REPLAY_ATTEMPTS = 5;

    async function replayLateProjects() {
      for (const [projectId, attempts] of [...projectsToReplay]) {
        projectsToReplay.delete(projectId);
        if (!await replayProject(projectId, { keepsMine: true })) {
          if (attempts + 1 < MAX_REPLAY_ATTEMPTS) projectsToReplay.set(projectId, attempts + 1);
        } else await notifyNewEvent(projectId);
      }
    }

    /**
     * Reconstruit un projet depuis le dossier, dans l'ordre des dates. Renvoie `false`, sans rien changer, si un changement
     * déjà appliqué ici n'a pas pu être relu. `keepsMine` : garde tous mes changements, même absents du dossier ; sinon,
     * seulement ceux qui attendent leur envoi.
     */
    async function replayProject(projectId, { keepsMine = false } = {}) {
      const readWaiting = async () => (keepsMine ? await getProjectEvents(projectId)
        : (await sharedOutbox.list()).filter((item) => item.kind === 'project' && item.projectId === projectId).map((item) => item.payload));
      const failedIds = [];
      const waiting = await readWaiting();
      const events = new Map((await readEventsFromSharedFolder(projectId, false, { failedIds })).map((event) => [event.eventId, event]));
      const [accepted, refused] = await queueStateUpdate(async () => {
        // Ce qui a été fait ou reçu pendant la lecture.
        // Signés seulement à l'envoi, mes changements sont jugés ici comme ils le seront chez mes collègues.
        [...waiting, ...await readWaiting()].forEach((event) => events.has(event.eventId) || events.set(event.eventId, { signature: 'at-sending', ...event }));
        for (const event of await readEventsFromSharedFolder(projectId, true, { knownIds: events, failedIds })) events.set(event.eventId, event);
        const before = await getDecrypted('localState', projectId, 'projectId');
        const isProcessed = async (id) => !!await getDatabase().get('processedEvents', id);
        if (![...events.values()].some((event) => event.type === EventTypes.CREATE_PROJECT)) return [];
        for (const id of before ? failedIds : []) if (!events.has(id) && await isProcessed(id)) return [];
        const wereApart = new Set((before?.setAside || []).map((item) => item.eventId));
        const state = await createEmptyProjectState(projectId, before?.project?.createdBy);
        const applied = [];
        const mineRefused = [];
        for (const event of [...events.values()].sort(eventOrder.compare)) {
          const isReceived = await isProcessed(event.eventId);
          const isNew = !isReceived || wereApart.has(event.eventId);
          if (await foldEvent(state, event, isNew)) {
            if (isNew) applied.push(event);
          } else if (!isNew && event.author === currentUser.userId && state.setAside.at(-1).reason) mineRefused.push(event);
          if (!isReceived) await putEncrypted('processedEvents', { eventId: event.eventId, processedAt: Date.now() }, 'eventId');
          knownEventIds.add(event.eventId);
        }
        // L'archivage pour soi seul n'est pas partagé : il n'est que sur ce poste.
        if (before?.project && state.project) Object.assign(state.project, { archivedAt: before.project.archivedAt, archivedBy: before.project.archivedBy });
        await putEncrypted('localState', state, 'projectId');
        projectsToReplay.delete(projectId);
        return [applied, mineRefused];
      });
      if (!accepted) return false;
      for (const event of accepted) {
        await ingestDirectoryFromEvent(event);
        await maybeNotifyCollaboratorEvent(event);
      }
      if (refused.length) reportMyRefusedChanges(projectId, refused);
      return true;
    }

    /**
     * Démarre le polling collaboratif:
     * - ingestion événements projet,
     * - sync messages/feed/workflow transverses.
     */
    let pollTickRunning = false;

    async function startPolling() {
      if (isPolling) return;
      isPolling = true;
      await shareExistingThemesOnce();

      pollInterval = setInterval(async () => {
        // Un passage n'est pas relancé tant que le précédent n'est pas terminé (dossier réseau lent) :
        // évite les traitements en double d'un même événement.
        if (pollTickRunning) return;
        pollTickRunning = true;
        try {
          for (const [projectId] of projectFolders) {
            const newEvents = await readEventsFromSharedFolder(projectId, true); // onlyNew = true

            for (const event of newEvents) {
              debugLog('New event from shared folder:', event.type);
              await processEvent(event);
              knownEventIds.add(event.eventId);
              notifyNewEvent(projectId, event);
            }
          }
          await replayLateProjects();
          await syncTeamExchanges();
        } catch (error) {
          console.warn('Shared folder polling cycle failed:', error);
        } finally {
          pollTickRunning = false;
          void sharedOutbox.flush();
        }
      }, 5000); // 5 secondes

      debugLog('Polling started');
    }

    /**
     * Arrête proprement le polling collaboratif local.
     */
    function stopPolling() {
      if (pollInterval) {
        clearInterval(pollInterval);
        pollInterval = null;
        isPolling = false;
        debugLog('Polling stopped');
      }
    }

    // ============================================================================
    // MODULE 6: UI MANAGEMENT
    // ============================================================================

    let currentUser = null;
    let appBranding = null;
    let loadingCounter = 0;
    let loadingVisible = false;
    let loadingShowTimer = null;
    let loadingHideTimer = null;
    let loadingLastShownAt = 0;
    let loadingSuppressedDepth = 0;
    const inlineSaveIndicatorTimers = new Map();
    const LOADING_SHOW_DELAY_MS = 120;
    const LOADING_MIN_VISIBLE_MS = 220;

    /**
     * Controle l'overlay global de chargement et ajuste les attributs ARIA.
     * Le compteur `globalLoadingLockCount` permet d'eviter les clignotements
     * quand plusieurs actions concurrentes demandent un etat busy.
     */
    function showLoading(show) {
      const loader = document.getElementById('loading');
      if (!loader) return;
      if (show) {
        if (loadingHideTimer) {
          clearTimeout(loadingHideTimer);
          loadingHideTimer = null;
        }
        if (loadingVisible || loadingShowTimer) return;
        loadingShowTimer = setTimeout(() => {
          loadingShowTimer = null;
          if (loadingCounter <= 0) return;
          loader.classList.remove('hidden');
          loadingVisible = true;
          loadingLastShownAt = Date.now();
        }, LOADING_SHOW_DELAY_MS);
        return;
      }

      if (loadingShowTimer) {
        clearTimeout(loadingShowTimer);
        loadingShowTimer = null;
      }
      if (!loadingVisible) {
        loader.classList.add('hidden');
        return;
      }
      const elapsed = Date.now() - loadingLastShownAt;
      const waitMs = Math.max(0, LOADING_MIN_VISIBLE_MS - elapsed);
      if (loadingHideTimer) {
        clearTimeout(loadingHideTimer);
      }
      loadingHideTimer = setTimeout(() => {
        loadingHideTimer = null;
        if (loadingCounter > 0) return;
        loader.classList.add('hidden');
        loadingVisible = false;
      }, waitMs);
    }

    /**
     * Execute une action asynchrone sous verrou de chargement global.
     * Reutilise `showLoading` pour empiler/depiler proprement l'etat busy.
     */
    async function runWithLoading(action) {
      if (loadingSuppressedDepth > 0) {
        return await action();
      }
      loadingCounter += 1;
      showLoading(true);
      try {
        return await action();
      } finally {
        loadingCounter = Math.max(0, loadingCounter - 1);
        showLoading(loadingCounter > 0);
      }
    }

    /**
     * Execute une action sans activer l'overlay global.
     * Utile pour les operations de fond qui ne doivent pas bloquer l'UI.
     */
    async function runWithoutGlobalLoading(action) {
      loadingSuppressedDepth += 1;
      try {
        return await action();
      } finally {
        loadingSuppressedDepth = Math.max(0, loadingSuppressedDepth - 1);
      }
    }

    /**
     * Determine le conteneur cible de l'indicateur inline selon le scope.
     */
    function resolveInlineSaveIndicatorHost(scope) {
      if (scope === 'project-inline') return document.querySelector('#project-detail .project-header');
      return null;
    }

    /**
     * Cree (si necessaire) puis retourne l'indicateur inline de sauvegarde
     * associe au scope fourni.
     */
    function ensureInlineSaveIndicator(scope) {
      const host = resolveInlineSaveIndicatorHost(scope);
      if (!host) return null;
      if (!host.classList.contains('inline-save-indicator-host')) {
        host.classList.add('inline-save-indicator-host');
      }
      let indicator = host.querySelector(`.inline-save-indicator[data-inline-save-scope="${scope}"]`);
      if (!indicator) {
        indicator = document.createElement('div');
        indicator.className = 'inline-save-indicator';
        indicator.setAttribute('data-inline-save-scope', scope);
        indicator.setAttribute('aria-live', 'polite');
        indicator.textContent = '';
        host.appendChild(indicator);
      }
      return indicator;
    }

    /**
     * Applique l'etat visuel de sauvegarde inline (`saving`, `saved`, `error`, `idle`).
     */
    function setInlineSaveIndicator(scope, state) {
      const indicator = ensureInlineSaveIndicator(scope);
      if (!indicator) return;
      const timerKey = `hide::${scope}`;
      if (inlineSaveIndicatorTimers.has(timerKey)) {
        clearTimeout(inlineSaveIndicatorTimers.get(timerKey));
        inlineSaveIndicatorTimers.delete(timerKey);
      }
      indicator.classList.remove('is-saving', 'is-saved', 'is-error', 'is-visible');
      if (state === 'saving') {
        indicator.textContent = 'Enregistrement...';
        indicator.classList.add('is-saving', 'is-visible');
        return;
      }
      if (state === 'saved') {
        indicator.textContent = 'Enregistré';
        indicator.classList.add('is-saved', 'is-visible');
        inlineSaveIndicatorTimers.set(timerKey, setTimeout(() => {
          indicator.classList.remove('is-visible', 'is-saved');
          indicator.textContent = '';
          inlineSaveIndicatorTimers.delete(timerKey);
        }, 1200));
        return;
      }
      if (state === 'error') {
        indicator.textContent = 'Erreur de sauvegarde';
        indicator.classList.add('is-error', 'is-visible');
        inlineSaveIndicatorTimers.set(timerKey, setTimeout(() => {
          indicator.classList.remove('is-visible', 'is-error');
          indicator.textContent = '';
          inlineSaveIndicatorTimers.delete(timerKey);
        }, 2200));
      }
    }

    function showSetupError(message) {
      const errorEl = document.getElementById('setup-error');
      errorEl.textContent = message;
      errorEl.classList.remove('hidden');
    }

    function showMainContent() {
      document.getElementById('setup-screen').classList.add('hidden');
      document.getElementById('main-content').classList.remove('hidden');
      shellUiRuntime?.initSidebarCollapsedState?.();
      setActiveSidebarNav('dashboard');
      void sharedOutbox.flush();
      startDueReminders();
      startBackupReminders();
      startTaskAutoArchiveScheduler();
      ensureBrowserNotificationPermission();
    }

    function getStoredThemeChoice() {
      if (window.TaskMDATheme?.getStoredThemeChoice) {
        return window.TaskMDATheme.getStoredThemeChoice();
      }
      const value = localStorage.getItem('taskmda_theme_choice');
      return (value === 'light' || value === 'dark') ? value : 'system';
    }

    function setThemeIcon(isDark) {
      window.TaskMDATheme.setThemeIcon(isDark);
    }

    function applyTheme(choice, persist = true) {
      if (window.TaskMDATheme?.applyTheme) {
        window.TaskMDATheme.applyTheme(choice, persist);
        return;
      }
      const value = (choice === 'light' || choice === 'dark') ? choice : 'system';
      const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      const useDark = value === 'dark' || (value === 'system' && prefersDark);
      document.documentElement.classList.toggle('dark', useDark);
      document.documentElement.classList.toggle('light', !useDark);
      setThemeIcon(useDark);
      if (!persist) return;
      if (value === 'system') localStorage.removeItem('taskmda_theme_choice');
      else localStorage.setItem('taskmda_theme_choice', value);
    }

    function toggleTheme() {
      if (window.TaskMDATheme?.toggleTheme) {
        window.TaskMDATheme.toggleTheme();
        return;
      }
      const isDark = document.documentElement.classList.contains('dark');
      applyTheme(isDark ? 'light' : 'dark', true);
    }

    function initTheme() {
      if (window.TaskMDATheme?.initTheme) {
        window.TaskMDATheme.initTheme();
        return;
      }
      applyTheme(getStoredThemeChoice(), false);
    }

    const EDITOR_CODE_THEME_STORAGE_KEY = 'taskmda_editor_code_theme';

    function normalizeEditorCodeTheme(value) {
      const normalized = String(value || '').trim().toLowerCase();
      if (normalized === 'github' || normalized === 'vscode') return normalized;
      return 'github';
    }

    function applyEditorCodeTheme(theme, persist = true) {
      const selected = normalizeEditorCodeTheme(theme);
      document.body.classList.remove('code-theme-github', 'code-theme-vscode');
      document.body.classList.add(`code-theme-${selected}`);
      if (persist) {
        localStorage.setItem(EDITOR_CODE_THEME_STORAGE_KEY, selected);
      }
      return selected;
    }

    function initEditorCodeTheme() {
      const stored = localStorage.getItem(EDITOR_CODE_THEME_STORAGE_KEY);
      return applyEditorCodeTheme(stored || 'github', false);
    }

    // Helper console/debug: window.setEditorCodeTheme('github'|'vscode')
    window.setEditorCodeTheme = function setEditorCodeTheme(theme) {
      return applyEditorCodeTheme(theme, true);
    };

    let shellUiRuntime = null;
    let shellNotificationsRuntime = null;
    let headerSearchRuntime = null;
    let settingsRuntime = null;
    let projectScreenRuntime = null;
    let listsRuntime = null;
    let taskSheetRuntime = null;
    let projectSheetRuntime = null;
    let itemsRuntime = null;
    let feedRuntime = null;
    let messengerRuntime = null;
    let sideSheet = null;
    let rgpdRuntime = null;
    let siRuntime = null;
    let projectComposerUiRuntime = null;
    let projectOutsideClickUiRuntime = null;
    let projectChatFiltersUiRuntime = null;
    let fileInputsUiRuntime = null;
    let editorInteropRuntime = null;
    let globalDocRefUtilsRuntime = null;
    let feedDigestUiRuntime = null;
    let feedDigestEditorRuntime = null;
    let feedDigestMimeRuntime = null;
    let feedDigestPdfRuntime = null;
    let feedDigestContentRuntime = null;
    let attachmentsUiRuntime = null;
    let discussionInputUiRuntime = null;
    let docPreviewModalUiRuntime = null;

    // Compatibility facades kept intentionally thin for legacy bind contracts.

    function closeMobileSidebar() {
      shellUiRuntime?.closeMobileSidebar?.();
    }

    function applySidebarCollapsedState(collapsed, persist = true) {
      shellUiRuntime?.applySidebarCollapsedState?.(collapsed, persist);
    }

    function initSidebarCollapsedState() {
      shellUiRuntime?.initSidebarCollapsedState?.();
    }

    function toggleSidebarCollapsed() {
      shellUiRuntime?.toggleSidebarCollapsed?.();
    }

    /**
     * Met a jour le statut de synchronisation principal affiche dans l'interface.
     */
    function updateSyncStatus(status) {
      const labels = { connected: 'Connecté', disconnected: 'Non connecté', syncing: 'Synchronisation...' };
      const statusEl = document.getElementById('sync-status');
      statusEl.className = `sync-status is-${status}`;
      statusEl.textContent = labels[status];
      updateFolderButtons();
    }

    /** Met à jour l'indicateur de partage : au repos, envoi en cours, ou nombre de modifications en attente. */
    function updateBackgroundSyncStatus({ state, count, elsewhere = '' }) {
      const indicator = document.getElementById('bg-sync-indicator');
      const waiting = state === 'waiting';
      indicator.classList.remove('is-idle', 'is-queued', 'is-syncing', 'is-error');
      indicator.classList.add(waiting ? (sharedFolderHandle && !elsewhere ? 'is-error' : 'is-queued') : `is-${state}`);
      if (waiting) indicator.dataset.count = count;
      else delete indicator.dataset.count;
      const changes = `${count} modification${count > 1 ? 's' : ''}`;
      let title = 'Rien à partager';
      if (state === 'syncing') title = `Partage en cours (${count})`;
      else if (waiting && !sharedFolderHandle) title = `${changes} à partager dès que le dossier sera connecté`;
      else if (waiting && elsewhere) title = `${changes} en attente, pour le dossier « ${elsewhere} »`;
      else if (waiting) title = `${changes} en attente de partage, renvoi automatique`;
      indicator.title = title;
      indicator.setAttribute('aria-label', title);
    }

    function updateFolderButtons() {
      const linkBtn = document.getElementById('btn-link-folder');
      const supported = isFileSystemSupported();
      linkBtn.disabled = !supported;
      linkBtn.classList.toggle('opacity-50', !supported);
      document.getElementById('btn-link-folder-label').textContent = supported
        ? (sharedFolderHandle ? 'Changer de dossier' : 'Lier un dossier')
        : 'Dossier non supporté';
      document.getElementById('folder-menu-name').textContent = sharedFolderHandle
        ? `Dossier « ${getSharedFolderName()} »`
        : 'Aucun dossier partagé relié';
      document.getElementById('btn-unlink-folder').classList.toggle('hidden', !sharedFolderHandle);
    }

    function updateUserInfo() {
      if (!currentUser) return;

      const userInfo = document.getElementById('user-info');
      const userAvatar = document.getElementById('user-avatar');
      const userName = document.getElementById('user-name');

      if (currentUser.avatarDataUrl) {
        userAvatar.textContent = '';
        userAvatar.style.background = `center / cover no-repeat url('${currentUser.avatarDataUrl}')`;
      } else {
        userAvatar.textContent = getInitials(currentUser.name);
        userAvatar.style.background = stringToColor(currentUser.userId);
      }
      userName.textContent = currentUser.name;

      userInfo.classList.remove('hidden');
      document.getElementById('btn-user-logout').classList.remove('hidden');
    }

    function normalizeIconToken(raw) {
      return String(raw || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    }

    function deriveIconButtonTitle(element) {
      if (!element) return '';
      const explicitTitle = String(element.getAttribute('title') || '').trim();
      if (explicitTitle) return explicitTitle;

      const ariaLabel = String(element.getAttribute('aria-label') || '').trim();
      if (ariaLabel) return ariaLabel;

      const tooltip = String(element.getAttribute('data-tooltip') || '').trim();
      if (tooltip) return tooltip;

      const labelledBy = String(element.getAttribute('aria-labelledby') || '').trim();
      if (labelledBy) {
        const labels = labelledBy
          .split(/\s+/)
          .map((id) => document.getElementById(id))
          .filter(Boolean)
          .map((node) => String(node.textContent || '').trim())
          .filter(Boolean);
        if (labels.length > 0) return labels.join(' ');
      }

      const cloned = element.cloneNode(true);
      cloned.querySelectorAll('.material-symbols-outlined, .material-icons, svg, i, .sr-only').forEach((node) => node.remove());
      const text = String(cloned.textContent || '').replace(/\s+/g, ' ').trim();
      if (text) return text;

      const iconEl = element.querySelector('.material-symbols-outlined, .material-icons');
      const iconToken = normalizeIconToken(iconEl?.textContent || '');
      const iconMap = {
        add: 'Ajouter',
        add_circle: 'Ajouter',
        add_task: 'Nouvelle tâche',
        arrow_back: 'Retour',
        calendar_today: 'Calendrier',
        chat: 'Messagerie',
        chevron_left: 'Précédent',
        chevron_right: 'Suivant',
        close: 'Fermer',
        cloud_done: 'Connecté',
        cloud_off: 'Non connecté',
        delete: 'Supprimer',
        delete_forever: 'Supprimer',
        download: 'Télécharger',
        edit: 'Modifier',
        filter_alt: 'Filtres',
        fullscreen: 'Plein écran',
        grid_view: 'Vue grille',
        help: 'Aide',
        home: 'Accueil',
        list: 'Liste',
        menu: 'Menu',
        more_horiz: 'Plus',
        more_vert: 'Plus',
        open_in_new: 'Ouvrir',
        search: 'Rechercher',
        send: 'Envoyer',
        settings: 'Paramètres',
        tune: 'Réglages',
        view_list: 'Vue liste',
        visibility: 'Voir',
        zoom_in: 'Zoom avant',
        zoom_out: 'Zoom arrière'
      };
      if (iconMap[iconToken]) return iconMap[iconToken];
      if (iconToken) {
        const human = iconToken.replace(/_/g, ' ').trim();
        return human.charAt(0).toUpperCase() + human.slice(1);
      }
      return '';
    }

    function applyIconButtonTitles(root = document) {
      if (!root?.querySelectorAll) return;
      const clickable = root.querySelectorAll('button, a[role="button"], [data-icon-button]');
      clickable.forEach((element) => {
        if (!(element instanceof HTMLElement)) return;
        if (element.hasAttribute('data-skip-auto-title')) return;
        if (!element.querySelector('.material-symbols-outlined, .material-icons, svg, i')) return;
        const title = deriveIconButtonTitle(element);
        if (title) element.setAttribute('title', title);
      });
    }

    let iconButtonTitleObserver = null;
    function startIconButtonTitleObserver() {
      applyIconButtonTitles(document);
      if (iconButtonTitleObserver || typeof MutationObserver === 'undefined' || !document.body) return;
      let scheduled = false;
      iconButtonTitleObserver = new MutationObserver(() => {
        if (scheduled) return;
        scheduled = true;
        requestAnimationFrame(() => {
          scheduled = false;
          applyIconButtonTitles(document);
        });
      });
      iconButtonTitleObserver.observe(document.body, { childList: true, subtree: true });
    }

    function escapeCsvValue(value) {
      return coreEscapeCsvValue(value);
    }

    function toCsv(rows, headers) {
      return coreToCsv(rows, headers);
    }

    function downloadBlobFile(content, filename, mimeType = 'application/octet-stream') {
      const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    }

    function formatExportDateTag() {
      return coreFormatExportDateTag(new Date());
    }

    async function buildUserDataSnapshot(version = 1) {
      const snapshot = {
        meta: {
          app: 'NEXUS MDA',
          exportedAt: new Date().toISOString(),
          exportedByUserId: currentUser?.userId || null,
          version
        },
        stores: {}
      };
      for (const [storeName, idField] of Object.entries(DATA_EXPORT_STORES)) {
        snapshot.stores[storeName] = await getAllDecrypted(storeName, idField);
      }
      return snapshot;
    }

    async function restoreUserDataSnapshot(snapshot) {
      if (!snapshot || typeof snapshot !== 'object' || !snapshot.stores) return;
      await replaceStoresAtomically(snapshot.stores);
    }

    function showRecoveryKeyInstructions(recoveryCode, contextLabel = 'Clé de récupération') {
      const code = String(recoveryCode || '').trim();
      if (!code) return;
      void window.TaskMDAUI.ask({
        title: contextLabel,
        text: "Conservez cette clé hors ligne (papier ou coffre de mots de passe). Elle permet de retrouver l'accès si vous oubliez votre mot de passe.",
        fields: [{ name: 'code', label: 'Clé', value: code, readonly: true }],
        confirmLabel: "J'ai noté la clé",
        cancelLabel: ''
      });
    }

    function getSharedBackupThrottleKey() {
      const userId = String(currentUser?.userId || 'anonymous');
      return `taskmda_shared_backup_last_ts_${userId}`;
    }

    function getLastSharedBackupTimestamp() {
      const raw = localStorage.getItem(getSharedBackupThrottleKey());
      if (!raw) return 0;
      const parsed = Number(raw);
      return Number.isFinite(parsed) ? parsed : 0;
    }

    function setLastSharedBackupTimestamp(ts = Date.now()) {
      localStorage.setItem(getSharedBackupThrottleKey(), String(ts));
    }

    async function writeEncryptedUserBackupToSharedFolder(snapshot) {
      if (!sharedFolderHandle) return false;
      if (!window.TaskMDACrypto || !window.TaskMDACrypto.isUnlocked()) return false;
      const userId = String(currentUser?.userId || '').trim();
      if (!userId) return false;

      const backupsRoot = await sharedFolderHandle.getDirectoryHandle('backups', { create: true });
      const usersDir = await backupsRoot.getDirectoryHandle('users', { create: true });
      const userDir = await usersDir.getDirectoryHandle(userId, { create: true });
      const fileHandle = await userDir.getFileHandle('user-data.latest.enc.json', { create: true });

      const payload = {
        type: 'taskmda_user_backup_encrypted',
        version: 1,
        userId,
        updatedAt: Date.now(),
        encrypted: await window.TaskMDACrypto.encrypt(snapshot)
      };

      const writable = await fileHandle.createWritable();
      await writable.write(JSON.stringify(payload, null, 2));
      await writable.close();
      return true;
    }

    async function ensureAutoEncryptedUserBackupToSharedFolder(options = {}) {
      const force = options.force === true;
      const silent = options.silent !== false;
      if (!sharedFolderHandle) return;
      if (!window.TaskMDACrypto || !window.TaskMDACrypto.isUnlocked()) return;
      if (!currentUser?.userId) return;

      const nowTs = Date.now();
      const throttleMs = 6 * 60 * 60 * 1000; // 6h
      if (!force && (nowTs - getLastSharedBackupTimestamp()) < throttleMs) return;

      try {
        const snapshot = await buildUserDataSnapshot(1);
        const written = await writeEncryptedUserBackupToSharedFolder(snapshot);
        if (written) {
          setLastSharedBackupTimestamp(nowTs);
          if (!silent) showToast('Sauvegarde chiffrée utilisateur mise à jour dans le dossier lié');
        }
      } catch (error) {
        console.warn('Auto encrypted backup to shared folder failed:', error);
      }
    }

    /**
     * Demande le mot de passe d'une sauvegarde exportée (saisie masquée, 8 caractères minimum ; confirmation à l'export).
     * Résout `null` si l'utilisateur annule.
     */
    function askBackupPassword({ title, confirm = false, error = '' }) {
      return new Promise((resolve) => {
        let result = null;
        const dialog = document.createElement('dialog');
        dialog.className = 'rounded-xl p-0 shadow-xl';
        dialog.innerHTML = `
          <form method="dialog" class="p-5 space-y-3 w-[min(92vw,420px)]">
            <h3 class="font-bold text-slate-800">${escapeHtml(title)}</h3>
            <input name="pwd" type="password" autocomplete="new-password" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="Mot de passe (8 caractères minimum)">
            ${confirm ? '<input name="confirmPwd" type="password" autocomplete="new-password" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="Confirmer le mot de passe">' : ''}
            <p class="text-xs text-slate-500">${confirm
              ? 'La sauvegarde contient toutes vos données et les clés des projets partagés. Sans ce mot de passe, elle est irrécupérable : conservez-le hors ligne.'
              : 'Mot de passe choisi lors de l\'export de cette sauvegarde.'}</p>
            <p data-backup-error class="text-xs text-red-600${error ? '' : ' hidden'}">${escapeHtml(error)}</p>
            <div class="flex justify-end gap-2">
              <button data-backup-cancel type="button" class="task-action-btn">Annuler</button>
              <button value="ok" type="submit" class="btn-primary px-3 py-2 rounded-lg text-white text-sm font-semibold">Valider</button>
            </div>
          </form>`;
        const form = dialog.querySelector('form');
        const errorBox = dialog.querySelector('[data-backup-error]');
        const fail = (event, message) => {
          event.preventDefault();
          errorBox.textContent = message;
          errorBox.classList.remove('hidden');
        };
        form.addEventListener('submit', (event) => {
          const pwd = String(form.elements.pwd.value || '');
          if (pwd.length < 8) return fail(event, 'Le mot de passe doit contenir au moins 8 caractères.');
          if (confirm && pwd !== String(form.elements.confirmPwd.value || '')) return fail(event, 'Les mots de passe ne correspondent pas.');
          result = pwd;
        });
        // Type « button » : la touche Entrée déclenche le premier bouton d'envoi, qui doit rester « Valider ».
        dialog.querySelector('[data-backup-cancel]').addEventListener('click', () => dialog.close());
        dialog.addEventListener('close', () => {
          dialog.remove();
          resolve(result);
        });
        document.body.appendChild(dialog);
        dialog.showModal();
      });
    }

    // Sauvegarde exportée : chiffrée par un mot de passe d'export (elle contient les données en clair et les clés
    // des projets partagés). Seuls le type, la version et la date restent lisibles.
    async function exportUserDataJson() {
      const password = await askBackupPassword({ title: 'Mot de passe de la sauvegarde', confirm: true });
      if (!password) return;
      const snapshot = await buildUserDataSnapshot(1);
      const payload = {
        type: 'taskmda_user_backup_encrypted',
        version: 1,
        exportedAt: new Date().toISOString(),
        encrypted: await window.TaskMDACrypto.encryptWithPassword(snapshot, password)
      };
      const tag = formatExportDateTag();
      downloadBlobFile(
        JSON.stringify(payload, null, 2),
        `taskmda_user_backup_${tag}.enc.json`,
        'application/json;charset=utf-8'
      );
      showToast('Export JSON chiffré généré');
    }

    async function importUserDataJsonFromFile(file) {
      if (!file) return;
      const raw = await file.text();
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        throw new Error('Fichier JSON invalide');
      }
      // Déchiffrement avant toute modification de la base : un mot de passe faux ou une annulation ne touche à rien.
      if (parsed?.type === 'taskmda_user_backup_encrypted') {
        const { encrypted } = parsed;
        let error = '';
        do {
          const password = await askBackupPassword({ title: 'Mot de passe de la sauvegarde', error });
          if (!password) return;
          try {
            parsed = await window.TaskMDACrypto.decryptWithPassword(encrypted, password);
            error = '';
          } catch {
            error = 'Mot de passe incorrect ou sauvegarde endommagée';
          }
        } while (error);
      }
      if (!parsed || typeof parsed !== 'object' || !parsed.stores || typeof parsed.stores !== 'object') {
        throw new Error('Format de sauvegarde non reconnu');
      }

      // Les réglages de sauvegarde automatique de ce poste priment sur ceux du fichier importé.
      const autoBackupConfig = await getDecrypted('appSettings', 'autoBackup', 'key');
      await replaceStoresAtomically(parsed.stores);
      if (autoBackupConfig) await putEncrypted('appSettings', autoBackupConfig, 'key');
      await autoBackupRuntime?.load();

      const preferredUserId = parsed?.meta?.exportedByUserId;
      if (preferredUserId) {
        localStorage.setItem('userId', preferredUserId);
      }

      await refreshGlobalTaxonomyCache();
      await refreshDirectoryFromKnownSources();
      currentUser = await initializeCurrentUser();
      // Sans cela, l'identité d'avant l'import est rétablie au déverrouillage suivant.
      await saveEncryptedConfig();
      await loadAppBrandingConfig();
      await loadViewOptions();
      refreshGlobalMessageHiddenGroupsForCurrentUser();
      updateUserInfo();
      await refreshHome();
      if (isProjectsListViewActive()) {
        await renderProjects();
      }
      showToast('Import JSON terminé');
    }

    async function restoreBackupFile(file) {
      try {
        await importUserDataJsonFromFile(file);
        showDashboard();
      } catch (error) {
        console.error('Error restoring backup:', error);
        showToast(error?.message || 'Erreur restauration');
      }
    }

    async function exportProjectsAndTasksCsv() {
      const states = await getAllProjectStates();
      const projectsRows = states.map(state => {
        const tasks = (state.tasks || []);
        const visibleTasks = tasks.filter(t => !t.archivedAt);
        const activeFeatures = (state.features || []).filter((feature) => String(feature?.status || 'active').trim() !== 'archived');
        const activeEpics = (state.epics || []).filter((epic) => String(epic?.status || 'active').trim() !== 'archived');
        const featureIds = new Set(activeFeatures.map((feature) => String(feature.featureId || '').trim()).filter(Boolean));
        const taskWithFeatureCount = visibleTasks.filter((task) => featureIds.has(String(task?.featureId || '').trim())).length;
        const done = visibleTasks.filter(t => t.status === 'termine').length;
        return {
          project_id: state.project?.projectId || '',
          projet: state.project?.name || '',
          statut: state.project?.status || '',
          visibilite: normalizeSharingMode(state.project?.sharingMode, 'private') === 'shared' ? 'Collaborative' : 'Privée',
          date_creation: state.project?.createdAt ? new Date(state.project.createdAt).toLocaleString('fr-FR') : '',
          membres: (state.members || []).length,
          epics: activeEpics.length,
          features: activeFeatures.length,
          taches: visibleTasks.length,
          taches_terminees: done,
          taches_avec_feature: taskWithFeatureCount,
          taches_sans_feature: Math.max(0, visibleTasks.length - taskWithFeatureCount),
          description: state.project?.description || ''
        };
      });

      const tasksRows = [];
      states.forEach(state => {
        const activeFeatures = (state.features || []).filter((feature) => String(feature?.status || 'active').trim() !== 'archived');
        const activeEpics = (state.epics || []).filter((epic) => String(epic?.status || 'active').trim() !== 'archived');
        const featureById = new Map(activeFeatures.map((feature) => [String(feature.featureId || '').trim(), feature]));
        const epicById = new Map(activeEpics.map((epic) => [String(epic.epicId || '').trim(), epic]));
        (state.tasks || []).forEach(task => {
          const feature = featureById.get(String(task?.featureId || '').trim()) || null;
          const epic = feature ? (epicById.get(String(feature?.epicId || '').trim()) || null) : null;
          tasksRows.push({
            projet: state.project?.name || '',
            task_id: task.taskId || '',
            titre: task.title || '',
            responsable: getTaskAssigneeName(task, state) || '',
            statut: task.status || 'todo',
            urgence: task.urgency || '',
            date_limite: task?.dueDate ? formatTaskDeadline(task) : '',
            epic_id: epic?.epicId || '',
            epic: epic?.name || '',
            feature_id: feature?.featureId || '',
            feature: feature?.name || '',
            thematique: task.theme || '',
            groupe_thematique: getTaskGroupName(task, state) || '',
            archivee: task.archivedAt ? 'Oui' : 'Non',
            visibilite_projet: normalizeSharingMode(state.project?.sharingMode, 'private') === 'shared' ? 'Collaborative' : 'Privée',
            description: task.description || ''
          });
        });
      });

      const tag = formatExportDateTag();
      const projectsCsv = toCsv(projectsRows, ['project_id', 'projet', 'statut', 'visibilite', 'date_creation', 'membres', 'epics', 'features', 'taches', 'taches_terminees', 'taches_avec_feature', 'taches_sans_feature', 'description']);
      const tasksCsv = toCsv(tasksRows, ['projet', 'task_id', 'titre', 'responsable', 'statut', 'urgence', 'date_limite', 'epic_id', 'epic', 'feature_id', 'feature', 'thematique', 'groupe_thematique', 'archivee', 'visibilite_projet', 'description']);
      downloadBlobFile(projectsCsv, `taskmda_projets_${tag}.csv`, 'text/csv;charset=utf-8');
      downloadBlobFile(tasksCsv, `taskmda_taches_${tag}.csv`, 'text/csv;charset=utf-8');
      showToast('Exports Excel (CSV) générés');
    }

    async function exportCompletedTasksByYearXlsx(selectedYear) {
      if (!window.XLSX) {
        showToast('Export Excel indisponible (XLSX non chargé)');
        return;
      }

      const rows = [];
      const projectStates = await getAllProjectStates();
      for (const state of (projectStates || [])) {
        const projectName = String(state?.project?.name || '').trim();
        const visibility = normalizeSharingMode(state?.project?.sharingMode, 'private') === 'shared' ? 'Collaborative' : 'Privée';
        for (const task of (state?.tasks || [])) {
          if (normalizeTaskStatusValue(task?.status) !== 'termine') continue;
          const completedTs = getTaskCompletionTimestamp(task);
          if (!(completedTs > 0)) continue;
          const completedDate = new Date(completedTs);
          if (Number.isNaN(completedDate.getTime()) || completedDate.getFullYear() !== selectedYear) continue;
          rows.push({
            source: 'Projet',
            projectName: projectName || '-',
            taskId: String(task?.taskId || ''),
            title: String(task?.title || ''),
            status: String(task?.status || ''),
            urgency: String(task?.urgency || ''),
            assignee: getTaskAssigneeName(task, state) || '',
            groupName: getTaskGroupName(task, state) || '',
            theme: String(task?.theme || ''),
            requestDate: task?.requestDate ? formatDate(task.requestDate) : '',
            dueDate: task?.dueDate ? formatTaskDeadline(task) : '',
            completedAt: formatDate(completedTs),
            archived: task?.archivedAt ? 'Oui' : 'Non',
            visibility,
            description: String(task?.description || '')
          });
        }
      }

      const standaloneTasks = await getAllDecrypted('globalTasks', 'id');
      for (const task of (standaloneTasks || [])) {
        if (normalizeTaskStatusValue(task?.status) !== 'termine') continue;
        const completedTs = getTaskCompletionTimestamp(task);
        if (!(completedTs > 0)) continue;
        const completedDate = new Date(completedTs);
        if (Number.isNaN(completedDate.getTime()) || completedDate.getFullYear() !== selectedYear) continue;
        rows.push({
          source: 'Hors projet',
          projectName: 'Hors projet',
          taskId: String(task?.id || ''),
          title: String(task?.title || ''),
          status: String(task?.status || ''),
          urgency: String(task?.urgency || ''),
          assignee: getTaskAssigneeName(task, null) || '',
          groupName: String(task?.groupName || ''),
          theme: String(task?.theme || ''),
          requestDate: task?.requestDate ? formatDate(task.requestDate) : '',
          dueDate: task?.dueDate ? formatTaskDeadline(task) : '',
          completedAt: formatDate(completedTs),
          archived: task?.archivedAt ? 'Oui' : 'Non',
          visibility: normalizeSharingMode(task?.sharingMode, 'private') === 'shared' ? 'Collaborative' : 'Privée',
          description: String(task?.description || '')
        });
      }

      if (rows.length === 0) {
        showToast(`Aucune tâche accomplie trouvée pour ${selectedYear}`);
        return;
      }

      rows.sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')));
      const filename = window.TaskMDATasks?.exportCompletedTasksYearXlsx
        ? window.TaskMDATasks.exportCompletedTasksYearXlsx(rows, selectedYear, 'taskmda_taches_accomplies')
        : '';
      if (!filename) {
        showToast('Erreur export Excel');
        return;
      }
      showToast(`Export Excel généré (${rows.length} tâche(s))`);
    }

    function normalizeSearch(value) {
      return coreNormalizeSearch(value);
    }

    function normalizeCatalogKey(value) {
      return coreNormalizeCatalogKey(value);
    }

    async function refreshGlobalTaxonomyCache() {
      const themes = await getAllDecrypted('globalThemes', 'themeKey');
      const groups = await getAllDecrypted('globalGroups', 'groupKey');
      const softwareVersions = await getAllDecrypted('softwareVersions', 'softwareId');

      // Migration : Corriger les groupKeys avec espaces (ancienne version)
      for (const group of (groups || [])) {
        if (group && group.name && group.groupKey) {
          const correctKey = normalizeCatalogKey(group.name);
          if (correctKey !== group.groupKey) {
            console.log(`Migrating group "${group.name}" from key "${group.groupKey}" to "${correctKey}"`);
            // Supprimer l'ancienne entrée
            await deleteFromStore('globalGroups', group.groupKey);
            // Créer la nouvelle avec la bonne clé
            await putEncrypted('globalGroups', {
              ...group,
              groupKey: correctKey
            }, 'groupKey');
          }
        }
      }

      // Recharger après migration
      const migratedGroups = await getAllDecrypted('globalGroups', 'groupKey');

      globalThemeCatalog = (themes || [])
        .filter(item => item && item.themeKey && item.name)
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'fr'));
      globalGroupCatalog = (migratedGroups || [])
        .filter(item => item && item.groupKey && item.name)
        .map((item) => {
          const fromMemberUserIds = Array.isArray(item.memberUserIds) ? item.memberUserIds : [];
          const fromMemberIds = Array.isArray(item.memberIds) ? item.memberIds : [];
          const fromMembersArray = Array.isArray(item.members)
            ? item.members.map((m) => typeof m === 'string' ? m : (m?.userId || '')).filter(Boolean)
            : [];
          const memberUserIds = Array.from(new Set([
            ...fromMemberUserIds,
            ...fromMemberIds,
            ...fromMembersArray
          ].map(id => String(id || '').trim()).filter(Boolean)));
          return {
            ...item,
            memberUserIds
          };
        })
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'fr'));
      groupCatalog = (await buildWorkflowUnitGroups())
        .concat(globalGroupCatalog.map((group) => ({ ...group, source: 'local' })));
      globalSoftwareVersionCatalog = (softwareVersions || [])
        .filter(item => item && item.softwareId && item.softwareName && item.version)
        .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
    }

    /** Une thématique déjà au catalogue n'est pas réécrite : chaque écriture part à toute l'équipe. `renames` : l'écriture choisie remplace l'ancienne. */
    async function upsertGlobalTheme(theme, { renames = false } = {}) {
      const name = String(theme || '').trim();
      const themeKey = normalizeCatalogKey(name);
      if (!themeKey) return;
      const existing = await getDecrypted('globalThemes', themeKey, 'themeKey');
      if (existing && (!renames || existing.name === name)) return;
      await putWorkflowRowAndShare('globalThemes', {
        themeKey,
        name,
        createdAt: existing?.createdAt || Date.now(),
        updatedAt: Date.now()
      }, 'themeKey');
    }

    async function getKnownUsersForGlobalGroups() {
      await refreshKnownUsersCache();
      return Array.from(knownUsersCache.values())
        .filter(u => u && u.userId && u.name)
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'fr'));
    }

    async function deleteGlobalThemeByKey(themeKey) {
      if (!isValidIdbKey(themeKey)) return;
      const db = getDatabase();
      await removeWorkflowRowAndShare('globalThemes', themeKey);
    }

    async function deleteGlobalGroupByKey(groupKey) {
      if (!isValidIdbKey(groupKey)) return;
      const db = getDatabase();
      await deleteFromStore('globalGroups', groupKey);
    }

    async function repairGlobalGroupsMembersFromProjects() {
      if (globalGroupMemberRepairAttempted) return 0;
      globalGroupMemberRepairAttempted = true;

      const groups = await getAllDecrypted('globalGroups', 'groupKey');
      const emptyGroups = (groups || []).filter((group) => {
        const ids = Array.isArray(group?.memberUserIds) ? group.memberUserIds : [];
        return ids.length === 0 && String(group?.groupKey || '').trim();
      });
      if (emptyGroups.length === 0) return 0;

      const projects = await getAllProjects();
      if (!projects || projects.length === 0) return 0;

      const membersByGroupKey = new Map();
      for (const project of projects) {
        const projectId = String(project?.projectId || '').trim();
        if (!projectId) continue;
        let state = null;
        try {
          state = await getProjectState(projectId, { ignoreAccessCheck: true });
        } catch {
          state = null;
        }
        if (!state) continue;
        const userGroups = Array.isArray(state.userGroups) ? state.userGroups : [];
        userGroups.forEach((group) => {
          const key = normalizeCatalogKey(group?.name || '');
          if (!key) return;
          const memberIds = Array.from(new Set((group?.memberUserIds || []).map((id) => String(id || '').trim()).filter(Boolean)));
          if (memberIds.length === 0) return;
          if (!membersByGroupKey.has(key)) membersByGroupKey.set(key, new Set());
          const bucket = membersByGroupKey.get(key);
          memberIds.forEach((id) => bucket.add(id));
        });
      }

      let updates = 0;
      for (const group of emptyGroups) {
        const key = String(group.groupKey || '').trim();
        if (!key) continue;
        const membersSet = membersByGroupKey.get(key);
        const memberUserIds = membersSet ? Array.from(membersSet) : [];
        if (memberUserIds.length === 0) continue;
        await putEncrypted('globalGroups', {
          ...group,
          memberUserIds,
          members: memberUserIds,
          updatedAt: Date.now()
        }, 'groupKey');
        updates += 1;
      }

      return updates;
    }

    /** Nom, couleurs, administration et rôles : communs à l'équipe, modifiés par l'administrateur. */
    async function saveBranding(patch) {
      if (!isAppAdmin()) return false;
      if (sharedFolderHandle) {
        if (!await adminFile.canSign()) {
          showToast('Ce poste n’a pas votre clé d’administrateur : voyez Réglages › Personnes et droits');
          return false;
        }
        for (const role of ['adminUserId', 'superAdminUserId']) {
          if (patch[role] && patch[role] !== appBranding[role] && !await settlePendingKey(patch[role], (name) => window.TaskMDAUI.askConfirm(
            `Confier ce rôle à ${name} malgré le changement de sa clé ?\n\nCela arrive après une réinstallation. Vérifiez auprès de cette personne avant de lui donner des droits.`,
            { confirmLabel: 'Confier', cancelLabel: 'Ne pas confier' }
          ))) return false;
        }
      }
      await saveAppBrandingConfig({ ...appBranding, ...patch, updatedAt: Date.now() }, { sync: true });
      return true;
    }

    /** Clé de l'administrateur perdue : la personne se propose, ses collègues l'acceptent ou non. */
    async function takeOverAdministration() {
      if (!await window.TaskMDAUI.askConfirm(
        'Reprendre l’administration avec ce poste ?\n\nÀ faire seulement si l’administrateur ne peut plus utiliser l’application. Chaque collègue devra l’accepter dans ses notifications.',
        { confirmLabel: 'Reprendre' }
      )) return;
      const next = normalizeAppBrandingConfig({ ...appBranding, ...(!isAppAdmin() && { adminUserId: currentUser.userId }), updatedAt: Date.now() });
      await adminFile.write(next, { isTakeover: true });
      await saveAppBrandingConfig(next, { sync: false });
      showToast('Vos collègues devront l’accepter à leur prochaine connexion');
    }

    async function saveProjectRoles(roleCatalog) {
      if (!await saveBranding({ roleCatalog })) return false;
      if (currentProjectState) {
        await renderProjectCollaborationPanels(currentProjectState, { includeExtended: false });
      }
      return true;
    }

    async function renderProjectCollaborationPanels(state, options = {}) {
      if (!state) return;
      const includeExtended = options.includeExtended === true;
      projectMembersDomainRuntime?.renderProjectRoleSelectors?.(state);
      await projectMembersDomainRuntime?.renderProjectMembers?.(state);
      projectMembersDomainRuntime?.renderProjectInvitations?.(state);
      projectMembersDomainRuntime?.renderProjectPermissionMatrix?.(state);
      if (!includeExtended) return;
      await projectMembersDomainRuntime?.renderProjectGroups?.(state);
      projectMembersDomainRuntime?.renderProjectThemes?.(state);
    }

    async function addGlobalTheme(name) {
      await upsertGlobalTheme(name, { renames: true });
      await refreshGlobalTaxonomyCache();
    }

    /** Thématiques partagées entre postes : renommage et suppression réservés à l'Admin application. */
    async function removeGlobalTheme(name) {
      if (!isAppAdmin()) {
        showToast('Action réservée à l’administrateur');
        return false;
      }
      const theme = globalThemeCatalog.find((item) => item.name === name);
      if (theme) await deleteGlobalThemeByKey(theme.themeKey);
      await refreshGlobalTaxonomyCache();
      return true;
    }

    async function renameGlobalTheme({ from, to }) {
      // Seule la casse change : la même fiche est gardée.
      if (normalizeCatalogKey(from) !== normalizeCatalogKey(to) && !await removeGlobalTheme(from)) return false;
      await addGlobalTheme(to);
      return true;
    }

    async function removeGlobalGroup(groupKey) {
      await deleteGlobalGroupByKey(groupKey);
      await refreshGlobalTaxonomyCache();
    }

    // ============================================================================
    // RUBRIQUE "ÉTAT DU SI" : ce que l'écran `taskmda-si.js` demande à l'application
    // ============================================================================
    async function canEditSiVersions() {
      if (isAppAdmin()) return true;
      const agents = await getAllDecrypted('workflowAgents', 'id');
      return !!window.TaskMDAWorkflow?.isWorkflowManagerForIdentity?.(agents, currentUser?.userId, currentUser?.name);
    }

    /** Tâches ouvertes qui citent un logiciel : ni archivées, ni suspendues, ni terminées. */
    async function listSoftwareTasks() {
      const tasks = await getGlobalTasksList();
      return tasks.filter((task) => String(task.softwareName || '').trim() && !task.archivedAt && !CARDS_HIDDEN_TASK_STATUSES.has(task.status || 'todo'));
    }

    /** Fichiers joints à une version : enregistrés dans Documents, partagés si un dossier l'est. */
    async function addSoftwareFiles(inputId, theme) {
      const files = await readDocumentFilesFromInput(inputId, { projectId: 'global', scope: 'global', rubric: 'si-version', theme });
      if (!files.length) return null;
      try {
        const ids = await createStandaloneDocuments(files, { theme, sharingMode: sharedFolderHandle ? 'shared' : 'private' });
        return { ids, discard: () => cleanupGlobalDocsByIds(ids) };
      } catch (error) {
        showToast(`Ajout impossible : ${error.message}`);
        return null;
      }
    }

    // Logiciels : la fiche Workflow › Référentiels › Logiciels est le référentiel. Fiches et versions sont rapprochées
    // par nom normalisé (casse, accents, espaces de bord ignorés), même règle qu'État du SI et le Workflow.
    function softwareNameKey(name) {
      return normalizeSearch(name).trim();
    }

    /** Nom courant et anciens noms (alias conservés au renommage dans le Workflow) d'une fiche logiciel. */
    function softwareNamesOf(item) {
      return [item?.name].concat(Array.isArray(item?.metadata?.aliases) ? item.metadata.aliases : []);
    }

    const SOFTWARE_VERSIONS_SHARED_KEY = 'taskmda_software_versions_shared_v1';
    const SHARED_THEMES_ONCE_KEY = 'taskmda_global_themes_shared_v1';

    /**
     * Envoi unique (une fois par poste), au dossier partagé, des lignes saisies avant le partage de ce store.
     * Les lignes saisies ensuite sont diffusées à chaque enregistrement. Sans dossier partagé : réessayé plus tard.
     */
    async function shareExistingRowsOnce(storeName, idField, flagKey) {
      if (!sharedFolderHandle || localStorage.getItem(flagKey) === '1') return 0;
      const rows = await getAllDecrypted(storeName, idField);
      for (const row of (rows || [])) {
        await putWorkflowRowAndShare(storeName, row, idField);
      }
      localStorage.setItem(flagKey, '1');
      return (rows || []).length;
    }

    /** Versions de l'État du SI : envoi unique par un profil autorisé à saisir. */
    async function shareExistingSoftwareVersionsOnce() {
      if (!sharedFolderHandle || !(await canEditSiVersions())) return 0;
      return shareExistingRowsOnce('softwareVersions', 'softwareId', SOFTWARE_VERSIONS_SHARED_KEY);
    }

    /** Thématiques : envoi unique par tout poste (leur création est ouverte à tous). */
    async function shareExistingThemesOnce() {
      return shareExistingRowsOnce('globalThemes', 'themeKey', SHARED_THEMES_ONCE_KEY);
    }

    /**
     * Crée la fiche Workflow des logiciels qui n'en ont pas.
     */
    async function ensureWorkflowSoftwareFiches(names = []) {
      const existing = await getAllDecrypted('workflowSoftware', 'id');
      const known = new Set((existing || []).flatMap((item) => softwareNamesOf(item).map(softwareNameKey)).filter(Boolean));
      const created = [];
      for (const rawName of names) {
        const name = String(rawName || '').trim();
        const key = softwareNameKey(name);
        if (!key || known.has(key)) continue;
        known.add(key);
        const row = window.TaskMDASi.buildSoftware(name, key);
        await putWorkflowRowAndShare('workflowSoftware', row, 'id');
        created.push(row);
      }
      return created;
    }

    const SOFTWARE_FICHE_BACKFILL_KEY = 'taskmda_software_fiche_backfill_v1';

    /**
     * Rattrapage, une seule fois par poste (par le premier profil autorisé à saisir) : fiche Workflow pour chaque
     * logiciel des versions existantes. Unique pour qu'une fiche supprimée ou renommée ensuite ne soit pas recréée.
     */
    async function backfillWorkflowSoftwareFromVersions() {
      if (localStorage.getItem(SOFTWARE_FICHE_BACKFILL_KEY) === '1') return [];
      if (!(await canEditSiVersions())) return [];
      const versions = await getAllDecrypted('softwareVersions', 'softwareId');
      const created = await ensureWorkflowSoftwareFiches((versions || []).map((entry) => entry?.softwareName));
      localStorage.setItem(SOFTWARE_FICHE_BACKFILL_KEY, '1');
      return created;
    }

    /**
     * Réglages de l'équipe, choisis par l'administrateur et reçus par tous sur le canal Workflow. Pour chacun : le réglage
     * de ce poste qui en tenait lieu avant, valable tant que rien n'est enregistré pour l'équipe, et sa lecture.
     */
    const TEAM_SETTINGS = {
      'team:links': ['quickAccessLinks', (value) => normalizeQuickAccessLinks(value)],
      'team:menu': ['viewOptions', (value) => normalizeViewOptions(value).sections],
      'team:archive': ['taskAutoArchiveSettings', (value) => normalizeTaskAutoArchiveSettings(value).months]
    };
    const TEAM_SETTINGS_SHARED_KEY = 'taskmda_team_settings_shared';

    async function readTeamSetting(key) {
      const row = await getDecrypted('appSettings', key, 'key');
      if (row) return row.value;
      const [formerKey, read] = TEAM_SETTINGS[key];
      return read((await getDecrypted('appSettings', formerKey, 'key'))?.value);
    }

    async function saveTeamSetting(key, value) {
      if (!isAppAdmin()) return false;
      await putWorkflowRowAndShare('appSettings', { key, value, updatedAt: Date.now() }, 'key');
      return true;
    }

    /** Une fois par dossier relié, l'administrateur envoie les réglages d'équipe de son poste. */
    async function shareTeamSettingsOnce() {
      const folder = getSharedFolderName();
      if (!isAppAdmin() || teamExchange.getState() === 'locked' || localStorage.getItem(TEAM_SETTINGS_SHARED_KEY) === folder) return;
      for (const [key, [formerKey]] of Object.entries(TEAM_SETTINGS)) {
        const former = await getDecrypted('appSettings', formerKey, 'key');
        // La date d'origine : un choix plus récent, venu d'un autre poste, garde la priorité.
        const row = await getDecrypted('appSettings', key, 'key')
          || { key, value: await readTeamSetting(key), updatedAt: former?.updatedAt || 2 };
        await putWorkflowRowAndShare('appSettings', row, 'key');
      }
      localStorage.setItem(TEAM_SETTINGS_SHARED_KEY, folder);
    }

    /** Poste qui rejoint une équipe : ses réglages d'avant s'effacent devant ceux de l'administrateur. */
    async function yieldToTeamSettings() {
      if (isAppAdmin()) return;
      for (const key of Object.keys(TEAM_SETTINGS)) {
        const row = await getDecrypted('appSettings', key, 'key');
        if (row && row.source !== 'shared') await putEncrypted('appSettings', { key, value: row.value, updatedAt: 1 }, 'key');
      }
    }

    function normalizeQuickAccessCategory(rawCategory) {
      return String(rawCategory || '').trim().replace(/\s+/g, ' ').slice(0, 80);
    }

    function normalizeQuickAccessCategoryKey(rawCategory) {
      const value = normalizeQuickAccessCategory(rawCategory);
      if (!value) return '';
      return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
    }

    function resolveQuickAccessCategoryFromCatalog(rawCategory, categoryCatalog = []) {
      const normalized = normalizeQuickAccessCategory(rawCategory);
      if (!normalized) return '';
      const key = normalizeQuickAccessCategoryKey(normalized);
      const match = (Array.isArray(categoryCatalog) ? categoryCatalog : [])
        .find((item) => normalizeQuickAccessCategoryKey(item) === key);
      return match ? normalizeQuickAccessCategory(match) : normalized;
    }

    function normalizeQuickAccessUrl(rawUrl) {
      let value = String(rawUrl || '').trim();
      if (!value) return '';
      if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) {
        value = `https://${value}`;
      }
      try {
        const parsed = new URL(value);
        if (!/^https?:$/i.test(parsed.protocol)) return '';
        return parsed.toString();
      } catch (_) {
        return '';
      }
    }

    function normalizeQuickAccessLinkEntry(raw, fallbackIndex = 0) {
      const row = raw && typeof raw === 'object' ? raw : {};
      const name = String(row.name || row.title || '').trim();
      const url = normalizeQuickAccessUrl(row.url || row.href || '');
      if (!name || !url) return null;
      return {
        id: String(row.id || `quick-link-${fallbackIndex}-${uuidv4()}`),
        name: name.slice(0, 120),
        url: url.slice(0, 500),
        category: normalizeQuickAccessCategory(row.category || row.group || ''),
        description: String(row.description || '').trim().slice(0, 240),
        createdAt: Number(row.createdAt || Date.now()) || Date.now(),
        updatedAt: Number(row.updatedAt || Date.now()) || Date.now()
      };
    }

    function normalizeQuickAccessLinks(rawList) {
      const list = Array.isArray(rawList) ? rawList : [];
      const seen = new Set();
      const rows = [];
      list.forEach((item, index) => {
        const normalized = normalizeQuickAccessLinkEntry(item, index);
        if (!normalized) return;
        if (seen.has(normalized.id)) normalized.id = `quick-link-${index}-${uuidv4()}`;
        seen.add(normalized.id);
        rows.push(normalized);
      });
      return rows.sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
    }

    async function getQuickAccessLinks() {
      return normalizeQuickAccessLinks(await readTeamSetting('team:links'));
    }

    // Accueil: liens d'accès rapide (bloc "Démarrage rapide"), affichage limité pour ne pas surcharger.
    const DASHBOARD_QUICK_LINKS_VISIBLE_MAX = 6;
    let dashboardQuickLinksExpanded = false;

    async function renderDashboardQuickLinks() {
      const wrap = document.getElementById('dashboard-quick-links');
      const list = document.getElementById('dashboard-quick-links-list');
      if (!wrap || !list) return;
      const links = await getQuickAccessLinks();
      wrap.classList.toggle('hidden', links.length === 0);
      if (!links.length) {
        list.innerHTML = '';
        return;
      }
      const visible = dashboardQuickLinksExpanded ? links : links.slice(0, DASHBOARD_QUICK_LINKS_VISIBLE_MAX);
      const hiddenCount = links.length - visible.length;
      const linksHtml = visible.map((link) => {
        const title = [link.category, link.description].filter(Boolean).join(' — ') || link.url;
        return `<a class="dashboard-quick-link" href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(title)}"><span class="dashboard-quick-link-name">${escapeHtml(link.name)}</span><span class="material-symbols-outlined" aria-hidden="true">open_in_new</span></a>`;
      }).join('');
      const toggleHtml = links.length > DASHBOARD_QUICK_LINKS_VISIBLE_MAX
        ? `<button type="button" class="dashboard-quick-link dashboard-quick-link-more" onclick="toggleDashboardQuickLinks()" aria-expanded="${dashboardQuickLinksExpanded ? 'true' : 'false'}">${dashboardQuickLinksExpanded ? 'Réduire' : `+${hiddenCount} autre${hiddenCount > 1 ? 's' : ''}`}</button>`
        : '';
      list.innerHTML = linksHtml + toggleHtml;
    }

    function toggleDashboardQuickLinks() {
      dashboardQuickLinksExpanded = !dashboardQuickLinksExpanded;
      void renderDashboardQuickLinks();
    }

    async function saveTeamLinks(list) {
      const categories = (await getQuickAccessLinks()).map((link) => link.category);
      return saveTeamSetting('team:links', normalizeQuickAccessLinks(list)
        .map((link) => ({ ...link, category: resolveQuickAccessCategoryFromCatalog(link.category, categories) })));
    }

    /** Met à jour l'écran Réglages, s'il est affiché. */
    async function renderGlobalSettings() {
      if (workspaceMode === 'global' && globalWorkspaceView === 'settings') await settingsRuntime.render();
    }

    /** Ouvre une page des Réglages, et y montre au besoin un réglage. */
    async function openSettingsPage(page, name) {
      settingsRuntime.choose(page, name);
      await showGlobalWorkspace('settings');
    }

    async function syncProjectTaxonomyToGlobal(state) {
      if (!state?.project) return;
      const themes = state.themes || [];
      for (const theme of themes) {
        await upsertGlobalTheme(theme);
      }
      await refreshGlobalTaxonomyCache();
    }

    function matchesQuery(fields, query) {
      return coreMatchesQuery(fields, query);
    }

    function setActiveSidebarNav(navKey) {
      shellUiRuntime?.setActiveSidebarNav(navKey);
    }

    function setActiveWorkflowSidebarGroup(rawGroup) {
      return shellUiRuntime.setActiveWorkflowSidebarGroup(rawGroup);
    }

    async function rerenderCurrentContext() {
      if (currentProjectId && currentProjectState) {
        projectScreenRuntime.render();
        renderMessages(currentProjectState.messages || []);
        applyLiveSearchFilter();
        return;
      }
      if (isProjectsListViewActive()) {
        await renderProjects();
      }
    }

    /** Recherche de l'en-tête dans la discussion du projet ; tâches, documents et notes sont filtrés à l'affichage. */
    function applyLiveSearchFilter() {
      if (!currentProjectId) return;
      const query = globalSearchQuery.trim().toLowerCase();
      const messages = [...document.querySelectorAll('#messages-container > div')];
      messages.forEach((message) => message.classList.toggle('hidden', !message.textContent.toLowerCase().includes(query)));
      document.getElementById('messages-container-search-empty')?.remove();
      if (!query || messages.some((message) => !message.classList.contains('hidden'))) return;
      const hint = document.createElement('p');
      hint.id = 'messages-container-search-empty';
      hint.className = 'text-slate-500 text-center py-6';
      hint.textContent = 'Aucun message ne correspond à votre recherche';
      document.getElementById('messages-container').appendChild(hint);
    }

    function hideHeaderSearchResults() {
      const panel = document.getElementById('header-search-results');
      if (!panel) return;
      panel.classList.add('hidden');
      headerSearchActiveIndex = -1;
    }

    function renderHeaderSearchResults() {
      const panel = document.getElementById('header-search-results');
      if (!panel) return;
      if (!headerSearchResults.length) {
        panel.innerHTML = '<p class="header-search-empty">Aucun résultat global.</p>';
        panel.classList.remove('hidden');
        return;
      }
      panel.innerHTML = headerSearchResults.map((item, idx) => `
        <button type="button" class="header-search-item ${idx === headerSearchActiveIndex ? 'is-active' : ''}" data-search-result-index="${idx}" role="option" aria-selected="${idx === headerSearchActiveIndex ? 'true' : 'false'}">
          <span class="material-symbols-outlined header-search-item-icon">${escapeHtml(item.icon || 'search')}</span>
          <span class="min-w-0">
            <span class="header-search-item-title block truncate">${escapeHtml(item.title || '')}</span>
            <span class="header-search-item-meta block truncate">${escapeHtml(item.meta || '')}</span>
          </span>
          ${item.badge ? `<span class="header-search-item-badge">${escapeHtml(item.badge)}</span>` : ''}
        </button>
      `).join('');
      panel.classList.remove('hidden');
    }

    async function executeHeaderSearchResult(item) {
      if (!item) return;
      hideHeaderSearchResults();
      const searchInput = document.getElementById('search-input');
      if (searchInput) searchInput.value = '';
      setGlobalSearchQueryState('');
      shellUiRuntime?.closeMobileSidebar?.();
      if (item.action === 'navigate') {
        if (item.workflowPart) await openWorkflowSidebarGroup(item.workflowPart);
        else item.link.click();
        return;
      }
      if (item.action === 'settings') {
        await openSettingsPage(item.page, item.setting);
        return;
      }
      if (item.action === 'workspace') {
        await showGlobalWorkspace(item.view);
        if (item.workflowTab) workflowRuntime.screen.show(item.workflowTab);
        return;
      }
      if (item.action === 'open-project') {
        await showProjectDetail(item.projectId, { resetScroll: true });
        if (item.projectTab) setProjectView(item.projectTab);
        return;
      }
      if (item.action === 'open-project-task') {
        await showProjectDetail(item.projectId, { resetScroll: true });
        setProjectView('tasks');
        await openProjectTaskDetails(item.taskId);
        return;
      }
      if (item.action === 'open-project-message') {
        await showProjectDetail(item.projectId, { resetScroll: true });
        setProjectView('chat');
        const chatSearch = document.getElementById('chat-search-input');
        if (chatSearch) {
          chatSearch.value = item.hint || '';
          messageFilters.query = item.hint || '';
          renderMessages(currentProjectState?.messages || []);
        }
        return;
      }
      if (item.action === 'open-project-document') {
        await showProjectDetail(item.projectId, { resetScroll: true });
        document.getElementById('docs-search-input').value = item.hint || '';
        setProjectView('docs');
        return;
      }
      if (item.action === 'open-global-task') {
        await showGlobalWorkspace('tasks');
        await openGlobalTaskDetails(item.taskRef);
        return;
      }
      if (item.action === 'open-global-calendar-item') {
        await showGlobalWorkspace('calendar');
        await itemsRuntime.openEvent(item.itemId);
        return;
      }
      if (item.action === 'open-global-document') {
        await showGlobalWorkspace('docs');
        await itemsRuntime.openDocument(item.docId);
        return;
      }
      if (item.action === 'open-global-note') {
        await showGlobalWorkspace('notes');
        await itemsRuntime.openNote(item.noteId);
        return;
      }
      if (item.action === 'open-global-message') {
        await messengerRuntime.open(item.hint, item.messageId);
        return;
      }
      if (item.action === 'open-global-post') {
        await openGlobalFeedPost(item.postId);
      }
    }

    async function buildHeaderSearchResults(query, read = getAllDecrypted) {
      const q = String(query || '').trim();
      if (q.length < 2) return [];
      const results = [];
      const seen = new Set();
      const push = (item) => {
        if (!item) return;
        const key = String(item.key || `${item.action}|${item.title}|${item.meta}`);
        if (!key || seen.has(key)) return;
        seen.add(key);
        results.push(item);
      };
      getNavigationLinks()
        .filter((link) => matchesQuery([link.title, link.workflowPart || link.link.id.slice(4)], q))
        .forEach(push);

      const projectStates = nexusApi.applyPendingProjects(filterVisibleProjectStates(await read('localState', 'projectId')));
      projectStates.forEach((state) => {
        const project = state?.project;
        if (!project) return;
        const archived = getProjectArchiveDate(project);
        const projectLabel = `${archived ? 'Projet archivé : ' : ''}${project.name || 'Projet'}`;
        if (matchesQuery([project.name, project.description, project.status], q)) {
          push({
            key: `project:${project.projectId}`,
            action: 'open-project',
            projectId: project.projectId,
            icon: 'folder_open',
            title: project.name || 'Projet',
            meta: archived ? 'Projet archivé' : 'Projet',
            badge: 'Projet'
          });
        }

        nexusApi.applyPending(project.projectId, state.tasks || []).forEach((task) => {
          if (task.archivedAt) return;
          if (!matchesQuery([task.title, task.description, task.theme, getTaskAssigneeName(task, state), task.status], q)) return;
          push({
            key: `project-task:${project.projectId}:${task.taskId}`,
            action: 'open-project-task',
            projectId: project.projectId,
            taskId: task.taskId,
            icon: 'task_alt',
            title: task.title || 'Tâche',
            meta: `${projectLabel} > Travail`,
            badge: 'Tâche'
          });
        });

        getProjectDocumentsForState(state).forEach((doc) => {
          if (!matchesQuery([doc.name, doc.theme, doc.notes], q)) return;
          push({
            key: `project-doc:${project.projectId}:${doc.docId}`,
            action: 'open-project-document',
            projectId: project.projectId,
            hint: doc.name || '',
            icon: 'description',
            title: doc.name || 'Document',
            meta: `${projectLabel} > Documents`,
            badge: 'Doc'
          });
        });

        (state.messages || []).forEach((msg) => {
          if (!matchesQuery([msg.content, msg.author], q)) return;
          const hint = String(msg.content || '').slice(0, 80);
          push({
            key: `project-msg:${project.projectId}:${msg.messageId}`,
            action: 'open-project-message',
            projectId: project.projectId,
            hint,
            icon: 'chat',
            title: project.name || 'Discussion',
            meta: `${projectLabel} > Discussion`,
            badge: 'Msg'
          });
        });
      });

      const globalTasks = await read('globalTasks', 'id');
      nexusApi.applyPending(null, globalTasks).forEach((task) => {
        if (task.archivedAt) return;
        if (!matchesQuery([task.title, task.description, task.theme, task.status], q)) return;
        push({
          key: `global-task:${task.id}`,
          action: 'open-global-task',
          taskRef: `standalone:${task.id}`,
          icon: 'task',
          title: task.title || 'Tâche hors projet',
          meta: 'Tâches > Vue transverse',
          badge: 'Hors projet'
        });
      });

      const globalDocs = await read('globalDocs', 'id');
      (globalDocs || []).forEach((doc) => {
        if (!matchesQuery([doc.name, doc.theme, doc.notes], q)) return;
        push({
          key: `global-doc:${doc.id}`,
          action: 'open-global-document',
          docId: doc.id,
          icon: 'description',
          title: doc.name || 'Document hors projet',
          meta: 'Documents > Tous projets',
          badge: 'Hors projet'
        });
      });

      const globalNotes = await getStandaloneNotes();
      (globalNotes || []).forEach((note) => {
        if (Number(note?.archivedAt || 0) > 0) return;
        if (!matchesQuery([note.title, note.content, note.theme, ...(Array.isArray(note.tags) ? note.tags : [])], q)) return;
        const visibility = String(note.visibility || 'private') === 'transverse' ? 'Toute l’équipe' : 'Moi seulement';
        push({
          key: `global-note:${note.noteId}`,
          action: 'open-global-note',
          noteId: note.noteId,
          icon: 'sticky_note_2',
          title: note.title || 'Note',
          meta: `Notes > ${visibility}`,
          badge: 'Note'
        });
      });

      const me = String(currentUser?.userId || '');
      (await messengerRuntime.loadConversations()).filter(({ kind }) => kind !== 'project').forEach(({ id, kind, name, memberIds, messages }) => {
        const people = memberIds.map((userId) => resolveKnownUserIdentity(userId, '').name);
        messages.forEach((message) => {
          if (!matchesQuery([message.text, message.author, name, ...people], q)) return;
          push({
            key: `global-message:${message.id}`,
            action: 'open-global-message',
            hint: id,
            messageId: message.id,
            icon: 'chat',
            title: name,
            meta: message.text.slice(0, 80) || 'Pièce jointe',
            badge: kind === 'group' ? 'Groupe' : 'Msg'
          });
        });
      });

      (await nexusApi.calendar.list()).forEach((item) => {
        if (item.archivedAt) return;
        if (!matchesQuery([item.title, item.description, item.notes, item.theme, buildCalendarItemDateLabel(item)], q)) return;
        push({
          key: `calendar-item:${item.id}`,
          action: 'open-global-calendar-item',
          itemId: item.id,
          icon: 'event',
          title: item.title || 'Info calendrier',
          meta: 'Calendrier > Infos hors projet',
          badge: 'Calendrier'
        });
      });

      (await nexusApi.posts.list()).forEach((post) => {
        // Une annonce automatique ferait doublon avec le projet ou la tâche qu'elle signale.
        if (post.isAuto) return;
        if (!matchesQuery([post.title, post.content, post.authorName, ...(post.refs || []).map((r) => r?.label || '')], q)) return;
        push({
          key: `global-post:${post.postId}`,
          action: 'open-global-post',
          postId: post.postId,
          icon: 'campaign',
          title: post.title || post.authorName || 'Information',
          meta: String(post.content || '').slice(0, 80) || "Fil d'info",
          badge: 'Information'
        });
      });

      const settingsHits = [
        ...(globalThemeCatalog || []).filter((item) => matchesQuery([item?.name], q)).map((item) => ({
          key: `settings-theme:${item.themeKey}`,
          action: 'settings',
          page: 'listes',
          setting: 'Thématiques',
          icon: 'label',
          title: item.name || 'Thématique',
          meta: 'Réglages › Listes et règles',
          badge: 'Paramètre'
        })),
        ...(globalGroupCatalog || []).filter((item) => matchesQuery([item?.name, item?.description], q)).map((item) => ({
          key: `settings-group:${item.groupKey}`,
          action: 'settings',
          page: 'listes',
          setting: 'Anciens groupes de ce poste',
          icon: 'groups',
          title: item.name || 'Groupe',
          meta: 'Réglages › Listes et règles',
          badge: 'Paramètre'
        })),
        ...(globalSoftwareVersionCatalog || []).filter((item) => matchesQuery([item?.softwareName, item?.version, item?.notes], q)).map((item) => ({
          key: `workflow-soft-version:${item.softwareId}`,
          action: 'workspace',
          view: 'workflow',
          workflowTab: 'software',
          icon: 'inventory_2',
          title: `${item.softwareName || 'Logiciel'} ${item.version || ''}`.trim(),
          meta: 'Workflow › Logiciels',
          badge: 'Workflow'
        })),
        ...getProjectRoleCatalog().filter((item) => matchesQuery([item?.label, item?.baseRole], q)).map((item) => ({
          key: `settings-role:${item.roleKey}`,
          action: 'settings',
          page: 'droits',
          setting: 'Rôles dans les projets',
          icon: 'admin_panel_settings',
          title: item.label || 'Rôle',
          meta: 'Réglages › Personnes et droits',
          badge: 'Paramètre'
        }))
      ];
      settingsHits.forEach(push);

      // Les titres qui commencent par le texte cherché d'abord, puis ceux qui le contiennent.
      const needle = normalizeSearch(q);
      const rank = (item) => {
        const title = normalizeSearch(item.title);
        if (title.startsWith(needle)) return 0;
        return title.includes(needle) ? 1 : 2;
      };
      return results.sort((a, b) => rank(a) - rank(b)).slice(0, 40);
    }

    /** Une tâche sans responsable revient à son auteur ; hors projet, elle est propre à ce poste. */
    function isMyTask(task, state) {
      return isCurrentUserAssignedToTask(task, state)
        || (!getTaskAssigneeEntries(task, state).length && (!state || task.createdBy === currentUser.userId));
    }

    const myDay = window.TaskMDAMyDay.createModule({
      tasksApi: { list: () => listCurrentTasks() },
      isMine: isMyTask,
      getTaskDueStatus,
      getTaskEffectiveDueTimestamp,
      buildGlobalTaskRef,
      formatTaskDeadline,
      escapeHtml,
      markDone: markGlobalTaskDone,
      openTask: openGlobalTaskDetails,
      showAll: () => showGlobalWorkspace('tasks')
    });

    /** Rendez-vous et informations du jour, par heure ; sans heure pour une période commencée avant. */
    async function listHomeAgenda() {
      const today = toYmd(new Date());
      return (await nexusApi.calendar.list())
        .filter((item) => !item.archivedAt && getCalendarItemStartDate(item) <= today && getCalendarItemEndDate(item) >= today)
        .map((item) => ({
          id: item.id,
          title: item.title || 'Information',
          time: getCalendarItemStartDate(item) === today ? getCalendarItemStartTime(item) : ''
        }))
        .sort((a, b) => a.time.localeCompare(b.time));
    }

    /** Dernier message reçu dans les trois conversations les plus récentes, et dernier post écrit du fil d'info. */
    async function listHomeExchanges() {
      const [loaded, posts] = await Promise.all([messengerRuntime.loadConversations(homePeople), homePosts]);
      showUnreadCount(messengerRuntime.countUnread(loaded));
      const newestFirst = (a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0);
      const conversations = loaded.filter(({ lastReceived }) => lastReceived).sort((a, b) => b.lastReceived.at - a.lastReceived.at).slice(0, 3).map(({ id, kind, name, unread, lastReceived }) => ({
        channelId: id,
        name: kind === 'person' ? name : `${lastReceived.author}, ${name}`,
        text: lastReceived.text || 'Pièce jointe',
        avatar: renderParticipantsStack([{ userId: lastReceived.authorId, name: lastReceived.author }], 1),
        unread: unread > 0
      }));
      const [post] = posts.filter(isManualUserWrittenGlobalFeedPost).sort(newestFirst);
      const title = post && (post.title || stripMentionMarkupForDashboard(getProjectDescriptionPlainText(post.content)));
      return { conversations, post: post ? { postId: post.postId, title } : null };
    }

    /** Cinq projets : l'épinglé, puis les plus récents. */
    async function listHomeProjects() {
      const [{ stateByProjectId }] = await Promise.all([nexusApi.tasks.list(), loadHomePinnedProjectId()]);
      const recent = [...stateByProjectId.values()]
        .filter(({ project }) => !getProjectArchiveDate(project))
        .sort((a, b) => Number(b.project.createdAt || 0) - Number(a.project.createdAt || 0));
      return orderProjectsWithPinnedFirst(recent, homePinnedProjectId).slice(0, 5).map((state) => {
        const { project } = state;
        const deadline = formatProjectDeadline(project);
        return {
          projectId: state.projectId,
          name: project.name,
          pinned: state.projectId === homePinnedProjectId,
          progress: getProjectProgressPercent(state, project.status),
          deadline: deadline === 'Non définie' ? '' : deadline,
          team: renderParticipantsStack((state.members || []).map((member) => ({ userId: member.userId, name: member.displayName })), 3)
        };
      });
    }

    const home = window.TaskMDAHome.createModule({
      myDay,
      escapeHtml,
      listAgenda: listHomeAgenda,
      listExchanges: listHomeExchanges,
      listProjects: listHomeProjects,
      openEvent: (id) => itemsRuntime.openEvent(id),
      openChannel: (channelId) => messengerRuntime.open(channelId),
      openPost: openGlobalFeedPost,
      openProject: (projectId) => showProjectDetail(projectId, { resetScroll: true }),
      open: (view) => {
        if (view === 'projects') return showProjectsWorkspace();
        if (view === 'quick-links') return openSettingsPage('listes', 'Accès rapides');
        return showGlobalWorkspace(view);
      }
    });

    /** Met à jour l'accueil, s'il est affiché. */
    let homePosts = Promise.resolve([]); // une seule lecture du fil d'info pour « Échanges » et les actualités
    let homePeople = [];

    async function refreshHome() {
      if (!isHomeVisible()) return;
      try {
        homePeople = await getKnownUsersForGlobalGroups();
        homePosts = nexusApi.posts.list();
        await Promise.all([home.render(), renderDashboardQuickLinks(), renderDashboardNews(homePosts)]);
      } catch (error) {
        console.error('Error refreshing home:', error);
      }
    }

    let homeRefreshTimer = null;

    /** Après une écriture : regroupe les changements rapprochés, puis met à jour l'accueil, la messagerie ou, ailleurs, les messages non lus du menu. */
    function scheduleHomeRefresh() {
      clearTimeout(homeRefreshTimer);
      homeRefreshTimer = setTimeout(async () => {
        if (!window.TaskMDACrypto.isUnlocked() || !dbInstance) return;
        if (isHomeVisible()) await refreshHome();
        else if (isGlobalMessagesViewActive()) await renderGlobalMessages();
        else showUnreadCount(messengerRuntime.countUnread(await messengerRuntime.loadConversations()));
      }, 200);
    }


    function loadNotifications() {
      if (window.TaskMDANotifications?.load) {
        notifications = window.TaskMDANotifications.load('taskmda_notifications', 120);
        return;
      }
      try {
        const raw = localStorage.getItem('taskmda_notifications');
        notifications = raw ? JSON.parse(raw) : [];
      } catch {
        notifications = [];
      }
      if (!Array.isArray(notifications)) notifications = [];
      notifications = notifications.slice(0, 120);
    }

    function saveNotifications() {
      if (window.TaskMDANotifications?.save) {
        window.TaskMDANotifications.save(notifications, 'taskmda_notifications', 120);
        return;
      }
      try {
        localStorage.setItem('taskmda_notifications', JSON.stringify(notifications.slice(0, 120)));
      } catch {
        // ignore quota/storage errors
      }
    }

    function addNotification(title, body, projectId = null, meta = {}) {
      const payload = meta && typeof meta === 'object' ? meta : {};
      const actorUserId = String(payload.actorUserId || (currentUser?.userId || '')).trim();
      const inferredSelfAction = !payload.actorUserId && !payload.actorName;
      const suppressSelf = payload.allowSelf === true ? false : (
        (actorUserId && actorUserId === String(currentUser?.userId || '')) || inferredSelfAction
      );
      if (suppressSelf) return;
      const nextNotification = {
        id: uuidv4(),
        title: String(title || 'Notification'),
        body: String(body || ''),
        projectId: projectId || null,
        actorUserId: actorUserId || null,
        actorName: String(payload.actorName || currentUser?.name || 'Système'),
        targetType: payload.targetType || null,
        targetId: payload.targetId || null,
        targetView: payload.targetView || null,
        linkLabel: payload.linkLabel || null,
        actorIcon: payload.actorIcon || null,
        actionType: payload.actionType || null,
        actionLabel: payload.actionLabel || null,
        actionPayload: payload.actionPayload || null,
        dedupeKey: payload.dedupeKey || null,
        timestamp: Date.now(),
        read: false
      };
      // La même alerte n'apparaît qu'une fois, avec sa date la plus récente.
      if (nextNotification.dedupeKey) notifications = notifications.filter((item) => item.dedupeKey !== nextNotification.dedupeKey);
      notifications = window.TaskMDANotifications?.add
        ? window.TaskMDANotifications.add(notifications, nextNotification, 120)
        : [nextNotification, ...notifications].slice(0, 120);
      saveNotifications();
      renderNotifications();
    }

    function isCurrentUserAssignedToTask(task, state) {
      const me = String(currentUser?.userId || '').trim();
      if (!me || !task) return false;
      const entries = getTaskAssigneeEntries(task, state);
      return entries.some(entry => String(entry?.userId || '').trim() === me);
    }

    function buildCollaboratorNotificationFromEvent(event, state) {
      if (!event || !state?.project) return null;
      const me = String(currentUser?.userId || '').trim();
      if (!me) return null;
      if (String(event.author || '') === me) return null;
      const actor = resolveKnownUserIdentity(event.author, event.payload?.authorName || 'Collaborateur');
      const actorName = actor.name || 'Collaborateur';
      const projectName = state.project.name || 'Projet';
      if (event.type === EventTypes.REMOVE_MEMBER && String(event.payload?.userId || '') === me) {
        return {
          title: 'Retrait du projet',
          body: `${actorName} vous a retiré du projet "${projectName}".`,
          projectId: null,
          meta: { actorUserId: event.author, actorName },
          browserTag: `member:${event.projectId}:${event.eventId}`
        };
      }
      if (!hasProjectAccess(state, me)) return null;

      if (event.type === EventTypes.ADD_MEMBER && String(event.payload?.userId || '') === me) {
        return {
          title: event.payload.roleChanged ? 'Rôle modifié' : 'Ajout au projet',
          body: event.payload.roleChanged
            ? `${actorName} vous a donné le rôle ${event.payload.roleLabel || getProjectRoleLabel(event.payload.role)} dans "${projectName}".`
            : `${actorName} vous a ajouté au projet "${projectName}".`,
          projectId: event.projectId,
          meta: { actorUserId: event.author, actorName, targetView: 'list', linkLabel: 'Ouvrir le projet' },
          browserTag: `member:${event.projectId}:${event.eventId}`
        };
      }

      if (event.type === EventTypes.SEND_MESSAGE) {
        return {
          title: 'Nouveau message',
          body: `${actorName} a envoyé un message dans "${projectName}".`,
          projectId: event.projectId,
          meta: { actorUserId: event.author, actorName, targetType: 'message', targetId: event.eventId, targetView: 'chat', linkLabel: 'Ouvrir la discussion' },
          browserTag: `msg:${event.projectId}:${event.eventId}`
        };
      }

      if (event.type === EventTypes.REMOVE_MEMBER && event.payload?.handover?.userId === me) {
        const { count } = event.payload.handover;
        return {
          title: count > 1 ? 'Tâches confiées' : 'Tâche confiée',
          body: `${actorName} vous a confié ${count} tâche${count > 1 ? 's' : ''} dans "${projectName}".`,
          projectId: event.projectId,
          meta: { actorUserId: event.author, actorName, targetView: 'list', linkLabel: 'Ouvrir le projet' },
          browserTag: `handover:${event.projectId}:${event.eventId}`
        };
      }

      if (event.type === EventTypes.CREATE_TASK || event.type === EventTypes.UPDATE_TASK) {
        if (event.payload?.handover) return null; // annoncées ensemble par le retrait du membre
        const taskId = String(event.payload?.taskId || '').trim();
        const task = (state.tasks || []).find(t => String(t.taskId || '') === taskId);
        if (!task || !isCurrentUserAssignedToTask(task, state)) return null;
        const statusLabel = getTaskStatusMeta(task.status).label;
        const isCreated = event.type === EventTypes.CREATE_TASK;
        return {
          title: isCreated ? 'Tâche assignée' : 'Tâche mise à jour',
          body: isCreated
            ? `${actorName} vous a assigné la tâche "${task.title || 'Tâche'}".`
            : `${actorName} a mis à jour "${task.title || 'Tâche'}" (${statusLabel}).`,
          projectId: event.projectId,
          meta: { actorUserId: event.author, actorName, targetType: 'task', targetId: task.taskId, targetView: 'list', linkLabel: 'Ouvrir la tâche' },
          browserTag: `task:${event.projectId}:${task.taskId}:${event.eventId}`
        };
      }

      const changes = event.payload?.changes || {};
      if (event.type === EventTypes.UPDATE_PROJECT && 'archivedForAllAt' in changes) {
        const isArchived = !!changes.archivedForAllAt;
        return {
          title: isArchived ? 'Projet archivé' : 'Projet restauré',
          body: `${actorName} a ${isArchived ? 'archivé' : 'restauré'} "${projectName}" pour tous${changes.archiveReason ? ` : ${changes.archiveReason}` : ''}`,
          projectId: event.projectId,
          meta: { actorUserId: event.author, actorName, targetView: 'list', linkLabel: 'Ouvrir le projet' },
          browserTag: `project-archive:${event.projectId}:${event.eventId}`
        };
      }
      if (event.type === EventTypes.UPDATE_DOCUMENT && 'removedAt' in changes) {
        const isRemoved = !!changes.removedAt;
        const docId = String(event.payload.docId || '');
        const doc = (isRemoved ? state.removedDocuments : state.documents).find((item) => String(item.docId) === docId);
        if (!doc) return null;
        const reason = isRemoved && changes.removalReason ? ` : ${changes.removalReason}` : '';
        return {
          title: isRemoved ? 'Document retiré' : 'Document restauré',
          body: `"${doc.name}" ${isRemoved ? 'retiré' : 'restauré'} par ${actorName} dans "${projectName}"${reason}`,
          projectId: event.projectId,
          meta: { actorUserId: event.author, actorName, targetType: 'document', targetId: docId, targetView: 'docs', linkLabel: 'Ouvrir les documents' },
          browserTag: `document:${event.projectId}:${event.eventId}`
        };
      }
      return null;
    }

    async function maybeNotifyCollaboratorEvent(event) {
      if (!event?.projectId) return false;
      const state = await getProjectState(event.projectId, { ignoreAccessCheck: true });
      if (!state?.project) return false;
      const info = buildCollaboratorNotificationFromEvent(event, state);
      if (!info) return false;
      addNotification(info.title, info.body, info.projectId, info.meta);
      emitBrowserNotification(info.title, info.body, info.browserTag);
      return true;
    }

    const MY_TASKS_LINK = 'Voir mes tâches';

    async function openNotification(notificationId) {
      const notif = notifications.find(n => n.id === notificationId);
      if (!notif) return;
      notifications = window.TaskMDANotifications?.markRead
        ? window.TaskMDANotifications.markRead(notifications, notificationId)
        : notifications.map(n => n.id === notificationId ? { ...n, read: true } : n);
      saveNotifications();
      renderNotifications();
      if (notif.projectId) {
        await showProjectDetail(notif.projectId);
        if (notif.targetView) {
          setProjectView(notif.targetView === 'list' ? 'tasks' : notif.targetView);
        }
      } else if (notif.targetView === 'my-tasks' || notif.linkLabel === MY_TASKS_LINK) { // les anciens rappels visaient l'accueil
        listsRuntime.setOnlyFilter('tasks', 'mine');
        await showGlobalWorkspace('tasks');
      } else if (notif.targetView === 'dashboard') {
        showDashboard();
      } else if (notif.targetView === 'profile') {
        await openSettingsPage('protection', 'Sauvegarder automatiquement');
      } else if (notif.targetView === 'settings') {
        await openSettingsPage('partage');
      } else if (notif.targetView === 'global-tasks') {
        await showGlobalWorkspace('tasks');
      } else if (notif.targetView === 'global-calendar') {
        await showGlobalWorkspace('calendar');
      } else if (notif.targetView === 'global-docs') {
        await showGlobalWorkspace('docs');
      } else if (notif.targetView === 'feed') {
        await showGlobalWorkspace('feed');
      } else if (notif.targetView === 'messages') {
        await messengerRuntime.open(notif.hint || notif.actorUserId, notif.targetId);
      }
      if (notif.targetType === 'task' && notif.targetId) {
        await openGlobalTaskDetails(buildGlobalTaskRef(notif.projectId
          ? { sourceType: 'project', sourceProjectId: notif.projectId, taskId: notif.targetId }
          : { sourceType: 'standalone', id: notif.targetId }));
      }
      if (notif.targetType === 'file-watcher') await openSettingsPage('dossiers');
      if (notif.targetType === 'message' && notif.targetId) {
        const target = document.getElementById(`message-item-${notif.targetId}`);
        target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      if (notif.targetType === 'global-post' && notif.targetId) {
        await openGlobalFeedPost(notif.targetId);
      }
      toggleNotificationsPanel(false);
    }

    function markAllNotificationsRead() {
      notifications = window.TaskMDANotifications?.markAllRead
        ? window.TaskMDANotifications.markAllRead(notifications)
        : notifications.map(n => ({ ...n, read: true }));
      saveNotifications();
      renderNotifications();
    }

    function clearNotifications() {
      notifications = [];
      saveNotifications();
      renderNotifications();
    }

    const NOTIFIED_EVENT_IDS_STORAGE_KEY = 'taskmda_notified_event_ids_v1';
    const NOTIFIED_EVENT_IDS_MAX = 3000;

    function loadNotifiedEventIds() {
      try {
        const raw = localStorage.getItem(NOTIFIED_EVENT_IDS_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(parsed)) return new Set();
        return new Set(parsed.filter(Boolean).map((id) => String(id)));
      } catch {
        return new Set();
      }
    }

    function saveNotifiedEventIds(idsSet) {
      try {
        const arr = Array.from(idsSet || []).slice(-NOTIFIED_EVENT_IDS_MAX);
        localStorage.setItem(NOTIFIED_EVENT_IDS_STORAGE_KEY, JSON.stringify(arr));
      } catch {
        // ignore quota/storage errors
      }
    }

    function renderNotifications() {
      const list = document.getElementById('notifications-list');
      const badge = document.getElementById('notif-badge');
      if (!list || !badge) return;

      const unread = window.TaskMDANotifications?.unreadCount
        ? window.TaskMDANotifications.unreadCount(notifications)
        : notifications.filter(n => !n.read).length;
      badge.textContent = unread > 99 ? '99+' : String(unread);
      badge.classList.toggle('hidden', unread === 0);

      if (notifications.length === 0) {
        list.innerHTML = '<p class="text-sm text-slate-500 text-center py-6">Aucune notification</p>';
        return;
      }

      list.innerHTML = notifications.map(item => `
        <div class="w-full text-left rounded-xl border px-3 py-2 ${
          item.read ? 'border-slate-100 bg-white' : 'border-blue-200 bg-blue-50 shadow-sm'
        } hover:bg-slate-50">
          <button type="button" onclick="openNotification(${jsArg(item.id)})" class="w-full text-left">
          <div class="flex items-start justify-between gap-2">
            <p class="text-sm ${item.read ? 'font-medium text-slate-700' : 'font-bold text-slate-900'}">${escapeHtml(item.title || 'Information')}</p>
            <span class="text-[10px] text-slate-500">${new Date(item.timestamp).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
          </div>
          <p class="text-xs ${item.read ? 'text-slate-600' : 'text-slate-700'} mt-1">${escapeHtml(item.body || '')}</p>
          <div class="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
            ${item.read ? '' : '<span class="inline-block w-2 h-2 rounded-full bg-blue-500" aria-hidden="true"></span>'}
            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
              <span class="material-symbols-outlined text-[13px]">${item.actorIcon || 'person'}</span>
              <span>${escapeHtml(item.actorName || 'Système')}</span>
            </span>
            ${item.linkLabel ? `
              <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                <span class="material-symbols-outlined text-[13px]">link</span>
                <span>${escapeHtml(item.linkLabel)}</span>
              </span>
              ` : ''}
          </div>
          </button>
          ${(item.actionType && item.actionLabel) ? `
            <div class="mt-2">
              <button
                type="button"
                onclick="event.stopPropagation(); handleNotificationAction(${jsArg(item.id)})"
                class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
              >
                <span class="material-symbols-outlined text-[14px]">task_alt</span>
                <span>${escapeHtml(item.actionLabel)}</span>
              </button>
            </div>
          ` : ''}
        </div>
      `).join('');
    }

    function handleNotificationAction(notificationId) {
      const notif = notifications.find((n) => String(n?.id || '') === String(notificationId || ''));
      if (!notif) return;
      if (notif.actionType === 'mark-legacy-shared-key-treated') {
        const ids = Array.isArray(notif?.actionPayload?.projectIds) ? notif.actionPayload.projectIds : [];
        const added = markLegacySharedKeyProjectsAsAudited(ids);
        notifications = notifications.filter((n) => String(n?.id || '') !== String(notificationId || ''));
        saveNotifications();
        renderNotifications();
        showToast(added > 0
          ? `${added} projet(s) legacy marqué(s) comme traité(s)`
          : 'Aucun nouveau projet legacy a marquer');
      }
      const accept = { 'accept-admin': acceptAdmin, 'accept-signer': acceptSigner }[notif.actionType];
      if (accept) {
        void accept(notif.actionPayload).then((isAccepted) => {
          if (isAccepted === null) return;
          notifications = notifications.filter((n) => n.id !== notif.id);
          saveNotifications();
          renderNotifications();
          showToast(isAccepted ? `Ce poste reconnaît maintenant ${notif.actionPayload.name}` : 'Le fichier a changé depuis : reconnectez le dossier partagé');
        }).catch((error) => {
          console.error('Signature not accepted:', error);
          showToast('Le dossier partagé ne répond pas');
        });
      }
    }
    window.handleNotificationAction = handleNotificationAction;

    const addNotificationBase = addNotification;
    addNotification = function addNotificationEnhanced(title, body, projectId = null, meta = {}) {
      const payload = meta && typeof meta === 'object' ? meta : {};
      const dedupeKey = String(payload.dedupeKey || '').trim();
      if (dedupeKey) {
        const duplicate = notifications.find(n => String(n?.dedupeKey || '') === dedupeKey);
        if (duplicate) {
          notifications = notifications.map(n => (
            String(n?.dedupeKey || '') === dedupeKey
              ? { ...n, read: false, timestamp: Date.now() }
              : n
          ));
          saveNotifications();
          renderNotifications();
          return;
        }
      }
      addNotificationBase(title, body, projectId, { ...payload, dedupeKey });
    };

    // Bridge pour les modules externes (ex: file watcher) vers le panneau Notifications
    window.addEventListener('taskmda:inject-notification', (e) => {
      const d = e.detail || {};
      addNotification(d.title || '', d.body || '', d.projectId || null, {
        ...(d.meta || {}),
        actorIcon: d.actorIcon || d.meta?.actorIcon || null
      });
    });

    const buildCollaboratorNotificationFromEventBase = buildCollaboratorNotificationFromEvent;
    buildCollaboratorNotificationFromEvent = function buildCollaboratorNotificationFromEventWithDedupe(event, state) {
      const info = buildCollaboratorNotificationFromEventBase(event, state);
      if (!info || !event?.eventId) return info;
      const meta = info.meta && typeof info.meta === 'object' ? info.meta : {};
      return {
        ...info,
        meta: {
          ...meta,
          dedupeKey: String(meta.dedupeKey || `event:${event.eventId}`)
        }
      };
    };

    const maybeNotifyCollaboratorEventBase = maybeNotifyCollaboratorEvent;
    maybeNotifyCollaboratorEvent = async function maybeNotifyCollaboratorEventOnce(event) {
      const eventId = String(event?.eventId || '').trim();
      if (eventId && notifiedCollaboratorEventIds.has(eventId)) {
        return false;
      }
      const notified = await maybeNotifyCollaboratorEventBase(event);
      if (notified && eventId) {
        notifiedCollaboratorEventIds.add(eventId);
        if (notifiedCollaboratorEventIds.size > NOTIFIED_EVENT_IDS_MAX) {
          const trimmed = Array.from(notifiedCollaboratorEventIds).slice(-NOTIFIED_EVENT_IDS_MAX);
          notifiedCollaboratorEventIds = new Set(trimmed);
        }
        saveNotifiedEventIds(notifiedCollaboratorEventIds);
      }
      return notified;
    };

    function toggleNotificationsPanel(forceOpen = null) {
      const panel = document.getElementById('notifications-panel');
      if (!panel) return;
      notificationsOpen = typeof forceOpen === 'boolean' ? forceOpen : !notificationsOpen;
      panel.classList.toggle('hidden', !notificationsOpen);
    }

    function loadReminderMemory() {
      try {
        const raw = localStorage.getItem('taskmda_due_reminders');
        const parsed = raw ? JSON.parse(raw) : {};
        if (!parsed || typeof parsed !== 'object') return {};
        return parsed;
      } catch {
        return {};
      }
    }

    function saveReminderMemory() {
      try {
        localStorage.setItem('taskmda_due_reminders', JSON.stringify(dueReminderMemory));
      } catch {
        // ignore quota/storage errors
      }
    }

    async function ensureBrowserNotificationPermission() {
      if (browserNotifPermissionChecked) return;
      browserNotifPermissionChecked = true;
      if (!('Notification' in window)) return;
      if (Notification.permission !== 'default') return;
      const notifPromptKey = 'taskmda_notif_prompted_v1';
      if (localStorage.getItem(notifPromptKey) === '1') return;
      try {
        await Notification.requestPermission();
      } catch (error) {
        console.warn('Browser notification permission failed:', error);
      } finally {
        localStorage.setItem(notifPromptKey, '1');
      }
    }

    function emitBrowserNotification(title, body, tag) {
      if (!('Notification' in window)) return;
      if (Notification.permission !== 'granted') return;
      try {
        const n = new Notification(title, {
          body,
          tag: tag || undefined,
          renotify: false
        });
        setTimeout(() => n.close(), 9000);
      } catch (error) {
        console.warn('Browser notification failed:', error);
      }
    }

    /** Un seul rappel d'échéances par jour et par personne, limité à ses tâches comme l'accueil. */
    async function runDueReminderCheck() {
      const userId = currentUser?.userId;
      const day = toYmd(new Date());
      if (dueReminderBusy || !userId || dueReminderMemory[userId] === day) return;
      dueReminderBusy = true;
      try {
        const body = await myDay.summarizeDue();
        if (!body) return;
        const title = 'Vos échéances';
        addNotification(title, body, null, {
          actorName: 'Système',
          allowSelf: true,
          targetView: 'my-tasks',
          linkLabel: MY_TASKS_LINK
        });
        emitBrowserNotification(title, body, `due:${day}`);
        // Les repères des jours passés, et ceux de l'ancien rappel par tâche, ne servent plus.
        dueReminderMemory = Object.fromEntries(Object.entries(dueReminderMemory).filter(([, sentOn]) => sentOn === day));
        dueReminderMemory[userId] = day;
        saveReminderMemory();
      } catch (error) {
        console.warn('Due reminder check failed:', error);
      } finally {
        dueReminderBusy = false;
      }
    }

    function startDueReminders() {
      if (dueReminderInterval) return;
      runDueReminderCheck();
      dueReminderInterval = setInterval(() => {
        runDueReminderCheck();
      }, 60000);
    }

    function stopDueReminders() {
      if (!dueReminderInterval) return;
      clearInterval(dueReminderInterval);
      dueReminderInterval = null;
    }

    function loadBackupReminderLastTs() {
      const raw = localStorage.getItem('taskmda_backup_reminder_last_ts');
      const ts = Number(raw || 0);
      return Number.isFinite(ts) ? ts : 0;
    }

    function markBackupReminderShown() {
      localStorage.setItem('taskmda_backup_reminder_last_ts', String(Date.now()));
    }

    function shouldShowBackupReminder(cooldownMs = 36 * 60 * 60 * 1000) {
      const lastTs = loadBackupReminderLastTs();
      if (!lastTs) return true;
      return (Date.now() - lastTs) >= cooldownMs;
    }

    async function hasBackupWorthyData() {
      const [projects, globalTasks, globalDocs, globalCalendarItems] = await Promise.all([
        getAllProjects(),
        getAllDecrypted('globalTasks', 'id'),
        getAllDecrypted('globalDocs', 'id'),
        getAllDecrypted('globalCalendarItems', 'id')
      ]);
      return (projects?.length || 0) > 0
        || (globalTasks?.length || 0) > 0
        || (globalDocs?.length || 0) > 0
        || (globalCalendarItems?.length || 0) > 0;
    }

    async function runBackupReminderCheck() {
      try {
        if (autoBackupRuntime?.isEnabled()) return;
        if (!shouldShowBackupReminder()) return;
        if (Math.random() > 0.33) return;
        if (!(await hasBackupWorthyData())) return;
        const body = 'Activez la sauvegarde automatique dans les Réglages, ou exportez une copie complète, pour limiter le risque de perte en cas de suppression des données de site (IndexedDB incluse).';
        showToast('Sauvegarde conseillée : voir Réglages › Mot de passe et sauvegarde');
        addNotification('Sauvegarde conseillée', body, null, {
          actorName: 'Système',
          allowSelf: true,
          targetView: 'profile',
          linkLabel: 'Ouvrir la sauvegarde'
        });
        markBackupReminderShown();
      } catch (error) {
        console.warn('Backup reminder check failed:', error);
      }
    }

    function startBackupReminders() {
      autoBackupRuntime?.start();
      if (backupReminderInterval) return;
      setTimeout(() => {
        runBackupReminderCheck();
      }, 45000);
      backupReminderInterval = setInterval(() => {
        runBackupReminderCheck();
      }, 20 * 60 * 1000);
    }

    function stopBackupReminders() {
      autoBackupRuntime?.stop();
      if (!backupReminderInterval) return;
      clearInterval(backupReminderInterval);
      backupReminderInterval = null;
    }

    function normalizeTaskAutoArchiveMonths(value) {
      return coreNormalizeTaskAutoArchiveMonths(value, {
        min: TASK_AUTO_ARCHIVE_MIN_MONTHS,
        max: TASK_AUTO_ARCHIVE_MAX_MONTHS,
        fallback: TASK_AUTO_ARCHIVE_DEFAULT_MONTHS
      });
    }

    function normalizeTaskAutoArchiveSettings(rawValue) {
      return coreNormalizeTaskAutoArchiveSettings(rawValue, {
        min: TASK_AUTO_ARCHIVE_MIN_MONTHS,
        max: TASK_AUTO_ARCHIVE_MAX_MONTHS,
        fallback: TASK_AUTO_ARCHIVE_DEFAULT_MONTHS
      });
    }

    async function getTaskAutoArchiveSettings() {
      try {
        const row = await getDecrypted('appSettings', TASK_AUTO_ARCHIVE_SETTINGS_KEY, 'key');
        return normalizeTaskAutoArchiveSettings(row?.value);
      } catch (_) {
        return normalizeTaskAutoArchiveSettings({});
      }
    }

    async function getTaskAutoArchiveMonths() {
      return normalizeTaskAutoArchiveMonths(await readTeamSetting('team:archive'));
    }

    async function saveTaskAutoArchiveMonths(months) {
      if (!await saveTeamSetting('team:archive', months)) return false;
      await runAutoArchiveCompletedTasks({ force: true, silent: true });
      return true;
    }

    async function setTaskAutoArchiveLastRunAt(timestamp) {
      const current = await getTaskAutoArchiveSettings();
      await putEncrypted('appSettings', {
        key: TASK_AUTO_ARCHIVE_SETTINGS_KEY,
        value: {
          months: current.months,
          lastRunAt: Number(timestamp || 0) || 0
        },
        updatedAt: Date.now()
      }, 'key');
    }

    async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 18000) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetch(url, {
          ...options,
          signal: controller.signal,
          headers: {
            Accept: 'application/json',
            ...(options.headers || {})
          }
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        return await response.json();
      } finally {
        clearTimeout(timer);
      }
    }

    function buildViaAnnuairePublicApiUrl(params = {}) {
      const search = new URLSearchParams();
      search.set('limit', String(Math.max(1, Number(params.limit || VIA_ANNUAIRE_PUBLIC_PAGE_SIZE))));
      search.set('offset', String(Math.max(0, Number(params.offset || 0))));
      search.set('order_by', String(params.orderBy || 'rs'));
      search.set('select', String(params.select || 'nofinesset,rs,com_name,dep_code,dep_name,address,telephone,libmft,libcategetab,categetab,libsph'));
      if (params.where) search.set('where', String(params.where));
      if (params.groupBy) search.set('group_by', String(params.groupBy));
      return `${VIA_ANNUAIRE_PUBLIC_API_ENDPOINT}?${search.toString()}`;
    }

    async function fetchViaAnnuairePublicApiRecords(params = {}, timeoutMs = 22000) {
      const url = buildViaAnnuairePublicApiUrl(params);
      return await fetchJsonWithTimeout(url, { method: 'GET' }, timeoutMs);
    }

    function normalizeViaAnnuaireLiveDomain(value) {
      return coreNormalizeViaAnnuaireLiveDomain(value);
    }

    function normalizeViaAnnuaireDepartmentCode(value) {
      return coreNormalizeViaAnnuaireDepartmentCode(value);
    }

    function normalizeViaAnnuaireLiveSortKey(value) {
      return coreNormalizeViaAnnuaireLiveSortKey(value);
    }

    function buildViaAnnuaireLiveResultRef(item) {
      return coreBuildViaAnnuaireLiveResultRef(item);
    }

    function sortViaAnnuaireLiveResults(rows, sortKey) {
      return coreSortViaAnnuaireLiveResults(rows, sortKey);
    }

    function buildViaAnnuairePublicFicheUrl(item, domain) {
      return coreBuildViaAnnuairePublicFicheUrl(item, domain);
    }

    function extractViaAnnuaireRorEmailFromOrganization(org) {
      return coreExtractViaAnnuaireRorEmailFromOrganization(org);
    }

    function extractViaAnnuaireRorEmailFromPayload(payload) {
      return coreExtractViaAnnuaireRorEmailFromPayload(payload);
    }

    function extractViaAnnuaireRorOrganizationFromPayload(payload) {
      return coreExtractViaAnnuaireRorOrganizationFromPayload(payload);
    }

    function extractViaAnnuaireRorTelecomValue(org, system) {
      return coreExtractViaAnnuaireRorTelecomValue(org, system);
    }

    function normalizeViaAnnuaireComparableText(value) {
      return coreNormalizeViaAnnuaireComparableText(value);
    }

    function normalizeViaAnnuaireComparablePhone(value) {
      return coreNormalizeViaAnnuaireComparablePhone(value);
    }

    function normalizeViaAnnuaireComparableEmail(value) {
      return coreNormalizeViaAnnuaireComparableEmail(value);
    }

    function tokenizeViaAnnuaireComparableText(value) {
      return coreTokenizeViaAnnuaireComparableText(value);
    }

    function computeViaAnnuaireTokenOverlap(leftTokens = [], rightTokens = []) {
      return coreComputeViaAnnuaireTokenOverlap(leftTokens, rightTokens);
    }

    function buildViaAnnuaireRecommendedAddress(localAddress, remoteAddress) {
      return coreBuildViaAnnuaireRecommendedAddress(localAddress, remoteAddress);
    }

    function computeViaAnnuaireDiceSimilarity(left, right) {
      return coreComputeViaAnnuaireDiceSimilarity(left, right);
    }

    function extractViaAnnuaireRorOrganizationAddress(org) {
      return coreExtractViaAnnuaireRorOrganizationAddress(org);
    }

    function normalizeViaAnnuaireRorEndpoint(value) {
      return coreNormalizeViaAnnuaireRorEndpoint(value);
    }

    function normalizeViaAnnuaireRorSettings(rawValue) {
      return coreNormalizeViaAnnuaireRorSettings(rawValue);
    }

    function getViaAnnuaireAuditBadgeMeta(status) {
      const meta = coreGetViaAnnuaireAuditBadgeMeta(status);
      if (String(meta?.label || '') === 'Different') {
        return { ...meta, label: 'Différent' };
      }
      return meta;
    }

    function computeViaAnnuaireAuditBreakdown(audit) {
      return coreComputeViaAnnuaireAuditBreakdown(audit);
    }

    function normalizeViaAnnuaireTextForMatch(value) {
      return coreNormalizeViaAnnuaireTextForMatch(value);
    }

    function matchesViaAnnuaireAnyToken(haystack, tokens = []) {
      return coreMatchesViaAnnuaireAnyToken(haystack, tokens);
    }

    function isViaAnnuaireDomainMatch(item, domain) {
      return coreIsViaAnnuaireDomainMatch(item, domain);
    }

    function getTaskCompletionTimestamp(task) {
      if (!task) return 0;
      const candidates = [
        Number(task.completedAt || 0),
        Number(task.statusChangedAt || 0),
        Number(task.updatedAt || 0),
        Number(task.createdAt || 0)
      ];
      const found = candidates.find((ts) => Number.isFinite(ts) && ts > 0);
      return found || 0;
    }

    function shouldAutoArchiveCompletedTask(task, cutoffTs) {
      if (!task || task.archivedAt) return false;
      if (normalizeTaskStatusValue(task.status) !== 'termine') return false;
      const completedTs = getTaskCompletionTimestamp(task);
      return completedTs > 0 && completedTs <= cutoffTs;
    }

    function buildTaskAutoArchiveCutoffTs(months, nowTs = Date.now()) {
      const cutoffDate = new Date(nowTs);
      cutoffDate.setHours(0, 0, 0, 0);
      cutoffDate.setMonth(cutoffDate.getMonth() - Math.max(1, months));
      return cutoffDate.getTime();
    }

    async function runAutoArchiveCompletedTasks(options = {}) {
      const force = !!options.force;
      const silent = options.silent !== false;
      const nowTs = Date.now();
      if (taskAutoArchiveBusy) return { skipped: 'busy', archived: 0 };
      if (!force && (nowTs - taskAutoArchiveLastRunAt) < TASK_AUTO_ARCHIVE_THROTTLE_MS) {
        return { skipped: 'throttled', archived: 0 };
      }
      taskAutoArchiveBusy = true;
      try {
        const months = await getTaskAutoArchiveMonths();
        const cutoffTs = buildTaskAutoArchiveCutoffTs(months, nowTs);
        let archivedStandalone = 0;
        let archivedProjectTasks = 0;

        const standaloneTasks = await getAllDecrypted('globalTasks', 'id');
        for (const task of (standaloneTasks || [])) {
          if (!shouldAutoArchiveCompletedTask(task, cutoffTs)) continue;
          await nexusApi.tasks.archive({ id: task.id }, { system: true, completedAt: getTaskCompletionTimestamp(task) });
          archivedStandalone += 1;
        }

        const projectStates = await getAllProjectStates();
        for (const state of (projectStates || [])) {
          const projectId = String(state?.project?.projectId || '').trim();
          if (!projectId) continue;
          if (getProjectArchiveDate(state.project) || state.project.deletedAt) continue;
          for (const task of (state?.tasks || [])) {
            if (!shouldAutoArchiveCompletedTask(task, cutoffTs)) continue;
            const archived = await nexusApi.tasks.archive(
              { projectId, taskId: task.taskId },
              { system: true, silent: true, completedAt: getTaskCompletionTimestamp(task) }
            );
            if (archived.ok) archivedProjectTasks += 1;
          }
        }

        const archivedTotal = archivedStandalone + archivedProjectTasks;
        taskAutoArchiveLastRunAt = Date.now();
        await setTaskAutoArchiveLastRunAt(taskAutoArchiveLastRunAt);

        if (archivedTotal > 0) {
          if (!silent) {
            showToast(`Archivage auto: ${archivedTotal} tâche(s) terminée(s) archivées`);
          }
          await refreshHome();
          if (isGlobalTasksViewActive()) {
            await renderGlobalTasks();
          }
          if (workspaceMode === 'project' && currentProjectId) {
            await showProjectDetail(currentProjectId);
          }
        }
        return {
          archived: archivedTotal,
          archivedStandalone,
          archivedProjectTasks,
          months,
          lastRunAt: taskAutoArchiveLastRunAt
        };
      } catch (error) {
        console.warn('Automatic task archiving failed:', error);
        return { skipped: 'error', archived: 0 };
      } finally {
        taskAutoArchiveBusy = false;
      }
    }

    function startTaskAutoArchiveScheduler() {
      if (taskAutoArchiveInterval) return;
      void runAutoArchiveCompletedTasks({ silent: true });
      taskAutoArchiveInterval = setInterval(() => {
        void runAutoArchiveCompletedTasks({ silent: true });
      }, 20 * 60 * 1000);
    }

    function stopTaskAutoArchiveScheduler() {
      if (!taskAutoArchiveInterval) return;
      clearInterval(taskAutoArchiveInterval);
      taskAutoArchiveInterval = null;
    }

    function showToast(message, duration = 3000) {
      if (window.TaskMDAUI?.showToast) {
        window.TaskMDAUI.showToast(message, duration);
        return;
      }
      const toast = document.getElementById('toast');
      if (!toast) return;
      toast.textContent = message;
      toast.classList.remove('hidden');
      setTimeout(() => {
        toast.classList.add('hidden');
      }, duration);
    }

    async function notifyNewEvent(projectId, event = null) {
      await refreshHome();

      // Si on est dans la vue détaillée de ce projet, la rafraîchir
      if (currentProjectId === projectId) {
        await showProjectDetail(projectId);
      } else if (isProjectsListViewActive()) {
        await renderProjects();
        applyLiveSearchFilter();
      } else if (isGlobalTasksViewActive()) {
        await renderGlobalTasks();
      }
    }

    let otherTabRefreshTimer = null;

    /** Une modification faite dans un autre onglet : compteurs et vue Tâches à jour, en une fois pour une rafale. */
    function refreshAfterOtherTabChange() {
      clearTimeout(otherTabRefreshTimer);
      otherTabRefreshTimer = setTimeout(async () => {
        if (!window.TaskMDACrypto?.isUnlocked?.() || !dbInstance) return;
        if (isGlobalTasksViewActive()) await renderGlobalTasks();
        if (isGlobalNotesViewActive()) await renderGlobalNotes();
        if (isGlobalDocsViewActive()) await renderGlobalDocs();
        if (isGlobalMessagesViewActive()) await renderGlobalMessages();
        if (isGlobalViewActive('rgpd')) await listsRuntime.render('rgpd');
        await sideSheet.refresh();
        refreshRgpdCards();
        renderCalendarView();
      }, 200);
    }

    function isHomeVisible() {
      return !document.getElementById('home').classList.contains('hidden');
    }

    function getDashboardNewsTypeMeta(post) {
      if (post?.isAuto && post?.autoKind === 'project-created') return { label: 'Projet', icon: 'folder' };
      if (post?.isAuto && post?.autoKind === 'task-created') return { label: 'Tâche', icon: 'assignment_add' };
      if ((post?.mentions || []).length > 0) return { label: 'Mention', icon: 'alternate_email' };
      if ((post?.refs || []).length > 0) return { label: 'Référence', icon: 'link' };
      return { label: 'Information', icon: 'campaign' };
    }

    function isAutoGlobalFeedPost(post) {
      return Boolean(post?.isAuto || post?.sourceEventId);
    }

    function isManualUserWrittenGlobalFeedPost(post) {
      if (!post || post.deletedAt) return false;
      if (isAutoGlobalFeedPost(post)) return false;
      const content = stripMentionMarkupForDashboard(getProjectDescriptionPlainText(post.content || ''));
      const title = String(post.title || '').trim();
      return content.length > 0 || title.length > 0;
    }

    function getDashboardMajorNewsItems(posts, limit = 4) {
      const source = Array.isArray(posts) ? posts : [];
      return source
        .filter((post) => post && !post.deletedAt)
        .filter((post) => {
          const content = String(post.content || '').trim();
          return Boolean(post.isAuto)
            || (Array.isArray(post.mentions) && post.mentions.length > 0)
            || (Array.isArray(post.refs) && post.refs.length > 0)
            || content.length >= 45;
        })
        .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
        .slice(0, Math.max(1, limit));
    }

    function stripMentionMarkupForDashboard(value) {
      const text = String(value || '');
      return text
        .replace(/@\[(.*?)\]/g, (_, name) => String(name || '').trim())
        .replace(/@([a-z0-9][a-z0-9._-]{1,63})/gi, '$1')
        .replace(/\s{2,}/g, ' ')
        .trim();
    }

    function countLikelyMojibakeMarkers(value) {
      const text = String(value || '');
      const matches = text.match(/Ã.|Â.|â./g);
      return Array.isArray(matches) ? matches.length : 0;
    }

    function repairLikelyMojibakeText(value) {
      const raw = String(value || '');
      if (!raw) return '';
      if (countLikelyMojibakeMarkers(raw) === 0) return raw;
      try {
        const bytes = new Uint8Array(raw.length);
        for (let index = 0; index < raw.length; index += 1) {
          bytes[index] = raw.charCodeAt(index) & 0xff;
        }
        const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
        if (!decoded || decoded.includes('\uFFFD')) return raw;
        const rawNoise = countLikelyMojibakeMarkers(raw);
        const fixedNoise = countLikelyMojibakeMarkers(decoded);
        return fixedNoise < rawNoise ? decoded : raw;
      } catch (_) {
        return raw;
      }
    }

    function shouldRenderDashboardHeroFullContent(plainText, htmlContent, hasImage = false) {
      const plain = String(plainText || '').trim();
      const html = String(htmlContent || '').trim();
      if (!plain) return false;
      const lineCount = plain.split(/\r?\n/).filter((line) => String(line || '').trim()).length;
      const plainLength = plain.length;
      const htmlLength = html.length;
      const baseMaxChars = 520;
      // Seuil court: on affiche tout le contenu riche de la Une sans troncature.
      // Si une image est présente, on reste un peu plus strict pour éviter une carte trop lourde.
      const maxPlain = hasImage ? Math.max(80, Math.round(baseMaxChars * 0.5)) : baseMaxChars;
      const maxLines = hasImage ? 7 : 12;
      const maxHtml = hasImage ? 2200 : 4200;
      return plainLength <= maxPlain && lineCount <= maxLines && htmlLength <= maxHtml;
    }

    function extractFirstImageSrcFromHtml(html) {
      if (!html) return null;
      try {
        const div = coreUtils.parseHtmlInert(html);
        const img = div.querySelector('img');
        return img ? img.src : null;
      } catch (e) {
        return null;
      }
    }

    function buildDashboardHeroBannerHtml(sourceHtml, preferredTitle = '', fallbackText = '') {
      const preferred = String(preferredTitle || '').trim();
      if (preferred) {
        return `<div class="dashboard-news-hero-rich-stack"><h2>${escapeHtml(preferred)}</h2></div>`;
      }
      const fallback = `<p>${escapeHtml(String(fallbackText || '').trim() || 'Mise à jour')}</p>`;
      try {
        const root = coreUtils.parseHtmlInert(sourceHtml || '');
        root.querySelectorAll('img,video,iframe,table,pre,code,.feed-digest-block,.feed-attachment-chip').forEach((el) => el.remove());
        const allowedInline = new Set(['strong', 'b', 'em', 'i', 'u', 's', 'span', 'br', 'a']);
        const firstHeading = root.querySelector('h1, h2, h3');
        if (!firstHeading) return fallback;

        const clone = coreUtils.parseHtmlInert(firstHeading.innerHTML || '');
        clone.querySelectorAll('*').forEach((el) => {
          const tag = String(el.tagName || '').toLowerCase();
          if (!allowedInline.has(tag)) {
            el.replaceWith(document.createTextNode(String(el.textContent || '')));
            return;
          }
          if (tag === 'a') {
            const href = String(el.getAttribute('href') || '').trim();
            if (!/^https?:\/\//i.test(href) && !/^mailto:/i.test(href) && href !== '#') {
              el.removeAttribute('href');
            } else {
              el.setAttribute('target', '_blank');
              el.setAttribute('rel', 'noopener noreferrer');
            }
          }
          Array.from(el.attributes || []).forEach((attr) => {
            if (attr.name !== 'href' && attr.name !== 'target' && attr.name !== 'rel') {
              el.removeAttribute(attr.name);
            }
          });
        });
        const cleanHtml = String(clone.innerHTML || '').trim();
        if (!cleanHtml) return fallback;
        const tag = String(firstHeading.tagName || 'h2').toLowerCase();
        return `<div class="dashboard-news-hero-rich-stack"><${tag}>${cleanHtml}</${tag}></div>`;
      } catch (_) {
        return fallback;
      }
    }

    function buildDashboardSubtitleHtml(sourceHtml, fallbackText = '') {
      const fallbackLines = String(fallbackText || '')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      const fallback = fallbackLines.length
        ? `<p>${fallbackLines.map((line) => escapeHtml(line)).join('<br>')}</p>`
        : '';
      try {
        const root = coreUtils.parseHtmlInert(sourceHtml || '');
        root.querySelectorAll('img,video,iframe,table,pre,code,.feed-digest-block,.feed-attachment-chip').forEach((el) => el.remove());
        const firstHeading = root.querySelector('h1, h2, h3');
        if (firstHeading) firstHeading.remove();
        const allowedInline = new Set(['strong', 'b', 'em', 'i', 'u', 's', 'span', 'br', 'a']);
        const blockSelector = 'p, blockquote, ul, ol, li';
        const blocks = Array.from(root.querySelectorAll(blockSelector));
        const picked = [];
        let budget = 0;
        const maxBlocks = 6;
        const maxChars = 1500;
        for (let i = 0; i < blocks.length; i += 1) {
          if (picked.length >= maxBlocks || budget >= maxChars) break;
          const block = blocks[i];
          const text = String(block.textContent || '').replace(/\s+/g, ' ').trim();
          if (!text) continue;
          const clone = coreUtils.parseHtmlInert(block.innerHTML || '');
          clone.querySelectorAll('*').forEach((el) => {
            const tag = String(el.tagName || '').toLowerCase();
            if (!allowedInline.has(tag)) {
              el.replaceWith(document.createTextNode(String(el.textContent || '')));
              return;
            }
            if (tag === 'a') {
              const href = String(el.getAttribute('href') || '').trim();
              if (!/^https?:\/\//i.test(href) && !/^mailto:/i.test(href) && href !== '#') {
                el.removeAttribute('href');
              } else {
                el.setAttribute('target', '_blank');
                el.setAttribute('rel', 'noopener noreferrer');
              }
            }
            Array.from(el.attributes || []).forEach((attr) => {
              if (attr.name !== 'href' && attr.name !== 'target' && attr.name !== 'rel') {
                el.removeAttribute(attr.name);
              }
            });
          });
          const cleanHtml = String(clone.innerHTML || '').trim();
          if (!cleanHtml) continue;
          const tag = String(block.tagName || 'p').toLowerCase();
          picked.push(`<${tag}>${cleanHtml}</${tag}>`);
          budget += text.length;
        }
        if (!picked.length) return fallback;
        return `<div class="dashboard-news-sub-rich-stack">${picked.join('')}</div>`;
      } catch (_) {
        return fallback;
      }
    }

    const FEED_SUMMARY_MAX_WORDS = 300;

    function computeGlobalFeedPostAutoSummary(post) {
      const text = getProjectDescriptionPlainText(post?.content || '').replace(/\s+/g, ' ').trim();
      const words = text.split(' ');
      return words.length <= FEED_SUMMARY_MAX_WORDS ? text : `${words.slice(0, FEED_SUMMARY_MAX_WORDS).join(' ')}...`;
    }

    async function renderDashboardNews(visiblePosts = null) {
      const panel = document.getElementById('dashboard-news');
      const list = document.getElementById('dashboard-news-list');
      if (!panel || !list) return;

      const posts = await (visiblePosts || nexusApi.posts.list());
      const majorItems = getDashboardMajorNewsItems(posts, 8);
      const latestManualPost = (Array.isArray(posts) ? posts : [])
        .filter((post) => isManualUserWrittenGlobalFeedPost(post))
        .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))[0] || null;
      const showHero = Boolean(latestManualPost);
      const items = showHero
        ? [latestManualPost, ...majorItems.filter((post) => String(post?.postId || '') !== String(latestManualPost?.postId || ''))].slice(0, 4)
        : majorItems.filter((post) => isAutoGlobalFeedPost(post)).slice(0, 4);
      let mentionCatalog = globalFeedMentionCatalogCache;
      if (!mentionCatalog) {
        mentionCatalog = await buildGlobalMentionCatalog();
        globalFeedMentionCatalogCache = mentionCatalog;
      }
      if (!items.length) {
        panel.classList.add('hidden');
        return;
      }

      list.innerHTML = items.map((post, index) => {
        const isHero = showHero && index === 0;
        const postId = String(post.postId || '').trim();
        const rawRefs = Array.isArray(post.refs) ? post.refs : [];
        const calendarInfoRefTitle = (() => {
          const ref = rawRefs.find((item) => String(item?.type || '').trim() === 'calendar-info');
          if (!ref) return '';
          const label = repairLikelyMojibakeText(String(ref.label || '').trim());
          // Format attendu: "Titre info • période"; on conserve la partie titre.
          return String(label.split('•')[0] || '').trim();
        })();
        const directRefs = (() => {
          const seen = new Set();
          return rawRefs
            .filter((ref) => {
              const type = String(ref?.type || '').trim();
              return type === 'project' || type === 'task';
            })
            .map((ref) => {
              const type = String(ref?.type || '').trim();
              const id = String(ref?.id || '').trim();
              const label = String(ref?.label || '').trim() || (type === 'project' ? 'Projet' : 'Tâche');
              return { type, id, label };
            })
            .filter((ref) => ref.id)
            .filter((ref) => {
              const key = `${ref.type}:${ref.id}`;
              if (seen.has(key)) return false;
              seen.add(key);
              return true;
            })
            .slice(0, 3);
        })();
        const richContentHtml = renderGlobalFeedContentHtml(post.content || '', mentionCatalog);
        const plainText = getProjectDescriptionPlainText(post.content || '');
        const content = stripMentionMarkupForDashboard(repairLikelyMojibakeText(plainText));
        let [headlineRaw, ...subtitleRaws] = content.split('\n');
        const headline = stripMentionMarkupForDashboard(repairLikelyMojibakeText(headlineRaw || '')) || 'Mise à jour';
        const normalizeDashboardNewsCardTitle = (value) => String(value || '')
          .replace(/^\s*(nouveau\s+projet\s+cr[ée]é\s*:\s*)/i, '')
          .replace(/^\s*(nouvelle\s+t[âa]che\s+cr[ée]ée\s*:\s*)/i, '')
          // Défensif: si "Projet:" est collé au titre, forcer le retour ligne attendu.
          .replace(/\s*Projet\s*:\s*/i, '\nProjet: ')
          .trim();
        const postTitle = normalizeDashboardNewsCardTitle(repairLikelyMojibakeText(String(post?.title || '').trim()));
        const cardTitle = postTitle
          || normalizeDashboardNewsCardTitle(calendarInfoRefTitle)
          || normalizeDashboardNewsCardTitle(headline)
          || 'Mise à jour';
        
        let subtitleSrc = subtitleRaws.join('\n').trim();
        if (!subtitleSrc) {
          subtitleSrc = (post.refs || []).map((ref) => ref?.label).filter(Boolean).slice(0, 2).join(' • ');
        }
        const summaryForDashboard = isFeedSummaryAutoEnabled()
          ? stripMentionMarkupForDashboard(computeGlobalFeedPostAutoSummary(post))
          : '';
        const subtitle = summaryForDashboard || stripMentionMarkupForDashboard(subtitleSrc);
        const subtitleHtml = buildDashboardSubtitleHtml(post.content || '', subtitle);
        const subtitleVisible = String(getProjectDescriptionPlainText(subtitleHtml) || '').trim();
        
        const imgSrc = extractFirstImageSrcFromHtml(post.content);
        const useFullHeroContent = isHero && shouldRenderDashboardHeroFullContent(plainText, richContentHtml, !!imgSrc);
        let imgHtml = '';
        if (imgSrc) {
          // Si limage est un base64 très long, il fonctionnera comme nimporte quelle URL
          imgHtml = `<img src="${escapeHtml(imgSrc)}" class="dashboard-news-image" alt="" loading="lazy">`;
        } else if (isHero && !useFullHeroContent) {
          // Visuel par défaut pour la Une quand il n'y a pas d'image
          const heroBannerHtml = buildDashboardHeroBannerHtml(post.content || '', postTitle, headline || 'Mise à jour');
          imgHtml = `
            <div class="dashboard-news-hero-default">
              <div class="dashboard-news-hero-title dashboard-news-hero-title-rich">${heroBannerHtml}</div>
            </div>
          `;
        }

        const typeMeta = getDashboardNewsTypeMeta(post);
        const ts = Number(post.createdAt || Date.now());
        const timeText = new Date(ts).toLocaleString('fr-FR', {
          day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'
        });
        
        const heroClass = isHero ? 'dashboard-news-item-hero' : '';
        const hasDefaultHero = isHero && !imgSrc && !useFullHeroContent;  // Visuel par défaut utilisé
        const refsHtml = directRefs.length > 0
          ? `<div class="dashboard-news-refs">${directRefs.map((ref) => `
              <button
                type="button"
                class="dashboard-news-ref-btn"
                data-dashboard-news-ref-type="${escapeHtml(ref.type)}"
                data-dashboard-news-ref-id="${escapeHtml(ref.id)}"
                title="Ouvrir ${escapeHtml(ref.label)}"
              >${escapeHtml(ref.label)}</button>
            `).join('')}</div>`
          : '';

        const clickableClass = postId ? ' dashboard-news-item-clickable' : '';
        const interactiveAttrs = postId
          ? ` role="button" tabindex="0" data-dashboard-news-post-id="${escapeHtml(postId)}" aria-label="Ouvrir cette information dans le fil"`
          : '';

        return `
          <article class="dashboard-news-item ${heroClass}${clickableClass}"${interactiveAttrs}>
            <div class="dashboard-news-item-top">
              <span class="dashboard-news-type">
                <span class="material-symbols-outlined">${escapeHtml(typeMeta.icon)}</span>
                ${escapeHtml(typeMeta.label)}
              </span>
            </div>
            ${imgHtml}
            <div class="dashboard-news-item-main">
              ${useFullHeroContent
                ? `<div class="dashboard-news-text">${escapeHtml(cardTitle)}</div>
                   <div class="dashboard-news-rich feed-item-body">${richContentHtml}</div>`
                : `${!hasDefaultHero ? `<div class="dashboard-news-text">${escapeHtml(cardTitle)}</div>` : ''}
                   ${subtitleVisible ? `<div class="dashboard-news-sub dashboard-news-sub-rich">${subtitleHtml}</div>` : ''}`
              }
              ${refsHtml}
            </div>
            <time class="dashboard-news-time">${escapeHtml(timeText)}</time>
          </article>
        `;
      }).join('');
      panel.classList.remove('hidden');
    }

    const PROJECT_PRIORITY_LABELS = {
      critique: 'Critique',
      haute: 'Haute',
      normale: 'Normale',
      basse: 'Basse'
    };
    function normalizeProjectPriority(value) {
      return coreNormalizeProjectPriority(value);
    }

    function getProjectPriorityLabel(value) {
      return coreGetProjectPriorityLabel(value, PROJECT_PRIORITY_LABELS);
    }

    function getProjectDeadlineSortTimestamp(project = {}) {
      const normalized = normalizeTaskOrProjectDeadline(project, project?.deadlineAt || '');
      const dueKey = normalizeCalendarYmd(normalized.dueDate || normalized.date || '');
      if (!dueKey) return Number.POSITIVE_INFINITY;
      const dueDate = parseYmdLocalToDate(dueKey);
      return dueDate ? dueDate.getTime() : Number.POSITIVE_INFINITY;
    }

    // Projet épinglé en tête de l'accueil (personnel: store `appSettings`, inclus dans l'export JSON).
    const HOME_PINNED_PROJECT_SETTING_KEY = 'homePinnedProject';
    let homePinnedProjectId = '';

    async function loadHomePinnedProjectId() {
      const row = await getDecrypted('appSettings', HOME_PINNED_PROJECT_SETTING_KEY, 'key');
      homePinnedProjectId = String(row?.projectId || '').trim();
      return homePinnedProjectId;
    }

    function orderProjectsWithPinnedFirst(projects, pinnedProjectId) {
      const list = Array.isArray(projects) ? projects : [];
      const index = pinnedProjectId ? list.findIndex((project) => project?.projectId === pinnedProjectId) : -1;
      if (index <= 0) return list;
      return [list[index], ...list.slice(0, index), ...list.slice(index + 1)];
    }

    function updateProjectPinHeaderButton(projectId) {
      const btn = document.getElementById('btn-pin-project');
      if (!btn) return;
      const isPinned = !!projectId && projectId === homePinnedProjectId;
      const label = isPinned ? "Désépingler de l'accueil" : "Épingler en tête de l'accueil";
      btn.setAttribute('aria-pressed', isPinned ? 'true' : 'false');
      btn.setAttribute('aria-label', label);
      btn.title = label;
    }

    async function toggleHomePinnedProject(projectId) {
      const id = String(projectId || '').trim();
      if (!id) return;
      await loadHomePinnedProjectId();
      const next = homePinnedProjectId === id ? '' : id;
      await putEncrypted('appSettings', { key: HOME_PINNED_PROJECT_SETTING_KEY, projectId: next, updatedAt: Date.now() }, 'key');
      homePinnedProjectId = next;
      showToast(next ? "Projet épinglé en tête de l'accueil" : "Projet désépinglé de l'accueil");
      if (currentProjectId) updateProjectPinHeaderButton(currentProjectId);
      if (isProjectsListViewActive()) await renderProjects();
    }

    async function renderProjects() {
      if (isHomeVisible() || !window.TaskMDACrypto.isUnlocked()) return; // l'accueil a son propre affichage : refreshHome()
      await listsRuntime.render('projects');
    }

    let currentProjectId = null;
    let currentProjectState = null;
    let currentProjectEvents = [];
    let workspaceMode = 'dashboard'; // dashboard | project | global
    let globalWorkspaceView = 'tasks'; // tasks | workflow | calendar | docs | notes | messages | feed | rgpd | settings
    const isGlobalViewActive = (view) => workspaceMode === 'global' && globalWorkspaceView === view;
    function isGlobalFeedViewActive() {
      return workspaceMode === 'global' && globalWorkspaceView === 'feed';
    }
    function isGlobalNotesViewActive() {
      return workspaceMode === 'global' && globalWorkspaceView === 'notes';
    }
    function isGlobalDocsViewActive() {
      return workspaceMode === 'global' && globalWorkspaceView === 'docs';
    }
    function isGlobalTasksViewActive() {
      return workspaceMode === 'global' && globalWorkspaceView === 'tasks';
    }
    function isProjectsListViewActive() {
      return workspaceMode === 'dashboard' || (workspaceMode === 'project' && !currentProjectId);
    }
    // Avancement réel : part des tâches terminées. Un projet terminé est à 100 %, un projet sans tâche à 0 %.
    function getProjectProgressPercent(state, statusValue = 'en-cours') {
      if (statusValue === 'termine') return 100;
      const tasks = (state?.tasks || []).filter(task => !task.archivedAt);
      if (tasks.length === 0) return 0;
      return Math.round((tasks.filter(task => task.status === 'termine').length / tasks.length) * 100);
    }
    let workflowRuntime = null;
    let activeProjectView = 'overview';
    const PROJECT_TASK_VIEWS = ['kanban', 'list', 'cards', 'gantt', 'timeline'];
    const GLOBAL_TASK_VIEWS = ['kanban', 'list', 'cards', 'calendar'];
    const PROJECT_TASK_PRESENTATION_STORAGE_KEY = 'taskmda_project_task_presentation';
    const PROJECT_NOTE_DRAFT_STORAGE_KEY = 'taskmda_project_note_draft_v1';
    let editingMessageId = null;
    let editingMessageDraft = '';
    let projectMessageReplyTarget = null;
    let projectReactionPickerMessageId = '';
    let messageMarkdownDebounceTimer = null;
    let messageRenderedDraftHtml = '';
    let emojiPickerOpen = false;
    let projectMessageFilesPanelOpen = false;
    let messageFilters = { query: '', onlyMine: false };
    let globalNotesInlineDocsMigrationDone = false;
    let globalNotesViewMode = 'cards'; // cards | list
    let globalDocsViewMode = 'list'; // list | cards
    const NOTE_EDITOR = 'global-note-content-editor';
    let watchesNoteEditor = false;
    let globalSearchQuery = '';
    let headerSearchResults = [];
    let headerSearchActiveIndex = -1;
    let notifications = [];
    let notificationsOpen = false;
    let notifiedCollaboratorEventIds = new Set();
    let dueReminderInterval = null;
    let backupReminderInterval = null;
    let taskAutoArchiveInterval = null;
    let taskAutoArchiveBusy = false;
    let taskAutoArchiveLastRunAt = 0;
    let dueReminderBusy = false;
    let dueReminderMemory = {};
    let browserNotifPermissionChecked = false;
    let globalTasksViewMode = 'kanban'; // voir GLOBAL_TASK_VIEWS
    let globalCalendarViewMode = 'grid'; // grid | week | year | list
    let selectedProjectGroupId = null;
    let globalThemeCatalog = [];
    let globalGroupCatalog = [];
    // Catalogue commun des groupes : unités Workflow (référence partagée) puis groupes métier locaux restants.
    let groupCatalog = [];
    let globalSoftwareVersionCatalog = [];
    let globalGroupMemberRepairAttempted = false;
    let knownUsersCache = new Map();
    let projectsViewMode = localStorage.getItem('taskmda_projects_view') === 'list' ? 'list' : 'grid';
    const GLOBAL_MESSAGE_BROADCAST_TARGET = '__all__';
    const GLOBAL_MESSAGE_BROADCAST_USER_ID = '*';
    const GLOBAL_MESSAGE_GROUP_TARGET_PREFIX = '__group__:';
    const GLOBAL_MESSAGE_GROUP_CONVERSATION_PREFIX = 'group__';
    const GLOBAL_MESSAGE_GROUP_SELECTION_PREFIX = 'group:';
    const GLOBAL_MESSAGE_BROADCAST_LABEL = 'Canal général (tous les agents connus)';
    const MESSAGE_REACTION_EMOJIS = ['👍', '❤️', '😂', '🎉', '😮', '😢'];
    const PROFANITY_FILTER_MODE_STORAGE_KEY = 'taskmda_profanity_mode_v1';
    const PROFANITY_FILTER_DEFAULT_MODE = 'convert';
    const PROFANITY_FILTER_MODES = new Set(['off', 'remove', 'convert']);
    const TASK_AUTO_ARCHIVE_SETTINGS_KEY = 'taskAutoArchiveSettings';
    const VIA_ANNUAIRE_ROR_PREFILL_ONCE_KEY = 'taskmda_annuaire_ror_prefill_once_v1';
    const TASK_AUTO_ARCHIVE_DEFAULT_MONTHS = 1;
    const TASK_AUTO_ARCHIVE_MIN_MONTHS = 1;
    const TASK_AUTO_ARCHIVE_MAX_MONTHS = 36;
    const HARD_SYNC_GLOBAL_AUDIT_SETTINGS_KEY = 'identityHardSyncGlobalAudit';
    const HARD_SYNC_GLOBAL_AUDIT_MAX_ENTRIES = 120;
    const TASK_AUTO_ARCHIVE_THROTTLE_MS = 30 * 60 * 1000;
    // Mots entiers, accents compris : « con » ne touche ni « conçu », ni « conséquence ».
    const PROFANITY_RULES = [
      ['putain', 'zut'],
      ['merde', 'mince'],
      ['connard(?:e)?s?', 'personne malpolie'],
      ['connasse?s?', 'personne malpolie'],
      ['con(?:ne)?s?', 'personne'],
      ['encul(?:e|er|ee|ees|es|é|ée|ées|és)?', 'injure'],
      ['nique(?:r|e|es|z)?', 'abime'],
      ['p(?:e|é)d(?:e|é|eraste)?s?', 'insulte'],
      ['b[aâ]tard(?:e)?s?', 'personne malveillante'],
      ['salo(?:pe|p(?:e|es))s?', 'personne malveillante'],
      ['fdp', 'insulte'],
      ['fuck(?:ing|er|ed|s)?', 'darn'],
      ['shit(?:ty|s)?', 'mess'],
      ['bitch(?:es)?', 'person'],
      ['assholes?', 'person']
    ].map(([word, replacement]) => ({ regex: new RegExp(`(?<![\\p{L}\\p{N}_])(?:${word})(?![\\p{L}\\p{N}_])`, 'giu'), replacement }));
    const GLOBAL_MESSAGE_HIDDEN_GROUPS_STORAGE_KEY = 'taskmda_global_hidden_group_channels_v1';
    const GLOBAL_MESSAGE_HIDDEN_PEERS_STORAGE_KEY = 'taskmda_global_hidden_peer_conversations_v1';
    const GLOBAL_FEED_DIGEST_VIEW_STORAGE_KEY = 'taskmda_global_feed_digest_view_v1';
    const GLOBAL_NOTES_INLINE_DOCS_MIGRATION_KEY = 'taskmda_global_notes_inline_docs_migrated_v1';
    let knownWorkflowChangeIds = new Set();
    let globalFeedViewMode = 'all'; // all | manual | auto
    let globalFeedMentionCatalogCache = null;
    let globalFeedDigestViewMode = String(localStorage.getItem(GLOBAL_FEED_DIGEST_VIEW_STORAGE_KEY) || '').trim().toLowerCase() === 'full' ? 'full' : 'compact';
    const GLOBAL_MESSAGE_READ_STORAGE_KEY = 'taskmda_global_message_reads_v1';
    let globalMessageReadMap = loadGlobalMessageReadMap();
    let globalMessageHiddenGroupChannels = loadGlobalMessageHiddenGroupChannels();
    let globalMessageHiddenPeerConversations = loadGlobalMessageHiddenPeerConversations();
    let globalMessageClearedConversations = loadClearedConversations();
    const TASK_COMPLETION_FX_MAX_EVENT_AGE_MS = 12000;
    const TASK_COMPLETION_FX_QUEUE_TTL_MS = 16000;

    /** Notes hors projet que l'utilisateur a le droit de lire. */
    async function getStandaloneNotes() {
      return (await nexusApi.notes.list({ projects: false })).notes;
    }

    async function getStandaloneDocuments() {
      return (await nexusApi.documents.list({ projects: false })).documents;
    }
    const taskCompletionFxQueue = new Map();
    const VIA_ANNUAIRE_PUBLIC_API_ENDPOINT = 'https://data.opendatasoft.com/api/explore/v2.1/catalog/datasets/healthref-france-finess%40public/records';
    const VIA_ANNUAIRE_PUBLIC_PAGE_SIZE = 100;
    const VIA_ANNUAIRE_PUBLIC_MAX_SCAN = 2500;
    const VIA_ANNUAIRE_ROR_FHIR_ENDPOINTS = ['https://gateway.api.esante.gouv.fr/fhir/v2'];
    const VIA_ANNUAIRE_ROR_SETTINGS_KEY = 'viaAnnuaireRorSettings';
    const CARTOGRAPHY_IMPORTS_SETTINGS_KEY = 'cartographyImports';
    const CARTOGRAPHY_CONTACTS_SETTINGS_KEY = 'cartographyContacts';
    const VIA_ANNUAIRE_FALLBACK_DEPARTEMENTS = [
      { id: '61', nom: 'Orne (61)', region: 'NORMANDIE' }
    ];
    let currentProjectInlineCanEdit = false;
    const projectInlineDebounceTimers = new Map();
    const projectInlineFinalizeTimers = new Map();
    const projectInlineLastSavedValues = new Map();
    const chatEmojiPalette = [
      '\u{1F600}', '\u{1F604}', '\u{1F642}', '\u{1F609}', '\u{1F60A}', '\u{1F60D}', '\u{1F60E}', '\u{1F91D}',
      '\u{1F44D}', '\u{1F44F}', '\u{1F64C}', '\u{1F64F}', '\u{1F4A1}', '\u{2705}', '\u{26A0}\u{FE0F}', '\u{1F680}',
      '\u{1F4CC}', '\u{1F4C5}', '\u{1F4CE}', '\u{1F4DD}', '\u{1F4E3}', '\u{1F3AF}', '\u{1F525}', '\u{1F4AC}'
    ];
    let projectEditorEmojiPickerOpen = false;
    let projectEditorEmojiTarget = '';
    let projectEditorEmojiAnchorId = '';
    const projectDescriptionQuillEditors = new Map();
    let activeProjectEditorImage = null;
    let activeProjectEditorId = '';
    let projectImageResizeDragState = null;
    const extendedEmojiPalette = [
      ...chatEmojiPalette,
      '\u{1F972}', '\u{1F976}', '\u{1F92F}', '\u{1F913}', '\u{1F60C}', '\u{1F644}', '\u{1F914}', '\u{1F631}', '\u{1F92D}', '\u{1F92B}',
      '\u{1F47B}', '\u{1F916}', '\u{1F47E}', '\u{1F4A4}', '\u{1F9D1}\u{200D}\u{1F4BB}', '\u{1F9D1}\u{200D}\u{1F4BC}', '\u{1F468}\u{200D}\u{1F4BB}', '\u{1F469}\u{200D}\u{1F4BB}', '\u{1F52E}', '\u{1F3A8}',
      '\u{1F4B0}', '\u{1F4B3}', '\u{1F4B8}', '\u{1F3E2}', '\u{1F3DB}\u{FE0F}', '\u{1F3E5}', '\u{1F3EB}', '\u{1F3E6}', '\u{1F4E6}', '\u{1F69A}',
      '\u{1F9FE}', '\u{1F5C3}\u{FE0F}', '\u{1F5C4}\u{FE0F}', '\u{1F4DC}', '\u{1F4C3}', '\u{1F9FE}', '\u{1F4F0}', '\u{1F3F7}\u{FE0F}', '\u{1F4A2}', '\u{1F53D}'
    ];

    function escapeHtml(value) {
      return coreEscapeHtml(value);
    }

    /** Argument texte sûr d'un gestionnaire en ligne (voir `TaskMDACoreUtils.jsArg`). */
    function jsArg(value) {
      return coreUtils.jsArg(value);
    }

    function getProfanityFilterMode() {
      const raw = String(localStorage.getItem(PROFANITY_FILTER_MODE_STORAGE_KEY) || '').trim().toLowerCase();
      return PROFANITY_FILTER_MODES.has(raw) ? raw : PROFANITY_FILTER_DEFAULT_MODE;
    }

    function applyProfanityAction(match, replacement, mode) {
      if (!match) return '';
      if (mode === 'remove') return '';
      return replacement;
    }

    function applyProfanityFilterToText(value, modeOverride = '', options = {}) {
      const mode = String(modeOverride || getProfanityFilterMode()).trim().toLowerCase();
      const preserveSpacing = options?.preserveSpacing === true;
      const text = String(value || '');
      let output = text;
      if (!output || mode === 'off') return output;
      PROFANITY_RULES.forEach((rule) => {
        output = output.replace(rule.regex, (match) => applyProfanityAction(match, rule.replacement, mode));
      });
      if (preserveSpacing) return output;
      // Un mot retiré laisse un vide ; le reste du texte garde ses espaces, dont celles avant « ? » et « ! ».
      if (mode === 'remove' && output !== text) output = output.replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+([,.])/g, '$1');
      return output.trim();
    }

    function applyProfanityFilterToHtml(htmlInput, modeOverride = '') {
      const rawHtml = String(htmlInput || '');
      if (!rawHtml) return '';
      const mode = String(modeOverride || getProfanityFilterMode()).trim().toLowerCase();
      if (mode === 'off') return rawHtml;
      const doc = new DOMParser().parseFromString(`<div>${rawHtml}</div>`, 'text/html');
      const root = doc.body.firstElementChild;
      if (!root) return '';
      const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const toPatch = [];
      while (walker.nextNode()) {
        const node = walker.currentNode;
        const parentTag = String(node?.parentElement?.tagName || '').toLowerCase();
        if (parentTag === 'code' || parentTag === 'pre') continue;
        const before = String(node?.textContent || '');
        const after = applyProfanityFilterToText(before, mode, { preserveSpacing: true });
        if (after !== before) {
          toPatch.push({ node, text: after });
        }
      }
      toPatch.forEach((entry) => {
        entry.node.textContent = entry.text;
      });
      return root.innerHTML;
    }

    function setProfanityFilterMode(mode) {
      localStorage.setItem(PROFANITY_FILTER_MODE_STORAGE_KEY, mode);
    }

    function extractDataUrlMimeType(url) {
      const raw = String(url || '').trim();
      if (!raw.toLowerCase().startsWith('data:')) return '';
      const withoutPrefix = raw.slice(5);
      const sepIdx = withoutPrefix.search(/[;,]/);
      const mime = (sepIdx >= 0 ? withoutPrefix.slice(0, sepIdx) : withoutPrefix).trim().toLowerCase();
      return mime;
    }

    function isDangerousUrlScheme(url) {
      const lower = String(url || '').trim().toLowerCase();
      return lower.startsWith('javascript:') || lower.startsWith('vbscript:');
    }

    function sanitizeUrlForDom(url, options = {}) {
      const raw = String(url || '').trim();
      if (!raw) return '';
      if (isDangerousUrlScheme(raw)) return '';
      const lower = raw.toLowerCase();
      const allowHttp = options.allowHttp !== false;
      const allowBlob = options.allowBlob !== false;
      const allowData = options.allowData !== false;
      const allowDataMimePrefixes = Array.isArray(options.allowDataMimePrefixes)
        ? options.allowDataMimePrefixes.map((v) => String(v || '').toLowerCase()).filter(Boolean)
        : [];

      if (lower.startsWith('https://') || lower.startsWith('http://')) {
        return allowHttp ? raw : '';
      }
      if (lower.startsWith('blob:')) {
        return allowBlob ? raw : '';
      }
      if (lower.startsWith('data:')) {
        if (!allowData) return '';
        const mime = extractDataUrlMimeType(raw);
        if (!mime) return '';
        if (allowDataMimePrefixes.length === 0) return raw;
        const ok = allowDataMimePrefixes.some((prefix) => mime.startsWith(prefix));
        return ok ? raw : '';
      }
      return '';
    }

    function sanitizeAvatarDataUrl(url) {
      return sanitizeUrlForDom(url, {
        allowHttp: true,
        allowBlob: true,
        allowData: true,
        allowDataMimePrefixes: ['image/']
      });
    }

    function safeAvatarInlineStyle(url, fallbackColor) {
      const safeUrl = sanitizeAvatarDataUrl(url);
      if (safeUrl) {
        const escapedUrl = safeUrl.replace(/'/g, '%27').replace(/"/g, '%22');
        return `background-image:url('${escapedUrl}'); background-size:cover; background-position:center; color:transparent;`;
      }
      return `background:${fallbackColor};`;
    }

    function sanitizeDownloadHref(url, mimeHint = '') {
      const hints = [String(mimeHint || '').toLowerCase()];
      return sanitizeUrlForDom(url, {
        allowHttp: true,
        allowBlob: true,
        allowData: true,
        allowDataMimePrefixes: [
          ...hints.filter(Boolean),
          'application/octet-stream',
          'application/pdf',
          'image/',
          'text/',
          'application/msword',
          'application/vnd',
          'application/rtf',
          'application/zip'
        ]
      });
    }

    const LOCK_SCOPE_TASK = 'task';
    const LOCK_SCOPE_TASK_TEXT = 'task-description';
    const LOCK_SCOPE_PROJECT = 'project';

    function buildResourceLockKey(resourceType, resourceId) {
      return `${String(resourceType || '').trim()}:${String(resourceId || '').trim()}`;
    }

    function getCurrentUserLockDisplayName() {
      return String(currentUser?.name || fallbackDirectoryName(currentUser?.userId || '') || 'Utilisateur').trim();
    }

    function normalizeResourceLockRow(lock, now = Date.now()) {
      if (!lock || typeof lock !== 'object') return null;
      const resourceType = String(lock.resourceType || '').trim();
      const resourceId = String(lock.resourceId || '').trim();
      const ownerUserId = String(lock.ownerUserId || '').trim();
      const expiresAt = Number(lock.expiresAt || 0);
      if (!resourceType || !resourceId || !ownerUserId) return null;
      if (!Number.isFinite(expiresAt) || expiresAt <= now) return null;
      return {
        resourceType,
        resourceId,
        lockId: String(lock.lockId || '').trim(),
        ownerUserId,
        ownerName: String(lock.ownerName || '').trim(),
        scope: String(lock.scope || '').trim(),
        updatedAt: Number(lock.updatedAt || now) || now,
        expiresAt
      };
    }

    function getProjectResourceLock(state, resourceType, resourceId, options = {}) {
      const lockKey = buildResourceLockKey(resourceType, resourceId);
      const source = (state?.resourceLocks && typeof state.resourceLocks === 'object') ? state.resourceLocks : {};
      const normalized = normalizeResourceLockRow(source[lockKey], Number(options.now || Date.now()));
      return normalized;
    }

    function formatLockOwner(lock) {
      if (!lock) return 'Un autre utilisateur';
      const name = String(lock.ownerName || '').trim();
      if (name) return name;
      return fallbackDirectoryName(lock.ownerUserId || '') || 'Un autre utilisateur';
    }

    function buildProjectLockHintHtml(state, resourceType, resourceId, compact = false) {
      const lock = getProjectResourceLock(state, resourceType, resourceId);
      if (!lock || String(lock.ownerUserId || '') === String(currentUser?.userId || '')) return '';
      const owner = escapeHtml(formatLockOwner(lock));
      const minutesLeft = Math.max(1, Math.ceil((Number(lock.expiresAt || 0) - Date.now()) / 60000));
      if (compact) {
        return `<span class="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-semibold" title="${owner} modifie en ce moment">${owner} modifie…</span>`;
      }
      return `<div class="text-xs mt-2 px-2 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200">${owner} modifie en ce moment (${minutesLeft} min max).</div>`;
    }

    /** Collègue qui écrit la description d'une tâche ; un poste pas encore à jour réserve toute la tâche. */
    function getTaskTextLock(state, taskId) {
      return [LOCK_SCOPE_TASK_TEXT, LOCK_SCOPE_TASK].map((scope) => getProjectResourceLock(state, scope, taskId))
        .find((lock) => lock && lock.ownerUserId !== currentUser.userId);
    }

    async function acquireProjectResourceLock(projectId, resourceType, resourceId, options = {}) {
      const pid = String(projectId || '').trim();
      const rid = String(resourceId || '').trim();
      const rtype = String(resourceType || '').trim();
      if (!pid || !rid || !rtype) return { ok: false, reason: 'invalid' };
      const state = await getProjectState(pid, { ignoreAccessCheck: true });
      const existing = getProjectResourceLock(state, rtype, rid);
      if (existing && String(existing.ownerUserId || '') !== String(currentUser?.userId || '')) {
        return { ok: false, reason: 'locked-by-other', lock: existing };
      }
      const lockId = String(options.lockId || '').trim() || uuidv4();
      const ttlMs = Math.max(60 * 1000, Math.min(30 * 60 * 1000, Number(options.ttlMs || DEFAULT_LOCK_TTL_MS) || DEFAULT_LOCK_TTL_MS));
      await nexusApi.publish(pid, EventTypes.LOCK_RESOURCE, {
        resourceType: rtype,
        resourceId: rid,
        lockId,
        scope: String(options.scope || '').trim(),
        ownerUserId: currentUser.userId,
        ownerName: getCurrentUserLockDisplayName(),
        ttlMs
      });
      return { ok: true, lockId };
    }

    async function releaseProjectResourceLock(projectId, resourceType, resourceId, lockId = '') {
      const pid = String(projectId || '').trim();
      const rid = String(resourceId || '').trim();
      const rtype = String(resourceType || '').trim();
      if (!pid || !rid || !rtype) return false;
      await nexusApi.publish(pid, EventTypes.UNLOCK_RESOURCE, {
        resourceType: rtype,
        resourceId: rid,
        lockId: String(lockId || '').trim(),
        ownerUserId: currentUser.userId
      });
      return true;
    }

    function buildLockBlockedMessage(lock, fallback = "Ressource en cours d'édition") {
      const owner = formatLockOwner(lock);
      return `${owner} modifie en ce moment. Réessayez dans un instant.`;
    }

    function ensureProjectResourceUnlockedForAction(state, resourceType, resourceId, actionLabel = 'action') {
      const lock = getProjectResourceLock(state, resourceType, resourceId);
      if (!lock) return { ok: true, lock: null };
      if (String(lock.ownerUserId || '') === String(currentUser?.userId || '')) {
        return { ok: true, lock };
      }
      showToast(`${formatLockOwner(lock)} modifie en ce moment. ${actionLabel} temporairement bloquée.`);
      return { ok: false, lock };
    }

    function formatDate(dateValue) {
      return coreFormatDate(dateValue);
    }

    function normalizeDeadlineMode(value, fallback = 'date') {
      const raw = String(value || '').trim().toLowerCase();
      if (raw === 'date' || raw === 'month' || raw === 'year' || raw === 'period') return raw;
      return fallback;
    }

    function normalizeDeadlineMonth(rawValue) {
      const raw = String(rawValue || '').trim();
      return /^\d{4}-\d{2}$/.test(raw) ? raw : '';
    }

    function normalizeDeadlineYear(rawValue) {
      const raw = String(rawValue || '').trim();
      if (!/^\d{4}$/.test(raw)) return '';
      const num = Number(raw);
      if (!Number.isFinite(num) || num < 1900 || num > 2200) return '';
      return String(num);
    }

    function normalizeTaskOrProjectDeadline(rawValue, fallbackDueDate = '') {
      const raw = rawValue && typeof rawValue === 'object' ? rawValue : {};
      const modeFromRaw = raw.deadlineMode || raw.mode || '';
      const inferredMode = modeFromRaw
        || (raw.deadlineMonth ? 'month' : '')
        || (raw.deadlineYear ? 'year' : '')
        || ((raw.deadlineStart || raw.deadlineEnd) ? 'period' : '')
        || 'date';
      const mode = normalizeDeadlineMode(inferredMode, 'date');
      const date = normalizeCalendarYmd(raw.deadlineDate || raw.date || raw.deadlineAt || '');
      const month = normalizeDeadlineMonth(raw.deadlineMonth || raw.month || '');
      const year = normalizeDeadlineYear(raw.deadlineYear || raw.year || '');
      const start = normalizeCalendarYmd(raw.deadlineStart || raw.periodStart || raw.start || '');
      const end = normalizeCalendarYmd(raw.deadlineEnd || raw.periodEnd || raw.end || '');
      const fallbackDate = normalizeCalendarYmd(fallbackDueDate || raw.dueDate || '');
      let dueDate = '';
      if (mode === 'date') {
        dueDate = date || fallbackDate;
      } else if (mode === 'month') {
        if (month) {
          const [yy, mm] = month.split('-').map((v) => Number(v));
          const lastDay = new Date(yy, mm, 0).getDate();
          dueDate = `${month}-${String(lastDay).padStart(2, '0')}`;
        }
      } else if (mode === 'year') {
        if (year) dueDate = `${year}-12-31`;
      } else if (mode === 'period') {
        dueDate = end || start || fallbackDate;
      }
      if (!dueDate) dueDate = fallbackDate || '';
      const orderedStart = start && end && end < start ? end : start;
      const orderedEnd = start && end && end < start ? start : end;
      return {
        mode,
        date,
        month,
        year,
        start: orderedStart || '',
        end: orderedEnd || '',
        dueDate: normalizeCalendarYmd(dueDate)
      };
    }

    function formatDeadlineLabel(deadlineLike, fallbackDueDate = '') {
      const normalized = normalizeTaskOrProjectDeadline(deadlineLike, fallbackDueDate);
      if (normalized.mode === 'month' && normalized.month) {
        const d = new Date(`${normalized.month}-01T00:00:00`);
        if (!Number.isNaN(d.getTime())) {
          return d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
        }
      }
      if (normalized.mode === 'year' && normalized.year) {
        return normalized.year;
      }
      if (normalized.mode === 'period' && (normalized.start || normalized.end)) {
        if (normalized.start && normalized.end) return `${formatDate(normalized.start)} → ${formatDate(normalized.end)}`;
        if (normalized.start) return `À partir du ${formatDate(normalized.start)}`;
        if (normalized.end) return `Jusqu'au ${formatDate(normalized.end)}`;
      }
      if (normalized.date) return formatDate(normalized.date);
      if (normalized.dueDate) return formatDate(normalized.dueDate);
      return 'Non définie';
    }

    function formatTaskDeadline(task) {
      if (task?.recurring?.enabled) {
        const ymd = normalizeCalendarYmd(task?.dueDate || '');
        if (ymd) return formatDate(ymd);
      }
      return formatDeadlineLabel(task, task?.dueDate || '');
    }

    function formatProjectDeadline(project) {
      return formatDeadlineLabel(project, project?.deadlineAt || '');
    }

    function normalizeCalendarYmd(rawValue) {
      return coreNormalizeCalendarYmd(rawValue);
    }

    function normalizeCalendarHm(rawValue) {
      const raw = String(rawValue || '').trim();
      return /^\d{2}:\d{2}$/.test(raw) ? raw : '';
    }

    function parseCalendarYmdToDate(rawYmd) {
      const ymd = normalizeCalendarYmd(rawYmd);
      if (!ymd) return null;
      const [year, month, day] = ymd.split('-').map((part) => Number(part));
      if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null;
      const date = new Date(year, month - 1, day);
      return Number.isNaN(date.getTime()) ? null : date;
    }

    function getCalendarItemStartDate(item) {
      return normalizeCalendarYmd(item?.startDate) || normalizeCalendarYmd(item?.date);
    }

    function getCalendarItemEndDate(item) {
      const startDate = getCalendarItemStartDate(item);
      const endDate = normalizeCalendarYmd(item?.endDate) || startDate;
      if (!startDate) return endDate;
      return endDate >= startDate ? endDate : startDate;
    }

    function getCalendarItemStartTime(item) {
      return normalizeCalendarHm(item?.startTime);
    }

    function getCalendarItemEndTime(item) {
      return normalizeCalendarHm(item?.endTime);
    }

    function buildCalendarItemDateLabel(item) {
      const startDate = getCalendarItemStartDate(item);
      const endDate = getCalendarItemEndDate(item) || startDate;
      if (!startDate) return 'Non définie';
      const periodLabel = startDate === endDate
        ? formatDate(startDate)
        : `${formatDate(startDate)} → ${formatDate(endDate)}`;
      const startTime = getCalendarItemStartTime(item);
      const endTime = getCalendarItemEndTime(item);
      if (startTime && endTime) return `${periodLabel} • ${startTime}–${endTime}`;
      if (startTime) return `${periodLabel} • à partir de ${startTime}`;
      if (endTime) return `${periodLabel} • jusqu'à ${endTime}`;
      return periodLabel;
    }

    function parseYmdLocalToDate(dateKey) {
      return coreParseYmdLocalToDate(dateKey);
    }

    function getTaskRecurringNextDueDateKey(task) {
      if (!task?.recurring?.enabled) return null;
      const persistedDue = taskDueDateKey(task);
      if (persistedDue) return persistedDue;
      const recurrenceApi = window.TaskMDARecurrence;
      if (!recurrenceApi) return null;
      const normalized = normalizeTaskRecurringConfig(task.recurring);
      if (!normalized?.enabled) return null;

      const today = startOfDay(new Date());
      const fromKey = toYmd(addDays(today, -1));
      if (typeof recurrenceApi.getNextOccurrence === 'function') {
        const next = String(recurrenceApi.getNextOccurrence(fromKey, normalized) || '').trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(next)) return next;
      }

      if (typeof recurrenceApi.generateOccurrenceDates === 'function') {
        const occurrences = recurrenceApi.generateOccurrenceDates(normalized);
        if (Array.isArray(occurrences)) {
          const todayKey = toYmd(today);
          const next = occurrences.find((dateKey) => String(dateKey || '').trim() >= todayKey);
          if (next && /^\d{4}-\d{2}-\d{2}$/.test(String(next))) return String(next);
        }
      }

      return null;
    }

    function computeTaskRecurringNextDueDateAfterCompletion(task, options = {}) {
      const normalized = normalizeTaskRecurringConfig(task?.recurring);
      if (!normalized?.enabled) return null;
      const recurrenceApi = window.TaskMDARecurrence;
      if (!recurrenceApi) return null;
      const referenceTs = Number(options.referenceTs || Date.now()) || Date.now();
      const referenceDate = startOfDay(new Date(referenceTs));
      const referenceKey = toYmd(referenceDate);
      const currentDueKey = taskDueDateKey(task);
      const fromKey = currentDueKey || referenceKey;

      if (typeof recurrenceApi.getNextOccurrence === 'function') {
        const next = String(recurrenceApi.getNextOccurrence(fromKey, normalized) || '').trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(next)) {
          if (!currentDueKey || next > currentDueKey) return next;
          const strictNext = String(recurrenceApi.getNextOccurrence(currentDueKey, normalized) || '').trim();
          if (/^\d{4}-\d{2}-\d{2}$/.test(strictNext) && strictNext > currentDueKey) return strictNext;
        }
      }

      if (typeof recurrenceApi.generateOccurrenceDates === 'function') {
        const occurrences = recurrenceApi.generateOccurrenceDates(normalized);
        if (Array.isArray(occurrences)) {
          const threshold = currentDueKey || fromKey;
          const next = occurrences.find((dateKey) => String(dateKey || '').trim() > threshold);
          if (next && /^\d{4}-\d{2}-\d{2}$/.test(String(next))) return String(next);
        }
      }

      return null;
    }

    function buildTaskStatusTransitionChanges(task, targetStatus, options = {}) {
      const prevStatus = normalizeTaskStatusValue(task?.status || 'todo');
      const normalizedTarget = normalizeTaskStatusValue(targetStatus || 'todo');
      const nowTs = Number(options.nowTs || Date.now()) || Date.now();
      const shouldSetCompletedAt = normalizedTarget === 'termine';
      const isArchiveTransition = Number(options.archivedAt || 0) > 0;
      const didCompleteOccurrence = prevStatus !== 'termine' && normalizedTarget === 'termine';
      const allowRecurringRollover = options.allowRecurringRollover !== false;

      const changes = {
        status: normalizedTarget,
        completedAt: shouldSetCompletedAt ? Number(task?.completedAt || nowTs) || nowTs : null
      };

      if (didCompleteOccurrence && allowRecurringRollover && !isArchiveTransition && task?.recurring?.enabled) {
        const nextDueDate = computeTaskRecurringNextDueDateAfterCompletion(task, { referenceTs: nowTs });
        if (nextDueDate) {
          // `normalizeTaskOrProjectDeadline` / cartes lisent `deadlineDate` avant le fallback `dueDate` :
          // ne mettre à jour que `dueDate` laissait l'échéance affichée figée après rollover.
          return {
            changes: {
              ...changes,
              status: 'todo',
              completedAt: null,
              dueDate: nextDueDate,
              deadlineMode: 'date',
              deadlineDate: nextDueDate,
              deadlineAt: nextDueDate,
              deadlineMonth: null,
              deadlineYear: null,
              deadlineStart: null,
              deadlineEnd: null
            },
            recurringRolloverApplied: true,
            nextDueDate,
            didCompleteOccurrence
          };
        }
      }

      return {
        changes,
        recurringRolloverApplied: false,
        nextDueDate: null,
        didCompleteOccurrence
      };
    }

    function getTaskEffectiveDueDateKey(task) {
      if (task?.recurring?.enabled) {
        return getTaskRecurringNextDueDateKey(task);
      }
      return taskDueDateKey(task);
    }

    function getTaskEffectiveDueTimestamp(task) {
      const dueKey = getTaskEffectiveDueDateKey(task);
      const dueDate = parseYmdLocalToDate(dueKey);
      return dueDate ? dueDate.getTime() : Number.POSITIVE_INFINITY;
    }

    function isTaskDeadlineIgnored(task) {
      return String(task?.status || '').trim().toLowerCase() === 'suspendu';
    }

    function getTaskDueStatus(task) {
      if (isTaskDeadlineIgnored(task)) {
        return { isDueToday: false, isOverdue: false, daysUntilDue: null };
      }
      const dueKey = getTaskEffectiveDueDateKey(task);
      if (!dueKey) return { isDueToday: false, isOverdue: false, daysUntilDue: null };
      const dueDate = parseYmdLocalToDate(dueKey);
      if (!dueDate) return { isDueToday: false, isOverdue: false, daysUntilDue: null };
      const today = new Date();
      const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      const dueStart = new Date(dueDate.getFullYear(), dueDate.getMonth(), dueDate.getDate());
      const diffTime = dueStart.getTime() - todayStart.getTime();
      const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
      return {
        isDueToday: diffDays === 0 && task.status !== 'termine',
        isOverdue: diffDays < 0 && task.status !== 'termine',
        daysUntilDue: diffDays
      };
    }

    /**
     * Calcule le score de priorité "Focus Today" pour une tâche.
     * Plus le score est élevé, plus la tâche doit être en haut du tableau de bord.
     */
    function getTaskFocusPriority(task, precomputedDueStatus = null) {
      if (task.status === 'termine') return 0;
      
      const dueStatus = precomputedDueStatus || getTaskDueStatus(task);
      let score = 0;
      
      // 1. État d'urgence critique (En retard > Aujourd'hui)
      if (dueStatus.isOverdue) score += 1000;
      if (dueStatus.isDueToday) score += 500;
      
      // 2. Niveau d'urgence défini (High > Medium > Low)
      const urgencyScores = { 'high': 100, 'medium': 50, 'low': 10, 'normal': 50 };
      score += (urgencyScores[task.urgency] || 50);
      
      // 3. Statut d'avancement (En cours > Suspendu > A faire)
      const statusScores = { 'en-cours': 20, 'suspendu': 10, 'todo': 5 };
      score += (statusScores[task.status] || 0);
      
      // 4. Proximité de l'échéance (si pas déjà en retard ou aujourd'hui)
      if (dueStatus.daysUntilDue > 0 && dueStatus.daysUntilDue <= 3) {
        score += (4 - dueStatus.daysUntilDue) * 25; // Bonus pour J+1, J+2, J+3
      }
      
      return score;
    }

    function resetWorkspaceScrollTop() {
      if (typeof window.scrollTo === 'function') {
        window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      }
      const candidates = [
        document.scrollingElement,
        document.documentElement,
        document.body,
        document.querySelector('.content'),
        document.querySelector('.workspace')
      ];
      candidates.forEach((node) => {
        if (node && typeof node.scrollTop === 'number') {
          node.scrollTop = 0;
        }
      });
    }

    function updateTopbarHeightVar() {
      const topbar = document.querySelector('.topbar');
      const root = document.documentElement;
      if (!topbar || !root) return;
      const measured = Math.max(56, Math.round(topbar.getBoundingClientRect().height || 0));
      root.style.setProperty('--topbar-height', `${measured}px`);
      root.style.setProperty('--project-sticky-top', `${Math.max(60, measured + 8)}px`);
    }

    function normalizeSharingMode(mode, fallback = 'private') {
      return coreNormalizeSharingMode(mode, fallback);
    }

    function normalizeProjectReadAccess(value, fallback = 'private') {
      return coreNormalizeProjectReadAccess(value, fallback);
    }

    function sharingModeLabel(mode) {
      return coreSharingModeLabel(mode);
    }

    function toYmd(date) {
      return coreToYmd(date);
    }

    function taskDueDateKey(task) {
      // Récurrence : la prochaine occurrence est persistée dans `dueDate` après rollover.
      // Ne pas laisser `deadlineDate` / champs flexibles plus anciens masquer cette date.
      if (task?.recurring?.enabled) {
        const direct = normalizeCalendarYmd(task?.dueDate || '');
        if (direct) return direct;
      }
      const normalized = normalizeTaskOrProjectDeadline(task, task?.dueDate || '');
      const dueDate = normalized.dueDate || '';
      if (!dueDate) return null;
      if (/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return dueDate;
      const d = new Date(dueDate);
      if (Number.isNaN(d.getTime())) return null;
      return toYmd(d);
    }

    /**
     * Période calendrier d'une tâche à échéance "période" (début ≠ fin).
     * Les tâches récurrentes restent sur leur prochaine échéance (la période d'origine n'est pas replanifiée).
     */
    function getTaskCalendarPeriod(task) {
      if (!task || task.recurring?.enabled) return null;
      const deadline = normalizeTaskOrProjectDeadline(task, task.dueDate || '');
      if (deadline.mode !== 'period' || !deadline.start || !deadline.end || deadline.start === deadline.end) return null;
      return { start: deadline.start, end: deadline.end };
    }

    function formatFileSize(size) {
      return coreFormatFileSize(size);
    }

    async function setProjectsViewMode(mode) {
      projectsViewMode = mode;
      localStorage.setItem('taskmda_projects_view', mode);
      await renderProjects();
    }

    function renderSafeMarkdown(text) {
      let html = escapeHtml(applyProfanityFilterToText(text || ''));
      html = html.replace(/^### (.*)$/gm, '<h4>$1</h4>');
      html = html.replace(/^## (.*)$/gm, '<h3>$1</h3>');
      html = html.replace(/^# (.*)$/gm, '<h2>$1</h2>');
      html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
      html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');
      html = html.replace(/`(.+?)`/g, '<code>$1</code>');
      html = html.replace(/\n/g, '<br>');
      return html;
    }

    function looksLikeHtml(value) {
      return /<\/?[a-z][\s\S]*>/i.test(String(value || ''));
    }

    function plainTextToRichHtml(text) {
      const normalized = String(text || '').replace(/\r\n/g, '\n').trim();
      if (!normalized) return '';
      return normalized
        .split(/\n{2,}/)
        .map(chunk => `<p>${escapeHtml(chunk).replace(/\n/g, '<br>')}</p>`)
        .join('');
    }

    function sanitizeRichTextHtmlPreserve(htmlInput) {
      return sanitizeProjectDescriptionHtml(htmlInput, { allowRichTextInlineStyles: true });
    }

    function sanitizeProjectDescriptionHtml(htmlInput, options = {}) {
      const parser = new DOMParser();
      const allowRichTextInlineStyles = options?.allowRichTextInlineStyles === true;
      const html = String(htmlInput || '').trim();
      const normalized = html
        ? (looksLikeHtml(html) ? html : plainTextToRichHtml(html))
        : '';
      const doc = parser.parseFromString(`<div>${normalized}</div>`, 'text/html');
      const root = doc.body.firstElementChild;
      if (!root) return '';

      root.querySelectorAll('.project-editor-image-overlay').forEach((el) => el.remove());
      root.querySelectorAll('.project-editor-image-overlay-panel').forEach((el) => el.remove());
      root.querySelectorAll('.project-editor-image-overlay-btn').forEach((el) => el.remove());
      root.querySelectorAll('.project-editor-image-resize-handle').forEach((el) => el.remove());
      root.querySelectorAll('.material-symbols-outlined').forEach((el) => {
        const text = String(el.textContent || '').trim().toLowerCase();
        if (text === 'photo_size_select_large' || text === 'open_with') {
          el.remove();
        }
      });
      root.querySelectorAll('p,div,span').forEach((el) => {
        const text = String(el.textContent || '').trim().toLowerCase();
        if (text !== 'photo_size_select_large') return;
        const parent = el.parentElement;
        const next = el.nextElementSibling;
        el.remove();
        if (next && /^\s*\d{1,3}%\s*$/.test(String(next.textContent || '').trim())) {
          next.remove();
        }
        if (parent && ['p', 'div', 'span'].includes(parent.tagName.toLowerCase()) && !String(parent.textContent || '').trim()) {
          parent.remove();
        }
      });

      const allowedTags = new Set(['p', 'br', 'strong', 'em', 'u', 's', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'code', 'pre', 'a', 'img', 'figure', 'figcaption', 'span', 'div', 'iframe', 'details', 'summary', 'section', 'article', 'hr', 'table', 'thead', 'tbody', 'tr', 'th', 'td']);
      const allowedImageClasses = new Set(['desc-img-align-left', 'desc-img-align-center', 'desc-img-align-right']);
      const allowedDigestClassTokens = new Set([
        'feed-digest-block',
        'feed-digest-panels',
        'feed-digest-panel-compact',
        'feed-digest-panel-full',
        'feed-digest-mail-html',
        'feed-digest-pdf-pages',
        'feed-digest-pdf-page',
        'feed-digest-compact-note'
      ]);

      function sanitizeDigestClassList(value) {
        return String(value || '')
          .split(/\s+/)
          .map((token) => token.trim())
          .filter(Boolean)
          .filter((token) => token.startsWith('feed-digest-') || allowedDigestClassTokens.has(token))
          .filter((token) => /^[a-z0-9_-]{1,80}$/i.test(token))
          .join(' ');
      }

      function copyDigestSafeAttributes(sourceEl, targetEl) {
        if (!(sourceEl instanceof Element) || !(targetEl instanceof Element)) return;
        const cls = sanitizeDigestClassList(sourceEl.getAttribute('class'));
        if (cls) targetEl.setAttribute('class', cls);
        const id = String(sourceEl.getAttribute('id') || '').trim();
        if (/^feed-digest-[a-z0-9:_-]{1,120}$/i.test(id)) {
          targetEl.setAttribute('id', id);
        }
        const feedDigestView = String(sourceEl.getAttribute('data-feed-digest-view') || '').trim().toLowerCase();
        if (feedDigestView === 'compact' || feedDigestView === 'full') {
          targetEl.setAttribute('data-feed-digest-view', feedDigestView);
        }
        const kind = String(sourceEl.getAttribute('data-feed-digest-kind') || '').trim().toLowerCase();
        if (kind && /^[a-z0-9_-]{1,40}$/.test(kind)) {
          targetEl.setAttribute('data-feed-digest-kind', kind);
        }
      }

      function sanitizeRichTextClassList(value) {
        return String(value || '')
          .split(/\s+/)
          .map((token) => token.trim())
          .filter(Boolean)
          .filter((token) => /^ql-(align-(center|right|justify)|direction-rtl|indent-[1-9]|size-(small|large|huge)|font-[a-z0-9_-]{1,32})$/i.test(token))
          .join(' ');
      }

      function isSafeColor(value) {
        const raw = String(value || '').trim();
        if (!raw) return false;
        if (/^#([0-9a-f]{3,8})$/i.test(raw)) return true;
        if (/^rgba?\(\s*(\d{1,3}\s*,\s*){2,3}[\d.\s]+\)$/i.test(raw)) return true;
        if (/^hsla?\(\s*[\d.\s]+,\s*[\d.\s%]+,\s*[\d.\s%]+(?:,\s*[\d.\s]+)?\)$/i.test(raw)) return true;
        return /^[a-z]{3,24}$/i.test(raw);
      }

      function sanitizeRichTextInlineStyle(value) {
        if (!allowRichTextInlineStyles) return '';
        const allowedEntries = [];
        String(value || '')
          .split(';')
          .map((row) => row.trim())
          .filter(Boolean)
          .forEach((row) => {
            const idx = row.indexOf(':');
            if (idx <= 0) return;
            const prop = row.slice(0, idx).trim().toLowerCase();
            const val = row.slice(idx + 1).trim();
            if (!val) return;
            if (prop === 'text-align' && /^(left|center|right|justify)$/i.test(val)) {
              allowedEntries.push(`text-align:${val.toLowerCase()}`);
              return;
            }
            if (prop === 'font-weight' && /^(normal|bold|[1-9]00)$/i.test(val)) {
              allowedEntries.push(`font-weight:${val.toLowerCase()}`);
              return;
            }
            if (prop === 'font-style' && /^(normal|italic)$/i.test(val)) {
              allowedEntries.push(`font-style:${val.toLowerCase()}`);
              return;
            }
            if (prop === 'text-decoration' && /^(none|underline|line-through|underline line-through|line-through underline)$/i.test(val.toLowerCase())) {
              allowedEntries.push(`text-decoration:${val.toLowerCase()}`);
              return;
            }
            if ((prop === 'color' || prop === 'background-color') && isSafeColor(val)) {
              allowedEntries.push(`${prop}:${val}`);
              return;
            }
            if (prop === 'font-size' && /^([0-9]{1,3}(\.[0-9]{1,2})?)(px|em|rem|%)$/i.test(val)) {
              allowedEntries.push(`font-size:${val.toLowerCase()}`);
            }
          });
        return allowedEntries.join(';');
      }

      function safeHref(value) {
        const raw = String(value || '').trim();
        if (!raw) return '';
        const lower = raw.toLowerCase();
        if (raw === '#') return raw;
        if (/^#[a-z0-9][a-z0-9:_-]{0,120}$/i.test(raw)) return raw;
        if (lower.startsWith('http://') || lower.startsWith('https://') || lower.startsWith('mailto:')) return raw;
        return '';
      }

      function safeImageSrc(value) {
        const raw = String(value || '').trim();
        if (!raw) return '';
        const lower = raw.toLowerCase();
        if (lower.startsWith('data:image/')) return raw;
        if (lower.startsWith('http://') || lower.startsWith('https://')) return raw;
        return '';
      }

      function safeVideoEmbedSrc(value) {
        const raw = String(value || '').trim();
        if (!raw) return '';
        let url;
        try {
          url = new URL(raw);
        } catch {
          return '';
        }
        const protocol = String(url.protocol || '').toLowerCase();
        if (protocol !== 'https:' && protocol !== 'http:') return '';
        const hostname = String(url.hostname || '').toLowerCase().replace(/^www\./, '');
        const pathname = String(url.pathname || '');
        if (hostname === 'youtube.com' || hostname === 'm.youtube.com') {
          if (pathname.startsWith('/embed/')) return raw;
          return '';
        }
        if (hostname === 'youtube-nocookie.com' && pathname.startsWith('/embed/')) return raw;
        if (hostname === 'player.vimeo.com' && pathname.startsWith('/video/')) return raw;
        if (hostname === 'dailymotion.com' && pathname.startsWith('/embed/video/')) return raw;
        if (hostname === 'loom.com' && pathname.startsWith('/embed/')) return raw;
        return '';
      }

      function safeImageWidthPercent(node) {
        if (!(node instanceof Element)) return 100;
        const dataWidth = node.getAttribute('data-desc-image-width');
        if (dataWidth) return normalizeProjectImageWidthPercent(dataWidth, 100);
        const styleWidth = parseImageWidthPercentFromStyle(node.getAttribute('style'));
        if (styleWidth) return styleWidth;
        const widthAttr = node.getAttribute('width');
        if (widthAttr) return normalizeProjectImageWidthPercent(widthAttr, 100);
        return 100;
      }

      function sanitizeNode(node) {
        if (node.nodeType === Node.TEXT_NODE) {
          return doc.createTextNode(node.textContent || '');
        }
        if (node.nodeType !== Node.ELEMENT_NODE) {
          return null;
        }
        const tag = node.tagName.toLowerCase();
        if (!allowedTags.has(tag)) {
          const fragment = doc.createDocumentFragment();
          Array.from(node.childNodes || []).forEach((child) => {
            const sanitizedChild = sanitizeNode(child);
            if (sanitizedChild) fragment.appendChild(sanitizedChild);
          });
          return fragment;
        }

        const out = doc.createElement(tag);
        if (tag === 'a') {
          const href = safeHref(node.getAttribute('href'));
          if (href) {
            out.setAttribute('href', href);
            if (!href.startsWith('#')) {
              out.setAttribute('target', '_blank');
              out.setAttribute('rel', 'noopener noreferrer');
            }
          }
          const openDocRef = String(node.getAttribute('data-open-doc-ref') || '').trim();
          if (openDocRef) out.setAttribute('data-open-doc-ref', openDocRef);
          const downloadDocRef = String(node.getAttribute('data-download-doc-ref') || '').trim();
          if (downloadDocRef) out.setAttribute('data-download-doc-ref', downloadDocRef);
          const docId = String(node.getAttribute('data-doc-id') || '').trim();
          if (docId) out.setAttribute('data-doc-id', docId);
          const cls = String(node.getAttribute('class') || '').split(/\s+/).filter(Boolean);
          if (cls.includes('workspace-action-inline')) {
            out.setAttribute('class', 'workspace-action-inline');
          }
        } else if (tag === 'img') {
          const src = safeImageSrc(node.getAttribute('src'));
          if (!src) return null;
          out.setAttribute('src', src);
          out.setAttribute('alt', String(node.getAttribute('alt') || '').slice(0, 180));
          const currentId = String(node.getAttribute('data-desc-image-id') || '').trim();
          out.setAttribute('data-desc-image-id', currentId || uuidv4());
          const widthPercent = safeImageWidthPercent(node);
          out.setAttribute('data-desc-image-width', String(widthPercent));
          out.setAttribute('style', `width:${widthPercent}%;max-width:100%;height:auto`);
          const cls = String(node.getAttribute('class') || '').split(/\s+/).find(c => allowedImageClasses.has(c));
          out.setAttribute('class', cls || 'desc-img-align-center');
          return out;
        } else if (tag === 'iframe') {
          const src = safeVideoEmbedSrc(node.getAttribute('src'));
          if (!src) return null;
          out.setAttribute('src', src);
          out.setAttribute('class', 'desc-video-embed');
          out.setAttribute('frameborder', '0');
          out.setAttribute('allowfullscreen', 'true');
          out.setAttribute('loading', 'lazy');
          out.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
          out.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share');
          return out;
        } else if (tag === 'details') {
          copyDigestSafeAttributes(node, out);
          if (node.hasAttribute('open')) out.setAttribute('open', '');
        } else if (tag === 'summary' || tag === 'section' || tag === 'article' || tag === 'div' || tag === 'span' || tag === 'p') {
          copyDigestSafeAttributes(node, out);
        }
        if (allowRichTextInlineStyles && ['p', 'div', 'span', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote'].includes(tag)) {
          const safeClassList = sanitizeRichTextClassList(node.getAttribute('class'));
          if (safeClassList) out.setAttribute('class', safeClassList);
          const safeStyle = sanitizeRichTextInlineStyle(node.getAttribute('style'));
          if (safeStyle) out.setAttribute('style', safeStyle);
        }

        Array.from(node.childNodes || []).forEach((child) => {
          const sanitizedChild = sanitizeNode(child);
          if (sanitizedChild) out.appendChild(sanitizedChild);
        });
        return out;
      }

      const sanitized = doc.createElement('div');
      Array.from(root.childNodes || []).forEach((child) => {
        const clean = sanitizeNode(child);
        if (clean) sanitized.appendChild(clean);
      });
      return applyProfanityFilterToHtml(sanitized.innerHTML.trim());
    }

    function getProjectDescriptionHtmlForStorage(editorId, fallbackInputId) {
      const editor = document.getElementById(editorId);
      const fallbackInput = document.getElementById(fallbackInputId);
      const quill = projectDescriptionQuillEditors.get(editorId);
      const raw = quill
        ? quill.root.innerHTML
        : (editor ? editor.innerHTML : (fallbackInput?.value || ''));
      const sanitized = sanitizeProjectDescriptionHtml(raw);
      if (fallbackInput) fallbackInput.value = sanitized;
      return sanitized;
    }

    function getProjectDescriptionPlainText(descriptionHtml = '') {
      const safeHtml = sanitizeProjectDescriptionHtml(descriptionHtml || '');
      if (!safeHtml) return '';
      const doc = new DOMParser().parseFromString(`<div>${safeHtml}</div>`, 'text/html');
      return String(doc.body.textContent || '')
        .replace(/\s+/g, ' ')
        .trim();
    }

    function setProjectDescriptionEditorContent(editorId, inputId, value) {
      const editor = document.getElementById(editorId);
      const hiddenInput = document.getElementById(inputId);
      const safeHtml = sanitizeProjectDescriptionHtml(value || '');
      const quill = projectDescriptionQuillEditors.get(editorId);
      if (quill) {
        quill.clipboard.dangerouslyPasteHTML(safeHtml || '<p><br></p>');
      }
      if (editor) {
        if (!quill) editor.innerHTML = safeHtml;
        if (activeProjectEditorId === editor.id) {
          clearProjectEditorImageSelection();
        }
      }
      if (hiddenInput) hiddenInput.value = safeHtml;
    }

    /** Change le texte d'un éditeur ouvert sans prendre le clavier ; le curseur reste devant le même texte. */
    function replaceEditorText(editorId, inputId, html) {
      const quill = projectDescriptionQuillEditors.get(editorId);
      const active = document.activeElement;
      const range = quill?.hasFocus() ? quill.getSelection() : null;
      const before = range ? quill.getText() : '';
      setProjectDescriptionEditorContent(editorId, inputId, html);
      if (range) {
        const [after, following] = [quill.getText(), before.slice(range.index)];
        const isUnmoved = after.startsWith(before.slice(0, range.index)) || !after.endsWith(following);
        quill.setSelection(isUnmoved ? Math.min(range.index, after.length - 1) : after.length - following.length, 0);
      } else if (document.activeElement !== active) {
        document.activeElement.blur();
        active?.focus({ preventScroll: true });
      }
    }

    function focusElementById(id) {
      const el = document.getElementById(id);
      if (!el) return;
      el.focus();
      if (typeof el.select === 'function') {
        el.select();
      }
    }

    /** `tasks` et `library` désignent un onglet entier : une seule de ses vues activée suffit. */
    function isProjectViewAllowed(view) {
      if (view === 'team') return true;
      if (view === 'tasks') return PROJECT_TASK_VIEWS.some((key) => isTabEnabled('project', key));
      if (view === 'library') return isTabEnabled('project', 'docs') || isTabEnabled('project', 'notes');
      if (view === 'activity' && !canReadProjectActivity(currentProjectState)) return false;
      return Boolean(VIEW_SECTION_META.project.tabs[view]) && isTabEnabled('project', view);
    }

    /**
     * Vue demandée si elle est permise, sinon la plus proche.
     * `tasks` : dernière présentation choisie, sinon celle que propose l'administrateur.
     */
    function resolveProjectView(requested) {
      const defaultView = getDefaultTab('project');
      let candidates = [requested];
      if (requested === 'tasks' || PROJECT_TASK_VIEWS.includes(requested)) {
        candidates = [requested, localStorage.getItem(PROJECT_TASK_PRESENTATION_STORAGE_KEY), defaultView, ...PROJECT_TASK_VIEWS]
          .filter((view) => PROJECT_TASK_VIEWS.includes(view));
      }
      if (['docs', 'notes'].includes(requested)) candidates.push('library');
      return [...candidates, 'overview', ...PROJECT_TASK_VIEWS, 'library', 'chat', 'team'].find(isProjectViewAllowed);
    }

    /** `activity` ouvre le journal sur l'aperçu, `archives` les tâches archivées sous les tâches. */
    function setProjectView(requested) {
      const view = resolveProjectView({ activity: 'overview', archives: 'tasks' }[requested] || requested);
      const changed = view !== activeProjectView;
      activeProjectView = view;
      if (changed && view === requested && PROJECT_TASK_VIEWS.includes(view)) localStorage.setItem(PROJECT_TASK_PRESENTATION_STORAGE_KEY, view);
      setActiveSidebarNav('projects');
      projectScreenRuntime.showView(view);
      applyLiveSearchFilter();
      if (requested === 'archives') projectScreenRuntime.openArchives();
      if (requested === 'activity') {
        if (isProjectViewAllowed('activity')) projectScreenRuntime.openJournal();
        else showToast('Action non autorisée');
      }
    }

    /** Rubriques du menu, y compris détachées, et parties de Workflow, tant qu'elles restent activées. */
    function getNavigationLinks() {
      const hubTabs = Object.entries(VIEW_SECTION_META.globalHub.tabs);
      const links = [...document.querySelectorAll('#sidebar a.nav-link:not([data-nav-group]), .section-tab')].flatMap((link) => {
        const tab = hubTabs.find(([, meta]) => meta.buttonId === link.id);
        if (tab && !isTabEnabled('globalHub', tab[0])) return [];
        return [{
          key: `nav:${link.id}`,
          action: 'navigate',
          link,
          icon: link.querySelector('.material-symbols-outlined').textContent.trim(),
          title: (link.querySelector('.nav-link-label') || link.lastChild).textContent.trim(),
          meta: '',
          badge: 'Rubrique'
        }];
      });
      const parts = isTabEnabled('globalHub', 'workflow') ? Object.entries(window.TaskMDAWorkflowScreen.PARTS).filter(([, [, , views]]) => views.some((view) => isTabEnabled('workflow', view))) : [];
      return [...links, ...parts.map(([part, [title, icon]]) => ({ key: `nav:workflow-${part}`, action: 'navigate', workflowPart: part, icon, title, meta: 'Workflow', badge: 'Rubrique' }))];
    }

    let paletteSession = null;

    function startPaletteSession() {
      const stores = new Map();
      const inProject = workspaceMode === 'project' && canCreateTaskInProject(currentProjectState);
      paletteSession = {
        inProject,
        context: loadQuickEntryContext(inProject ? currentProjectState : null),
        // Chaque magasin n'est déchiffré qu'une fois par ouverture de la palette.
        read: (store, key) => {
          if (!stores.has(store)) stores.set(store, getAllDecrypted(store, key));
          return stores.get(store);
        }
      };
    }

    /** Créations communes au bouton « Nouveau » et à la palette ; une tâche va dans le projet ouvert, s'il y en a un. */
    const creations = {
      task() {
        const inProject = workspaceMode === 'project' && canCreateTaskInProject(currentProjectState);
        composeTask({}, inProject ? currentProjectId : null);
      },
      async note() {
        await showGlobalWorkspace('notes');
        await itemsRuntime.createNote();
      },
      event: () => itemsRuntime.createEvent(),
      async message() {
        await showGlobalWorkspace('messages');
        await messengerRuntime.compose();
      }
    };

    function getPaletteCommands(inProject) {
      const command = (icon, title, run) => ({
        icon,
        title,
        badge: 'Action',
        run
      });
      return [
        ...(inProject ? [command('add_task', 'Nouvelle tâche dans ce projet', () => composeTask({}, currentProjectId))] : []),
        command('add_task', 'Nouvelle tâche hors projet', () => composeTask()),
        command('create_new_folder', 'Nouveau projet', () => projectSheetRuntime.compose()),
        command('note_add', 'Nouvelle note', creations.note),
        command('event', 'Nouvel événement', creations.event),
        command('chat', 'Nouveau message', creations.message),
        command('upload_file', 'Ajouter un document', async () => {
          await showGlobalWorkspace('docs');
          document.getElementById('library-files').click();
        }),
        command('download', 'Exporter des tâches', taskExport.open),
        command('account_tree', 'Organigramme', async () => {
          await showGlobalWorkspace('workflow');
          workflowRuntime.screen.show('organigram');
        })
      ];
    }

    async function searchPalette(query) {
      const { inProject, context, read } = paletteSession;
      const matches = (item) => !query || matchesQuery([item.title], query);
      const found = query.length < 2 ? getNavigationLinks().filter(matches) : await buildHeaderSearchResults(query, read);
      const rows = getPaletteCommands(inProject).filter(matches)
        .concat(found.map((item) => ({ ...item, run: () => executeHeaderSearchResult(item) })));
      if (!query) return rows;
      const quickEntry = window.TaskMDAQuickEntry;
      const taskContext = await context;
      const entry = quickEntry.parse(query, taskContext);
      const shown = rows.slice(0, 12);
      if (!entry.title) return shown;
      const details = quickEntry.describe(entry).map(([, text]) => text);
      const create = {
        icon: 'bolt',
        title: `Créer la tâche « ${entry.title} »`,
        meta: [taskContext.state?.project.name || 'Hors projet', ...details].join(' · '),
        badge: 'Créer',
        create: true,
        run: () => createQuickTask(entry, taskContext)
      };
      // Une échéance, un #, un @ ou un ! : c'est une tâche que l'on dicte, pas une recherche.
      return details.length ? [create, ...shown] : [...shown, create];
    }

    const commandPalette = window.TaskMDACommandPalette.createModule({ onOpen: startPaletteSession, search: searchPalette });

    async function getDirectoryUsersMap() {
      const directoryUsers = await getAllDecrypted('directoryUsers', 'userId');
      return new Map((directoryUsers || []).map(u => [u.userId, u]));
    }

    async function getProjectMembersResolved(state) {
      const directoryMap = await getDirectoryUsersMap();
      const users = await getAllDecrypted('users', 'userId');
      const usersMap = new Map((users || []).map(u => [u.userId, u]));
      return nexusApi.applyPendingMembers(state?.project?.projectId, state?.members || []).map(member => {
        const known = usersMap.get(member.userId) || directoryMap.get(member.userId);
        return {
          ...member,
          displayNameResolved: known?.name || member.displayName || fallbackDirectoryName(member.userId)
        };
      });
    }

    function isValidEmailAddress(value) {
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
    }

    function parseAssigneeToken(rawToken) {
      const token = String(rawToken || '').trim();
      if (!token) return null;
      const bracketMatch = token.match(/^(.*?)<([^<>]+)>$/);
      if (bracketMatch) {
        const name = String(bracketMatch[1] || '').trim();
        const email = String(bracketMatch[2] || '').trim().toLowerCase();
        if (isValidEmailAddress(email)) {
          return {
            name: name || email,
            email
          };
        }
      }
      if (isValidEmailAddress(token)) {
        return { name: token, email: token.toLowerCase() };
      }
      return { name: token, email: '' };
    }

    /**
     * Suggestions du champ "Tiers": noms déjà utilisés dans les tâches (projets + hors projet).
     */
    function collectThirdPartyNames(tasks) {
      const byKey = new Map();
      (tasks || []).forEach((task) => {
        const name = String(task?.thirdPartyName || '').trim();
        const key = normalizeSearch(name).trim();
        if (name && !byKey.has(key)) byKey.set(key, name);
      });
      return Array.from(byKey.values()).sort((a, b) => a.localeCompare(b, 'fr'));
    }

    function getProjectNotePostId(projectId, noteId) {
      return `project-note-${String(projectId || '').trim()}-${String(noteId || '').trim()}`;
    }

    function getProjectNotesForState(state = currentProjectState) {
      return Array.isArray(state?.notes) ? nexusApi.applyPendingNotes(state.project?.projectId, state.notes) : [];
    }

    function getProjectDocumentsForState(state = currentProjectState) {
      return nexusApi.applyPendingDocuments(state?.project?.projectId, state?.documents || []);
    }

    function canCreateProjectNote(state = currentProjectState) {
      return canSendProjectMessage(state);
    }

    function canManageProjectNote(note, state = currentProjectState) {
      if (!note || !state?.project) return false;
      if (canEditProjectMeta(state)) return true;
      if (!canSendProjectMessage(state)) return false;
      return String(note.createdBy || '') === String(currentUser?.userId || '');
    }

    async function copyTextToClipboard(text) {
      const value = String(text || '').trim();
      if (!value) return false;
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(value);
          return true;
        } catch (_) {}
      }
      try {
        const textarea = document.createElement('textarea');
        textarea.value = value;
        textarea.setAttribute('readonly', 'readonly');
        textarea.style.position = 'fixed';
        textarea.style.left = '-9999px';
        textarea.style.top = '-9999px';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(textarea);
        return Boolean(ok);
      } catch (_) {
        return false;
      }
    }

    function normalizeProjectNoteSelectionSnippet(snippetValue = null) {
      if (!snippetValue) return { text: '', html: '' };
      if (typeof snippetValue === 'string') {
        const text = String(snippetValue || '').trim();
        return {
          text,
          html: text ? sanitizeRichTextHtmlPreserve(plainTextToRichHtml(text)) : ''
        };
      }
      const text = String(snippetValue.text || '').trim();
      let html = sanitizeRichTextHtmlPreserve(String(snippetValue.html || '').trim());
      if (!html && text) html = sanitizeRichTextHtmlPreserve(plainTextToRichHtml(text));
      return { text, html };
    }

    function buildSnippetAppendHtml(existingHtml = '', snippetValue = null) {
      const safeExisting = sanitizeRichTextHtmlPreserve(String(existingHtml || ''));
      const snippet = normalizeProjectNoteSelectionSnippet(snippetValue);
      const snippetHtml = String(snippet.html || '').trim();
      if (!snippetHtml) return safeExisting;
      if (!safeExisting) return snippetHtml;
      return `${safeExisting}<p><br></p>${snippetHtml}`;
    }

    async function appendProjectNoteSelectionToProjectDescription(snippetValue, options = {}) {
      const silent = Boolean(options && options.silent);
      const projectId = options.projectId || currentProjectId;
      if (!projectId) return false;
      const snippet = normalizeProjectNoteSelectionSnippet(snippetValue);
      if (!snippet.text && !snippet.html) {
        if (!silent) showToast('Aucun texte sélectionné');
        return false;
      }
      const state = await getProjectState(projectId);
      if (!state?.project) return false;
      if (!canEditProjectMeta(state)) {
        if (!silent) showToast('Action non autorisée');
        return false;
      }
      const nextHtml = buildSnippetAppendHtml(state.project.description || '', snippet);
      await persistProjectInlineField(projectId, 'description', nextHtml, { force: true });
      if (currentProjectState?.project && String(currentProjectState.project.projectId || '') === projectId) {
        currentProjectState.project.description = nextHtml;
      }
      refreshProjectInlineDisplay('description', nextHtml);
      if (!silent) showToast('Texte copié dans la description du projet');
      return true;
    }

    async function appendProjectNoteSelectionToTaskDescription(taskId, snippetValue, options = {}) {
      const silent = Boolean(options && options.silent);
      const projectId = options.projectId || currentProjectId;
      const tid = String(taskId || '').trim();
      if (!projectId || !tid) return false;
      const snippet = normalizeProjectNoteSelectionSnippet(snippetValue);
      if (!snippet.text && !snippet.html) {
        if (!silent) showToast('Aucun texte sélectionné');
        return false;
      }
      const state = await getProjectState(projectId);
      if (!state?.project) return false;
      const task = (state.tasks || []).find((row) => String(row?.taskId || '') === tid);
      if (!task) {
        if (!silent) showToast('Tâche introuvable');
        return false;
      }
      if (!canEditTaskInProject(task, state)) {
        if (!silent) showToast('Action non autorisée');
        return false;
      }
      const baseHtml = String(task.descriptionHtml || '').trim() || plainTextToRichHtml(String(task.description || '').trim());
      const nextHtml = buildSnippetAppendHtml(baseHtml, snippet);
      const changes = {
        descriptionHtml: nextHtml,
        description: getProjectDescriptionPlainText(nextHtml).trim()
      };
      const saved = await nexusApi.tasks.update({ projectId, taskId: tid }, changes, { silent });
      if (!saved.ok) return false;
      if (String(currentProjectId || '') === projectId) {
        currentProjectState = await getProjectState(projectId);
      }
      if (workspaceMode === 'project' && String(currentProjectId || '') === projectId && currentProjectState?.project) {
        projectScreenRuntime.render();
      }
      if (!silent) showToast('Texte copié dans la description de la tâche');
      return true;
    }

    async function upsertProjectNoteGlobalFeedPost(projectId, state, note) {
      if (!projectId || !state?.project || !note) return;
      const noteId = String(note.noteId || '').trim();
      if (!noteId) return;
      const postId = getProjectNotePostId(projectId, noteId);
      const existing = await getDecrypted('globalPosts', postId, 'postId');
      const noteTitle = String(note.title || '').trim() || 'Note projet';
      const noteContent = String(note.content || '').trim();
      const refs = [
        { type: 'project', id: projectId, label: state.project.name || 'Projet' },
        { type: 'project-note', id: `${projectId}:${noteId}`, label: noteTitle }
      ];
      (Array.isArray(note.linkedTaskIds) ? note.linkedTaskIds : []).forEach((taskId) => {
        const task = (state.tasks || []).find((item) => String(item.taskId || '') === String(taskId || ''));
        if (!task) return;
        refs.push({
          type: 'task',
          id: buildGlobalTaskRef({
            sourceType: 'project',
            sourceProjectId: projectId,
            taskId: task.taskId
          }),
          label: `${task.title || 'Tâche'} • ${state.project.name || 'Projet'}`
        });
      });
      const authorIdentity = resolveKnownUserIdentity(
        String(note.createdBy || ''),
        String(note.createdByName || fallbackDirectoryName(note.createdBy || ''))
      );
      const post = {
        postId,
        authorUserId: String(note.createdBy || currentUser?.userId || ''),
        authorName: String(authorIdentity?.name || note.createdByName || currentUser?.name || 'Utilisateur'),
        content: `🗒️ ${noteTitle}${noteContent ? `\n\n${noteContent}` : ''}`,
        mentions: [],
        refs,
        createdAt: Number(existing?.createdAt || note.createdAt || Date.now()) || Date.now(),
        updatedAt: Date.now(),
        source: sharedFolderHandle ? 'shared' : 'local',
        isAuto: false,
        sourceEventId: `project-note:${projectId}:${noteId}`,
        deletedAt: null
      };
      await nexusApi.posts.saveRecord(post);
    }

    async function removeProjectNoteFromGlobalFeed(projectId, noteId) {
      await nexusApi.posts.remove(getProjectNotePostId(projectId, noteId), { system: true, silent: true });
    }

    async function syncProjectNoteGlobalFeed(projectId, noteId) {
      const state = await getProjectState(projectId);
      if (!state?.project) return;
      const note = getProjectNotesForState(state).find((item) => String(item.noteId || '') === String(noteId || ''));
      if (!note) {
        await removeProjectNoteFromGlobalFeed(projectId, noteId);
        return;
      }
      if (note.shareToGlobalFeed && !note.archivedAt) {
        await upsertProjectNoteGlobalFeedPost(projectId, state, note);
      } else {
        await removeProjectNoteFromGlobalFeed(projectId, note.noteId);
      }
    }

    const currentProjectNoteTarget = (noteId) => ({ projectId: currentProjectId, noteId: String(noteId || '') });

    /** Note commencée dans l'ancienne fenêtre et jamais enregistrée : elle est reprise une fois. */
    async function openNewProjectNote() {
      const key = `${PROJECT_NOTE_DRAFT_STORAGE_KEY}:${currentProjectId}:new`;
      const draft = JSON.parse(localStorage.getItem(key) || 'null');
      localStorage.removeItem(key);
      if (!draft) {
        await itemsRuntime.createNote(currentProjectId);
        return;
      }
      const { savedAt, ...note } = draft;
      const created = await nexusApi.notes.create(note, { projectId: currentProjectId });
      if (!created.ok) return;
      await itemsRuntime.openNote({ projectId: created.projectId, noteId: created.note.noteId });
      await refreshNoteViews(created);
      showToast('Votre brouillon est devenu une note');
    }

    /** Écrans à redessiner quand une modification de note apparaît ou est retirée. */
    function renderNoteViews(projectId) {
      if (isGlobalNotesViewActive()) void renderGlobalNotes();
      else if (projectId && projectId === currentProjectId) projectScreenRuntime.render();
    }

    async function refreshNoteViews({ projectId }) {
      if (projectId && projectId === currentProjectId) {
        currentProjectState = await getProjectState(projectId);
        projectScreenRuntime.render();
      }
      if (isGlobalNotesViewActive()) await renderGlobalNotes();
      if (isGlobalFeedViewActive()) await renderGlobalFeed();
    }

    async function convertProjectNoteToTask(noteId) {
      if (!currentProjectId) return;
      const state = await getProjectState(currentProjectId);
      if (!state?.project) return;
      const note = getProjectNotesForState(state).find((item) => String(item.noteId || '') === String(noteId || ''));
      if (!note) return;
      if (!canManageProjectNote(note, state)) {
        showToast('Action non autorisée');
        return;
      }
      const title = String(note.title || '').trim() || 'Tâche issue d’une note';
      const created = await nexusApi.tasks.create(
        {
          title,
          description: String(note.content || '').trim(),
          status: 'todo',
          urgency: 'medium',
          dueDate: null,
          requestDate: toYmd(new Date()),
          assignee: '',
          assignees: [],
          theme: String(note.theme || (Array.isArray(note.tags) && note.tags.length > 0 ? note.tags[0] : 'General') || 'General'),
          subtasks: [],
          attachments: []
        },
        { projectId: currentProjectId }
      );
      if (!created.ok) return;
      const linked = await nexusApi.notes.update(currentProjectNoteTarget(note.noteId), {
        linkedTaskIds: Array.from(new Set([...(note.linkedTaskIds || []), created.task.taskId]))
      });
      if (!linked.ok) return;
      await refreshNoteViews(linked);
      showToast('Tâche créée depuis la note');
    }

    function getGlobalNotePostId(noteId) {
      return `global-note-${String(noteId || '').trim()}`;
    }

    function canManageGlobalNote(note) {
      if (!note) return false;
      if (isAppAdmin(currentUser?.userId)) return true;
      return String(note.createdBy || '').trim() === String(currentUser?.userId || '').trim();
    }

    function normalizeGlobalNoteVisibility(value) {
      return String(value || '').trim().toLowerCase() === 'transverse' ? 'transverse' : 'private';
    }

    function sanitizeFilenameSegment(value) {
      return coreSanitizeFilenameSegment(value);
    }

    const ZIP_EPOCH_DATE = new Date(1980, 0, 1, 0, 0, 0);

    function toZipDosDateTime(ts) {
      const date = Number.isFinite(Number(ts)) && Number(ts) > 0 ? new Date(Number(ts)) : new Date();
      const safe = date.getFullYear() < 1980 ? ZIP_EPOCH_DATE : date;
      const year = Math.max(1980, safe.getFullYear());
      const month = safe.getMonth() + 1;
      const day = safe.getDate();
      const hours = safe.getHours();
      const minutes = safe.getMinutes();
      const seconds = Math.floor(safe.getSeconds() / 2);
      const dosTime = (hours << 11) | (minutes << 5) | seconds;
      const dosDate = ((year - 1980) << 9) | (month << 5) | day;
      return { dosTime, dosDate };
    }

    function buildCrc32Table() {
      const table = new Uint32Array(256);
      for (let i = 0; i < 256; i += 1) {
        let c = i;
        for (let j = 0; j < 8; j += 1) {
          c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        }
        table[i] = c >>> 0;
      }
      return table;
    }

    const ZIP_CRC32_TABLE = buildCrc32Table();

    function crc32(bytes) {
      let crc = 0xffffffff;
      for (let i = 0; i < bytes.length; i += 1) {
        crc = ZIP_CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
      }
      return (crc ^ 0xffffffff) >>> 0;
    }

    function concatUint8Arrays(chunks) {
      const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
      const out = new Uint8Array(total);
      let offset = 0;
      chunks.forEach((chunk) => {
        out.set(chunk, offset);
        offset += chunk.length;
      });
      return out;
    }

    function toUint8(value) {
      if (value instanceof Uint8Array) return value;
      if (value instanceof ArrayBuffer) return new Uint8Array(value);
      return new TextEncoder().encode(String(value ?? ''));
    }

    function buildZipStoreArchive(files) {
      const localChunks = [];
      const centralChunks = [];
      let offset = 0;
      files.forEach((file) => {
        const name = String(file?.name || '').trim();
        if (!name) return;
        const nameBytes = new TextEncoder().encode(name);
        const dataBytes = toUint8(file.data);
        const crc = crc32(dataBytes);
        const { dosTime, dosDate } = toZipDosDateTime(file.mtime || Date.now());

        const localHeader = new Uint8Array(30 + nameBytes.length);
        const localView = new DataView(localHeader.buffer);
        localView.setUint32(0, 0x04034b50, true);
        localView.setUint16(4, 20, true);
        localView.setUint16(6, 0, true);
        localView.setUint16(8, 0, true);
        localView.setUint16(10, dosTime, true);
        localView.setUint16(12, dosDate, true);
        localView.setUint32(14, crc, true);
        localView.setUint32(18, dataBytes.length, true);
        localView.setUint32(22, dataBytes.length, true);
        localView.setUint16(26, nameBytes.length, true);
        localView.setUint16(28, 0, true);
        localHeader.set(nameBytes, 30);
        localChunks.push(localHeader, dataBytes);

        const centralHeader = new Uint8Array(46 + nameBytes.length);
        const centralView = new DataView(centralHeader.buffer);
        centralView.setUint32(0, 0x02014b50, true);
        centralView.setUint16(4, 20, true);
        centralView.setUint16(6, 20, true);
        centralView.setUint16(8, 0, true);
        centralView.setUint16(10, 0, true);
        centralView.setUint16(12, dosTime, true);
        centralView.setUint16(14, dosDate, true);
        centralView.setUint32(16, crc, true);
        centralView.setUint32(20, dataBytes.length, true);
        centralView.setUint32(24, dataBytes.length, true);
        centralView.setUint16(28, nameBytes.length, true);
        centralView.setUint16(30, 0, true);
        centralView.setUint16(32, 0, true);
        centralView.setUint16(34, 0, true);
        centralView.setUint16(36, 0, true);
        centralView.setUint32(38, 0, true);
        centralView.setUint32(42, offset, true);
        centralHeader.set(nameBytes, 46);
        centralChunks.push(centralHeader);

        offset += localHeader.length + dataBytes.length;
      });

      const centralDirectory = concatUint8Arrays(centralChunks);
      const endHeader = new Uint8Array(22);
      const endView = new DataView(endHeader.buffer);
      endView.setUint32(0, 0x06054b50, true);
      endView.setUint16(4, 0, true);
      endView.setUint16(6, 0, true);
      endView.setUint16(8, centralChunks.length, true);
      endView.setUint16(10, centralChunks.length, true);
      endView.setUint32(12, centralDirectory.length, true);
      endView.setUint32(16, offset, true);
      endView.setUint16(20, 0, true);

      return concatUint8Arrays([...localChunks, centralDirectory, endHeader]);
    }

    // ========================================
    // FONCTIONS UTILITAIRES EXPORT PDF/DOCX
    // ========================================

    /**
     * Échappe les caractères spéciaux XML
     * @param {string} text - Texte à échapper
     * @returns {string} Texte sécurisé pour XML
     */
    function escapeXml(text) {
      const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&apos;'
      };
      return String(text || '').replace(/[&<>"']/g, (c) => map[c]);
    }

    /**
     * Convertit une chaîne base64 en Uint8Array
     * @param {string} base64 - Chaîne base64 à convertir
     * @returns {Uint8Array} Tableau d'octets
     */
    function base64ToUint8Array(base64) {
      try {
        const cleaned = String(base64 || '').replace(/\s/g, '');
        // Limite 5MB (base64 ~1.37x binaire, donc ~6.7MB encodé)
        if (cleaned.length > 6700000) {
          console.warn('Image trop volumineuse (> 5MB), ignorée');
          return new Uint8Array(0);
        }
        const binaryString = atob(cleaned);
        const bytes = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) {
          bytes[i] = binaryString.charCodeAt(i);
        }
        return bytes;
      } catch (error) {
        console.error('Erreur décodage base64:', error);
        return new Uint8Array(0);
      }
    }

    /**
     * Extrait l'extension depuis une data URL
     * @param {string} dataUrl - URL de données (data:image/png;base64,...)
     * @returns {string} Extension (png, jpg, gif, etc.)
     */
    function getMimeExtension(dataUrl) {
      const match = String(dataUrl || '').match(/data:image\/([^;]+);/);
      if (!match) return 'png';
      const type = match[1].toLowerCase();
      return type === 'jpeg' ? 'jpg' : type;
    }

    // ========================================
    // EXPORT DOCX - TEMPLATES XML
    // ========================================

    /**
     * Génère le fichier [Content_Types].xml
     * @param {Array} images - Liste des images (métadonnées)
     * @returns {string} Contenu XML
     */
    function generateContentTypesXml(images = []) {
      const imageExtensions = new Set();
      images.forEach(img => {
        const ext = (img.filename || '').split('.').pop().toLowerCase();
        if (ext) imageExtensions.add(ext);
      });

      let imageDefaults = '';
      imageExtensions.forEach(ext => {
        const mimeType = ext === 'png' ? 'image/png' :
                        ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' :
                        ext === 'gif' ? 'image/gif' : 'image/png';
        imageDefaults += `<Default Extension="${ext}" ContentType="${mimeType}"/>`;
      });

      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${imageDefaults}
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;
    }

    /**
     * Génère le fichier _rels/.rels
     * @returns {string} Contenu XML
     */
    function generateRootRelsXml() {
      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;
    }

    /**
     * Génère le fichier word/document.xml
     * @param {object} noteData - {title, author, dateFormatted, tags}
     * @param {string} wordMLContent - Contenu WordML converti
     * @returns {string} Contenu XML
     */
    function generateDocumentXml(noteData, wordMLContent) {
      const { title, author, dateFormatted, theme, tags } = noteData;
      const themeText = String(theme || '').trim();
      const tagsText = Array.isArray(tags) ? tags.map(t => '#' + t).join(' ') : '';

      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
            xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
            xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
            xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
            xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:body>
    <w:p>
      <w:pPr><w:pStyle w:val="Title"/></w:pPr>
      <w:r><w:t>${escapeXml(title)}</w:t></w:r>
    </w:p>
    <w:p>
      <w:r>
        <w:rPr><w:sz w:val="20"/><w:color w:val="666666"/></w:rPr>
        <w:t>${escapeXml(author)} | ${escapeXml(dateFormatted)}</w:t>
      </w:r>
    </w:p>
    ${themeText ? `<w:p><w:r><w:rPr><w:sz w:val="20"/><w:color w:val="0f766e"/></w:rPr><w:t>Thématique: ${escapeXml(themeText)}</w:t></w:r></w:p>` : ''}
    ${tagsText ? `<w:p><w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:t>${escapeXml(tagsText)}</w:t></w:r></w:p>` : ''}
    ${wordMLContent}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;
    }

    /**
     * Génère le fichier word/_rels/document.xml.rels
     * @param {Array} relationships - Liste des relations {id, type, target}
     * @returns {string} Contenu XML
     */
    function generateDocumentRelsXml(relationships = []) {
      const relsXml = relationships.map(rel =>
        `<Relationship Id="${rel.id}" Type="${rel.type}" Target="${rel.target}"/>`
      ).join('\n  ');

      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  ${relsXml}
</Relationships>`;
    }

    /**
     * Génère le fichier word/styles.xml
     * @returns {string} Contenu XML
     */
    function generateStylesXml() {
      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:qFormat/>
    <w:pPr><w:spacing w:after="160"/></w:pPr>
    <w:rPr><w:sz w:val="22"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Title">
    <w:name w:val="Title"/>
    <w:basedOn w:val="Normal"/>
    <w:qFormat/>
    <w:pPr><w:spacing w:before="240" w:after="120"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="32"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="Heading 1"/>
    <w:basedOn w:val="Normal"/>
    <w:qFormat/>
    <w:pPr><w:spacing w:before="240" w:after="120"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="28"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="Heading 2"/>
    <w:basedOn w:val="Normal"/>
    <w:qFormat/>
    <w:pPr><w:spacing w:before="200" w:after="100"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="24"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading3">
    <w:name w:val="Heading 3"/>
    <w:basedOn w:val="Normal"/>
    <w:qFormat/>
    <w:pPr><w:spacing w:before="160" w:after="80"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="22"/></w:rPr>
  </w:style>
</w:styles>`;
    }

    // ========================================
    // EXPORT DOCX - CONVERTISSEUR HTML→WORDML
    // ========================================

    /**
     * Extrait les images d'un contenu HTML
     * @param {string} htmlContent - Contenu HTML
     * @returns {Array} Liste des images {index, rId, filename, mimeType, base64, width, height}
     */
    function extractImagesFromHtml(htmlContent) {
      const parser = new DOMParser();
      const doc = parser.parseFromString(`<div>${htmlContent}</div>`, 'text/html');
      const images = [];

      doc.querySelectorAll('img').forEach((img, index) => {
        const src = img.getAttribute('src');
        if (!src) return;

        if (src.startsWith('data:')) {
          const match = src.match(/^data:([^;]+);base64,(.+)$/);
          if (match) {
            const mimeType = match[1];
            const base64Data = match[2];
            const extension = getMimeExtension(src);

            images.push({
              index,
              rId: `rId${index + 5}`,
              filename: `image${index + 1}.${extension}`,
              mimeType,
              base64: base64Data,
              width: img.width || 400,
              height: img.height || 300,
              element: img
            });

            // Marquer l'élément pour la conversion
            img.setAttribute('data-docx-rid', `rId${index + 5}`);
          }
        }
      });

      return images;
    }

    /**
     * Génère le WordML pour une image
     * @param {object} image - Métadonnées image
     * @returns {string} WordML de l'image
     */
    function generateImageWordML(image) {
      // Redimensionner proportionnellement si trop grand
      const maxWidthPx = 600;
      const maxHeightPx = 800;

      let width = image.width;
      let height = image.height;

      if (width > maxWidthPx) {
        height = Math.round(height * maxWidthPx / width);
        width = maxWidthPx;
      }
      if (height > maxHeightPx) {
        width = Math.round(width * maxHeightPx / height);
        height = maxHeightPx;
      }

      // Conversion en EMU (914400 EMU = 1 pouce, 96 DPI)
      const widthEmu = Math.round(width * 9525);
      const heightEmu = Math.round(height * 9525);

      return `
<w:p>
  <w:r>
    <w:drawing>
      <wp:inline>
        <wp:extent cx="${widthEmu}" cy="${heightEmu}"/>
        <wp:docPr id="${image.index + 1}" name="${escapeXml(image.filename)}"/>
        <a:graphic>
          <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
            <pic:pic>
              <pic:nvPicPr>
                <pic:cNvPr id="${image.index + 1}" name="${escapeXml(image.filename)}"/>
                <pic:cNvPicPr/>
              </pic:nvPicPr>
              <pic:blipFill>
                <a:blip r:embed="${image.rId}"/>
                <a:stretch><a:fillRect/></a:stretch>
              </pic:blipFill>
              <pic:spPr>
                <a:xfrm>
                  <a:off x="0" y="0"/>
                  <a:ext cx="${widthEmu}" cy="${heightEmu}"/>
                </a:xfrm>
                <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
              </pic:spPr>
            </pic:pic>
          </a:graphicData>
        </a:graphic>
      </wp:inline>
    </w:drawing>
  </w:r>
</w:p>`;
    }

    /**
     * Convertit du HTML en WordML (WordProcessingML)
     * @param {string} htmlContent - Contenu HTML Quill
     * @returns {object} {wordML, images, relationships}
     */
    function convertHtmlToWordML(htmlContent) {
      const parser = new DOMParser();
      const doc = parser.parseFromString(`<div>${htmlContent}</div>`, 'text/html');
      const root = doc.body.firstElementChild;

      // Extraire les images
      const images = extractImagesFromHtml(htmlContent);
      const relationships = images.map(img => ({
        id: img.rId,
        type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
        target: `media/${img.filename}`
      }));

      const wordMLParagraphs = [];

      // Fonction récursive de conversion
      function processNode(node, context = {}) {
        if (!node) return [];

        const nodeName = node.nodeName ? node.nodeName.toLowerCase() : '';

        // Texte brut
        if (node.nodeType === Node.TEXT_NODE) {
          const text = node.textContent || '';
          if (!text.trim()) return [];
          return [`<w:r>${context.format || ''}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`];
        }

        // Éléments inline avec formatage
        if (nodeName === 'strong' || nodeName === 'b') {
          const newFormat = (context.format || '') + '<w:rPr><w:b/></w:rPr>';
          return Array.from(node.childNodes).flatMap(child => processNode(child, { ...context, format: newFormat }));
        }

        if (nodeName === 'em' || nodeName === 'i') {
          const newFormat = (context.format || '') + '<w:rPr><w:i/></w:rPr>';
          return Array.from(node.childNodes).flatMap(child => processNode(child, { ...context, format: newFormat }));
        }

        if (nodeName === 'u') {
          const newFormat = (context.format || '') + '<w:rPr><w:u w:val="single"/></w:rPr>';
          return Array.from(node.childNodes).flatMap(child => processNode(child, { ...context, format: newFormat }));
        }

        if (nodeName === 's' || nodeName === 'strike') {
          const newFormat = (context.format || '') + '<w:rPr><w:strike/></w:rPr>';
          return Array.from(node.childNodes).flatMap(child => processNode(child, { ...context, format: newFormat }));
        }

        // Image
        if (nodeName === 'img') {
          const rId = node.getAttribute('data-docx-rid');
          if (rId) {
            const img = images.find(i => i.rId === rId);
            if (img) {
              return [generateImageWordML(img)];
            }
          }
          return [];
        }

        // Paragraphe
        if (nodeName === 'p') {
          const runs = Array.from(node.childNodes).flatMap(child => processNode(child, context));
          if (runs.length === 0) return ['<w:p><w:r><w:t> </w:t></w:r></w:p>'];
          return [`<w:p>${runs.join('')}</w:p>`];
        }

        // Titres
        if (nodeName === 'h1') {
          const runs = Array.from(node.childNodes).flatMap(child => processNode(child, context));
          return [`<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr>${runs.join('')}</w:p>`];
        }

        if (nodeName === 'h2') {
          const runs = Array.from(node.childNodes).flatMap(child => processNode(child, context));
          return [`<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr>${runs.join('')}</w:p>`];
        }

        if (nodeName === 'h3') {
          const runs = Array.from(node.childNodes).flatMap(child => processNode(child, context));
          return [`<w:p><w:pPr><w:pStyle w:val="Heading3"/></w:pPr>${runs.join('')}</w:p>`];
        }

        // Listes non ordonnées
        if (nodeName === 'ul') {
          return Array.from(node.children).flatMap((li, idx) => {
            if (li.nodeName.toLowerCase() === 'li') {
              const runs = Array.from(li.childNodes).flatMap(child => processNode(child, context));
              return [`<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>${runs.join('')}</w:p>`];
            }
            return [];
          });
        }

        // Listes ordonnées
        if (nodeName === 'ol') {
          return Array.from(node.children).flatMap((li, idx) => {
            if (li.nodeName.toLowerCase() === 'li') {
              const runs = Array.from(li.childNodes).flatMap(child => processNode(child, context));
              return [`<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr></w:pPr>${runs.join('')}</w:p>`];
            }
            return [];
          });
        }

        // Saut de ligne
        if (nodeName === 'br') {
          return ['<w:r><w:br/></w:r>'];
        }

        // Conteneur générique (div, span, etc.)
        return Array.from(node.childNodes).flatMap(child => processNode(child, context));
      }

      // Traiter tous les enfants du root
      Array.from(root.childNodes).forEach(node => {
        const paragraphs = processNode(node);
        wordMLParagraphs.push(...paragraphs);
      });

      // Si aucun contenu, ajouter un paragraphe vide
      if (wordMLParagraphs.length === 0) {
        wordMLParagraphs.push('<w:p><w:r><w:t>Cette note ne contient aucun contenu.</w:t></w:r></w:p>');
      }

      return {
        wordML: wordMLParagraphs.join('\n'),
        images,
        relationships
      };
    }

    /** Document Word complet ; `noteData` : `{ title, author, dateFormatted, theme, tags }`. */
    function buildDocx(noteData, contentHtml) {
      const { wordML, images, relationships } = convertHtmlToWordML(contentHtml);
      const mtime = Date.now();
      return buildZipStoreArchive([
        { name: '[Content_Types].xml', data: generateContentTypesXml(images), mtime },
        { name: '_rels/.rels', data: generateRootRelsXml(), mtime },
        { name: 'word/document.xml', data: generateDocumentXml(noteData, wordML), mtime },
        { name: 'word/styles.xml', data: generateStylesXml(), mtime },
        ...(images.length ? [{ name: 'word/_rels/document.xml.rels', data: generateDocumentRelsXml(relationships), mtime }] : []),
        ...images.map((image) => ({ name: `word/media/${image.filename}`, data: base64ToUint8Array(image.base64), mtime }))
      ]);
    }

    // ========================================
    // EXPORT DOCX - FONCTION PRINCIPALE
    // ========================================

    async function upsertGlobalNoteFeedPost(note) {
      const noteId = String(note?.noteId || '').trim();
      if (!noteId) return;
      const postId = getGlobalNotePostId(noteId);
      const existing = await getDecrypted('globalPosts', postId, 'postId');
      const title = String(note?.title || '').trim() || 'Note transverse';
      const content = String(note?.content || '').trim();
      const authorIdentity = resolveKnownUserIdentity(
        String(note?.createdBy || ''),
        String(note?.createdByName || fallbackDirectoryName(note?.createdBy || ''))
      );
      const post = {
        postId,
        authorUserId: String(note?.createdBy || currentUser?.userId || ''),
        authorName: String(authorIdentity?.name || note?.createdByName || currentUser?.name || 'Utilisateur'),
        content: `🗒️ ${title}${content ? `\n\n${content}` : ''}`,
        mentions: [],
        refs: [{ type: 'global-note', id: noteId, label: title }],
        createdAt: Number(existing?.createdAt || note?.createdAt || Date.now()) || Date.now(),
        updatedAt: Date.now(),
        source: sharedFolderHandle ? 'shared' : 'local',
        isAuto: false,
        sourceEventId: `global-note:${noteId}`,
        deletedAt: null
      };
      await nexusApi.posts.saveRecord(post);
    }

    async function removeGlobalNoteFromFeed(noteId) {
      await nexusApi.posts.remove(getGlobalNotePostId(noteId), { system: true, silent: true });
    }

    async function syncGlobalNoteFeed(note) {
      const shouldPublish = normalizeGlobalNoteVisibility(note.visibility) === 'transverse'
        && !Number(note.archivedAt || 0)
        && note.shareToGlobalFeed === true;
      if (shouldPublish) {
        await upsertGlobalNoteFeedPost(note);
      } else {
        await removeGlobalNoteFromFeed(note.noteId);
      }
    }

    /** Les fichiers joints à une note hors projet sont lus par les mêmes personnes qu'elle, sauf s'ils servent ailleurs. */
    async function followNoteSharing(note) {
      const sharingMode = normalizeGlobalNoteVisibility(note.visibility) === 'transverse' ? 'shared' : 'private';
      for (const id of note.linkedDocIds || []) {
        const doc = await nexusApi.documents.get(id);
        const isElsewhere = (doc?.linkedNoteIds || []).some((noteId) => noteId !== note.noteId);
        if (doc && doc.sharingMode !== sharingMode && !(sharingMode === 'private' && isElsewhere)) await nexusApi.documents.update(id, { sharingMode }, { silent: true });
      }
    }

    /** Après l'enregistrement d'une note : documents liés et Fil d'info. */
    async function syncNoteLinks({ projectId, note, removed }, changes) {
      if (projectId) {
        await (removed ? removeProjectNoteFromGlobalFeed(projectId, note.noteId) : syncProjectNoteGlobalFeed(projectId, note.noteId));
        return;
      }
      if (removed || 'linkedDocIds' in changes) await syncGlobalNoteLinkedDocuments(note.noteId, removed ? [] : note.linkedDocIds);
      if (!removed && 'visibility' in changes) await followNoteSharing(note);
      await (removed ? removeGlobalNoteFromFeed(note.noteId) : syncGlobalNoteFeed(note));
    }

    async function migrateLegacyInlineGlobalNoteAttachmentsOnce() {
      if (globalNotesInlineDocsMigrationDone) return;
      globalNotesInlineDocsMigrationDone = true;
      try {
        if (localStorage.getItem(GLOBAL_NOTES_INLINE_DOCS_MIGRATION_KEY) === '1') return;
      } catch (_) {}
      const notes = await getAllDecrypted('globalNotes', 'noteId');
      if (!Array.isArray(notes) || notes.length === 0) {
        try { localStorage.setItem(GLOBAL_NOTES_INLINE_DOCS_MIGRATION_KEY, '1'); } catch (_) {}
        return;
      }
      const docs = await getAllDecrypted('globalDocs', 'id');
      const docsById = new Map((Array.isArray(docs) ? docs : [])
        .map((doc) => [String(doc?.id || '').trim(), doc])
        .filter(([id]) => !!id));
      let changedCount = 0;
      for (const note of notes) {
        const noteId = String(note?.noteId || '').trim();
        if (!noteId) continue;
        const rawContentHtml = String(note?.contentHtml || '').trim();
        const inlineDocIds = extractLinkedGlobalDocIdsFromHtml(rawContentHtml);
        const cleanedContentHtml = sanitizeRichTextHtmlPreserve(stripInlineAttachedDocumentBlocksFromHtml(rawContentHtml));
        const cleanedContentText = getProjectDescriptionPlainText(cleanedContentHtml);
        const storedLinked = Array.isArray(note?.linkedDocIds)
          ? note.linkedDocIds.map((id) => String(id || '').trim()).filter(Boolean)
          : [];
        const inferredLinked = (Array.isArray(docs) ? docs : [])
          .filter((doc) => Array.isArray(doc?.linkedNoteIds) && doc.linkedNoteIds.map((id) => String(id || '').trim()).includes(noteId))
          .map((doc) => String(doc?.id || '').trim())
          .filter(Boolean);
        const mergedLinked = Array.from(new Set([...storedLinked, ...inlineDocIds, ...inferredLinked]));
        const htmlChanged = cleanedContentHtml !== rawContentHtml;
        const linksChanged = mergedLinked.length !== storedLinked.length
          || mergedLinked.some((id) => !storedLinked.includes(id));
        if (!htmlChanged && !linksChanged) continue;
        const updatedNote = {
          ...note,
          contentHtml: cleanedContentHtml,
          content: cleanedContentText,
          linkedDocIds: mergedLinked
        };
        await putEncrypted('globalNotes', updatedNote, 'noteId');
        await syncGlobalNoteLinkedDocuments(noteId, mergedLinked);
        for (const docId of inlineDocIds) {
          const row = docsById.get(String(docId || '').trim());
          if (!row) continue;
          const currentLinks = Array.isArray(row?.linkedNoteIds)
            ? row.linkedNoteIds.map((id) => String(id || '').trim()).filter(Boolean)
            : [];
          if (!currentLinks.includes(noteId)) {
            await putEncrypted('globalDocs', {
              ...row,
              linkedNoteIds: Array.from(new Set([...currentLinks, noteId])),
              updatedAt: Date.now()
            }, 'id');
          }
        }
        changedCount += 1;
      }
      try { localStorage.setItem(GLOBAL_NOTES_INLINE_DOCS_MIGRATION_KEY, '1'); } catch (_) {}
      if (changedCount > 0) {
        showToast(`Nettoyage notes globales: ${changedCount} note(s) migrée(s)`);
      }
    }

    async function renderGlobalNotes() {
      await listsRuntime.render('notes');
    }

    async function resolveUserRowsByIds(userIds = []) {
      const ids = Array.from(new Set((userIds || []).map(id => String(id || '').trim()).filter(Boolean)));
      if (ids.length === 0) return [];
      const users = await getAllDecrypted('users', 'userId');
      const usersById = new Map((users || []).map(user => [String(user.userId || ''), user]));
      const directory = await getAllDecrypted('directoryUsers', 'userId');
      const directoryById = new Map((directory || []).map(user => [String(user.userId || ''), user]));
      return ids.map((userId) => {
        const user = usersById.get(userId) || directoryById.get(userId);
        return {
          userId,
          displayName: String(user?.name || '').trim() || fallbackDirectoryName(userId)
        };
      });
    }

    async function resolveTaskSelectedGroupContext(state, rawGroupValue = '') {
      const rawValue = String(rawGroupValue || '').trim();
      if (!state?.project || !rawValue) return null;
      if (rawValue.startsWith('global:')) {
        const groupKey = rawValue.slice('global:'.length);
        const globalGroup = (groupCatalog || []).find(group => String(group.groupKey || '') === groupKey);
        if (!globalGroup) return null;
        return {
          scope: 'global',
          groupKey,
          groupId: null,
          groupName: String(globalGroup.name || '').trim(),
          groupDescription: String(globalGroup.description || '').trim(),
          memberUserIds: Array.from(new Set((globalGroup.memberUserIds || []).map(id => String(id || '').trim()).filter(Boolean)))
        };
      }
      const projectGroup = (state.groups || []).find(group => group.groupId === rawValue);
      const groupName = String(projectGroup?.name || '').trim();
      const linkedUserGroup = (state.userGroups || []).find(group =>
        group.groupId === rawValue || (groupName && normalizeSearch(group.name) === normalizeSearch(groupName))
      );
      return {
        scope: 'project',
        groupKey: normalizeCatalogKey(groupName),
        groupId: rawValue,
        groupName,
        groupDescription: String(projectGroup?.description || '').trim(),
        memberUserIds: Array.from(new Set((linkedUserGroup?.memberUserIds || []).map(id => String(id || '').trim()).filter(Boolean)))
      };
    }

    /** Associe un groupe au projet, avec ses membres ; renvoie les champs à écrire dans la tâche, ou `null`. */
    async function joinTaskGroup(projectId, groupValue) {
      const context = await resolveTaskSelectedGroupContext(await getProjectState(projectId), groupValue);
      if (!context) {
        showToast('Groupe introuvable. Rechargez et réessayez.');
        return null;
      }
      const joined = await nexusApi.groups.join(projectId, {
        groupId: context.groupId, name: context.groupName, description: context.groupDescription, members: await resolveUserRowsByIds(context.memberUserIds)
      });
      if (!joined.ok) return null;
      if (joined.addedCount) showToast(`${joined.addedCount} membre(s) du groupe ajouté(s) au projet`);
      return { groupId: joined.group.groupId, groupName: context.groupName };
    }

    async function listTaskGroupMembers(state, groupValue) {
      const context = await resolveTaskSelectedGroupContext(state, groupValue);
      return (await resolveUserRowsByIds(context?.memberUserIds)).map(({ userId, displayName }) => ({ userId, name: displayName }));
    }

    async function renderMemberSelectOptions(state, selectId) {
      const select = document.getElementById(selectId);
      if (!select) return;
      const members = await getProjectMembersResolved(state);
      select.innerHTML = members.map(member => `
        <option value="${escapeHtml(member.userId)}">${escapeHtml(member.displayNameResolved)}</option>
      `).join('');
    }

    async function renderProjectGroupMemberSelect(state) {
      await renderMemberSelectOptions(state, 'group-members-input');
    }

    function getMyProjectRole(state = currentProjectState) {
      if (!state?.project || !currentUser?.userId) return null;
      if (isSuperAdmin()) return 'owner';
      const member = (state?.members || []).find(m => m.userId === currentUser?.userId);
      if (member?.role) return member.role;
      const isRemoved = (state.removedMembers || []).some((m) => m.userId === currentUser.userId);
      if (!isRemoved && state.project.createdBy && state.project.createdBy === currentUser.userId) return 'owner';
      return null;
    }

    function normalizeProjectRole(role) {
      return getProjectRoleMeta(role).baseRole;
    }

    function hasProjectRole(state = currentProjectState) {
      return Boolean(getMyProjectRole(state));
    }

    function isProjectOwner(state = currentProjectState) {
      return normalizeProjectRole(getMyProjectRole(state)) === 'owner';
    }

    function isProjectManagerOrOwner(state = currentProjectState) {
      const role = normalizeProjectRole(getMyProjectRole(state));
      return role === 'owner' || role === 'manager';
    }

    /** Un projet archivé pour tous se consulte, mais ne se modifie plus avant sa restauration. */
    function isProjectReadOnly(state = currentProjectState) {
      return Boolean(state?.project?.archivedForAllAt);
    }

    function canEditProjectMeta(state = currentProjectState) {
      return !isProjectReadOnly(state) && isProjectManagerOrOwner(state);
    }

    function canManageProjectDocument(doc, state = currentProjectState) {
      if (isProjectReadOnly(state)) return false;
      return canEditProjectMeta(state) || Boolean(doc?.createdBy && doc.createdBy === currentUser?.userId);
    }

    function canDeleteProjectMeta(state = currentProjectState) {
      return isProjectOwner(state);
    }

    function canCreateTaskInProject(state = currentProjectState) {
      return !isProjectReadOnly(state) && hasProjectRole(state);
    }

    function canEditTaskInProject(task, state = currentProjectState) {
      if (!task || isProjectReadOnly(state)) return false;
      if (isProjectManagerOrOwner(state)) return true;
      return task.createdBy === currentUser?.userId;
    }

    function canChangeTaskStatus(task, state = currentProjectState) {
      if (!task || isProjectReadOnly(state)) return false;
      if (canEditTaskInProject(task, state)) return true;
      const assigneeEntries = getTaskAssigneeEntries(task, state);
      if (assigneeEntries.some(a => a.userId && a.userId === currentUser?.userId)) return true;
      const me = normalizeSearch(currentUser?.name || '');
      return assigneeEntries.some(a => normalizeSearch(a.name || '') === me);
    }

    function canDeleteTaskInProject(task, state = currentProjectState) {
      if (!task || isProjectReadOnly(state)) return false;
      if (isProjectManagerOrOwner(state)) return true;
      return task.createdBy === currentUser?.userId;
    }

    function canSendProjectMessage(state = currentProjectState) {
      return !isProjectReadOnly(state) && hasProjectRole(state);
    }

    function canEditProjectMessage(msg, state = currentProjectState) {
      if (!msg || isProjectReadOnly(state)) return false;
      if (isProjectManagerOrOwner(state)) return true;
      return msg.author === currentUser?.userId;
    }

    function canDeleteProjectMessage(msg, state = currentProjectState) {
      return canEditProjectMessage(msg, state);
    }

    function canReadProjectActivity(state = currentProjectState) {
      return isProjectManagerOrOwner(state);
    }

    /** Son propre rôle ne se change pas ; un manager n'agit que sur les simples membres, sans pouvoir les promouvoir. */
    function canManageProjectMember(member, nextRole, state = currentProjectState) {
      if (member.userId === currentUser?.userId || isProjectReadOnly(state)) return false;
      if (isProjectOwner(state)) return true;
      return canManageProjectCollaboration(state) && member.role === 'member' && (nextRole || 'member') === 'member';
    }

    function canManageProjectCollaboration(state = currentProjectState) {
      return !isProjectReadOnly(state) && isProjectManagerOrOwner(state);
    }

    function getGroupNameById(state, groupId) {
      if (!groupId) return '';
      const group = (state?.groups || []).find(g => g.groupId === groupId);
      return group?.name || '';
    }

    function getTaskGroupName(task, state = currentProjectState) {
      if (!task) return '';
      if (task.groupName) return String(task.groupName);
      return getGroupNameById(state, task.groupId);
    }

    function getTaskFeature(task, state = currentProjectState) {
      if (!task || !state) return null;
      const featureId = String(task.featureId || '').trim();
      if (!featureId) return null;
      const feature = (state.features || []).find((item) => String(item?.featureId || '').trim() === featureId);
      if (!feature) return null;
      if (String(feature.status || '').trim().toLowerCase() === 'archived') return null;
      return feature;
    }

    function getTaskFeatureName(task, state = currentProjectState) {
      const feature = getTaskFeature(task, state);
      return feature ? String(feature.name || '').trim() : '';
    }

    function getTaskEpic(task, state = currentProjectState) {
      const feature = getTaskFeature(task, state);
      if (!feature || !state) return null;
      const epicId = String(feature.epicId || '').trim();
      if (!epicId) return null;
      const epic = (state.epics || []).find((item) => String(item?.epicId || '').trim() === epicId);
      if (!epic) return null;
      if (String(epic.status || '').trim().toLowerCase() === 'archived') return null;
      return epic;
    }

    function getTaskEpicName(task, state = currentProjectState) {
      const epic = getTaskEpic(task, state);
      return epic ? String(epic.name || '').trim() : '';
    }

    function getTaskAssigneeEntries(task, state = currentProjectState) {
      if (!task) return [];
      const memberMap = new Map((state?.members || []).map(m => [m.userId, m.displayName || '']));
      if (Array.isArray(task.assignees) && task.assignees.length > 0) {
        const dedup = [];
        const seen = new Set();
        task.assignees.forEach((entry) => {
          const agentId = String(entry?.agentId || '').trim();
          const userId = String(entry?.userId || '').trim();
          const fallbackName = userId ? (memberMap.get(userId) || '') : '';
          const resolvedKnownName = userId ? resolveKnownUserIdentity(userId, String(entry?.name || fallbackName || '').trim()).name : '';
          const name = String(resolvedKnownName || entry?.name || fallbackName || (agentId ? `Agent ${agentId.slice(0, 8)}` : '')).trim();
          const email = String(entry?.email || '').trim().toLowerCase();
          const key = `${agentId}|${userId}|${normalizeSearch(name)}|${email}`;
          if (!agentId && !userId && !name) return;
          if (seen.has(key)) return;
          seen.add(key);
          dedup.push({ agentId: agentId || null, userId: userId || null, name, email });
        });
        return dedup;
      }
      const member = (state?.members || []).find(m => m.userId === task.assigneeUserId);
      const legacyName = task.assignee || member?.displayName || '';
      if (!task.assigneeUserId && !legacyName) return [];
      const parsedLegacy = parseAssigneeToken(legacyName);
      const resolvedLegacyName = task.assigneeUserId
        ? resolveKnownUserIdentity(task.assigneeUserId, String(parsedLegacy?.name || legacyName || '').trim()).name
        : String(parsedLegacy?.name || legacyName || '').trim();
      return [{
        userId: task.assigneeUserId || null,
        name: String(resolvedLegacyName || '').trim(),
        email: String(parsedLegacy?.email || '').trim().toLowerCase()
      }];
    }

    function getTaskAssigneeNames(task, state = currentProjectState) {
      return getTaskAssigneeEntries(task, state)
        .map(a => String(a.name || '').trim())
        .filter(Boolean);
    }

    function getTaskAssigneeName(task, state = currentProjectState, firstOnly = false) {
      const names = getTaskAssigneeNames(task, state);
      if (names.length === 0) return '';
      return firstOnly ? names[0] : names.join(', ');
    }

    function getTaskAssigneeAllocationKind(task, state = currentProjectState) {
      const entries = getTaskAssigneeEntries(task, state);
      let hasAgent = false;
      let hasMember = false;
      entries.forEach((entry) => {
        if (String(entry?.agentId || '').trim()) {
          hasAgent = true;
          return;
        }
        if (String(entry?.userId || '').trim()) {
          hasMember = true;
        }
      });
      if (hasAgent && hasMember) return 'mixed';
      if (hasAgent) return 'agent';
      if (hasMember) return 'member';
      return 'none';
    }

    /** `members`, `agents`, `mixed`, ou `person:` suivi de l'identifiant (à défaut, du nom) d'un responsable. */
    function matchesTaskAssigneeFilter(task, state, filter) {
      if (filter.startsWith('person:')) {
        return getTaskAssigneeEntries(task, state).some(({ userId, agentId, name }) => filter === `person:${userId || agentId || name}`);
      }
      const kind = { members: 'member', agents: 'agent', mixed: 'mixed' }[filter];
      return !kind || getTaskAssigneeAllocationKind(task, state) === kind;
    }

    function buildGlobalTaskRef(task) {
      return encodeURIComponent(JSON.stringify({
        sourceType: task?.sourceType || '',
        sourceProjectId: task?.sourceProjectId || null,
        taskId: task?.taskId || null,
        id: task?.id || null
      }));
    }

    function buildTaskCompletionFxQueueKey(payload = {}) {
      const sourceType = payload.sourceType === 'standalone' ? 'standalone' : 'project';
      const projectId = sourceType === 'project' ? String(payload.projectId || '').trim() : '';
      const entityId = String(payload.entityId || '').trim();
      return `${sourceType}::${projectId}::${entityId}`;
    }

    function queueTaskCompletionFx(payload = {}) {
      const entityId = String(payload.entityId || payload.taskId || payload.id || '').trim();
      if (!entityId) return;
      const sourceType = payload.sourceType === 'standalone' ? 'standalone' : 'project';
      const projectId = sourceType === 'project' ? String(payload.projectId || currentProjectId || '').trim() : '';
      const eventTs = Number(payload.eventTs || Date.now()) || Date.now();
      if (Date.now() - eventTs > TASK_COMPLETION_FX_MAX_EVENT_AGE_MS) return;
      const entry = {
        sourceType,
        projectId,
        entityId,
        queuedAt: Date.now()
      };
      taskCompletionFxQueue.set(buildTaskCompletionFxQueueKey(entry), entry);
    }

    function playTaskCompletionFx(anchorEl) {
      if (!(anchorEl instanceof HTMLElement)) return;
      const emote = document.createElement('span');
      emote.className = 'task-completion-fx-emote';
      emote.textContent = '👍';
      emote.setAttribute('aria-hidden', 'true');
      const driftX = (Math.random() * 52) - 26;
      emote.style.setProperty('--task-fx-drift-x', `${driftX.toFixed(1)}px`);
      anchorEl.appendChild(emote);
      requestAnimationFrame(() => {
        emote.classList.add('is-active');
      });
      emote.addEventListener('animationend', () => {
        emote.remove();
      }, { once: true });
    }

    function flushTaskCompletionFxQueue() {
      if (!taskCompletionFxQueue.size) return;
      const now = Date.now();
      for (const [queueKey, payload] of taskCompletionFxQueue.entries()) {
        if (!payload || (now - Number(payload.queuedAt || 0) > TASK_COMPLETION_FX_QUEUE_TTL_MS)) {
          taskCompletionFxQueue.delete(queueKey);
          continue;
        }
        const sourceType = payload.sourceType === 'standalone' ? 'standalone' : 'project';
        const candidates = Array.from(document.querySelectorAll('.task-completion-fx-anchor')).filter((node) => {
          if (!(node instanceof HTMLElement)) return false;
          if (String(node.dataset.taskEntityId || '').trim() !== payload.entityId) return false;
          if (String(node.dataset.taskSourceType || '').trim() !== sourceType) return false;
          if (sourceType === 'project') {
            return String(node.dataset.taskProjectId || '').trim() === String(payload.projectId || '').trim();
          }
          return true;
        });
        if (!candidates.length) continue;
        playTaskCompletionFx(candidates[0]);
        taskCompletionFxQueue.delete(queueKey);
      }
    }

    function parseGlobalTaskRef(ref) {
      try {
        return JSON.parse(decodeURIComponent(ref || ''));
      } catch {
        return null;
      }
    }

    async function resolveGlobalTaskFromRef(ref) {
      const parsed = parseGlobalTaskRef(ref);
      if (!parsed) return null;
      if (parsed.sourceType === 'standalone' && parsed.id) {
        const task = await getDecrypted('globalTasks', parsed.id, 'id');
        if (!task) return null;
        return { task, sourceType: 'standalone' };
      }
      if (parsed.sourceType === 'project' && parsed.sourceProjectId && parsed.taskId) {
        const state = await getProjectState(parsed.sourceProjectId);
        if (!state?.project) return null;
        const task = (state.tasks || []).find(t => t.taskId === parsed.taskId);
        if (!task) return null;
        return { task, state, sourceType: 'project', projectId: parsed.sourceProjectId };
      }
      return null;
    }

    function normalizeTaskSubtasks(task) {
      const subtasks = Array.isArray(task?.subtasks) ? task.subtasks : [];
      return subtasks
        .map((item, index) => {
          if (typeof item === 'string') {
            return { id: `subtask-${index}`, text: item, done: false };
          }
          return {
            id: String(item?.id || `subtask-${index}`),
            text: String(item?.text || item?.label || item?.title || '').trim(),
            done: Boolean(item?.done)
          };
        })
        .filter(item => item.text);
    }

    function normalizeTaskRecurringConfig(rawConfig) {
      const cfg = rawConfig && typeof rawConfig === 'object' ? rawConfig : {};
      const enabled = !!cfg.enabled;
      if (!enabled) return null;
      const rawFrequency = String(cfg.frequency || cfg.type || '').trim();
      const frequency = ['weekly', 'monthly', 'yearly'].includes(rawFrequency)
        ? rawFrequency
        : 'weekly';
      const interval = Math.max(1, Number.parseInt(String(cfg.interval || '1'), 10) || 1);
      const startDate = /^\d{4}-\d{2}-\d{2}$/.test(String(cfg.startDate || '')) ? String(cfg.startDate) : toYmd(new Date());
      const rawEndType = String(cfg.endType || '').trim();
      const mappedEndType = rawEndType === 'never'
        ? 'infinite'
        : rawEndType === 'date'
          ? 'until'
          : rawEndType === 'occurrences'
            ? 'count'
            : rawEndType;
      const endType = ['infinite', 'count', 'until'].includes(mappedEndType)
        ? mappedEndType
        : 'infinite';
      const rawDays = Array.isArray(cfg.days) ? cfg.days : [];
      const weekdays = Array.isArray(cfg.weekdays)
        ? [...new Set(cfg.weekdays.map((v) => Number.parseInt(String(v), 10)).filter((v) => Number.isInteger(v) && v >= 0 && v <= 6))]
        : [...new Set(rawDays.map((v) => Number.parseInt(String(v), 10)).filter((v) => Number.isInteger(v) && v >= 0 && v <= 6))];
      const monthDays = Array.isArray(cfg.monthDays)
        ? [...new Set(cfg.monthDays.map((v) => Number.parseInt(String(v), 10)).filter((v) => Number.isInteger(v) && v >= 1 && v <= 31))]
        : [...new Set(rawDays.map((v) => Number.parseInt(String(v), 10)).filter((v) => Number.isInteger(v) && v >= 1 && v <= 31))];
      const rawYearDates = Array.isArray(cfg.yearDates) ? cfg.yearDates : (Array.isArray(cfg.dates) ? cfg.dates : []);
      const yearDates = [...new Set(rawYearDates.map((v) => String(v || '').trim()).filter((v) => /^\d{2}-\d{2}$/.test(v)))];
      const normalized = {
        enabled: true,
        frequency,
        interval,
        weekdays: frequency === 'weekly' ? (weekdays.length ? weekdays : [1]) : [],
        monthDays: frequency === 'monthly' ? (monthDays.length ? monthDays : [1]) : [],
        yearDates: frequency === 'yearly' ? (yearDates.length ? yearDates : ['01-01']) : [],
        endType,
        startDate
      };
      if (endType === 'count') {
        normalized.endCount = Math.max(1, Number.parseInt(String((cfg.endCount ?? cfg.count) || '10'), 10) || 10);
      } else if (endType === 'until') {
        const endDateRaw = String(cfg.endDate || cfg.untilDate || '');
        normalized.endDate = /^\d{4}-\d{2}-\d{2}$/.test(endDateRaw)
          ? endDateRaw
          : startDate;
      }
      return normalized;
    }

    function shouldIgnoreInlineActivationKeydown(target, trigger) {
      if (!(target instanceof Element) || !(trigger instanceof Element)) return true;
      if (trigger.querySelector('.task-detail-inline-editor-wrap')) return true;
      if (target.closest('input, textarea, select, button, a[href], [contenteditable="true"], [contenteditable=""]')) return true;
      return false;
    }

    function renderTaskDescriptionToElement(task = {}, targetEl = null) {
      if (!targetEl) return;
      const html = sanitizeRichTextHtmlPreserve(task.descriptionHtml || '');
      if (html) {
        targetEl.innerHTML = html;
        return;
      }
      targetEl.textContent = applyProfanityFilterToText(String(task.description || '').trim()) || 'Aucune description.';
    }

    function mapTaskStatusToProjectStatus(taskStatus = '') {
      const status = String(taskStatus || '').trim();
      if (status === 'termine') return 'termine';
      if (status === 'todo') return 'planifie';
      return 'en-cours';
    }

    async function askTaskConversion(taskRef) {
      const resolved = await resolveGlobalTaskFromRef(taskRef);
      if (!resolved?.task) return showToast('Tâche introuvable');
      const { task, state } = resolved;
      const isInProject = resolved.sourceType === 'project';
      if (isInProject && !canEditTaskInProject(task, state)) return showToast('Action non autorisée');
      const sharingMode = task.sharingMode || (isInProject && state.project.sharingMode);
      const answer = await window.TaskMDAUI.ask({
        title: 'Convertir la tâche en projet',
        text: `Tâche : ${task.title} (${isInProject ? state.project.name : 'hors projet'})`,
        fields: [
          { name: 'projectName', label: 'Nom du projet', value: task.title, required: true },
          { name: 'isShared', label: 'Partager avec l’équipe', type: 'checkbox', value: sharingMode === 'shared' },
          { name: 'archiveSource', label: 'Archiver la tâche', type: 'checkbox', value: true }
        ],
        confirmLabel: 'Convertir'
      });
      if (!answer) return undefined;
      return convertTaskToProject(taskRef, { ...answer, sharingMode: answer.isShared ? 'shared' : 'private' });
    }

    /** Annule une conversion : le projet créé est supprimé, la tâche archivée revient. */
    async function undoTaskConversion(projectId, taskRef, archivedTask) {
      const removed = await nexusApi.projects.remove(projectId);
      if (!removed.ok) return;
      const restored = archivedTask && await nexusApi.tasks.update(taskRef, {
        status: archivedTask.status || 'todo', completedAt: archivedTask.completedAt || null, archivedAt: null, convertedProjectId: null, convertedAt: null
      }, { system: true });
      if (isProjectDisplayed(projectId)) showDashboard();
      await refreshProjectViews({ projectId });
      if (restored?.ok) await refreshTaskViews(restored);
    }

    async function convertTaskToProject(taskRef, options = {}) {
      const resolved = await resolveGlobalTaskFromRef(taskRef);
      if (!resolved?.task) {
        showToast('Tâche introuvable');
        return;
      }
      const task = resolved.task;
      const sourceType = resolved.sourceType;
      const sourceState = sourceType === 'project' ? resolved.state : null;
      if (sourceType === 'project' && !canEditTaskInProject(task, sourceState)) {
        showToast('Action non autorisée');
        return;
      }

      const suggestedName = String(task.title || '').trim() || 'Nouveau projet';
      const projectName = String(options?.projectName || suggestedName).trim();
      if (!projectName) return;

      const archiveSourceTask = options?.archiveSource === true;

      const projectId = `project-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const sourceProject = sourceState?.project || null;
      const sharingMode = normalizeSharingMode(
        options?.sharingMode || task.sharingMode || sourceProject?.sharingMode || 'private',
        'private'
      );
      const readAccess = String(sourceProject?.readAccess || 'private') === 'public' ? 'public' : 'private';
      const descriptionHtml = sanitizeProjectDescriptionHtml(
        String(task.descriptionHtml || task.description || '').trim()
      );
      const assignees = Array.isArray(task.assignees) && task.assignees.length > 0
        ? task.assignees
        : getTaskAssigneeEntries(task, sourceState);
      const preparedAssignees = assignees
        .map((entry) => ({
          agentId: entry?.agentId ? String(entry.agentId).trim() : null,
          userId: entry?.userId ? String(entry.userId).trim() : null,
          name: String(entry?.name || '').trim(),
          email: String(entry?.email || '').trim()
        }))
        .filter((entry) => entry.agentId || entry.userId || entry.name || entry.email);
      const primaryAssignee = preparedAssignees[0] || { userId: null, name: '', email: '' };
      const firstTaskId = uuidv4();
      const firstGroupName = String(task.groupName || getTaskGroupName(task, sourceState) || '').trim();
      const firstGroupId = firstGroupName ? uuidv4() : null;

      let sharedKeyHex = null;
      let sending = null;
      try {
        await runWithLoading(async () => {
          if (sharingMode === 'shared') {
            const sharedKey = await window.TaskMDACrypto.generateSharedKey();
            sharedKeyHex = await window.TaskMDACrypto.exportSharedKey(sharedKey);
            await putEncrypted('sharedKeys', {
              projectId,
              sharedKey: sharedKeyHex,
              passphrase: null,
              createdAt: Date.now()
            }, 'projectId');
          }

          const created = await nexusApi.projects.create({
            name: projectName,
            description: descriptionHtml,
            status: mapTaskStatusToProjectStatus(task.status || ''),
            readAccess,
            sharingMode,
            joinPassphrase: null
          }, {
            projectId,
            silent: true,
            groups: firstGroupId ? [{ groupId: firstGroupId, name: firstGroupName, description: 'Groupe importé depuis une tâche convertie' }] : []
          });
          if (!created.ok) throw new Error(created.message);

          const { event: createTaskEvent } = await nexusApi.tasks.create(
            {
              taskId: firstTaskId,
              createdBy: task.createdBy || currentUser.userId,
              title: task.title || 'Tâche convertie',
              assignee: primaryAssignee.name || '',
              assigneeUserId: primaryAssignee.userId || null,
              assignees: preparedAssignees,
              description: getProjectDescriptionPlainText(descriptionHtml).trim() || String(task.description || '').trim(),
              descriptionHtml: descriptionHtml || '',
              requestDate: task.requestDate || null,
              dueDate: task.dueDate || null,
              status: task.status || 'todo',
              urgency: task.urgency || 'medium',
              theme: String(task.theme || '').trim(),
              groupId: firstGroupId,
              groupName: firstGroupName || null,
              subtasks: normalizeTaskSubtasks(task),
              attachments: await copyAttachmentsToProject(task.attachments || [], projectId)
            },
            { projectId, system: true, share: false }
          );

          if (sharingMode === 'shared') {
            const bootstrapEvents = [
              ...created.events,
              createTaskEvent
            ];
            sending = syncProjectBootstrapToSharedSpace(projectId, sharedKeyHex, bootstrapEvents);
          }

          if (archiveSourceTask) {
            await nexusApi.tasks.archive(taskRef, {
              system: true,
              changes: { convertedProjectId: projectId, convertedAt: Date.now() }
            });
          }
        });

        await taskSheetRuntime.close();
        await refreshHome();
        if (isProjectsListViewActive()) {
          await renderProjects();
        }
        if (isGlobalTasksViewActive()) {
          await renderGlobalTasks();
        }
        if (resolved.sourceType === 'project' && currentProjectId === resolved.projectId) {
          await showProjectDetail(currentProjectId);
        }
        await showProjectDetail(projectId);
        window.TaskMDAUI.showUndo('Tâche convertie en projet', {
          undo: async () => {
            await sending;
            await undoTaskConversion(projectId, taskRef, archiveSourceTask ? task : null);
          }
        });
      } catch (error) {
        console.error('Task convert to project failed:', error);
        showToast('❌ Conversion impossible');
      }
    }

    async function openGlobalTaskDetails(taskRef) {
      void closeOtherSheets(taskSheetRuntime);
      await taskSheetRuntime.open(taskRef);
    }

    async function openProjectTaskDetails(taskId) {
      await openGlobalTaskDetails(buildGlobalTaskRef({ sourceType: 'project', sourceProjectId: currentProjectId, taskId }));
    }

    async function collectProjectRecipientEmails(state = currentProjectState, options = {}) {
      const recipients = new Set();
      const includeInvites = options.includeInvites !== false;
      const includeProjectAssignees = options.includeProjectAssignees === true;
      const task = options.task || null;

      if (includeInvites) {
        (state?.invites || []).forEach((inv) => {
          const email = String(inv?.email || '').trim().toLowerCase();
          if (inv?.status === 'declined') return;
          if (isValidEmailAddress(email)) recipients.add(email);
        });
      }

      const users = await getAllDecrypted('users', 'userId');
      const directoryUsers = await getAllDecrypted('directoryUsers', 'userId');
      const emailByUserId = new Map();
      (directoryUsers || []).forEach((user) => {
        const id = String(user?.userId || '').trim();
        const email = String(user?.email || '').trim().toLowerCase();
        if (id && isValidEmailAddress(email)) emailByUserId.set(id, email);
      });
      (users || []).forEach((user) => {
        const id = String(user?.userId || '').trim();
        const email = String(user?.email || '').trim().toLowerCase();
        if (id && isValidEmailAddress(email)) emailByUserId.set(id, email);
      });

      (state?.members || []).forEach((member) => {
        const memberEmail = String(member?.email || '').trim().toLowerCase();
        if (isValidEmailAddress(memberEmail)) recipients.add(memberEmail);
        const mapped = emailByUserId.get(String(member?.userId || '').trim());
        if (mapped) recipients.add(mapped);
      });

      const addAssigneeEmail = (entry) => {
        if (!entry) return;
        const directEmail = String(entry?.email || '').trim().toLowerCase();
        if (isValidEmailAddress(directEmail)) recipients.add(directEmail);
        const mappedById = emailByUserId.get(String(entry?.userId || '').trim());
        if (mappedById) recipients.add(mappedById);
        const parsedFromName = parseAssigneeToken(entry?.name || '');
        if (isValidEmailAddress(parsedFromName?.email || '')) {
          recipients.add(String(parsedFromName.email).toLowerCase());
        }
      };

      if (task) {
        getTaskAssigneeEntries(task, state).forEach(addAssigneeEmail);
      } else if (includeProjectAssignees) {
        (state?.tasks || []).forEach((projectTask) => {
          getTaskAssigneeEntries(projectTask, state).forEach(addAssigneeEmail);
        });
      }

      return Array.from(recipients);
    }

    function normalizeMailText(value) {
      return String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[’‘]/g, "'")
        .replace(/[“”]/g, '"')
        .replace(/\u2026/g, '...');
    }

    function openMailto({ to = [], cc = [], bcc = [], subject = '', body = '' }) {
      const normalizeCsv = (value) => (Array.isArray(value) ? value.join(',') : String(value || ''));
      const toValue = normalizeCsv(to);
      const ccValue = normalizeCsv(cc);
      const bccValue = normalizeCsv(bcc);
      // Outlook/clients Windows can misread UTF-8 percent-encoding in mailto.
      // We normalize to ASCII-safe text to avoid mojibake in generated drafts.
      const safeSubject = normalizeMailText(subject);
      const safeBody = normalizeMailText(body);
      const queryParts = [];
      if (ccValue) queryParts.push(`cc=${encodeURIComponent(ccValue)}`);
      if (bccValue) queryParts.push(`bcc=${encodeURIComponent(bccValue)}`);
      queryParts.push(`subject=${encodeURIComponent(safeSubject)}`);
      queryParts.push(`body=${encodeURIComponent(safeBody)}`);
      const mailto = `mailto:${encodeURIComponent(toValue)}?${queryParts.join('&')}`;
      window.location.href = mailto;
    }

    async function sendCollaborativeAttachEmail() {
      if (!currentProjectId) return;
      const state = await getProjectState(currentProjectId, { ignoreAccessCheck: true });
      if (!state?.project) {
        showToast('Projet introuvable');
        return;
      }
      if (normalizeSharingMode(state.project.sharingMode, 'private') !== 'shared') {
        showToast('Ce projet n\'est pas en mode collaboratif');
        return;
      }
      const recipients = await collectProjectRecipientEmails(state, { includeProjectAssignees: false });
      if (!recipients.length) {
        showToast('Aucun destinataire email trouvé');
        return;
      }
      const includePassphrase = !!document.getElementById('project-attach-email-include-passphrase')?.checked;
      const sharedKeyData = await getDecrypted('sharedKeys', currentProjectId, 'projectId');
      const passphrase = String(sharedKeyData?.passphrase || state.project?.joinPassphrase || '').trim();
      const creatorIdentity = resolveKnownUserIdentity(
        String(state.project?.createdBy || ''),
        String(state.project?.createdByName || fallbackDirectoryName(state.project?.createdBy || ''))
      );
      const creatorName = String(creatorIdentity?.name || state.project?.createdByName || fallbackDirectoryName(state.project?.createdBy || '') || 'Utilisateur').trim();
      const subject = `[NEXUS MDA] Rattachement projet collaboratif: ${state.project?.name || currentProjectId}`;
      if (includePassphrase && !passphrase) {
        showToast('Ce projet n’a pas de phrase secrète : ses membres reçoivent une invitation dans l’application');
        return;
      }
      const hasInvitations = ['ready', 'locked'].includes(teamExchange.getState());
      if (!hasInvitations && !passphrase) {
        showToast('L’administrateur doit d’abord choisir un mot de passe d’équipe (Réglages › Dossier partagé)');
        return;
      }
      const bodyLines = [
        'Bonjour,',
        '',
        `Vous pouvez rejoindre le projet partagé "${state.project?.name || 'Projet'}".`,
        `Créé par : ${creatorName}`,
        ''
      ];
      if (hasInvitations) {
        bodyLines.push('Ouvrez NEXUS MDA et reliez le dossier partagé : une invitation s\'affiche en haut de l\'écran, cliquez sur « Rejoindre ».', '');
      }
      if (passphrase) {
        bodyLines.push(
          'Avec la phrase secrète : ouvrez Réglages › Dossier partagé, cliquez sur « Saisir une phrase secrète » et saisissez la phrase du projet.',
          includePassphrase ? `Phrase secrète : ${passphrase}` : 'Phrase secrète : envoyée séparément.',
          ''
        );
      }
      bodyLines.push('Cordialement,', String(currentUser?.name || 'Équipe projet'));
      openMailto({ to: '', bcc: recipients, subject, body: bodyLines.join('\n') });
      showToast(`Email préparé (${recipients.length} destinataire(s) en BCC)`);
    }

    window.sendInvitationEmail = async (inviteId) => {
      await projectMembersDomainRuntime?.sendInvitationEmail?.(inviteId);
    };
    window.updateInviteStatus = async (inviteId, status) => {
      await projectMembersDomainRuntime?.updateInviteStatus?.(inviteId, status);
    };
    window.selectProjectGroup = (groupId) => {
      projectMembersDomainRuntime?.selectProjectGroup?.(groupId);
    };
    window.deleteProjectGroup = async (groupId) => {
      await projectMembersDomainRuntime?.deleteProjectGroup?.(groupId);
    };
    window.removeProjectTheme = async (theme) => {
      await projectMembersDomainRuntime?.removeProjectTheme?.(theme);
    };

    function renderProjectHierarchy(state) {
      const container = document.getElementById('project-hierarchy-panel');
      if (!container) return;
      const canManage = canManageProjectCollaboration(state);
      if (!window.TaskMDAHierarchy?.renderProjectHierarchyPanel) {
        container.innerHTML = '<p class="text-sm text-slate-500">Module hiérarchie non disponible.</p>';
        return;
      }
      container.innerHTML = window.TaskMDAHierarchy.renderProjectHierarchyPanel({
        state,
        canManage,
        escapeHtml
      });
    }

    /** Après une écriture sur les chantiers et lots ; un refus est déjà signalé par l'API. */
    async function showHierarchyChange(result, message) {
      if (!result.ok) return;
      currentProjectState = await getProjectState(currentProjectId);
      renderProjectHierarchy(currentProjectState);
      projectScreenRuntime.render();
      showToast(message);
    }

    async function createProjectEpic() {
      const name = document.getElementById('project-epic-name-input').value;
      await showHierarchyChange(await nexusApi.epics.create(currentProjectId, { name }), 'Chantier créé');
    }

    async function createProjectFeature() {
      const name = document.getElementById('project-feature-name-input').value;
      const epicId = document.getElementById('project-feature-epic-select').value;
      await showHierarchyChange(await nexusApi.features.create(currentProjectId, { name, epicId }), 'Lot créé');
    }

    async function editProjectEpicPrompt(epicIdEncoded) {
      const epicId = decodeURIComponent(epicIdEncoded);
      const epic = (currentProjectState.epics || []).find((item) => item.epicId === epicId);
      const answer = await window.TaskMDAUI.ask({
        title: 'Renommer le chantier',
        fields: [{ name: 'name', label: 'Nom', value: epic?.name || '', required: true }],
        confirmLabel: 'Renommer'
      });
      if (!answer?.name) return;
      await showHierarchyChange(await nexusApi.epics.update(currentProjectId, epicId, { name: answer.name }), 'Chantier mis à jour');
    }

    async function deleteProjectEpic(epicIdEncoded) {
      const epicId = decodeURIComponent(epicIdEncoded);
      const epic = (currentProjectState.epics || []).find((item) => item.epicId === epicId);
      if (!await window.TaskMDAUI.askDelete(`Supprimer le chantier « ${epic?.name || 'Chantier'} » ? Ses lots seront détachés.`)) return;
      await showHierarchyChange(await nexusApi.epics.remove(currentProjectId, epicId), 'Chantier supprimé');
    }

    async function openProjectFeatureEditor(featureIdEncoded) {
      if (!currentProjectId || !currentProjectState) return;
      if (!canManageProjectCollaboration(currentProjectState)) {
        showToast('Action non autorisée');
        return;
      }
      const featureId = decodeURIComponent(String(featureIdEncoded || ''));
      const feature = (currentProjectState.features || []).find((item) => String(item?.featureId || '') === featureId);
      if (!feature) {
        showToast('Lot introuvable');
        return;
      }
      const editor = document.getElementById('project-feature-editor');
      const idInput = document.getElementById('project-feature-edit-id');
      const nameInput = document.getElementById('project-feature-edit-name');
      const descInput = document.getElementById('project-feature-edit-description');
      const epicInput = document.getElementById('project-feature-edit-epic');
      if (!editor || !idInput || !nameInput || !descInput || !epicInput) {
        showToast('Éditeur de lot indisponible');
        return;
      }
      idInput.value = featureId;
      nameInput.value = String(feature.name || '');
      descInput.value = String(feature.description || '');
      epicInput.value = String(feature.epicId || '');
      editor.classList.remove('hidden');
      nameInput.focus();
      nameInput.select();
    }

    function cancelProjectFeatureEditor() {
      const editor = document.getElementById('project-feature-editor');
      const idInput = document.getElementById('project-feature-edit-id');
      const nameInput = document.getElementById('project-feature-edit-name');
      const descInput = document.getElementById('project-feature-edit-description');
      const epicInput = document.getElementById('project-feature-edit-epic');
      if (idInput) idInput.value = '';
      if (nameInput) nameInput.value = '';
      if (descInput) descInput.value = '';
      if (epicInput) epicInput.value = '';
      if (editor) editor.classList.add('hidden');
    }

    async function saveProjectFeatureEditor() {
      const [featureId, name, description, epicId] = ['id', 'name', 'description', 'epic']
        .map((field) => document.getElementById(`project-feature-edit-${field}`).value.trim());
      await showHierarchyChange(await nexusApi.features.update(currentProjectId, featureId, { name, description, epicId: epicId || null }), 'Lot mis à jour');
    }

    async function deleteProjectFeature(featureIdEncoded) {
      const featureId = decodeURIComponent(featureIdEncoded);
      const feature = (currentProjectState.features || []).find((item) => item.featureId === featureId);
      if (!await window.TaskMDAUI.askDelete(`Supprimer le lot « ${feature?.name || 'Lot'} » ? Ses tâches seront détachées.`)) return;
      await showHierarchyChange(await nexusApi.features.remove(currentProjectId, featureId), 'Lot supprimé');
    }

    async function moveFeatureToEpic(featureId, epicId) {
      if (!featureId) return showToast('Sélectionnez un lot');
      await showHierarchyChange(await nexusApi.features.move(currentProjectId, featureId, epicId), 'Lot déplacé');
    }

    async function moveTaskToFeature(taskId, featureId) {
      if (!taskId) return showToast('Sélectionnez une tâche');
      await showHierarchyChange(await nexusApi.features.assignTask(currentProjectId, taskId, featureId), 'Tâche déplacée');
    }

    async function moveFeatureToEpicQuick() {
      await moveFeatureToEpic(document.getElementById('project-hierarchy-move-feature-id').value, document.getElementById('project-hierarchy-move-epic-id').value);
    }

    async function moveTaskToFeatureQuick() {
      await moveTaskToFeature(document.getElementById('project-hierarchy-move-task-id').value, document.getElementById('project-hierarchy-move-task-feature-id').value);
    }

    function allowHierarchyDrop(event) {
      if (!event) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    }

    function startHierarchyDrag(event, idEncoded) {
      event.dataTransfer.setData('text/plain', decodeURIComponent(idEncoded));
      event.dataTransfer.effectAllowed = 'move';
    }

    async function dropFeatureOnEpic(event, epicIdEncoded) {
      event.preventDefault();
      await moveFeatureToEpic(event.dataTransfer.getData('text/plain'), decodeURIComponent(epicIdEncoded));
    }

    async function dropTaskOnFeature(event, featureIdEncoded) {
      event.preventDefault();
      await moveTaskToFeature(event.dataTransfer.getData('text/plain'), decodeURIComponent(featureIdEncoded));
    }

    function uniqueThemeNames(rawThemes) {
      const seen = new Set();
      const out = [];
      (rawThemes || []).forEach((item) => {
        const name = String(item || '').trim();
        if (!name) return;
        const key = normalizeCatalogKey(name);
        if (!key || seen.has(key)) return;
        seen.add(key);
        out.push(name);
      });
      return out.sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }));
    }

    function extractThemeTokens(rawValue) {
      return String(rawValue || '')
        .split(/[;\n,|]+/g)
        .map((value) => String(value || '').trim())
        .filter(Boolean);
    }

    function normalizeTaskThemeValue(rawValue, fallback = 'General') {
      const tokens = uniqueThemeNames(extractThemeTokens(rawValue));
      if (!tokens.length) return String(fallback || 'General').trim() || 'General';
      return tokens.join('; ');
    }

    window.removeProjectMember = async (userId) => {
      await projectMembersDomainRuntime?.removeProjectMember?.(userId);
    };
    window.inviteProjectMember = async (userId) => {
      await projectMembersDomainRuntime?.inviteProjectMember?.(userId);
    };
    window.setProjectMemberRole = async (userId, role) => {
      await projectMembersDomainRuntime?.setProjectMemberRole?.(userId, role);
    };
    window.focusElementById = focusElementById;
    window.createProjectEpic = createProjectEpic;
    window.createProjectFeature = createProjectFeature;
    window.editProjectEpicPrompt = editProjectEpicPrompt;
    window.deleteProjectEpic = deleteProjectEpic;
    window.openProjectFeatureEditor = openProjectFeatureEditor;
    window.saveProjectFeatureEditor = saveProjectFeatureEditor;
    window.cancelProjectFeatureEditor = cancelProjectFeatureEditor;
    window.moveFeatureToEpicQuick = moveFeatureToEpicQuick;
    window.moveTaskToFeatureQuick = moveTaskToFeatureQuick;
    window.allowHierarchyDrop = allowHierarchyDrop;
    window.startHierarchyDrag = startHierarchyDrag;
    window.dropFeatureOnEpic = dropFeatureOnEpic;
    window.dropTaskOnFeature = dropTaskOnFeature;
    window.deleteProjectFeature = deleteProjectFeature;

    function normalizeTaskStatusValue(rawStatus) {
      return coreNormalizeTaskStatusValue(rawStatus);
    }

    /** Ouvre la fiche d'une nouvelle tâche, dans un projet ou hors projet ; `prefill` : valeurs proposées. */
    function composeTask(prefill = {}, projectId = null) {
      void closeOtherSheets(taskSheetRuntime);
      void taskSheetRuntime.compose(prefill, projectId);
    }

    /** Listes proposées dans la fiche de tâche ; `state` est vide hors projet, `isDraft` ajoute le choix du projet. */
    async function loadTaskChoices(state, isDraft) {
      const [{ people, themes }, software, tasks, projects] = await Promise.all([
        loadQuickEntryContext(state), siRuntime.listNames(), getGlobalTasksList(), isDraft ? getAllProjectStates() : [], refreshKnownUsersCache()
      ]);
      const roles = new Map((state?.members || []).map((member) => [member.userId, getProjectRoleLabel(member.role)]));
      const describe = (person) => {
        if (person.agentId) return 'Agent';
        return roles.get(person.userId) || 'Vous';
      };
      const named = new Set(people.map((person) => normalizeSearch(person.name)));
      const colleagues = Array.from(knownUsersCache.values()).filter(({ name }) => name && !named.has(normalizeSearch(name)));
      const projectGroups = state?.groups || [];
      const groupKeys = new Set(projectGroups.map((group) => normalizeCatalogKey(group.name)));
      const lots = (state?.features || []).filter((feature) => feature.status !== 'archived');
      const lotsOf = (epicId) => lots.filter((feature) => (feature.epicId || '') === epicId).map((feature) => [feature.featureId, feature.name || 'Lot']);
      const epics = state?.epics || [];
      const orphans = lots.filter((feature) => !epics.some((epic) => epic.epicId === feature.epicId)).map((feature) => [feature.featureId, feature.name || 'Lot']);
      return {
        people: [
          ...people.map((person) => ({ ...person, label: describe(person) })),
          ...colleagues.map(({ name }) => ({ name, label: 'Collègue' }))
        ],
        groups: state ? [
          ...projectGroups.map((group) => ({ value: group.groupId, name: group.name })),
          ...groupCatalog.filter((group) => group.groupKey && group.name && !groupKeys.has(group.groupKey)).map((group) => ({ value: `global:${group.groupKey}`, name: group.name }))
        ] : [],
        themes: Array.from(new Map(themes.map((theme) => [normalizeSearch(theme), theme])).values()),
        lots: [{ name: '', lots: orphans }, ...epics.map((epic) => ({ name: epic.name, lots: lotsOf(epic.epicId) }))].filter((entry) => entry.lots.length),
        software,
        thirdParties: collectThirdPartyNames(tasks),
        projects: projects.filter(canCreateTaskInProject).map(({ project }) => [project.projectId, project.name])
      };
    }

    /** Thématiques et personnes reconnues par la saisie en une ligne : les mêmes que dans la fiche. */
    async function loadQuickEntryContext(state) {
      const users = state
        ? (await getProjectMembersResolved(state)).map((member) => ({ userId: member.userId, name: member.displayNameResolved }))
        : [{ userId: currentUser.userId, name: currentUser.name }];
      const known = new Set(users.flatMap((user) => [user.userId, normalizeSearch(user.name)]));
      const agents = (await getAllDecrypted('workflowAgents', 'id'))
        .map((agent) => ({
          agentId: agent.id,
          userId: String(agent.metadata?.userId || '').trim() || null,
          name: String(agent.displayName || agent.title || '').trim()
        }))
        .filter((agent) => agent.name && !known.has(agent.userId) && !known.has(normalizeSearch(agent.name)));
      const themes = (state?.themes || []).concat((globalThemeCatalog || []).map((theme) => String(theme?.name || '').trim()).filter(Boolean));
      return { state, themes, people: users.concat(agents) };
    }

    async function createQuickTask(entry, { state }) {
      const assignees = entry.assignees.length ? entry.assignees : [{ userId: currentUser.userId, name: currentUser.name }];
      const created = await nexusApi.tasks.create({
        title: entry.title,
        assignee: assignees[0].name,
        assigneeUserId: assignees[0].userId || null,
        assignees,
        description: '',
        descriptionHtml: '',
        requestDate: toYmd(new Date()),
        dueDate: entry.dueDate,
        deadlineMode: 'date',
        deadlineDate: entry.dueDate,
        urgency: entry.urgency || 'medium',
        theme: normalizeTaskThemeValue(entry.theme || state?.themes?.[0] || ''),
        subtasks: [],
        attachments: [],
        ...(state ? {} : { sharingMode: 'private' })
      }, { projectId: state?.project.projectId });
      if (!created.ok) return false;
      offerTaskUndo('✅ Tâche créée', { undo: () => nexusApi.tasks.remove(created.ref) });
      await refreshTaskViews(created);
      return true;
    }

    function initQuickEntryBars() {
      document.querySelectorAll('[data-quick-entry]').forEach((container) => {
        const inProject = container.dataset.quickEntry === 'project';
        window.TaskMDAQuickEntry.mountBar(container, {
          loadContext: () => loadQuickEntryContext(inProject ? currentProjectState : null),
          create: createQuickTask,
          openForm: (entry) => composeTask(entry, inProject ? currentProjectId : null)
        });
      });
    }

    function renderProjectDescription(descriptionText = '') {
      const descEl = document.getElementById('project-description-display');
      descEl.innerHTML = sanitizeRichTextHtmlPreserve(descriptionText || '');
      const isEmpty = !descEl.textContent.trim() && !descEl.querySelector('img, iframe, video, embed, object');
      descEl.classList.toggle('project-description-empty', isEmpty);
      if (isEmpty) descEl.textContent = currentProjectInlineCanEdit ? 'Cliquez pour décrire le projet.' : 'Aucune description.';
    }

    function resetProjectInlineEditingState() {
      for (const timer of projectInlineDebounceTimers.values()) clearTimeout(timer);
      for (const timer of projectInlineFinalizeTimers.values()) clearTimeout(timer);
      projectInlineDebounceTimers.clear();
      projectInlineFinalizeTimers.clear();
      projectInlineLastSavedValues.clear();
    }

    function normalizeProjectInlineFieldValue(field, rawValue) {
      const value = rawValue === null || rawValue === undefined ? '' : String(rawValue);
      if (field === 'title') return value.trim();
      if (field === 'description') return sanitizeRichTextHtmlPreserve(value || '');
      return value.trim();
    }

    function decorateProjectInlineEditableElement(el, field) {
      if (!el) return;
      el.dataset.inlineProjectField = field;
      el.classList.toggle('task-detail-inline-editable', !!currentProjectInlineCanEdit);
      if (currentProjectInlineCanEdit) {
        el.setAttribute('title', 'Cliquer pour modifier');
        el.setAttribute('tabindex', '0');
        el.setAttribute('role', 'button');
      } else {
        el.removeAttribute('title');
        el.removeAttribute('tabindex');
        el.removeAttribute('role');
      }
    }

    function refreshProjectInlineDisplay(field, value) {
      if (field === 'title') {
        const titleEl = document.getElementById('project-title');
        if (titleEl) {
          titleEl.textContent = String(value || '').trim() || 'Projet';
          decorateProjectInlineEditableElement(titleEl, 'title');
        }
        return;
      }
      if (field === 'description') {
        renderProjectDescription(value || '');
        const descEl = document.getElementById('project-description-display');
        decorateProjectInlineEditableElement(descEl, 'description');
      }
    }

    async function persistProjectInlineField(projectId, field, rawValue, options = {}) {
      const normalizedValue = normalizeProjectInlineFieldValue(field, rawValue);
      const saveKey = `${projectId}::${field}`;
      const signature = `${field}::${normalizedValue}`;
      if (!options.force && projectInlineLastSavedValues.get(saveKey) === signature) return normalizedValue;
      let changes = null;
      if (field === 'title') {
        if (!normalizedValue) return normalizedValue;
        changes = { name: normalizedValue };
      } else if (field === 'description') {
        changes = { description: normalizedValue };
      } else {
        return normalizedValue;
      }

      const saved = await nexusApi.projects.update(projectId, changes);
      if (!saved.ok) throw new Error(saved.message);

      if (currentProjectState?.project && currentProjectState.project.projectId === projectId) {
        currentProjectState = {
          ...currentProjectState,
          project: {
            ...currentProjectState.project,
            ...changes
          }
        };
      }

      projectInlineLastSavedValues.set(saveKey, signature);
      return normalizedValue;
    }

    async function scheduleProjectInlineSave(field, rawValue, options = {}) {
      const projectId = String(currentProjectId || '').trim();
      if (!projectId) return;
      const normalizedValue = normalizeProjectInlineFieldValue(field, rawValue);
      if (projectInlineDebounceTimers.has(field)) {
        clearTimeout(projectInlineDebounceTimers.get(field));
      }
      projectInlineDebounceTimers.set(field, setTimeout(() => {
        setInlineSaveIndicator('project-inline', 'saving');
        runWithoutGlobalLoading(() => persistProjectInlineField(projectId, field, normalizedValue))
          .then(() => setInlineSaveIndicator('project-inline', 'saved'))
          .catch((error) => {
            setInlineSaveIndicator('project-inline', 'error');
            console.error('project inline save failed', error);
          });
      }, options.immediate ? 0 : 220));
      if (projectInlineFinalizeTimers.has(field)) {
        clearTimeout(projectInlineFinalizeTimers.get(field));
      }
      projectInlineFinalizeTimers.set(field, setTimeout(() => {
        setInlineSaveIndicator('project-inline', 'saving');
        runWithoutGlobalLoading(() => persistProjectInlineField(projectId, field, normalizedValue, { force: true }))
          .then(() => setInlineSaveIndicator('project-inline', 'saved'))
          .catch((error) => {
            setInlineSaveIndicator('project-inline', 'error');
            console.error('project inline finalize save failed', error);
          });
      }, 900));
    }

    function startProjectInlineEdit(triggerEl) {
      if (!currentProjectInlineCanEdit || !triggerEl || triggerEl.dataset.inlineEditing === '1') return;
      const field = String(triggerEl.dataset.inlineProjectField || '').trim();
      if (!field) return;
      const stateProject = currentProjectState?.project || {};
      const startValue = field === 'title'
        ? String(stateProject.name || '')
        : String(stateProject.description || '');

      triggerEl.dataset.inlineEditing = '1';
      triggerEl.classList.add('is-inline-editing');
      triggerEl.innerHTML = '';
      const wrap = document.createElement('span');
      wrap.className = 'task-detail-inline-editor-wrap task-detail-inline-block';
      triggerEl.appendChild(wrap);

      let done = false;
      const finish = async (nextValue, commit) => {
        if (done) return;
        done = true;
        triggerEl.dataset.inlineEditing = '0';
        triggerEl.classList.remove('is-inline-editing');

        if (field === 'title') {
          const safeValue = String(nextValue || '').trim() || String(startValue || 'Projet');
          if (commit) {
            if (currentProjectState?.project) currentProjectState.project.name = safeValue;
            await scheduleProjectInlineSave('title', safeValue, { immediate: true });
          } else if (currentProjectState?.project) {
            currentProjectState.project.name = String(startValue || '');
          }
          refreshProjectInlineDisplay('title', safeValue);
          return;
        }

        if (commit) {
          if (currentProjectState?.project) currentProjectState.project.description = String(nextValue || '');
          await scheduleProjectInlineSave('description', String(nextValue || ''), { immediate: true });
          refreshProjectInlineDisplay('description', String(nextValue || ''));
        } else {
          if (currentProjectState?.project) currentProjectState.project.description = String(startValue || '');
          refreshProjectInlineDisplay('description', String(startValue || ''));
        }
      };

      if (field === 'description' && window.Quill && typeof ensureProjectDescriptionQuillEditor === 'function') {
        const editorId = `project-detail-inline-desc-${uuidv4()}`;
        const host = document.createElement('div');
        host.id = editorId;
        host.className = 'task-detail-inline-quill-host';
        wrap.appendChild(host);
        const quill = ensureProjectDescriptionQuillEditor(editorId);
        if (!quill) {
          const fallback = document.createElement('textarea');
          fallback.rows = 8;
          fallback.className = 'task-detail-inline-input task-detail-inline-textarea';
          fallback.value = getProjectDescriptionPlainText(startValue || '');
          wrap.appendChild(fallback);
          fallback.addEventListener('input', () => {
            const html = plainTextToRichHtml(fallback.value || '');
            if (currentProjectState?.project) currentProjectState.project.description = html;
            scheduleProjectInlineSave('description', html).catch((error) => {
              console.error('project inline fallback autosave failed', error);
            });
          });
          fallback.addEventListener('blur', async () => {
            const html = plainTextToRichHtml(fallback.value || '');
            await finish(html, true);
          });
          fallback.addEventListener('keydown', async (event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              await finish(startValue, false);
            }
          });
          requestAnimationFrame(() => fallback.focus());
          return;
        }

        const safeHtml = sanitizeProjectDescriptionHtml(startValue || '');
        quill.clipboard.dangerouslyPasteHTML(safeHtml || '<p><br></p>');
        quill.on('text-change', () => {
          const html = String(quill.root?.innerHTML || '').trim();
          if (currentProjectState?.project) currentProjectState.project.description = html;
          scheduleProjectInlineSave('description', html).catch((error) => {
            console.error('project inline quill autosave failed', error);
          });
        });
        const root = quill.root;
        let interactingWithToolbar = false;
        const toolbar = wrap.querySelector('.ql-toolbar');
        if (toolbar) {
          const markToolbarInteraction = () => {
            interactingWithToolbar = true;
            setTimeout(() => {
              interactingWithToolbar = false;
            }, 0);
          };
          toolbar.addEventListener('pointerdown', markToolbarInteraction);
          toolbar.addEventListener('mousedown', markToolbarInteraction);
        }
        root.addEventListener('keydown', async (event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            await finish(startValue, false);
          }
        });
        wrap.addEventListener('focusout', async (event) => {
          if (interactingWithToolbar) return;
          if (wrap.contains(event.relatedTarget)) return;
          const active = document.activeElement;
          if (active instanceof Element && wrap.contains(active)) return;
          const html = String(quill.root?.innerHTML || '').trim();
          await finish(html, true);
        });
        requestAnimationFrame(() => root.focus());
        return;
      }

      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'task-detail-inline-input';
      input.value = startValue || '';
      wrap.appendChild(input);
      input.addEventListener('input', () => {
        if (currentProjectState?.project) currentProjectState.project.name = String(input.value || '').trim();
        scheduleProjectInlineSave('title', input.value).catch((error) => {
          console.error('project inline title autosave failed', error);
        });
      });
      input.addEventListener('blur', async () => {
        await finish(input.value, true);
      });
      input.addEventListener('keydown', async (event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          await finish(startValue, false);
          return;
        }
        if (event.key === 'Enter') {
          event.preventDefault();
          input.blur();
        }
      });
      requestAnimationFrame(() => {
        input.focus();
        input.select();
      });
    }

    function initProjectInlineEditing(canEdit = false) {
      currentProjectInlineCanEdit = !!canEdit;
      renderProjectDescription(currentProjectState?.project?.description || '');
      const titleEl = document.getElementById('project-title');
      const descEl = document.getElementById('project-description-display');
      decorateProjectInlineEditableElement(titleEl, 'title');
      decorateProjectInlineEditableElement(descEl, 'description');

      const panel = document.getElementById('project-detail');
      if (panel.dataset.inlineProjectEditorBound === '1') return;
      panel.dataset.inlineProjectEditorBound = '1';
      panel.addEventListener('click', (event) => {
        const rawTarget = event.target;
        const clickTarget = rawTarget instanceof Element ? rawTarget : null;
        if (clickTarget?.closest('a[data-inline-ignore], a[href], button')) return;
        const trigger = clickTarget?.closest('[data-inline-project-field]');
        if (!trigger) return;
        if (trigger.querySelector('.task-detail-inline-editor-wrap')) return;
        startProjectInlineEdit(trigger);
      });
      panel.addEventListener('keydown', (event) => {
        const target = event.target instanceof Element ? event.target : null;
        const trigger = target?.closest('[data-inline-project-field]');
        if (!trigger) return;
        if (event.key !== 'Enter' && event.key !== ' ') return;
        if (shouldIgnoreInlineActivationKeydown(target, trigger)) return;
        event.preventDefault();
        startProjectInlineEdit(trigger);
      });
    }

    async function maybeBackfillProjectCreatorIdentity(state) {
      const projectId = String(state?.project?.projectId || state?.projectId || '').trim();
      const creatorId = String(state?.project?.createdBy || '').trim();
      const currentId = String(currentUser?.userId || '').trim();
      const currentName = String(currentUser?.name || '').trim();
      if (!projectId || !creatorId || !currentId || !currentName) return;
      const aliasIds = getCurrentUserIdAliases(currentId);
      if (!aliasIds.has(creatorId)) return;
      // Sous une autre identité, seul un propriétaire peut le faire pour toute l'équipe.
      if (creatorId !== currentId && !isProjectOwner(state)) return;
      if (creatorIdentityBackfillProjects.has(projectId)) return;

      const existingMember = (state?.members || []).find((member) => String(member?.userId || '').trim() === creatorId);
      const existingName = String(existingMember?.displayName || state?.project?.createdByName || '').trim();
      if (existingName && normalizeSearch(existingName) === normalizeSearch(currentName)) return;

      creatorIdentityBackfillProjects.add(projectId);
      try {
        await nexusApi.publish(projectId, EventTypes.ADD_MEMBER, {
          userId: creatorId,
          role: String(existingMember?.role || 'owner'),
          roleKey: existingMember?.roleKey || null,
          roleLabel: existingMember?.roleLabel || null,
          displayName: currentName
        });
        addNotification('Synchronisation', 'Identité créateur synchronisée', projectId, {
          dedupeKey: `creator-identity-backfill:${projectId}`,
          targetView: 'project'
        });
      } catch (error) {
        console.warn('Creator identity backfill failed:', error);
      }
    }

    async function showProjectDetail(projectId, options = {}) {
      const isSameProjectContext = workspaceMode === 'project' && currentProjectId === projectId;
      const shouldResetScroll = options.resetScroll === true
        || (!isSameProjectContext && options.resetScroll !== false);
      if (shouldResetScroll) {
        resetWorkspaceScrollTop();
      }
      workspaceMode = 'project';
      applyWorkspaceWidthMode();
      const previousProjectId = currentProjectId;
      currentProjectId = projectId;
      if (previousProjectId !== projectId) {
        void closeOtherSheets();
        projectScreenRuntime.reset();
        if (activeProjectView === 'team') activeProjectView = 'overview';
      }
      const state = await getProjectState(projectId);
      shellUiRuntime?.closeMobileSidebar?.();

      if (!state || !state.project) {
        showToast('Accès refusé ou projet introuvable');
        showDashboard();
        return;
      }
      if (state.project.deletedAt) {
        showToast('❌ Ce projet a été supprimé');
        showDashboard();
        return;
      }
      await maybeBackfillProjectCreatorIdentity(state);
      const refreshedState = await getProjectState(projectId);
      const effectiveState = refreshedState?.project ? refreshedState : state;
      rememberLastAccessedProjectId(projectId);
      await refreshKnownUsersCache();

      showMainPanel('project-detail');

      // Update project info
      document.getElementById('project-title').textContent = effectiveState.project.name;
      document.getElementById('project-kpi-messages').textContent = String((effectiveState.messages || []).length);
      await renderProjectRgpdCard(effectiveState.project);
      await renderProjectCollaborationPanels(effectiveState, { includeExtended: true });
      renderProjectHierarchy(effectiveState);
      await syncProjectTaxonomyToGlobal(effectiveState);
      await loadHomePinnedProjectId();
      updateProjectPinHeaderButton(projectId);
      renderProjectActions(effectiveState);
      const projectLockWarning = document.getElementById('project-lock-warning');
      if (projectLockWarning) {
        const lock = getProjectResourceLock(state, LOCK_SCOPE_PROJECT, projectId);
        if (lock && String(lock.ownerUserId || '') !== String(currentUser?.userId || '')) {
          projectLockWarning.textContent = `${formatLockOwner(lock)} modifie les informations du projet en ce moment. Les actions destructives sont temporairement bloquées.`;
          projectLockWarning.classList.remove('hidden');
        } else {
          projectLockWarning.textContent = '';
          projectLockWarning.classList.add('hidden');
        }
      }

      currentProjectState = state;
      initProjectInlineEditing(canEditProjectMeta(effectiveState));
      const canSendChat = canSendProjectMessage(state);
      const btnSendMessage = document.getElementById('btn-send-message');
      const messageInput = document.getElementById('message-input');
      const messageFiles = document.getElementById('message-files');
      const btnToggleEmojiPicker = document.getElementById('btn-toggle-emoji-picker');
      const btnToggleMessageFiles = document.getElementById('btn-toggle-message-files');
      if (btnSendMessage) {
        btnSendMessage.disabled = !canSendChat;
        btnSendMessage.classList.toggle('opacity-50', !canSendChat);
        btnSendMessage.title = canSendChat ? '' : 'Réservé aux membres du projet';
      }
      if (messageInput) {
        if ('disabled' in messageInput) messageInput.disabled = !canSendChat;
        if (messageInput.isContentEditable || messageInput.getAttribute('contenteditable') !== null) {
          messageInput.setAttribute('contenteditable', canSendChat ? 'true' : 'false');
          messageInput.setAttribute('aria-disabled', canSendChat ? 'false' : 'true');
        }
        setDiscussionInputPlaceholder(messageInput, canSendChat ? 'Tapez votre message...' : 'Lecture seule (droits insuffisants)');
      }
      if (messageFiles) {
        messageFiles.disabled = !canSendChat;
      }
      if (!canSendChat) {
        toggleProjectMessageFilesPanel(false);
      }
      if (btnToggleEmojiPicker) {
        btnToggleEmojiPicker.disabled = !canSendChat;
        btnToggleEmojiPicker.classList.toggle('opacity-50', !canSendChat);
      }
      if (btnToggleMessageFiles) {
        btnToggleMessageFiles.disabled = !canSendChat;
        btnToggleMessageFiles.classList.toggle('opacity-50', !canSendChat);
      }
      renderMessages(state.messages);
      currentProjectEvents = await getProjectEvents(projectId);
      setProjectView(activeProjectView);
    }

    /** Menu du projet et bandeau d'archivage : seules les actions permises sont proposées. */
    function renderProjectActions(state) {
      const { project } = state;
      const canEdit = canEditProjectMeta(state);
      const isDone = project.status === 'termine';
      const isArchived = Boolean(getProjectArchiveDate(project));
      const canRestore = canRestoreProject(state);
      const setVisible = (id, visible) => document.getElementById(id).classList.toggle('hidden', !visible);
      setVisible('btn-add-task', canCreateTaskInProject(state));
      setVisible('btn-edit-project', canEdit);
      setVisible('btn-mark-project-done', canEdit);
      setVisible('btn-archive-project', !isArchived);
      setVisible('btn-archive-project-all', !isArchived && canEdit && project.sharingMode === 'shared');
      setVisible('btn-delete-project', canDeleteProjectMeta(state));
      setVisible('btn-restore-project', canRestore);
      setVisible('project-archive-notice', isArchived);
      setVisible('project-readonly-banner', isProjectReadOnly(state));
      const [doneIcon, doneLabel] = document.getElementById('btn-mark-project-done').children;
      doneIcon.textContent = isDone ? 'undo' : 'task_alt';
      doneLabel.textContent = isDone ? 'Reprendre le projet' : 'Marquer comme réalisé';
      document.getElementById('btn-restore-project').title = project.archivedForAllAt ? 'Restaurer pour tous les membres' : 'Restaurer le projet';
      document.getElementById('project-overview-badges').textContent = getProjectArchiveLabel(project);
      document.getElementById('project-readonly-banner').textContent = `Projet archivé pour tous : il se consulte, mais ne se modifie plus. ${canRestore
        ? 'Restaurez-le pour y travailler.'
        : 'Un responsable du projet peut le restaurer.'}`;
    }

    /** Après une action sur une tâche : seules les vues de tâches et l'activité du projet affiché sont mises à jour. */
    async function refreshProjectTasks(projectId) {
      const [state, events] = await Promise.all([getProjectState(projectId), getProjectEvents(projectId)]);
      if (currentProjectId !== projectId || !state?.project) return;
      currentProjectState = state;
      currentProjectEvents = events;
      projectScreenRuntime.render();
      renderProjectHierarchy(state);
    }

    const isProjectDisplayed = (projectId) => !!projectId && workspaceMode === 'project' && currentProjectId === projectId;

    function resolveProjectIdInput(projectId, fallbackId = currentProjectId) {
      if (isValidIdbKey(projectId)) return projectId;
      if (projectId && typeof projectId === 'object' && 'preventDefault' in projectId) {
        return fallbackId;
      }
      return fallbackId;
    }

    async function quickAddTaskToProject(projectId) {
      projectId = resolveProjectIdInput(projectId, currentProjectId);
      if (!projectId) return;
      await showProjectDetail(projectId, { resetScroll: true });
      if (!currentProjectState?.project || !canCreateTaskInProject(currentProjectState)) {
        showToast('Création de tâche non autorisée sur ce projet');
        return;
      }
      composeTask({}, projectId);
    }

    async function deleteCurrentProject(projectId = currentProjectId) {
      projectId = resolveProjectIdInput(projectId, currentProjectId);
      if (!projectId) return;
      const project = await nexusApi.projects.get(projectId);
      if (project && !await window.TaskMDAUI.askDelete(`Supprimer définitivement ${project.name || 'ce projet'} ?`)) return;
      const removed = await nexusApi.projects.removeLater(projectId);
      if (!removed.ok) return;
      const commit = async () => {
        if ((await removed.commit()).ok) addNotification('Projet', `Projet supprimé : ${removed.project.name}`, projectId);
      };
      offerUndo('Projet supprimé', { ...removed, commit }, refreshProjectViews);
      if (isProjectDisplayed(projectId)) showDashboard();
      await refreshProjectViews({ projectId });
    }

    /** Clé de chiffrement d'un projet partagé, créée au premier partage : tirée au hasard, ou de la phrase secrète. */
    async function ensureProjectSharedKey(projectId, passphrase = '') {
      const known = await getDecrypted('sharedKeys', projectId, 'projectId');
      if (known?.sharedKey) return known;
      const sharedKey = await window.TaskMDACrypto.exportSharedKey(passphrase
        ? await window.TaskMDACrypto.deriveSharedKeyFromPassphrase(passphrase, projectId)
        : await window.TaskMDACrypto.generateSharedKey());
      const privateFileKey = await readPrivateFileKey(projectId);
      const row = { projectId, sharedKey, previousKeys: privateFileKey ? [privateFileKey] : [], passphrase: passphrase || null, createdAt: Date.now() };
      await putEncrypted('sharedKeys', row, 'projectId');
      return row;
    }

    /** Partage un projet, ou le réserve à son auteur. */
    async function setProjectSharing(projectId, sharingMode, passphrase = '') {
      const state = await getProjectState(projectId);
      if (!canEditProjectMeta(state)) {
        showToast('Action non autorisée');
        return { ok: false };
      }
      if (sharingMode !== 'shared') return nexusApi.projects.update(projectId, { sharingMode, joinPassphrase: null }, { share: false });
      const key = await ensureProjectSharedKey(projectId, passphrase);
      const saved = await nexusApi.projects.update(projectId, { sharingMode, joinPassphrase: state.project.joinPassphrase || key.passphrase || null }, { share: false });
      if (!saved.ok) return saved;
      if (sharedFolderHandle && await prepareFilesForMembers(projectId)) {
        showToast('Certains fichiers n’ont pas pu être préparés pour les membres du projet');
      }
      void syncProjectBootstrapToSharedSpace(projectId, key.sharedKey, await getProjectEvents(projectId));
      return saved;
    }

    /** Ajoute des documents à un projet : fichiers à ranger dans le dossier partagé, ou fichiers liés de ce poste. */
    async function addFilesToProject(projectId, files, step = 'edit') {
      const { project } = await getProjectState(projectId, { ignoreAccessCheck: true });
      const stored = await docStorageBindingRuntime.storeDocumentFiles(files.filter((file) => file instanceof File), {
        projectId, scope: 'project', rubric: `project-${step}-upload`, theme: project.name || 'General'
      });
      const added = [];
      for (const file of [...stored, ...files.filter((item) => !(item instanceof File))]) {
        const created = await nexusApi.documents.create({
          ...file,
          linkedTaskIds: [],
          origin: `project-${step}-upload`
        }, { projectId });
        if (!created.ok) break;
        added.push(created.document.docId);
      }
      return {
        ok: added.length > 0,
        projectId,
        docIds: added,
        async undo() {
          for (const docId of added) await nexusApi.documents.remove({ projectId, docId });
          return { ok: true, projectId };
        }
      };
    }

    async function setProjectTheme(projectId, theme, isAdded) {
      if (!isAdded) return nexusApi.projects.removeTheme(projectId, theme);
      const added = await nexusApi.projects.addTheme(projectId, theme);
      if (!added.ok) return added;
      await upsertGlobalTheme(added.theme);
      await refreshGlobalTaxonomyCache();
      return added;
    }

    /** Enregistre des champs du projet ; les images d'une description sont aussi rangées dans ses documents. */
    async function updateProjectFields(projectId, changes) {
      const saved = await nexusApi.projects.update(projectId, changes);
      if (!saved.ok || !('description' in changes)) return saved;
      const syncImages = async () => {
        const state = await getProjectState(projectId, { ignoreAccessCheck: true });
        await syncDescriptionImagesAsProjectDocs(projectId, state, state.project.description || '');
      };
      await syncImages();
      return {
        ...saved,
        async undo() {
          const undone = await saved.undo();
          if (undone.ok) await syncImages();
          return undone;
        }
      };
    }

    async function loadProjectForSheet(projectId) {
      const state = await getProjectState(projectId);
      if (!state?.project || state.project.deletedAt || !canEditProjectMeta(state)) return null;
      const [members, key] = await Promise.all([getProjectMembersResolved(state), getDecrypted('sharedKeys', projectId, 'projectId')]);
      return {
        state,
        project: { ...state.project, sharingMode: normalizeSharingMode(state.project.sharingMode, 'private') },
        members: members.map((member) => ({
          userId: member.userId, name: member.displayNameResolved, isMe: member.userId === currentUser.userId, canRemove: canManageProjectMember(member, null, state)
        })),
        groups: (state.groups || []).map((group) => ({ value: group.groupId, name: group.name })),
        themes: state.themes || [],
        documentCount: getProjectDocumentsForState(state).length,
        hasKey: Boolean(key?.sharedKey),
        phrase: String(state.project.joinPassphrase || key?.passphrase || '')
      };
    }

    async function loadProjectSheetChoices() {
      await Promise.all([refreshKnownUsersCache(), refreshGlobalTaxonomyCache()]);
      const byName = (a, b) => a.localeCompare(b, 'fr');
      const users = Array.from(knownUsersCache.values()).filter((user) => user.name && user.userId !== currentUser.userId);
      return {
        people: Array.from(new Set(users.map((user) => user.name))).sort(byName),
        groups: groupCatalog.filter((group) => group.groupKey && group.name).map((group) => ({ value: `global:${group.groupKey}`, name: group.name })),
        themes: uniqueThemeNames(globalThemeCatalog.map((theme) => theme.name)).sort(byName)
      };
    }

    /** Crée le projet décrit par la fiche, le partage, puis invite son équipe. Renvoie `null` si rien n'est créé. */
    async function createProjectFromSheet({ project, people, groups, themes, files, phrase }) {
      const projectId = `project-${Date.now()}`;
      const isShared = project.sharingMode === 'shared';
      const passphrase = isShared ? phrase : '';
      let created;
      try {
        let key = null;
        if (isShared) {
          key = await ensureProjectSharedKey(projectId, passphrase);
          localSharedKeyProjectIds.add(projectId);
        }
        created = await nexusApi.projects.create({ ...project, joinPassphrase: passphrase || null }, { projectId, themes });
        if (!created.ok) return null;
        for (const theme of themes) await upsertGlobalTheme(theme);
        const messages = ['Projet créé'];
        if (isShared) {
          // La copie initiale précède les invitations : la personne invitée trouve le projet complet.
          const copied = await syncProjectBootstrapToSharedSpace(projectId, key.sharedKey, created.events);
          if (Number(copied?.failed || 0) > 0) messages.push('Il sera partagé dès que le dossier répondra');
          else if (!copied?.total) messages.push('Il pourra être partagé dès qu’un dossier sera relié');
          for (const name of people) await projectMembersDomainRuntime.addMemberByName(await getProjectState(projectId), name);
          for (const group of groups) await joinTaskGroup(projectId, group.value);
          messages.push(await projectMembersDomainRuntime.inviteNewMembers(await getProjectState(projectId)));
        }
        if (files.length) await addFilesToProject(projectId, files, 'create');
        await syncDescriptionImagesAsProjectDocs(projectId, await getProjectState(projectId), project.description);
        addNotification('Projet', `Projet ${project.name} créé`, projectId);
        return { projectId, message: messages.filter(Boolean).join('. ') };
      } catch (error) {
        console.error('Project creation failed:', error);
        showToast(created?.ok ? 'Projet créé, mais une partie de ses informations n’a pas pu être ajoutée' : '❌ Erreur lors de la création du projet');
        return created?.ok ? { projectId, message: '' } : null;
      }
    }

    async function showCreatedProject({ projectId, message }) {
      await showProjectDetail(projectId);
      if (!message) return;
      window.TaskMDAUI.showUndo(message, {
        async undo() {
          if (!(await nexusApi.projects.remove(projectId)).ok) return;
          if (isProjectDisplayed(projectId)) await showProjectsWorkspace();
          await refreshProjectViews({ projectId });
        }
      });
    }

    /** Change le statut d'un projet, avec « Annuler » ; renvoie `false` si c'est refusé. */
    async function setProjectStatus(projectId, status) {
      const saved = await nexusApi.projects.update(projectId, { status });
      if (!saved.ok) return false;
      const isDone = status === 'termine';
      offerUndo(isDone ? 'Projet marqué comme réalisé' : 'Statut du projet modifié', saved, refreshProjectViews);
      if (isDone) addNotification('Projet', 'Projet marqué comme réalisé', projectId);
      await refreshProjectViews(saved);
      return true;
    }

    async function toggleProjectDone(projectId) {
      const project = await nexusApi.projects.get(projectId);
      if (project?.status !== 'termine') return setProjectStatus(projectId, 'termine');
      const saved = await nexusApi.projects.update(projectId, { status: 'en-cours' });
      if (!saved.ok) return undefined;
      offerUndo('Projet repris', saved, refreshProjectViews);
      return refreshProjectViews(saved);
    }

    async function sendProjectStatusEmail(doneOnly = false) {
      if (!currentProjectId) return;
      const state = await getProjectState(currentProjectId);
      if (!state?.project) return;
      const tasks = state.tasks || [];
      const done = tasks.filter(t => t.status === 'termine').length;
      const inProgress = tasks.filter(t => t.status === 'en-cours').length;
      const todo = tasks.filter(t => (t.status || 'todo') === 'todo').length;
      const recipients = await collectProjectRecipientEmails(state, { includeProjectAssignees: true });
      const subject = doneOnly
        ? `[NEXUS MDA] Projet achevé: ${state.project.name}`
        : `[NEXUS MDA] Point statut projet: ${state.project.name}`;
      const body = doneOnly
        ? [
            `Bonjour,`,
            '',
            `Le projet "${state.project.name}" est déclaré achevé.`,
            '',
            `Synthèse finale:`,
            `- Tâches totales: ${tasks.length}`,
            `- Terminées: ${done}`,
            '',
            `Date de clôture: ${new Date().toLocaleDateString('fr-FR')}`,
            `Responsable: ${currentUser?.name || 'N/A'}`
          ].join('\n')
        : [
            `Bonjour,`,
            '',
            `Point de situation pour le projet "${state.project.name}":`,
            '',
            `- Tâches à faire: ${todo}`,
            `- Tâches en cours: ${inProgress}`,
            `- Tâches terminées: ${done}`,
            '',
            `Statut projet: ${state.project.status || 'en-cours'}`,
            `Date du point: ${new Date().toLocaleDateString('fr-FR')}`,
            '',
            `Cordialement,`,
            `${currentUser?.name || 'Équipe projet'}`
          ].join('\n');
      openMailto({ to: recipients, subject, body });
    }

    // ====================================================================
    // FONCTIONS D'ARCHIVAGE DE PROJETS
    // ====================================================================

    /** Date d'archivage d'un projet, pour tous ses membres ou sur ce seul poste ; `null` s'il est actif. */
    function getProjectArchiveDate(project) {
      return project.archivedForAllAt || project.archivedAt || null;
    }

    function canRestoreProject(state) {
      return isProjectReadOnly(state) ? isProjectManagerOrOwner(state) : !!state.project.archivedAt;
    }

    function getProjectArchiveLabel(project) {
      if (!getProjectArchiveDate(project)) return '';
      const date = new Date(getProjectArchiveDate(project)).toLocaleDateString('fr-FR');
      if (!project.archivedForAllAt) return `Archivé pour vous le ${date}`;
      return `Archivé pour tous le ${date} par ${project.archivedForAllByName}${project.archiveReason ? ` : ${project.archiveReason}` : ''}`;
    }

    /**
     * Archive un projet, pour soi ou, au choix d'un responsable de projet partagé, pour tous ses membres.
     * `scope` : `me` ou `all` quand le choix est déjà fait.
     */
    async function archiveProject(projectId, scope = '') {
      const state = await getProjectState(projectId);
      let choice = { scope: 'me' };
      if (scope === 'all') {
        choice = await window.TaskMDAUI.ask({
          title: `Archiver « ${state.project.name} » pour tous`,
          text: 'Les membres du projet sont prévenus. Il reste consultable dans les archives et un responsable peut le restaurer.',
          fields: [{ name: 'reason', label: 'Raison (facultative)' }],
          confirmLabel: 'Archiver pour tous'
        });
        if (!choice) return;
        choice.scope = 'all';
      } else if (!scope && state?.project.sharingMode === 'shared' && canEditProjectMeta(state)) {
        choice = await window.TaskMDAUI.ask({
          title: `Archiver « ${state.project.name} »`,
          fields: [
            {
              name: 'scope', label: 'Pour qui ?', type: 'radio', value: 'me',
              options: [
                { value: 'me', label: 'Archiver pour moi', hint: 'Le projet est rangé sur ce poste. Vos collègues continuent de le voir actif.' },
                { value: 'all', label: 'Archiver pour tous', hint: 'Les membres du projet sont prévenus. Il reste consultable dans les archives et un responsable peut le restaurer.' }
              ]
            },
            { name: 'reason', label: 'Raison, si vous archivez pour tous (facultative)' }
          ],
          confirmLabel: 'Archiver'
        });
        if (!choice) return;
      }
      const forAll = choice.scope === 'all';
      const archived = forAll ? await nexusApi.projects.archiveForAll(projectId, choice.reason) : await nexusApi.projects.archive(projectId);
      if (!archived.ok) return;
      offerUndo(forAll ? 'Projet archivé pour tous' : 'Projet archivé pour vous', archived, refreshProjectViews);
      if (isProjectDisplayed(projectId)) showDashboard();
      await refreshProjectViews(archived);
    }

    /**
     * Restaure un projet archivé, pour tous si c'est ainsi qu'il l'a été
     */
    async function restoreProject(projectId) {
      const project = await nexusApi.projects.get(projectId);
      if (project?.archivedForAllAt && !(await nexusApi.projects.restoreForAll(projectId)).ok) return;
      const restored = await nexusApi.projects.restore(projectId);
      if (!restored.ok) return;
      showToast(project.archivedForAllAt ? 'Projet restauré pour tous' : 'Projet restauré');
      await refreshProjectViews(restored);
    }

    /**
     * Initialise les event listeners pour l'archivage
     */
    function initProjectArchives() {
      // Boutons d'archivage/restauration dans la vue détail
      const btnArchive = document.getElementById('btn-archive-project');
      const btnRestore = document.getElementById('btn-restore-project');

      if (btnArchive) {
        btnArchive.addEventListener('click', () => archiveProject(currentProjectId, 'me'));
      }
      document.getElementById('btn-archive-project-all').addEventListener('click', () => archiveProject(currentProjectId, 'all'));

      if (btnRestore) {
        btnRestore.addEventListener('click', async () => {
          if (currentProjectId) {
            await restoreProject(currentProjectId);
          }
        });
      }
    }

    function normalizeTaskEmailTemplate(value) {
      const key = String(value || '').trim().toLowerCase();
      if (key === 'demande' || key === 'relance' || key === 'conclusion') return key;
      return 'auto';
    }

    function resolveTaskEmailTemplate(task, requestedTemplate = 'auto') {
      const requested = normalizeTaskEmailTemplate(requestedTemplate);
      if (requested !== 'auto') return requested;

      const status = String(task?.status || 'todo').trim().toLowerCase();
      const closedStatuses = new Set(['termine', 'done', 'approved']);
      if (closedStatuses.has(status)) return 'conclusion';

      const dueInfo = getTaskDueStatus(task || {});
      const relanceStatuses = new Set(['en-cours', 'in_progress', 'suspendu', 'blocked', 'ready_for_review']);
      if (dueInfo.isOverdue || relanceStatuses.has(status)) return 'relance';

      return 'demande';
    }

    function buildTaskEmailPayload(task, template, options = {}) {
      const selectedTemplate = normalizeTaskEmailTemplate(template) === 'auto'
        ? resolveTaskEmailTemplate(task, 'auto')
        : normalizeTaskEmailTemplate(template);
      const sourceProjectName = String(options.sourceProjectName || 'Hors projet');
      const statusLabel = getTaskStatusMeta(task?.status || 'todo')?.label || 'À faire';
      const urgencyLabel = getTaskUrgencyMeta(task?.urgency || 'medium')?.label || 'Normale';
      const assigneeLabel = String(options.assigneeLabel || 'Aucun responsable');
      const groupLabel = String(options.groupLabel || 'Aucun groupe');
      const taskTitle = String(task?.title || 'Tâche');
      const theme = String(task?.theme || 'Non renseignée');
      const dueDate = formatTaskDeadline(task || {});
      const dateNow = new Date().toLocaleDateString('fr-FR');
      const taskDescription = String(task?.description || 'Aucune description');

      if (selectedTemplate === 'conclusion') {
        return {
          subject: `[NEXUS MDA] Conclusion - Tâche: ${taskTitle}`,
          body: [
            'Bonjour,',
            '',
            `La tâche "${taskTitle}" est consideree comme conclue.`,
            '',
            'Synthèse:',
            `- Projet: ${sourceProjectName}`,
            `- Statut final: ${statusLabel}`,
            `- Urgence: ${urgencyLabel}`,
            `- Thématique: ${theme}`,
            `- Groupe: ${groupLabel}`,
            `- Responsable: ${assigneeLabel}`,
            `- Date de conclusion: ${dateNow}`,
            '',
            `Description de référence: ${taskDescription}`,
            '',
            'Merci pour votre contribution.',
            `${currentUser?.name || 'Équipe projet'}`
          ].join('\n')
        };
      }

      if (selectedTemplate === 'relance') {
        return {
          subject: `[NEXUS MDA] Relance - Tâche: ${taskTitle}`,
          body: [
            'Bonjour,',
            '',
            `Relance concernant la tâche "${taskTitle}".`,
            '',
            'Rappel de contexte:',
            `- Projet: ${sourceProjectName}`,
            `- Statut actuel: ${statusLabel}`,
            `- Urgence: ${urgencyLabel}`,
            `- Date limite: ${dueDate}`,
            `- Responsable: ${assigneeLabel}`,
            '',
            'Merci de partager un retour sur:',
            '- avancement actuel,',
            '- points bloquants,',
            '- date cible de finalisation.',
            '',
            `Description de référence: ${taskDescription}`,
            '',
            'Merci d\'avance,',
            `${currentUser?.name || 'Équipe projet'}`
          ].join('\n')
        };
      }

      return {
        subject: `[NEXUS MDA] Demande d'informations complémentaires - Tâche: ${taskTitle}`,
        body: [
          'Bonjour,',
          '',
          `Dans le cadre de la tâche "${taskTitle}", merci de partager les informations complémentaires nécessaires.`,
          '',
          'Contexte:',
          `- Projet: ${sourceProjectName}`,
          `- Statut: ${statusLabel}`,
          `- Urgence: ${urgencyLabel}`,
          `- Thématique: ${theme}`,
          `- Groupe: ${groupLabel}`,
          `- Responsable: ${assigneeLabel}`,
          `- Date limite: ${dueDate}`,
          '',
          'Éléments attendus:',
          '- [À préciser]',
          '',
          `Description de référence: ${taskDescription}`,
          '',
          'Merci par avance,',
          `${currentUser?.name || 'Équipe projet'}`
        ].join('\n')
      };
    }

    async function collectStandaloneTaskRecipientEmails(task) {
      if (!task) return [];
      const recipients = new Set();
      const users = await getAllDecrypted('users', 'userId');
      const directoryUsers = await getAllDecrypted('directoryUsers', 'userId');
      const emailByUserId = new Map();
      (directoryUsers || []).forEach((user) => {
        const id = String(user?.userId || '').trim();
        const email = String(user?.email || '').trim().toLowerCase();
        if (id && isValidEmailAddress(email)) emailByUserId.set(id, email);
      });
      (users || []).forEach((user) => {
        const id = String(user?.userId || '').trim();
        const email = String(user?.email || '').trim().toLowerCase();
        if (id && isValidEmailAddress(email)) emailByUserId.set(id, email);
      });
      getTaskAssigneeEntries(task, null).forEach((entry) => {
        const directEmail = String(entry?.email || '').trim().toLowerCase();
        if (isValidEmailAddress(directEmail)) recipients.add(directEmail);
        const mapped = emailByUserId.get(String(entry?.userId || '').trim());
        if (mapped) recipients.add(mapped);
        const parsed = parseAssigneeToken(entry?.name || '');
        if (isValidEmailAddress(parsed?.email || '')) {
          recipients.add(String(parsed.email).toLowerCase());
        }
      });
      return Array.from(recipients);
    }

    async function sendTaskEmail(taskId, template = 'auto') {
      if (!currentProjectId || !taskId) return;
      const state = await getProjectState(currentProjectId);
      if (!state?.project) return;
      const task = (state.tasks || []).find(t => t.taskId === taskId);
      if (!task) return;
      const recipients = await collectProjectRecipientEmails(state, { task });
      const payload = buildTaskEmailPayload(task, template, {
        sourceProjectName: state.project?.name || 'Projet',
        assigneeLabel: getTaskAssigneeName(task, state) || 'Aucun responsable',
        groupLabel: getTaskGroupName(task, state) || task.groupName || 'Aucun groupe'
      });
      openMailto({ to: recipients, subject: payload.subject, body: payload.body });
    }

    async function sendTaskEmailByRef(taskRef, template = 'auto') {
      const resolved = await resolveGlobalTaskFromRef(taskRef);
      if (!resolved?.task) {
        showToast('Tâche introuvable');
        return;
      }
      const task = resolved.task;
      const state = resolved.sourceType === 'project' ? resolved.state : null;
      const recipients = state
        ? await collectProjectRecipientEmails(state, { task })
        : await collectStandaloneTaskRecipientEmails(task);
      const payload = buildTaskEmailPayload(task, template, {
        sourceProjectName: state?.project?.name || 'Hors projet',
        assigneeLabel: getTaskAssigneeName(task, state) || 'Aucun responsable',
        groupLabel: getTaskGroupName(task, state) || task.groupName || 'Aucun groupe'
      });
      openMailto({ to: recipients, subject: payload.subject, body: payload.body });
    }

    /** Une seule fiche est ouverte à la fois : ferme les autres que `kept`. */
    function closeOtherSheets(kept = null) {
      const sheets = [taskSheetRuntime, projectSheetRuntime, itemsRuntime.sheet, feedRuntime.sheet, workflowRuntime?.sheet, sideSheet];
      return Promise.all(sheets.filter((sheet) => sheet && sheet !== kept).map((sheet) => sheet.close()));
    }
    const compactMenu = (compact) => (compact ? applySidebarCollapsedState(true, false) : initSidebarCollapsedState());

    /** Affiche l'accueil, la liste des projets, un projet ou une rubrique ; un choix multiple ne survit pas au changement. */
    function showMainPanel(panelId) {
      if (document.getElementById(panelId).classList.contains('hidden')) void closeOtherSheets();
      ['home', 'projects-list', 'project-detail', 'global-hub'].forEach((id) => {
        document.getElementById(id).classList.toggle('hidden', id !== panelId);
      });
      listsRuntime.endChoices();
    }

    function showDashboard() {
      resetWorkspaceScrollTop();
      shellUiRuntime?.closeMobileSidebar?.();
      projectScreenRuntime?.setFocus(false);
      resetProjectInlineEditingState();
      workspaceMode = 'dashboard';
      applyWorkspaceWidthMode();
      showMainPanel('home');
      currentProjectId = null;
      currentProjectState = null;
      editingMessageId = null;
      editingMessageDraft = '';
      setActiveSidebarNav('dashboard');
      refreshHome();
      applyLiveSearchFilter();
    }

    async function showProjectsWorkspace() {
      resetWorkspaceScrollTop();
      shellUiRuntime?.closeMobileSidebar?.();
      projectScreenRuntime?.setFocus(false);
      resetProjectInlineEditingState();
      workspaceMode = 'dashboard';
      applyWorkspaceWidthMode();
      showMainPanel('projects-list');
      currentProjectId = null;
      currentProjectState = null;
      editingMessageId = null;
      editingMessageDraft = '';
      setActiveSidebarNav('projects');
      await renderProjects();
      applyLiveSearchFilter();
    }

    function filterVisibleProjectStates(states) {
      return (states || []).filter((state) => hasProjectAccess(state));
    }

    async function getAllProjectStates() {
      return nexusApi.applyPendingProjects(filterVisibleProjectStates(await getAllDecrypted('localState', 'projectId')));
    }

    /** Tâches accessibles, sans celles des projets archivés, qui restent visibles dans leur projet. */
    async function listCurrentTasks() {
      const { tasks, stateByProjectId } = await nexusApi.tasks.list();
      const isCurrent = ({ sourceProjectId }) => !sourceProjectId || !getProjectArchiveDate(stateByProjectId.get(sourceProjectId).project);
      return { tasks: tasks.filter(isCurrent), stateByProjectId };
    }

    async function getGlobalTasksList() {
      return (await nexusApi.tasks.list()).tasks;
    }

    /**
     * Construit la liste transverse des documents:
     * - pièces jointes de tâches projet,
     * - documents projet dédiés,
     * - documents hors projet.
     * Retour trié du plus récent au plus ancien.
     */
    /** `withUnlisted` : pièces jointes que leur tâche ne montre pas dans Documents. */
    async function getGlobalDocumentsList({ withUnlisted = false } = {}) {
      const { documents, stateByProjectId } = await nexusApi.documents.list();
      const docs = [];
      stateByProjectId.forEach(state => {
        nexusApi.applyPending(state.project.projectId, state.tasks || []).forEach(task => {
          (task.attachments || []).forEach((file, attachmentIndex) => {
            if (withUnlisted || file.shareToDocs !== false) {
              docs.push({
                id: `${state.project.projectId}:${task.taskId}:${attachmentIndex}`,
                name: file.name,
                type: file.type,
                size: file.size,
                data: file.data,
                storageMode: file.storageMode || '',
                storageProvider: file.storageProvider || '',
                storagePath: file.storagePath || '',
                storedAt: Number(file.storedAt || 0) || null,
                theme: task.theme || state.project.name || 'Projet',
                sourceProjectName: state.project.name,
                sourceProjectId: state.project.projectId,
                taskId: task.taskId,
                attachmentIndex,
                sourceType: 'project',
                sharingMode: state.project.sharingMode || 'shared',
                createdAt: task.updatedAt || task.createdAt || state.project.createdAt || 0
              });
            }
          });
        });
      });

      documents.forEach((doc) => {
        const project = stateByProjectId.get(doc.sourceProjectId)?.project;
        docs.push(project ? {
          ...doc,
          id: `${project.projectId}:project-doc:${doc.docId}`,
          theme: doc.theme || project.name || 'Projet',
          sourceProjectName: project.name,
          sourceType: 'project-doc',
          sharingMode: normalizeSharingMode(doc.sharingMode, normalizeSharingMode(project.sharingMode, 'shared')),
          createdAt: doc.uploadedAt || doc.createdAt || project.createdAt || 0
        } : {
          ...doc,
          sourceProjectName: 'Hors projet',
          sharingMode: doc.sharingMode || 'private',
          sourceType: 'standalone'
        });
      });

      return docs.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    }

    const documentTrash = window.TaskMDADocumentTrash.createModule({
      getApi: () => nexusApi.documents,
      getProjectState,
      canManage: canManageProjectDocument,
      offerUndo,
      refresh: refreshDocumentViews,
      preview: (doc) => itemsRuntime.openFile({ name: doc.name, read: () => resolveDocumentByRef(encodeDocumentPreviewRef(doc)) }),
      download: (doc) => downloadDocumentByRef(encodeDocumentPreviewRef(doc)),
      onTrashed: (doc, projectId) => addNotification('Documents', `Document mis à la corbeille : ${doc.name}`, projectId),
      notify: showToast
    });

    const taskExport = window.TaskMDATaskExport.createModule({
      loadScopes: loadTaskExportScopes,
      exportYear: exportCompletedTasksByYearXlsx,
      download: (content, extension, mimeType) => downloadBlobFile(content, `nexus_taches_${formatExportDateTag()}.${extension}`, mimeType),
      notify: showToast
    });

    /** Les tâches proposées à l'export sont celles que l'utilisateur a le droit de voir. */
    async function loadTaskExportScopes() {
      const { tasks, stateByProjectId } = await listCurrentTasks();
      const toEntry = (task) => {
        const state = stateByProjectId.get(task.sourceProjectId);
        const isDone = normalizeTaskStatusValue(task.status) === 'termine';
        return {
          task,
          dueKey: getTaskEffectiveDueDateKey(task),
          labels: {
            Responsables: getTaskAssigneeName(task, state),
            Statut: getTaskStatusMeta(task.status).label,
            Urgence: getTaskUrgencyMeta(task.urgency).label,
            Échéance: task.dueDate ? formatTaskDeadline(task) : '',
            'Terminée le': isDone ? formatDate(getTaskCompletionTimestamp(task)) : '',
            Visibilité: sharingModeLabel(task.sharingMode)
          }
        };
      };
      const mine = tasks.filter((task) => !task.archivedAt && isCurrentUserAssignedToTask(task, stateByProjectId.get(task.sourceProjectId)));
      return [
        { label: 'Tâches affichées dans la rubrique Tâches', entries: listsRuntime.listShownTasks().map(toEntry) },
        { label: 'Mes tâches', entries: mine.map(toEntry) }
      ];
    }

    async function renderGlobalTasks() {
      await listsRuntime.render('tasks');
    }

    async function renderGlobalCalendar() {
      await listsRuntime.render('calendar');
    }

    /** Met à jour l'écran affiché après une action sur une tâche, sans changer d'écran. */
    async function refreshTaskViews(result) {
      if (isProjectDisplayed(result.projectId)) {
        await refreshProjectTasks(result.projectId);
        return;
      }
      await renderGlobalTasks();
      await refreshHome();
    }

    async function refreshAfterGlobalTaskAction(result) {
      if (result.sourceType === 'standalone' || isGlobalTasksViewActive() || isProjectDisplayed(result.projectId) || isHomeVisible()) {
        await refreshTaskViews(result);
      } else {
        await showProjectDetail(result.projectId);
      }
    }

    /** Bandeau « Annuler » pour une action de NexusAPI. */
    function offerUndo(message, result, refresh) {
      window.TaskMDAUI.showUndo(message, {
        undo: async () => {
          const undone = await result.undo();
          if (undone.ok) await refresh(undone);
        },
        commit: result.commit
      });
    }

    /** Écrans à redessiner quand une modification de document apparaît ou est retirée. */
    function renderDocumentViews(projectId) {
      if (isGlobalDocsViewActive()) void renderGlobalDocs();
      else if (isProjectDisplayed(projectId)) projectScreenRuntime.render();
    }

    function renderMemberViews(projectId) {
      if (isProjectDisplayed(projectId)) void projectMembersDomainRuntime?.renderProjectMembers?.(currentProjectState);
    }

    async function refreshMemberViews({ projectId }) {
      if (!isProjectDisplayed(projectId)) return;
      const [state, events] = await Promise.all([getProjectState(projectId), getProjectEvents(projectId)]);
      if (!state) return;
      currentProjectState = state;
      currentProjectEvents = events;
      await renderProjectCollaborationPanels(state, { includeExtended: true });
      projectScreenRuntime.render();
    }

    function renderCalendarView() {
      if (workspaceMode === 'global' && globalWorkspaceView === 'calendar') void renderGlobalCalendar();
    }

    function isGlobalMessagesViewActive() {
      return workspaceMode === 'global' && globalWorkspaceView === 'messages';
    }

    function renderMessageViews(projectId) {
      if (isGlobalMessagesViewActive()) void renderGlobalMessages();
      else if (isProjectDisplayed(projectId)) renderMessages(currentProjectState.messages);
    }

    async function refreshMessageViews({ projectId }) {
      if (isProjectDisplayed(projectId)) {
        const [state, events] = await Promise.all([getProjectState(projectId), getProjectEvents(projectId)]);
        currentProjectState = state;
        currentProjectEvents = events;
        document.getElementById('project-kpi-messages').textContent = String((state.messages || []).length);
        renderMessages(state.messages);
        projectScreenRuntime.render();
      }
      if (isGlobalMessagesViewActive()) await renderGlobalMessages();
    }

    async function refreshDocumentViews({ projectId }) {
      if (isProjectDisplayed(projectId)) {
        currentProjectState = await getProjectState(projectId);
        projectScreenRuntime.render();
      }
      if (isGlobalDocsViewActive()) await renderGlobalDocs();
    }

    /**
     * Supprime un document hors projet à la fin du bandeau « Annuler » ; un document de projet est retiré, pour soi ou pour tous.
     * `onUndone` : écran supplémentaire à remettre à jour.
     */
    async function deleteDocument(target, options = {}, onUndone = () => {}) {
      if (target.projectId) return documentTrash.remove(target, options, onUndone);
      const removed = await nexusApi.documents.removeLater(target, options);
      if (!removed.ok) return false;
      const commit = async () => {
        if ((await removed.commit()).ok) addNotification('Documents', `Document supprimé : ${removed.document.name}`, removed.projectId);
      };
      offerUndo('Document supprimé', { ...removed, commit }, async (undone) => {
        await refreshDocumentViews(undone);
        await onUndone();
      });
      return true;
    }

    async function refreshProjectViews({ projectId }) {
      if (isProjectDisplayed(projectId)) await showProjectDetail(projectId);
      await refreshHome();
      if (isProjectsListViewActive()) await renderProjects();
      applyLiveSearchFilter();
    }

    function offerTaskUndo(message, result) {
      offerUndo(message, result, refreshTaskViews);
    }

    async function archiveGlobalTask(taskRef) {
      const archived = await nexusApi.tasks.archive(taskRef);
      if (!archived.ok) return;
      offerTaskUndo('Tâche archivée', archived);
      await refreshAfterGlobalTaskAction(archived);
    }

    async function restoreGlobalTask(taskRef) {
      const restored = await nexusApi.tasks.restore(taskRef);
      if (!restored.ok) return;
      showToast('Tâche restaurée');
      await refreshAfterGlobalTaskAction(restored);
    }

    async function deleteGlobalTask(taskRef) {
      const removed = await nexusApi.tasks.removeLater(taskRef);
      if (!removed.ok) return;
      offerTaskUndo('Tâche supprimée', removed);
      await refreshAfterGlobalTaskAction(removed);
    }

    /** Renvoie `false` si le changement est refusé. */
    async function setGlobalTaskStatus(taskRef, status) {
      const updated = await nexusApi.tasks.setStatus(taskRef, status);
      if (!updated.ok || updated.unchanged) return updated.ok;
      const { recurringRolloverApplied, nextDueDate } = updated.transition;
      let message = status === 'termine' ? '✅ Tâche marquée comme réalisée' : '✅ Statut mis à jour';
      if (recurringRolloverApplied && nextDueDate) message = `🔁 Tâche récurrente replanifiée au ${formatDate(nextDueDate)}`;
      offerTaskUndo(message, updated);
      await refreshAfterGlobalTaskAction(updated);
      return true;
    }

    async function updateGlobalTask(taskRef, changes, message) {
      const updated = await nexusApi.tasks.update(taskRef, changes);
      if (!updated.ok) return;
      offerTaskUndo(message, updated);
      await refreshAfterGlobalTaskAction(updated);
    }

    function markGlobalTaskDone(taskRef) {
      return setGlobalTaskStatus(taskRef, 'termine');
    }

    window.markGlobalTaskDone = markGlobalTaskDone;
    window.toggleHomePinnedProject = toggleHomePinnedProject;
    window.toggleDashboardQuickLinks = toggleDashboardQuickLinks;
    window.archiveGlobalTask = archiveGlobalTask;
    window.restoreGlobalTask = restoreGlobalTask;
    window.deleteGlobalTask = deleteGlobalTask;
    window.openGlobalTaskDetails = openGlobalTaskDetails;
    window.composeTask = composeTask;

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

    function loadGlobalMessageReadMap() {
      try {
        const raw = localStorage.getItem(GLOBAL_MESSAGE_READ_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        if (!parsed || typeof parsed !== 'object') return {};
        const cleaned = {};
        Object.entries(parsed).forEach(([key, value]) => {
          const ts = Number(value || 0);
          if (key && Number.isFinite(ts) && ts > 0) cleaned[String(key)] = ts;
        });
        return cleaned;
      } catch {
        return {};
      }
    }

    function saveGlobalMessageReadMap() {
      try {
        localStorage.setItem(GLOBAL_MESSAGE_READ_STORAGE_KEY, JSON.stringify(globalMessageReadMap || {}));
      } catch {
        // ignore quota/storage errors
      }
    }

    function getHiddenDocumentsStorageKey() {
      return `taskmda_hidden_documents_v1:${currentUser?.userId || getCurrentUserId()}`;
    }

    /** Documents de projet que la personne a retirés de sa seule vue (`projectId/docId`). */
    function readHiddenDocuments() {
      return new Set(JSON.parse(localStorage.getItem(getHiddenDocumentsStorageKey()) || '[]'));
    }

    function writeHiddenDocuments(keys) {
      localStorage.setItem(getHiddenDocumentsStorageKey(), JSON.stringify([...keys]));
    }

    /** Efface un fichier du dossier partagé ; `false` si celui-ci n'est pas connecté. Un fichier déjà absent convient. */
    async function eraseDocumentFile(storagePath) {
      if (!sharedFolderHandle) return false;
      try {
        await window.TaskMDADocumentStorage.removeFile(sharedFolderHandle, storagePath);
      } catch (error) {
        if (error.name !== 'NotFoundError') throw error;
      }
      return true;
    }

    function getGlobalMessageHiddenGroupsStorageKey() {
      const uid = String(currentUser?.userId || '').trim() || 'anonymous';
      return `${GLOBAL_MESSAGE_HIDDEN_GROUPS_STORAGE_KEY}:${uid}`;
    }

    function loadGlobalMessageHiddenGroupChannels() {
      try {
        const raw = localStorage.getItem(getGlobalMessageHiddenGroupsStorageKey());
        const parsed = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(parsed)) return new Set();
        return new Set(parsed.map((id) => String(id || '').trim()).filter(Boolean));
      } catch {
        return new Set();
      }
    }

    function saveGlobalMessageHiddenGroupChannels() {
      try {
        localStorage.setItem(
          getGlobalMessageHiddenGroupsStorageKey(),
          JSON.stringify(Array.from(globalMessageHiddenGroupChannels || []))
        );
      } catch {
        // ignore quota/storage errors
      }
    }

    function refreshGlobalMessageHiddenGroupsForCurrentUser() {
      globalMessageHiddenGroupChannels = loadGlobalMessageHiddenGroupChannels();
      globalMessageHiddenPeerConversations = loadGlobalMessageHiddenPeerConversations();
      globalMessageClearedConversations = loadClearedConversations();
    }

    // Fonctions pour masquer les conversations peer-to-peer
    /** Conversations que la personne a vidées pour elle seule : identifiant -> date du dernier message masqué. */
    function loadClearedConversations() {
      return JSON.parse(localStorage.getItem(`taskmda_cleared_conversations_v1:${currentUser?.userId || 'anonymous'}`) || '{}');
    }

    function saveClearedConversation(conversationId, until) {
      globalMessageClearedConversations[conversationId] = until;
      localStorage.setItem(`taskmda_cleared_conversations_v1:${currentUser.userId}`, JSON.stringify(globalMessageClearedConversations));
    }

    function getGlobalMessageHiddenPeersStorageKey() {
      const uid = String(currentUser?.userId || '').trim() || 'anonymous';
      return `${GLOBAL_MESSAGE_HIDDEN_PEERS_STORAGE_KEY}:${uid}`;
    }

    function loadGlobalMessageHiddenPeerConversations() {
      try {
        const raw = localStorage.getItem(getGlobalMessageHiddenPeersStorageKey());
        const parsed = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(parsed)) return new Set();
        return new Set(parsed.map((id) => String(id || '').trim()).filter(Boolean));
      } catch {
        return new Set();
      }
    }

    function saveGlobalMessageHiddenPeerConversations() {
      try {
        localStorage.setItem(
          getGlobalMessageHiddenPeersStorageKey(),
          JSON.stringify(Array.from(globalMessageHiddenPeerConversations || []))
        );
      } catch {
        // ignore quota/storage errors
      }
    }

    /** Date jusqu'à laquelle une conversation est lue. Les discussions de projets comptent à partir de leur arrivée dans la messagerie. */
    function getConversationLastRead(conversationId) {
      if (!globalMessageReadMap.projects) {
        globalMessageReadMap.projects = Date.now();
        saveGlobalMessageReadMap();
      }
      const isProject = conversationId.startsWith(window.TaskMDAMessenger.PROJECT_PREFIX);
      return globalMessageReadMap[conversationId] || (isProject ? globalMessageReadMap.projects : 0);
    }

    function setConversationLastRead(conversationId, time) {
      globalMessageReadMap[conversationId] = time;
      saveGlobalMessageReadMap();
    }

    /** Conversations masquées : les groupes par leur identifiant, les messages privés par la personne. */
    const isConversationHidden = ({ id, kind, peerId }) => (kind === 'group' ? globalMessageHiddenGroupChannels.has(id) : kind === 'person' && globalMessageHiddenPeerConversations.has(peerId));

    function setConversationHidden({ id, kind, peerId }, hidden) {
      const [list, key] = kind === 'group' ? [globalMessageHiddenGroupChannels, id] : [globalMessageHiddenPeerConversations, peerId];
      if (hidden) list.add(key);
      else list.delete(key);
      saveGlobalMessageHiddenGroupChannels();
      saveGlobalMessageHiddenPeerConversations();
    }

    /** Affiche à nouveau toutes les conversations masquées ; `restore()` les masque comme avant. */
    function unhideAllConversations() {
      const before = [globalMessageHiddenGroupChannels, globalMessageHiddenPeerConversations];
      const apply = ([groups, people]) => {
        globalMessageHiddenGroupChannels = groups;
        globalMessageHiddenPeerConversations = people;
        saveGlobalMessageHiddenGroupChannels();
        saveGlobalMessageHiddenPeerConversations();
      };
      apply([new Set(), new Set()]);
      return { count: before[0].size + before[1].size, restore: () => apply(before) };
    }

    /** Nombre affiché à côté d'« Échanges » dans le menu. */
    function showUnreadCount(count) {
      const badge = document.getElementById('nav-exchanges-count');
      badge.textContent = count > 99 ? '99+' : String(count);
      badge.title = `${count} message${count > 1 ? 's' : ''} non lu${count > 1 ? 's' : ''}`;
      badge.classList.toggle('hidden', count === 0);
    }

    /** Conversation désignée par un autre écran ou une ancienne notification : son identifiant, une personne, un groupe ou tout le monde. */
    function toConversationId(channel) {
      const value = String(channel || '');
      if (!value || isGlobalBroadcastTarget(value)) return getGlobalBroadcastConversationId();
      if (value.startsWith(GLOBAL_MESSAGE_GROUP_SELECTION_PREFIX)) return value.slice(GLOBAL_MESSAGE_GROUP_SELECTION_PREFIX.length);
      return value.includes('__') || value.startsWith(window.TaskMDAMessenger.PROJECT_PREFIX) ? value : getDirectConversationId(currentUser.userId, value);
    }

    /** Destinataires d'un message hors projet, tels que tous les postes les lisent. */
    function buildMessageRecipientFields({ id, kind, peerId, memberIds }) {
      const base = { conversationId: id, source: sharedFolderHandle ? 'shared' : 'local' };
      if (kind === 'team') return { ...base, toUserId: GLOBAL_MESSAGE_BROADCAST_USER_ID, toUserIds: [], toName: GLOBAL_MESSAGE_BROADCAST_LABEL };
      const toUserIds = normalizeGlobalMessageUserIds([currentUser.userId, ...memberIds]);
      if (kind === 'group') return { ...base, toUserId: buildGlobalGroupTargetUserId(id), toUserIds, toName: formatGlobalMessageNamedGroupLabel(toUserIds) };
      return { ...base, toUserId: peerId, toUserIds, toName: resolveKnownUserIdentity(peerId, '').name };
    }

    /** Nom d'un groupe : celui du référentiel, celui qu'il portait à l'envoi, ou ses membres. */
    function getGroupConversationName(memberIds, record) {
      const known = findGlobalGroupNameByMembers(memberIds);
      if (known) return known;
      const sent = String(record?.toName || '');
      const isListOfPeople = !sent || sent === formatGlobalMessageGroupChannelLabel(memberIds.filter((id) => id !== record.fromUserId), true);
      return (isListOfPeople ? formatGlobalMessageGroupChannelLabel(memberIds) : sent).replace(/^Groupe: /, '');
    }

    /** Groupes à qui écrire : les siens, ceux des référentiels et ceux des projets lisibles par tous. */
    async function loadMessageGroups() {
      await refreshGlobalTaxonomyCache();
      const projects = new Map((await getAllProjects()).map((project) => [project.projectId, project]));
      return groupCatalog
        .filter(({ projectId, memberUserIds = [] }) => !projectId || memberUserIds.includes(currentUser.userId) || normalizeProjectReadAccess(projects.get(projectId)?.readAccess) === 'public')
        .map(({ groupKey, name, projectId, memberUserIds = [] }) => ({
          key: groupKey, name, memberIds: memberUserIds,
          detail: `${memberUserIds.length} personne${memberUserIds.length > 1 ? 's' : ''}${projects.has(projectId) ? `, projet ${projects.get(projectId).name}` : ''}`
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    }

    async function renderGlobalMessages() {
      await listsRuntime.render('messages');
    }

    function getDirectConversationId(userA, userB) {
      const a = String(userA || '').trim();
      const b = String(userB || '').trim();
      if (!a || !b) return '';
      return [a, b].sort().join('__');
    }

    function getGlobalBroadcastConversationId() {
      return 'global__all';
    }

    function isGlobalBroadcastTarget(userId) {
      const target = String(userId || '').trim();
      return target === GLOBAL_MESSAGE_BROADCAST_TARGET || target === GLOBAL_MESSAGE_BROADCAST_USER_ID;
    }

    function isGlobalGroupTarget(userId) {
      return String(userId || '').trim().startsWith(GLOBAL_MESSAGE_GROUP_TARGET_PREFIX);
    }

    function isGlobalGroupConversationId(conversationId) {
      return String(conversationId || '').trim().startsWith(GLOBAL_MESSAGE_GROUP_CONVERSATION_PREFIX);
    }

    function normalizeGlobalMessageUserIds(userIds = []) {
      return Array.from(new Set((userIds || [])
        .map((id) => String(id || '').trim())
        .filter(Boolean)))
        .sort((a, b) => a.localeCompare(b, 'fr'));
    }

    function getGroupConversationId(userIds = []) {
      const normalized = normalizeGlobalMessageUserIds(userIds);
      if (normalized.length < 2) return '';
      return `${GLOBAL_MESSAGE_GROUP_CONVERSATION_PREFIX}${normalized.join('__')}`;
    }

    function parseGroupConversationMemberIds(conversationId) {
      const raw = String(conversationId || '').trim();
      if (!isGlobalGroupConversationId(raw)) return [];
      const payload = raw.slice(GLOBAL_MESSAGE_GROUP_CONVERSATION_PREFIX.length);
      return normalizeGlobalMessageUserIds(payload.split('__'));
    }

    function buildGlobalGroupTargetUserId(conversationId) {
      const cid = String(conversationId || '').trim();
      if (!cid) return '';
      return `${GLOBAL_MESSAGE_GROUP_TARGET_PREFIX}${cid}`;
    }

    function getGlobalMessageRecipientIds(msg) {
      const fromField = Array.isArray(msg?.toUserIds) ? msg.toUserIds : [];
      const normalizedField = normalizeGlobalMessageUserIds(fromField);
      if (normalizedField.length > 0) return normalizedField;
      const toUserId = String(msg?.toUserId || '').trim();
      if (isGlobalGroupTarget(toUserId)) {
        const fromConversation = parseGroupConversationMemberIds(String(msg?.conversationId || ''));
        if (fromConversation.length > 0) return fromConversation;
      }
      if (toUserId && !isGlobalBroadcastTarget(toUserId)) {
        const sender = String(msg?.fromUserId || '').trim();
        return normalizeGlobalMessageUserIds([sender, toUserId]);
      }
      return [];
    }

    const isPrivateMessage = (msg) => !isGlobalBroadcastTarget(msg.toUserId);

    const getMessageParticipantIds = (msg) => [...new Set([msg.fromUserId, ...getGlobalMessageRecipientIds(msg)])];

    /** Message adressé à toute l'équipe, ou dont cette personne est l'auteur ou un destinataire. */
    const isMyMessage = (msg) => !isPrivateMessage(msg) || getMessageParticipantIds(msg).some((userId) => getCurrentUserIdAliases().has(userId));

    function isGlobalMessageVisibleForUser(msg, userId) {
      const me = String(userId || '').trim();
      if (!me || !msg) return false;
      if (Number(msg.createdAt || 0) <= Number(globalMessageClearedConversations[msg.conversationId] || 0)) return false;
      const fromId = String(msg.fromUserId || '').trim();
      const toId = String(msg.toUserId || '').trim();
      if (fromId === me) return true;
      if (toId === me) return true;
      if (isGlobalBroadcastTarget(toId)) return true;
      if (!isGlobalGroupTarget(toId)) return false;
      return getGlobalMessageRecipientIds(msg).includes(me);
    }

    function formatGlobalMessageGroupChannelLabel(memberIds = [], includeSelf = false) {
      const me = String(currentUser?.userId || '').trim();
      const filtered = (memberIds || []).filter((id) => includeSelf ? true : String(id || '') !== me);
      const recipientsLabel = formatGlobalMessageRecipientLabel(filtered);
      return recipientsLabel ? `Groupe: ${recipientsLabel}` : 'Canal de groupe';
    }

    function findGlobalGroupNameByMembers(memberIds = []) {
      const me = String(currentUser?.userId || '').trim();
      const normalized = Array.from(new Set((memberIds || [])
        .map((id) => String(id || '').trim())
        .filter((id) => id && id !== me)))
        .sort();
      if (normalized.length === 0) return '';
      for (const group of (groupCatalog || [])) {
        const groupMembers = Array.from(new Set(((group?.memberUserIds || [])
          .map((id) => String(id || '').trim())
          .filter((id) => id && id !== me))))
          .sort();
        if (groupMembers.length !== normalized.length) continue;
        if (groupMembers.every((id, idx) => id === normalized[idx])) {
          return String(group?.name || '').trim();
        }
      }
      return '';
    }

    function formatGlobalMessageNamedGroupLabel(memberIds = [], fallbackLabel = '') {
      const groupName = findGlobalGroupNameByMembers(memberIds);
      if (groupName) return `Groupe: ${groupName}`;
      const fallback = String(fallbackLabel || '').trim();
      if (fallback) return fallback;
      return formatGlobalMessageGroupChannelLabel(memberIds);
    }

    /** Message tel qu'il est signé, envoyé et reçu. */
    function normalizeSharedMessage(msg) {
      const incomingCreatedAt = Number(msg.createdAt || Date.now());
      const incomingUpdatedAt = Number(msg.updatedAt || msg.editedAt || msg.deletedAt || incomingCreatedAt);
      const normalizedRecipientIds = getGlobalMessageRecipientIds(msg);
      return {
        messageId: String(msg.messageId || '').trim(),
        conversationId: String(msg.conversationId || ''),
        fromUserId: String(msg.fromUserId || ''),
        fromName: String(msg.fromName || ''),
        toUserId: String(msg.toUserId || ''),
        toUserIds: normalizedRecipientIds,
        toName: String(msg.toName || ''),
        content: String(msg.content || ''),
        contentHtml: sanitizeProjectDescriptionHtml(msg.contentHtml || ''),
        attachments: Array.isArray(msg.attachments) ? msg.attachments : [],
        replyTo: msg.replyTo && typeof msg.replyTo === 'object'
          ? {
              messageId: String(msg.replyTo.messageId || '').trim(),
              authorName: String(msg.replyTo.authorName || '').trim(),
              excerpt: String(msg.replyTo.excerpt || '').trim()
            }
          : null,
        reactions: normalizeMessageReactions(msg.reactions),
        reactionTimes: Object.fromEntries(Object.entries(msg.reactionTimes || {}).map(([userId, time]) => [userId, Number(time) || 0])),
        createdAt: incomingCreatedAt,
        editedAt: Number(msg.editedAt || 0) || undefined,
        deletedAt: Number(msg.deletedAt || 0) || undefined,
        updatedAt: incomingUpdatedAt,
        source: 'shared',
        signature: msg.signature,
        reactionSignatures: { ...msg.reactionSignatures }
      };
    }

    async function syncGlobalMessagesFromSharedFolder() {
      if (!sharedFolderHandle) return { loaded: 0 };
      const { getReaction, mergeMessages } = window.TaskMDAListMerge;
      let loaded = 0;
      try {
        for await (const msg of teamExchange.readNew('messages')) {
          const { messageId } = msg;
          const existing = await getDecrypted('globalMessages', messageId, 'messageId');
          const me = String(currentUser?.userId || '');
          const merged = existing ? mergeMessages(existing, msg) : msg;
          // Un collègue a écrit le fichier sans connaître mon dernier changement : il repart, avec les siens.
          const isMissing = (field) => String(merged[field] || '') !== String(msg[field] || '');
          if (getReaction(merged.reactions, me) !== getReaction(msg.reactions, me)
            || (msg.fromUserId === me && (isMissing('content') || isMissing('deletedAt')))) await shareGlobalMessage(merged);
          if (existing && JSON.stringify(merged) === JSON.stringify(existing)) continue;
          await putEncrypted('globalMessages', merged, 'messageId');
          loaded += 1;
          if (existing) continue;
          // Une conversation masquée revient au prochain message.
          globalMessageHiddenGroupChannels.delete(msg.conversationId);
          if (msg.toUserId === me) globalMessageHiddenPeerConversations.delete(msg.fromUserId);
          saveGlobalMessageHiddenGroupChannels();
          saveGlobalMessageHiddenPeerConversations();
          const toUserId = String(msg.toUserId || '');
          const isBroadcast = isGlobalBroadcastTarget(toUserId);
          const isGroup = isGlobalGroupTarget(toUserId) || isGlobalGroupConversationId(String(msg.conversationId || ''));
          const isForMe = toUserId === me || isBroadcast || (isGroup && msg.toUserIds.includes(me));
          if (isForMe && String(msg.fromUserId || '') !== me) {
            const hintValue = isBroadcast
              ? GLOBAL_MESSAGE_BROADCAST_TARGET
              : (isGroup
                ? `${GLOBAL_MESSAGE_GROUP_SELECTION_PREFIX}${String(msg.conversationId || '').trim()}`
                : '');
            addNotification(
              isBroadcast ? 'Canal général' : (isGroup ? 'Canal groupe' : 'Message hors projet'),
              isBroadcast
                ? `${msg.fromName || fallbackDirectoryName(msg.fromUserId)} a publié dans le canal général`
                : (isGroup
                  ? `${msg.fromName || fallbackDirectoryName(msg.fromUserId)} a écrit dans ${String(msg.toName || 'un canal de groupe')}`
                  : `${msg.fromName || fallbackDirectoryName(msg.fromUserId)} vous a écrit`),
              null,
              {
                targetView: 'messages',
                actorUserId: msg.fromUserId,
                actorName: msg.fromName || '',
                targetType: 'global-message',
                targetId: messageId,
                hint: hintValue,
                dedupeKey: `global-message:${messageId}`,
                linkLabel: isBroadcast || isGroup ? 'Ouvrir le canal' : 'Ouvrir la messagerie'
              }
            );
          }
        }
      } catch (error) {
        if (error?.name !== 'NotFoundError') {
          console.warn('Global message shared sync failed:', error);
        }
      }
      if (loaded > 0 && workspaceMode === 'global' && globalWorkspaceView === 'messages') {
        await renderGlobalMessages();
      }
      return { loaded };
    }

    function formatGlobalMessageRecipientLabel(recipientIds = []) {
      const labels = recipientIds
        .map((id) => resolveKnownUserIdentity(id, knownUsersCache.get(String(id || '').trim())?.name || '').name || fallbackDirectoryName(id))
        .filter(Boolean);
      if (labels.length === 0) return '';
      if (labels.length === 1) return labels[0];
      if (labels.length === 2) return `${labels[0]} et ${labels[1]}`;
      return `${labels[0]}, ${labels[1]} +${labels.length - 2}`;
    }


    function normalizeMentionHandle(value) {
      const raw = String(value || '').toLowerCase();
      const noAccent = raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return noAccent.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'agent';
    }

    async function buildGlobalMentionCatalog() {
      const users = await getKnownUsersForGlobalGroups();
      const byHandle = new Map();
      const byDisplayName = new Map();
      const byUserId = new Map();
      const used = new Set();
      users.forEach((user) => {
        const userId = String(user?.userId || '').trim();
        if (!userId) return;
        const displayName = String(user?.name || fallbackDirectoryName(userId)).trim();
        if (!displayName) return;
        let handle = normalizeMentionHandle(displayName);
        if (!handle) handle = `agent-${userId.slice(0, 6)}`;
        let suffix = 2;
        let unique = handle;
        while (used.has(unique)) {
          unique = `${handle}-${suffix++}`;
        }
        used.add(unique);
        const row = { userId, name: displayName, email: String(user?.email || ''), handle: unique };
        byHandle.set(unique, row);
        byDisplayName.set(normalizeSearch(displayName), row);
        byUserId.set(userId, row);
      });
      return { byHandle, byDisplayName, byUserId, users: Array.from(byUserId.values()) };
    }

    function extractMentionedUserIdsFromText(content, catalog) {
      const text = String(content || '');
      const ids = new Set();
      if (!catalog) return ids;

      const handleRegex = /@([a-z0-9][a-z0-9._-]{1,30})/gi;
      let match = null;
      while ((match = handleRegex.exec(text)) !== null) {
        const handle = normalizeMentionHandle(match[1]);
        const user = catalog.byHandle.get(handle);
        if (user?.userId) ids.add(user.userId);
      }

      const bracketRegex = /@\[([^\]]{2,80})\]/g;
      while ((match = bracketRegex.exec(text)) !== null) {
        const key = normalizeSearch(match[1]);
        const user = catalog.byDisplayName.get(key);
        if (user?.userId) ids.add(user.userId);
      }
      return ids;
    }

    function renderGlobalFeedContentHtml(content, catalog) {
      const raw = String(content || '');
      const sanitizedHtml = sanitizeProjectDescriptionHtml(raw, { allowRichTextInlineStyles: true });
      const host = document.createElement('div');
      host.innerHTML = sanitizedHtml;

      const replaceMentionsInTextNode = (textNode) => {
        const text = String(textNode?.textContent || '');
        if (!text || !text.includes('@')) return;
        const mentionRegex = /@\[(.+?)\]|@([a-z0-9][a-z0-9._-]{1,30})/gi;
        let match = null;
        let cursor = 0;
        const parts = [];

        while ((match = mentionRegex.exec(text)) !== null) {
          const start = Number(match.index || 0);
          const end = start + String(match[0] || '').length;
          if (start > cursor) {
            parts.push(document.createTextNode(text.slice(cursor, start)));
          }
          const bracketName = String(match[1] || '').trim();
          const handleRaw = String(match[2] || '').trim();
          let mentionLabel = '';
          if (bracketName) {
            const user = catalog?.byDisplayName?.get(normalizeSearch(bracketName));
            mentionLabel = user ? `@${user.name} (@${user.handle})` : `@${bracketName}`;
          } else {
            const user = catalog?.byHandle?.get(normalizeMentionHandle(handleRaw));
            mentionLabel = user ? `@${user.name} (@${user.handle})` : `@${handleRaw}`;
          }
          const mentionEl = document.createElement('span');
          mentionEl.className = 'feed-mention';
          mentionEl.textContent = mentionLabel;
          parts.push(mentionEl);
          cursor = end;
        }
        if (!parts.length) return;
        if (cursor < text.length) {
          parts.push(document.createTextNode(text.slice(cursor)));
        }
        textNode.replaceWith(...parts);
      };

      const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
      const textNodes = [];
      let current = null;
      while ((current = walker.nextNode())) {
        textNodes.push(current);
      }
      textNodes.forEach(replaceMentionsInTextNode);
      return host.innerHTML;
    }

    const getPostVersion = (post) => Math.max(Number(post?.updatedAt || 0), Number(post?.deletedAt || 0), Number(post?.createdAt || 0));

    /** Range une information reçue si elle est plus récente que celle de ce poste ; `null` sinon. */
    async function receiveGlobalPost(post) {
      const postId = String(post.postId || '').trim();
      if (!postId) return null;
      const existing = await getDecrypted('globalPosts', postId, 'postId');
      if (existing && (existing.authorUserId !== post.authorUserId || getPostVersion(existing) >= getPostVersion(post))) return null;
      const isRemoved = Boolean(Number(post.deletedAt || 0));
      const asList = (value) => (Array.isArray(value) && !isRemoved ? value : []);
      const received = {
        postId,
        authorUserId: String(post.authorUserId || ''),
        authorName: String(post.authorName || ''),
        title: isRemoved ? '' : String(post.title || ''),
        content: isRemoved ? '' : String(post.content || ''),
        mentions: asList(post.mentions).map((id) => String(id || '').trim()).filter(Boolean),
        refs: asList(post.refs),
        linkedDocIds: asList(post.linkedDocIds).map(String),
        files: asList(post.files).map(({ id, name, type, size, storagePath }) => ({
          id: String(id || ''), name: String(name || 'Document'), type: String(type || ''), size: Number(size) || 0, storagePath: String(storagePath || '')
        })),
        createdAt: Number(post.createdAt || Date.now()),
        updatedAt: getPostVersion(post),
        editedAt: Number(post.editedAt || 0) || null,
        deletedAt: Number(post.deletedAt || 0) || null,
        source: 'shared',
        isAuto: Boolean(post.isAuto),
        autoKind: String(post.autoKind || '').trim(),
        sourceEventId: String(post.sourceEventId || '').trim(),
        audienceUnits: normalizeFeedAudienceUnits(post.audienceUnits),
        relay: isRemoved ? null : normalizeFeedRelay(post.relay)
      };
      await putEncrypted('globalPosts', received, 'postId');
      return { received, existing };
    }

    /** Prévient d'une mention, ou d'une information destinée à l'une de ses unités ; une correction ne prévient que si elle ajoute l'une ou l'autre. */
    async function notifyReceivedPost({ received, existing }, audienceContext) {
      const me = String(currentUser?.userId || '');
      if (!me || received.deletedAt || received.authorUserId === me) return;
      const details = {
        targetView: 'feed',
        targetType: 'global-post',
        targetId: received.postId,
        actorUserId: received.authorUserId,
        actorName: received.authorName,
        linkLabel: 'Ouvrir l’information'
      };
      if (received.mentions.includes(me)) {
        if (existing?.mentions?.includes(me)) return;
        addNotification('Mention', `${received.authorName || fallbackDirectoryName(received.authorUserId)} vous a mentionné`, null, {
          ...details, dedupeKey: `global-post-mention:${received.postId}:${me}`
        });
      } else if (isGlobalPostForMyUnitsInContext(received, audienceContext) && !(existing && isGlobalPostForMyUnitsInContext(existing, audienceContext))) {
        const units = received.audienceUnits.map((unit) => unit.label).filter(Boolean).join(', ');
        addNotification('Information', `${received.relay ? 'Information transmise' : 'Nouvelle information'} pour ${units || 'votre unité'}`, null, {
          ...details, dedupeKey: `global-post-audience:${received.postId}:${me}`
        });
      }
    }

    async function syncGlobalFeedFromSharedFolder() {
      if (!sharedFolderHandle) return { loaded: 0 };
      let loaded = 0;
      let audienceContext = null;
      try {
        for await (const post of teamExchange.readNew('feed')) {
          const change = await receiveGlobalPost(post);
          if (!change) continue;
          loaded += 1;
          audienceContext = audienceContext || await buildFeedAudienceContext();
          await notifyReceivedPost(change, audienceContext);
        }
      } catch (error) {
        if (error?.name !== 'NotFoundError') {
          console.warn('Global feed shared sync failed:', error);
        }
      }
      if (loaded > 0) {
        if (isGlobalFeedViewActive()) await renderGlobalFeed();
        await refreshHome();
      }
      return { loaded };
    }

    // ============================================================================
    // DIFFUSION CIBLÉE DU FIL D'INFO : unités = communautés / services / groupes du Workflow.
    // Filtre d'affichage uniquement : les fichiers du dossier partagé restent lisibles.
    // ============================================================================
    const FEED_UNIT_TYPE_LABELS = Object.freeze({ community: 'Communauté', service: 'Service', group: 'Groupe' });
    let feedAudienceContextCache = null;


    function listFeedUnitIds(values) {
      const out = [];
      const visit = (value) => {
        if (Array.isArray(value)) {
          value.forEach(visit);
          return;
        }
        String(value ?? '').split(',').forEach((part) => {
          const id = part.trim();
          if (id) out.push(id);
        });
      };
      visit(values);
      return Array.from(new Set(out));
    }

    function buildFeedUnitDirectory(communities, services, groups) {
      const units = [];
      (communities || []).forEach((row) => {
        if (row?.id) units.push({ key: `community:${row.id}`, type: 'community', label: String(row.name || 'Communauté').trim(), parentKey: '' });
      });
      (services || []).forEach((row) => {
        if (row?.id) units.push({ key: `service:${row.id}`, type: 'service', label: String(row.name || 'Service').trim(), parentKey: row.communityId ? `community:${row.communityId}` : '' });
      });
      (groups || []).forEach((row) => {
        if (row?.id) units.push({ key: `group:${row.id}`, type: 'group', label: String(row.name || 'Groupe').trim(), parentKey: row.serviceId ? `service:${row.serviceId}` : '' });
      });
      return { units, byKey: new Map(units.map((unit) => [unit.key, unit])) };
    }

    /**
     * Unités dont l'utilisateur est membre, étendues vers le haut (groupe → service → communauté) :
     * une information ciblant une unité touche ainsi toutes les unités qu'elle contient.
     */
    function computeFeedMemberUnitKeys(myAgents, groups, directory) {
      const keys = new Set();
      const agentIds = new Set((myAgents || []).map((agent) => String(agent?.id || '')).filter(Boolean));
      (myAgents || []).forEach((agent) => {
        listFeedUnitIds([agent?.communityId, agent?.communityIds]).forEach((id) => keys.add(`community:${id}`));
        listFeedUnitIds([agent?.serviceId, agent?.serviceIds]).forEach((id) => keys.add(`service:${id}`));
        listFeedUnitIds(agent?.groupIds).forEach((id) => keys.add(`group:${id}`));
      });
      (groups || []).forEach((group) => {
        if (group?.id && listFeedUnitIds(group.memberAgentIds).some((id) => agentIds.has(id))) keys.add(`group:${group.id}`);
      });
      Array.from(keys).forEach((key) => {
        let parentKey = directory.byKey.get(key)?.parentKey || '';
        for (let depth = 0; parentKey && depth < 5; depth += 1) {
          keys.add(parentKey);
          parentKey = directory.byKey.get(parentKey)?.parentKey || '';
        }
      });
      return keys;
    }

    /**
     * Groupes = unités Workflow (communautés, services, groupes), référence commune partagée entre postes.
     * Membres = comptes reliés aux agents de l'unité ou d'une unité qu'elle contient : même règle que la
     * diffusion ciblée du fil (`getWorkflowAgentsForIdentity` puis `computeFeedMemberUnitKeys`).
     */
    async function buildWorkflowUnitGroups() {
      const [communities, services, groups, agents, users, directoryUsers] = await Promise.all([
        getAllDecrypted('workflowCommunities', 'id'),
        getAllDecrypted('workflowServices', 'id'),
        getAllDecrypted('workflowGroups', 'id'),
        getAllDecrypted('workflowAgents', 'id'),
        getAllDecrypted('users', 'userId'),
        getAllDecrypted('directoryUsers', 'userId')
      ]);
      const directory = buildFeedUnitDirectory(communities, services, groups);
      const membersByKey = new Map(directory.units.map((unit) => [unit.key, new Set()]));
      const accounts = new Map();
      [].concat(users || [], directoryUsers || []).forEach((row) => {
        const userId = String(row?.userId || '').trim();
        if (userId && !accounts.has(userId)) accounts.set(userId, String(row?.name || '').trim());
      });
      (agents || []).forEach((agent) => {
        const userId = String(agent?.metadata?.userId || '').trim();
        if (userId && !accounts.has(userId)) accounts.set(userId, String(agent?.displayName || '').trim());
      });
      accounts.forEach((name, userId) => {
        const accountAgents = window.TaskMDAWorkflow?.getWorkflowAgentsForIdentity?.(agents, userId, name) || [];
        if (!accountAgents.length) return;
        computeFeedMemberUnitKeys(accountAgents, groups, directory).forEach((key) => membersByKey.get(key)?.add(userId));
      });
      return directory.units.map((unit) => ({
        groupKey: unit.key,
        name: `${FEED_UNIT_TYPE_LABELS[unit.type]} · ${unit.label}`,
        description: 'Workflow › Organisation',
        memberUserIds: Array.from(membersByKey.get(unit.key) || []),
        source: 'workflow'
      }));
    }

    /**
     * Conversion explicite des groupes métier locaux (Référentiels) en groupes Workflow, référence commune.
     * Réservée aux profils autorisés à modifier le Workflow. Un groupe Workflow de même nom (casse et accents
     * ignorés) est complété plutôt que dupliqué ; chaque membre devient l'agent relié à son compte (créé au besoin).
     * Identifiants déterministes : deux postes qui convertissent le même groupe produisent les mêmes entités.
     * Les liens « Groupes referentiel » des tâches et procédures Workflow sont reportés sur le groupe converti.
     */
    async function convertLocalGroupsToWorkflow(groupKeys = null) {
      if (!(await canEditSiVersions())) {
        showToast('Conversion réservée aux Admins application et managers Workflow');
        return 0;
      }
      const wanted = Array.isArray(groupKeys) ? new Set(groupKeys) : null;
      const localGroups = ((await getAllDecrypted('globalGroups', 'groupKey')) || [])
        .filter((group) => group?.groupKey && (!wanted || wanted.has(group.groupKey)));
      if (!localGroups.length) return 0;
      const [workflowGroups, agents, users, directoryUsers, workflowTasks, procedures] = await Promise.all([
        getAllDecrypted('workflowGroups', 'id'),
        getAllDecrypted('workflowAgents', 'id'),
        getAllDecrypted('users', 'userId'),
        getAllDecrypted('directoryUsers', 'userId'),
        getAllDecrypted('workflowTasks', 'id'),
        getAllDecrypted('workflowProcedures', 'id')
      ]);
      const accountNames = new Map();
      [].concat(users || [], directoryUsers || []).forEach((row) => {
        const userId = String(row?.userId || '').trim();
        if (userId && !accountNames.has(userId)) accountNames.set(userId, String(row?.name || '').trim());
      });
      const toHex = (value) => Array.from(new TextEncoder().encode(value), (byte) => byte.toString(16).padStart(2, '0')).join('');
      const changedAgents = new Set();
      const keyMap = new Map();
      const stamp = Date.now();

      for (const local of localGroups) {
        const name = String(local.name || local.groupKey).trim();
        const nameKey = normalizeSearch(name).trim();
        let group = (workflowGroups || []).find((row) => normalizeSearch(row?.name || '').trim() === nameKey);
        if (!group) {
          group = {
            id: `wf-group-local-${toHex(nameKey)}`,
            name,
            description: String(local.description || '').trim(),
            type: 'metier',
            serviceId: null,
            memberAgentIds: [],
            metadata: { convertedFrom: 'globalGroup' },
            createdAt: stamp,
            updatedAt: stamp
          };
          workflowGroups.push(group);
        }
        const memberAgentIds = new Set(listFeedUnitIds(group.memberAgentIds));
        for (const rawUserId of (local.memberUserIds || [])) {
          const userId = String(rawUserId || '').trim();
          if (!userId) continue;
          const displayName = accountNames.get(userId) || userId;
          let agent = (window.TaskMDAWorkflow?.getWorkflowAgentsForIdentity?.(agents, userId, displayName) || [])[0];
          if (!agent) {
            agent = {
              id: `wf-agent-user-${toHex(userId)}`,
              displayName,
              handle: buildUniqueWorkflowAgentHandle(displayName, agents),
              title: 'Agent',
              serviceId: null,
              serviceIds: [],
              communityId: null,
              communityIds: [],
              groupIds: [],
              managerAgentId: null,
              mission: '',
              responsibilities: [],
              skills: [],
              tools: [],
              canEditWorkflow: false,
              metadata: { userId, source: 'group_conversion' },
              createdAt: stamp,
              updatedAt: stamp
            };
            agents.push(agent);
            changedAgents.add(agent);
          }
          memberAgentIds.add(agent.id);
          const agentGroupIds = listFeedUnitIds(agent.groupIds);
          if (!agentGroupIds.includes(group.id)) {
            agent.groupIds = agentGroupIds.concat(group.id);
            agent.updatedAt = stamp;
            changedAgents.add(agent);
          }
        }
        group.memberAgentIds = Array.from(memberAgentIds);
        group.updatedAt = stamp;
        await putWorkflowRowAndShare('workflowGroups', group, 'id');
        keyMap.set(local.groupKey, `group:${group.id}`);
      }
      for (const agent of changedAgents) {
        await putWorkflowRowAndShare('workflowAgents', agent, 'id');
      }
      for (const [storeName, rows] of [['workflowTasks', workflowTasks], ['workflowProcedures', procedures]]) {
        for (const row of (rows || [])) {
          const keys = listFeedUnitIds(row?.linkedGroupKeys);
          if (!keys.some((key) => keyMap.has(key))) continue;
          await putWorkflowRowAndShare(storeName, {
            ...row,
            linkedGroupKeys: Array.from(new Set(keys.map((key) => keyMap.get(key) || key))),
            updatedAt: stamp
          }, 'id');
        }
      }
      for (const local of localGroups) {
        await deleteFromStore('globalGroups', local.groupKey);
      }
      await refreshGlobalTaxonomyCache();
      return localGroups.length;
    }

    function getFeedPostAudience(post) {
      return Array.isArray(post?.audienceUnits) ? post.audienceUnits : [];
    }

    function isGlobalPostForMyUnitsInContext(post, ctx) {
      return getFeedPostAudience(post).some((unit) => ctx.memberKeys.has(String(unit?.key || '')));
    }

    // Visible : information publique, ou auteur, personne mentionnée, membre d'une unité ciblée, super-admin.
    function isGlobalPostVisibleInContext(post, ctx) {
      if (!getFeedPostAudience(post).length || ctx.isSuperAdmin) return true;
      const me = ctx.userId;
      if (me && String(post?.authorUserId || '') === me) return true;
      if (me && (Array.isArray(post?.mentions) ? post.mentions : []).map((id) => String(id || '')).includes(me)) return true;
      return isGlobalPostForMyUnitsInContext(post, ctx);
    }

    async function buildFeedAudienceContext() {
      const [communities, services, groups, agents] = await Promise.all([
        getAllDecrypted('workflowCommunities', 'id'),
        getAllDecrypted('workflowServices', 'id'),
        getAllDecrypted('workflowGroups', 'id'),
        getAllDecrypted('workflowAgents', 'id')
      ]);
      const directory = buildFeedUnitDirectory(communities, services, groups);
      const myAgents = window.TaskMDAWorkflow?.getWorkflowAgentsForIdentity?.(agents, currentUser?.userId, currentUser?.name) || [];
      feedAudienceContextCache = {
        directory,
        memberKeys: computeFeedMemberUnitKeys(myAgents, groups, directory),
        userId: String(currentUser?.userId || ''),
        isSuperAdmin: isSuperAdmin()
      };
      return feedAudienceContextCache;
    }

    async function filterVisibleGlobalPosts(posts) {
      const ctx = await buildFeedAudienceContext();
      return (Array.isArray(posts) ? posts : []).filter((post) => isGlobalPostVisibleInContext(post, ctx));
    }

    const isNotePost = (post) => /^(global|project)-note:/.test(post.sourceEventId || '');

    /** Une activité automatique, ou une note montrée dans le fil, ne se modifie pas ici. */
    function canManageGlobalPost(post) {
      return !post.isAuto && !isNotePost(post) && (getCurrentUserIdAliases().has(post.authorUserId) || isSuperAdmin());
    }

    function normalizeFeedAudienceUnits(raw) {
      const seen = new Set();
      return (Array.isArray(raw) ? raw : []).map((unit) => {
        const key = String(unit?.key || '').trim();
        const type = key.split(':')[0];
        if (!/^(community|service|group):.+$/.test(key) || seen.has(key)) return null;
        seen.add(key);
        return { key, type, label: String(unit?.label || '').trim().slice(0, 120) };
      }).filter(Boolean);
    }

    function normalizeFeedRelay(raw) {
      if (!raw || typeof raw !== 'object') return null;
      return {
        originPostId: String(raw.originPostId || '').trim(),
        originAuthorName: String(raw.originAuthorName || '').trim().slice(0, 120),
        originCreatedAt: Number(raw.originCreatedAt || 0) || null,
        byName: String(raw.byName || '').trim().slice(0, 120),
        comment: String(raw.comment || '').trim().slice(0, 1000)
      };
    }

    function resolveWorkflowStoreByEntityType(entityType) {
      const key = String(entityType || '').trim();
      const mapping = {
        community: 'workflowCommunities',
        service: 'workflowServices',
        group: 'workflowGroups',
        agent: 'workflowAgents',
        task: 'workflowTasks',
        procedure: 'workflowProcedures',
        software: 'workflowSoftware',
        job_title: 'workflowJobTitles',
        role: 'workflowRoles',
        process: 'workflowProcesses',
        step: 'workflowProcessSteps',
        flow: 'workflowFlows',
        template: 'workflowProcessTemplates',
        metric: 'workflowMetrics',
        audit: 'workflowAudit',
        history: 'workflowHistory',
        permission_profile: 'workflowPermissionProfiles',
        permission_assignment: 'workflowPermissionAssignments',
        permission_request: 'workflowPermissionRequests',
        permission_review: 'workflowPermissionReviews',
        permission_audit: 'workflowPermissionAudit',
        contingency_plan: 'workflowContingencyPlans',
        contingency_action: 'workflowContingencyActions',
        contingency_activation: 'workflowContingencyActivations',
        contingency_exercise: 'workflowContingencyExercises',
        contingency_review: 'workflowContingencyReviews',
        contingency_audit: 'workflowContingencyAudit',
        // Versions logicielles de l'État du SI : partagées par le même canal que le Workflow.
        software_version: 'softwareVersions',
        // Thématiques globales : référentiel de classement commun à tous les postes.
        global_theme: 'globalThemes',
        // Réglages choisis par l'administrateur (TEAM_SETTINGS).
        team_setting: 'appSettings'
      };
      return mapping[key] || null;
    }

    /** Magasin d'une fiche reçue ou renvoyée ; parmi les réglages, seuls ceux de l'équipe circulent. */
    function resolveSharedWorkflowStore(entityType, entityId) {
      const storeName = resolveWorkflowStoreByEntityType(entityType);
      return storeName === 'appSettings' && !Object.hasOwn(TEAM_SETTINGS, entityId) ? null : storeName;
    }

    // Champ identifiant des stores partagés par le canal Workflow (« id » par défaut).
    const WORKFLOW_SHARED_ID_FIELDS = { softwareVersions: 'softwareId', globalThemes: 'themeKey', appSettings: 'key' };

    function resolveWorkflowEntityTypeByStoreName(storeName) {
      const key = String(storeName || '').trim();
      const mapping = {
        workflowCommunities: 'community',
        workflowServices: 'service',
        workflowGroups: 'group',
        workflowAgents: 'agent',
        workflowTasks: 'task',
        workflowProcedures: 'procedure',
        workflowSoftware: 'software',
        workflowJobTitles: 'job_title',
        workflowRoles: 'role',
        workflowProcesses: 'process',
        workflowProcessSteps: 'step',
        workflowFlows: 'flow',
        workflowProcessTemplates: 'template',
        workflowMetrics: 'metric',
        workflowAudit: 'audit',
        workflowHistory: 'history',
        workflowPermissionProfiles: 'permission_profile',
        workflowPermissionAssignments: 'permission_assignment',
        workflowPermissionRequests: 'permission_request',
        workflowPermissionReviews: 'permission_review',
        workflowPermissionAudit: 'permission_audit',
        workflowContingencyPlans: 'contingency_plan',
        workflowContingencyActions: 'contingency_action',
        workflowContingencyActivations: 'contingency_activation',
        workflowContingencyExercises: 'contingency_exercise',
        workflowContingencyReviews: 'contingency_review',
        workflowContingencyAudit: 'contingency_audit',
        softwareVersions: 'software_version',
        globalThemes: 'global_theme',
        appSettings: 'team_setting'
      };
      return mapping[key] || '';
    }

    async function syncWorkflowFromSharedFolder() {
      if (!sharedFolderHandle) return { loaded: 0 };
      let loaded = 0;
      const referentialStoresLoaded = new Set();
      const teamSettingsLoaded = new Set();
      try {
        for await (const payload of teamExchange.readNew('workflow')) {
          const changeId = String(payload.changeId || '').trim();
          if (!changeId || knownWorkflowChangeIds.has(changeId)) continue;
          const entityType = String(payload.entityType || '').trim();
          const action = String(payload.action || '').trim();
          const entity = payload.entity || null;
          const idField = WORKFLOW_SHARED_ID_FIELDS[resolveWorkflowStoreByEntityType(entityType)] || 'id';
          const entityId = String(payload.entityId || entity?.[idField] || '').trim();
          const storeName = resolveSharedWorkflowStore(entityType, entityId);
          if (!storeName || !entityId) continue;

          if (action !== 'delete' && (!entity || String(entity[idField] || '') !== entityId)) continue;
          const changed = await receiveWorkflowChange(storeName, entityId, idField, { action, updatedAt: payload.updatedAt, entity });
          knownWorkflowChangeIds.add(changeId);
          if (!changed) continue;
          loaded += 1;
          if (storeName === 'appSettings') teamSettingsLoaded.add(entityId);
          else if (WORKFLOW_SHARED_ID_FIELDS[storeName]) referentialStoresLoaded.add(storeName);
        }
        await shareTeamSettingsOnce();
      } catch (error) {
        if (error?.name !== 'NotFoundError') {
          console.warn('Workflow shared sync failed:', error);
        }
      }
      if (loaded > 0 && workspaceMode === 'global' && globalWorkspaceView === 'workflow') {
        await renderWorkflowWorkspace();
      }
      // Versions logicielles et thématiques reçues : catalogue rafraîchi (et État du SI s'il est affiché).
      if (referentialStoresLoaded.size > 0) {
        await refreshGlobalTaxonomyCache();
        if ((referentialStoresLoaded.has('softwareVersions') || referentialStoresLoaded.has('workflowSoftware')) && isGlobalViewActive('si')) await listsRuntime.render('si');
      }
      if (teamSettingsLoaded.has('team:menu')) await loadViewOptions();
      if (teamSettingsLoaded.has('team:links')) await renderDashboardQuickLinks();
      if (teamSettingsLoaded.size > 0) await renderGlobalSettings();
      return { loaded };
    }

    /** Enregistre des documents hors projet et renvoie leurs identifiants ; en cas d'échec, aucun n'est gardé. */
    async function createStandaloneDocuments(files, shared) {
      const ids = [];
      for (const file of files) {
        const created = await nexusApi.documents.create({ ...file, ...shared }, { silent: true });
        if (!created.ok) {
          await cleanupGlobalDocsByIds(ids);
          throw new Error(created.message);
        }
        ids.push(created.document.id);
      }
      return ids;
    }

    async function cleanupGlobalDocsByIds(docIds = []) {
      const normalizedIds = Array.from(new Set(
        (Array.isArray(docIds) ? docIds : [])
          .map((id) => String(id || '').trim())
          .filter(Boolean)
      ));
      if (normalizedIds.length === 0) return;
      for (const docId of normalizedIds) {
        const doc = await nexusApi.documents.get(docId);
        if (!doc) continue;
        if (doc.storageMode === 'fs'
          && doc.storagePath
          && sharedFolderHandle
          && window.TaskMDADocumentStorage?.removeFile) {
          try {
            await window.TaskMDADocumentStorage.removeFile(sharedFolderHandle, doc.storagePath);
          } catch (_) {}
        }
        await nexusApi.documents.remove(docId);
      }
    }

    function getFeedDigestFileExtension(fileName) {
      const name = String(fileName || '').toLowerCase().trim();
      const idx = name.lastIndexOf('.');
      return idx >= 0 ? name.slice(idx + 1) : '';
    }

    function stripHtmlTagsForDigest(html) {
      const source = String(html || '');
      if (!source) return '';
      const tmp = coreUtils.parseHtmlInert(source);
      return String(tmp.textContent || tmp.innerText || '').trim();
    }

    function normalizeDigestText(value) {
      return String(value || '')
        .replace(/\r/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .replace(/[ \t]{2,}/g, ' ')
        .trim();
    }

    function extractPrintableStringsFromBinary(buffer, minLen = 6) {
      const bytes = new Uint8Array(buffer || new ArrayBuffer(0));
      const out = [];
      let chunk = '';
      for (let i = 0; i < bytes.length; i += 1) {
        const code = bytes[i];
        const printable = (code >= 32 && code <= 126) || code === 9 || code === 10 || code === 13;
        if (printable) {
          chunk += String.fromCharCode(code);
        } else {
          if (chunk.length >= minLen) out.push(chunk);
          chunk = '';
        }
      }
      if (chunk.length >= minLen) out.push(chunk);
      return normalizeDigestText(out.join('\n'));
    }

    function sanitizeBinaryDigestText(rawText) {
      const source = normalizeDigestText(rawText);
      if (!source) return '';
      const forbidden = [
        /\/FlateDecode/i,
        /^<<.*>>$/i,
        /\bobj\b/i,
        /\bendobj\b/i,
        /\bstream\b/i,
        /\bendstream\b/i,
        /^\s*xref\s*$/i,
        /^\s*trailer\s*$/i,
        /\/Length\s+\d+/i
      ];
      const cleanedLines = source
        .split(/\n+/)
        .map((line) => line.trim())
        .filter((line) => line.length >= 12)
        .filter((line) => !forbidden.some((re) => re.test(line)));
      const merged = normalizeDigestText(cleanedLines.join('\n'));
      if (!merged) return '';
      const letters = (merged.match(/\p{L}/gu) || []).length;
      const ratio = letters / Math.max(merged.length, 1);
      if (ratio < 0.35) return '';
      return merged;
    }

    function byteArrayToLatin1String(bytes) {
      const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || new ArrayBuffer(0));
      const chunkSize = 0x8000;
      let out = '';
      for (let i = 0; i < arr.length; i += chunkSize) {
        const chunk = arr.subarray(i, i + chunkSize);
        out += String.fromCharCode(...chunk);
      }
      return out;
    }

    function latin1StringToBytes(value) {
      const source = String(value || '');
      const out = new Uint8Array(source.length);
      for (let i = 0; i < source.length; i += 1) {
        out[i] = source.charCodeAt(i) & 0xFF;
      }
      return out;
    }

    function decodeBytesWithCharset(bytes, charset) {
      const input = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
      const rawCharset = String(charset || '').trim().toLowerCase().replace(/^"+|"+$/g, '');
      const aliases = new Map([
        ['utf8', 'utf-8'],
        ['utf_8', 'utf-8'],
        ['us-ascii', 'windows-1252'],
        ['ascii', 'windows-1252'],
        ['latin1', 'iso-8859-1'],
        ['latin-1', 'iso-8859-1'],
        ['cp1252', 'windows-1252'],
        ['windows1252', 'windows-1252']
      ]);
      const normalized = aliases.get(rawCharset) || rawCharset || 'utf-8';
      const fallbacks = [normalized, 'utf-8', 'windows-1252', 'iso-8859-1'];
      for (const label of fallbacks) {
        try {
          const decoder = new TextDecoder(label, { fatal: false });
          return decoder.decode(input);
        } catch {
          continue;
        }
      }
      return byteArrayToLatin1String(input);
    }

    function decodeQuotedPrintableToBytes(value, isHeader = false) {
      let source = String(value || '');
      if (isHeader) source = source.replace(/_/g, ' ');
      source = source.replace(/=\r?\n/g, '');
      const out = [];
      for (let i = 0; i < source.length; i += 1) {
        const ch = source[i];
        if (ch === '=' && i + 2 < source.length) {
          const hex = source.slice(i + 1, i + 3);
          if (/^[0-9A-Fa-f]{2}$/.test(hex)) {
            out.push(parseInt(hex, 16));
            i += 2;
            continue;
          }
        }
        out.push(source.charCodeAt(i) & 0xFF);
      }
      return new Uint8Array(out);
    }

    function decodeBase64ToBytes(value) {
      const source = String(value || '').replace(/[^A-Za-z0-9+/=]/g, '');
      if (!source) return new Uint8Array(0);
      try {
        const binary = atob(source);
        const out = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i) & 0xFF;
        return out;
      } catch {
        return new Uint8Array(0);
      }
    }

    function decodeMimeEncodedWords(value) {
      const source = String(value || '');
      return source.replace(/=\?([^?]+)\?([bqBQ])\?([^?]*)\?=/g, (_m, charset, mode, payload) => {
        const transfer = String(mode || '').toLowerCase();
        const bytes = transfer === 'b'
          ? decodeBase64ToBytes(payload)
          : decodeQuotedPrintableToBytes(payload, true);
        return decodeBytesWithCharset(bytes, charset);
      });
    }

    function splitMimeHeaderAndBody(rawEntity) {
      const source = String(rawEntity || '');
      const m = source.match(/\r?\n\r?\n/);
      if (!m || m.index == null) {
        return { headerText: source, bodyText: '' };
      }
      const sepLen = m[0].length;
      return {
        headerText: source.slice(0, m.index),
        bodyText: source.slice(m.index + sepLen)
      };
    }

    function parseMimeHeaders(rawHeaderText) {
      const lines = String(rawHeaderText || '').split(/\r?\n/);
      const unfolded = [];
      let current = '';
      lines.forEach((line) => {
        if (/^\s/.test(line)) {
          current += ` ${line.trim()}`;
        } else {
          if (current) unfolded.push(current);
          current = line;
        }
      });
      if (current) unfolded.push(current);
      const headers = new Map();
      unfolded.forEach((line) => {
        const idx = line.indexOf(':');
        if (idx <= 0) return;
        const key = line.slice(0, idx).trim().toLowerCase();
        const value = line.slice(idx + 1).trim();
        if (!key) return;
        if (headers.has(key)) {
          headers.set(key, `${headers.get(key)}, ${value}`);
        } else {
          headers.set(key, value);
        }
      });
      return headers;
    }

    function parseMimeHeaderValue(headerValue, fallbackMain = '') {
      const source = String(headerValue || fallbackMain || '').trim();
      const chunks = source.split(';').map((part) => part.trim()).filter(Boolean);
      const main = String(chunks.shift() || fallbackMain || '').toLowerCase();
      const params = {};
      chunks.forEach((part) => {
        const eq = part.indexOf('=');
        if (eq <= 0) return;
        const key = part.slice(0, eq).trim().toLowerCase();
        let val = part.slice(eq + 1).trim();
        val = val.replace(/^"(.*)"$/, '$1');
        params[key] = val;
      });
      return { main, params };
    }

    function parseMimeContentType(contentTypeValue) {
      const parsed = parseMimeHeaderValue(contentTypeValue, 'text/plain');
      return { mimeType: parsed.main || 'text/plain', params: parsed.params || {} };
    }

    function splitMimeMultipartBody(rawBody, boundary) {
      const marker = `--${String(boundary || '').trim()}`;
      if (!marker || marker === '--') return [];
      const source = String(rawBody || '').replace(/\r\n/g, '\n');
      const chunks = source.split(marker);
      if (chunks.length <= 1) return [];
      const parts = [];
      chunks.slice(1).forEach((chunk) => {
        if (chunk.startsWith('--')) return;
        const cleaned = chunk.replace(/^\n+/, '').replace(/\n+$/, '');
        if (cleaned.trim()) parts.push(cleaned);
      });
      return parts;
    }

    function decodeMimeBodyToText(bodyText, transferEncoding, charset) {
      const encoding = String(transferEncoding || '').trim().toLowerCase();
      let bytes = new Uint8Array(0);
      if (encoding === 'base64') {
        bytes = decodeBase64ToBytes(bodyText);
      } else if (encoding === 'quoted-printable') {
        bytes = decodeQuotedPrintableToBytes(bodyText, false);
      } else {
        bytes = latin1StringToBytes(bodyText);
      }
      return decodeBytesWithCharset(bytes, charset);
    }

    function parseMimeEntity(rawEntity, defaultCharset = 'utf-8') {
      const { headerText, bodyText } = splitMimeHeaderAndBody(rawEntity);
      const headers = parseMimeHeaders(headerText);
      const contentType = parseMimeContentType(headers.get('content-type') || 'text/plain; charset=utf-8');
      const transferEncoding = headers.get('content-transfer-encoding') || '';
      const disposition = parseMimeHeaderValue(headers.get('content-disposition') || '', '');
      const charset = String(contentType.params.charset || defaultCharset || 'utf-8');

      if (contentType.mimeType.startsWith('multipart/')) {
        const boundary = contentType.params.boundary || '';
        const parts = splitMimeMultipartBody(bodyText, boundary);
        const aggregate = { plainParts: [], htmlParts: [], attachments: [] };
        parts.forEach((partRaw) => {
          const nested = parseMimeEntity(partRaw, charset);
          if (nested.plainParts.length) aggregate.plainParts.push(...nested.plainParts);
          if (nested.htmlParts.length) aggregate.htmlParts.push(...nested.htmlParts);
          if (nested.attachments.length) aggregate.attachments.push(...nested.attachments);
        });
        return aggregate;
      }

      const decoded = decodeMimeBodyToText(bodyText, transferEncoding, charset);
      if (contentType.mimeType.includes('text/html')) {
        return { plainParts: [], htmlParts: [decoded], attachments: [] };
      }
      if (contentType.mimeType.includes('text/plain')) {
        return { plainParts: [decoded], htmlParts: [], attachments: [] };
      }
      const fileName = String(
        disposition.params.filename
        || contentType.params.name
        || ''
      ).trim();
      return {
        plainParts: [],
        htmlParts: [],
        attachments: [{
          mimeType: contentType.mimeType || 'application/octet-stream',
          fileName,
          disposition: disposition.main || '',
          transferEncoding: String(transferEncoding || '').trim().toLowerCase(),
          payloadChars: String(bodyText || '').length
        }]
      };
    }

    function stringifyMimeHeaders(headers) {
      const rows = [];
      headers.forEach((value, key) => {
        rows.push(`${key}: ${decodeMimeEncodedWords(String(value || ''))}`);
      });
      return rows.join('\n').trim();
    }

    function extractRfc822CandidateFromMsgRaw(raw) {
      return feedDigestMimeRuntime?.extractRfc822CandidateFromMsgRaw?.(raw) || '';
    }

    function extractHtmlFragmentFromMsgRaw(raw) {
      return feedDigestMimeRuntime?.extractHtmlFragmentFromMsgRaw?.(raw) || '';
    }

    function extractMsgHeaderField(raw, fieldName) {
      return feedDigestMimeRuntime?.extractMsgHeaderField?.(raw, fieldName) || '';
    }

    function buildPdfStructuredPage(pageItems, options = {}) {
      return feedDigestPdfRuntime?.buildPdfStructuredPage?.(pageItems, options) || { text: '', html: '' };
    }

    async function extractPdfPageLinks(page) {
      try {
        const annotations = await page.getAnnotations({ intent: 'display' });
        return (annotations || [])
          .map((ann) => String(ann?.url || ann?.unsafeUrl || ann?.dest || '').trim())
          .filter(Boolean)
          .filter((value, index, arr) => arr.indexOf(value) === index);
      } catch {
        return [];
      }
    }

    function renderPdfPageLinksHtml(links = [], pageNo = 1, anchorPrefix = 'feed-digest-pdf') {
      return feedDigestPdfRuntime?.renderPdfPageLinksHtml?.(links, pageNo, anchorPrefix) || '';
    }

    function linkifyPdfMarkersToPageLinksSection(html, links = [], pageNo = 1, anchorPrefix = 'feed-digest-pdf') {
      return feedDigestPdfRuntime?.linkifyPdfMarkersToPageLinksSection?.(html, links, pageNo, anchorPrefix) || String(html || '');
    }

    async function extractPdfMarkdown(buffer) {
      return await feedDigestPdfRuntime?.extractPdfMarkdown?.(buffer) || '';
    }

    function renderDigestDetailsList(details = []) {
      return feedDigestPdfRuntime?.renderDigestDetailsList?.(details) || '';
    }

    function trimDigestTextForCompact(text, maxChars = 2600, maxLines = 28) {
      return feedDigestPdfRuntime?.trimDigestTextForCompact?.(text, maxChars, maxLines) || { text: '', truncated: false };
    }

    function renderDigestMarkdownHtml(markdownText) {
      return feedDigestPdfRuntime?.renderDigestMarkdownHtml?.(markdownText) || '';
    }

    function buildDigestContentHtml(digest, file, displayMode = 'compact') {
      return feedDigestContentRuntime?.buildDigestContentHtml?.(digest, file, displayMode) || '';
    }

    async function parseEmlDigest(raw, options = {}) {
      return await feedDigestMimeRuntime?.parseEmlDigest?.(raw, options) || {
        title: '',
        author: '',
        recipients: '',
        date: '',
        text: '',
        sourceHtml: '',
        headersDump: '',
        attachments: []
      };
    }

    function ensurePdfJsDigestReady() {
      const lib = globalThis.pdfjsLib;
      if (!lib || typeof lib.getDocument !== 'function') return false;
      if (lib.GlobalWorkerOptions && !lib.GlobalWorkerOptions.workerSrc) {
        lib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
      }
      return true;
    }

    async function extractFeedDigestFromFile(file) {
      const name = String(file?.name || 'document');
      const ext = getFeedDigestFileExtension(name);
      const type = String(file?.type || '').toLowerCase();

      if (ext === 'eml' || type === 'message/rfc822') {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const raw = byteArrayToLatin1String(bytes);
        const parsed = await parseEmlDigest(raw, { rawBytes: bytes });
        return {
          kind: 'email',
          title: parsed.title || name,
          sourceAuthor: parsed.author || '',
          sourceRecipients: parsed.recipients || '',
          sourceDate: parsed.date || '',
          text: parsed.text,
          sourceHtml: parsed.sourceHtml || '',
          headersDump: parsed.headersDump || '',
          attachments: Array.isArray(parsed.attachments) ? parsed.attachments : []
        };
      }

      if (ext === 'msg' || type.includes('vnd.ms-outlook')) {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const raw = byteArrayToLatin1String(bytes);
        const mimeCandidate = extractRfc822CandidateFromMsgRaw(raw);
        if (mimeCandidate) {
          const parsed = await parseEmlDigest(mimeCandidate);
          if (parsed && (parsed.text || parsed.sourceHtml)) {
            return {
              kind: 'email',
              title: parsed.title || name,
              sourceAuthor: parsed.author || '',
              sourceRecipients: parsed.recipients || '',
              sourceDate: parsed.date || '',
              text: parsed.text,
              sourceHtml: parsed.sourceHtml || '',
              headersDump: parsed.headersDump || '',
              attachments: Array.isArray(parsed.attachments) ? parsed.attachments : []
            };
          }
        }

        const htmlFragment = extractHtmlFragmentFromMsgRaw(raw);
        const printable = extractPrintableStringsFromBinary(buffer);
        const htmlText = normalizeDigestText(stripHtmlTagsForDigest(htmlFragment));
        const printableText = normalizeDigestText(printable);
        const text = htmlText || printableText;
        return {
          kind: 'email',
          title: extractMsgHeaderField(raw, 'Subject') || name,
          sourceAuthor: extractMsgHeaderField(raw, 'From'),
          sourceRecipients: extractMsgHeaderField(raw, 'To'),
          sourceDate: extractMsgHeaderField(raw, 'Date'),
          text,
          sourceHtml: htmlFragment || '',
          headersDump: '',
          attachments: [],
          degraded: true,
          unavailableReason: 'MSG parse heuristique (sans parser natif)'
        };
      }

      if (ext === 'html' || ext === 'htm' || type === 'text/html') {
        const html = await file.text();
        return {
          kind: 'html',
          title: name,
          text: normalizeDigestText(stripHtmlTagsForDigest(html))
        };
      }

      if (type.startsWith('text/') || ['txt', 'md', 'rtf'].includes(ext)) {
        const raw = await file.text();
        const text = ext === 'rtf'
          ? normalizeDigestText(raw.replace(/\\par[d]?/gi, '\n').replace(/\\'[0-9a-fA-F]{2}/g, '').replace(/[{}\\]/g, ' '))
          : normalizeDigestText(raw);
        return { kind: ext === 'md' ? 'markdown' : 'text', title: name, text };
      }

      if ((type.includes('pdf') || ext === 'pdf') && ensurePdfJsDigestReady()) {
        const buffer = await file.arrayBuffer();
        const markdown = await extractPdfMarkdown(new Uint8Array(buffer));
        const pdf = await globalThis.pdfjsLib.getDocument({ data: buffer, isEvalSupported: false }).promise;
        const anchorPrefix = `feed-digest-pdf-${Math.random().toString(36).slice(2, 9)}`;
        const pages = [];
        const pagesHtml = [];
        const pagesPreviewHtml = [];
        for (let pageNo = 1; pageNo <= pdf.numPages; pageNo += 1) {
          const page = await pdf.getPage(pageNo);
          const viewport = page.getViewport({ scale: 1 });
          const content = await page.getTextContent();
          const structured = buildPdfStructuredPage(content.items || [], { pageHeight: Number(viewport?.height || 0) });
          const links = await extractPdfPageLinks(page);
          const cleanPageText = structured.text.trim();
          if (cleanPageText) {
            pages.push(cleanPageText);
            const linkedPageHtml = linkifyPdfMarkersToPageLinksSection(
              structured.html || `<p>${escapeHtml(cleanPageText)}</p>`,
              links,
              pageNo,
              anchorPrefix
            );
            const pageHtml = `<article class="feed-digest-pdf-page"><h4>Page ${pageNo}</h4>${linkedPageHtml}${renderPdfPageLinksHtml(links, pageNo, anchorPrefix)}</article>`;
            pagesHtml.push(pageHtml);
            if (pagesPreviewHtml.length < FEED_DIGEST_COMPACT_PDF_PAGES) pagesPreviewHtml.push(pageHtml);
          }
        }
        let metadata = null;
        try {
          metadata = await pdf.getMetadata();
        } catch {
          metadata = null;
        }
        const info = metadata?.info || {};
        const metadataLines = [
          `Pages: ${Number(pdf.numPages || 0)}`,
          info?.Title ? `Titre: ${info.Title}` : '',
          info?.Author ? `Auteur: ${info.Author}` : '',
          info?.Subject ? `Sujet: ${info.Subject}` : '',
          info?.Creator ? `Créateur: ${info.Creator}` : '',
          info?.Producer ? `Producteur: ${info.Producer}` : '',
          info?.CreationDate ? `Création: ${info.CreationDate}` : '',
          info?.ModDate ? `Modification: ${info.ModDate}` : '',
          info?.PDFFormatVersion ? `Version PDF: ${info.PDFFormatVersion}` : ''
        ].filter(Boolean);
        return {
          kind: 'pdf',
          title: name,
          text: markdown || normalizeDigestText(pages.join('\n\n')),
          markdownSource: markdown || '',
          pagesHtml: pagesHtml.join(''),
          pagesPreviewHtml: pagesPreviewHtml.join(''),
          metadataLines
        };
      }

      if (type.includes('pdf') || ext === 'pdf') {
        return {
          kind: 'pdf',
          title: name,
          text: '',
          degraded: true,
          unavailableReason: 'PDF.js indisponible'
        };
      }

      if ((ext === 'docx' || ext === 'doc' || ext === 'odt') && globalThis.mammoth?.extractRawText) {
        const buffer = await file.arrayBuffer();
        const res = await globalThis.mammoth.extractRawText({ arrayBuffer: buffer });
        return { kind: 'office', title: name, text: normalizeDigestText(res?.value || '') };
      }

      if (ext === 'docx' || ext === 'doc' || ext === 'odt') {
        return {
          kind: 'office',
          title: name,
          text: '',
          degraded: true,
          unavailableReason: 'Mammoth indisponible'
        };
      }

      const buffer = await file.arrayBuffer();
      const fallbackText = sanitizeBinaryDigestText(extractPrintableStringsFromBinary(buffer));
      return {
        kind: ext || 'binary',
        title: name,
        text: fallbackText,
        degraded: true
      };
    }

    const FEED_DIGEST_COMPACT_TEXT_MAX_CHARS = 3200;
    const FEED_DIGEST_COMPACT_TEXT_MAX_LINES = 34;
    const FEED_DIGEST_COMPACT_PDF_PAGES = 2;

    function normalizeGlobalFeedDigestView(value, fallback = 'compact') {
      return feedDigestUiRuntime?.normalizeGlobalFeedDigestView?.(value, fallback)
        || (String(fallback || '').trim().toLowerCase() === 'full' ? 'full' : 'compact');
    }

    async function pickGlobalFeedDigestImportMode() {
      const picked = await feedDigestUiRuntime?.pickGlobalFeedDigestImportMode?.();
      if (picked === 'full' || picked === 'compact') return picked;
      const normalized = 'compact';
      globalFeedDigestViewMode = normalized;
      localStorage.setItem(GLOBAL_FEED_DIGEST_VIEW_STORAGE_KEY, normalized);
      return normalized;
    }

    function appendDigestBlocksToRichEditor(editorId, fallbackInputId, digestBlocksHtml = []) {
      return feedDigestEditorRuntime?.appendDigestBlocksToRichEditor?.(editorId, fallbackInputId, digestBlocksHtml) || false;
    }

    async function requestDigestImportForEditor(editorId, fallbackInputId = '', options = {}) {
      return await editorInteropRuntime?.requestDigestImportForEditor?.(editorId, fallbackInputId, options) || false;
    }

    function extractLinkedGlobalDocIdsFromHtml(html = '') {
      return globalDocRefUtilsRuntime?.extractLinkedGlobalDocIdsFromHtml?.(html) || [];
    }

    function stripInlineAttachedDocumentBlocksFromHtml(html = '') {
      return globalDocRefUtilsRuntime?.stripInlineAttachedDocumentBlocksFromHtml?.(html) || '';
    }

    async function syncGlobalNoteLinkedDocuments(noteId = '', linkedDocIdsInput = []) {
      const nid = String(noteId || '').trim();
      if (!nid) return;
      const linkedDocIds = new Set(
        (Array.isArray(linkedDocIdsInput) ? linkedDocIdsInput : [])
          .map((id) => String(id || '').trim())
          .filter(Boolean)
      );
      for (const row of await getStandaloneDocuments()) {
        const docId = String(row?.id || '').trim();
        if (!docId) continue;
        const prevLinked = Array.isArray(row?.linkedNoteIds)
          ? row.linkedNoteIds.map((id) => String(id || '').trim()).filter(Boolean)
          : [];
        const prevSet = new Set(prevLinked);
        const shouldLink = linkedDocIds.has(docId);
        const hasLink = prevSet.has(nid);
        if (shouldLink === hasLink) continue;
        if (shouldLink) prevSet.add(nid);
        else prevSet.delete(nid);
        await nexusApi.documents.update(docId, { linkedNoteIds: Array.from(prevSet) }, { system: true });
      }
    }

    function renderGlobalFeed() {
      return listsRuntime.render('feed');
    }

    /** Ouvre le projet, la tâche, la note ou l'événement lié à une information. */
    async function openGlobalFeedReference(type, refId) {
      const id = decodeURIComponent(refId);
      if (type === 'project') await showProjectDetail(id, { resetScroll: true });
      else if (type === 'task') {
        await showGlobalWorkspace('tasks');
        await openGlobalTaskDetails(id);
      } else if (type === 'project-note') {
        const [projectId, noteId] = id.split(':');
        await showProjectDetail(projectId, { resetScroll: true });
        setProjectView('notes');
        await itemsRuntime.openNote({ projectId, noteId });
      } else if (type === 'global-note') {
        await showGlobalWorkspace('notes');
        await itemsRuntime.openNote(id);
      } else if (type === 'calendar-info') {
        await showGlobalWorkspace('calendar');
        await itemsRuntime.openEvent(id);
      }
    }

    function openGlobalFeedPost(postId) {
      return feedRuntime.openPost(postId);
    }
    window.openGlobalNote = (noteId) => itemsRuntime.openNote(noteId);
    window.TaskMDARequestDigestForEditor = requestDigestImportForEditor;

    /** Seul son auteur, ou le super administrateur, modifie ou supprime un message hors projet. */
    function canManageGlobalMessage(msg) {
      return String(msg.fromUserId || '') === String(currentUser?.userId || '') || isSuperAdmin();
    }


    // --- Registre RGPD : ce que l'écran `taskmda-rgpd.js` demande à l'application ---

    /** Journal de ce poste : exports, impressions et suppressions. Les changements d'une activité sont dans son historique. */
    async function logRgpd(action, { id = null, title = '' } = {}, byUserId = currentUser?.userId || null) {
      const byUserName = resolveKnownUserIdentity(byUserId, '').name;
      await putEncrypted('rgpdAudit', { id: `rgpd-audit-${uuidv4()}`, activityId: id, action, details: { title }, byUserId, byUserName, createdAt: Date.now() }, 'id');
    }

    async function deleteRgpdActivity(activity) {
      await sharedItems.remove('activity', activity.id);
      for (const storeName of ['rgpdLinks', 'rgpdAssessments']) {
        const rows = await getAllDecrypted(storeName, 'id');
        for (const row of rows.filter(({ activityId }) => activityId === activity.id)) await deleteFromStore(storeName, row.id);
      }
      await logRgpd('delete', activity);
    }

    /** Tout ce qui peut contenir des données personnelles, ou être lié à une activité du registre. */
    async function listRgpdSources() {
      const [{ tasks, stateByProjectId }, { documents }] = await Promise.all([nexusApi.tasks.list(), nexusApi.documents.list(), nexusApi.workflow.load()]);
      const source = (entityType, entityId, kind, title, ...texts) => ({ ref: { entityType, entityId: String(entityId), label: `${kind} : ${title}` }, title, text: getProjectDescriptionPlainText([title, ...texts].filter(Boolean).join(' ')) });
      const current = (rows) => rows.filter(({ archivedAt }) => !archivedAt);
      return [
        ...Array.from(stateByProjectId.values(), ({ project }) => source('project', project.projectId, 'Projet', project.name || 'Projet', project.description, project.theme)),
        ...current(tasks).map((task) => source(task.sourceProjectId ? 'task' : 'globalTask', task.sourceProjectId ? `${task.sourceProjectId}:${task.taskId}` : task.id, 'Tâche', task.title || 'Tâche', task.description, task.theme)),
        ...current(documents).map((doc) => source(doc.sourceProjectId ? 'document' : 'globalDocument', doc.sourceProjectId ? `${doc.sourceProjectId}:${doc.docId}` : doc.id, 'Document', doc.name || 'Document', doc.notes, doc.theme)),
        ...nexusApi.workflow.list('workflowProcesses').map((row) => source('workflowProcess', row.id, 'Processus', row.title || 'Processus', row.description, row.notes)),
        ...nexusApi.workflow.list('workflowTasks').map((row) => source('workflowTask', row.id, 'Tâche métier', row.title || 'Tâche', row.description, row.category)),
        ...nexusApi.workflow.list('workflowSoftware').map((row) => source('workflowSoftware', row.id, 'Logiciel', row.name || 'Logiciel', row.description, row.category))
      ];
    }

    async function openRgpdSource({ entityType, entityId }) {
      const [projectId, childId] = entityId.split(/:(.*)/);
      if (entityType === 'project') await showProjectDetail(entityId, { resetScroll: true });
      else if (entityType === 'task') await openGlobalTaskDetails(buildGlobalTaskRef({ sourceType: 'project', sourceProjectId: projectId, taskId: childId }));
      else if (entityType === 'globalTask') await openGlobalTaskDetails(buildGlobalTaskRef({ sourceType: 'standalone', id: entityId }));
      else if (entityType === 'document') await itemsRuntime.openDocument(`${projectId}:project-doc:${childId}`);
      else if (entityType === 'globalDocument') await itemsRuntime.openDocument(entityId);
      else {
        const kind = entityType.replace(/^workflow-?/, '').toLowerCase();
        await (await getWorkflowRuntime()).sheet.open(kind, entityId);
      }
    }

    async function renderProjectRgpdCard(project) {
      const ref = { entityType: 'project', entityId: project.projectId, label: `Projet : ${project.name || 'Projet'}` };
      const activity = await rgpdRuntime.findByRef(ref);
      if (currentProjectId === project.projectId) document.getElementById('project-rgpd-impact').innerHTML = rgpdRuntime.renderCard(ref, activity);
    }

    function refreshRgpdCards() {
      void taskSheetRuntime.refreshRgpd();
      void workflowRuntime?.sheet.refreshRgpd();
      if (workspaceMode === 'project' && currentProjectState?.project) void renderProjectRgpdCard(currentProjectState.project);
    }

    /** Page imprimable, ouverte dans une fenêtre ; `false` si le navigateur la bloque. */
    function printDocument({ title, body, style = '', isLandscape = false }) {
      const popup = window.open('', '_blank', 'width=1100,height=800');
      if (!popup) {
        showToast('Impossible d’ouvrir la fenêtre d’impression : autorisez les fenêtres pour cette page');
        return false;
      }
      const now = new Date();
      const appName = String(appBranding?.appName || '').trim() || 'NEXUS MDA';
      popup.document.open();
      popup.document.write(`<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><title>${escapeHtml(`${title} — ${now.toLocaleDateString('fr-FR')}`)}</title>
<style>
@page{size:A4${isLandscape ? ' landscape' : ''};margin:12mm}
body{font-family:'Segoe UI',Arial,sans-serif;color:#1e293b;margin:0;padding:16px;font-size:12px}
h1{margin:0;font-size:22px}
.meta{color:#64748b;margin:4px 0 14px}
table{width:100%;border-collapse:collapse}
th,td{border:1px solid #cbd5e1;padding:6px 8px;vertical-align:top;text-align:left}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
${style}
</style></head><body>
<h1>${escapeHtml(title)}</h1>
<p class="meta">${escapeHtml(appName)} — édité le ${now.toLocaleDateString('fr-FR')} à ${now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</p>
${body}
</body></html>`);
      popup.document.close();
      setTimeout(() => popup.print(), 300);
      showToast('Impression ouverte : choisissez Enregistrer en PDF');
      return true;
    }

    /**
     * Écrit une entité Workflow puis la diffuse au dossier partagé
     * (chemin unique des saisies du module Workflow et des fiches créées hors du module).
     */
    // Par fiche Workflow, depuis l'ouverture : date de suppression et changements reçus de collègues.
    const workflowSharedStates = new Map();
    let workflowWrites = Promise.resolve();

    function getWorkflowSharedState(storeName, id) {
      const key = `${storeName}:${id}`;
      if (!workflowSharedStates.has(key)) workflowSharedStates.set(key, { deletedAt: 0, received: [] });
      return workflowSharedStates.get(key);
    }

    /** Une écriture à la fois : un changement reçu et un enregistrement simultanés ne s'effacent pas l'un l'autre. */
    function queueWorkflowWrite(write) {
      const done = workflowWrites.then(write);
      workflowWrites = done.catch(() => null);
      return done;
    }

    /** Enregistre, partage et renvoie la fiche, où les changements de collègues pas encore affichés sont gardés. */
    async function putWorkflowRowAndShare(storeName, row, idField) {
      const id = String(row?.[idField] ?? row?.id ?? '');
      const saved = await queueWorkflowWrite(async () => {
        const { deletedAt, received } = getWorkflowSharedState(storeName, id);
        const record = await getDecrypted(storeName, id, idField);
        const next = window.TaskMDARecordMerge.stampChanges({ record, deletedAt }, row, Date.now(), received);
        await putEncrypted(storeName, next, idField);
        return next;
      });
      const entityType = resolveWorkflowEntityTypeByStoreName(storeName);
      if (entityType) {
        void shareWorkflowChange({
          changeId: `wf-change-${uuidv4()}`,
          action: 'upsert',
          entityType,
          entityId: id,
          entity: saved,
          updatedAt: Number(saved.updatedAt || Date.now()),
          byUserId: currentUser?.userId || null,
          createdAt: Date.now()
        });
      }
      return saved;
    }

    async function removeWorkflowRowAndShare(storeName, key) {
      const deletedAt = await queueWorkflowWrite(async () => {
        const record = await getDecrypted(storeName, key, WORKFLOW_SHARED_ID_FIELDS[storeName] || 'id');
        const state = getWorkflowSharedState(storeName, key);
        // Postérieure à la fiche, même si l'horloge du dernier auteur avance.
        state.deletedAt = Math.max(Date.now(), Number(record?.updatedAt || 0) + 1);
        await deleteFromStore(storeName, key);
        return state.deletedAt;
      });
      const entityType = resolveWorkflowEntityTypeByStoreName(storeName);
      if (entityType) {
        void shareWorkflowChange({
          changeId: `wf-change-${uuidv4()}`,
          action: 'delete',
          entityType,
          entityId: String(key || ''),
          entity: null,
          updatedAt: deletedAt,
          byUserId: currentUser?.userId || null,
          createdAt: Date.now()
        });
      }
    }

    /** Applique un changement reçu ; vrai si la fiche affichée change. */
    function receiveWorkflowChange(storeName, id, idField, change) {
      return queueWorkflowWrite(async () => {
        const state = getWorkflowSharedState(storeName, id);
        const current = await getDecrypted(storeName, id, idField);
        const { record, deletedAt, changed } = window.TaskMDARecordMerge.applyChange({ record: current, deletedAt: state.deletedAt }, change);
        state.deletedAt = deletedAt;
        state.received.push(...changed);
        if (current && !record) await deleteFromStore(storeName, id);
        else if (record && JSON.stringify(record) !== JSON.stringify(current)) await putEncrypted(storeName, { ...record, source: 'shared' }, idField);
        return changed.length > 0;
      });
    }

    // Tâche Workflow → tâche hors projet correspondante, reliée automatiquement à sa création (« Tâches de projets »).
    async function openDatedTaskForWorkflowTask(workflowTask) {
      const workflowTaskId = String(workflowTask?.id || '').trim();
      if (!workflowTaskId) return;
      const linkedSoftwareIds = listFeedUnitIds(workflowTask.linkedSoftwareIds);
      const softwareName = ((await getAllDecrypted('workflowSoftware', 'id')) || [])
        .find((row) => linkedSoftwareIds.includes(String(row?.id || '')))?.name || '';
      composeTask({ title: String(workflowTask.title || '').trim(), softwareName, dueDate: workflowTask.dueDate || '', workflowTaskId });
    }

    async function linkWorkflowTask(task, workflowTaskId) {
      await nexusApi.workflow.load();
      const workflowTask = nexusApi.workflow.get('workflowTasks', workflowTaskId);
      const linkedIds = listFeedUnitIds(workflowTask?.linkedGlobalTaskIds);
      if (!workflowTask || linkedIds.includes(task.id)) return;
      await nexusApi.workflow.run((tx) => tx.put('workflowTasks', { ...workflowTask, linkedGlobalTaskIds: [...linkedIds, task.id] }), { system: true });
    }

    async function getWorkflowRuntime() {
      workflowRuntime ||= createWorkflowRuntime();
      await nexusApi.workflow.load();
      return workflowRuntime;
    }

    /** Rattrapages du poste avant d'afficher les logiciels. */
    async function prepareSoftware() {
      await backfillWorkflowSoftwareFromVersions();
      await shareExistingSoftwareVersionsOnce();
    }

    async function renderWorkflowWorkspace() {
      await prepareSoftware();
      workflowRuntime ||= createWorkflowRuntime();
      await workflowRuntime.screen.render();
      workflowRuntime.sheet.refresh();
    }

    function createWorkflowRuntime() {
      const editorId = 'workflow-procedure-editor';
      const getQuill = () => projectDescriptionQuillEditors.get(editorId);
      let isWatched = false;
      let sheet = null;
      const flow = window.TaskMDAWorkflow.createModule({
        data: nexusApi.workflow,
        uuid: uuidv4,
        getUserId: () => currentUser?.userId || null,
        getUserName: () => currentUser?.name || '',
        isAdmin: () => isAppAdmin(),
        isUnlocked: () => !!window.TaskMDACrypto?.isUnlocked?.(),
        notify: showToast,
        async loadPeople() {
          const [users, directoryUsers] = await Promise.all([getAllDecrypted('users', 'userId'), getAllDecrypted('directoryUsers', 'userId')]);
          return { users, directoryUsers };
        }
      });
      const screen = window.TaskMDAWorkflowScreen.createModule(flow, {
        notify: showToast,
        matchesQuery,
        getGlobalQuery: () => globalSearchQuery,
        renderPeople: renderParticipantsStack,
        isViewAllowed: (view) => isTabEnabled('workflow', view),
        getDefaultView: () => getDefaultTab('workflow'),
        onPartShown: setActiveWorkflowSidebarGroup,
        files: window.TaskMDAWorkflowExports.createModule(flow, { notify: showToast }),
        openDatedTask: openDatedTaskForWorkflowTask,
        open: (kind, id) => sheet.open(kind, id),
        compose: (kind, values) => sheet.compose(kind, values),
        closeSheet: () => sheet.close()
      });
      sheet = window.TaskMDAWorkflowSheet.createModule(flow, {
        screen,
        uuid: uuidv4,
        notify: showToast,
        sanitizeHtml: sanitizeRichTextHtmlPreserve,
        findRgpdActivity: rgpdRuntime.findByRef,
        setMenuCompact: compactMenu,
        closeOthers: () => closeOtherSheets(sheet),
        editor: {
          write: (html) => setProjectDescriptionEditorContent(editorId, 'workflow-procedure-text', html),
          read: () => getProjectDescriptionHtmlForStorage(editorId, 'workflow-procedure-text'),
          getElement: () => getQuill()?.root || document.getElementById(editorId),
          watch(onChange) {
            if (!isWatched) getQuill()?.on('text-change', onChange);
            isWatched = Boolean(getQuill());
          },
          insertText(text) {
            const quill = getQuill();
            if (quill) quill.insertText(quill.getSelection(true)?.index ?? quill.getLength(), text, 'user');
            else {
              document.getElementById(editorId).focus();
              document.execCommand('insertText', false, text);
            }
          }
        }
      });
      sheet.bindDom();
      return {
        flow,
        screen,
        sheet,
        refresh() {
          screen.draw();
          sheet.refresh();
        }
      };
    }

    function setGlobalHubView(view) {
      globalWorkspaceView = view;
      const mapping = {
        tasks: ['Tâches', ''],
        workflow: ['Workflow', ''],
        calendar: ['Vue Calendrier (Tous projets)', 'Dates limites consolidées avec recherche thématique/titre.'],
        docs: ['Vue Documents (Tous projets)', 'Référentiel documentaire projet + thématique hors projet.'],
        notes: ['Notes transverses', 'Notes privées et notes transverses, avec publication optionnelle dans le fil d\'information.'],
        messages: ['Messagerie hors projet', 'Canal général (tous) ou discussion privée entre agents connus du dossier collaboratif.'],
        feed: ["Fil d'information transverse", 'Activités automatiques (créations projet/tâche) + posts manuels, mentions et références croisées.'],
        rgpd: ['RGPD', ''],
        si: ['État du SI', ''],
        cartography: ['Cartographie', ''],
        settings: ['Réglages', 'Chaque réglage est enregistré aussitôt.']
      };
      const [title, subtitle] = mapping[view] || mapping.tasks;
      document.getElementById('global-hub-title').textContent = title;
      document.getElementById('global-hub-subtitle').textContent = subtitle;
      document.getElementById('global-tasks-section')?.classList.toggle('hidden', view !== 'tasks');
      document.getElementById('global-workflow-section')?.classList.toggle('hidden', view !== 'workflow');
      document.getElementById('global-calendar-section')?.classList.toggle('hidden', view !== 'calendar');
      document.getElementById('global-docs-section')?.classList.toggle('hidden', view !== 'docs');
      document.getElementById('global-notes-section')?.classList.toggle('hidden', view !== 'notes');
      document.getElementById('global-messages-section')?.classList.toggle('hidden', view !== 'messages');
      document.getElementById('global-feed-section')?.classList.toggle('hidden', view !== 'feed');
      document.getElementById('global-rgpd-section')?.classList.toggle('hidden', view !== 'rgpd');
      document.getElementById('global-si-section')?.classList.toggle('hidden', view !== 'si');
      document.getElementById('global-cartography-section')?.classList.toggle('hidden', view !== 'cartography');
      document.getElementById('global-settings-section')?.classList.toggle('hidden', view !== 'settings');
      applyWorkspaceWidthMode();
    }

    async function openWorkflowSidebarGroup(rawGroup, options = {}) {
      await showGlobalWorkspace('workflow');
      if (rawGroup) workflowRuntime.screen.showPart(rawGroup);
      if (options.closeSidebar !== false) {
        shellUiRuntime?.closeMobileSidebar?.();
      }
    }

    async function showGlobalWorkspace(view) {
      view = String(view || '').trim() || 'tasks';
      if (!isTabEnabled('globalHub', view)) {
        view = getDefaultTab('globalHub') || 'tasks';
      }
      const previousWorkspaceView = globalWorkspaceView;
      if (view !== previousWorkspaceView) void closeOtherSheets();
      resetWorkspaceScrollTop();
      workspaceMode = 'global';
      currentProjectId = null;
      currentProjectState = null;
      showMainPanel('global-hub');
      setGlobalHubView(view);
      setActiveSidebarNav(view === 'tasks'
        ? 'tasks'
        : view === 'workflow'
          ? 'workflow'
          : view === 'calendar'
            ? 'calendar'
            : view === 'docs'
              ? 'docs'
              : view === 'notes'
                ? 'notes'
              : view === 'messages'
                ? 'messages'
                : view === 'feed'
                  ? 'feed'
                  : view === 'rgpd'
                    ? 'rgpd'
                    : view === 'si'
                      ? 'si'
                      : view === 'cartography'
                        ? 'cartography'
                        : 'settings');

      if (view === 'tasks') await renderGlobalTasks();
      if (view === 'workflow') await renderWorkflowWorkspace();
      if (view === 'calendar') await renderGlobalCalendar();
      if (view === 'docs') await renderGlobalDocs();
      if (view === 'notes') await renderGlobalNotes();
      if (view === 'messages') {
        await renderGlobalMessages();
      }
      if (view === 'feed') await renderGlobalFeed();
      if (view === 'rgpd') await listsRuntime.render('rgpd');
      if (view === 'si') await listsRuntime.render('si');
      if (view === 'cartography') await listsRuntime.render('cartography');
      if (view === 'settings') await settingsRuntime.show();
      shellUiRuntime?.closeMobileSidebar?.();
    }

    function getTaskStatusMeta(status) {
      const normalized = status || 'todo';
      if (normalized === 'termine') {
        return { key: normalized, label: 'Terminé', chipClass: 'task-status-chip task-status-termine' };
      }
      if (normalized === 'suspendu') {
        return { key: normalized, label: 'Suspendu', chipClass: 'task-status-chip task-status-suspendu' };
      }
      if (normalized === 'en-cours') {
        return { key: normalized, label: 'En cours', chipClass: 'task-status-chip task-status-en-cours' };
      }
      return { key: 'todo', label: 'À faire', chipClass: 'task-status-chip task-status-todo' };
    }

    function getTaskUrgencyMeta(urgency) {
      const normalized = urgency || 'medium';
      if (normalized === 'high') {
        return { key: normalized, label: 'Urgente', chipClass: 'task-urgency-chip task-urgency-high', accentClass: 'task-accent-high' };
      }
      if (normalized === 'low') {
        return { key: normalized, label: 'Basse', chipClass: 'task-urgency-chip task-urgency-low', accentClass: 'task-accent-low' };
      }
      return { key: 'medium', label: 'Normale', chipClass: 'task-urgency-chip task-urgency-medium', accentClass: 'task-accent-medium' };
    }

    const CARDS_HIDDEN_TASK_STATUSES = new Set(['suspendu', 'termine']);

    function isThirdPartyTask(task) {
      return task?.thirdParty === true;
    }

    /**
     * Filtre "réalisation": `all` | `own` (hors tiers) | `third-party`.
     */
    function matchesThirdPartyFilter(task, mode) {
      if (mode === 'third-party') return isThirdPartyTask(task);
      if (mode === 'own') return !isThirdPartyTask(task);
      return true;
    }

    async function restoreArchivedTask(taskId) {
      if (!currentProjectId || !taskId) return;
      const restored = await nexusApi.tasks.restore({ projectId: currentProjectId, taskId });
      if (!restored.ok) return;
      showToast('Tâche restaurée');
      await refreshTaskViews(restored);
    }

    function startOfDay(date) {
      const d = new Date(date);
      d.setHours(0, 0, 0, 0);
      return d;
    }

    function addDays(date, delta) {
      return coreAddDays(date, delta);
    }

    window.openNotification = openNotification;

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
      if (!ensurePdfJsDigestReady() || !globalThis.pdfjsLib?.getDocument) return false;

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

    window.downloadDocumentByRef = downloadDocumentByRef;

    function renderMessageAttachments(attachments) {
      if (!attachments || attachments.length === 0) return '';
      return `
        <div class="message-attachments">
          ${attachments.map((att, idx) => {
            const isImage = String(att.type || '').startsWith('image/');
            const label = escapeHtml(att.name || `fichier-${idx + 1}`);
            const rawName = String(att.name || `fichier-${idx + 1}`);
            const safeHref = sanitizeDownloadHref(att.data || '', String(att.type || ''));
            const href = safeHref ? safeHref.replace(/"/g, '&quot;') : '#';
            const sizeLabel = formatFileSize(Number(att.size || 0));
            const hasStoragePath = String(att.storagePath || '').trim().length > 0;
            const isDownloadable = Boolean(safeHref) || hasStoragePath;
            const preview = safeHref && isImage
              ? `
                <span class="message-attachment-thumb">
                  <img src="${href}" alt="${label}" loading="lazy">
                </span>
              `
              : `
                <span class="material-symbols-outlined text-base">attach_file</span>
              `;
            if (safeHref) {
              return `
                <a href="${href}" download="${escapeHtml(rawName)}" class="message-attachment-chip ${isImage ? 'is-image' : 'is-file'}">
                  ${preview}
                  <span class="message-attachment-meta">
                    <span class="message-attachment-name">${label}</span>
                    <span class="message-attachment-size">${escapeHtml(sizeLabel)}</span>
                  </span>
                </a>
              `;
            }
            return `
              <button
                type="button"
                class="message-attachment-chip ${isImage ? 'is-image' : 'is-file'} ${isDownloadable ? '' : 'opacity-60 pointer-events-none'}"
                data-storage-attachment-open="1"
                data-storage-path="${escapeHtml(String(att.storagePath || ''))}"
                data-storage-name="${escapeHtml(rawName)}"
                data-storage-type="${escapeHtml(String(att.type || 'application/octet-stream'))}"
                ${isDownloadable ? '' : 'disabled'}
              >
                ${preview}
                <span class="message-attachment-meta">
                  <span class="message-attachment-name">${label}</span>
                  <span class="message-attachment-size">${escapeHtml(sizeLabel)}</span>
                </span>
              </button>
            `;
          }).join('')}
        </div>
      `;
    }

    async function openStoredAttachmentFromPath(storagePath = '', fileName = 'fichier', mimeType = 'application/octet-stream') {
      const path = String(storagePath || '').trim();
      if (!path || !sharedFolderHandle || !window.TaskMDADocumentStorage?.readDataUrl) {
        showToast('Fichier indisponible');
        return;
      }
      try {
        const dataUrl = await window.TaskMDADocumentStorage.readDataUrl(sharedFolderHandle, path, String(mimeType || 'application/octet-stream'));
        const safeHref = sanitizeDownloadHref(dataUrl, String(mimeType || 'application/octet-stream'));
        if (!safeHref) {
          showToast('Fichier illisible');
          return;
        }
        const a = document.createElement('a');
        a.href = safeHref;
        a.download = String(fileName || 'fichier');
        document.body.appendChild(a);
        a.click();
        a.remove();
      } catch (_) {
        showToast('Impossible de lire le fichier');
      }
    }

    function ensureMessageRowActionsVisible(containerId, rowId, options = {}) {
      const container = document.getElementById(String(containerId || '').trim());
      const row = document.getElementById(String(rowId || '').trim());
      if (!container || !row) return;
      const smooth = options?.smooth !== false;
      requestAnimationFrame(() => {
        const cRect = container.getBoundingClientRect();
        const rRect = row.getBoundingClientRect();
        const bottomOverflow = rRect.bottom - cRect.bottom;
        const topOverflow = cRect.top - rRect.top;
        if (bottomOverflow > -6) {
          container.scrollTo({
            top: container.scrollTop + Math.max(0, bottomOverflow) + 70,
            behavior: smooth ? 'smooth' : 'auto'
          });
        } else if (topOverflow > 0) {
          container.scrollTo({
            top: Math.max(0, container.scrollTop - topOverflow - 20),
            behavior: smooth ? 'smooth' : 'auto'
          });
        }
      });
    }

    function formatMessageDateTime(value) {
      const timestamp = Number(value || 0);
      if (!Number.isFinite(timestamp) || timestamp <= 0) return '';
      return new Date(timestamp).toLocaleString('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    }

    function getMessagePlainSnippet(msg, maxLen = 90) {
      const html = sanitizeProjectDescriptionHtml(msg?.contentHtml || '');
      let source = '';
      if (html) {
        const tmp = document.createElement('div');
        tmp.innerHTML = html;
        source = String(tmp.textContent || '');
      } else {
        source = String(msg?.content || '');
      }
      const collapsed = source.replace(/\s+/g, ' ').trim();
      if (!collapsed) return '(message)';
      if (collapsed.length <= maxLen) return collapsed;
      return `${collapsed.slice(0, Math.max(12, maxLen - 1)).trimEnd()}…`;
    }

    function normalizeMessageReactions(reactions) {
      const out = {};
      if (!reactions || typeof reactions !== 'object') return out;
      Object.entries(reactions).forEach(([emoji, userIds]) => {
        const safeEmoji = String(emoji || '').trim();
        if (!safeEmoji) return;
        const uniqueIds = Array.from(new Set(
          (Array.isArray(userIds) ? userIds : [])
            .map((id) => String(id || '').trim())
            .filter(Boolean)
        ));
        if (uniqueIds.length > 0) out[safeEmoji] = uniqueIds;
      });
      return out;
    }

    function getUserReactionEmoji(reactions, userId) {
      const uid = String(userId || '').trim();
      if (!uid) return '';
      const normalized = normalizeMessageReactions(reactions);
      const found = Object.entries(normalized).find(([, userIds]) => Array.isArray(userIds) && userIds.includes(uid));
      return found ? String(found[0] || '') : '';
    }

    function renderMessageReplyContext(replyTo) {
      if (!replyTo?.messageId) return '';
      const author = escapeHtml(String(replyTo.authorName || 'Message').trim() || 'Message');
      const excerpt = escapeHtml(String(replyTo.excerpt || '').trim() || '(message)');
      return `
        <div class="discussion-reply-context" title="${excerpt}">
          <span class="material-symbols-outlined">reply</span>
          <div class="discussion-reply-context-text">
            <p class="discussion-reply-context-author">${author}</p>
            <p class="discussion-reply-context-excerpt">${excerpt}</p>
          </div>
        </div>
      `;
    }

    function renderProjectMessageReactions(messageId, reactions) {
      const normalized = normalizeMessageReactions(reactions);
      const entries = Object.entries(normalized);
      if (entries.length === 0) return '';
      const currentUserId = String(currentUser?.userId || '').trim();
      return `
        <div class="discussion-reactions">
          ${entries.map(([emoji, userIds]) => {
            const count = Array.isArray(userIds) ? userIds.length : 0;
            const mine = Array.isArray(userIds) && userIds.includes(currentUserId);
            const userNames = resolveReactionUserNames(userIds);
            const usersFull = userNames.join(', ');
            return `
              <button
                type="button"
                class="discussion-reaction-chip ${mine ? 'is-mine' : ''}"
                onclick="toggleProjectMessageReaction(${jsArg(String(messageId || ''))}, ${jsArg(emoji)})"
                title="${count} reaction(s)"
                aria-label="${escapeHtml(`${emoji} ${count} reaction(s) - ${usersFull || 'aucun nom disponible'}`)}"
              >
                <span class="discussion-reaction-emoji" title="${escapeHtml(usersFull || `${count} reaction(s)`)}">${escapeHtml(emoji)}</span>
                <span class="discussion-reaction-count">${count}</span>
              </button>
            `;
          }).join('')}
        </div>
      `;
    }

    function resolveReactionUserName(userId) {
      const id = String(userId || '').trim();
      if (!id) return '';
      if (id === String(currentUser?.userId || '').trim()) {
        return String(currentUser?.name || fallbackDirectoryName(id));
      }
      const member = (currentProjectState?.members || []).find((row) => String(row?.userId || '').trim() === id);
      if (member?.displayName) return String(member.displayName);
      const fromMessages = (currentProjectState?.messages || []).find((row) => String(row?.author || '').trim() === id && String(row?.authorName || '').trim());
      if (fromMessages?.authorName) return String(fromMessages.authorName);
      const known = knownUsersCache.get(id);
      if (known?.name) return String(known.name);
      return fallbackDirectoryName(id);
    }

    function resolveReactionUserNames(userIds) {
      return Array.from(new Set(
        (Array.isArray(userIds) ? userIds : [])
          .map((id) => resolveReactionUserName(id))
          .map((name) => String(name || '').trim())
          .filter(Boolean)
      ));
    }

    function renderProjectReactionPicker(messageId, reactions, isOpen = false) {
      const id = escapeHtml(String(messageId || ''));
      const selectedEmoji = getUserReactionEmoji(reactions, currentUser?.userId);
      return `
        <div class="discussion-reaction-picker ${isOpen ? 'is-open' : ''}">
          ${MESSAGE_REACTION_EMOJIS.map((emoji) => `
            <button type="button" class="discussion-reaction-pick-btn ${selectedEmoji === emoji ? 'is-selected' : ''}" onclick="toggleProjectMessageReaction(${jsArg(id)}, ${jsArg(emoji)})" title="Réagir ${escapeHtml(emoji)}">${escapeHtml(emoji)}</button>
          `).join('')}
        </div>
      `;
    }

    function updateProjectReplyComposerUi() {
      const wrap = document.getElementById('project-message-reply-context');
      const text = document.getElementById('project-message-reply-context-text');
      if (!wrap || !text) return;
      if (!projectMessageReplyTarget) {
        wrap.classList.add('hidden');
        text.textContent = '';
        return;
      }
      const author = String(projectMessageReplyTarget.authorName || 'Message').trim() || 'Message';
      const excerpt = String(projectMessageReplyTarget.excerpt || '').trim() || '(message)';
      text.textContent = `${author} · ${excerpt}`;
      wrap.classList.remove('hidden');
    }

    function getProjectReplyPayload() {
      if (!projectMessageReplyTarget?.messageId) return null;
      return {
        messageId: String(projectMessageReplyTarget.messageId),
        authorName: String(projectMessageReplyTarget.authorName || '').trim(),
        excerpt: String(projectMessageReplyTarget.excerpt || '').trim()
      };
    }

    function renderMessages(messages) {
      const container = document.getElementById('messages-container');
      if (!container) return;

      const allMessages = nexusApi.applyPendingMessages(currentProjectId, messages || []);
      if (projectReactionPickerMessageId) {
        const stillExists = allMessages.some((msg) => String(msg?.messageId || '') === String(projectReactionPickerMessageId));
        if (!stillExists) projectReactionPickerMessageId = '';
      }
      updateProjectReplyComposerUi();
      // Les messages arrivent dans le désordre : chaque poste reçoit d'abord les siens.
      let filtered = [...allMessages].sort((a, b) => Number(a.timestamp || 0) - Number(b.timestamp || 0));
      if (messageFilters.query.trim()) {
        const q = messageFilters.query.trim().toLowerCase();
        filtered = filtered.filter(msg => [msg.content, msg.contentHtml, msg.authorName].some(v => String(v || '').toLowerCase().includes(q)));
      }
      if (messageFilters.onlyMine && currentUser?.userId) {
        filtered = filtered.filter(msg => msg.author === currentUser.userId);
      }


      if (filtered.length === 0) {
        const emptyLabel = allMessages.length === 0 ? 'Aucun message' : 'Aucun message ne correspond aux filtres';
        container.innerHTML = `<p class="text-gray-500 text-center py-8">${emptyLabel}</p>`;
        return;
      }

      // On ne revient en bas du fil que si la personne y était déjà.
      const scrollTop = container.scrollHeight - container.scrollTop - container.clientHeight < 40 ? null : container.scrollTop;
      container.innerHTML = filtered.map((msg, idx) => {
        const mine = msg.author === currentUser?.userId;
        const identity = resolveKnownUserIdentity(msg.author, msg.authorName || 'Utilisateur');
        const avatarHtml = `<span class="discussion-avatar" style="${
          safeAvatarInlineStyle(identity.avatarDataUrl, stringToColor(identity.userId || identity.name || String(idx)))
        }">${escapeHtml(getInitials(identity.name))}</span>`;
        const timeLabel = formatMessageDateTime(msg.timestamp);
        const contentRaw = String(msg.content || '');
        const contentHtml = sanitizeProjectDescriptionHtml(msg.contentHtml || '');
        const displayContent = msg.editedAt
          ? contentRaw.replace(/\n?\s*\(modifi(?:e|é)\)\s*$/i, '').trimEnd()
          : contentRaw;
        const replyContextHtml = renderMessageReplyContext(msg.replyTo);
        const reactionsHtml = renderProjectMessageReactions(msg.messageId, msg.reactions);
        const pickerOpen = String(projectReactionPickerMessageId || '') === String(msg.messageId || '');
        const replyBtn = `
          <button
            onclick="setProjectMessageReply(${jsArg(String(msg.messageId || ''))})"
            class="workspace-action-inline discussion-action-icon-btn"
            data-action-kind="manage"
            title="Répondre"
            aria-label="Répondre"
          >
            <span class="material-symbols-outlined" aria-hidden="true">reply</span>
          </button>
        `;
        const reactBtn = `
          <button
            onclick="toggleProjectReactionPicker(${jsArg(String(msg.messageId || ''))})"
            class="workspace-action-inline discussion-action-icon-btn discussion-react-trigger-btn"
            data-action-kind="default"
            title="Réagir"
            aria-label="Réagir"
          >
            <span class="taskmda-action-icon" aria-hidden="true">👍</span>
            <span class="taskmda-action-label">Réagir</span>
          </button>
        `;

        return `
          <div id="message-item-${msg.messageId}" class="discussion-message-row ${mine ? 'is-mine' : 'is-other'}">
            ${avatarHtml}
            <div class="discussion-message-wrap">
              <div class="discussion-message-meta">
                <span class="discussion-author">${escapeHtml(identity.name || 'Utilisateur')}</span>
                <span class="discussion-time">${timeLabel}</span>
                ${msg.editedAt ? '<span class="discussion-edited">(modifié)</span>' : ''}
              </div>
              <div class="discussion-bubble ${mine ? 'is-mine' : 'is-other'}">
                ${editingMessageId === msg.messageId ? `
                  <div class="space-y-2">
                    <textarea id="message-edit-input-${msg.messageId}" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">${escapeHtml(editingMessageDraft)}</textarea>
                    <div class="flex items-center gap-2 text-xs">
                      <button onclick="saveEditedMessage(${jsArg(msg.messageId)})" class="workspace-action-inline" data-action-kind="save">Enregistrer</button>
                      <button onclick="cancelEditMessage()" class="workspace-action-inline" data-action-kind="close">Annuler</button>
                    </div>
                  </div>
                ` : `
                  ${replyContextHtml}
                  <div class="markdown-content">${contentHtml || renderSafeMarkdown(displayContent)}</div>
                  ${renderMessageAttachments(msg.attachments)}
                  ${reactionsHtml}
                  ${renderProjectReactionPicker(msg.messageId, msg.reactions, pickerOpen)}
                  <div class="discussion-message-actions flex items-center gap-2 text-xs">
                    ${replyBtn}
                    ${reactBtn}
                    ${canEditProjectMessage(msg, currentProjectState) ? `<button onclick="startEditMessage(${jsArg(String(msg.messageId || ''))})" class="workspace-action-inline" data-action-kind="edit">Éditer</button>` : ''}
                    ${canDeleteProjectMessage(msg, currentProjectState) ? `<button onclick="deleteMessage(${jsArg(String(msg.messageId || ''))})" class="workspace-action-inline" data-action-kind="danger">Supprimer</button>` : ''}
                  </div>
                `}
              </div>
                </div>
              </div>
            </div>
          </div>
        `;
      }).join('');

      container.scrollTop = scrollTop ?? container.scrollHeight;
    }

    function setProjectTaskStatus(taskId, status) {
      return taskLifecycleDomainRuntime.setProjectTaskStatus(taskId, status);
    }

    async function deleteTask(taskId) {
      await taskLifecycleDomainRuntime?.deleteTask?.(taskId);
    }

    async function archiveTask(taskId) {
      await taskLifecycleDomainRuntime?.archiveTask?.(taskId);
    }

    async function removeAttachment(taskId, attachmentIndex) {
      await taskLifecycleDomainRuntime?.removeAttachment?.(taskId, attachmentIndex);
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

    function setProjectMessageReply(messageId) {
      const id = String(messageId || '').trim();
      if (!id || !currentProjectState) return;
      const msg = (currentProjectState.messages || []).find((row) => String(row?.messageId || '') === id);
      if (!msg) return;
      projectMessageReplyTarget = {
        messageId: id,
        authorName: String(msg.authorName || fallbackDirectoryName(msg.author || '')),
        excerpt: getMessagePlainSnippet(msg)
      };
      updateProjectReplyComposerUi();
      document.getElementById('message-input')?.focus();
      ensureMessageRowActionsVisible('messages-container', `message-item-${id}`);
    }

    function clearProjectMessageReply() {
      projectMessageReplyTarget = null;
      updateProjectReplyComposerUi();
    }

    function toggleProjectReactionPicker(messageId) {
      const id = String(messageId || '').trim();
      if (!id) return;
      projectReactionPickerMessageId = (projectReactionPickerMessageId === id) ? '' : id;
      if (currentProjectState) {
        renderMessages(currentProjectState.messages || []);
        if (projectReactionPickerMessageId) {
          ensureMessageRowActionsVisible('messages-container', `message-item-${id}`);
        }
      }
    }

    async function toggleProjectMessageReaction(messageId, emoji) {
      const reacted = await nexusApi.messages.react({ projectId: currentProjectId, messageId }, emoji);
      if (!reacted.ok) return;
      projectReactionPickerMessageId = '';
      await refreshMessageViews(reacted);
    }

    function startEditMessage(messageId) {
      if (!currentProjectState) return;
      const msg = (currentProjectState.messages || []).find(m => m.messageId === messageId);
      if (!msg) return;
      if (!canEditProjectMessage(msg, currentProjectState)) {
        showToast('Action non autorisée');
        return;
      }
      editingMessageId = messageId;
      editingMessageDraft = msg.content || '';
      renderMessages(currentProjectState.messages || []);
      setTimeout(() => {
        const input = document.getElementById(`message-edit-input-${messageId}`);
        if (input) input.focus();
      }, 0);
    }

    function cancelEditMessage() {
      editingMessageId = null;
      editingMessageDraft = '';
      if (currentProjectState) {
        renderMessages(currentProjectState.messages || []);
      }
    }

    async function saveEditedMessage(messageId) {
      const content = applyProfanityFilterToText(document.getElementById(`message-edit-input-${messageId}`).value.trim());
      const saved = await nexusApi.messages.update({ projectId: currentProjectId, messageId }, content);
      if (!saved.ok) return;
      editingMessageId = null;
      editingMessageDraft = '';
      offerUndo('Message modifié', saved, refreshMessageViews);
      addNotification('Message', 'Un message a été modifié', saved.projectId, {
        targetType: 'message',
        targetId: messageId,
        targetView: 'chat',
        linkLabel: 'Ouvrir le message'
      });
      await refreshMessageViews(saved);
    }

    async function deleteMessage(messageId) {
      const removed = await nexusApi.messages.removeLater({ projectId: currentProjectId, messageId });
      if (!removed.ok) return;
      if (editingMessageId === messageId) {
        editingMessageId = null;
        editingMessageDraft = '';
      }
      if (String(projectMessageReplyTarget?.messageId || '') === String(messageId || '')) {
        clearProjectMessageReply();
      }
      const commit = async () => {
        if (!(await removed.commit()).ok) return;
        addNotification('Message', 'Un message a été supprimé', removed.projectId, {
          targetView: 'chat',
          linkLabel: 'Ouvrir la discussion'
        });
        await refreshMessageViews(removed);
      };
      offerUndo('Message supprimé', { ...removed, commit }, refreshMessageViews);
    }

    async function deleteProjectConversation() {
      if (!currentProjectId) return;
      const state = await getProjectState(currentProjectId);
      if (!state?.project) return;
      const allMessages = Array.isArray(state.messages) ? state.messages : [];
      if (allMessages.length === 0) {
        showToast('Aucun message à supprimer');
        return;
      }
      const targets = allMessages.filter((msg) => canDeleteProjectMessage(msg, state));
      if (targets.length === 0) {
        showToast('Action non autorisée');
        return;
      }
      const noun = targets.length > 1 ? 'messages' : 'message';
      if (!await window.TaskMDAUI.askDelete(`Supprimer ${targets.length} ${noun} de cette conversation ?`)) return;
      await runWithLoading(async () => {
        for (const msg of targets) await nexusApi.messages.remove({ projectId: currentProjectId, messageId: msg.messageId });
      });
      if (editingMessageId) {
        editingMessageId = null;
        editingMessageDraft = '';
      }
      clearProjectMessageReply();
      projectReactionPickerMessageId = '';
      if (targets.length < allMessages.length) {
        showToast(`${targets.length} message(s) supprimé(s) (droits limités)`);
      } else {
        showToast('Conversation supprimée');
      }
      await showProjectDetail(currentProjectId);
    }

    window.setProjectMessageReply = setProjectMessageReply;
    window.clearProjectMessageReply = clearProjectMessageReply;
    window.toggleProjectReactionPicker = toggleProjectReactionPicker;
    window.toggleProjectMessageReaction = toggleProjectMessageReaction;
    window.deleteProjectConversation = deleteProjectConversation;

    // ============================================================================
    // MODULE 6.5: ENCRYPTED DATA PERSISTENCE
    // ============================================================================

    async function saveEncryptedConfig() {
      if (!window.TaskMDACrypto || !window.TaskMDACrypto.isUnlocked()) {
        return; // Crypto not available or not unlocked
      }
      const currentId = String(getCurrentUserId() || '').trim();
      const userIdHistory = rememberUserId(currentId);

      const dataToEncrypt = {
        config: {
          userId: currentId,
          userIdHistory,
          clientId: getCurrentClientId(),
          userName: currentUser ? currentUser.name : ''
        },
        version: '1.0-encrypted',
        lastSaved: Date.now()
      };

      await window.TaskMDACrypto.saveEncryptedData(dataToEncrypt);
    }

    // ============================================================================
    // MODULE 7: APPLICATION LIFECYCLE
    // ============================================================================

    const runtimeContract = window.TaskMDARuntimeContract || null;
    const requiredRuntimeModules = [
      { moduleName: 'TaskMDAAppInit', methodName: 'createModule' },
      { moduleName: 'TaskMDAShellUI', methodName: 'createModule' },
      { moduleName: 'TaskMDAProjectsUI', methodName: 'bind' },
      { moduleName: 'TaskMDACommsUI', methodName: 'bind' },
      { moduleName: 'TaskMDAAdminUI', methodName: 'bind' },
      { moduleName: 'TaskMDAWorkflow', methodName: 'createModule' }
    ];
    const runtimeContractStatus = runtimeContract?.validateRequiredModules
      ? runtimeContract.validateRequiredModules(requiredRuntimeModules)
      : { ok: true, missing: [] };
    const orchestratorDomainRegistry = runtimeContract?.buildDomainRegistry
      ? runtimeContract.buildDomainRegistry([
          { domain: 'shell', moduleName: 'TaskMDAShellUI', methodName: 'createModule', required: true },
          { domain: 'shell-notifications', moduleName: 'TaskMDAShellNotifications', methodName: 'createModule', required: false },
          { domain: 'header-search', moduleName: 'TaskMDAHeaderSearch', methodName: 'createModule', required: false },
          { domain: 'projects', moduleName: 'TaskMDAProjectsUI', methodName: 'bind', required: true },
          { domain: 'project-ui', moduleName: 'TaskMDAProjectViewsUI', methodName: 'createModule', required: false },
          { domain: 'project-members-domain', moduleName: 'TaskMDAProjectMembersDomain', methodName: 'createModule', required: false },
          { domain: 'task-lifecycle-domain', moduleName: 'TaskMDATaskLifecycleDomain', methodName: 'createModule', required: false },
          { domain: 'doc-storage-binding', moduleName: 'TaskMDADocStorageBinding', methodName: 'createModule', required: false },
          { domain: 'doc-editor', moduleName: 'TaskMDADocEditor', methodName: 'createModule', required: true },
          { domain: 'doc-preview-modal-ui', moduleName: 'TaskMDADocPreviewModalUI', methodName: 'createModule', required: false },
          { domain: 'communications', moduleName: 'TaskMDACommsUI', methodName: 'bind', required: true },
          { domain: 'admin', moduleName: 'TaskMDAAdminUI', methodName: 'bind', required: true },
          { domain: 'workflow', moduleName: 'TaskMDAWorkflow', methodName: 'createModule', required: true },
          { domain: 'via-annuaire-ui', moduleName: 'TaskMDAViaAnnuaireUI', methodName: 'createModule', required: false },
          { domain: 'cartography', moduleName: 'TaskMDACartography', methodName: 'createModule', required: false },
          { domain: 'settings', moduleName: 'TaskMDASettings', methodName: 'createModule', required: true },
          { domain: 'email-generator', moduleName: 'TaskMDAEmailGenerator', methodName: 'createModule', required: false },
          { domain: 'app-init', moduleName: 'TaskMDAAppInit', methodName: 'createModule', required: true }
        ])
      : [];
    window.TaskMDAOrchestratorMeta = {
      generatedAt: Date.now(),
      requiredModules: requiredRuntimeModules,
      runtimeContractStatus,
      domains: orchestratorDomainRegistry
    };

    nexusApi = window.TaskMDANexusApi.createModule({
      EventTypes,
      uuid: uuidv4,
      isUnlocked: () => !!window.TaskMDACrypto?.isUnlocked?.(),
      getUserId: () => currentUser?.userId || getCurrentUserId(),
      readAll: (storeName) => getAllDecrypted(storeName, DATA_EXPORT_STORES[storeName]),
      filterVisibleStates: filterVisibleProjectStates,
      getProjectState,
      buildRef: buildGlobalTaskRef,
      resolve: resolveGlobalTaskFromRef,
      canCreate: canCreateTaskInProject,
      canEdit: canEditTaskInProject,
      canChangeStatus: canChangeTaskStatus,
      canDelete: canDeleteTaskInProject,
      checkLock: (state, taskId, label) => ensureProjectResourceUnlockedForAction(state, LOCK_SCOPE_TASK, taskId, label).ok,
      normalizeStatus: normalizeTaskStatusValue,
      buildStatusTransition: buildTaskStatusTransitionChanges,
      createEvent,
      publishEvent,
      share: (projectId, events) => syncProjectEventsToSharedSpace(projectId, events),
      writeStandalone: (task) => putEncrypted('globalTasks', task, 'id'),
      deleteStandalone: async (id) => {
        await deleteFromStore('globalTasks', id);
        await removeTaskAnnouncement({ sourceType: 'standalone', id });
      },
      canReadNote: (note) => normalizeGlobalNoteVisibility(note.visibility) === 'transverse' || canManageGlobalNote(note),
      canCreateNote: canCreateProjectNote,
      canManageNote: (note, state) => (state ? canManageProjectNote(note, state) : canManageGlobalNote(note)),
      getAuthor: getItemAuthor,
      writeNote: (note) => sharedItems.save('note', note),
      deleteNote: (noteId) => sharedItems.remove('note', noteId),
      onNoteSaved: syncNoteLinks,
      canCreateDocument: canSendProjectMessage,
      canManageDocument: (doc, state) => (state ? canManageProjectDocument(doc, state) : canManageStandaloneItem(doc)),
      writeDocument: (doc) => sharedItems.save('document', doc),
      deleteDocument: (id) => sharedItems.remove('document', id),
      relocateDocument: relocateDocumentFile,
      readHiddenDocuments,
      writeHiddenDocuments,
      eraseDocumentFile,
      canReadMessage: (message) => isGlobalMessageVisibleForUser(message, currentUser?.userId),
      canSendMessage: canSendProjectMessage,
      canManageMessage: (message, state) => (state ? canEditProjectMessage(message, state) : canManageGlobalMessage(message)),
      canReactToMessage: (message, state) => (state ? canSendProjectMessage(state) : isGlobalMessageVisibleForUser(message, currentUser?.userId)),
      normalizeReactions: normalizeMessageReactions,
      writeMessage: (message) => putEncrypted('globalMessages', message, 'messageId'),
      shareMessage: shareGlobalMessage,
      filterReadablePosts: filterVisibleGlobalPosts,
      canManagePost: canManageGlobalPost,
      writePost: (post) => putEncrypted('globalPosts', post, 'postId'),
      sharePost: shareGlobalFeedPost,
      readWorkflow: (storeName, keyField) => getAllDecrypted(storeName, keyField),
      readWorkflowRow: (storeName, id, keyField) => getDecrypted(storeName, id, keyField),
      writeWorkflow: putWorkflowRowAndShare,
      deleteWorkflow: removeWorkflowRowAndShare,
      canEditWorkflow: (agents) => isAppAdmin() || window.TaskMDAWorkflow.isWorkflowManagerForIdentity(agents, currentUser?.userId, currentUser?.name),
      canAgentEditWorkflow: window.TaskMDAWorkflow.canAgentEditWorkflow,
      canManageCalendarItem: canManageStandaloneItem,
      writeCalendarItem: (item) => sharedItems.save('event', item),
      deleteCalendarItem: (id) => sharedItems.remove('event', id),
      applyActivityChanges: (activity, changes) => window.TaskMDARgpd.applyChanges(activity, changes, { byUserId: currentUser?.userId || null, byUserName: currentUser?.name || '', newId: uuidv4 }),
      writeActivity: (activity) => sharedItems.save('activity', activity),
      deleteActivity: deleteRgpdActivity,
      canEditProject: canEditProjectMeta,
      canRestoreProject,
      canManageMember: canManageProjectMember,
      resolveMemberRole: resolveProjectRole,
      getAssignees: getTaskAssigneeEntries,
      isSameName: (a, b) => normalizeSearch(a) === normalizeSearch(b),
      canDeleteProject: canDeleteProjectMeta,
      checkProjectLock: (state, label) => ensureProjectResourceUnlockedForAction(state, LOCK_SCOPE_PROJECT, state.project.projectId, label).ok,
      writeProjectArchive,
      onStandaloneCompleted: (id) => queueTaskCompletionFx({ sourceType: 'standalone', id }),
      notify: showToast
    });
    window.NexusAPI = Object.freeze({
      projects: nexusApi.projects, members: nexusApi.members, groups: nexusApi.groups, epics: nexusApi.epics, features: nexusApi.features, invites: nexusApi.invites, tasks: nexusApi.tasks, notes: nexusApi.notes, documents: nexusApi.documents,
      messages: nexusApi.messages, posts: nexusApi.posts, calendar: nexusApi.calendar, rgpd: nexusApi.rgpd, workflow: nexusApi.workflow, subscribe: nexusApi.subscribe
    });
    nexusApi.subscribe(({ origin, kind, projectId }) => {
      if (origin === 'tab') refreshAfterOtherTabChange();
      if (origin !== 'pending') return scheduleHomeRefresh();
      if (kind === 'workflow') {
        workflowRuntime?.refresh();
        if (isGlobalViewActive('si')) void listsRuntime.render('si');
      }
      else if (isHomeVisible()) void refreshHome();
      else if (kind === 'project') void (isProjectsListViewActive() && renderProjects());
      else if (kind === 'member') renderMemberViews(projectId);
      else if (kind === 'document') renderDocumentViews(projectId);
      else if (kind === 'note') renderNoteViews(projectId);
      else if (kind === 'message') renderMessageViews(projectId);
      else if (kind === 'post') void (isGlobalFeedViewActive() && renderGlobalFeed());
      else if (kind === 'calendarItem') renderCalendarView();
      else if (kind === 'activity') void (isGlobalViewActive('rgpd') && listsRuntime.render('rgpd'));
      else if (isGlobalTasksViewActive()) void renderGlobalTasks();
      else if (isProjectDisplayed(projectId) && currentProjectState?.project) projectScreenRuntime.render();
    });

    shellUiRuntime = window.TaskMDAShellUI?.createModule
      ? window.TaskMDAShellUI.createModule({
          updateTopbarHeightVar,
          create: creations,
          showDashboard,
          showGlobalWorkspace,
          openGlobalFeedReference,
          openGlobalFeedPost,
          openWorkflowSidebarGroup,
          applyWorkspaceWidthMode
        })
      : null;

    shellNotificationsRuntime = window.TaskMDAShellNotifications?.createModule
      ? window.TaskMDAShellNotifications.createModule({
          toggleNotificationsPanel,
          markAllNotificationsRead,
          clearNotifications
        })
      : null;

    headerSearchRuntime = window.TaskMDAHeaderSearch?.createModule
      ? window.TaskMDAHeaderSearch.createModule({
          setGlobalSearchQuery: setGlobalSearchQueryState,
          onSearchContextChanged: async () => {
            if (workspaceMode === 'global') {
              if (globalWorkspaceView === 'tasks') {
                await renderGlobalTasks();
              }
              if (globalWorkspaceView === 'workflow') await renderWorkflowWorkspace();
              if (globalWorkspaceView === 'calendar') await renderGlobalCalendar();
              if (globalWorkspaceView === 'docs') await renderGlobalDocs();
              if (globalWorkspaceView === 'notes') await renderGlobalNotes();
              if (globalWorkspaceView === 'messages') await renderGlobalMessages();
              if (globalWorkspaceView === 'feed') await renderGlobalFeed();
              if (globalWorkspaceView === 'rgpd') await listsRuntime.render('rgpd');
              if (globalWorkspaceView === 'settings') await renderGlobalSettings();
              return;
            }
            await rerenderCurrentContext();
          },
          buildResults: buildHeaderSearchResults,
          renderResults: renderHeaderSearchResults,
          hideResults: hideHeaderSearchResults,
          executeResult: executeHeaderSearchResult,
          getResults: () => headerSearchResults,
          setResults: (value) => {
            headerSearchResults = Array.isArray(value) ? value : [];
          },
          getActiveIndex: () => headerSearchActiveIndex,
          setActiveIndex: (value) => {
            headerSearchActiveIndex = Number.isFinite(value) ? Number(value) : -1;
          }
        })
      : null;

    const getProjectDeadlineSummary = (project) => {
      const label = formatProjectDeadline(project);
      const end = getProjectDeadlineSortTimestamp(project);
      return { label: label === 'Non définie' ? '' : label, end: Number.isFinite(end) ? end : null };
    };
    const getTaskRecurrenceLabel = (task) => (task.recurring?.enabled ? window.TaskMDARecurrence.formatRecurrenceLabel(normalizeTaskRecurringConfig(task.recurring)) : '');

    projectScreenRuntime = window.TaskMDAProjectScreen.createModule({
      escapeHtml,
      toYmd,
      parseYmd: parseYmdLocalToDate,
      matchesQuery,
      formatFileSize,
      extractThemes: extractThemeTokens,
      getState: () => currentProjectState,
      getEvents: () => currentProjectEvents,
      getGlobalQuery: () => globalSearchQuery,
      getMyId: () => currentUser?.userId,
      getUserName: (userId, fallbackName) => resolveKnownUserIdentity(userId, fallbackName).name,
      renderPeople: renderParticipantsStack,
      getView: () => activeProjectView,
      setView: setProjectView,
      isViewAllowed: isProjectViewAllowed,
      canCreateTask: canCreateTaskInProject,
      canEditTask: canEditTaskInProject,
      canChangeStatus: canChangeTaskStatus,
      canDeleteTask: canDeleteTaskInProject,
      canCreateNote: canCreateProjectNote,
      canManageNote: canManageProjectNote,
      canAddDocument: canSendProjectMessage,
      canManageDocument: canManageProjectDocument,
      canReadJournal: canReadProjectActivity,
      canManageTeam: canManageProjectCollaboration,
      getProjectDeadline: getProjectDeadlineSummary,
      getPriorityLabel: (priority) => getProjectPriorityLabel(normalizeProjectPriority(priority)),
      getRoleLabel: (member) => member.roleLabel || getProjectRoleLabel(member.role),
      applyPendingTasks: (tasks) => nexusApi.applyPending(currentProjectId, tasks),
      applyPendingDocuments: (documents) => nexusApi.applyPendingDocuments(currentProjectId, documents),
      getTaskDueStatus,
      getTaskEffectiveDueTimestamp,
      getTaskDueKey: taskDueDateKey,
      getTaskPeriod: getTaskCalendarPeriod,
      formatTaskDeadline,
      getAssignees: getTaskAssigneeEntries,
      isMine: isCurrentUserAssignedToTask,
      matchesPeople: matchesTaskAssigneeFilter,
      matchesThirdParty: matchesThirdPartyFilter,
      getGroupName: getTaskGroupName,
      getEpicName: getTaskEpicName,
      getFeatureName: getTaskFeatureName,
      getRecurrenceLabel: getTaskRecurrenceLabel,
      buildLockHint: (task) => [LOCK_SCOPE_TASK_TEXT, LOCK_SCOPE_TASK].map((scope) => buildProjectLockHintHtml(currentProjectState, scope, task.taskId, true)).find(Boolean) || '',
      createTask: (status) => composeTask({ status }, currentProjectId),
      openTask: openProjectTaskDetails,
      setTaskStatus: setProjectTaskStatus,
      deleteTask,
      archiveTask,
      restoreTask: restoreArchivedTask,
      emailTask: (taskId) => sendTaskEmail(taskId, 'auto'),
      convertTask: (taskId) => askTaskConversion(buildGlobalTaskRef({ sourceType: 'project', sourceProjectId: currentProjectId, taskId })),
      onTasksRendered: flushTaskCompletionFxQueue,
      listNotes: getProjectNotesForState,
      matchesNoteMode: (note, mode) => window.TaskMDAProjectNotes.matchByMode(note, mode, currentUser?.userId),
      createNote: openNewProjectNote,
      openNote: (noteId) => itemsRuntime.openNote(currentProjectNoteTarget(noteId)),
      pinNote: (note) => itemsRuntime.pinNote(currentProjectNoteTarget(note.noteId), note),
      publishNote: (note) => itemsRuntime.publishNote(currentProjectNoteTarget(note.noteId), note.shareToGlobalFeed),
      convertNote: convertProjectNoteToTask,
      archiveNote: (noteId) => itemsRuntime.archiveNote(currentProjectNoteTarget(noteId)),
      restoreNote: (noteId) => itemsRuntime.restoreNote(currentProjectNoteTarget(noteId)),
      deleteNote: (noteId) => itemsRuntime.removeNote(currentProjectNoteTarget(noteId)),
      exportNote: (note) => noteExport.open([note]),
      getDocumentCategory,
      isEditable: isDocumentEditable,
      encodeDocumentRef: (doc) => encodeDocumentPreviewRef(doc, currentProjectId),
      downloadDocument: downloadDocumentByRef,
      openDocument: openDocumentByRef,
      editDocument: (id) => itemsRuntime.editDocument(id),
      addDocuments: (files) => itemsRuntime.addToProject(currentProjectId, files),
      pickLinkedFiles: () => pickLinkedDocuments({ scope: 'project', projectId: currentProjectId, rubric: 'project-doc-upload' }),
      removeDocument: deleteProjectDocument,
      removeAttachment,
      onLibraryRendered: () => void documentTrash.updateButton('btn-project-docs-trash', currentProjectId)
    });

    listsRuntime = window.TaskMDALists.createModule({
      escapeHtml,
      toYmd,
      parseYmd: parseYmdLocalToDate,
      matchesQuery,
      toPlainText: getProjectDescriptionPlainText,
      extractThemes: extractThemeTokens,
      notify: showToast,
      projectsApi: nexusApi.projects,
      tasksApi: nexusApi.tasks,
      getGlobalQuery: () => globalSearchQuery,
      getMyId: () => currentUser?.userId,
      getUserName: (userId, fallbackName) => resolveKnownUserIdentity(userId, fallbackName).name,
      renderPeople: renderParticipantsStack,
      getProjectsView: () => projectsViewMode,
      setProjectsView: setProjectsViewMode,
      getTasksView: () => globalTasksViewMode,
      setTasksView: async (view) => {
        globalTasksViewMode = view;
        localStorage.setItem('taskmda_global_tasks_view', view);
        await renderGlobalTasks();
      },
      isTasksViewAllowed: (view) => isTabEnabled('globalTasks', view),
      loadProjects: async () => {
        const [states, pinnedId] = await Promise.all([getAllProjectStates(), loadHomePinnedProjectId(), refreshKnownUsersCache()]);
        return {
          pinnedId,
          items: states.map((state) => ({ ...state, members: state.members || [], tasks: nexusApi.applyPending(state.project.projectId, state.tasks || []) }))
        };
      },
      loadTasks: async (withAppointments) => {
        const [{ tasks, stateByProjectId }, items] = await Promise.all([listCurrentTasks(), withAppointments ? nexusApi.calendar.list() : [], refreshKnownUsersCache()]);
        return {
          tasks,
          stateByProjectId,
          appointments: items.filter((item) => !item.archivedAt).map((item) => ({ id: item.id, title: item.title || 'Rendez-vous', start: getCalendarItemStartDate(item), end: getCalendarItemEndDate(item) }))
        };
      },
      listProjectThemes: (state) => uniqueThemeNames([...(state.themes || []), ...state.tasks.flatMap((task) => extractThemeTokens(task.theme || ''))]),
      getProjectDeadline: getProjectDeadlineSummary,
      getProgressPercent: getProjectProgressPercent,
      normalizePriority: normalizeProjectPriority,
      getPriorityLabel: getProjectPriorityLabel,
      isOpenedWithKey: isProjectAccessViaLocalSharedKey,
      getLastProjectId: getLastAccessedProjectId,
      getArchiveDate: getProjectArchiveDate,
      getArchiveLabel: getProjectArchiveLabel,
      canRestoreProject,
      canEditProject: canEditProjectMeta,
      canDeleteProject: canDeleteProjectMeta,
      canCreateTask: canCreateTaskInProject,
      createProject: () => projectSheetRuntime.compose(),
      openProject: showProjectDetail,
      editProject: (projectId) => projectSheetRuntime.open(projectId),
      setProjectStatus,
      pinProject: toggleHomePinnedProject,
      archiveProject,
      restoreProject,
      deleteProject: deleteCurrentProject,
      addTaskToProject: quickAddTaskToProject,
      refreshProjects: refreshProjectViews,
      buildTaskRef: buildGlobalTaskRef,
      getAssignees: getTaskAssigneeEntries,
      isMine: isMyTask,
      matchesPeople: matchesTaskAssigneeFilter,
      matchesThirdParty: matchesThirdPartyFilter,
      getSharingLabel: sharingModeLabel,
      getFocusPriority: getTaskFocusPriority,
      getTaskDueStatus,
      getTaskEffectiveDueTimestamp,
      getTaskDueKey: taskDueDateKey,
      getTaskPeriod: getTaskCalendarPeriod,
      formatTaskDeadline,
      getRecurrenceLabel: getTaskRecurrenceLabel,
      readDeadline: normalizeTaskOrProjectDeadline,
      canEditTask: canEditTaskInProject,
      canChangeStatus: canChangeTaskStatus,
      canDeleteTask: canDeleteTaskInProject,
      composeTask,
      openTask: openGlobalTaskDetails,
      openAppointment: (id) => itemsRuntime.openEvent(id),
      setTaskStatus: setGlobalTaskStatus,
      updateTask: updateGlobalTask,
      archiveTask: archiveGlobalTask,
      restoreTask: restoreGlobalTask,
      deleteTask: deleteGlobalTask,
      emailTask: sendTaskEmailByRef,
      convertTask: askTaskConversion,
      refreshTasks: refreshTaskViews,
      onTasksRendered: flushTaskCompletionFxQueue,
      exportTasks: taskExport.open,
      importTasks: () => document.getElementById('global-import-tasks-file').click(),
      manageThemes: () => openSettingsPage('listes', 'Thématiques'),
      countUnsent: sharedItems.countUnsent,
      settleUnsent: sharedItems.settleUnsent
    });
    /** Ce qui empêche ou expose un partage avec l'équipe, à dire dans la fiche. */
    function getSharingIssue() {
      if (getSharedFolderName() === null) return 'Aucun dossier partagé n’est relié : vos collègues le recevront quand il le sera.';
      return teamExchange.getState() === 'none' ? 'Aucun mot de passe d’équipe n’est choisi : toute personne ayant accès au dossier partagé pourra le lire.' : '';
    }

    const exportTools = {
      escapeHtml,
      notify: showToast,
      toPlainText: getProjectDescriptionPlainText,
      toFileName: sanitizeFilenameSegment,
      getDateTag: formatExportDateTag,
      download: downloadBlobFile,
      buildZip: (files) => new Blob([buildZipStoreArchive(files)], { type: 'application/zip' }),
      buildDocx
    };
    const noteExport = window.TaskMDANoteExport.createModule({
      ...exportTools,
      readHtml: (note) => sanitizeRichTextHtmlPreserve(note.contentHtml || plainTextToRichHtml(note.content || '')),
      getAuthorName: (note) => resolveKnownUserIdentity(note.createdBy, note.createdByName).name
    });

    const docEditorRuntime = window.TaskMDADocEditor.createModule({
      escapeHtml, getMode: resolveDocumentEditMode, isMarkdown: isMarkdownDocument, readBytes: decodeDataUrlToBytes, encodeText: encodeTextToDataUrl, encodeBytes: encodeBytesToDataUrl
    });

    itemsRuntime = window.TaskMDAItems.createModule({
      api: nexusApi,
      escapeHtml,
      normalizeSearch,
      notify: showToast,
      toYmd,
      parseYmd: parseYmdLocalToDate,
      toPlainText: getProjectDescriptionPlainText,
      toHtml: plainTextToRichHtml,
      sanitizeHtml: sanitizeRichTextHtmlPreserve,
      formatFileSize,
      extractThemes: extractThemeTokens,
      loadThemes: loadProjectSheetChoices,
      isMe: (userId) => getCurrentUserIdAliases().has(userId),
      getUserName: (userId, fallbackName) => resolveKnownUserIdentity(userId, fallbackName).name,
      canManage: canManageStandaloneItem,
      offerUndo,
      setMenuCompact: compactMenu,
      closeOtherSheets: () => closeOtherSheets(itemsRuntime.sheet),
      getSharingIssue,
      getProjectState,
      listProjectStates: getAllProjectStates,
      openProject: (projectId) => showProjectDetail(projectId, { resetScroll: true }),
      canEditProject: canEditProjectMeta,

      refreshCalendar: async () => {
        renderCalendarView();
        await refreshHome();
      },
      getStartDate: getCalendarItemStartDate,
      getEndDate: getCalendarItemEndDate,
      listTasks: listCurrentTasks,
      getTaskPeriod: getTaskCalendarPeriod,
      getTaskDueKey: taskDueDateKey,
      isTaskMine: isCurrentUserAssignedToTask,
      isTaskPersonal: (task, state) => normalizeSharingMode(task.sharingMode, state ? 'shared' : 'private') === 'private',
      isTaskDone: (task) => normalizeTaskStatusValue(task.status) === 'termine',
      isTaskLate: (task) => getTaskDueStatus(task).isOverdue,
      canEditTask: (task, state) => Boolean(task) && (!state || canEditTaskInProject(task, state)),
      buildTaskRef: buildGlobalTaskRef,
      openTask: openGlobalTaskDetails,

      refreshDocuments: refreshDocumentViews,
      trash: documentTrash,
      listDocuments: getGlobalDocumentsList,
      saveDocumentContent,
      openContent: docEditorRuntime.open,
      downloadFile: ({ data, name, type }) => downloadDataUrl(data, name, type),
      listProjectDocuments: getProjectDocumentsForState,
      canCreateDocument: canSendProjectMessage,
      canManageProjectDocument,
      isDocumentEditable,
      deleteDocument,
      addFilesToProject,
      createStandaloneDocuments,
      eraseStandaloneDocuments: cleanupGlobalDocsByIds,
      storeFiles: (files, place) => runWithLoading(() => docStorageBindingRuntime.storeDocumentFiles(files, place)),
      pickLinkedFiles: pickLinkedDocuments,
      resolveDocument: (doc) => resolveDocumentPreviewContext(docPreviewModalUiRuntime.parseDocumentPreviewRef(encodeDocumentPreviewRef(doc))),
      renderPreview: (element, doc) => docPreviewModalUiRuntime.renderPreviewContent(element, { data: doc?.data, type: doc?.type, name: doc?.name }),
      downloadDocument: (doc) => downloadDocumentByRef(encodeDocumentPreviewRef(doc)),
      readBytes: decodeDataUrlToBytes,
      downloadZip: (files, name) => downloadBlobFile(new Blob([buildZipStoreArchive(files)], { type: 'application/zip' }), `${name}_${formatExportDateTag()}.zip`, 'application/zip'),
      describeStorage: formatDocumentStoragePathForDisplay,
      copyText: copyTextToClipboard,

      refreshNotes: refreshNoteViews,
      prepareNotes: migrateLegacyInlineGlobalNoteAttachmentsOnce,
      canManageNote: canManageGlobalNote,
      canManageProjectNote,
      exportNotes: noteExport.open,
      async importIntoNote() {
        const digestView = await pickGlobalFeedDigestImportMode();
        await requestDigestImportForEditor(NOTE_EDITOR, 'global-note-content', { digestView });
      },
      appendToDescription: (projectId, taskId, passage) => (taskId
        ? appendProjectNoteSelectionToTaskDescription(taskId, passage, { projectId }) : appendProjectNoteSelectionToProjectDescription(passage, { projectId })),
      noteEditor: {
        write: (html) => setProjectDescriptionEditorContent(NOTE_EDITOR, 'global-note-content', html),
        replace: (html) => replaceEditorText(NOTE_EDITOR, 'global-note-content', html),
        read: () => getProjectDescriptionHtmlForStorage(NOTE_EDITOR, 'global-note-content'),
        // L'éditeur enrichi signale aussi ce que le clavier n'écrit pas : mise en forme, contenu importé.
        watch(onChange) {
          const quill = projectDescriptionQuillEditors.get(NOTE_EDITOR);
          if (quill && !watchesNoteEditor) quill.on('text-change', onChange);
          watchesNoteEditor = Boolean(quill);
        },
        focus: () => (projectDescriptionQuillEditors.get(NOTE_EDITOR) || document.getElementById(NOTE_EDITOR)).focus()
      },

      calendarOptions: {
        escapeHtml,
        toYmd,
        parseYmd: parseYmdLocalToDate,
        extractThemes: extractThemeTokens,
        getView: () => globalCalendarViewMode,
        setView: async (view) => {
          globalCalendarViewMode = view;
          await renderGlobalCalendar();
        },
        isViewAllowed: (view) => isTabEnabled('globalCalendar', view)
      },
      libraryOptions: {
        escapeHtml,
        formatFileSize,
        getView: (key) => (key === 'notes' ? globalNotesViewMode : globalDocsViewMode),
        setView: async (key, view) => {
          if (key === 'notes') globalNotesViewMode = view;
          else globalDocsViewMode = view;
          await listsRuntime.render(key);
        },
        isViewAllowed: (key, view) => key !== 'notes' || isTabEnabled('globalNotes', view)
      }
    });
    const FEED_EDITOR = 'global-feed-editor';
    const getFeedQuill = () => projectDescriptionQuillEditors.get(FEED_EDITOR);
    let watchesFeedEditor = false;
    const feedExport = window.TaskMDANoteExport.createModule({
      ...exportTools,
      labels: { file: 'information', title: 'Information', ask: 'Exporter l’information', done: 'Information exportée', empty: 'Cette information est vide.' },
      readHtml: ({ html }) => html,
      getAuthorName: ({ author }) => author
    });
    const listByLabel = (pairs) => pairs.sort((a, b) => a[1].localeCompare(b[1], 'fr'));

    feedRuntime = window.TaskMDAFeed.createModule({
      api: nexusApi.posts,
      subscribe: nexusApi.subscribe,
      escapeHtml,
      normalizeSearch,
      toYmd,
      notify: showToast,
      offerUndo,
      toPlainText: getProjectDescriptionPlainText,
      toHtml: plainTextToRichHtml,
      unitTypes: FEED_UNIT_TYPE_LABELS,
      loadAudience: buildFeedAudienceContext,
      loadMentions: buildGlobalMentionCatalog,
      listDocuments: getGlobalDocumentsList,
      readFileIds: extractLinkedGlobalDocIdsFromHtml,
      stripFileBlocks: stripInlineAttachedDocumentBlocksFromHtml,
      renderContent: renderGlobalFeedContentHtml,
      getUserName: (userId, fallbackName) => resolveKnownUserIdentity(userId, fallbackName).name,
      getMyName: () => currentUser.name,
      getUserId: () => currentUser.userId,
      isMe: (userId) => getCurrentUserIdAliases().has(userId),
      canManage: canManageGlobalPost,
      renderPeople: renderParticipantsStack,
      openReference: openGlobalFeedReference,
      openFile: ({ doc, storagePath, name, type }) => (doc
        ? openDocumentByRef(encodeDocumentPreviewRef(doc)) : openStoredAttachmentFromPath(storagePath, name, type)),
      async exportPost({ note, title, html, author, at }) {
        const source = note?.type === 'global-note' ? await nexusApi.notes.get(note.id) : null;
        await feedExport.open([{ title, html, author, updatedAt: at, theme: source?.theme || '', tags: source?.tags || [] }]);
      },
      showFeed: () => showGlobalWorkspace('feed'),
      getView: () => globalFeedViewMode,
      setView: async (view) => {
        globalFeedViewMode = view;
        await renderGlobalFeed();
      },
      isViewAllowed: (view) => isTabEnabled('globalFeed', view),

      closeOthers: () => closeOtherSheets(feedRuntime.sheet),
      setMenuCompact: compactMenu,
      getSharingIssue,
      readDraft: async () => (await getDecrypted('appSettings', `feed-draft:${currentUser.userId}`, 'key'))?.draft || null,
      saveDraft: (draft) => putEncrypted('appSettings', { key: `feed-draft:${currentUser.userId}`, draft }, 'key'),
      storeFiles: (files) => runWithLoading(() => docStorageBindingRuntime.storeDocumentFiles(files, { scope: 'global', projectId: 'global', rubric: 'global-feed-attachment', theme: 'Fil-info' })),
      async createDocuments(files) {
        const ids = await createStandaloneDocuments(files, { theme: 'Fil-info', sharingMode: 'private' });
        return Promise.all(ids.map((id) => nexusApi.documents.get(id)));
      },
      eraseDocuments: cleanupGlobalDocsByIds,
      /** Les fichiers suivent le partage de l'information ; ceux d'une note gardent le sien. */
      async shareDocuments(ids, isShared) {
        for (const id of ids) {
          const doc = await nexusApi.documents.get(id);
          if (doc && (isShared || !doc.linkedNoteIds?.length)) await nexusApi.documents.update(id, { sharingMode: isShared ? 'shared' : 'private' }, { silent: true });
        }
      },
      findMentions: async (html) => [...extractMentionedUserIdsFromText(html, await buildGlobalMentionCatalog())],
      summarize: (content) => computeGlobalFeedPostAutoSummary({ content }),
      async loadPeople() {
        const { users } = await buildGlobalMentionCatalog();
        return users.filter(({ userId }) => !getCurrentUserIdAliases().has(userId)).map(({ name }) => name).sort((a, b) => a.localeCompare(b, 'fr'));
      },
      async loadLinkChoices() {
        const [projects, tasks, events] = await Promise.all([getAllProjects(), getGlobalTasksList(), nexusApi.calendar.list()]);
        return {
          project: listByLabel(projects.map(({ projectId, name }) => [projectId, name || 'Projet'])),
          task: listByLabel(tasks.filter((task) => !task.archivedAt).map((task) => [buildGlobalTaskRef(task), `${task.title || 'Tâche'} • ${task.sourceProjectName || 'Hors projet'}`])),
          'calendar-info': listByLabel(events.filter((item) => !item.archivedAt).map((item) => [item.id, `${item.title || 'Événement'} • ${buildCalendarItemDateLabel(item)}`]))
        };
      },
      async importIntoEditor() {
        const digestView = await pickGlobalFeedDigestImportMode();
        await requestDigestImportForEditor(FEED_EDITOR, 'global-feed-input', { digestView });
      },
      editor: {
        write: (html) => setProjectDescriptionEditorContent(FEED_EDITOR, 'global-feed-input', html),
        read: () => getProjectDescriptionHtmlForStorage(FEED_EDITOR, 'global-feed-input'),
        watch(onChange) {
          const quill = getFeedQuill();
          if (quill && !watchesFeedEditor) quill.on('text-change', onChange);
          watchesFeedEditor = Boolean(quill);
        },
        focus: () => (getFeedQuill() || document.getElementById(FEED_EDITOR)).focus(),
        readBeforeCaret() {
          const quill = getFeedQuill();
          if (quill) {
            const range = quill.getSelection();
            return range ? quill.getText(Math.max(0, range.index - 40), Math.min(40, range.index)) : '';
          }
          const { anchorNode, anchorOffset } = window.getSelection();
          return document.getElementById(FEED_EDITOR).contains(anchorNode) ? String(anchorNode.nodeValue || '').slice(0, anchorOffset) : '';
        },
        /** Remplace les caractères déjà tapés de la mention, s'il y en a. */
        insertMention(text, typedLength) {
          const quill = getFeedQuill();
          if (quill) {
            const { index } = quill.getSelection(true) || { index: quill.getLength() - 1 };
            quill.deleteText(index - typedLength, typedLength, 'user');
            quill.insertText(index - typedLength, text, 'user');
            quill.setSelection(index - typedLength + text.length, 0, 'user');
            return;
          }
          document.getElementById(FEED_EDITOR).focus();
          for (let left = typedLength; left; left -= 1) window.getSelection().modify('extend', 'backward', 'character');
          document.execCommand('insertText', false, text);
        }
      }
    });

    messengerRuntime = window.TaskMDAMessenger.createModule({
      api: nexusApi.messages,
      applyPending: nexusApi.applyPendingMessages,
      escapeHtml,
      normalizeSearch,
      matchesQuery,
      toYmd,
      notify: showToast,
      offerUndo,
      refresh: refreshMessageViews,
      showMessages: () => showGlobalWorkspace('messages'),
      showUnread: showUnreadCount,

      teamId: getGlobalBroadcastConversationId(),
      toConversationId,
      isGroup: isGlobalGroupConversationId,
      parseGroup: parseGroupConversationMemberIds,
      getDirectId: (userId) => getDirectConversationId(currentUser.userId, userId),
      getGroupId: (userIds) => getGroupConversationId([currentUser.userId, ...userIds]),
      getPeerId: (conversationId) => conversationId.split('__').find((userId) => userId !== currentUser.userId),
      getRecipients: getGlobalMessageRecipientIds,
      getRecipientFields: buildMessageRecipientFields,
      getGroupName: getGroupConversationName,

      getUserId: () => currentUser.userId,
      isMe: (userId) => userId === currentUser.userId,
      isAdmin: isSuperAdmin,
      getUserName: (userId, fallbackName) => resolveKnownUserIdentity(userId, fallbackName).name,
      loadPeople: getKnownUsersForGlobalGroups,
      loadGroups: loadMessageGroups,
      loadProjects: async () => [...(await nexusApi.tasks.list()).stateByProjectId.values()].filter(({ project }) => !getProjectArchiveDate(project)),
      openProject: async (projectId) => {
        await showProjectDetail(projectId);
        setProjectView('chat');
      },
      canManage: (record, state) => (state ? canEditProjectMessage(record, state) : canManageGlobalMessage(record)),
      canSendToProject: canSendProjectMessage,

      getLastRead: getConversationLastRead,
      setLastRead: setConversationLastRead,
      isHidden: isConversationHidden,
      setHidden: setConversationHidden,
      unhideAll: unhideAllConversations,
      getCleared: (conversationId) => globalMessageClearedConversations[conversationId] || 0,
      setCleared: saveClearedConversation,
      readDrafts: async () => (await getDecrypted('appSettings', `message-drafts:${currentUser.userId}`, 'key'))?.drafts || {},
      saveDrafts: (drafts) => putEncrypted('appSettings', { key: `message-drafts:${currentUser.userId}`, drafts }, 'key'),

      toPlainText: stripMentionMarkupForDashboard,
      getExcerpt: getMessagePlainSnippet,
      renderText: ({ content, contentHtml }) => sanitizeProjectDescriptionHtml(contentHtml || '') || renderSafeMarkdown(content || ''),
      filterText: applyProfanityFilterToText,
      renderPeople: renderParticipantsStack,
      renderFiles: renderMessageAttachments,
      storeFiles: (files, projectId) => runWithLoading(() => readMessageFiles(files, projectId)),
      openImage: openMessageImagePreview,
      normalizeReactions: normalizeMessageReactions,
      reactionEmojis: MESSAGE_REACTION_EMOJIS,
      emojis: extendedEmojiPalette,
      copyText: async (text) => showToast(await copyTextToClipboard(text) ? 'Texte copié' : 'Copie impossible'),
      async composeTask(prefill, projectId) {
        const state = projectId ? await getProjectState(projectId) : null;
        composeTask(prefill, canCreateTaskInProject(state) ? projectId : null);
      }
    });
    listsRuntime.addSections(itemsRuntime.createSections);
    sideSheet = window.TaskMDASideSheet.createModule({ notify: showToast, offerUndo, closeOthers: () => closeOtherSheets(sideSheet), setMenuCompact: compactMenu });
    const helpRuntime = window.TaskMDAHelp.createModule({
      sheet: sideSheet,
      getTopic: () => (workspaceMode === 'global' ? globalWorkspaceView : workspaceMode === 'project' || isProjectsListViewActive() ? 'projects' : 'dashboard')
    });
    const watchedFoldersRuntime = window.TaskMDAWatchedFolders.createModule({ sheet: sideSheet, notify: showToast, offerUndo });
    rgpdRuntime = window.TaskMDARgpd.createModule({
      api: nexusApi.rgpd,
      sheet: sideSheet,
      escapeHtml,
      notify: showToast,
      offerUndo,
      matchesQuery,
      simplify: normalizeSearch,
      isShown: () => isGlobalViewActive('rgpd'),
      getMyName: () => currentUser?.name || '',
      getUserName: (userId, fallbackName) => resolveKnownUserIdentity(userId, fallbackName).name,
      loadSources: listRgpdSources,
      openSource: openRgpdSource,
      loadDismissed: async () => (await getAllDecrypted('rgpdLinks', 'id')).filter(({ linkType }) => linkType === 'dismissed'),
      dismiss: ({ entityType, entityId }) => putEncrypted('rgpdLinks', { id: `rgpd-dismissed-${entityType}-${entityId}`, activityId: null, entityType, entityId, linkType: 'dismissed', updatedAt: Date.now() }, 'id'),
      restoreDismissed: ({ entityType, entityId }) => deleteFromStore('rgpdLinks', `rgpd-dismissed-${entityType}-${entityId}`),
      loadLog: () => getAllDecrypted('rgpdAudit', 'id'),
      log: (action) => logRgpd(action),
      loadArchive: async () => ({ assessments: await getAllDecrypted('rgpdAssessments', 'id'), audit: await getAllDecrypted('rgpdAudit', 'id') }),
      toCsv,
      download: (content, extension, type) => downloadBlobFile(content, `taskmda_rgpd_${formatExportDateTag()}.${extension}`, type),
      print: printDocument,
      openHelp: helpRuntime.open,
      onLinksChanged: refreshRgpdCards
    });
    siRuntime = window.TaskMDASi.createModule({
      api: nexusApi.workflow,
      tasksApi: nexusApi.tasks,
      sheet: sideSheet,
      escapeHtml,
      toYmd,
      parseYmd: parseCalendarYmdToDate,
      simplify: normalizeSearch,
      uuid: uuidv4,
      formatFileSize,
      notify: showToast,
      offerUndo,
      print: printDocument,
      isShown: () => isGlobalViewActive('si'),
      getMyId: () => currentUser?.userId || '',
      getMyName: () => currentUser?.name || '',
      prepare: prepareSoftware,
      getFlow: async () => {
        const { flow } = await getWorkflowRuntime();
        await flow.load();
        return flow;
      },
      loadTasks: listSoftwareTasks,
      buildTaskRef: buildGlobalTaskRef,
      openTask: (task) => openGlobalTaskDetails(buildGlobalTaskRef(task)),
      composeTask,
      listDocuments: async () => (await nexusApi.documents.list()).documents,
      addFiles: addSoftwareFiles,
      openDocument: (id) => itemsRuntime.openDocument(id),
      async openWorkflow() {
        await showGlobalWorkspace('workflow');
        workflowRuntime.screen.show('software');
      },
      openHelp: helpRuntime.open
    });
    const cartographyRuntime = window.TaskMDACartography.createModule({
      sheet: sideSheet,
      escapeHtml,
      matchesQuery,
      notify: showToast,
      offerUndo,
      downloadBlobFile,
      isShown: () => isGlobalViewActive('cartography'),
      loadImportsRow: () => getDecrypted('appSettings', CARTOGRAPHY_IMPORTS_SETTINGS_KEY, 'key'),
      saveImports: (items) => putEncrypted('appSettings', { key: CARTOGRAPHY_IMPORTS_SETTINGS_KEY, items, updatedAt: Date.now() }, 'key'),
      loadContactsRow: () => getDecrypted('appSettings', CARTOGRAPHY_CONTACTS_SETTINGS_KEY, 'key'),
      saveContacts: (contacts) => putEncrypted('appSettings', { key: CARTOGRAPHY_CONTACTS_SETTINGS_KEY, contacts, updatedAt: Date.now() }, 'key'),
      openHelp: helpRuntime.open
    });
    listsRuntime.addSections((tools) => [messengerRuntime.createSection(tools), feedRuntime.createSection(tools), rgpdRuntime.createSection(tools), siRuntime.createSection(tools), cartographyRuntime.createSection(tools)]);
    listsRuntime.bindDom();

    let watchesTaskEditor = false;
    const getTaskQuill = () => projectDescriptionQuillEditors.get('task-description-editor');

    taskSheetRuntime = window.TaskMDATaskSheet.createModule({
      escapeHtml,
      normalizeSearch,
      toYmd,
      uuid: uuidv4,
      statuses: window.TaskMDAProjectScreen.STATUSES,
      tasksApi: nexusApi.tasks,
      subscribe: nexusApi.subscribe,
      recurrence: window.TaskMDARecurrence,
      readRepeat: normalizeTaskRecurringConfig,
      createDialog: window.TaskMDAUI.createDialog,
      showUndo: window.TaskMDAUI.showUndo,
      notify: showToast,
      offerUndo: offerTaskUndo,
      resolve: resolveGlobalTaskFromRef,
      getState: getProjectState,
      getUser: () => currentUser,
      canEdit: canEditTaskInProject,
      canChangeStatus: canChangeTaskStatus,
      canDelete: canDeleteTaskInProject,
      getAssignees: getTaskAssigneeEntries,
      getGroupName: getTaskGroupName,
      getLotName: getTaskFeatureName,
      parsePerson: parseAssigneeToken,
      renderPeople: renderParticipantsStack,
      normalizeTheme: (theme) => normalizeTaskThemeValue(theme),
      readDeadline: (task, dueDate) => normalizeTaskOrProjectDeadline(task, dueDate),
      isLate: (task) => getTaskDueStatus(task).isOverdue,
      loadChoices: loadTaskChoices,
      listGroupMembers: listTaskGroupMembers,
      joinGroup: joinTaskGroup,
      create: (task, projectId) => taskLifecycleDomainRuntime.createTask(task, projectId),
      refreshViews: async (result) => {
        await refreshTaskViews(result);
        if (isGlobalViewActive('si')) await listsRuntime.render('si');
      },
      /** Tâches affichées à l'écran, dans l'ordre, pour passer de l'une à l'autre. */
      listDisplayed: () => {
        const rows = new Map();
        document.querySelectorAll('.workspace [data-task-entity-id]').forEach((row) => {
          const id = row.dataset.taskEntityId;
          if (!id || rows.has(id) || !row.offsetParent) return;
          const projectId = row.dataset.taskProjectId || (row.closest('#project-detail') ? currentProjectId : '');
          rows.set(id, buildGlobalTaskRef(projectId
            ? { sourceType: 'project', sourceProjectId: projectId, taskId: id }
            : { sourceType: 'standalone', id }));
        });
        return Array.from(rows, ([id, ref]) => ({ id, ref }));
      },
      setMenuCompact: compactMenu,
      findRgpdActivity: (ref) => rgpdRuntime.findByRef(ref),
      renderText: renderTaskDescriptionToElement,
      getTextWriter: (state, taskId) => {
        const lock = getTaskTextLock(state, taskId);
        return lock ? formatLockOwner(lock) : '';
      },
      lockText: async (projectId, taskId, lockId = '') => {
        const lock = getTaskTextLock(await getProjectState(projectId), taskId);
        return lock ? { ok: false } : acquireProjectResourceLock(projectId, LOCK_SCOPE_TASK_TEXT, taskId, { lockId, scope: 'task-edit' });
      },
      unlockText: (projectId, taskId, lockId) => releaseProjectResourceLock(projectId, LOCK_SCOPE_TASK_TEXT, taskId, lockId),
      editor: {
        write: (html) => setProjectDescriptionEditorContent('task-description-editor', 'task-description', html),
        replace: (html) => replaceEditorText('task-description-editor', 'task-description', html),
        read: () => {
          const html = getProjectDescriptionHtmlForStorage('task-description-editor', 'task-description');
          return { html, text: getProjectDescriptionPlainText(html).trim() };
        },
        focus: (onChange) => {
          const quill = getTaskQuill();
          if (!quill) {
            document.getElementById('task-description-editor').focus();
            return;
          }
          if (!watchesTaskEditor) quill.on('text-change', onChange);
          watchesTaskEditor = true;
          quill.setSelection(quill.getLength(), 0);
        },
        append: appendTextToTaskDescriptionEditor,
        insertFiles: insertFilesIntoTaskDescription
      },
      listDocuments: getProjectDocumentsForState,
      formatSize: formatFileSize,
      storeFiles: storeTaskFiles,
      pickLinkedFiles: (projectId) => pickLinkedDocuments({ scope: 'project', projectId: projectId || 'global', rubric: 'task-attachment' }),
      linkDocument: linkTaskDocument,
      openFile: (file, { index, ...place }) => openTaskFile(file, { ...place, sourceType: 'task-attachment', attachmentIndex: index }),
      openDocument: (doc, place) => openTaskFile(doc, { ...doc, ...place, sourceType: 'project-doc' }),
      adviseEmail: (task) => resolveTaskEmailTemplate(task, 'auto'),
      sendEmail: sendTaskEmailByRef,
      convert: askTaskConversion,
      openProject: showProjectDetail,
      hasFolder: () => getSharedFolderName() !== null
    });

    projectSheetRuntime = window.TaskMDAProjectSheet.createModule({
      escapeHtml,
      normalizeSearch,
      statuses: window.TaskMDALists.PROJECT_STATUSES,
      subscribe: nexusApi.subscribe,
      showUndo: window.TaskMDAUI.showUndo,
      notify: showToast,
      offerUndo: (message, result) => offerUndo(message, result, refreshProjectViews),
      refreshViews: (projectId) => refreshProjectViews({ projectId }),
      load: loadProjectForSheet,
      loadChoices: loadProjectSheetChoices,
      closeOthers: () => closeOtherSheets(projectSheetRuntime),
      setMenuCompact: compactMenu,
      hasFolder: () => getSharedFolderName() !== null,
      canStoreFiles: () => {
        if (canUseSharedFilesystemDocumentStorage()) return true;
        showToast('Reliez d’abord un dossier partagé pour ajouter des documents, ou liez un fichier de ce poste');
        return false;
      },
      readDeadline: (project, deadlineAt) => normalizeTaskOrProjectDeadline(project, deadlineAt || ''),
      normalizePriority: normalizeProjectPriority,
      getPriorityLabel: getProjectPriorityLabel,
      update: updateProjectFields,
      setStatus: async (projectId, status) => ({ ok: await setProjectStatus(projectId, status) }),
      share: setProjectSharing,
      setTheme: setProjectTheme,
      addFiles: addFilesToProject,
      pickLinkedFiles: (projectId) => pickLinkedDocuments({ scope: 'project', projectId: projectId || 'pending-project', rubric: projectId ? 'project-edit-upload' : 'project-create-upload' }),
      async addPerson(projectId, name) {
        const state = await getProjectState(projectId);
        const added = await projectMembersDomainRuntime.addMemberByName(state, name);
        if (added) showToast(await projectMembersDomainRuntime.inviteNewMembers(await getProjectState(projectId)) || 'Membre ajouté');
        return { ok: Boolean(added) };
      },
      async addGroup(projectId, value) {
        const joined = await joinTaskGroup(projectId, value);
        if (joined) showToast(await projectMembersDomainRuntime.inviteNewMembers(await getProjectState(projectId)) || `Groupe ajouté : ${joined.groupName}`);
        return { ok: Boolean(joined) };
      },
      // Le retrait d'un membre agit sur le projet courant : depuis la liste, il ne l'est que le temps de la question.
      async removePerson(projectId, userId) {
        currentProjectId = projectId;
        currentProjectState = await getProjectState(projectId);
        await projectMembersDomainRuntime.removeProjectMember(userId);
        if (workspaceMode !== 'project') {
          currentProjectId = null;
          currentProjectState = null;
        }
        return { ok: true };
      },
      sanitizeText: sanitizeProjectDescriptionHtml,
      getWriter: (state) => {
        const lock = getProjectResourceLock(state, LOCK_SCOPE_PROJECT, state.project.projectId);
        return lock && lock.ownerUserId !== currentUser.userId ? formatLockOwner(lock) : '';
      },
      lock: async (projectId, lockId = '') => {
        const result = await acquireProjectResourceLock(projectId, LOCK_SCOPE_PROJECT, projectId, { lockId, scope: 'project-meta' });
        if (!result.ok) showToast(buildLockBlockedMessage(result.lock));
        return result;
      },
      unlock: (projectId, lockId) => releaseProjectResourceLock(projectId, LOCK_SCOPE_PROJECT, projectId, lockId),
      editor: {
        write: (html) => setProjectDescriptionEditorContent('project-description-editor', 'project-description-input', html),
        read: () => getProjectDescriptionHtmlForStorage('project-description-editor', 'project-description-input'),
        focus: () => {
          const quill = projectDescriptionQuillEditors.get('project-description-editor');
          if (quill) quill.setSelection(quill.getLength(), 0);
          else document.getElementById('project-description-editor').focus();
        }
      },
      create: createProjectFromSheet,
      showCreated: showCreatedProject
    });

    function setGlobalSearchQueryState(value) {
      globalSearchQuery = String(value || '').trim();
    }
    projectComposerUiRuntime = window.TaskMDAProjectComposerUI?.createModule
      ? window.TaskMDAProjectComposerUI.createModule({
          getMessageMarkdownDebounceTimer: () => messageMarkdownDebounceTimer,
          setMessageMarkdownDebounceTimer: (value) => {
            messageMarkdownDebounceTimer = value;
          },
          getDiscussionInputPlainText,
          renderSafeMarkdown,
          setMessageRenderedDraftHtml: (value) => {
            messageRenderedDraftHtml = String(value || '');
          },
          insertImageFilesIntoDiscussionInput,
          showToast,
          toggleEmojiPicker,
          toggleProjectMessageFilesPanel,
          insertTextAtCursor,
          openMessageImagePreview,
          clearProjectMessageReply
        })
      : null;

    projectOutsideClickUiRuntime = window.TaskMDAProjectOutsideClickUI?.createModule
      ? window.TaskMDAProjectOutsideClickUI.createModule({
          isProjectEditorEmojiPickerOpen: () => !!projectEditorEmojiPickerOpen,
          getProjectEditorEmojiAnchorId: () => projectEditorEmojiAnchorId,
          getProjectEditorEmojiTarget: () => projectEditorEmojiTarget,
          getActiveProjectEditorImage: () => activeProjectEditorImage,
          getActiveProjectEditorId: () => activeProjectEditorId,
          clearProjectEditorImageSelection,
          updateProjectEditorImageOverlayPosition,
          toggleProjectEditorEmojiPicker,
          isEmojiPickerOpen: () => !!emojiPickerOpen,
          toggleEmojiPicker,
          isProjectMessageFilesPanelOpen: () => !!projectMessageFilesPanelOpen,
          toggleProjectMessageFilesPanel
        })
      : null;

    projectChatFiltersUiRuntime = window.TaskMDAProjectChatFiltersUI?.createModule
      ? window.TaskMDAProjectChatFiltersUI.createModule({
          setMessageFilters: (patch) => {
            const next = patch && typeof patch === 'object' ? patch : {};
            messageFilters = {
              query: Object.prototype.hasOwnProperty.call(next, 'query') ? String(next.query || '') : String(messageFilters?.query || ''),
              onlyMine: Object.prototype.hasOwnProperty.call(next, 'onlyMine') ? !!next.onlyMine : !!messageFilters?.onlyMine
            };
          },
          getCurrentProjectMessages: () => currentProjectState?.messages || [],
          renderMessages
        })
      : null;

    fileInputsUiRuntime = window.TaskMDAFileInputsUI?.createModule
      ? window.TaskMDAFileInputsUI.createModule({
          showToast,
          formatFileSize
        })
      : null;

    const projectMembersDomainRuntime = window.TaskMDAProjectMembersDomain?.createModule
      ? window.TaskMDAProjectMembersDomain.createModule({
          state: {
            getCurrentProjectId: () => currentProjectId,
            getCurrentProjectState: () => currentProjectState,
            getCurrentUser: () => currentUser,
            getSelectedProjectGroupId: () => selectedProjectGroupId,
            setSelectedProjectGroupId: (value) => {
              selectedProjectGroupId = value || null;
            }
          },
          uuidv4,
          getAllDecrypted,
          putEncrypted,
          upsertDirectoryUser,
          normalizeSearch,
          getProjectRoleLabel,
          normalizeProjectRole,
          getMyProjectRole,
          getProjectRoleCatalog,
          normalizeProjectRoleBase,
          getBaseProjectRoleLabel,
          canManageProjectCollaboration,
          getProjectState,
          upsertGlobalTheme,
          refreshGlobalTaxonomyCache,
          getGroupNameById,
          openMailto,
          showToast,
          addNotification,
          showProjectDetail,
          getProjectMembersResolved,
          renderProjectGroupMemberSelect,
          fallbackDirectoryName,
          escapeHtml,
          projects: nexusApi.projects,
          members: nexusApi.members,
          groups: nexusApi.groups,
          invites: nexusApi.invites,
          invitations,
          requestProjectKeyRenewal,
          listMembersMissingUpdate,
          canManageProjectMember,
          offerUndo,
          refreshMemberViews,
          refreshProjectTasks: async (projectId) => {
            if (isProjectDisplayed(projectId)) await refreshProjectTasks(projectId);
          }
        })
      : null;

    const docStorageBindingRuntime = window.TaskMDADocStorageBinding?.createModule
      ? window.TaskMDADocStorageBinding.createModule({
          state: {
            getSharedFolderHandle: () => sharedFolderHandle,
            getCurrentProjectId: () => currentProjectId
          },
          getProjectState,
          canEditTaskInProject,
          tasksApi: nexusApi.tasks,
          documentsApi: nexusApi.documents,
          canManageProjectDocument,
          normalizeSharingMode,
          normalizeSearch,
          fileToDataUrl,
          resolveLinkedDocumentDataForRuntime,
          uuidv4
        })
      : null;

    docPreviewModalUiRuntime = window.TaskMDADocPreviewModalUI?.createModule
      ? window.TaskMDADocPreviewModalUI.createModule({
          sanitizeUrlForDom,
          renderPdfPreviewInModal,
          readText: (dataUrl) => window.TaskMDADocEditor.decode(decodeDataUrlToBytes(dataUrl))
        })
      : null;

    const taskLifecycleDomainRuntime = window.TaskMDATaskLifecycleDomain?.createModule
      ? window.TaskMDATaskLifecycleDomain.createModule({
          state: {
            getCurrentProjectId: () => currentProjectId,
            getCurrentUser: () => currentUser
          },
          linkWorkflowTask,
          joinTaskGroup,
          storeTaskFiles,
          linkTaskDocument,
          normalizeSharingMode,
          normalizeTaskThemeValue,
          getProjectState,
          canEditTaskInProject,
          canCreateTaskInProject,
          tasksApi: nexusApi.tasks,
          runWithLoading,
          showProjectDetail,
          refreshTaskViews,
          offerTaskUndo,
          showToast,
          formatDate,
          addNotification,
          putEncrypted,
          fallbackDirectoryName,
          getWorkspaceMode: () => workspaceMode,
          getGlobalWorkspaceView: () => globalWorkspaceView,
          renderGlobalFeed,
          postsApi: nexusApi.posts,
          isLinkedToSharedFolder: () => getSharedFolderName() !== null
        })
      : null;

    globalDocRefUtilsRuntime = window.TaskMDAGlobalDocRefUtils?.createModule
      ? window.TaskMDAGlobalDocRefUtils.createModule()
      : null;

    feedDigestUiRuntime = window.TaskMDAFeedDigestUI?.createModule
      ? window.TaskMDAFeedDigestUI.createModule({
          storageKey: GLOBAL_FEED_DIGEST_VIEW_STORAGE_KEY,
          setViewMode: (mode) => {
            globalFeedDigestViewMode = mode === 'full' ? 'full' : 'compact';
          }
        })
      : null;

    feedDigestEditorRuntime = window.TaskMDAFeedDigestEditor?.createModule
      ? window.TaskMDAFeedDigestEditor.createModule({
          getQuillEditor: (editorId) => projectDescriptionQuillEditors.get(editorId),
          sanitizeProjectDescriptionHtml,
          stripHtmlTagsForDigest,
          normalizeGlobalFeedDigestView,
          getGlobalFeedDigestViewMode: () => globalFeedDigestViewMode,
          extractFeedDigestFromFile,
          buildDigestContentHtml,
          showToast,
        })
      : null;

    feedDigestMimeRuntime = window.TaskMDAFeedDigestMime?.createModule
      ? window.TaskMDAFeedDigestMime.createModule({
          decodeMimeEncodedWords,
          normalizeDigestText,
          stripHtmlTagsForDigest,
          splitMimeHeaderAndBody,
          parseMimeHeaders,
          parseMimeEntity,
          stringifyMimeHeaders
        })
      : null;

    feedDigestPdfRuntime = window.TaskMDAFeedDigestPdf?.createModule
      ? window.TaskMDAFeedDigestPdf.createModule({
          escapeHtml,
          normalizeDigestText,
          sanitizeProjectDescriptionHtml,
          renderSafeMarkdown
        })
      : null;

    feedDigestContentRuntime = window.TaskMDAFeedDigestContent?.createModule
      ? window.TaskMDAFeedDigestContent.createModule({
          sanitizeProjectDescriptionHtml,
          applyProfanityFilterToHtml,
          normalizeDigestText,
          stripHtmlTagsForDigest,
          escapeHtml,
          normalizeGlobalFeedDigestView,
          trimDigestTextForCompact,
          renderDigestMarkdownHtml,
          renderDigestDetailsList,
          compactTextMaxChars: FEED_DIGEST_COMPACT_TEXT_MAX_CHARS,
          compactTextMaxLines: FEED_DIGEST_COMPACT_TEXT_MAX_LINES
        })
      : null;

    editorInteropRuntime = window.TaskMDAEditorInterop?.createModule
      ? window.TaskMDAEditorInterop.createModule({
          appendDigestBlocksToRichEditor,
          normalizeGlobalFeedDigestView,
          pickGlobalFeedDigestImportMode,
          getGlobalFeedDigestViewMode: () => globalFeedDigestViewMode,
          extractFeedDigestFromFile,
          buildDigestContentHtml,
          showToast,
        })
      : null;

    attachmentsUiRuntime = window.TaskMDAAttachmentsUI?.createModule
      ? window.TaskMDAAttachmentsUI.createModule({
          fileToDataUrl,
          resizeImageDataUrl,
          estimateDataUrlBytes,
          showToast,
          escapeHtml,
          insertHtmlAtCursor,
          getSharedFolderHandle: () => sharedFolderHandle
        })
      : null;

    discussionInputUiRuntime = window.TaskMDADiscussionInputUI?.createModule
      ? window.TaskMDADiscussionInputUI.createModule({
          plainTextToRichHtml,
          sanitizeProjectDescriptionHtml
        })
      : null;

    const docRefActionsRuntime = window.TaskMDADocRefActionsUI?.createModule
      ? window.TaskMDADocRefActionsUI.createModule({
          openDocumentByRef: (ref) => {
            void openDocumentByRef(ref);
          },
          downloadDocumentByRef: (ref) => {
            void downloadDocumentByRef(ref);
          }
        })
      : null;

    const autoBackupRuntime = window.TaskMDABackup?.createModule
      ? window.TaskMDABackup.createModule({
          buildSnapshot: () => buildUserDataSnapshot(1),
          loadConfig: () => getDecrypted('appSettings', 'autoBackup', 'key'),
          saveConfig: (row) => putEncrypted('appSettings', row, 'key'),
          deleteConfig: () => deleteFromStore('appSettings', 'autoBackup'),
          getSharedFolderHandle: getSavedSharedFolderHandle,
          // Un sous-dossier par personne et par poste : un poste vide n'écrase jamais les copies d'un autre.
          getSubfolderName: () => `${sanitizeFilenameSegment(currentUser?.name)}-${getCurrentClientId().slice(0, 8)}`,
          askPassword: askBackupPassword,
          addNotification: (...args) => addNotification(...args),
          showToast,
          onChange: () => { void renderGlobalSettings(); }
        })
      : null;

    const appInitRuntime = window.TaskMDAAppInit?.createModule
      ? window.TaskMDAAppInit.createModule({
          restoreBackupFile,
          checkDependencies,
          initTheme,
          debugLog,
          showLoading,
          initDatabase,
          refreshGlobalTaxonomyCache,
          initializeCurrentUser,
          recoverLocalProjectsFromEvents,
          refreshCurrentUserIdAliases,
          refreshLocalSharedKeyProjectIds,
          refreshGlobalMessageHiddenGroupsForCurrentUser,
          upsertDirectoryUser,
          refreshDirectoryFromKnownSources,
          loadAppBrandingConfig,
          loadViewOptions,
          updateUserInfo,
          loadNotifications,
          loadNotifiedEventIds,
          loadReminderMemory,
          renderNotifications,
          saveEncryptedConfig,
          showMainContent,
          startIconButtonTitleObserver,
          showDashboard,
          updateSyncStatus,
          tryConnectSavedFolder,
          isFileSystemSupported,
          showToast,
          showSetupError,
          selectSharedFolder,
          askCollaborativeReload,
          connectSharedFolderHandle,
          disconnectSharedFolder,
          closeMobileSidebar,
          closeTaskSheet: () => taskSheetRuntime.close(),
          toggleNotificationsPanel,
          stopPolling,
          stopDueReminders,
          stopBackupReminders,
          showRecoveryKeyInstructions,
          state: {
            getCurrentUser: () => currentUser,
            setCurrentUser: (value) => {
              currentUser = value;
            },
            setNotifiedCollaboratorEventIds: (value) => {
              notifiedCollaboratorEventIds = value;
            },
            setDueReminderMemory: (value) => {
              dueReminderMemory = value;
            },
            resetSessionState: () => {
              nexusApi.clearCache();
              currentProjectId = null;
              currentProjectState = null;
              currentProjectEvents = [];
              editingMessageId = null;
              activeProjectView = 'overview';
              setGlobalSearchQueryState('');
              headerSearchResults = [];
              headerSearchActiveIndex = -1;
              const searchInput = document.getElementById('search-input');
              if (searchInput) searchInput.value = '';
              hideHeaderSearchResults();
            }
          }
        })
      : null;

    function setProjectReactionPickerMessageIdState(value) {
      projectReactionPickerMessageId = String(value || '');
    }
    const messageReactionsOutsideRuntime = window.TaskMDAMessageReactionsOutsideUI?.createModule
      ? window.TaskMDAMessageReactionsOutsideUI.createModule({
          getProjectReactionPickerMessageId: () => projectReactionPickerMessageId,
          setProjectReactionPickerMessageId: setProjectReactionPickerMessageIdState,
          getCurrentProjectState: () => currentProjectState,
          renderMessages
        })
      : null;

    const globalEmailRuntime = window.TaskMDAEmailGenerator?.createModule
      ? window.TaskMDAEmailGenerator.createModule({
          actions: {
            load: async () => {
              try {
                const row = await getDecrypted('appSettings', 'emailGeneratorConfig', 'key');
                return row?.value || null;
              } catch (error) {
                const message = String(error?.message || '');
                if (message.includes('Database not initialized')) return null;
                throw error;
              }
            },
            save: async (value) => {
              await putEncrypted('appSettings', { key: 'emailGeneratorConfig', value }, 'key');
            }
          },
          helpers: {
            showToast,
            escapeHtml,
            getAppName: () => String(document.getElementById('app-header-name')?.textContent || 'NEXUS MDA').trim() || 'NEXUS MDA',
            getUserName: () => String(currentUser?.name || 'Utilisateur').trim() || 'Utilisateur',
            getProjectName: () => String(currentProjectState?.project?.name || '').trim(),
            getTaskTitle: () => (taskSheetRuntime.isOpen() ? document.getElementById('task-sheet-title').value.trim() : ''),
            getStatus: () => String(document.getElementById('project-task-status')?.value || '').trim()
          }
        })
      : null;

    const viaAnnuaireUiRuntime = window.TaskMDAViaAnnuaireUI?.createModule
      ? window.TaskMDAViaAnnuaireUI.createModule({
          state: {
            getPublicPageSize: () => VIA_ANNUAIRE_PUBLIC_PAGE_SIZE,
            getPublicMaxScan: () => VIA_ANNUAIRE_PUBLIC_MAX_SCAN
          },
          initialState: {
            liveSearchState: {
              domain: 'PH',
              departmentCode: '',
              keyword: '',
              sortKey: 'name',
              pageIndex: 0,
              pageSize: 12,
              total: 0,
              allResults: [],
              results: [],
              selectedResultRef: '',
              openAuditRef: '',
              auditMode: false,
              auditLoading: false,
              auditByRef: {},
              loading: false,
              lastError: ''
            },
            runtimeCache: {
              departements: []
            },
            rorUnavailable: false,
            rorUnavailableReason: '',
            rorProbeDone: false,
            rorSettingsLoaded: false,
            rorSettingsCache: {
              endpoint: VIA_ANNUAIRE_ROR_FHIR_ENDPOINTS[0] || '',
              apiKey: ''
            },
            rorEmailCache: new Map(),
            rorOrganizationCache: new Map()
          },
          actions: {
            normalizeViaAnnuaireLiveDomain,
            normalizeViaAnnuaireDepartmentCode,
            normalizeViaAnnuaireLiveSortKey,
            buildViaAnnuaireLiveResultRef,
            normalizeViaAnnuaireTextForMatch,
            isViaAnnuaireDomainMatch,
            normalizeViaAnnuaireComparableText,
            normalizeViaAnnuaireComparablePhone,
            normalizeViaAnnuaireComparableEmail,
            tokenizeViaAnnuaireComparableText,
            computeViaAnnuaireTokenOverlap,
            computeViaAnnuaireDiceSimilarity,
            buildViaAnnuaireRecommendedAddress,
            extractViaAnnuaireRorOrganizationAddress,
            extractViaAnnuaireRorTelecomValue,
            extractViaAnnuaireRorEmailFromPayload,
            extractViaAnnuaireRorOrganizationFromPayload,
            normalizeViaAnnuaireRorEndpoint,
            normalizeViaAnnuaireRorSettings,
            buildViaAnnuaireRorLookupUrlsFromEndpoint: coreBuildViaAnnuaireRorLookupUrlsFromEndpoint,
            getViaAnnuaireRorSettingsKey: () => VIA_ANNUAIRE_ROR_SETTINGS_KEY,
            getViaAnnuaireRorPrefillOnceKey: () => VIA_ANNUAIRE_ROR_PREFILL_ONCE_KEY,
            getDefaultViaAnnuaireRorEndpoint: () => VIA_ANNUAIRE_ROR_FHIR_ENDPOINTS[0] || '',
            getViaAnnuaireFallbackDepartments: () => VIA_ANNUAIRE_FALLBACK_DEPARTEMENTS,
            sortViaAnnuaireLiveResults,
            getViaAnnuaireAuditBadgeMeta,
            computeViaAnnuaireAuditBreakdown,
            buildViaAnnuairePublicFicheUrl,
            fetchViaAnnuairePublicApiRecords,
            fetchJsonWithTimeout,
            loadViaAnnuaireRorSettingsRow: () => getDecrypted('appSettings', VIA_ANNUAIRE_ROR_SETTINGS_KEY, 'key'),
            saveViaAnnuaireRorSettingsRow: (payload) => putEncrypted('appSettings', payload, 'key'),
            isAppAdmin,
            showLoading
          },
          helpers: {
            escapeHtml,
            showToast
          }
        })
      : null;

    // Rubriques de la page « Menu et rubriques » : la rubrique du menu, et la section de ses onglets.
    const SETTINGS_VIEWS = [
      ['', 'project'], ['tasks', 'globalTasks'], ['calendar', 'globalCalendar'], ['docs', ''], ['notes', 'globalNotes'], ['messages', ''],
      ['feed', 'globalFeed'], ['workflow', 'workflow'], ['rgpd', ''], ['si', ''], ['cartography', '']
    ];

    function describeSettingsView([hub, section]) {
      const isProject = !hub;
      const enabled = section ? getEnabledTabs(section) : [];
      const taskViews = { project: PROJECT_TASK_VIEWS, globalTasks: GLOBAL_TASK_VIEWS }[section];
      const openings = taskViews ? enabled.filter((key) => taskViews.includes(key)) : enabled;
      const defaultTab = section ? getDefaultTab(section) : '';
      const tabs = section ? Object.entries(VIEW_SECTION_META[section].tabs) : [];
      let place = 'menu';
      if (hub && !isTabEnabled('globalHub', hub)) place = 'masquee';
      else if (hub && !isTabPinned('globalHub', hub)) place = 'recherche';
      return {
        hub,
        section,
        label: isProject ? 'Projets' : VIEW_SECTION_META.globalHub.tabs[hub].label,
        place,
        tabs: tabs.map(([key, { label }]) => ({ key, label, isOn: enabled.includes(key) })),
        openings: openings.map((key) => [key, VIEW_SECTION_META[section].tabs[key].label]),
        // Pour des tâches, c'est leur présentation qui se choisit : le tableau, à défaut.
        defaultTab: openings.includes(defaultTab) ? defaultTab : openings[0] || '',
        openingLabel: isProject ? 'Les tâches s’ouvrent sur' : 'S’ouvre sur'
      };
    }

    async function readSettings() {
      await refreshGlobalTaxonomyCache();
      const repaired = await repairGlobalGroupsMembersFromProjects();
      if (repaired) {
        await refreshGlobalTaxonomyCache();
        showToast(`${repaired} groupe(s) restauré(s) depuis les projets`);
      }
      const people = await getKnownUsersForGlobalGroups();
      const { roleCatalog, superAdminName, adminUserId, superAdminUserId, ...brand } = normalizeAppBrandingConfig(appBranding);
      // Une personne que ce poste ne connaît pas encore reste proposée si elle tient déjà ce rôle.
      [adminUserId, superAdminUserId].forEach((id) => {
        if (id && !people.some(({ userId }) => userId === id)) people.push(resolveKnownUserIdentity(id));
      });
      const isAdmin = isAppAdmin();
      const links = await getQuickAccessLinks();
      return {
        isAdmin,
        canTakeOver: !!sharedFolderHandle && !await adminFile.canSign(),
        admin: { id: adminUserId, name: adminUserId ? resolveKnownUserIdentity(adminUserId).name : 'l’administrateur' },
        superAdmin: { id: superAdminUserId, name: superAdminUserId ? resolveKnownUserIdentity(superAdminUserId).name : 'Personne', savedName: superAdminName },
        people,
        lastSync: isAdmin ? (await getHardSyncGlobalAuditEntries()).find((entry) => entry.status === 'success')?.createdAt : 0,
        roles: getProjectRoleCatalog(),
        me: {
          name: currentUser.name,
          email: currentUser.email || '',
          job: currentUser.workflowAgentRole || '',
          photo: currentUser.avatarDataUrl || ''
        },
        jobs: (await getAllDecrypted('workflowJobTitles', 'id')).filter((row) => row.name && row.active !== false).map((row) => row.name),
        identities: await listOtherIdentities(),
        display: {
          theme: getStoredThemeChoice(),
          isDark: document.documentElement.classList.contains('dark'),
          wide: viewOptions.ui.wide,
          buttons: getWorkflowActionButtonsMode(),
          summary: isFeedSummaryAutoEnabled(),
          words: getProfanityFilterMode()
        },
        backup: autoBackupRuntime.getState(),
        hasRecovery: window.TaskMDACrypto.hasRecoveryKey(),
        brand: {
          appName: brand.appName,
          appSubtitle: brand.appSubtitle,
          colors: {
            chromeBgLight: colorToHex(brand.chromeBgLight),
            chromeBgDark: colorToHex(brand.chromeBgDark, '#0f1525'),
            chromeMenuLight: colorToHex(brand.chromeMenuLight || brand.chromeBgLight),
            chromeMenuDark: colorToHex(brand.chromeMenuDark || brand.chromeBgDark, '#0f1525')
          },
          saved: Object.fromEntries(Object.keys(DEFAULT_APP_BRANDING).map((key) => [key, brand[key]]))
        },
        folder: { name: getSharedFolderName() || '', isConnected: !!sharedFolderHandle },
        team: teamExchange.getState(),
        overreach: (await rights.list()).map((item) => ({ ...item, name: resolveKnownUserIdentity(item.author).name })),
        themes: globalThemeCatalog,
        links,
        categories: [...new Set(links.map((link) => link.category).filter(Boolean))],
        months: await getTaskAutoArchiveMonths(),
        groups: globalGroupCatalog,
        canConvertGroups: await canEditSiVersions(),
        menu: deepClone(viewOptions.sections),
        views: SETTINGS_VIEWS.map(describeSettingsView)
      };
    }

    settingsRuntime = window.TaskMDASettings.createModule({
      ui: window.TaskMDAUI,
      escapeHtml,
      uuid: uuidv4,
      scrollTop: resetWorkspaceScrollTop,
      read: readSettings,
      tools: {
        courriels: () => globalEmailRuntime.render(),
        dossiers: watchedFoldersRuntime.renderList,
        lieux: () => viaAnnuaireUiRuntime.renderViaAnnuaireSettingsPanel()
      },
      actions: {
        isAdmin: () => isAppAdmin(),
        saveProfile: saveUserProfile,
        forgetIdentity: forgetUserIdentity,
        readImage: fileToDataUrl,
        saveTheme: (choice) => applyTheme(choice),
        saveDisplay: async (patch) => {
          viewOptions = normalizeViewOptions({ ...viewOptions, ui: { ...viewOptions.ui, ...patch } });
          await putEncrypted('appSettings', { key: 'viewOptions', value: viewOptions, updatedAt: Date.now() }, 'key');
          applyWorkspaceWidthMode();
          applyWorkflowActionButtonsModeToUI();
          scheduleActionButtonsDecorate();
        },
        saveWords: setProfanityFilterMode,
        enableBackup: autoBackupRuntime.enable,
        disableBackup: autoBackupRuntime.disable,
        backupFolder: autoBackupRuntime.changeFolder,
        backupNow: autoBackupRuntime.runNow,
        backupPassword: autoBackupRuntime.changePassword,
        password: changePassword,
        recovery: renewRecoveryKey,
        export: exportUserDataJson,
        restore: importBackupFromSettings,
        csv: exportProjectsAndTasksCsv,
        wipe: resetAllLocalTestData,
        saveBrand: saveBranding,
        takeOver: takeOverAdministration,
        originalBrand: DEFAULT_APP_BRANDING,
        names: refreshIdentitiesEverywhere,
        history: showIdentityRefreshHistory,
        saveRoles: saveProjectRoles,
        writeTo: async (userId) => {
          await messengerRuntime.open(userId);
        },
        folder: handleSelectFolder,
        unlink: handleContinueWithoutFolder,
        teamPassword: openTeamPassword,
        encrypt: encryptOlderFiles,
        countOlderFiles: async () => (await listReadableFiles()).length,
        passphrase: askToJoinProject,
        forgetOverreach: rights.clear,
        addTheme: addGlobalTheme,
        removeTheme: removeGlobalTheme,
        renameTheme: renameGlobalTheme,
        saveLinks: saveTeamLinks,
        isWebAddress: (url) => !!normalizeQuickAccessUrl(url),
        saveMonths: saveTaskAutoArchiveMonths,
        removeGroup: removeGlobalGroup,
        convertGroups: async (groupKeys) => {
          const count = await convertLocalGroupsToWorkflow(groupKeys);
          if (!count) return;
          showToast(count > 1 ? `${count} groupes repris dans Organisation` : 'Groupe repris dans Organisation');
        },
        openGroups: async () => {
          await showGlobalWorkspace('workflow');
          workflowRuntime.screen.show('organization');
        },
        saveMenu: async (sections) => {
          if (!await saveTeamSetting('team:menu', normalizeViewOptions({ sections }).sections)) return false;
          await loadViewOptions();
          return true;
        }
      }
    });

    async function handleSelectFolder() {
      return appInitRuntime?.handleSelectFolder
        ? await appInitRuntime.handleSelectFolder()
        : console.error('TaskMDAAppInit module not available');
    }

    async function handleContinueWithoutFolder() {
      return appInitRuntime?.handleContinueWithoutFolder
        ? await appInitRuntime.handleContinueWithoutFolder()
        : console.error('TaskMDAAppInit module not available');
    }

    async function handleLogout() {
      return appInitRuntime?.handleLogout
        ? await appInitRuntime.handleLogout()
        : console.error('TaskMDAAppInit module not available');
    }

    /** Projets du dossier dont ce poste n'a pas la clé. */
    async function listLockedSharedProjectIds() {
      const ids = [];
      for (const id of projectFolders.keys()) {
        if (!localSharedKeyProjectIds.has(id) && await hasEncryptedSharedEvents(id)) ids.push(id);
      }
      return ids;
    }

    /** Rejoint les projets qu'ouvre `passphrase` ; renvoie un message si aucun ne s'ouvre. */
    async function joinSharedProjects({ passphrase, projectId }) {
      if (!projectId && !sharedFolderHandle) return 'Reliez d’abord le dossier partagé, ou indiquez l’identifiant du projet.';
      try {
        showLoading(true);
        const joined = [];
        for (const id of projectId ? [projectId] : await listLockedSharedProjectIds()) {
          try {
            joined.push(await attachSharedProjectKeyFromPassphrase(id, passphrase.trim()));
          } catch (error) {
            if (error.message !== SHARED_KEY_REJECTED) throw error;
          }
        }
        if (!joined.length) return 'Cette phrase secrète n’ouvre aucun projet du dossier partagé. Si elle a été remplacée, demandez une invitation à un responsable du projet.';
        const loaded = joined.some((count) => count > 0);
        showToast(!loaded ? 'Phrase enregistrée. Le projet se chargera dès que ses données seront dans le dossier'
          : joined.length > 1 ? `${joined.length} projets rejoints` : 'Projet rejoint');
        return '';
      } catch (error) {
        console.error('Shared project attach failed:', error);
        return 'Impossible de rejoindre le projet : le dossier partagé ne répond pas.';
      } finally {
        showLoading(false);
      }
    }

    function askToJoinProject() {
      return window.TaskMDAUI.ask({
        title: 'Rejoindre un projet partagé',
        text: 'Saisissez la phrase secrète reçue d’un responsable : le projet est retrouvé dans le dossier partagé.',
        fields: [
          { name: 'passphrase', label: 'Phrase secrète', type: 'password', required: true },
          { name: 'projectId', label: 'Identifiant du projet (facultatif)', placeholder: 'Utile si le dossier n’est pas encore relié' }
        ],
        confirmLabel: 'Rejoindre',
        validate: joinSharedProjects
      });
    }

    async function deleteIndexedDbByName(dbName) {
      return await new Promise((resolve, reject) => {
        try {
          const req = indexedDB.deleteDatabase(dbName);
          req.onsuccess = () => resolve({ ok: true, blocked: false });
          req.onerror = () => reject(req.error || new Error(`Suppression impossible: ${dbName}`));
          req.onblocked = () => resolve({ ok: true, blocked: true });
        } catch (error) {
          reject(error);
        }
      });
    }

    async function resetAllLocalTestData() {
      if (!isAppAdmin()) {
        showToast('Action réservée à l\'admin application');
        return;
      }
      const accepted = await window.TaskMDAUI.ask({
        title: 'Effacer toutes les données de ce poste ?',
        text: 'Projets, tâches, messages et réglages de cet ordinateur seront perdus, sauf ce qui se trouve dans le dossier partagé ou dans une sauvegarde.',
        fields: [{ name: 'word', label: 'Écrivez EFFACER pour confirmer', required: true }],
        validate: ({ word }) => (word.toUpperCase() === 'EFFACER' ? '' : 'Écrivez EFFACER pour confirmer.'),
        confirmLabel: 'Tout effacer',
        danger: true
      });
      if (!accepted) return;
      try {
        showLoading(true);
        stopPolling();
        stopDueReminders();
        stopBackupReminders();
        stopTaskAutoArchiveScheduler();
        if (window.TaskMDACrypto && typeof window.TaskMDACrypto.lock === 'function') {
          window.TaskMDACrypto.lock();
        }

        await deleteIndexedDbByName('taskmda-team-standalone');
        await deleteIndexedDbByName('taskmda-handles');
        localStorage.clear();
        sessionStorage.clear();
        location.reload();
      } catch (error) {
        console.error('Reset local test data failed:', error);
        showToast(`Erreur réinitialisation: ${error.message}`);
        showLoading(false);
      }
    }

    // ============================================================================
    // EVENT LISTENERS
    // ============================================================================

    document.getElementById('btn-select-folder').addEventListener('click', handleSelectFolder);
    document.getElementById('btn-continue-local')?.addEventListener('click', handleContinueWithoutFolder);
    document.getElementById('btn-theme-toggle')?.addEventListener('click', () => {
      toggleTheme();
      void renderGlobalSettings();
    });
    viaAnnuaireUiRuntime?.bindViaAnnuaireEventHandlers?.();
    document.getElementById('btn-open-app-help').addEventListener('click', helpRuntime.open);
    document.getElementById('btn-sidebar-collapse')?.addEventListener('click', toggleSidebarCollapsed);
    
    // UI Global Dashboard & Tasks
    document.getElementById('btn-link-folder')?.addEventListener('click', handleSelectFolder);
    document.getElementById('btn-unlink-folder')?.addEventListener('click', handleContinueWithoutFolder);
    document.getElementById('project-invitations').addEventListener('click', answerInvitation);
    document.getElementById('btn-user-logout')?.addEventListener('click', handleLogout);
    if (window.TaskMDAProjectsUI?.bind) {
      window.TaskMDAProjectsUI.bind({ showProjectsWorkspace, showGlobalWorkspace, closeMobileSidebar });
    }
    if (window.TaskMDACommsUI?.bind) {
      window.TaskMDACommsUI.bind({
        showGlobalWorkspace,
        closeMobileSidebar
      });
    }
    if (window.TaskMDAAdminUI?.bind) {
      window.TaskMDAAdminUI.bind({
        showGlobalWorkspace,
        closeMobileSidebar
      });
    }
    document.getElementById('btn-edit-project').addEventListener('click', () => projectSheetRuntime.open(currentProjectId));
    document.getElementById('btn-create-project').addEventListener('click', () => projectSheetRuntime.compose());
    document.getElementById('btn-mark-project-done')?.addEventListener('click', () => toggleProjectDone(currentProjectId));
    document.getElementById('btn-pin-project')?.addEventListener('click', () => toggleHomePinnedProject(currentProjectId));
    document.getElementById('btn-delete-project')?.addEventListener('click', () => deleteCurrentProject());
    document.addEventListener('click', (event) => {
      const link = event.target instanceof Element ? event.target.closest('a[href^="#task-attachment:"]') : null;
      const attachmentId = parseTaskInlineAttachmentId(link?.getAttribute('href'));
      if (!attachmentId) return;
      event.preventDefault();
      event.stopPropagation();
      void openTaskInlineAttachment(attachmentId);
    }, true);
    projectScreenRuntime.bindDom();
    taskSheetRuntime.bindDom();
    projectSheetRuntime.bindDom();
    itemsRuntime.sheet.bindDom();
    shellUiRuntime?.bindShellNavigation?.();
    feedRuntime.sheet.bindDom();
    sideSheet.bindDom();
    watchedFoldersRuntime.bindDom();
    rgpdRuntime.bindDom();
    shellNotificationsRuntime?.bindDom?.();
    headerSearchRuntime?.bindDom?.();
    settingsRuntime.bindDom();
    projectMembersDomainRuntime?.bindDom?.();
    document.getElementById('btn-email-shared-attach')?.addEventListener('click', () => {
      void sendCollaborativeAttachEmail();
    });
    document.getElementById('btn-email-project-status')?.addEventListener('click', () => sendProjectStatusEmail(false));
    document.getElementById('btn-email-project-complete')?.addEventListener('click', () => sendProjectStatusEmail(true));
    projectComposerUiRuntime?.bindDom?.();
    projectOutsideClickUiRuntime?.bindDom?.();
    projectChatFiltersUiRuntime?.bindDom?.();
    fileInputsUiRuntime?.bindDom?.();
    docRefActionsRuntime?.bindDom?.();

    function buildUniqueWorkflowAgentHandle(baseLabel, existingAgents = [], currentAgentId = '') {
      const raw = normalizeMentionHandle(baseLabel || 'agent');
      const taken = new Set(
        (Array.isArray(existingAgents) ? existingAgents : [])
          .filter((row) => String(row?.id || '') !== String(currentAgentId || ''))
          .map((row) => String(row?.handle || '').trim())
          .filter(Boolean)
      );
      let next = raw || 'agent';
      let suffix = 2;
      while (taken.has(next)) {
        next = `${raw}.${suffix++}`;
      }
      return next;
    }

    /** Poste actif du référentiel Workflow dont le nom correspond au libellé (casse et accents ignorés). */
    function findReferentialJobTitle(jobTitles, label) {
      const key = normalizeSearch(label || '').trim();
      if (!key) return null;
      return (jobTitles || []).find((row) => row?.active !== false && normalizeSearch(row?.name || '').trim() === key) || null;
    }

    async function upsertWorkflowAgentFromCurrentUserProfile() {
      const userId = String(currentUser?.userId || '').trim();
      if (!userId) return null;
      const displayName = String(currentUser?.name || fallbackDirectoryName(userId)).trim() || fallbackDirectoryName(userId);
      const desiredRole = String(currentUser?.workflowAgentRole || '').trim();
      const desiredEmail = String(currentUser?.email || '').trim().toLowerCase();
      const existingAgents = await getAllDecrypted('workflowAgents', 'id');
      // Rôle reconnu dans le référentiel des postes → rattachement (sinon, saisie libre seule ; rattachement existant conservé).
      const referentialJobTitle = findReferentialJobTitle(await getAllDecrypted('workflowJobTitles', 'id'), desiredRole);
      const linkedAgents = (existingAgents || []).filter((row) => String(row?.metadata?.userId || '').trim() === userId);

      if (!linkedAgents.length && !desiredRole) return null;

      if (linkedAgents.length) {
        let firstId = null;
        for (const linked of linkedAgents) {
          const next = { ...linked };
          let changed = false;
          if (String(next.displayName || '').trim() !== displayName) {
            next.displayName = displayName;
            changed = true;
          }
          if (desiredRole && String(next.title || '').trim() !== desiredRole) {
            // Intitulé choisi par la personne elle-même : il ne doit pas changer ses droits.
            next.canEditWorkflow = window.TaskMDAWorkflow.canAgentEditWorkflow(linked);
            next.title = desiredRole;
            changed = true;
          }
          if (referentialJobTitle && String(next.titleRefId || '') !== String(referentialJobTitle.id)) {
            next.titleRefId = referentialJobTitle.id;
            changed = true;
          }
          if (String(next.email || '').trim().toLowerCase() !== desiredEmail) {
            next.email = desiredEmail;
            changed = true;
          }
          const currentMetadataUserId = String(next?.metadata?.userId || '').trim();
          if (currentMetadataUserId !== userId) {
            next.metadata = { ...(next.metadata || {}), userId };
            changed = true;
          }
          if (changed) {
            next.updatedAt = Date.now();
            await putWorkflowRowAndShare('workflowAgents', next, 'id');
          }
          if (!firstId) firstId = String(next.id || '').trim() || null;
        }
        return firstId;
      }

      const nowTs = Date.now();
      const created = {
        id: `wf-agent-${uuidv4()}`,
        displayName,
        handle: buildUniqueWorkflowAgentHandle(displayName, existingAgents || []),
        title: desiredRole || 'Agent',
        titleRefId: referentialJobTitle?.id || null,
        email: desiredEmail,
        serviceId: null,
        groupIds: [],
        managerAgentId: null,
        mission: '',
        responsibilities: [],
        skills: [],
        tools: [],
        canEditWorkflow: false,
        metadata: { userId, source: 'profile_auto_link' },
        createdAt: nowTs,
        updatedAt: nowTs
      };
      await putWorkflowRowAndShare('workflowAgents', created, 'id');
      return String(created.id || '').trim() || null;
    }

    function normalizeIdentityEmail(value) {
      return String(value || '').trim().toLowerCase();
    }

    function syncTaskAssigneeSnapshotsForUser(task, userId, displayName, email = '') {
      if (!task || typeof task !== 'object') return { task, changed: false };
      const safeUserId = String(userId || '').trim();
      if (!safeUserId) return { task, changed: false };
      const safeDisplayName = String(displayName || '').trim();
      const safeEmail = normalizeIdentityEmail(email);
      let changed = false;
      const next = { ...task };

      if (Array.isArray(next.assignees) && next.assignees.length > 0) {
        const syncedAssignees = next.assignees.map((entry) => {
          const row = entry && typeof entry === 'object' ? { ...entry } : {};
          const rowUserId = String(row.userId || '').trim();
          if (rowUserId !== safeUserId) return row;
          if (safeDisplayName && String(row.name || '').trim() !== safeDisplayName) {
            row.name = safeDisplayName;
            changed = true;
          }
          if (safeEmail && normalizeIdentityEmail(row.email) !== safeEmail) {
            row.email = safeEmail;
            changed = true;
          }
          return row;
        });
        if (changed) next.assignees = syncedAssignees;
      }

      if (String(next.assigneeUserId || '').trim() === safeUserId) {
        if (safeDisplayName && String(next.assignee || '').trim() !== safeDisplayName) {
          next.assignee = safeDisplayName;
          changed = true;
        }
      }

      return { task: next, changed };
    }

    function syncTaskAssigneeSnapshotsWithIdentityMap(task, identityByUserId) {
      if (!task || typeof task !== 'object') return { task, changed: false };
      if (!(identityByUserId instanceof Map) || identityByUserId.size === 0) return { task, changed: false };
      let changed = false;
      const next = { ...task };

      if (Array.isArray(next.assignees) && next.assignees.length > 0) {
        const syncedAssignees = next.assignees.map((entry) => {
          const row = entry && typeof entry === 'object' ? { ...entry } : {};
          const rowUserId = String(row.userId || '').trim();
          if (!rowUserId) return row;
          const identity = identityByUserId.get(rowUserId);
          if (!identity) return row;
          const mappedName = String(identity.name || '').trim();
          const mappedEmail = normalizeIdentityEmail(identity.email || '');
          if (mappedName && String(row.name || '').trim() !== mappedName) {
            row.name = mappedName;
            changed = true;
          }
          if (mappedEmail && normalizeIdentityEmail(row.email) !== mappedEmail) {
            row.email = mappedEmail;
            changed = true;
          }
          return row;
        });
        if (changed) next.assignees = syncedAssignees;
      }

      const legacyUserId = String(next.assigneeUserId || '').trim();
      if (legacyUserId) {
        const identity = identityByUserId.get(legacyUserId);
        const mappedName = String(identity?.name || '').trim();
        if (mappedName && String(next.assignee || '').trim() !== mappedName) {
          next.assignee = mappedName;
          changed = true;
        }
      }

      return { task: next, changed };
    }

    async function hardSyncIdentitySnapshotsForUser(userId, displayName, email = '') {
      const safeUserId = String(userId || '').trim();
      const safeDisplayName = String(displayName || '').trim();
      if (!safeUserId || !safeDisplayName) {
        return { updatedLocalStates: 0, updatedLocalTasks: 0, updatedGlobalTasks: 0 };
      }

      let updatedLocalStates = 0;
      let updatedLocalTasks = 0;
      await queueStateUpdate(async () => {
        const localStates = await getAllDecrypted('localState', 'projectId');
        for (const stateRow of (localStates || [])) {
          if (!stateRow || typeof stateRow !== 'object') continue;
          const nextState = { ...stateRow };
          let rowChanged = false;

          if (Array.isArray(nextState.members) && nextState.members.length > 0) {
            const nextMembers = nextState.members.map((member) => {
              const row = member && typeof member === 'object' ? { ...member } : {};
              if (String(row.userId || '').trim() !== safeUserId) return row;
              if (String(row.displayName || '').trim() === safeDisplayName) return row;
              row.displayName = safeDisplayName;
              rowChanged = true;
              return row;
            });
            if (rowChanged) nextState.members = nextMembers;
          }

          if (Array.isArray(nextState.tasks) && nextState.tasks.length > 0) {
            const nextTasks = nextState.tasks.map((task) => {
              const synced = syncTaskAssigneeSnapshotsForUser(task, safeUserId, safeDisplayName, email);
              if (synced.changed) {
                rowChanged = true;
                updatedLocalTasks += 1;
              }
              return synced.task;
            });
            if (rowChanged) nextState.tasks = nextTasks;
          }

          if (!rowChanged) continue;
          nextState.updatedAt = Date.now();
          await putEncrypted('localState', nextState, 'projectId');
          updatedLocalStates += 1;
        }
      });

      let updatedGlobalTasks = 0;
      const globalTasks = await getAllDecrypted('globalTasks', 'id');
      for (const task of (globalTasks || [])) {
        const synced = syncTaskAssigneeSnapshotsForUser(task, safeUserId, safeDisplayName, email);
        if (!synced.changed) continue;
        const nextTask = { ...synced.task, updatedAt: Date.now() };
        await nexusApi.tasks.saveStandaloneRecord(nextTask);
        updatedGlobalTasks += 1;
      }

      return { updatedLocalStates, updatedLocalTasks, updatedGlobalTasks };
    }

    async function hardSyncIdentitySnapshotsForAllUsers() {
      const [users, directoryUsers] = await Promise.all([
        getAllDecrypted('users', 'userId'),
        getAllDecrypted('directoryUsers', 'userId')
      ]);

      const identityByUserId = new Map();
      const mergeIdentity = (userId, name, email = '') => {
        const id = String(userId || '').trim();
        if (!id) return;
        const cleanName = String(name || '').trim();
        const cleanEmail = normalizeIdentityEmail(email);
        const existing = identityByUserId.get(id) || { userId: id, name: '', email: '' };
        identityByUserId.set(id, {
          userId: id,
          name: cleanName || existing.name || fallbackDirectoryName(id),
          email: cleanEmail || existing.email || ''
        });
      };

      (directoryUsers || []).forEach((row) => {
        mergeIdentity(row?.userId, row?.name, row?.email || '');
      });
      (users || []).forEach((row) => {
        mergeIdentity(row?.userId, row?.name, row?.email || '');
      });
      if (currentUser?.userId) {
        mergeIdentity(currentUser.userId, currentUser.name, currentUser.email || '');
      }

      if (identityByUserId.size === 0) {
        return {
          usersResolved: 0,
          updatedLocalStates: 0,
          updatedLocalMembers: 0,
          updatedLocalTasks: 0,
          updatedGlobalTasks: 0,
          updatedWorkflowAgents: 0
        };
      }

      let updatedLocalStates = 0;
      let updatedLocalMembers = 0;
      let updatedLocalTasks = 0;
      await queueStateUpdate(async () => {
        const localStates = await getAllDecrypted('localState', 'projectId');
        for (const stateRow of (localStates || [])) {
          if (!stateRow || typeof stateRow !== 'object') continue;
          const nextState = { ...stateRow };
          let rowChanged = false;

          if (Array.isArray(nextState.members) && nextState.members.length > 0) {
            nextState.members = nextState.members.map((member) => {
              const row = member && typeof member === 'object' ? { ...member } : {};
              const id = String(row.userId || '').trim();
              if (!id) return row;
              const identity = identityByUserId.get(id);
              if (!identity) return row;
              const mappedName = String(identity.name || '').trim();
              if (mappedName && String(row.displayName || '').trim() !== mappedName) {
                row.displayName = mappedName;
                rowChanged = true;
                updatedLocalMembers += 1;
              }
              return row;
            });
          }

          if (Array.isArray(nextState.tasks) && nextState.tasks.length > 0) {
            nextState.tasks = nextState.tasks.map((task) => {
              const synced = syncTaskAssigneeSnapshotsWithIdentityMap(task, identityByUserId);
              if (synced.changed) {
                rowChanged = true;
                updatedLocalTasks += 1;
              }
              return synced.task;
            });
          }

          if (!rowChanged) continue;
          nextState.updatedAt = Date.now();
          await putEncrypted('localState', nextState, 'projectId');
          updatedLocalStates += 1;
        }
      });

      let updatedGlobalTasks = 0;
      const globalTasks = await getAllDecrypted('globalTasks', 'id');
      for (const task of (globalTasks || [])) {
        const synced = syncTaskAssigneeSnapshotsWithIdentityMap(task, identityByUserId);
        if (!synced.changed) continue;
        const nextTask = { ...synced.task, updatedAt: Date.now() };
        await nexusApi.tasks.saveStandaloneRecord(nextTask);
        updatedGlobalTasks += 1;
      }

      let updatedWorkflowAgents = 0;
      const workflowAgents = await getAllDecrypted('workflowAgents', 'id');
      for (const agent of (workflowAgents || [])) {
        if (!agent || typeof agent !== 'object') continue;
        const userId = String(agent?.metadata?.userId || '').trim();
        if (!userId) continue;
        const identity = identityByUserId.get(userId);
        if (!identity) continue;
        let changed = false;
        const nextAgent = { ...agent };
        const mappedName = String(identity.name || '').trim();
        const mappedEmail = normalizeIdentityEmail(identity.email || '');
        if (mappedName && String(nextAgent.displayName || '').trim() !== mappedName) {
          nextAgent.displayName = mappedName;
          changed = true;
        }
        if (mappedEmail && normalizeIdentityEmail(nextAgent.email) !== mappedEmail) {
          nextAgent.email = mappedEmail;
          changed = true;
        }
        if (!changed) continue;
        nextAgent.updatedAt = Date.now();
        await putWorkflowRowAndShare('workflowAgents', nextAgent, 'id');
        updatedWorkflowAgents += 1;
      }

      return {
        usersResolved: identityByUserId.size,
        updatedLocalStates,
        updatedLocalMembers,
        updatedLocalTasks,
        updatedGlobalTasks,
        updatedWorkflowAgents
      };
    }

    function normalizeHardSyncGlobalAuditEntries(value) {
      return (Array.isArray(value) ? value : [])
        .map((entry) => {
          const row = entry && typeof entry === 'object' ? entry : {};
          return {
            id: String(row.id || `audit-${uuidv4()}`).trim(),
            createdAt: Number(row.createdAt || 0) || Date.now(),
            status: String(row.status || 'success').trim() || 'success',
            adminUserId: String(row.adminUserId || '').trim(),
            adminName: String(row.adminName || '').trim(),
            errorMessage: String(row.errorMessage || '').trim(),
            stats: {
              usersResolved: Number(row.stats?.usersResolved || 0) || 0,
              updatedLocalStates: Number(row.stats?.updatedLocalStates || 0) || 0,
              updatedLocalMembers: Number(row.stats?.updatedLocalMembers || 0) || 0,
              updatedLocalTasks: Number(row.stats?.updatedLocalTasks || 0) || 0,
              updatedGlobalTasks: Number(row.stats?.updatedGlobalTasks || 0) || 0,
              updatedWorkflowAgents: Number(row.stats?.updatedWorkflowAgents || 0) || 0
            }
          };
        })
        .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
    }

    async function getHardSyncGlobalAuditEntries() {
      const row = await getDecrypted('appSettings', HARD_SYNC_GLOBAL_AUDIT_SETTINGS_KEY, 'key');
      return normalizeHardSyncGlobalAuditEntries(row?.entries || []);
    }

    function formatHardSyncGlobalAuditStats(stats) {
      return [
        `${Number(stats?.usersResolved || 0)} utilisateur(s)`,
        `${Number(stats?.updatedLocalMembers || 0)} membre(s)`,
        `${Number(stats?.updatedLocalTasks || 0)} tâche(s) projet`,
        `${Number(stats?.updatedGlobalTasks || 0)} tâche(s) globale(s)`,
        `${Number(stats?.updatedWorkflowAgents || 0)} agent(s) workflow`
      ].join(' • ');
    }

    async function appendHardSyncGlobalAuditEntry(payload = {}) {
      const existing = await getHardSyncGlobalAuditEntries();
      const entry = {
        id: `hard-sync-global-audit-${uuidv4()}`,
        createdAt: Date.now(),
        status: String(payload.status || 'success').trim() || 'success',
        adminUserId: String(payload.adminUserId || currentUser?.userId || '').trim(),
        adminName: String(payload.adminName || currentUser?.name || '').trim(),
        errorMessage: String(payload.errorMessage || '').trim(),
        stats: {
          usersResolved: Number(payload.stats?.usersResolved || 0) || 0,
          updatedLocalStates: Number(payload.stats?.updatedLocalStates || 0) || 0,
          updatedLocalMembers: Number(payload.stats?.updatedLocalMembers || 0) || 0,
          updatedLocalTasks: Number(payload.stats?.updatedLocalTasks || 0) || 0,
          updatedGlobalTasks: Number(payload.stats?.updatedGlobalTasks || 0) || 0,
          updatedWorkflowAgents: Number(payload.stats?.updatedWorkflowAgents || 0) || 0
        }
      };
      const nextEntries = normalizeHardSyncGlobalAuditEntries([entry, ...existing]).slice(0, HARD_SYNC_GLOBAL_AUDIT_MAX_ENTRIES);
      await putEncrypted('appSettings', {
        key: HARD_SYNC_GLOBAL_AUDIT_SETTINGS_KEY,
        entries: nextEntries,
        updatedAt: Date.now()
      }, 'key');
      return entry;
    }

    /** Remet à jour partout les noms et e-mails recopiés dans les membres, les tâches et les agents. */
    async function refreshIdentitiesEverywhere() {
      const confirmed = await window.TaskMDAUI.askConfirm(
        'Mettre à jour les noms et e-mails partout ?\n\nLes membres, les tâches et les agents reprendront les noms et e-mails actuels de chaque personne.',
        { confirmLabel: 'Mettre à jour' }
      );
      if (!confirmed) return;
      await runWithLoading(async () => {
        try {
          const stats = await hardSyncIdentitySnapshotsForAllUsers();
          await appendHardSyncGlobalAuditEntry({ status: 'success', stats });
          await refreshKnownUsersCache();
          showToast(`Mise à jour terminée : ${formatHardSyncGlobalAuditStats(stats)}`);
        } catch (error) {
          console.error('Global hard sync failed:', error);
          await appendHardSyncGlobalAuditEntry({ status: 'failed', errorMessage: String(error?.message || error) });
          showToast('La mise à jour n’a pas pu se terminer');
        }
      });
    }

    async function showIdentityRefreshHistory() {
      const lines = (await getHardSyncGlobalAuditEntries()).slice(0, 8).map((entry) => {
        const when = new Date(entry.createdAt).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
        const result = entry.status === 'success' ? formatHardSyncGlobalAuditStats(entry.stats) : `Échec : ${entry.errorMessage}`;
        return `${when}, par ${entry.adminName || fallbackDirectoryName(entry.adminUserId)}\n${result}`;
      });
      void window.TaskMDAUI.tell('Mises à jour des noms et e-mails', lines.join('\n\n'));
    }

    async function saveUserProfile({ name, email, job, photo }) {
      if (email && !isValidEmailAddress(email)) {
        showToast('Cette adresse e-mail n’est pas valable');
        return false;
      }
      const changes = Object.entries({ name, email, workflowAgentRole: job, avatarDataUrl: photo }).filter(([, value]) => value !== undefined);
      Object.assign(currentUser, Object.fromEntries(changes));
      await putEncrypted('users', currentUser, 'userId');
      await upsertDirectoryUser({
        userId: currentUser.userId,
        name: currentUser.name,
        email: currentUser.email || '',
        source: 'user_rename',
        lastSeenAt: Date.now()
      });
      await refreshKnownUsersCache();
      await saveEncryptedConfig();
      if (photo === undefined) {
        await upsertWorkflowAgentFromCurrentUserProfile();
        await hardSyncIdentitySnapshotsForUser(currentUser.userId, currentUser.name, currentUser.email || '');
      }
      updateUserInfo();
      return true;
    }

    async function changePassword() {
      const answer = await window.TaskMDAUI.ask({
        title: 'Changer de mot de passe',
        text: 'Une nouvelle clé de récupération vous sera donnée ensuite : l’ancienne ne fonctionnera plus.',
        fields: [
          { name: 'current', label: 'Mot de passe actuel', type: 'password', required: true },
          { name: 'password', label: 'Nouveau mot de passe (8 caractères au moins)', type: 'password', required: true },
          { name: 'confirmation', label: 'Nouveau mot de passe, une seconde fois', type: 'password', required: true }
        ],
        validate: ({ password, confirmation }) => {
          if (password.length < 8) return 'Le nouveau mot de passe doit contenir au moins 8 caractères.';
          return password === confirmation ? '' : 'Les deux nouveaux mots de passe ne sont pas identiques.';
        },
        confirmLabel: 'Changer'
      });
      if (!answer) return;
      await runWithLoading(async () => {
        if (!await window.TaskMDACrypto.verifyPassword(answer.current)) {
          showToast('Le mot de passe actuel n’est pas le bon');
          return;
        }
        const snapshot = await buildUserDataSnapshot(1);
        const { recoveryCode } = await window.TaskMDACrypto.rotatePassword(answer.password);
        await restoreUserDataSnapshot(snapshot);
        await saveEncryptedConfig();
        showRecoveryKeyInstructions(recoveryCode, 'Mot de passe changé : nouvelle clé de récupération');
      });
    }

    async function renewRecoveryKey() {
      if (window.TaskMDACrypto.hasRecoveryKey() && !await window.TaskMDAUI.askConfirm(
        'Créer une nouvelle clé de récupération ?\n\nL’ancienne ne fonctionnera plus.', { confirmLabel: 'Créer' }
      )) return;
      showRecoveryKeyInstructions(await window.TaskMDACrypto.setupRecoveryForCurrentKey(), 'Nouvelle clé de récupération');
    }

    async function importBackupFromSettings(file) {
      const confirmed = await window.TaskMDAUI.askConfirm(
        'Restaurer cette sauvegarde ?\n\nElle remplacera les données actuelles de ce poste.', { confirmLabel: 'Restaurer', danger: true }
      );
      if (confirmed) await runWithLoading(() => restoreBackupFile(file));
    }

    document.getElementById('btn-edit-user-name').addEventListener('click', () => { void openSettingsPage('profil'); });

    // Task modal
    initQuickEntryBars();
    myDay.bindDom();
    home.bindDom();
    document.getElementById('btn-add-task').addEventListener('click', () => composeTask({}, currentProjectId));

    document.getElementById('btn-project-docs-trash').addEventListener('click', () => documentTrash.open(currentProjectId));

    document.getElementById('global-import-tasks-file')?.addEventListener('change', async (e) => {
      const file = e.target?.files?.[0];
      if (!file) return;

      try {
        const content = await file.text();
        const data = JSON.parse(content);
        await importTasksFromJSON(data);
        e.target.value = ''; // Reset input
      } catch (error) {
        showToast(`❌ Erreur d'import: ${error.message}`);
        e.target.value = '';
      }
    });

    function buildTaskImportFingerprint(task) {
      const title = normalizeCatalogKey(task?.title || '');
      const dueDate = String(task?.dueDate || '').trim();
      const assignee = normalizeCatalogKey(task?.assignee || '');
      const theme = normalizeCatalogKey(task?.theme || '');
      return [title, dueDate, assignee, theme].filter(Boolean).join('|');
    }

    function mergeImportedTask(existingTask, incomingTask) {
      const existing = existingTask && typeof existingTask === 'object' ? existingTask : {};
      const incoming = incomingTask && typeof incomingTask === 'object' ? incomingTask : {};
      const merged = {
        ...existing,
        ...incoming,
        id: String(existing.id || incoming.id || '').trim(),
        createdAt: Number(existing.createdAt || incoming.createdAt || Date.now()),
        updatedAt: Date.now(),
        sharingMode: String(existing.sharingMode || incoming.sharingMode || 'private'),
        metadata: {
          ...(existing.metadata && typeof existing.metadata === 'object' ? existing.metadata : {}),
          ...(incoming.metadata && typeof incoming.metadata === 'object' ? incoming.metadata : {})
        }
      };
      const existingComparable = JSON.stringify({
        ...existing,
        updatedAt: 0
      });
      const mergedComparable = JSON.stringify({
        ...merged,
        updatedAt: 0
      });
      return {
        task: merged,
        changed: existingComparable !== mergedComparable
      };
    }

    function buildExistingGlobalTaskImportIndexes(tasks) {
      const byId = new Map();
      const byCustomRef = new Map();
      const bySourceTaskId = new Map();
      const byFingerprint = new Map();
      (Array.isArray(tasks) ? tasks : []).forEach((task) => {
        if (!task || typeof task !== 'object') return;
        const id = String(task.id || '').trim();
        if (id) byId.set(id, task);
        const metadata = task.metadata && typeof task.metadata === 'object' ? task.metadata : {};
        const customRef = normalizeCatalogKey(metadata.customRef || '');
        if (customRef) byCustomRef.set(customRef, task);
        const sourceTaskId = String(metadata.sourceTaskId || '').trim();
        if (sourceTaskId) bySourceTaskId.set(sourceTaskId, task);
        const fingerprint = buildTaskImportFingerprint(task);
        if (fingerprint && !byFingerprint.has(fingerprint)) {
          byFingerprint.set(fingerprint, task);
        }
      });
      return { byId, byCustomRef, bySourceTaskId, byFingerprint };
    }

    function resolveExistingGlobalTaskForImport(incomingTask, indexes) {
      const id = String(incomingTask?.id || '').trim();
      if (id && indexes.byId.has(id)) return indexes.byId.get(id);
      const metadata = incomingTask?.metadata && typeof incomingTask.metadata === 'object' ? incomingTask.metadata : {};
      const customRef = normalizeCatalogKey(metadata.customRef || '');
      if (customRef && indexes.byCustomRef.has(customRef)) return indexes.byCustomRef.get(customRef);
      const sourceTaskId = String(metadata.sourceTaskId || '').trim();
      if (sourceTaskId && indexes.bySourceTaskId.has(sourceTaskId)) return indexes.bySourceTaskId.get(sourceTaskId);
      const fingerprint = buildTaskImportFingerprint(incomingTask);
      if (fingerprint && indexes.byFingerprint.has(fingerprint)) return indexes.byFingerprint.get(fingerprint);
      return null;
    }

    function upsertGlobalTaskImportIndexes(task, indexes) {
      if (!task || typeof task !== 'object') return;
      const id = String(task.id || '').trim();
      if (id) indexes.byId.set(id, task);
      const metadata = task.metadata && typeof task.metadata === 'object' ? task.metadata : {};
      const customRef = normalizeCatalogKey(metadata.customRef || '');
      if (customRef) indexes.byCustomRef.set(customRef, task);
      const sourceTaskId = String(metadata.sourceTaskId || '').trim();
      if (sourceTaskId) indexes.bySourceTaskId.set(sourceTaskId, task);
      const fingerprint = buildTaskImportFingerprint(task);
      if (fingerprint) indexes.byFingerprint.set(fingerprint, task);
    }

    function showTaskImportDetailedLog(entries = {}) {
      const updated = Array.isArray(entries.updated) ? entries.updated : [];
      const imported = Array.isArray(entries.imported) ? entries.imported : [];
      if (updated.length === 0 && imported.length === 0) return;

      const maxLines = 12;
      const lines = [];
      if (updated.length > 0) {
        lines.push('Mises à jour:');
        updated.slice(0, maxLines).forEach((item, index) => {
          const before = String(item?.statusBefore || '').trim() || '-';
          const after = String(item?.statusAfter || '').trim() || '-';
          const title = String(item?.title || 'Tâche sans titre').trim();
          lines.push(`${index + 1}. ${title} [${before} -> ${after}]`);
        });
        if (updated.length > maxLines) {
          lines.push(`... +${updated.length - maxLines} autre(s) mise(s) à jour`);
        }
      }
      if (imported.length > 0) {
        lines.push('');
        lines.push('Nouvelles tâches:');
        imported.slice(0, maxLines).forEach((item, index) => {
          const status = String(item?.status || '').trim() || '-';
          const title = String(item?.title || 'Tâche sans titre').trim();
          lines.push(`${index + 1}. ${title} [${status}]`);
        });
        if (imported.length > maxLines) {
          lines.push(`... +${imported.length - maxLines} autre(s) importée(s)`);
        }
      }

      console.group('Import tâches - détail');
      if (updated.length > 0) console.table(updated);
      if (imported.length > 0) console.table(imported);
      console.groupEnd();

      void window.TaskMDAUI.tell('Import de tâches', lines.join('\n'));
    }

    async function importTasksFromJSON(data) {
      if (!data) {
        throw new Error('Fichier JSON vide ou invalide');
      }

      const tasks = Array.isArray(data) ? data : (data.tasks || []);
      if (tasks.length === 0) {
        showToast('⚠️ Aucune tâche à importer');
        return;
      }

      const existingTasks = await getAllDecrypted('globalTasks', 'id');
      const indexes = buildExistingGlobalTaskImportIndexes(existingTasks);

      let imported = 0;
      let updated = 0;
      let skipped = 0;
      const updatedEntries = [];
      const importedEntries = [];

      for (const taskData of tasks) {
        try {
          // 'en-cours' existe dans les deux formats : seul, il ne suffit pas à reconnaître une variante.
          const isVariantFormat = taskData.requester || taskData.type || taskData.customRef
            || taskData.deadline || taskData.comment || taskData.recurrence
            || ['en-attente', 'realise'].includes(taskData.status);

          const incomingTask = isVariantFormat
            ? convertVariantTaskToNexus(taskData)
            : normalizeNexusTask(taskData);

          const existing = resolveExistingGlobalTaskForImport(incomingTask, indexes);
          if (existing) {
            const merged = mergeImportedTask(existing, incomingTask);
            if (!merged.changed) {
              skipped++;
              continue;
            }
            await nexusApi.tasks.saveStandaloneRecord(merged.task);
            upsertGlobalTaskImportIndexes(merged.task, indexes);
            updated++;
            updatedEntries.push({
              title: merged.task.title || 'Tâche sans titre',
              statusBefore: existing.status || '',
              statusAfter: merged.task.status || '',
              dueDateBefore: existing.dueDate || '',
              dueDateAfter: merged.task.dueDate || ''
            });
          } else {
            await nexusApi.tasks.saveStandaloneRecord(incomingTask);
            upsertGlobalTaskImportIndexes(incomingTask, indexes);
            imported++;
            importedEntries.push({
              title: incomingTask.title || 'Tâche sans titre',
              status: incomingTask.status || '',
              dueDate: incomingTask.dueDate || ''
            });
          }
        } catch (error) {
          console.error('Error importing task:', error, taskData);
          skipped++;
        }
      }

      if (imported > 0 || updated > 0) {
        await renderGlobalTasks();
        await refreshHome();
      }

      const parts = [`${imported} importée(s)`, `${updated} mise(s) à jour`];
      if (skipped > 0) parts.push(`${skipped} ignorée(s)`);
      showToast(`✅ Import terminé: ${parts.join(', ')}`);
      showTaskImportDetailedLog({
        updated: updatedEntries,
        imported: importedEntries
      });
    }

    function convertVariantTaskToNexus(variantTask) {
      // Map project_manager_variant format to Nexus MDA format
      const status = normalizeTaskStatusValue(variantTask.status);

      const urgencyMap = {
        'low': 'low',
        'medium': 'medium',
        'high': 'high'
      };

      // Extract plain text from HTML comment
      let description = '';
      if (variantTask.comment) {
        const tempDiv = coreUtils.parseHtmlInert(variantTask.comment);
        description = tempDiv.textContent || tempDiv.innerText || '';
      }

      // Convert recurrence format if present
      let recurring = null;
      if (variantTask.recurrence) {
        recurring = {
          type: variantTask.recurrence.type, // weekly, monthly, yearly
          interval: variantTask.recurrence.interval || 1,
          days: variantTask.recurrence.days || [],
          endType: variantTask.recurrence.endDate ? 'date' : 'never',
          endDate: variantTask.recurrence.endDate || null
        };
      }

      const sourceTaskId = String(variantTask.id || '').trim();
      const customRef = String(variantTask.customRef || '').trim();
      const stableId = customRef
        ? `variant-ref:${normalizeCatalogKey(customRef)}`
        : (sourceTaskId ? `variant-id:${sourceTaskId}` : uuidv4());

      const nexusTask = {
        id: stableId,
        title: variantTask.title || 'Tâche importée',
        assignee: variantTask.requester || '',
        assigneeUserId: null,
        assignees: variantTask.requester ? [{ userId: null, name: variantTask.requester, email: '' }] : [],
        description: description,
        descriptionHtml: variantTask.comment || '',
        requestDate: null,
        dueDate: variantTask.deadline || null,
        deadlineMode: 'date',
        deadlineDate: normalizeCalendarYmd(variantTask.deadline || '') || null,
        deadlineMonth: null,
        deadlineYear: null,
        deadlineStart: null,
        deadlineEnd: null,
        status,
        urgency: urgencyMap[variantTask.urgency] || 'medium',
        subtasks: [],
        attachments: variantTask.attachments || [],
        theme: variantTask.type || 'Importé',
        groupId: null,
        groupName: null,
        featureId: null,
        sharingMode: 'private',
        recurring: recurring,
        createdAt: Number(variantTask.id) > 0 ? Number(variantTask.id) : Date.now(),
        updatedAt: Date.now(),
        archivedAt: variantTask.archivedAt || (status === 'termine' ? Date.now() : null)
      };

      nexusTask.metadata = {
        importSource: 'project_manager_variant',
        customRef: customRef || '',
        sourceTaskId
      };

      return nexusTask;
    }

    function normalizeNexusTask(taskData) {
      const normalizedDeadline = normalizeTaskOrProjectDeadline(taskData, taskData?.dueDate || '');
      // Ensure required fields are present
      return {
        id: taskData.id || uuidv4(),
        title: taskData.title || 'Tâche importée',
        assignee: taskData.assignee || '',
        assigneeUserId: taskData.assigneeUserId || null,
        assignees: taskData.assignees || [],
        description: taskData.description || '',
        descriptionHtml: taskData.descriptionHtml || '',
        requestDate: taskData.requestDate || null,
        dueDate: normalizedDeadline.dueDate || null,
        deadlineMode: normalizedDeadline.mode,
        deadlineDate: normalizedDeadline.date || null,
        deadlineMonth: normalizedDeadline.month || null,
        deadlineYear: normalizedDeadline.year || null,
        deadlineStart: normalizedDeadline.start || null,
        deadlineEnd: normalizedDeadline.end || null,
        status: normalizeTaskStatusValue(taskData.status),
        urgency: taskData.urgency || 'medium',
        thirdParty: taskData.thirdParty === true,
        thirdPartyName: taskData.thirdParty === true ? (String(taskData.thirdPartyName || '').trim() || null) : null,
        softwareName: String(taskData.softwareName || '').trim() || null,
        subtasks: taskData.subtasks || [],
        attachments: taskData.attachments || [],
        theme: taskData.theme || 'Général',
        groupId: taskData.groupId || null,
        groupName: taskData.groupName || null,
        featureId: taskData.featureId || null,
        sharingMode: taskData.sharingMode || 'private',
        recurring: taskData.recurring || null,
        createdAt: taskData.createdAt || Date.now(),
        updatedAt: taskData.updatedAt || Date.now(),
        archivedAt: taskData.archivedAt || null,
        metadata: taskData.metadata && typeof taskData.metadata === 'object' ? taskData.metadata : {}
      };
    }

    // Send message
    document.getElementById('btn-send-message').addEventListener('click', async () => {
      await sendMessage();
    });
    document.getElementById('btn-delete-project-conversation')?.addEventListener('click', async () => {
      await deleteProjectConversation();
    });
    document.getElementById('task-sheet-title').addEventListener('contextmenu', (event) => {
      const selectedText = getSelectedTextFromTaskTitleInput();
      if (!selectedText) {
        hideTaskTitleContextMenu();
        return;
      }
      event.preventDefault();
      const menu = ensureTaskTitleContextMenu();
      menu.setAttribute('data-selected-text', selectedText);
      menu.classList.remove('hidden');
      const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 0;
      const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 0;
      const desiredLeft = Number(event.clientX || 0) + 8;
      const desiredTop = Number(event.clientY || 0) + 8;
      const menuRect = menu.getBoundingClientRect();
      const left = Math.max(8, Math.min(desiredLeft, Math.max(8, viewportWidth - menuRect.width - 8)));
      const top = Math.max(8, Math.min(desiredTop, Math.max(8, viewportHeight - menuRect.height - 8)));
      menu.style.left = `${left}px`;
      menu.style.top = `${top}px`;
    });
    document.addEventListener('click', (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target && target.closest('#task-title-context-menu')) return;
      hideTaskTitleContextMenu();
    });
    document.addEventListener('scroll', hideTaskTitleContextMenu, true);
    document.addEventListener('keydown', (event) => {
      if (String(event.key || '').toLowerCase() === 'escape') {
        hideTaskTitleContextMenu();
      }
    });

    document.getElementById('message-input').addEventListener('keydown', async (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        await sendMessage();
      }
    });
    {
      const projectComposerInput = document.getElementById('message-input');
      if (projectComposerInput) {
        setDiscussionInputPlaceholder(projectComposerInput, "Écrire un message à l'équipe...");
      }
    }

    document.addEventListener('keydown', async (e) => {
      const key = String(e.key || '').toLowerCase();
      if (!(e.ctrlKey || e.metaKey) || key !== 'k') return;
      // Dans un éditeur de texte riche, Ctrl + K insère un lien.
      if (e.target instanceof HTMLElement && e.target.closest('[contenteditable="true"], .ql-editor')) return;
      e.preventDefault();
      if (!window.TaskMDACrypto?.isUnlocked?.() || document.querySelector('dialog[open]')) return;
      commandPalette.open();
    });

    // Close modals on escape key
    document.addEventListener('keydown', async (e) => {
      if (e.key === 'Escape') {
        // Une fenêtre ouverte par-dessus la fiche se ferme seule.
        if (!document.querySelector('dialog[open]')) {
          taskSheetRuntime.escape();
          projectSheetRuntime.escape();
          void itemsRuntime.sheet.close();
          feedRuntime.sheet.escape();
          void workflowRuntime?.sheet.close();
          void sideSheet.close();
        }
        toggleNotificationsPanel(false);
        toggleEmojiPicker(false);
        shellUiRuntime?.closeMobileSidebar?.();
      }
    });

    // Project views
    ensureActionButtonsObserver();
    messageReactionsOutsideRuntime?.bindDom();
    globalEmailRuntime?.bindDom();

    document.addEventListener('click', (event) => {
      const btn = event?.target instanceof Element
        ? event.target.closest('[data-storage-attachment-open="1"]')
        : null;
      if (!btn) return;
      event.preventDefault();
      const storagePath = String(btn.getAttribute('data-storage-path') || '').trim();
      const fileName = String(btn.getAttribute('data-storage-name') || '').trim() || 'fichier';
      const mimeType = String(btn.getAttribute('data-storage-type') || 'application/octet-stream').trim() || 'application/octet-stream';
      void openStoredAttachmentFromPath(storagePath, fileName, mimeType);
    });

    updateProjectReplyComposerUi();
    initProjectDescriptionEditors();
    initProjectArchives();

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

    let taskTitleContextMenuEl = null;

    function hideTaskTitleContextMenu() {
      if (!taskTitleContextMenuEl) return;
      taskTitleContextMenuEl.classList.add('hidden');
      taskTitleContextMenuEl.removeAttribute('data-selected-text');
    }

    function getSelectedTextFromTaskTitleInput() {
      const input = document.getElementById('task-sheet-title');
      const start = Number.isFinite(input.selectionStart) ? Number(input.selectionStart) : 0;
      const end = Number.isFinite(input.selectionEnd) ? Number(input.selectionEnd) : 0;
      if (end <= start) return '';
      return String(input.value || '').slice(start, end).trim();
    }

    function appendTextToTaskDescriptionEditor(textValue) {
      const text = String(textValue || '').trim();
      if (!text) return false;
      const quill = projectDescriptionQuillEditors.get('task-description-editor');
      if (quill) {
        const currentPlain = String(quill.getText() || '').trim();
        const insertAt = Math.max(0, quill.getLength() - 1);
        const prefix = currentPlain ? '\n' : '';
        quill.insertText(insertAt, `${prefix}${text}`, 'user');
        quill.setSelection(insertAt + prefix.length + text.length, 0, 'user');
        return true;
      }
      const editor = document.getElementById('task-description-editor');
      if (editor) {
        const existing = String(editor.textContent || '').trim();
        const separator = existing ? '\n' : '';
        editor.textContent = `${existing}${separator}${text}`;
        return true;
      }
      const fallback = document.getElementById('task-description');
      if (fallback instanceof HTMLTextAreaElement) {
        const existing = String(fallback.value || '').trim();
        const separator = existing ? '\n' : '';
        fallback.value = `${existing}${separator}${text}`;
        return true;
      }
      return false;
    }

    function ensureTaskTitleContextMenu() {
      if (taskTitleContextMenuEl) return taskTitleContextMenuEl;
      const menu = document.createElement('div');
      menu.id = 'task-title-context-menu';
      menu.className = 'task-title-context-menu hidden';
      menu.innerHTML = `
        <button type="button" data-task-title-action="copy-clipboard">Copier le texte</button>
        <button type="button" data-task-title-action="copy-description">Copier dans la description</button>
      `;
      document.body.appendChild(menu);
      menu.addEventListener('click', async (event) => {
        const btn = event.target instanceof Element ? event.target.closest('button[data-task-title-action]') : null;
        if (!(btn instanceof HTMLButtonElement)) return;
        const action = String(btn.getAttribute('data-task-title-action') || '').trim();
        const selectedText = String(menu.getAttribute('data-selected-text') || '').trim();
        if (!selectedText) {
          hideTaskTitleContextMenu();
          return;
        }
        if (action === 'copy-clipboard') {
          const ok = await copyTextToClipboard(selectedText);
          showToast(ok ? 'Texte copié dans le presse-papiers' : 'Copie impossible');
        } else if (action === 'copy-description') {
          const inserted = await taskSheetRuntime.appendText(selectedText);
          showToast(inserted ? 'Texte ajouté à la description' : 'Description indisponible');
        }
        hideTaskTitleContextMenu();
      });
      taskTitleContextMenuEl = menu;
      return menu;
    }

    function openMessageImagePreview(src, altText = '') {
      void itemsRuntime.openFile({ name: altText || 'Image', type: src.match(/^data:([^;,]+)/)?.[1] || 'image/png', data: src });
    }

    function insertHtmlAtCursor(editable, html) {
      if (!editable || !editable.isContentEditable) return;
      editable.focus();
      const selection = window.getSelection();
      if (!selection) return;
      let range = null;
      if (selection.rangeCount > 0) {
        range = selection.getRangeAt(0);
      } else {
        range = document.createRange();
        range.selectNodeContents(editable);
        range.collapse(false);
      }
      range.deleteContents();
      const template = document.createElement('template');
      template.innerHTML = String(html || '');
      const fragment = template.content;
      const last = fragment.lastChild;
      range.insertNode(fragment);
      if (last) {
        range.setStartAfter(last);
        range.setEndAfter(last);
        selection.removeAllRanges();
        selection.addRange(range);
      }
      editable.dispatchEvent(new Event('input', { bubbles: true }));
    }

    // Project editor / Quill module moved to taskmda-editor.js
    function renderEmojiPicker() {
      const panel = document.getElementById('emoji-picker-panel');
      if (!panel || panel.dataset.ready === '1') return;
      panel.innerHTML = extendedEmojiPalette
        .map((emoji) => `<button type="button" class="emoji-picker-btn" data-emoji="${emoji}" aria-label="Insérer ${emoji}">${emoji}</button>`)
        .join('');
      panel.dataset.ready = '1';
    }

    function toggleEmojiPicker(forceOpen) {
      const panel = document.getElementById('emoji-picker-panel');
      const toggle = document.getElementById('btn-toggle-emoji-picker');
      if (!panel) return;
      const nextOpen = typeof forceOpen === 'boolean' ? forceOpen : !emojiPickerOpen;
      emojiPickerOpen = nextOpen;
      panel.classList.toggle('hidden', !nextOpen);
      if (toggle) {
        toggle.classList.toggle('bg-primary', nextOpen);
        toggle.classList.toggle('text-white', nextOpen);
        toggle.classList.toggle('bg-slate-100', !nextOpen);
        toggle.classList.toggle('text-slate-700', !nextOpen);
      }
      if (nextOpen) {
        renderEmojiPicker();
        const discussionMain = panel.closest('.discussion-main');
        if (discussionMain) {
          setTimeout(() => {
            discussionMain.scrollTop = discussionMain.scrollHeight;
          }, 50);
        }
      }
    }

    function toggleProjectMessageFilesPanel(forceOpen) {
      const panel = document.getElementById('message-files-panel');
      const toggle = document.getElementById('btn-toggle-message-files');
      if (!panel) return;
      const nextOpen = typeof forceOpen === 'boolean' ? forceOpen : !projectMessageFilesPanelOpen;
      projectMessageFilesPanelOpen = nextOpen;
      panel.classList.toggle('hidden', !nextOpen);
      if (toggle) {
        toggle.classList.toggle('bg-primary', nextOpen);
        toggle.classList.toggle('text-white', nextOpen);
        toggle.classList.toggle('bg-slate-100', !nextOpen);
        toggle.classList.toggle('text-slate-700', !nextOpen);
      }
      if (nextOpen) {
        const discussionMain = panel.closest('.discussion-main');
        if (discussionMain) {
          setTimeout(() => {
            discussionMain.scrollTop = discussionMain.scrollHeight;
          }, 50);
        }
      }
    }

    async function sendMessage() {
      if (!currentProjectId) return;
      const state = await getProjectState(currentProjectId);
      if (!state?.project || !canSendProjectMessage(state)) {
        showToast('Action non autorisée');
        return;
      }

      const input = document.getElementById('message-input');
      const filesInput = document.getElementById('message-files');
      const filesList = document.getElementById('message-files-list');
      const content = applyProfanityFilterToText(getDiscussionInputPlainText(input));
      const contentHtml = getDiscussionInputHtml(input);
      const replyTo = getProjectReplyPayload();
      messageRenderedDraftHtml = renderSafeMarkdown(content);
      let attachments = [];

      try {
        attachments = await runWithLoading(async () => readMessageFiles());
      } catch (error) {
        showToast(`❌ ${error.message}`);
        return;
      }

      if (!content && !contentHtml && attachments.length === 0) return;

      const sent = await nexusApi.messages.send({ content, contentHtml, attachments, replyTo }, { projectId: currentProjectId });
      if (!sent.ok) return;
      addNotification('Message', attachments.length > 0 ? 'Message envoyé avec pièces jointes' : 'Nouveau message envoyé', currentProjectId, {
        targetType: 'message',
        targetId: sent.message.messageId,
        targetView: 'chat',
        linkLabel: 'Ouvrir le message'
      });

      clearDiscussionInput(input);
      toggleEmojiPicker(false);
      toggleProjectMessageFilesPanel(false);
      if (filesInput) filesInput.value = '';
      if (filesList) filesList.textContent = 'Aucun fichier sélectionné';
      clearProjectMessageReply();
      messageRenderedDraftHtml = '';
      if (messageMarkdownDebounceTimer) {
        clearTimeout(messageMarkdownDebounceTimer);
        messageMarkdownDebounceTimer = null;
      }
      await refreshMessageViews(sent);
      const container = document.getElementById('messages-container');
      container.scrollTop = container.scrollHeight;
    }

    // ============================================================================
    // STARTUP
    // ============================================================================

    // Changement de clé maître hors profil (récupération par clé, migration au déverrouillage) :
    // même séquence que le changement de mot de passe, sinon les lignes IndexedDB deviennent illisibles.
    window.TaskMDACrypto?.setKeyChangeHandler?.(async (applyKeyChange) => {
      await initDatabase();
      const snapshot = await buildUserDataSnapshot(1);
      const result = await applyKeyChange();
      await restoreUserDataSnapshot(snapshot);
      return result;
    });

    function startApp() {
      return appInitRuntime?.startApp
        ? appInitRuntime.startApp()
        : console.error('TaskMDAAppInit module not available');
    }

    // Démarrer l'application
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => {
        initEditorCodeTheme();
        startApp();
      });
    } else {
      initEditorCodeTheme();
      startApp();
    }

    debugLog('NEXUS MDA loaded');

