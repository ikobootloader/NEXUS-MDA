/**
 * Assemblage : crée les modules de `js/` et leur fournit ce dont ils ont besoin.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
 */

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

const news = window.TaskMDANews.createModule({
  escapeHtml,
  offerUndo,
  loadPosts: () => homePosts,
  /** Les unités viennent d'être lues avec le fil, et les personnes avec l'accueil ; ni les fichiers joints ni le tri ne sont montrés ici. */
  async describe(posts) {
    const [catalog] = await Promise.all([buildGlobalMentionCatalog(homePeople), nexusApi.workflow.load(['workflowEvolutions'])]);
    const context = { audience: feedAudienceContextCache, catalog, documents: [], news: { records: nexusApi.workflow.list('workflowEvolutions') } };
    return feedRuntime.describe(posts, context).filter(({ isAuto }) => !isAuto);
  },
  loadDates: loadNewsDates,
  loadMine: loadMyNewsLinks,
  parseHtml: (html) => coreUtils.parseHtmlInert(html),
  isShort: isFeedSummaryAutoEnabled,
  isVisible: isHomeVisible,
  readSeen: async () => (await getDecrypted('appSettings', `feed-seen:${currentUser.userId}`, 'key'))?.seen || {},
  saveSeen: (seen) => putEncrypted('appSettings', { key: `feed-seen:${currentUser.userId}`, seen }, 'key'),
  openPost: (postId) => feedRuntime.sheet.open(postId),
  openReference: openGlobalFeedReference
});

/** Met à jour l'accueil, s'il est affiché. */
let homePosts = Promise.resolve([]); // une seule lecture du fil d'info pour « Échanges » et les actualités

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

