/**
 * Sauvegarde, restauration et exports des données.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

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

/** Sauvegarde compressée, en octets ; `null` si ce navigateur ne sait pas compresser. */
async function compressBackupSnapshot(snapshot) {
  if (typeof CompressionStream !== 'function') return null;
  const stream = new Blob([JSON.stringify(snapshot)]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Compressions lues : `gzip`, et `gzip-base64`, écrite le 30 décembre 2026 seulement. */
const BACKUP_COMPRESSIONS = { gzip: (bytes) => bytes, 'gzip-base64': (text) => window.TaskMDACrypto.base64ToBytes(text) };

async function decompressBackupSnapshot(data, compression) {
  const stream = new Blob([BACKUP_COMPRESSIONS[compression](data)]).stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(stream).text());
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

/**
 * Demande le mot de passe d'une sauvegarde exportée (saisie masquée ; règle des nouveaux mots de passe et confirmation à l'export).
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
            <input name="pwd" type="password" autocomplete="new-password" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="Mot de passe">
            ${confirm ? '<input name="confirmPwd" type="password" autocomplete="new-password" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="Confirmer le mot de passe">' : ''}
            <p class="text-xs text-slate-500">${confirm
          ? `Au moins ${window.TaskMDACrypto.PASSWORD_RULE}. La sauvegarde contient toutes vos données et les clés des projets partagés. Sans ce mot de passe, elle est irrécupérable : conservez-le hors ligne.`
          : 'Mot de passe choisi lors de l\'export de cette sauvegarde.'}</p>
            <p data-backup-error class="text-xs text-red-600${error ? '' : ' hidden'}">${escapeHtml(error)}</p>
            <div class="flex justify-end gap-2">
              <button data-backup-cancel type="button" class="home-link">Annuler</button>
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
      const weakness = confirm && window.TaskMDACrypto.explainWeakPassword(pwd);
      if (!pwd || weakness) return fail(event, weakness || 'Saisissez le mot de passe.');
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
    const { encrypted, compression } = parsed;
    if (compression && !(compression in BACKUP_COMPRESSIONS)) throw new Error('Sauvegarde écrite par une version plus récente de NEXUS : mettez ce poste à jour');
    if (compression && typeof DecompressionStream !== 'function') throw new Error('Mettez Chrome ou Edge à jour pour restaurer cette sauvegarde');
    let error = '';
    do {
      const password = await askBackupPassword({ title: 'Mot de passe de la sauvegarde', error });
      if (!password) return;
      try {
        const decrypted = await window.TaskMDACrypto.decryptWithPassword(encrypted, password);
        parsed = compression ? await decompressBackupSnapshot(decrypted, compression) : decrypted;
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
  const toRow = (task, state) => ({
    completedTs: getTaskCompletionTimestamp(task),
    source: state ? 'Projet' : 'Hors projet',
    projectName: state ? state.project.name || '-' : 'Hors projet',
    taskId: task.taskId || task.id,
    title: task.title || '',
    status: task.status || '',
    urgency: task.urgency || '',
    assignee: getTaskAssigneeName(task, state) || '',
    groupName: (state ? getTaskGroupName(task, state) : task.groupName) || '',
    theme: task.theme || '',
    requestDate: task.requestDate ? formatDate(task.requestDate) : '',
    dueDate: task.dueDate ? formatTaskDeadline(task) : '',
    completedAt: formatDate(getTaskCompletionTimestamp(task)),
    archived: task.archivedAt ? 'Oui' : 'Non',
    visibility: normalizeSharingMode((state?.project || task).sharingMode, 'private') === 'shared' ? 'Collaborative' : 'Privée',
    description: task.description || ''
  });
  const [states, standaloneTasks] = await Promise.all([getAllProjectStates(), getAllDecrypted('globalTasks', 'id')]);
  const rows = [...states.filter(({ project }) => project).flatMap((state) => state.tasks.map((task) => [task, state])), ...standaloneTasks.map((task) => [task, null])]
    .filter(([task]) => normalizeTaskStatusValue(task.status) === 'termine' && getTaskCompletionTimestamp(task) > 0 && new Date(getTaskCompletionTimestamp(task)).getFullYear() === selectedYear)
    .map(([task, state]) => toRow(task, state)).sort((a, b) => b.completedTs - a.completedTs);

  if (rows.length === 0) {
    showToast(`Aucune tâche accomplie trouvée pour ${selectedYear}`);
    return;
  }

  await window.TaskMDATasks.exportCompletedTasksYearXlsx(rows, selectedYear, 'taskmda_taches_accomplies');
  showToast(`Export Excel généré (${rows.length} tâche(s))`);
}
