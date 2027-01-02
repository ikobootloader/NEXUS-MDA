/**
 * Dernier script : relie les boutons et les raccourcis, puis démarre l'application.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

// ============================================================================
// EVENT LISTENERS
// ============================================================================

document.getElementById('btn-theme-toggle').addEventListener('click', () => {
  toggleTheme();
  void renderGlobalSettings();
});
document.getElementById('btn-open-app-help').addEventListener('click', helpRuntime.open);

// UI Global Dashboard & Tasks
document.getElementById('btn-reopen-folder').addEventListener('click', reopenSharedFolder);
document.getElementById('btn-link-folder').addEventListener('click', linkSharedFolder);
document.getElementById('btn-unlink-folder').addEventListener('click', unlinkSharedFolder);
document.getElementById('project-invitations').addEventListener('click', answerInvitation);
document.getElementById('btn-user-logout').addEventListener('click', logout);
document.getElementById('btn-back-to-dashboard').addEventListener('click', showProjectsWorkspace);
document.getElementById('btn-edit-project').addEventListener('click', () => projectSheetRuntime.open(currentProjectId));
document.getElementById('btn-create-project').addEventListener('click', () => projectSheetRuntime.compose());
document.getElementById('btn-mark-project-done').addEventListener('click', () => toggleProjectDone(currentProjectId));
document.getElementById('btn-pin-project').addEventListener('click', () => toggleHomePinnedProject(currentProjectId));
document.getElementById('btn-delete-project').addEventListener('click', () => deleteCurrentProject());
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
bindShellNavigation();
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
bindHeaderSearch();
settingsRuntime.bindDom();
projectMembersDomainRuntime.bindDom();
document.getElementById('btn-email-shared-attach').addEventListener('click', () => {
  void sendCollaborativeAttachEmail();
});
document.getElementById('btn-email-project-status').addEventListener('click', () => sendProjectStatusEmail(false));
document.getElementById('btn-email-project-complete').addEventListener('click', () => sendProjectStatusEmail(true));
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

document.getElementById('global-import-tasks-file').addEventListener('change', async (e) => {
  const [file] = e.target.files;
  if (!file) return;
  try {
    await importTasksFromJSON(JSON.parse(await file.text()));
  } catch (error) {
    showToast(`❌ Erreur d'import: ${error.message}`);
  }
  e.target.value = '';
});

// Send message
document.getElementById('btn-send-message').addEventListener('click', async () => {
  await sendMessage();
});
document.getElementById('btn-delete-project-conversation').addEventListener('click', async () => {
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
  const { width, height } = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(event.clientX + 8, window.innerWidth - width - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(event.clientY + 8, window.innerHeight - height - 8))}px`;
});
document.addEventListener('click', ({ target }) => { if (!target.closest?.('#task-title-context-menu')) hideTaskTitleContextMenu(); });
document.addEventListener('scroll', hideTaskTitleContextMenu, true);
document.addEventListener('keydown', ({ key }) => { if (key === 'Escape') hideTaskTitleContextMenu(); });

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
    closeMobileSidebar();
  }
});

// Project views
document.addEventListener('click', ({ target }) => {
  if (!projectReactionPickerMessageId || target.closest?.('.discussion-reaction-picker, .discussion-react-trigger-btn')) return;
  projectReactionPickerMessageId = '';
  if (currentProjectState) renderMessages(currentProjectState.messages || []);
});
globalEmailRuntime.bindDom();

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

// Fichier joint à un message : dans le dossier partagé, ou dans le message même. Jamais un lien, qui échapperait au contrôle des programmes.
document.addEventListener('click', ({ target }) => {
  const { attachmentPath, attachmentData, attachmentName, attachmentType } = target.closest?.('.message-attachment-chip')?.dataset || {};
  if (attachmentPath) void openStoredAttachmentFromPath(attachmentPath, attachmentName, attachmentType);
  else if (attachmentData) void downloadDataUrl(attachmentData, attachmentName, attachmentType);
});

updateProjectReplyComposerUi();
initProjectDescriptionEditors();
document.getElementById('btn-archive-project').addEventListener('click', () => archiveProject(currentProjectId, 'me'));
document.getElementById('btn-archive-project-all').addEventListener('click', () => archiveProject(currentProjectId, 'all'));
document.getElementById('btn-restore-project').addEventListener('click', () => restoreProject(currentProjectId));

// ============================================================================
// STARTUP
// ============================================================================

/** Ouvre la session déverrouillée : données et réglages, puis accueil. */
async function openApp() {
  try {
    await runWithLoading(prepareSession);
    showMainContent();
    startIconButtonTitleObserver();
    showDashboard();
    updateSyncStatus('disconnected');
    startAbsenceWatch();
    await resumeTyped();
    await tryConnectSavedFolder();
    if (!isFileSystemSupported()) showToast('Ce navigateur ne sait pas relier un dossier partagé : vos données restent sur ce poste');
  } catch (error) {
    console.error('Init error:', error);
    await window.TaskMDAUI.tell('NEXUS ne peut pas s’ouvrir', `${error.message}\n\nVos données ne sont pas touchées. Libérez de la place sur le disque si besoin ; la page va se recharger.`);
    location.reload();
  }
}

