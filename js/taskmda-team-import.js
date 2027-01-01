/**
 * Import de tâches (.json).
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

const importKey = (value) => normalizeCatalogKey(value);
const buildTaskImportFingerprint = ({ title, dueDate, assignee, theme }) => [importKey(title), dueDate, importKey(assignee), importKey(theme)].filter(Boolean).join('|');

/** Façons de reconnaître une tâche déjà importée, de la plus sûre à la moins sûre. */
const IMPORT_KEYS = {
  id: ({ id }) => id,
  customRef: ({ metadata }) => importKey(metadata?.customRef),
  sourceTaskId: ({ metadata }) => metadata?.sourceTaskId,
  fingerprint: buildTaskImportFingerprint
};

/** Tâches déjà présentes, à retrouver par l'une de ces clés. */
function createImportIndex(tasks) {
  const index = new Map();
  const keysOf = (task) => Object.entries(IMPORT_KEYS).map(([name, read]) => [name, read(task)]).filter(([, value]) => value).map(([name, value]) => `${name}:${value}`);
  const add = (task) => keysOf(task).forEach((key) => {
    // Deux tâches semblables : la première trouvée reste celle que l'import met à jour.
    if (!key.startsWith('fingerprint:') || !index.has(key) || index.get(key).id === task.id) index.set(key, task);
  });
  tasks.forEach(add);
  return { add, find: (task) => keysOf(task).map((key) => index.get(key)).find(Boolean) };
}

/** Tâche existante complétée par le fichier, ou `null` s'il n'y change rien. */
function mergeImportedTask(existing, incoming) {
  const merged = {
    ...existing, ...incoming, id: existing.id, createdAt: existing.createdAt || Date.now(), updatedAt: Date.now(),
    sharingMode: existing.sharingMode || 'private', metadata: { ...existing.metadata, ...incoming.metadata }
  };
  // Une tâche déjà terminée garde sa date d'archivage.
  if ('status' in incoming && !incoming.archivedAt) merged.archivedAt = merged.status === 'termine' ? existing.archivedAt || Date.now() : null;
  const comparable = (task) => JSON.stringify({ ...task, updatedAt: 0 });
  return comparable(existing) === comparable(merged) ? null : merged;
}

// Champs d'une tâche tirés de chaque champ du format « variante ».
const VARIANT_FIELDS = {
  requester: ['assignee', 'assigneeUserId', 'assignees'], comment: ['description', 'descriptionHtml'], recurrence: ['recurring'], type: ['theme'],
  deadline: ['dueDate', 'deadlineMode', 'deadlineDate', 'deadlineMonth', 'deadlineYear', 'deadlineStart', 'deadlineEnd']
};

/** Seuls les champs présents dans le fichier modifient une tâche existante : ce qui a été ajouté ici reste. */
function pickImportedFields(task, source, isVariant) {
  const present = Object.keys(source).flatMap((field) => [field, ...(isVariant ? VARIANT_FIELDS[field] || [] : [])]);
  if ('dueDate' in source) present.push(...VARIANT_FIELDS.deadline);
  if (isVariant) present.push('metadata');
  return Object.fromEntries(Object.entries(task).filter(([field]) => present.includes(field)));
}

/** Détail de l'import : tâches mises à jour, puis nouvelles ; les douze premières de chaque. */
function showTaskImportDetails(updated, imported) {
  const list = (title, tasks, describe) => (tasks.length ? [title, ...tasks.slice(0, 12).map((task, index) => `${index + 1}. ${task.title} [${describe(task)}]`), ...(tasks.length > 12 ? [`... +${tasks.length - 12} autre(s)`] : []), ''] : []);
  const lines = [
    ...list('Mises à jour:', updated, ({ statusBefore, status }) => `${statusBefore || '-'} -> ${status || '-'}`),
    ...list('Nouvelles tâches:', imported, ({ status }) => status || '-')
  ];
  if (lines.length) void window.TaskMDAUI.tell('Import de tâches', lines.join('\n').trim());
}

/** 'en-cours' existe dans les deux formats : seul, il ne suffit pas à reconnaître une variante. */
const isVariantTask = (task) => ['requester', 'type', 'customRef', 'deadline', 'comment', 'recurrence'].some((field) => task[field]) || ['en-attente', 'realise'].includes(task.status);

