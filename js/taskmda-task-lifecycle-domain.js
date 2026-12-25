(function initTaskMdaTaskLifecycleDomainModule(global) {
  'use strict';

  function createModule(options) {
    const opts = options || {};
    const state = opts.state || {};

    const stateAccessors = (global.TaskMDACoreUtils && typeof global.TaskMDACoreUtils.createStateAccessors === 'function')
      ? global.TaskMDACoreUtils.createStateAccessors(state)
      : null;
    const getCurrentProjectId = stateAccessors
      ? stateAccessors.getCurrentProjectId
      : () => (typeof state.getCurrentProjectId === 'function' ? state.getCurrentProjectId() : null);
    const getCurrentUser = stateAccessors
      ? stateAccessors.getCurrentUser
      : () => (typeof state.getCurrentUser === 'function' ? state.getCurrentUser() : null);

    function getPendingTaskConvertRef() {
      return typeof state.getPendingTaskConvertRef === 'function' ? state.getPendingTaskConvertRef() : null;
    }

    function setPendingTaskConvertRef(value) {
      if (typeof state.setPendingTaskConvertRef === 'function') state.setPendingTaskConvertRef(value || null);
    }

    function normalizeTaskThemeValue(rawValue, fallback = 'General') {
      if (typeof opts.normalizeTaskThemeValue === 'function') {
        return opts.normalizeTaskThemeValue(rawValue, fallback);
      }
      const tokens = String(rawValue || '')
        .split(/[;\n,|]+/g)
        .map((value) => String(value || '').trim())
        .filter(Boolean);
      const unique = Array.from(new Set(tokens.map((token) => token.toLowerCase())))
        .map((lower) => tokens.find((token) => token.toLowerCase() === lower))
        .filter(Boolean);
      if (!unique.length) return String(fallback || 'General').trim() || 'General';
      return unique.join('; ');
    }

    /**
     * Crée la tâche préparée dans la fiche.
     * @returns {Promise<object|null>} résultat de l'API, ou `null` si la création est refusée.
     */
    async function createTask(draft, projectId) {
      const { linkedDocIds, groupChoice, workflowTaskId, attachments, sharingMode, ...fields } = draft;
      const stateSnapshot = projectId ? await opts.getProjectState(projectId) : null;
      if (projectId && !opts.canCreateTaskInProject(stateSnapshot)) {
        opts.showToast('Action non autorisée');
        return null;
      }
      fields.theme = normalizeTaskThemeValue(fields.theme, 'General');
      const saved = await opts.runWithLoading(async () => {
        if (groupChoice) {
          const joined = await opts.joinTaskGroup(projectId, groupChoice);
          if (!joined) return null;
          Object.assign(fields, joined);
        }
        try {
          fields.attachments = await opts.storeTaskFiles(attachments, { projectId, theme: fields.theme });
        } catch (error) {
          opts.showToast(`Fichier non joint : ${error.message}`);
          return null;
        }
        return projectId
          ? opts.tasksApi.create(fields, { projectId })
          : opts.tasksApi.create({ ...fields, sharingMode, archivedAt: null });
      });
      if (!saved?.ok) return null;

      const { task } = saved;
      if (projectId) {
        for (const docId of linkedDocIds) {
          const linkedTaskIds = stateSnapshot.documents.find((doc) => doc.docId === docId)?.linkedTaskIds || [];
          await opts.linkTaskDocument(projectId, docId, [...linkedTaskIds, task.taskId]);
        }
        opts.addNotification('Tâche', 'Nouvelle tâche créée', projectId, {
          targetType: 'task',
          targetId: task.taskId,
          targetView: 'list',
          linkLabel: 'Ouvrir la tâche'
        });
        return saved;
      }
      if (workflowTaskId) await opts.linkWorkflowTask(task, workflowTaskId);
      await announceStandaloneTask(saved);
      if (sharingMode === 'shared' && !opts.isLinkedToSharedFolder()) {
        opts.showToast('L’équipe la verra dès qu’un dossier partagé sera relié');
      }
      opts.addNotification('Tâche', 'Nouvelle tâche hors projet créée', null, {
        targetType: 'task',
        targetId: task.id,
        targetView: 'global-tasks',
        linkLabel: 'Ouvrir les tâches'
      });
      return saved;
    }

    /** Annonce la tâche dans le Fil d'info ; une tâche privée n'est annoncée que sur ce poste. */
    async function announceStandaloneTask({ task, ref }) {
      const me = getCurrentUser();
      const announce = opts.isLinkedToSharedFolder() && task.sharingMode === 'shared';
      const post = {
        postId: `auto-standalone-task-${task.id}`,
        authorUserId: me.userId,
        authorName: me.name || opts.fallbackDirectoryName(me.userId),
        content: `Nouvelle tâche créée: ${task.title}\nProjet: Hors projet`,
        mentions: [],
        refs: [{ type: 'task', id: ref, label: `${task.title} • Hors projet` }],
        createdAt: task.createdAt,
        source: announce ? 'shared' : 'local',
        isAuto: true,
        autoKind: 'task-created',
        sourceEventId: `standalone:${task.id}`
      };
      await opts.putEncrypted('globalPosts', post, 'postId');
      opts.addKnownGlobalPostId(post.postId);
      if (announce) await opts.shareGlobalFeedPost(post);
      if (opts.getWorkspaceMode() === 'global' && opts.getGlobalWorkspaceView() === 'feed') await opts.renderGlobalFeed();
    }

    /** Renvoie `false` si le changement est refusé. */
    async function setProjectTaskStatus(taskId, status) {
      const projectId = getCurrentProjectId();
      const updated = await opts.tasksApi.setStatus({ projectId, taskId }, status);
      if (!updated.ok || updated.unchanged) return updated.ok;
      const { transition } = updated;
      if (transition.recurringRolloverApplied && transition.nextDueDate) {
        opts.offerTaskUndo('🔁 Tâche récurrente replanifiée au ' + (opts.formatDate?.(transition.nextDueDate) || ''), updated);
      } else {
        opts.offerTaskUndo(status === 'termine' ? '✅ Tâche marquée comme réalisée' : '✅ Statut mis à jour', updated);
      }
      await opts.refreshTaskViews(updated);
      return true;
    }

    async function deleteTask(taskId) {
      const projectId = getCurrentProjectId();
      if (!projectId) return;
      const removed = await opts.tasksApi.removeLater({ projectId, taskId });
      if (!removed.ok) return;
      opts.offerTaskUndo('✅ Tâche supprimée', removed);
      opts.addNotification?.('Tâche', 'Une tâche a été supprimée', projectId, { targetView: 'list', linkLabel: 'Ouvrir le projet' });
      await opts.refreshTaskViews(removed);
    }

    async function archiveTask(taskId) {
      const projectId = getCurrentProjectId();
      if (!projectId) return;
      const archived = await opts.tasksApi.archive({ projectId, taskId });
      if (!archived.ok) return;
      opts.offerTaskUndo('✅ Tâche archivée', archived);
      await opts.refreshTaskViews(archived);
    }

    async function toggleSubtask(taskId, subtaskId, done) {
      const projectId = getCurrentProjectId();
      if (!projectId) return;
      const stateSnapshot = await opts.getProjectState?.(projectId);
      const task = stateSnapshot?.tasks?.find((t) => t.taskId === taskId);
      if (!task) return;
      const subtasks = (task.subtasks || []).map((st) => st.id === subtaskId ? { ...st, done } : st);
      const saved = await opts.tasksApi.update({ projectId, taskId }, { subtasks }, { label: 'Mise à jour sous-tâche' });
      if (!saved.ok) return;
      await opts.refreshTaskViews(saved);
    }

    async function removeAttachment(taskId, attachmentIndex) {
      const normalizedTaskId = String(taskId || '').trim();
      const normalizedIndex = Number.parseInt(String(attachmentIndex), 10);
      if (!normalizedTaskId || !Number.isFinite(normalizedIndex) || normalizedIndex < 0) return;

      const projectId = getCurrentProjectId();
      if (!projectId) return;

      const stateSnapshot = await opts.getProjectState?.(projectId);
      const task = stateSnapshot?.tasks?.find((t) => t.taskId === normalizedTaskId);
      if (!task) return;
      if (!opts.canEditTaskInProject?.(task, stateSnapshot)) {
        opts.showToast?.('Action non autorisée');
        return;
      }

      const attachments = [...(task.attachments || [])];
      if (normalizedIndex >= attachments.length) return;
      attachments.splice(normalizedIndex, 1);

      const saved = await opts.tasksApi.update({ projectId, taskId: normalizedTaskId }, { attachments });
      if (!saved.ok) return;
      opts.showToast?.('Document supprimé');
      await opts.showProjectDetail?.(projectId);
    }

    async function confirmTaskConvertFromModal() {
      const taskRef = getPendingTaskConvertRef();
      if (!taskRef) {
        opts.closeTaskConvertModal?.();
        return;
      }
      const projectNameInput = document.getElementById('task-convert-project-name');
      const projectName = String(projectNameInput?.value || '').trim();
      const sharingMode = opts.normalizeSharingMode?.(
        document.getElementById('task-convert-mode')?.value || 'private',
        'private'
      ) || 'private';
      const archiveSource = !!document.getElementById('task-convert-archive-source')?.checked;
      const openProjectAfterConvert = !!document.getElementById('task-convert-open-project')?.checked;
      const errorEl = document.getElementById('task-convert-error');
      if (!projectName) {
        if (errorEl) errorEl.classList.remove('hidden');
        projectNameInput?.focus();
        return;
      }
      if (errorEl) errorEl.classList.add('hidden');
      opts.closeTaskConvertModal?.();
      await opts.convertTaskToProject?.(taskRef, {
        __fromModal: true,
        projectName,
        sharingMode,
        archiveSource,
        openProjectAfterConvert
      });
    }

    function handleTaskConvertNameKeydown(event) {
      if (String(event?.key || '') !== 'Enter') return;
      event.preventDefault();
      const confirmBtn = document.getElementById('btn-task-convert-confirm');
      if (confirmBtn) {
        confirmBtn.click();
        return;
      }
      void confirmTaskConvertFromModal();
    }

    function closeTaskConvertModal() {
      const modal = document.getElementById('modal-task-convert');
      if (!modal) return;
      modal.classList.add('hidden');
      setPendingTaskConvertRef(null);
      const errorEl = document.getElementById('task-convert-error');
      if (errorEl) errorEl.classList.add('hidden');
    }

    async function openTaskConvertModal(taskRef, prefill) {
      const safePrefill = prefill && typeof prefill === 'object' ? prefill : {};
      const modal = document.getElementById('modal-task-convert');
      if (!modal) {
        await opts.convertTaskToProject?.(taskRef, { ...safePrefill, __fromModal: true });
        return;
      }
      const resolved = await opts.resolveGlobalTaskFromRef?.(taskRef);
      if (!resolved?.task) return opts.showToast?.('Tâche introuvable');
      const task = resolved.task;
      const sourceType = resolved.sourceType;
      const sourceState = sourceType === 'project' ? resolved.state : null;
      if (sourceType === 'project' && !opts.canEditTaskInProject?.(task, sourceState)) {
        opts.showToast?.('Action non autorisée');
        return;
      }

      const suggestedName = String(task.title || '').trim() || 'Nouveau projet';
      const sharingMode = opts.normalizeSharingMode?.(
        safePrefill?.sharingMode || task.sharingMode || sourceState?.project?.sharingMode || 'private',
        'private'
      ) || 'private';
      const sourceProjectName = sourceType === 'project'
        ? String(sourceState?.project?.name || '').trim()
        : 'Hors projet';

      const sourceLabelEl = document.getElementById('task-convert-source-label');
      const projectNameInput = document.getElementById('task-convert-project-name');
      const modeSelect = document.getElementById('task-convert-mode');
      const archiveCheckbox = document.getElementById('task-convert-archive-source');
      const openCheckbox = document.getElementById('task-convert-open-project');
      const errorEl = document.getElementById('task-convert-error');

      if (sourceLabelEl) sourceLabelEl.textContent = `${String(task.title || 'Tâche').trim()} • ${sourceProjectName}`;
      if (projectNameInput) projectNameInput.value = String(safePrefill?.projectName || suggestedName);
      if (modeSelect) modeSelect.value = sharingMode;
      if (archiveCheckbox) archiveCheckbox.checked = safePrefill?.archiveSource !== false;
      if (openCheckbox) openCheckbox.checked = safePrefill?.openProjectAfterConvert !== false;
      if (errorEl) errorEl.classList.add('hidden');

      setPendingTaskConvertRef(taskRef);
      modal.classList.remove('hidden');
      requestAnimationFrame(() => {
        projectNameInput?.focus();
        projectNameInput?.select();
      });
    }

    return {
      createTask,
      setProjectTaskStatus,
      deleteTask,
      archiveTask,
      toggleSubtask,
      removeAttachment,
      confirmTaskConvertFromModal,
      handleTaskConvertNameKeydown,
      closeTaskConvertModal,
      openTaskConvertModal
    };
  }

  global.TaskMDATaskLifecycleDomain = {
    createModule
  };
})(window);
