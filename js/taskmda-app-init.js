(function initTaskMdaAppInitModule(global) {
  'use strict';

  function createModule(options) {
    const opts = options || {};
    const state = opts.state || {};

    function setCurrentUser(value) {
      if (typeof state.setCurrentUser === 'function') state.setCurrentUser(value);
    }

    const getCurrentUser = (global.TaskMDACoreUtils && typeof global.TaskMDACoreUtils.createStateAccessors === 'function')
      ? global.TaskMDACoreUtils.createStateAccessors(state).getCurrentUser
      : () => (typeof state.getCurrentUser === 'function' ? state.getCurrentUser() : null);

    function setNotifiedCollaboratorEventIds(value) {
      if (typeof state.setNotifiedCollaboratorEventIds === 'function') {
        state.setNotifiedCollaboratorEventIds(value);
      }
    }

    function setDueReminderMemory(value) {
      if (typeof state.setDueReminderMemory === 'function') state.setDueReminderMemory(value);
    }

    function resetSessionState() {
      if (typeof state.resetSessionState === 'function') state.resetSessionState();
    }

    async function initApp() {
      opts.debugLog?.('Initializing NEXUS MDA...');

      try {
        opts.showLoading?.(true);

        if (global.TaskMDACrypto && global.TaskMDACrypto.isUnlocked()) {
          const encryptedData = await global.TaskMDACrypto.loadEncryptedData();
          if (encryptedData && encryptedData.config) {
            if (encryptedData.config.userId) {
              localStorage.setItem('userId', encryptedData.config.userId);
            }
            if (encryptedData.config.clientId) {
              localStorage.setItem('clientId', encryptedData.config.clientId);
            }
          }
        }

        await opts.initDatabase?.();
        await opts.refreshGlobalTaxonomyCache?.();

        const currentUser = await opts.initializeCurrentUser?.();
        setCurrentUser(currentUser);
        // Avant tout affichage : un projet peut n'être accessible que par sa clé partagée.
        await opts.refreshLocalSharedKeyProjectIds?.();
        const recoveryStats = await opts.recoverLocalProjectsFromEvents?.();
        if ((recoveryStats?.rebuilt || 0) > 0) {
          opts.showToast?.(`${recoveryStats.rebuilt} projet(s) restauré(s) localement`);
        }
        await opts.refreshCurrentUserIdAliases?.();
        opts.refreshGlobalMessageHiddenGroupsForCurrentUser?.();
        await opts.upsertDirectoryUser?.({
          userId: currentUser?.userId,
          name: currentUser?.name,
          source: 'current_user',
          lastSeenAt: Date.now()
        });
        await opts.refreshDirectoryFromKnownSources?.();
        if (global.TaskMDACrypto && global.TaskMDACrypto.isUnlocked()) {
          const encryptedData = await global.TaskMDACrypto.loadEncryptedData();
          if (encryptedData?.config?.userName && currentUser) {
            currentUser.name = encryptedData.config.userName;
            setCurrentUser(currentUser);
          }
          const encryptedHistory = Array.isArray(encryptedData?.config?.userIdHistory)
            ? encryptedData.config.userIdHistory
            : [];
          if (encryptedHistory.length > 0) {
            try {
              const existing = JSON.parse(localStorage.getItem('taskmda_user_id_history') || '[]');
              const merged = Array.from(new Set([...(Array.isArray(existing) ? existing : []), ...encryptedHistory]
                .map((id) => String(id || '').trim())
                .filter(Boolean)));
              localStorage.setItem('taskmda_user_id_history', JSON.stringify(merged));
            } catch (_) {
              localStorage.setItem(
                'taskmda_user_id_history',
                JSON.stringify(Array.from(new Set(encryptedHistory.map((id) => String(id || '').trim()).filter(Boolean))))
              );
            }
          }
          await opts.refreshCurrentUserIdAliases?.();
        }
        await opts.loadAppBrandingConfig?.({ ensureRemote: false });
        await opts.loadViewOptions?.();
        await opts.loadUxMetrics?.();
        opts.updateUserInfo?.();
        opts.loadNotifications?.();
        setNotifiedCollaboratorEventIds(opts.loadNotifiedEventIds?.() || new Set());
        setDueReminderMemory(opts.loadReminderMemory?.() || {});
        opts.renderNotifications?.();

        await opts.saveEncryptedConfig?.();
        opts.showMainContent?.();
        opts.startIconButtonTitleObserver?.();
        opts.showDashboard?.();
        opts.updateSyncStatus?.('disconnected');
        await opts.tryConnectSavedFolder?.();
        if (!opts.isFileSystemSupported?.()) {
          opts.showToast?.('File System Access API non supporté: visibilité privée uniquement');
        }
        opts.showLoading?.(false);
        opts.debugLog?.('App initialized');
        return;
      } catch (error) {
        console.error('Init error:', error);
        opts.showSetupError?.(`Erreur: ${error.message}`);
        opts.showLoading?.(false);
      }
    }

    async function handleSelectFolder() {
      try {
        opts.showLoading?.(true);
        const handle = await opts.selectSharedFolder?.();
        const shouldReload = await opts.askCollaborativeReload?.('liaison manuelle');
        await opts.connectSharedFolderHandle?.(handle, true, { rebuildLocal: shouldReload });
        opts.showLoading?.(false);
      } catch (error) {
        if (error?.name === 'AbortError') {
          console.info("Selection de dossier annulee par l'utilisateur.");
          opts.showToast?.('Sélection du dossier annulée');
          opts.showLoading?.(false);
          return;
        }

        console.error('Error:', error);
        opts.showToast?.(`Erreur dossier partagé: ${error.message}`);
        opts.showLoading?.(false);
      }
    }

    async function handleContinueWithoutFolder() {
      try {
        await opts.disconnectSharedFolder?.();
      } catch (error) {
        console.error('Error:', error);
        opts.showToast?.(`Erreur déconnexion dossier: ${error.message}`);
      }
    }

    async function handleLogout() {
      if (!await global.TaskMDAUI.askConfirm("Se déconnecter de l'application maintenant ?", { confirmLabel: 'Se déconnecter' })) return;
      try {
        await global.TaskMDAUI.settleUndo();
        opts.closeMobileSidebar?.();
        opts.toggleNotificationsPanel?.(false);
        opts.stopPolling?.();
        opts.stopDueReminders?.();
        opts.stopBackupReminders?.();
        resetSessionState();

        if (global.TaskMDACrypto) {
          if (typeof global.TaskMDACrypto.lock === 'function') {
            global.TaskMDACrypto.lock();
          }
          global.TaskMDACrypto.showLockScreen('unlock');
          const lockBtn = document.getElementById('lockBtn');
          if (lockBtn) {
            lockBtn.onclick = () => {
              global.TaskMDACrypto.submitPassword(async () => {
                await initApp();
              });
            };
          }
        }

        document.getElementById('setup-screen')?.classList.add('hidden');
        document.getElementById('main-content')?.classList.add('hidden');
      } catch (error) {
        console.error('Logout error:', error);
        opts.showToast?.(`Erreur déconnexion: ${error.message}`);
      }
    }

    function startApp() {
      opts.initTheme?.();
      if (!opts.checkDependencies?.()) return;

      if (global.TaskMDACrypto) {
        global.TaskMDACrypto.initCryptoUI();
        global.addEventListener('taskmda-crypto-recovered', async () => {
          await initApp();
        });

        const hasSalt = global.TaskMDACrypto.hasSalt();
        global.TaskMDACrypto.showLockScreen(hasSalt ? 'unlock' : 'create');
        // Premier lancement : sauvegarde à restaurer, importée une fois le mot de passe de ce poste créé.
        let restoreFile = null;
        const restoreInput = document.getElementById('lock-restore-input');
        document.getElementById('lock-restore-btn')?.addEventListener('click', () => restoreInput?.click());
        restoreInput?.addEventListener('change', () => {
          restoreFile = restoreInput.files?.[0] || null;
          const info = document.getElementById('lock-restore-info');
          if (!info) return;
          info.textContent = restoreFile
            ? `${restoreFile.name} sera restaurée. Créez d'abord ci-dessus le mot de passe de ce poste ; celui de la sauvegarde sera demandé ensuite.`
            : '';
          info.classList.toggle('hidden', !restoreFile);
        });
        const lockBtn = document.getElementById('lockBtn');
        if (lockBtn) {
          lockBtn.onclick = () => {
            global.TaskMDACrypto.submitPassword(async (result) => {
              if (!hasSalt && result && !result.isNewUser) return;
              if (!hasSalt) {
                opts.showRecoveryKeyInstructions?.(result?.recoveryCode || '', 'Clé de récupération initiale');
              }
              await initApp();
              if (!hasSalt && restoreFile) await opts.restoreBackupFile?.(restoreFile);
            });
          };
        }
      } else {
        console.warn('Crypto module not loaded, starting without encryption');
        initApp();
      }
    }

    return {
      initApp,
      handleSelectFolder,
      handleContinueWithoutFolder,
      handleLogout,
      startApp
    };
  }

  global.TaskMDAAppInit = {
    createModule
  };
}(window));
