(function initTaskMdaAppInitModule(global) {
  'use strict';

  function createModule(options) {
    const opts = options || {};
    const { state } = opts;

    async function initApp() {
      opts.debugLog?.('Initializing NEXUS MDA...');

      try {
        await opts.runWithLoading(prepare);
        opts.showMainContent?.();
        opts.startIconButtonTitleObserver?.();
        opts.showDashboard?.();
        opts.updateSyncStatus?.('disconnected');
        await opts.tryConnectSavedFolder?.();
        if (!opts.isFileSystemSupported?.()) {
          opts.showToast?.('File System Access API non supporté: visibilité privée uniquement');
        }
        opts.debugLog?.('App initialized');
      } catch (error) {
        console.error('Init error:', error);
        await global.TaskMDAUI.tell('NEXUS ne peut pas s’ouvrir', `${error.message}\n\nVos données ne sont pas touchées. Libérez de la place sur le disque si besoin ; la page va se recharger.`);
        location.reload();
      }
    }

    /** Données et réglages lus avant le premier affichage. */
    async function prepare() {
      const { config = {} } = (global.TaskMDACrypto.isUnlocked() && await global.TaskMDACrypto.loadEncryptedData()) || {};
      ['userId', 'clientId'].forEach((key) => { if (config[key]) localStorage.setItem(key, config[key]); });

      await opts.initDatabase?.();
      await opts.encryptPlainRows?.();
      await opts.refreshGlobalTaxonomyCache?.();

      const currentUser = await opts.initializeCurrentUser?.();
      state.setCurrentUser(currentUser);
      // Avant tout affichage : un projet peut n'être accessible que par sa clé partagée.
      await opts.refreshLocalSharedKeyProjectIds?.();
      const rebuilt = await opts.recoverLocalProjectsFromEvents();
      if (rebuilt) opts.showToast?.(`${rebuilt} projet(s) restauré(s) localement`);
      await opts.refreshCurrentUserIdAliases?.();
      opts.refreshGlobalMessageHiddenGroupsForCurrentUser?.();
      await opts.refreshDirectoryFromKnownSources?.();
      if (config.userName && currentUser) {
        currentUser.name = config.userName;
        state.setCurrentUser(currentUser);
      }
      if (config.userIdHistory?.length) opts.saveUserIdHistory([...opts.loadUserIdHistory(), ...config.userIdHistory]);
      await opts.refreshCurrentUserIdAliases?.();
      await opts.loadAppBrandingConfig?.();
      await opts.loadViewOptions?.();
      opts.updateUserInfo?.();
      await opts.loadNotifications?.();
      state.setNotifiedCollaboratorEventIds(opts.loadNotifiedEventIds?.() || new Set());
      state.setDueReminderMemory(opts.loadReminderMemory?.() || {});
      opts.renderNotifications?.();
      opts.warnAboutRecoveryKey?.();

      await opts.saveEncryptedConfig?.();
    }

    async function handleSelectFolder() {
      try {
        const handle = await opts.selectSharedFolder?.();
        const shouldReload = await opts.askCollaborativeReload?.('liaison manuelle');
        await opts.runWithLoading(() => opts.connectSharedFolderHandle(handle, true, { rebuildLocal: shouldReload }));
      } catch (error) {
        if (error?.name === 'AbortError') {
          console.info("Selection de dossier annulee par l'utilisateur.");
          opts.showToast?.('Sélection du dossier annulée');
          return;
        }

        console.error('Error:', error);
        opts.showToast?.(error?.name === 'NotFoundError' ? 'Le dossier partagé ne répond pas, ou n’existe plus' : `Erreur dossier partagé: ${error.message}`);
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
        await opts.closeTaskSheet();
        await global.TaskMDAUI.settleUndo();
        opts.closeMobileSidebar?.();
        opts.toggleNotificationsPanel?.(false);
        opts.stopPolling?.();
        opts.stopDueReminders?.();
        opts.stopBackupReminders?.();
        opts.stopTaskAutoArchiveScheduler();
        global.TaskMdaFileWatcher.stopAll();
        state.resetSessionState();

        global.TaskMDACrypto.lock();
        global.TaskMDACrypto.showLockScreen('unlock');
        const lockBtn = document.getElementById('lockBtn');
        if (lockBtn) {
          lockBtn.onclick = () => {
            global.TaskMDACrypto.submitPassword(async () => {
              opts.askFolderAccessOnLogin();
              await initApp();
            });
          };
        }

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
              opts.askFolderAccessOnLogin();
              if (!hasSalt) {
                opts.showRecoveryKeyInstructions?.(result?.recoveryCode || '', 'Clé de récupération initiale');
              }
              await initApp();
              if (!hasSalt && restoreFile) await opts.restoreBackupFile?.(restoreFile);
            });
          };
        }
      }
    }

    return {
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