async function importTasksFromJSON(data) {
  if (!data) throw new Error('Fichier JSON vide ou invalide');
  const tasks = Array.isArray(data) ? data : data.tasks || [];
  if (!tasks.length) {
    showToast('⚠️ Aucune tâche à importer');
    return;
  }
  const index = createImportIndex(await getAllDecrypted('globalTasks', 'id'));
  const updated = [];
  const imported = [];
  let skipped = 0;
  for (const source of tasks) {
    try {
      const isVariant = isVariantTask(source);
      const incoming = isVariant ? convertVariantTaskToNexus(source) : normalizeNexusTask(source);
      const existing = index.find(incoming);
      const task = existing ? mergeImportedTask(existing, pickImportedFields(incoming, source, isVariant)) : incoming;
      if (!task) {
        skipped += 1;
        continue;
      }
      await nexusApi.tasks.saveStandaloneRecord(task);
      index.add(task);
      (existing ? updated : imported).push({ title: task.title || 'Tâche sans titre', statusBefore: existing?.status, status: task.status });
    } catch (error) {
      console.error('Error importing task:', error, source);
      skipped += 1;
    }
  }
  if (imported.length || updated.length) {
    await renderGlobalTasks();
    await refreshHome();
  }
  showToast(`✅ Import terminé: ${imported.length} importée(s), ${updated.length} mise(s) à jour${skipped ? `, ${skipped} ignorée(s)` : ''}`);
  showTaskImportDetails(updated, imported);
}

/** Tâche au format « project_manager_variant ». */
function convertVariantTaskToNexus({ id, title, status: rawStatus, requester, comment, recurrence, customRef: rawRef, deadline, urgency, attachments, type, archivedAt }) {
  const status = normalizeTaskStatusValue(rawStatus);
  const sourceTaskId = String(id || '').trim();
  const customRef = String(rawRef || '').trim();
  return normalizeNexusTask({
    id: customRef ? `variant-ref:${importKey(customRef)}` : sourceTaskId && `variant-id:${sourceTaskId}`,
    title, status, urgency: ['low', 'high'].includes(urgency) ? urgency : 'medium', attachments, theme: type || 'Importé',
    assignee: requester, assignees: requester ? [{ userId: null, name: requester, email: '' }] : [],
    description: comment ? coreUtils.parseHtmlInert(comment).textContent : '', descriptionHtml: comment,
    dueDate: deadline, deadlineMode: 'date', deadlineDate: normalizeCalendarYmd(deadline),
    recurring: recurrence && {
      type: recurrence.type, interval: recurrence.interval || 1, days: recurrence.days || [], endType: recurrence.endDate ? 'date' : 'never', endDate: recurrence.endDate || null
    },
    createdAt: Number(id) > 0 && Number(id), archivedAt: archivedAt || (status === 'termine' && Date.now()),
    metadata: { importSource: 'project_manager_variant', customRef, sourceTaskId }
  });
}

/** Tâche au format de NEXUS, avec tous ses champs. */
function normalizeNexusTask(source) {
  const deadline = normalizeTaskOrProjectDeadline(source, source.dueDate || '');
  const text = (value) => String(value || '').trim() || null;
  const orNull = (...fields) => Object.fromEntries(fields.map((field) => [field, source[field] || null]));
  return {
    id: source.id || uuidv4(), title: source.title || 'Tâche importée', assignee: source.assignee || '', assignees: source.assignees || [],
    description: source.description || '', descriptionHtml: source.descriptionHtml || '', status: normalizeTaskStatusValue(source.status), urgency: source.urgency || 'medium',
    ...orNull('assigneeUserId', 'requestDate', 'groupId', 'groupName', 'featureId', 'recurring', 'archivedAt'),
    dueDate: deadline.dueDate || null, deadlineMode: deadline.mode, deadlineDate: deadline.date || null, deadlineMonth: deadline.month || null,
    deadlineYear: deadline.year || null, deadlineStart: deadline.start || null, deadlineEnd: deadline.end || null,
    thirdParty: source.thirdParty === true, thirdPartyName: source.thirdParty === true ? text(source.thirdPartyName) : null, softwareName: text(source.softwareName),
    subtasks: source.subtasks || [], attachments: source.attachments || [], theme: source.theme || 'Général', sharingMode: source.sharingMode || 'private',
    createdAt: source.createdAt || Date.now(), updatedAt: source.updatedAt || Date.now(), metadata: source.metadata && typeof source.metadata === 'object' ? source.metadata : {}
  };
}
