// ============================================================================
// TASKMDA FILE WATCHER - Surveillance de fichiers avec polling
// ============================================================================
// Module autonome pour observer les modifications de fichiers dans des dossiers
// Utilise File System Access API + polling (pas de watch natif en navigateur)
// ============================================================================

(function(window) {
  'use strict';

  // Configuration par defaut
  const DEFAULT_POLL_INTERVAL = 60000; // 1 minute
  const MIN_POLL_INTERVAL = 30000; // 30 secondes minimum
  const MAX_POLL_INTERVAL = 3600000; // 1 heure maximum

  // Patterns de fichiers supportes par categorie
  const FILE_PATTERNS = {
    excel: ['*.xlsx', '*.xls', '*.xlsm', '*.xlsb'],
    word: ['*.docx', '*.doc', '*.docm'],
    pdf: ['*.pdf'],
    csv: ['*.csv'],
    text: ['*.txt', '*.md'],
    image: ['*.png', '*.jpg', '*.jpeg', '*.gif', '*.svg'],
    all: ['*.*']
  };

  // etat global
  let pollTimers = new Map(); // watcherId -> intervalId
  let isPollingActive = false;

  function debugLog(...args) {
    if (localStorage.getItem('taskmda_debug') === '1') {
      console.log('[FileWatcher]', ...args);
    }
  }

  // ============================================================================
  // UTILITAIRES
  // ============================================================================

  /**
   * Convertit un pattern en regex (simple wildcard)
   * Ex: "*.xlsx" -> /^.*\.xlsx$/i
   */
  function patternToRegex(pattern) {
    const escaped = pattern
      .replace(/\./g, '\\.')
      .replace(/\*/g, '.*')
      .replace(/\?/g, '.');
    return new RegExp(`^${escaped}$`, 'i');
  }

  /**
   * Verifie si un nom de fichier correspond aux patterns
   */
  function matchesPatterns(fileName, patterns) {
    if (!patterns || patterns.length === 0) return true;
    return patterns.some(pattern => {
      const regex = patternToRegex(pattern);
      return regex.test(fileName);
    });
  }

  /**
   * Calcule un hash simple base sur lastModified + size
   * (suffisant pour detecter les modifications)
   */
  function computeFileHash(lastModified, size) {
    return `${lastModified}-${size}`;
  }

  /**
   * Fichiers d'un dossier (et de ses sous-dossiers si `recursive`), et chemins qui n'ont pas pu être lus : un fichier
   * illisible n'est pas un fichier supprimé. Un dossier injoignable est une erreur.
   */
  async function scanDirectory(dirHandle, recursive = false, basePath = '') {
    const files = [];
    const unreadable = [];

    for await (const entry of dirHandle.values()) {
      const path = basePath ? `${basePath}/${entry.name}` : entry.name;
      try {
        if (entry.kind === 'file') {
          const { lastModified, size } = await entry.getFile();
          files.push({ path, name: entry.name, lastModified, size });
        } else if (recursive) {
          const found = await scanDirectory(entry, true, path);
          files.push(...found.files);
          unreadable.push(...found.unreadable);
        }
      } catch (error) {
        console.warn(`Cannot read ${path}:`, error);
        unreadable.push(path);
      }
    }

    return { files, unreadable };
  }

  // ============================================================================
  // GESTION DES SNAPSHOTS
  // ============================================================================

  /**
   * Charge les snapshots d'un observateur
   */
  async function loadSnapshots(watcherId) {
    const db = await getDatabase();
    const tx = db.transaction('fileWatcherSnapshots', 'readonly');
    const store = tx.objectStore('fileWatcherSnapshots');
    const index = store.index('watcherId');
    const snapshots = await index.getAll(watcherId);

    // Convertir en Map pour acces rapide
    const snapshotMap = new Map();
    snapshots.forEach(snap => {
      snapshotMap.set(snap.filePath, snap);
    });

    return snapshotMap;
  }

  /**
   * Met a jour ou cree un snapshot
   */
  async function updateSnapshot(watcherId, fileData) {
    const db = await getDatabase();
    const snapshot = {
      id: `${watcherId}:${fileData.path}`,
      watcherId,
      filePath: fileData.path,
      fileName: fileData.name,
      lastModified: fileData.lastModified,
      size: fileData.size,
      hash: computeFileHash(fileData.lastModified, fileData.size),
      status: 'active',
      lastCheckedAt: Date.now()
    };

    await db.put('fileWatcherSnapshots', snapshot);
    return snapshot;
  }

  /**
   * Marque les snapshots comme supprimes
   */
  async function markSnapshotsAsDeleted(watcherId, pathsToDelete) {
    if (pathsToDelete.length === 0) return;

    const db = await getDatabase();
    const tx = db.transaction('fileWatcherSnapshots', 'readwrite');
    const store = tx.objectStore('fileWatcherSnapshots');

    for (const path of pathsToDelete) {
      const id = `${watcherId}:${path}`;
      const snapshot = await store.get(id);
      if (snapshot) {
        snapshot.status = 'deleted';
        snapshot.lastCheckedAt = Date.now();
        await store.put(snapshot);
      }
    }

    await tx.done;
  }

  /** Oublie les fichiers connus d'un observateur. */
  async function clearSnapshots(watcherId) {
    const db = await getDatabase();
    const tx = db.transaction('fileWatcherSnapshots', 'readwrite');
    for (const key of await tx.store.index('watcherId').getAllKeys(watcherId)) await tx.store.delete(key);
    await tx.done;
  }

  // ============================================================================
  // DETECTION DES CHANGEMENTS
  // ============================================================================

  /**
   * Compare les fichiers actuels avec les snapshots et detecte les changements
   */
  async function detectChanges(watcherId, currentFiles, snapshots, unreadable) {
    const events = [];
    const now = Date.now();
    const currentPaths = new Set();

    // Verifier les fichiers actuels (nouveaux ou modifies)
    for (const fileData of currentFiles) {
      currentPaths.add(fileData.path);
      const snapshot = snapshots.get(fileData.path);
      const currentHash = computeFileHash(fileData.lastModified, fileData.size);

      if (!snapshot) {
        // Nouveau fichier
        events.push({
          id: uuidv4(),
          watcherId,
          filePath: fileData.path,
          fileName: fileData.name,
          eventType: 'created',
          detectedAt: now,
          notified: false,
          newSize: fileData.size,
          newModified: fileData.lastModified
        });
      } else if (snapshot.hash !== currentHash) {
        // Fichier modifie
        events.push({
          id: uuidv4(),
          watcherId,
          filePath: fileData.path,
          fileName: fileData.name,
          eventType: 'modified',
          detectedAt: now,
          notified: false,
          oldSize: snapshot.size,
          newSize: fileData.size,
          oldModified: snapshot.lastModified,
          newModified: fileData.lastModified
        });
      }
    }

    // Verifier les fichiers supprimes
    const isUnreadable = (path) => unreadable.some((item) => path === item || path.startsWith(`${item}/`));
    for (const [path, snapshot] of snapshots.entries()) {
      if (snapshot.status === 'active' && !currentPaths.has(path) && !isUnreadable(path)) {
        events.push({
          id: uuidv4(),
          watcherId,
          filePath: path,
          fileName: snapshot.fileName,
          eventType: 'deleted',
          detectedAt: now,
          notified: false,
          oldSize: snapshot.size,
          oldModified: snapshot.lastModified
        });
      }
    }

    return events;
  }

  /**
   * Enregistre les evenements detectes
   */
  async function saveEvents(events) {
    if (events.length === 0) return;

    const db = await getDatabase();
    const tx = db.transaction('fileWatcherEvents', 'readwrite');
    const store = tx.objectStore('fileWatcherEvents');

    for (const event of events) {
      await store.add(event);
    }

    await tx.done;
  }

  // ============================================================================
  // NOTIFICATIONS
  // ============================================================================

  /**
   * Libelle de date d'une alerte: date de modification du fichier sur le disque,
   * ou date de detection si elle est indisponible (fichier supprime).
   */
  function formatEventDateLabel(event) {
    const fileTs = Number(event?.newModified || 0);
    const ts = fileTs > 0 ? fileTs : Number(event?.detectedAt || 0) || Date.now();
    const d = new Date(ts);
    const day = d.toLocaleDateString('fr-FR');
    const time = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    return `${fileTs > 0 ? 'modifié' : 'détecté'} le ${day} à ${time}`;
  }

  /**
   * Cree une notification pour un evenement de fichier
   * Injecte dans le panneau Notifications (cloche) via le bridge CustomEvent
   */
  function createNotificationForEvent(watcher, event) {
    const labels = {
      created: 'Nouveau fichier détecté',
      modified: 'Fichier modifié',
      deleted: 'Fichier supprimé'
    };
    const icons = {
      created: '[Alerte]',
      modified: '[Alerte]',
      deleted: '[Alerte]'
    };

    const title = `${icons[event.eventType] || '[Alerte]'} ${labels[event.eventType] || 'Changement fichier'}`;
    const body = `${event.fileName} - ${formatEventDateLabel(event)} - Dossier surveillé : ${watcher.name}`;

    // Injection dans le panneau Notifications (cloche) via le bridge
    window.dispatchEvent(new CustomEvent('taskmda:inject-notification', {
      detail: {
        title,
        body,
        projectId: null,
        actorIcon: 'notifications',
        meta: {
          actorName: 'Surveillance fichiers',
          allowSelf: true,
          targetType: 'file-watcher',
          targetId: watcher.id,
          targetView: null,
          linkLabel: watcher.name,
          dedupeKey: `fw:${event.id}`
        }
      }
    }));

    // Marquer l'evenement comme notifie en DB
    (async () => {
      try {
        const db = await getDatabase();
        const storedEvent = await db.get('fileWatcherEvents', event.id);
        if (storedEvent) {
          storedEvent.notified = true;
          await db.put('fileWatcherEvents', storedEvent);
        }
      } catch (err) {
        console.warn('Error marking event as notified:', err);
      }
    })();
  }

  const unreachable = new Set();

  /** Dossier injoignable : dit une fois, jusqu'à son retour. */
  function reportUnreachable(watcher) {
    if (unreachable.has(watcher.id)) return;
    unreachable.add(watcher.id);
    window.dispatchEvent(new CustomEvent('taskmda:inject-notification', {
      detail: {
        title: 'Dossier surveillé injoignable',
        body: `« ${watcher.name} » ne répond pas. La surveillance reprendra à son retour.`,
        actorIcon: 'notifications',
        meta: { actorName: 'Surveillance fichiers', allowSelf: true, targetType: 'file-watcher', targetId: watcher.id, linkLabel: watcher.name, dedupeKey: `fw-unreachable:${watcher.id}` }
      }
    }));
  }

  /**
   * Affiche un toast visuel temps reel pour un evenement fichier
   */
  function showRealtimeToastForEvent(watcher, event) {
    const labels = {
      created: '[Nouveau fichier]',
      modified: '[Alerte] Fichier modifié',
      deleted: '[Alerte] Fichier supprimé'
    };
    const msg = `${labels[event.eventType] || 'Changement'} : ${event.fileName} (${formatEventDateLabel(event)})`;
    if (typeof showToast === 'function') {
      showToast(msg);
    }
  }

  // ============================================================================
  // CYCLE DE VERIFICATION (POLLING)
  // ============================================================================

  /**
   * Effectue une verification complete d'un observateur
   */
  async function checkWatcher(watcherId) {
    try {
      const db = await getDatabase();
      const watcher = await db.get('fileWatchers', watcherId);

      if (!watcher || !watcher.enabled) {
        debugLog(`Watcher ${watcherId} disabled or not found`);
        return;
      }

      // Verifier les permissions du dossier
      if (!watcher.folderHandle) {
        console.warn(`Watcher ${watcherId}: no folder handle`);
        return;
      }

      // Demander la permission si necessaire
      try {
        const permission = await watcher.folderHandle.queryPermission({ mode: 'read' });
        if (permission !== 'granted') {
          const newPermission = await watcher.folderHandle.requestPermission({ mode: 'read' });
          if (newPermission !== 'granted') {
            console.warn(`Watcher ${watcherId}: permission denied`);
            return;
          }
        }
      } catch (error) {
        console.error(`Watcher ${watcherId}: permission check failed:`, error);
        return;
      }

      debugLog(`Checking watcher: ${watcher.name}`);

      // Scanner le dossier
      let found;
      try {
        found = await scanDirectory(watcher.folderHandle, watcher.recursive || false);
      } catch (error) {
        console.warn(`Watcher ${watcherId}: folder unreachable:`, error);
        reportUnreachable(watcher);
        return;
      }
      unreachable.delete(watcherId);

      // Filtrer selon les patterns
      const patterns = watcher.patterns || ['*.*'];
      const filteredFiles = found.files.filter(f => matchesPatterns(f.name, patterns));

      debugLog(`Found ${filteredFiles.length} matching files`);

      // Charger les snapshots
      const snapshots = await loadSnapshots(watcherId);

      // Detecter les changements
      // Types, dossier ou sous-dossiers viennent de changer : les fichiers présents servent de nouveau départ, sans alerte.
      if (watcher.needsBaseline) await clearSnapshots(watcherId);
      const events = watcher.needsBaseline ? [] : await detectChanges(watcherId, filteredFiles, snapshots, found.unreadable);

      debugLog(`Detected ${events.length} changes`);

      // Sauvegarder les evenements
      if (events.length > 0) {
        await saveEvents(events);

        // Creer les notifications
        const shouldNotify = {
          created: watcher.notifyOnCreate !== false,
          modified: watcher.notifyOnModify !== false,
          deleted: watcher.notifyOnDelete !== false
        };

        for (const event of events) {
          if (shouldNotify[event.eventType]) {
            await createNotificationForEvent(watcher, event);

            // Notification navigateur temps reel
            if (watcher.realtimeNotify) {
              showRealtimeToastForEvent(watcher, event);
            }
          }
        }
      }

      // Mettre a jour les snapshots
      for (const fileData of filteredFiles) {
        await updateSnapshot(watcherId, fileData);
      }

      // Marquer les fichiers supprimes
      const deletedPaths = events
        .filter(e => e.eventType === 'deleted')
        .map(e => e.filePath);
      await markSnapshotsAsDeleted(watcherId, deletedPaths);

      // Mettre a jour la date de derniere verification et l'historique
      // La fiche a pu changer, ou être retirée, pendant la lecture du dossier : seule la date est écrite.
      const tx = db.transaction('fileWatchers', 'readwrite');
      const latest = await tx.store.get(watcherId);
      if (!latest) return;
      latest.lastCheckAt = Date.now();
      latest.checkHistory = [latest.lastCheckAt, ...(latest.checkHistory || [])].slice(0, 5); // Garder les 5 derniers
      if (latest.updatedAt === watcher.updatedAt) latest.needsBaseline = false;
      await tx.store.put(latest);

      // Notifier l'UI qu'un changement a eu lieu
      window.dispatchEvent(new CustomEvent('taskmda:file-watcher-updated', {
        detail: { watcherId: watcher.id }
      }));

    } catch (error) {
      console.error(`Error checking watcher ${watcherId}:`, error);
    }
  }

  /**
   * Demarre le polling pour un observateur
   */
  function startPolling(watcher) {
    if (!watcher.enabled) return;

    // Arreter le polling existant si present
    stopPolling(watcher.id);

    const interval = Math.max(
      MIN_POLL_INTERVAL,
      Math.min(MAX_POLL_INTERVAL, watcher.pollInterval || DEFAULT_POLL_INTERVAL)
    );

    debugLog(`Starting polling for watcher ${watcher.id} (interval: ${interval}ms)`);

    // Premiere verification immediate
    checkWatcher(watcher.id);

    // Puis polling regulier
    const timerId = setInterval(() => {
      checkWatcher(watcher.id);
    }, interval);

    pollTimers.set(watcher.id, timerId);
  }

  /**
   * Arrete le polling pour un observateur
   */
  function stopPolling(watcherId) {
    if (pollTimers.has(watcherId)) {
      clearInterval(pollTimers.get(watcherId));
      pollTimers.delete(watcherId);
      debugLog(`Stopped polling for watcher ${watcherId}`);
    }
  }

  /**
   * Demarre tous les observateurs actifs
   */
  async function startAllWatchers() {
    if (isPollingActive) return;

    // Verifier que la DB est disponible
    if (typeof getDatabase !== 'function') {
      debugLog('Database function not yet available, retrying in 2s...');
      setTimeout(() => startAllWatchers(), 2000);
      return;
    }

    try {
      const db = await getDatabase();

      // Verifier que le store existe
      if (!db.objectStoreNames.contains('fileWatchers')) {
        debugLog('fileWatchers store not yet available, retrying in 2s...');
        setTimeout(() => startAllWatchers(), 2000);
        return;
      }

      const tx = db.transaction('fileWatchers', 'readonly');
      const watchers = await tx.objectStore('fileWatchers').getAll();

      for (const watcher of watchers) {
        if (watcher.enabled) {
          startPolling(watcher);
        }
      }

      isPollingActive = true;
      debugLog(`Started ${pollTimers.size} file watchers`);
    } catch (error) {
      // Si la DB n'est pas encore initialisee, reessayer
      if (error.message && error.message.includes('not initialized')) {
        debugLog('Database not yet initialized, retrying in 2s...');
        setTimeout(() => startAllWatchers(), 2000);
      } else {
        console.error('Error starting file watchers:', error);
        // Reessayer apres 2s pour les autres erreurs aussi
        if (!isPollingActive) {
          setTimeout(() => startAllWatchers(), 2000);
        }
      }
    }
  }

  /**
   * Arrete tous les observateurs
   */
  function stopAllWatchers() {
    for (const watcherId of pollTimers.keys()) {
      stopPolling(watcherId);
    }
    isPollingActive = false;
    debugLog('Stopped all file watchers');
  }

  // ============================================================================
  // API PUBLIQUE
  // ============================================================================

  window.TaskMdaFileWatcher = {
    FILE_PATTERNS,
    startPolling,
    checkWatcher,
    stopPolling,
    clearSnapshots
  };

  // Demarrer automatiquement au chargement (avec delai pour attendre l'init de la DB)
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      setTimeout(() => startAllWatchers(), 5000);
    });
  } else {
    setTimeout(() => startAllWatchers(), 5000);
  }

  // Arreter proprement avant dechargement de la page
  window.addEventListener('beforeunload', () => {
    stopAllWatchers();
  });

})(window);

