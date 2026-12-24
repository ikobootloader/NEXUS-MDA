(function initTaskMdaBackupModule(global) {
  'use strict';

  // Sauvegarde automatique chiffrée dans un dossier choisi par l'utilisateur : un fichier par jour, au même format
  // que l'export JSON (restaurable par l'import, sur n'importe quel poste, avec le mot de passe de sauvegarde).
  const SETTINGS_KEY = 'autoBackup';
  const HANDLE_KEY = 'backupFolder';
  const ROOT_FOLDER = 'NEXUS-MDA-sauvegardes';
  const FILE_RE = /^nexus-mda_(\d{4}-\d{2}-\d{2})\.enc\.json$/;
  const KEEP_DAILY = 7;
  const KEEP_WEEKLY = 4;
  const REFRESH_MS = 60 * 60 * 1000;
  const CHECK_MS = 5 * 60 * 1000;
  const FIRST_CHECK_MS = 5000;

  const ALERTS = {
    folder: 'Dossier de sauvegarde à choisir',
    permission: 'Sauvegarde à autoriser',
    error: 'Sauvegarde en échec'
  };

  function localDay(ts) {
    const d = new Date(ts);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function mondayOf(day) {
    const d = new Date(`${day}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
  }

  // Conserve les 7 fichiers les plus récents, puis le plus récent de chacune des 4 semaines précédentes.
  function selectBackupsToDelete(names) {
    const older = [...names].sort().reverse().slice(KEEP_DAILY);
    const weeks = new Set();
    return older.filter((name) => {
      const week = mondayOf(name.match(FILE_RE)[1]);
      if (weeks.has(week) || weeks.size >= KEEP_WEEKLY) return true;
      weeks.add(week);
      return false;
    });
  }

  function createModule(deps) {
    let config = null;      // clé de sauvegarde (réglage chiffré avec la base)
    let folder = null;      // { handle, subfolder, lastSuccessAt } propre à ce poste
    let problem = '';       // '' | 'folder' | 'permission' | 'error'
    let running = null;
    let timers = [];

    const el = (id) => document.getElementById(id);

    async function withHandles(action) {
      const db = await global.idb.openDB('taskmda-handles', 1, {
        upgrade(database) {
          if (!database.objectStoreNames.contains('handles')) {
            database.createObjectStore('handles', { keyPath: 'key' });
          }
        }
      });
      try {
        return await action(db);
      } finally {
        db.close();
      }
    }

    async function saveFolder(next) {
      await withHandles((db) => db.put('handles', { key: HANDLE_KEY, ...next }));
      folder = next;
    }

    function render() {
      const active = !!config;
      el('btn-auto-backup-enable')?.classList.toggle('hidden', active);
      el('auto-backup-actions')?.classList.toggle('hidden', !active);
      const last = folder?.lastSuccessAt
        ? `Dernière sauvegarde : ${new Date(folder.lastSuccessAt).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })}, dossier « ${folder.handle.name} ».`
        : 'Aucune sauvegarde sur ce poste pour le moment.';
      const status = el('auto-backup-status');
      if (status) {
        status.textContent = active
          ? `${problem ? `${ALERTS[problem]}. ` : ''}${last}`
          : 'Inactive. Une copie chiffrée par jour dans le dossier de votre choix : 7 dernières copies, puis 1 par semaine sur 4 semaines.';
      }
      const alertBtn = el('btn-backup-alert');
      if (alertBtn) {
        const visible = active && !!problem;
        alertBtn.classList.toggle('hidden', !visible);
        if (visible) {
          alertBtn.querySelector('[data-backup-alert-label]').textContent = ALERTS[problem];
          alertBtn.title = `${ALERTS[problem]}. ${last}`;
          alertBtn.setAttribute('aria-label', alertBtn.title);
        }
      }
    }

    function setProblem(next) {
      problem = next;
      render();
    }

    async function writeBackup() {
      const crypto = global.TaskMDACrypto;
      const { handle, subfolder } = folder;
      const { backupKey } = config;
      const snapshot = await deps.buildSnapshot();
      const payload = {
        type: 'taskmda_user_backup_encrypted',
        version: 1,
        exportedAt: new Date().toISOString(),
        encrypted: await crypto.encryptWithBackupKey(snapshot, backupKey)
      };
      // Session verrouillée pendant la lecture : la copie peut être incomplète, le fichier du jour reste intact.
      if (!crypto.isUnlocked()) return false;
      const text = JSON.stringify(payload);
      const now = Date.now();
      const root = await handle.getDirectoryHandle(ROOT_FOLDER, { create: true });
      const dir = await root.getDirectoryHandle(subfolder, { create: true });
      const fileHandle = await dir.getFileHandle(`nexus-mda_${localDay(now)}.enc.json`, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(text);
      await writable.close();
      // Relecture avant toute suppression d'une copie plus ancienne.
      if (await (await fileHandle.getFile()).text() !== text) throw new Error('Copie illisible après écriture');
      const names = [];
      for await (const [name, entry] of dir.entries()) {
        if (!FILE_RE.test(name)) continue;
        // Fichier vide laissé par une écriture échouée : il ne doit pas prendre la place d'une vraie copie.
        if ((await entry.getFile()).size === 0) await dir.removeEntry(name);
        else names.push(name);
      }
      for (const name of selectBackupsToDelete(names)) await dir.removeEntry(name);
      await saveFolder({ handle, subfolder, lastSuccessAt: now });
      return true;
    }

    // `interactive` : appelé depuis un clic, condition du navigateur pour demander l'autorisation d'accès au dossier.
    async function run({ interactive = false } = {}) {
      if (!config || !global.TaskMDACrypto?.isUnlocked()) return false;
      if (running) return running;
      if (!folder) {
        setProblem('folder');
        return false;
      }
      running = (async () => {
        try {
          const mode = { mode: 'readwrite' };
          let permission = await folder.handle.queryPermission(mode);
          if (permission !== 'granted' && interactive) permission = await folder.handle.requestPermission(mode);
          if (permission !== 'granted') {
            setProblem('permission');
            return false;
          }
          if (!(await writeBackup())) return false;
          setProblem('');
          return true;
        } catch (error) {
          console.error('Auto backup failed:', error);
          // Une seule notification par série d'échecs ; l'alerte de l'en-tête reste affichée.
          if (problem !== 'error') {
            deps.addNotification('Sauvegarde automatique en échec', `La copie n'a pas pu être écrite dans « ${folder.handle.name} » : ${error?.message || 'erreur inconnue'}`, null, {
              actorName: 'Système',
              allowSelf: true,
              targetView: 'profile',
              linkLabel: 'Ouvrir profil (sauvegarde)'
            });
          }
          setProblem('error');
          return false;
        } finally {
          running = null;
        }
      })();
      return running;
    }

    async function runNow() {
      if (await run({ interactive: true })) deps.showToast('Sauvegarde effectuée');
      else if (problem) deps.showToast(`${ALERTS[problem]} : la sauvegarde n'a pas été faite`);
    }

    async function runIfDue() {
      const last = folder?.lastSuccessAt || 0;
      if (!problem && Date.now() - last < REFRESH_MS && localDay(last) === localDay(Date.now())) return;
      await run();
    }

    // Retourne null si l'utilisateur annule ou si le dossier est celui de l'équipe (ou l'un de ses sous-dossiers).
    async function pickFolder() {
      if (!global.showDirectoryPicker) {
        deps.showToast('Sauvegarde automatique disponible uniquement avec Chrome ou Edge');
        return null;
      }
      let handle;
      try {
        handle = await global.showDirectoryPicker({ id: 'nexus-mda-backup', mode: 'readwrite' });
      } catch (error) {
        if (error?.name === 'AbortError') return null;
        throw error;
      }
      const shared = await deps.getSharedFolderHandle();
      if (shared && await shared.resolve(handle)) {
        deps.showToast('Choisissez un dossier distinct du dossier partagé');
        return null;
      }
      return { handle, subfolder: deps.getSubfolderName(), lastSuccessAt: 0 };
    }

    async function changeFolder() {
      const next = await pickFolder();
      if (!next) return;
      await running;
      await saveFolder(next);
      await runNow();
    }

    async function savePassword(password) {
      const next = { key: SETTINGS_KEY, backupKey: await global.TaskMDACrypto.createBackupKey(password), updatedAt: Date.now() };
      await deps.saveConfig(next);
      config = next;
    }

    async function enable() {
      const password = await deps.askPassword({ title: 'Mot de passe de la sauvegarde automatique', confirm: true });
      if (!password) return;
      const next = await pickFolder();
      if (!next) return;
      await savePassword(password);
      await saveFolder(next);
      await runNow();
    }

    async function changePassword() {
      const password = await deps.askPassword({ title: 'Nouveau mot de passe de sauvegarde', confirm: true });
      if (!password) return;
      await running;
      await savePassword(password);
      if (await run({ interactive: true })) {
        deps.showToast('Mot de passe modifié. Les copies des jours précédents gardent l\'ancien.');
      }
    }

    async function disable() {
      if (!await global.TaskMDAUI.askConfirm('Désactiver la sauvegarde automatique ?\n\nLes copies existantes sont conservées.', { confirmLabel: 'Désactiver' })) return;
      await running;
      await deps.deleteConfig();
      await withHandles((db) => db.delete('handles', HANDLE_KEY));
      config = null;
      folder = null;
      setProblem('');
    }

    // Lit les réglages (ouverture de session, ou restauration d'une sauvegarde qui les contient).
    async function load() {
      config = (await deps.loadConfig()) || null;
      const row = await withHandles((db) => db.get('handles', HANDLE_KEY));
      folder = row?.handle ? { handle: row.handle, subfolder: row.subfolder, lastSuccessAt: row.lastSuccessAt } : null;
      setProblem(config && !folder ? 'folder' : '');
    }

    async function start() {
      stop();
      const check = () => runIfDue().catch((error) => console.error('Auto backup check failed:', error));
      timers = [setTimeout(check, FIRST_CHECK_MS), setInterval(check, CHECK_MS)];
      try {
        await load();
        // Autorisation expirée : signalée dès l'ouverture, sans attendre le premier passage.
        if (config && folder && await folder.handle.queryPermission({ mode: 'readwrite' }) !== 'granted') setProblem('permission');
      } catch (error) {
        console.error('Auto backup settings unavailable:', error);
      }
    }

    function stop() {
      timers.forEach((id) => clearTimeout(id));
      timers = [];
    }

    function bind(id, action) {
      el(id)?.addEventListener('click', () => {
        action().catch((error) => {
          console.error('Auto backup action failed:', error);
          deps.showToast(`Sauvegarde automatique : ${error?.message || 'erreur'}`);
        });
      });
    }

    bind('btn-auto-backup-enable', enable);
    bind('btn-auto-backup-now', () => (folder ? runNow() : changeFolder()));
    bind('btn-auto-backup-folder', changeFolder);
    bind('btn-auto-backup-password', changePassword);
    bind('btn-auto-backup-disable', disable);
    bind('btn-backup-alert', () => (folder ? runNow() : changeFolder()));

    return { start, stop, load, isEnabled: () => !!config };
  }

  global.TaskMDABackup = { createModule, selectBackupsToDelete };
}(window));
