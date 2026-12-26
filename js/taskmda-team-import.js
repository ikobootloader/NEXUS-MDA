/**
 * Import de tâches (.json).
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
 */

function buildTaskImportFingerprint(task) {
  const title = normalizeCatalogKey(task?.title || '');
  const dueDate = String(task?.dueDate || '').trim();
  const assignee = normalizeCatalogKey(task?.assignee || '');
  const theme = normalizeCatalogKey(task?.theme || '');
  return [title, dueDate, assignee, theme].filter(Boolean).join('|');
}

function mergeImportedTask(existingTask, incomingTask) {
  const existing = existingTask && typeof existingTask === 'object' ? existingTask : {};
  const incoming = incomingTask && typeof incomingTask === 'object' ? incomingTask : {};
  const merged = {
    ...existing,
    ...incoming,
    id: String(existing.id || incoming.id || '').trim(),
    createdAt: Number(existing.createdAt || incoming.createdAt || Date.now()),
    updatedAt: Date.now(),
    sharingMode: String(existing.sharingMode || incoming.sharingMode || 'private'),
    metadata: {
      ...(existing.metadata && typeof existing.metadata === 'object' ? existing.metadata : {}),
      ...(incoming.metadata && typeof incoming.metadata === 'object' ? incoming.metadata : {})
    }
  };
  const existingComparable = JSON.stringify({
    ...existing,
    updatedAt: 0
  });
  const mergedComparable = JSON.stringify({
    ...merged,
    updatedAt: 0
  });
  return {
    task: merged,
    changed: existingComparable !== mergedComparable
  };
}

function buildExistingGlobalTaskImportIndexes(tasks) {
  const byId = new Map();
  const byCustomRef = new Map();
  const bySourceTaskId = new Map();
  const byFingerprint = new Map();
  (Array.isArray(tasks) ? tasks : []).forEach((task) => {
    if (!task || typeof task !== 'object') return;
    const id = String(task.id || '').trim();
    if (id) byId.set(id, task);
    const metadata = task.metadata && typeof task.metadata === 'object' ? task.metadata : {};
    const customRef = normalizeCatalogKey(metadata.customRef || '');
    if (customRef) byCustomRef.set(customRef, task);
    const sourceTaskId = String(metadata.sourceTaskId || '').trim();
    if (sourceTaskId) bySourceTaskId.set(sourceTaskId, task);
    const fingerprint = buildTaskImportFingerprint(task);
    if (fingerprint && !byFingerprint.has(fingerprint)) {
      byFingerprint.set(fingerprint, task);
    }
  });
  return { byId, byCustomRef, bySourceTaskId, byFingerprint };
}

function resolveExistingGlobalTaskForImport(incomingTask, indexes) {
  const id = String(incomingTask?.id || '').trim();
  if (id && indexes.byId.has(id)) return indexes.byId.get(id);
  const metadata = incomingTask?.metadata && typeof incomingTask.metadata === 'object' ? incomingTask.metadata : {};
  const customRef = normalizeCatalogKey(metadata.customRef || '');
  if (customRef && indexes.byCustomRef.has(customRef)) return indexes.byCustomRef.get(customRef);
  const sourceTaskId = String(metadata.sourceTaskId || '').trim();
  if (sourceTaskId && indexes.bySourceTaskId.has(sourceTaskId)) return indexes.bySourceTaskId.get(sourceTaskId);
  const fingerprint = buildTaskImportFingerprint(incomingTask);
  if (fingerprint && indexes.byFingerprint.has(fingerprint)) return indexes.byFingerprint.get(fingerprint);
  return null;
}

function upsertGlobalTaskImportIndexes(task, indexes) {
  if (!task || typeof task !== 'object') return;
  const id = String(task.id || '').trim();
  if (id) indexes.byId.set(id, task);
  const metadata = task.metadata && typeof task.metadata === 'object' ? task.metadata : {};
  const customRef = normalizeCatalogKey(metadata.customRef || '');
  if (customRef) indexes.byCustomRef.set(customRef, task);
  const sourceTaskId = String(metadata.sourceTaskId || '').trim();
  if (sourceTaskId) indexes.bySourceTaskId.set(sourceTaskId, task);
  const fingerprint = buildTaskImportFingerprint(task);
  if (fingerprint) indexes.byFingerprint.set(fingerprint, task);
}