/* --- Fiche et liste des dossiers surveillés --- */

(function (window) {
  'use strict';

  const { FILE_PATTERNS } = window.TaskMdaFileWatcher;
  const { escapeHtml, formatDateTime, formatFileSize } = window.TaskMDACoreUtils;
  const KINDS = [['excel', 'Excel'], ['word', 'Word'], ['pdf', 'PDF'], ['csv', 'CSV'], ['text', 'Texte'], ['image', 'Images']];
  const PACES = [['30000', '30 secondes'], ['60000', '1 minute'], ['300000', '5 minutes'], ['900000', '15 minutes'], ['1800000', '30 minutes'], ['3600000', '1 heure']];
  const EVENTS = [['all', 'Tous'], ['created', 'Créés'], ['modified', 'Modifiés'], ['deleted', 'Supprimés']];
  const EVENT_LOOKS = { created: ['note_add', 'Créé'], modified: ['edit', 'Modifié'], deleted: ['delete', 'Supprimé'] };
  const SHOWN_EVENTS = 50;
  /** Ces réglages changent la liste des fichiers suivis. */
  const SCOPE = ['patterns', 'recursive', 'folderHandle'];

  const hasKind = (patterns, kind) => FILE_PATTERNS[kind].some((pattern) => patterns.includes(pattern));
  const isKnown = (pattern) => pattern === '*.*' || KINDS.some(([kind]) => FILE_PATTERNS[kind].includes(pattern));
  const customOf = (patterns) => patterns.filter((pattern) => !isKnown(pattern));
  const describe = (patterns) => [...KINDS.filter(([kind]) => hasKind(patterns, kind)).map(([, label]) => label), ...customOf(patterns)].join(', ') || 'tous les fichiers';

  /** `sheet` : fiche commune ; `notify(message)`, `offerUndo(message, result, refresh)`. */
  function createModule({ sheet, notify, offerUndo }) {
    let ui = null; // outils de la fiche affichée
    let filter = 'all';
    let showsAll = false;
    const list = () => document.getElementById('file-watchers-list');
    const listOf = async (store, id) => getDatabase().getAllFromIndex(store, 'watcherId', id);

    async function load(id) {
      const watcher = await getDatabase().get('fileWatchers', id);
      if (!watcher) return null;
      const [files, events] = await Promise.all([listOf('fileWatcherSnapshots', id), listOf('fileWatcherEvents', id)]);
      return {
        notifyOnCreate: true, notifyOnModify: true, notifyOnDelete: true, ...watcher, patterns: watcher.patterns || ['*.*'],
        files: files.filter(({ status }) => status === 'active'), events: events.sort((a, b) => b.detectedAt - a.detectedAt)
      };
    }

    /** Remplace la fiche enregistrée ; `null` la retire. */
    async function write(id, watcher) {
      const db = getDatabase();
      window.TaskMdaFileWatcher.stopPolling(id);
      if (watcher) {
        await db.put('fileWatchers', watcher);
        window.TaskMdaFileWatcher.startPolling(watcher);
      } else await db.delete('fileWatchers', id);
      await renderList();
      return { ok: true };
    }

    async function change(id, changes) {
      const before = await getDatabase().get('fileWatchers', id);
      if (!before) return { ok: false };
      const apply = async (values) => {
        const current = await getDatabase().get('fileWatchers', id);
        if (!current) return { ok: false };
        const needsBaseline = current.needsBaseline || SCOPE.some((key) => key in values);
        return write(id, { ...current, ...values, needsBaseline, updatedAt: Date.now() });
      };
      const previous = Object.fromEntries(Object.keys(changes).map((key) => [key, before[key]]));
      return { ...await apply(changes), undo: () => apply(previous) };
    }

    async function create(draft) {
      const id = uuidv4();
      const now = Date.now();
      await write(id, { ...draft, id, name: draft.name || draft.folderHandle.name, enabled: true, createdAt: now, createdBy: getCurrentUserId(), updatedAt: now });
      return { ok: true, id };
    }

    async function remove(id) {
      const watcher = await getDatabase().get('fileWatchers', id);
      await write(id, null);
      await sheet.refresh();
      offerUndo('Dossier retiré de la surveillance', { undo: () => write(id, watcher), commit: () => window.TaskMdaFileWatcher.clearSnapshots(id) }, renderList);
    }

    const toggle = async (id, enabled) => sheet.track(change(id, { enabled }), enabled ? 'Surveillance reprise' : 'Surveillance en pause');

    async function checkNow({ id, lastCheckAt }) {
      notify('Vérification en cours…');
      await window.TaskMdaFileWatcher.checkWatcher(id);
      const checked = (await getDatabase().get('fileWatchers', id))?.lastCheckAt;
      notify(checked && checked !== lastCheckAt ? 'Vérification terminée' : 'Le dossier n’est pas accessible');
    }

    async function chooseFolder(id) {
      if (!('showDirectoryPicker' in window)) {
        void window.TaskMDAUI.tell('Votre navigateur ne permet pas de choisir un dossier', 'Utilisez une version récente de Chrome ou Edge.');
        return;
      }
      try {
        const folderHandle = await window.showDirectoryPicker({ mode: 'read' });
        // Deux dossiers ne se comparent pas comme un texte : le choix est enregistré sans passer par `save`.
        await (id ? ui.track(change(id, { folderHandle }), 'Dossier changé') : ui.save({ folderHandle }));
      } catch (error) {
        if (error.name === 'AbortError') return;
        console.error('Error selecting folder:', error);
        notify('Ce dossier ne peut pas être choisi');
      }
    }

    function setPatterns(patterns) {
      const chosen = patterns.filter((pattern) => pattern !== '*.*');
      return ui.save({ patterns: chosen.length ? chosen : ['*.*'] });
    }

    function renderEvents({ events, lastCheckAt }) {
      const found = events.filter(({ eventType }) => filter === 'all' || eventType === filter);
      const lines = found.slice(0, showsAll ? found.length : SHOWN_EVENTS).map(({ eventType, fileName, detectedAt }) => {
        const [symbol, label] = EVENT_LOOKS[eventType];
        return `<li>${ui.icon(symbol)}<div><b>${escapeHtml(fileName)}</b><small>${label} · ${formatDateTime(detectedAt)}</small></div></li>`;
      }).join('');
      return ui.block('Derniers changements', `<p class="task-sheet-empty">${lastCheckAt ? `Vérifié le ${formatDateTime(lastCheckAt)}` : 'Pas encore vérifié'}</p>
        ${events.length ? `<div class="side-chips" role="group" aria-label="Changements affichés">${EVENTS.map(([key, label]) => `<button type="button" id="side-filter-${key}" class="project-chip" data-act="filter" data-value="${key}" data-action-utility="excluded" aria-pressed="${filter === key}">${label}</button>`).join('')}</div>` : ''}
        ${lines ? `<ul class="side-files">${lines}</ul>` : '<p class="task-sheet-empty">Aucun changement.</p>'}
        ${!showsAll && found.length > SHOWN_EVENTS ? ui.textButton(`Afficher les ${found.length} changements`, 'data-act="all"') : ''}`);
    }

    function render(watcher, tools) {
      ui = tools;
      const { folderHandle, patterns, files } = watcher;
      return `${ui.block('', `${ui.field('folder', 'Dossier à surveiller', `<div class="side-folder"><span>${escapeHtml(folderHandle?.name || 'Aucun dossier choisi')}</span><button type="button" id="side-folder" class="project-chip" data-act="folder" data-action-utility="excluded">Choisir</button></div>`)}
        ${ui.choice('pollInterval', 'Vérifier toutes les', PACES)}${ui.toggle('recursive', 'Surveiller aussi les sous-dossiers')}`)}
        ${ui.block('Fichiers suivis', `<div class="side-chips" role="group" aria-label="Types de fichiers">${KINDS.map(([kind, label]) => `<button type="button" id="side-kind-${kind}" class="project-chip" data-act="kind" data-value="${kind}" data-action-utility="excluded" aria-pressed="${hasKind(patterns, kind)}">${label}</button>`).join('')}</div>
        <p class="task-sheet-empty">Sans choix, tous les fichiers sont suivis.</p>
        ${ui.field('custom', 'Et les noms comme', `<input class="project-input" id="side-custom" data-input="custom" value="${escapeHtml(customOf(patterns).join(', '))}" placeholder="Ex. : rapport*.pdf" autocomplete="off">`)}`)}
        ${ui.block('Me prévenir', `${ui.toggle('notifyOnCreate', 'Nouveau fichier')}${ui.toggle('notifyOnModify', 'Fichier modifié')}${ui.toggle('notifyOnDelete', 'Fichier supprimé')}${ui.toggle('realtimeNotify', 'Afficher aussi un message aussitôt', 'En plus de la cloche des notifications')}`)}
        ${ui.isNew() ? '' : `${renderEvents(watcher)}${ui.folded('watched-files', `Fichiers présents (${files.length})`, files.length ? `<ul class="side-files">${files.map(({ fileName, size }) => `<li>${ui.icon('description')}<div><b>${escapeHtml(fileName)}</b><small>${formatFileSize(size)}</small></div></li>`).join('')}</ul>` : '<p class="task-sheet-empty">Aucun fichier.</p>')}`}`;
    }

    sheet.addTypes({
      watcher: {
        label: 'Dossier surveillé', newLabel: 'Nouveau dossier surveillé', placeholder: 'Nom, sinon celui du dossier', nameKey: 'name', createdMessage: 'Dossier surveillé',
        footText: 'Le navigateur demandera l’accès au dossier.',
        nameOf: ({ name, folderHandle }) => name || folderHandle?.name || '',
        load,
        blank: () => ({ name: '', folderHandle: null, patterns: ['excel', 'word', 'pdf', 'csv'].flatMap((kind) => FILE_PATTERNS[kind]), pollInterval: 60000, recursive: false, notifyOnCreate: true, notifyOnModify: true, notifyOnDelete: true, realtimeNotify: false }),
        check: ({ folderHandle }) => (folderHandle ? null : ['folder', 'Choisissez le dossier à surveiller']),
        create,
        save: (id, changes) => change(id, 'pollInterval' in changes ? { ...changes, pollInterval: Number(changes.pollInterval) } : changes),
        render,
        menu: (watcher) => [
          ...(watcher.enabled ? [['refresh', 'Vérifier maintenant', () => checkNow(watcher)]] : []),
          [watcher.enabled ? 'pause' : 'play_arrow', watcher.enabled ? 'Mettre en pause' : 'Reprendre', () => toggle(watcher.id, !watcher.enabled)],
          null,
          ['delete', 'Ne plus surveiller', () => remove(watcher.id), true]
        ],
        onClose() {
          filter = 'all';
          showsAll = false;
        },
        actions: {
          folder: ({ id }) => void chooseFolder(id),
          kind: ({ patterns }, { dataset }) => void setPatterns(hasKind(patterns, dataset.value)
            ? patterns.filter((pattern) => !FILE_PATTERNS[dataset.value].includes(pattern))
            : [...patterns, ...FILE_PATTERNS[dataset.value]]),
          filter(_, { dataset }) {
            filter = dataset.value;
            ui.paint();
          },
          all() {
            showsAll = true;
            ui.paint();
          }
        },
        inputs: {
          custom: ({ patterns }, { value }) => void setPatterns([...patterns.filter(isKnown), ...value.split(',').map((pattern) => pattern.trim()).filter(Boolean)])
        }
      }
    });

    /** Liste de la page des Réglages. */
    async function renderList() {
      const watchers = await getDatabase().getAll('fileWatchers');
      const focusedId = list().contains(document.activeElement) ? document.activeElement.id : '';
      document.getElementById('file-watchers-empty').classList.toggle('hidden', watchers.length > 0);
      list().innerHTML = watchers.map((watcher) => {
        const id = escapeHtml(watcher.id);
        const name = escapeHtml(watcher.name);
        const pace = PACES.find(([value]) => Number(value) === (watcher.pollInterval || 60000))?.[1];
        const details = [
          `${watcher.folderHandle?.name || 'Dossier'}${watcher.recursive ? ' et ses sous-dossiers' : ''}`,
          describe(watcher.patterns || ['*.*']),
          watcher.enabled ? `vérifié toutes les ${pace.replace(/^1 (\w+)$/, '$1s')}` : 'en pause'
        ].join(' · ');
        return `<li>
          <input type="checkbox" role="switch" class="settings-switch" id="watcher-toggle-${id}" data-watcher-toggle="${id}" aria-label="Surveiller ${name}"${watcher.enabled ? ' checked' : ''}>
          <div><span class="settings-name">${name}</span><p>${escapeHtml(details)}</p></div>
          <button type="button" class="home-link" id="watcher-open-${id}" data-watcher-open="${id}" data-action-utility="excluded" aria-label="Ouvrir ${name}">Ouvrir</button>
          <button type="button" class="settings-remove" id="watcher-delete-${id}" data-watcher-delete="${id}" data-action-utility="excluded" aria-label="Retirer ${name}" title="Retirer"><span class="material-symbols-outlined" aria-hidden="true">close</span></button>
        </li>`;
      }).join('');
      if (focusedId) document.getElementById(focusedId)?.focus();
    }

    function bindDom() {
      document.getElementById('btn-create-file-watcher').addEventListener('click', () => void sheet.compose('watcher'));
      list().addEventListener('click', ({ target }) => {
        const { watcherOpen, watcherDelete } = target.closest('button')?.dataset || {};
        if (watcherOpen) void sheet.open('watcher', watcherOpen);
        if (watcherDelete) void remove(watcherDelete);
      });
      list().addEventListener('change', ({ target }) => void toggle(target.dataset.watcherToggle, target.checked));
      window.addEventListener('taskmda:file-watcher-updated', ({ detail }) => {
        if (!list().closest('.hidden')) void renderList();
        const shown = sheet.getShown();
        if (shown?.type === 'watcher' && shown.id === detail.watcherId) void sheet.refresh();
      });
    }

    return { bindDom, renderList };
  }

  window.TaskMDAWatchedFolders = { createModule };
}(window));
