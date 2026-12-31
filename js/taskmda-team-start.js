/**
 * Dernier script : relie les boutons et les raccourcis, puis démarre l'application.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

// ============================================================================
// EVENT LISTENERS
// ============================================================================

document.getElementById('btn-theme-toggle')?.addEventListener('click', () => {
  toggleTheme();
  void renderGlobalSettings();
});
viaAnnuaireUiRuntime.bindDom();
document.getElementById('btn-open-app-help').addEventListener('click', helpRuntime.open);
document.getElementById('btn-sidebar-collapse')?.addEventListener('click', toggleSidebarCollapsed);

// UI Global Dashboard & Tasks
document.getElementById('btn-reopen-folder').addEventListener('click', reopenSharedFolder);
document.getElementById('btn-link-folder')?.addEventListener('click', appInitRuntime.handleSelectFolder);
document.getElementById('btn-unlink-folder')?.addEventListener('click', appInitRuntime.handleContinueWithoutFolder);
document.getElementById('project-invitations').addEventListener('click', answerInvitation);
document.getElementById('btn-user-logout')?.addEventListener('click', appInitRuntime.handleLogout);
document.getElementById('btn-back-to-dashboard').addEventListener('click', showProjectsWorkspace);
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
document.getElementById('btn-notifications').addEventListener('click', () => toggleNotificationsPanel());
document.getElementById('btn-notif-mark-read').addEventListener('click', markAllNotificationsRead);
document.getElementById('btn-notif-clear').addEventListener('click', clearNotifications);
document.addEventListener('click', ({ target }) => {
  if (notificationsOpen && !target.closest('#notifications-panel, #btn-notifications')) toggleNotificationsPanel(false);
});
headerSearchRuntime?.bindDom?.();
settingsRuntime.bindDom();
projectMembersDomainRuntime?.bindDom?.();
document.getElementById('btn-email-shared-attach')?.addEventListener('click', () => {
  void sendCollaborativeAttachEmail();
});
document.getElementById('btn-email-project-status')?.addEventListener('click', () => sendProjectStatusEmail(false));
document.getElementById('btn-email-project-complete')?.addEventListener('click', () => sendProjectStatusEmail(true));
bindProjectDiscussion();
bindHierarchyDragAndDrop();
// Documents cités dans un texte.
document.addEventListener('click', (event) => {
  const link = event.target instanceof Element && event.target.closest('[data-open-doc-ref], [data-download-doc-ref]');
  if (!link) return;
  event.preventDefault();
  event.stopPropagation();
  const { openDocRef, downloadDocRef } = link.dataset;
  void (openDocRef ? openDocumentByRef(openDocRef) : downloadDocumentByRef(downloadDocRef));
});

document.getElementById('btn-edit-user-name').addEventListener('click', () => { void openSettingsPage('profil'); });

// Task modal
initQuickEntryBars();
myDay.bindDom();
home.bindDom();
news.bindDom();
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

/** Le contenu défile dans sa zone : sans élément choisi, ou depuis le menu et l'en-tête, le clavier la fait défiler comme il ferait défiler la page. */
document.addEventListener('keydown', (event) => {
  const { key, target } = event;
  if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || document.querySelector('dialog[open], :popover-open')) return;
  if (target !== document.body && !(target instanceof Element && target.closest('.sidebar, .topbar') && !target.matches('input, select, textarea'))) return;
  const content = document.querySelector('.content');
  const page = content.clientHeight * 0.9;
  const steps = { PageDown: page, PageUp: -page, Home: -content.scrollHeight, End: content.scrollHeight, ArrowDown: 40, ArrowUp: -40 };
  const step = key === ' ' && target === document.body ? (event.shiftKey ? -page : page) : steps[key];
  if (!step) return;
  event.preventDefault();
  content.scrollBy({ top: step });
});

document.getElementById('message-input').addEventListener('keydown', async (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    await sendMessage();
  }
});
document.addEventListener('keydown', async (e) => {
  const key = String(e.key || '').toLowerCase();
  if (!(e.ctrlKey || e.metaKey) || key !== 'k') return;
  // Dans un éditeur de texte riche, Ctrl + K insère un lien.
  if (e.target instanceof HTMLElement && e.target.closest('[contenteditable="true"], .ql-editor')) return;
  e.preventDefault();
  if (!window.TaskMDACrypto.isUnlocked() || document.querySelector('dialog[open]')) return;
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
    toggleComposerPanel('emoji-picker', false);
    shellUiRuntime?.closeMobileSidebar?.();
  }
});

// Project views
document.addEventListener('click', ({ target }) => {
  if (!projectReactionPickerMessageId || target.closest?.('.discussion-reaction-picker, .discussion-react-trigger-btn')) return;
  projectReactionPickerMessageId = '';
  if (currentProjectState) renderMessages(currentProjectState.messages || []);
});
globalEmailRuntime?.bindDom();

// Actions des boutons écrits avec `callAttrs`. Rien d'autre ne peut être lancé depuis le HTML.
const PAGE_ACTIONS = {
  openNotification, handleNotificationAction, toggleDashboardQuickLinks, focusElementById,
  toggleProjectMessageReaction, toggleProjectReactionPicker, setProjectMessageReply, startEditMessage, saveEditedMessage, cancelEditMessage, deleteMessage,
  inviteProjectMember, removeProjectMember, sendInvitationEmail, updateInviteStatus, selectProjectGroup, deleteProjectGroup, removeProjectTheme,
  createProjectEpic, editProjectEpicPrompt, deleteProjectEpic, createProjectFeature, openProjectFeatureEditor, cancelProjectFeatureEditor, saveProjectFeatureEditor, deleteProjectFeature,
  moveFeatureToEpicQuick, moveTaskToFeatureQuick
};
document.addEventListener('click', ({ target }) => {
  const { call, args } = target.closest?.('[data-call]')?.dataset || {};
  if (call && Object.hasOwn(PAGE_ACTIONS, call)) void PAGE_ACTIONS[call](...JSON.parse(args));
});
document.addEventListener('change', ({ target }) => {
  if (target.dataset?.memberRole) void setProjectMemberRole(target.dataset.memberRole, target.value);
});
document.addEventListener('input', ({ target }) => {
  if (target.matches?.('[data-message-draft]')) editingMessageDraft = target.value;
});

// Image jointe à un message, enregistrée dans le message même.
document.addEventListener('click', (event) => {
  const link = event.target.closest?.('a.message-attachment-chip');
  if (!link) return;
  event.preventDefault();
  void downloadDataUrl(link.href, link.download, 'image/');
});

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

// ============================================================================
// STARTUP
// ============================================================================

// La base est lue avant le déverrouillage : elle porte la configuration de la clé qui l'a chiffrée.
const withDatabase = (action) => async (...args) => {
  await initDatabase();
  return action(...args);
};
window.TaskMDACrypto.useLocalDatabase({
  readKeyConfig: withDatabase(readKeyConfig),
  writeKeyConfig: withDatabase(writeKeyConfig),
  reencrypt: withDatabase(reencryptDatabase)
});

// Mot de passe changé dans un autre onglet : la clé de celui-ci n'ouvre plus rien.
window.addEventListener('storage', ({ key }) => {
  if (window.TaskMDACrypto.isSaltKey(key) && window.TaskMDACrypto.isUnlocked()) location.reload();
});

appInitRuntime.startApp();

debugLog('NEXUS MDA loaded');