function showTaskImportDetailedLog(entries = {}) {
  const updated = Array.isArray(entries.updated) ? entries.updated : [];
  const imported = Array.isArray(entries.imported) ? entries.imported : [];
  if (updated.length === 0 && imported.length === 0) return;

  const maxLines = 12;
  const lines = [];
  if (updated.length > 0) {
    lines.push('Mises à jour:');
    updated.slice(0, maxLines).forEach((item, index) => {
      const before = String(item?.statusBefore || '').trim() || '-';
      const after = String(item?.statusAfter || '').trim() || '-';
      const title = String(item?.title || 'Tâche sans titre').trim();
      lines.push(`${index + 1}. ${title} [${before} -> ${after}]`);
    });
    if (updated.length > maxLines) {
      lines.push(`... +${updated.length - maxLines} autre(s) mise(s) à jour`);
    }
  }
  if (imported.length > 0) {
    lines.push('');
    lines.push('Nouvelles tâches:');
    imported.slice(0, maxLines).forEach((item, index) => {
      const status = String(item?.status || '').trim() || '-';
      const title = String(item?.title || 'Tâche sans titre').trim();
      lines.push(`${index + 1}. ${title} [${status}]`);
    });
    if (imported.length > maxLines) {
      lines.push(`... +${imported.length - maxLines} autre(s) importée(s)`);
    }
  }

  console.group('Import tâches - détail');
  if (updated.length > 0) console.table(updated);
  if (imported.length > 0) console.table(imported);
  console.groupEnd();

  void window.TaskMDAUI.tell('Import de tâches', lines.join('\n'));
}

async function importTasksFromJSON(data) {
  if (!data) {
    throw new Error('Fichier JSON vide ou invalide');
  }

  const tasks = Array.isArray(data) ? data : (data.tasks || []);
  if (tasks.length === 0) {
    showToast('⚠️ Aucune tâche à importer');
    return;
  }

  const existingTasks = await getAllDecrypted('globalTasks', 'id');
  const indexes = buildExistingGlobalTaskImportIndexes(existingTasks);

  let imported = 0;
  let updated = 0;
  let skipped = 0;
  const updatedEntries = [];
  const importedEntries = [];

  for (const taskData of tasks) {
    try {
      // 'en-cours' existe dans les deux formats : seul, il ne suffit pas à reconnaître une variante.
      const isVariantFormat = taskData.requester || taskData.type || taskData.customRef
        || taskData.deadline || taskData.comment || taskData.recurrence
        || ['en-attente', 'realise'].includes(taskData.status);

      const incomingTask = isVariantFormat
        ? convertVariantTaskToNexus(taskData)
        : normalizeNexusTask(taskData);

      const existing = resolveExistingGlobalTaskForImport(incomingTask, indexes);
      if (existing) {
        const merged = mergeImportedTask(existing, incomingTask);
        if (!merged.changed) {
          skipped++;
          continue;
        }
        await nexusApi.tasks.saveStandaloneRecord(merged.task);
        upsertGlobalTaskImportIndexes(merged.task, indexes);
        updated++;
        updatedEntries.push({
          title: merged.task.title || 'Tâche sans titre',
          statusBefore: existing.status || '',
          statusAfter: merged.task.status || '',
          dueDateBefore: existing.dueDate || '',
          dueDateAfter: merged.task.dueDate || ''
        });
      } else {
        await nexusApi.tasks.saveStandaloneRecord(incomingTask);
        upsertGlobalTaskImportIndexes(incomingTask, indexes);
        imported++;
        importedEntries.push({
          title: incomingTask.title || 'Tâche sans titre',
          status: incomingTask.status || '',
          dueDate: incomingTask.dueDate || ''
        });
      }
    } catch (error) {
      console.error('Error importing task:', error, taskData);
      skipped++;
    }
  }

  if (imported > 0 || updated > 0) {
    await renderGlobalTasks();
    await refreshHome();
  }

  const parts = [`${imported} importée(s)`, `${updated} mise(s) à jour`];
  if (skipped > 0) parts.push(`${skipped} ignorée(s)`);
  showToast(`✅ Import terminé: ${parts.join(', ')}`);
  showTaskImportDetailedLog({
    updated: updatedEntries,
    imported: importedEntries
  });
}