nexusApi = window.TaskMDANexusApi.createModule({
  EventTypes,
  uuid: uuidv4,
  isUnlocked: () => !!window.TaskMDACrypto.isUnlocked(),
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
  writeActivityLink: (link) => putEncrypted('rgpdLinks', link, 'id'),
  deleteActivityLink: (id) => deleteFromStore('rgpdLinks', id),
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
    else if (isGlobalFeedViewActive()) void renderGlobalFeed(); // actualités à trier, ou devenues des évolutions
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

shellUiRuntime = window.TaskMDAShellUI.createModule({
  updateTopbarHeightVar,
  create: creations,
  showDashboard,
  showGlobalWorkspace,
  openWorkflowSidebarGroup,
  applyWorkspaceWidthMode
});

shellNotificationsRuntime = window.TaskMDAShellNotifications.createModule({
  toggleNotificationsPanel,
  markAllNotificationsRead,
  clearNotifications
});

headerSearchRuntime = window.TaskMDAHeaderSearch.createModule({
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
});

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
  readNews: () => siRuntime.readNews(),
  collectNews: () => siRuntime.collectNews(),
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

  onRead: (postId) => news.markSeen([postId]),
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
  postsApi: nexusApi.posts,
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
  refreshFeed: async () => { if (isGlobalFeedViewActive()) await renderGlobalFeed(); },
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
  openProcedure: async (id) => (await getWorkflowRuntime()).sheet.open('procedure', id),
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
  closeOthers: () => closeOtherSheets(taskSheetRuntime),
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
projectComposerUiRuntime = window.TaskMDAProjectComposerUI.createModule({
  getDiscussionInputPlainText,
  renderSafeMarkdown,
  insertImageFilesIntoDiscussionInput,
  showToast,
  toggleEmojiPicker,
  toggleProjectMessageFilesPanel,
  insertTextAtCursor,
  openMessageImagePreview,
  clearProjectMessageReply
});

projectOutsideClickUiRuntime = window.TaskMDAProjectOutsideClickUI.createModule({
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
});

projectChatFiltersUiRuntime = window.TaskMDAProjectChatFiltersUI.createModule({
  setMessageFilters: (patch) => {
    const next = patch && typeof patch === 'object' ? patch : {};
    messageFilters = {
      query: Object.prototype.hasOwnProperty.call(next, 'query') ? String(next.query || '') : String(messageFilters?.query || ''),
      onlyMine: Object.prototype.hasOwnProperty.call(next, 'onlyMine') ? !!next.onlyMine : !!messageFilters?.onlyMine
    };
  },
  getCurrentProjectMessages: () => currentProjectState?.messages || [],
  renderMessages
});

fileInputsUiRuntime = window.TaskMDAFileInputsUI.createModule({
  showToast,
  formatFileSize
});

const projectMembersDomainRuntime = window.TaskMDAProjectMembersDomain.createModule({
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
});

const docStorageBindingRuntime = window.TaskMDADocStorageBinding.createModule({
  state: {
    getSharedFolderHandle: () => sharedFolderHandle,
    getCurrentProjectId: () => currentProjectId
  },
  getProjectState,
  canEditTaskInProject,
  documentsApi: nexusApi.documents,
  canManageProjectDocument,
  normalizeSharingMode,
  normalizeSearch,
  resolveLinkedDocumentDataForRuntime,
  uuidv4
});

docPreviewModalUiRuntime = window.TaskMDADocPreviewModalUI.createModule({
  sanitizeUrlForDom,
  renderPdfPreviewInModal,
  readText: (dataUrl) => window.TaskMDADocEditor.decode(decodeDataUrlToBytes(dataUrl))
});

const taskLifecycleDomainRuntime = window.TaskMDATaskLifecycleDomain.createModule({
  state: {
    getCurrentProjectId: () => currentProjectId,
    getCurrentUser: () => currentUser
  },
  linkWorkflowTask,
  joinTaskGroup,
  storeTaskFiles,
  linkTaskDocument,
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
  fallbackDirectoryName,
  getWorkspaceMode: () => workspaceMode,
  getGlobalWorkspaceView: () => globalWorkspaceView,
  renderGlobalFeed,
  postsApi: nexusApi.posts,
  isLinkedToSharedFolder: () => getSharedFolderName() !== null
});

globalDocRefUtilsRuntime = window.TaskMDAGlobalDocRefUtils.createModule();

feedDigestUiRuntime = window.TaskMDAFeedDigestUI.createModule({
  storageKey: GLOBAL_FEED_DIGEST_VIEW_STORAGE_KEY,
  setViewMode: (mode) => {
    globalFeedDigestViewMode = mode === 'full' ? 'full' : 'compact';
  }
});

feedDigestEditorRuntime = window.TaskMDAFeedDigestEditor.createModule({
  getQuillEditor: (editorId) => projectDescriptionQuillEditors.get(editorId),
  sanitizeProjectDescriptionHtml,
  stripHtmlTagsForDigest
});

feedDigestMimeRuntime = window.TaskMDAFeedDigestMime.createModule({
  decodeMimeEncodedWords,
  normalizeDigestText,
  stripHtmlTagsForDigest,
  splitMimeHeaderAndBody,
  parseMimeHeaders,
  parseMimeEntity,
  stringifyMimeHeaders
});

feedDigestPdfRuntime = window.TaskMDAFeedDigestPdf.createModule({
  escapeHtml,
  normalizeDigestText,
  sanitizeProjectDescriptionHtml,
  renderSafeMarkdown
});

feedDigestContentRuntime = window.TaskMDAFeedDigestContent.createModule({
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
});

editorInteropRuntime = window.TaskMDAEditorInterop.createModule({
  appendDigestBlocksToRichEditor,
  normalizeGlobalFeedDigestView,
  pickGlobalFeedDigestImportMode,
  getGlobalFeedDigestViewMode: () => globalFeedDigestViewMode,
  extractFeedDigestFromFile,
  buildDigestContentHtml,
  showToast,
});

attachmentsUiRuntime = window.TaskMDAAttachmentsUI.createModule({
  fileToDataUrl,
  resizeImageDataUrl,
  estimateDataUrlBytes,
  showToast,
  escapeHtml,
  insertHtmlAtCursor,
  getSharedFolderHandle: () => sharedFolderHandle
});

discussionInputUiRuntime = window.TaskMDADiscussionInputUI.createModule({
  plainTextToRichHtml,
  sanitizeProjectDescriptionHtml
});

const docRefActionsRuntime = window.TaskMDADocRefActionsUI.createModule({
  openDocumentByRef: (ref) => {
    void openDocumentByRef(ref);
  },
  downloadDocumentByRef: (ref) => {
    void downloadDocumentByRef(ref);
  }
});

const autoBackupRuntime = window.TaskMDABackup.createModule({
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
});

const appInitRuntime = window.TaskMDAAppInit.createModule({
  restoreBackupFile,
  checkDependencies,
  initTheme,
  debugLog,
  showLoading,
  initDatabase,
  encryptPlainRows,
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
  warnAboutRecoveryKey,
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
  askFolderAccessOnLogin,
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
});

function setProjectReactionPickerMessageIdState(value) {
  projectReactionPickerMessageId = String(value || '');
}
const messageReactionsOutsideRuntime = window.TaskMDAMessageReactionsOutsideUI.createModule({
  getProjectReactionPickerMessageId: () => projectReactionPickerMessageId,
  setProjectReactionPickerMessageId: setProjectReactionPickerMessageIdState,
  getCurrentProjectState: () => currentProjectState,
  renderMessages
});

const globalEmailRuntime = window.TaskMDAEmailGenerator.createModule({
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
});

const viaAnnuaireUiRuntime = window.TaskMDAViaAnnuaireUI.createModule({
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
});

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
    reopen: reopenSharedFolder,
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
