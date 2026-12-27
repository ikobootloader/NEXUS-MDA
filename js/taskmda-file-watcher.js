/**
 * Dossiers surveillés : chaque dossier choisi est relu à intervalle régulier, et ce qui change est annoncé.
 * Les noms de fichiers et les changements sont chiffrés (`appSettings`). Seuls les réglages d'un dossier restent en clair
 * (`fileWatchers`) : l'accès que le navigateur a donné ne se chiffre pas.
 */
(function (window) {
  'use strict';

  const [MIN_PACE, MAX_PACE] = [30000, 3600000];
  const MAX_EVENTS = 200;
  const FILE_PATTERNS = {
    excel: ['*.xlsx', '*.xls', '*.xlsm', '*.xlsb'],
    word: ['*.docx', '*.doc', '*.docm'],
    pdf: ['*.pdf'],
    csv: ['*.csv'],
    text: ['*.txt', '*.md'],
    image: ['*.png', '*.jpg', '*.jpeg', '*.gif', '*.svg']
  };
  const EVENT_TITLES = { created: 'Nouveau fichier détecté', modified: 'Fichier modifié', deleted: 'Fichier supprimé' };
  const NOTICE_SETTINGS = { created: 'notifyOnCreate', modified: 'notifyOnModify', deleted: 'notifyOnDelete' };
  const timers = new Map(); // dossier -> minuteur
  const checks = new Map(); // dossier -> lecture en cours
  const silent = new Set(); // dossiers injoignables ou fermés, déjà signalés

  /** `*` : n'importe quelle suite ; `?` : un caractère ; `*.*` : tous les fichiers. */
  const isMatch = (name, pattern) => pattern === '*.*' || new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i').test(name);

  /**
   * Fichiers d'un dossier (et de ses sous-dossiers si `recursive`), et chemins qui n'ont pas pu être lus : un fichier
   * illisible n'est pas un fichier supprimé. Un dossier injoignable est une erreur.
   */
  async function scanDirectory(dirHandle, recursive, basePath = '') {
    const files = [];
    const unreadable = [];
    for await (const entry of dirHandle.values()) {
      const path = basePath + entry.name;
      try {
        if (entry.kind === 'file') {
          const { lastModified, size } = await entry.getFile();
          files.push({ path, name: entry.name, size, at: lastModified });
        } else if (recursive) {
          const found = await scanDirectory(entry, true, `${path}/`);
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

  // --- Ce qui est connu d'un dossier -----------------------------------------------------------------------------------

  const keyOf = (id) => `watched-files:${id}`;
  const saveKnown = (id, known) => putEncrypted('appSettings', { key: keyOf(id), ...known }, 'key');
  const forget = (id) => deleteFromStore('appSettings', keyOf(id));

  /** `{ files: { chemin: { name, size, at } }, events }`, le changement le plus récent d'abord ; `null` avant la première lecture. */
  async function readKnown(id) {
    // Jusqu'en décembre 2026, une ligne en clair par fichier et par changement : reprises, puis effacées.
    const stores = ['fileWatcherSnapshots', 'fileWatcherEvents'];
    const [files, events] = await Promise.all(stores.map((store) => getDatabase().getAllFromIndex(store, 'watcherId', id)));
    if (files.length || events.length) {
      await saveKnown(id, {
        files: Object.fromEntries(files.filter(({ status }) => status === 'active').map((file) => [file.filePath, { name: file.fileName, size: file.size, at: file.lastModified }])),
        events: events.sort((a, b) => b.detectedAt - a.detectedAt).slice(0, MAX_EVENTS).map(({ fileName, eventType, detectedAt }) => ({ fileName, eventType, detectedAt }))
      });
      const tx = getDatabase().transaction(stores, 'readwrite');
      await Promise.all([...files.map((file) => tx.objectStore(stores[0]).delete(file.id)), ...events.map((event) => tx.objectStore(stores[1]).delete(event.id)), tx.done]);
    }
    return await getDecrypted('appSettings', keyOf(id), 'key') || null;
  }

  // --- Annonces --------------------------------------------------------------------------------------------------------

  /** Annonce dans la cloche des notifications. */
  function announce(watcher, title, body, dedupeKey) {
    window.dispatchEvent(new CustomEvent('taskmda:inject-notification', {
      detail: { title, body, projectId: null, actorIcon: 'notifications', meta: { actorName: 'Surveillance fichiers', allowSelf: true, targetType: 'file-watcher', targetId: watcher.id, linkLabel: watcher.name, dedupeKey } }
    }));
  }

  function announceEvent(watcher, { fileName, eventType, detectedAt, at }) {
    if (watcher[NOTICE_SETTINGS[eventType]] === false) return;
    const when = `${at ? 'modifié' : 'détecté'} le ${new Date(at || detectedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}`;
    announce(watcher, `[Alerte] ${EVENT_TITLES[eventType]}`, `${fileName} - ${when} - Dossier surveillé : ${watcher.name}`, `fw:${watcher.id}:${fileName}:${eventType}:${detectedAt}`);
    if (watcher.realtimeNotify) showToast(`${EVENT_TITLES[eventType]} : ${fileName} (${when})`);
  }

  /** Dit une fois, jusqu'à son retour. */
  function reportSilence(watcher, title, body) {
    if (silent.has(watcher.id)) return;
    silent.add(watcher.id);
    announce(watcher, title, `« ${watcher.name} » ${body}`, `fw-unreachable:${watcher.id}`);
  }

  // --- Lecture régulière -----------------------------------------------------------------------------------------------

  /** Accès déjà donné, ou redonné si la lecture part d'un clic. */
  async function hasAccess(handle) {
    const mode = { mode: 'read' };
    return await handle.queryPermission(mode) === 'granted' || await handle.requestPermission(mode).catch(() => 'denied') === 'granted';
  }

  /** Une lecture à la fois par dossier : sur un réseau lent, elle peut durer plus que l'intervalle. */
  function checkWatcher(id) {
    if (!checks.has(id)) checks.set(id, check(id).finally(() => checks.delete(id)));
    return checks.get(id);
  }

  async function check(id) {
    if (!window.TaskMDACrypto.isUnlocked()) return;
    try {
      const db = getDatabase();
      const watcher = await db.get('fileWatchers', id);
      if (!watcher?.enabled || !watcher.folderHandle) return;
      if (!await hasAccess(watcher.folderHandle)) {
        reportSilence(watcher, 'Dossier surveillé à rouvrir', 'n’est plus accessible : ouvrez-le dans Réglages, Dossiers surveillés, puis « Vérifier maintenant ».');
        return;
      }
      let found;
      try {
        found = await scanDirectory(watcher.folderHandle, watcher.recursive);
      } catch (error) {
        console.warn(`Watcher ${id}: folder unreachable:`, error);
        reportSilence(watcher, 'Dossier surveillé injoignable', 'ne répond pas. La surveillance reprendra à son retour.');
        return;
      }
      silent.delete(id);

      const patterns = watcher.patterns?.length ? watcher.patterns : ['*.*'];
      const files = Object.fromEntries(found.files.filter(({ name }) => patterns.some((pattern) => isMatch(name, pattern))).map(({ path, ...file }) => [path, file]));
      const known = await readKnown(id);
      // Dossier nouveau, ou réglages changés : les fichiers présents servent de départ, sans annonce.
      const isStart = !known || watcher.needsBaseline;
      const detectedAt = Date.now();
      const events = [];
      if (!isStart) {
        for (const [path, { name, size, at }] of Object.entries(files)) {
          const before = known.files[path];
          if (!before || before.at !== at || before.size !== size) events.push({ fileName: name, eventType: before ? 'modified' : 'created', detectedAt, at });
        }
        for (const [path, file] of Object.entries(known.files)) {
          if (files[path]) continue;
          if (found.unreadable.some((item) => path === item || path.startsWith(`${item}/`))) files[path] = file;
          else events.push({ fileName: file.name, eventType: 'deleted', detectedAt });
        }
      }

      // La fiche a pu changer, ou être retirée, pendant la lecture du dossier : seule la date y est écrite.
      const tx = db.transaction('fileWatchers', 'readwrite');
      const latest = await tx.store.get(id);
      if (!latest) return;
      await tx.store.put({ ...latest, lastCheckAt: detectedAt, needsBaseline: latest.needsBaseline && latest.updatedAt !== watcher.updatedAt });
      if (isStart || events.length) await saveKnown(id, { files, events: [...events, ...known?.events || []].slice(0, MAX_EVENTS) });
      events.forEach((event) => announceEvent(watcher, event));
      window.dispatchEvent(new CustomEvent('taskmda:file-watcher-updated', { detail: { watcherId: id } }));
    } catch (error) {
      console.error(`Error checking watcher ${id}:`, error);
    }
  }

  function stopPolling(id) {
    clearInterval(timers.get(id));
    timers.delete(id);
  }

  function startPolling({ id, enabled, pollInterval }) {
    stopPolling(id);
    if (!enabled) return;
    void checkWatcher(id);
    timers.set(id, setInterval(() => void checkWatcher(id), Math.min(MAX_PACE, Math.max(MIN_PACE, pollInterval || 60000))));
  }

  /** À l'ouverture de la session. */
  async function startAll() {
    const watchers = await getDatabase().getAll('fileWatchers');
    for (const { id } of watchers) await readKnown(id); // reprend aussi les noms en clair d'un dossier en pause
    watchers.forEach(startPolling);
  }

  /** À sa fermeture. */
  const stopAll = () => [...timers.keys()].forEach(stopPolling);

  window.TaskMdaFileWatcher = { FILE_PATTERNS, startAll, stopAll, startPolling, stopPolling, checkWatcher, readKnown, forget };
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

    async function load(id) {
      const watcher = await getDatabase().get('fileWatchers', id);
      if (!watcher) return null;
      const { files = {}, events = [] } = await window.TaskMdaFileWatcher.readKnown(id) || {};
      return {
        notifyOnCreate: true, notifyOnModify: true, notifyOnDelete: true, ...watcher, patterns: watcher.patterns || ['*.*'],
        files: Object.values(files), events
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
      offerUndo('Dossier retiré de la surveillance', { undo: () => write(id, watcher), commit: () => window.TaskMdaFileWatcher.forget(id) }, renderList);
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
        ${events.length ? `<div class="side-chips" role="group" aria-label="Changements affichés">${EVENTS.map(([key, label]) => `<button type="button" id="side-filter-${key}" class="project-chip" data-act="filter" data-value="${key}" aria-pressed="${filter === key}">${label}</button>`).join('')}</div>` : ''}
        ${lines ? `<ul class="side-files">${lines}</ul>` : '<p class="task-sheet-empty">Aucun changement.</p>'}
        ${!showsAll && found.length > SHOWN_EVENTS ? ui.textButton(`Afficher les ${found.length} changements`, 'data-act="all"') : ''}`);
    }

    function render(watcher, tools) {
      ui = tools;
      const { folderHandle, patterns, files } = watcher;
      return `${ui.block('', `${ui.field('folder', 'Dossier à surveiller', `<div class="side-folder"><span>${escapeHtml(folderHandle?.name || 'Aucun dossier choisi')}</span><button type="button" id="side-folder" class="project-chip" data-act="folder">Choisir</button></div>`)}
        ${ui.choice('pollInterval', 'Vérifier toutes les', PACES)}${ui.toggle('recursive', 'Surveiller aussi les sous-dossiers')}`)}
        ${ui.block('Fichiers suivis', `<div class="side-chips" role="group" aria-label="Types de fichiers">${KINDS.map(([kind, label]) => `<button type="button" id="side-kind-${kind}" class="project-chip" data-act="kind" data-value="${kind}" aria-pressed="${hasKind(patterns, kind)}">${label}</button>`).join('')}</div>
        <p class="task-sheet-empty">Sans choix, tous les fichiers sont suivis.</p>
        ${ui.field('custom', 'Et les noms comme', `<input class="project-input" id="side-custom" data-input="custom" value="${escapeHtml(customOf(patterns).join(', '))}" placeholder="Ex. : rapport*.pdf" autocomplete="off">`)}`)}
        ${ui.block('Me prévenir', `${ui.toggle('notifyOnCreate', 'Nouveau fichier')}${ui.toggle('notifyOnModify', 'Fichier modifié')}${ui.toggle('notifyOnDelete', 'Fichier supprimé')}${ui.toggle('realtimeNotify', 'Afficher aussi un message aussitôt', 'En plus de la cloche des notifications')}`)}
        ${ui.isNew() ? '' : `${renderEvents(watcher)}${ui.folded('watched-files', `Fichiers présents (${files.length})`, files.length ? `<ul class="side-files">${files.map(({ name, size }) => `<li>${ui.icon('description')}<div><b>${escapeHtml(name)}</b><small>${formatFileSize(size)}</small></div></li>`).join('')}</ul>` : '<p class="task-sheet-empty">Aucun fichier.</p>')}`}`;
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
          <button type="button" class="home-link" id="watcher-open-${id}" data-watcher-open="${id}" aria-label="Ouvrir ${name}">Ouvrir</button>
          <button type="button" class="settings-remove" id="watcher-delete-${id}" data-watcher-delete="${id}" aria-label="Retirer ${name}" title="Retirer"><span class="material-symbols-outlined" aria-hidden="true">close</span></button>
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