function convertVariantTaskToNexus(variantTask) {
  // Map project_manager_variant format to Nexus MDA format
  const status = normalizeTaskStatusValue(variantTask.status);

  const urgencyMap = {
    'low': 'low',
    'medium': 'medium',
    'high': 'high'
  };

  // Extract plain text from HTML comment
  let description = '';
  if (variantTask.comment) {
    const tempDiv = coreUtils.parseHtmlInert(variantTask.comment);
    description = tempDiv.textContent || tempDiv.innerText || '';
  }

  // Convert recurrence format if present
  let recurring = null;
  if (variantTask.recurrence) {
    recurring = {
      type: variantTask.recurrence.type, // weekly, monthly, yearly
      interval: variantTask.recurrence.interval || 1,
      days: variantTask.recurrence.days || [],
      endType: variantTask.recurrence.endDate ? 'date' : 'never',
      endDate: variantTask.recurrence.endDate || null
    };
  }

  const sourceTaskId = String(variantTask.id || '').trim();
  const customRef = String(variantTask.customRef || '').trim();
  const stableId = customRef
    ? `variant-ref:${normalizeCatalogKey(customRef)}`
    : (sourceTaskId ? `variant-id:${sourceTaskId}` : uuidv4());

  const nexusTask = {
    id: stableId,
    title: variantTask.title || 'Tâche importée',
    assignee: variantTask.requester || '',
    assigneeUserId: null,
    assignees: variantTask.requester ? [{ userId: null, name: variantTask.requester, email: '' }] : [],
    description: description,
    descriptionHtml: variantTask.comment || '',
    requestDate: null,
    dueDate: variantTask.deadline || null,
    deadlineMode: 'date',
    deadlineDate: normalizeCalendarYmd(variantTask.deadline || '') || null,
    deadlineMonth: null,
    deadlineYear: null,
    deadlineStart: null,
    deadlineEnd: null,
    status,
    urgency: urgencyMap[variantTask.urgency] || 'medium',
    subtasks: [],
    attachments: variantTask.attachments || [],
    theme: variantTask.type || 'Importé',
    groupId: null,
    groupName: null,
    featureId: null,
    sharingMode: 'private',
    recurring: recurring,
    createdAt: Number(variantTask.id) > 0 ? Number(variantTask.id) : Date.now(),
    updatedAt: Date.now(),
    archivedAt: variantTask.archivedAt || (status === 'termine' ? Date.now() : null)
  };

  nexusTask.metadata = {
    importSource: 'project_manager_variant',
    customRef: customRef || '',
    sourceTaskId
  };

  return nexusTask;
}

function normalizeNexusTask(taskData) {
  const normalizedDeadline = normalizeTaskOrProjectDeadline(taskData, taskData?.dueDate || '');
  // Ensure required fields are present
  return {
    id: taskData.id || uuidv4(),
    title: taskData.title || 'Tâche importée',
    assignee: taskData.assignee || '',
    assigneeUserId: taskData.assigneeUserId || null,
    assignees: taskData.assignees || [],
    description: taskData.description || '',
    descriptionHtml: taskData.descriptionHtml || '',
    requestDate: taskData.requestDate || null,
    dueDate: normalizedDeadline.dueDate || null,
    deadlineMode: normalizedDeadline.mode,
    deadlineDate: normalizedDeadline.date || null,
    deadlineMonth: normalizedDeadline.month || null,
    deadlineYear: normalizedDeadline.year || null,
    deadlineStart: normalizedDeadline.start || null,
    deadlineEnd: normalizedDeadline.end || null,
    status: normalizeTaskStatusValue(taskData.status),
    urgency: taskData.urgency || 'medium',
    thirdParty: taskData.thirdParty === true,
    thirdPartyName: taskData.thirdParty === true ? (String(taskData.thirdPartyName || '').trim() || null) : null,
    softwareName: String(taskData.softwareName || '').trim() || null,
    subtasks: taskData.subtasks || [],
    attachments: taskData.attachments || [],
    theme: taskData.theme || 'Général',
    groupId: taskData.groupId || null,
    groupName: taskData.groupName || null,
    featureId: taskData.featureId || null,
    sharingMode: taskData.sharingMode || 'private',
    recurring: taskData.recurring || null,
    createdAt: taskData.createdAt || Date.now(),
    updatedAt: taskData.updatedAt || Date.now(),
    archivedAt: taskData.archivedAt || null,
    metadata: taskData.metadata && typeof taskData.metadata === 'object' ? taskData.metadata : {}
  };
}