/** Données et réglages lus avant le premier affichage. */
async function prepareSession() {
  const { config = {} } = await window.TaskMDACrypto.loadEncryptedData() || {};
  ['userId', 'clientId'].forEach((key) => { if (config[key]) localStorage.setItem(key, config[key]); });
  await initDatabase();
  await encryptPlainRows(config.hasPlainRowsDone);
  await refreshGlobalTaxonomyCache();
  currentUser = await initializeCurrentUser();
  // Avant tout affichage : un projet peut n'être accessible que par sa clé partagée.
  await refreshLocalSharedKeyProjectIds();
  const rebuilt = await recoverLocalProjectsFromEvents();
  if (rebuilt) showToast(`${rebuilt} projet(s) restauré(s) localement`);
  await refreshCurrentUserIdAliases();
  refreshGlobalMessageHiddenGroupsForCurrentUser();
  await refreshDirectoryFromKnownSources();
  if (config.userName) currentUser.name = config.userName;
  if (config.userIdHistory?.length) saveUserIdHistory([...loadUserIdHistory(), ...config.userIdHistory]);
  await refreshCurrentUserIdAliases();
  await loadAppBrandingConfig();
  await extensionsRuntime.startAll();
  await loadViewOptions();
  updateUserInfo();
  await loadNotifications();
  notifiedCollaboratorEventIds = loadNotifiedEventIds() || new Set();
  dueReminderMemory = loadReminderMemory() || {};
  renderNotifications();
  warnAboutRecoveryKey();
  await saveEncryptedConfig();
}

async function linkSharedFolder() {
  try {
    const handle = await selectSharedFolder();
    const rebuildLocal = await askCollaborativeReload('liaison manuelle');
    await runWithLoading(() => connectSharedFolderHandle(handle, true, { rebuildLocal }));
  } catch (error) {
    if (error.name === 'AbortError') {
      showToast('Sélection du dossier annulée');
      return;
    }
    console.error('Shared folder not linked:', error);
    showToast(error.name === 'NotFoundError' ? 'Le dossier partagé ne répond pas, ou n’existe plus' : `Erreur dossier partagé: ${error.message}`);
  }
}

async function unlinkSharedFolder() {
  try {
    await disconnectSharedFolder();
  } catch (error) {
    console.error('Shared folder not unlinked:', error);
    showToast(`Erreur déconnexion dossier: ${error.message}`);
  }
}

/** Rien de déchiffré ne reste dans la page, dans une fenêtre d'impression ni en mémoire. */
function closeSession() {
  printWindows.forEach((popup) => popup.close());
  stopBackgroundWork();
  window.TaskMDACrypto.lock();
  location.reload();
}

async function logout() {
  if (!await window.TaskMDAUI.askConfirm("Se déconnecter de l'application maintenant ?", { confirmLabel: 'Se déconnecter' })) return;
  try {
    await closeOtherSheets(); // elles terminent leurs enregistrements
    await window.TaskMDAUI.settleUndo();
    closeSession();
  } catch (error) {
    console.error('Logout error:', error);
    showToast(`Erreur déconnexion: ${error.message}`);
  }
}

function bindLockScreen() {
  // Premier lancement : sauvegarde à restaurer, importée une fois le mot de passe de ce poste créé.
  const restoreInput = document.getElementById('lock-restore-input');
  document.getElementById('lock-restore-btn').addEventListener('click', () => restoreInput.click());
  restoreInput.addEventListener('change', () => {
    const info = document.getElementById('lock-restore-info');
    const [file] = restoreInput.files;
    info.textContent = file ? `${file.name} sera restaurée. Créez d'abord ci-dessus le mot de passe de ce poste ; celui de la sauvegarde sera demandé ensuite.` : '';
    info.classList.toggle('hidden', !file);
  });
  document.getElementById('lockBtn').onclick = () => window.TaskMDACrypto.submitPassword(async ({ isNewUser, recoveryCode, isWeak }) => {
    askFolderAccessOnLogin();
    if (isNewUser) showRecoveryKeyInstructions(recoveryCode, 'Clé de récupération initiale');
    await openApp();
    if (isWeak) warnAboutWeakPassword();
    if (isNewUser && restoreInput.files[0]) await restoreBackupFile(restoreInput.files[0]);
  });
  window.addEventListener('taskmda-crypto-recovered', openApp);
  window.TaskMDACrypto.initCryptoUI();
  window.TaskMDACrypto.showLockScreen(window.TaskMDACrypto.hasSalt() ? 'unlock' : 'create');
  explainAbsenceLock();
}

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

/**
 * Pour pouvoir rouvrir un onglet, Chrome écrit en clair sur le disque le contenu de tout champ affiché, même un mot de passe montré.
 * `autocomplete="off"` l'en empêche : il est posé sur chaque champ dès qu'il entre dans la page.
 */
function keepFieldsOffDisk() {
  const protect = (root) => root.querySelectorAll('input, select, textarea').forEach((field) => { if (!field.autocomplete) field.autocomplete = 'off'; });
  protect(document);
  new MutationObserver((changes) => new Set(changes.map(({ target }) => target)).forEach(protect)).observe(document, { childList: true, subtree: true });
}

window.closeScripts();
keepFieldsOffDisk();
initTheme();
bindLockScreen();
