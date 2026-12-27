/**
 * Workflow et registre RGPD : enregistrement, partage et navigation des rubriques.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
 */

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
  await shareExistingSiRowsOnce();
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
    isUnlocked: () => !!window.TaskMDACrypto.isUnlocked(),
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
    isViewAllowed: (view) => isTabEnabled('workflow', view) && (view !== 'whatif' || flow.isManager()),
    getDefaultView: () => getDefaultTab('workflow'),
    onPartShown: setActiveWorkflowSidebarGroup,
    files: window.TaskMDAWorkflowExports.createModule(flow, { notify: showToast, sanitizeHtml: sanitizeRichTextHtmlPreserve }),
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
