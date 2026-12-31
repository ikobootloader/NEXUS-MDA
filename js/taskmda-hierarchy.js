(function initTaskMdaHierarchyModule(global) {
  'use strict';

  const normalizeString = (value) => String(value || '').trim();
  const normalizeStatus = (value) => (['archived', 'done', 'closed'].includes(normalizeString(value).toLowerCase()) ? 'archived' : 'active');

  function ensureStateShape(state) {
    ['epics', 'features', 'tasks'].forEach((list) => { if (!Array.isArray(state[list])) state[list] = []; });
  }

  /** Applique au projet un changement de chantier (`epic`) ou de lot (`feature`). */
  function applyEventToState(state, { type, payload, author, timestamp }) {
    ensureStateShape(state);
    const time = Number(timestamp) || Date.now();
    const read = (field) => normalizeString(payload?.[field]);
    const [epicId, featureId, taskId] = ['epicId', 'featureId', 'taskId'].map(read);

    /** Change les éléments d'une liste dont `field` vaut `id`. */
    const change = (list, field, id, changes) => {
      if (id) state[list] = state[list].map((item) => (normalizeString(item[field]) === id ? { ...item, ...changes, updatedAt: time } : item));
    };
    const create = (list, field, id, links) => {
      if (!id || !read('name') || state[list].some((item) => normalizeString(item[field]) === id)) return;
      state[list].push({
        [field]: id, ...links, name: read('name'), description: read('description'), status: normalizeStatus(payload.status),
        createdBy: normalizeString(author) || null, createdAt: time
      });
    };
    const readChanges = () => {
      const changes = payload?.changes && typeof payload.changes === 'object' ? { ...payload.changes } : {};
      if (Object.hasOwn(changes, 'status')) changes.status = normalizeStatus(changes.status);
      return changes;
    };
    const archived = { status: 'archived', archivedAt: time };

    switch (type) {
      case 'CREATE_EPIC': return create('epics', 'epicId', epicId);
      case 'UPDATE_EPIC': return change('epics', 'epicId', epicId, readChanges());
      case 'DELETE_EPIC':
        change('epics', 'epicId', epicId, archived);
        return change('features', 'epicId', epicId, { epicId: null });
      case 'CREATE_FEATURE': return create('features', 'featureId', featureId, { epicId: epicId || null });
      case 'UPDATE_FEATURE': {
        const changes = readChanges();
        if (Object.hasOwn(changes, 'epicId')) changes.epicId = normalizeString(changes.epicId) || null;
        return change('features', 'featureId', featureId, changes);
      }
      case 'DELETE_FEATURE':
        change('features', 'featureId', featureId, archived);
        return change('tasks', 'featureId', featureId, { featureId: null });
      case 'MOVE_FEATURE_TO_EPIC': return change('features', 'featureId', featureId, { epicId: epicId || null });
      case 'MOVE_TASK_TO_FEATURE': return change('tasks', 'taskId', taskId, { featureId: featureId || null });
    }
  }

  function renderProjectHierarchyPanel({ state, canManage }) {
    const { callAttrs, escapeHtml } = global.TaskMDACoreUtils;
    ensureStateShape(state);
    const isActive = ({ status }) => normalizeStatus(status) !== 'archived';
    const epics = state.epics.filter(isActive);
    const features = state.features.filter(isActive);
    const tasks = state.tasks.filter(({ archivedAt }) => !archivedAt).sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'fr', { sensitivity: 'base' }));
    const featureById = new Map(features.map((feature) => [feature.featureId, feature]));

    // Un collègue a pu supprimer le chantier ou le lot entre-temps.
    const epicOf = (feature) => feature && (epics.some(({ epicId }) => epicId === feature.epicId) ? feature.epicId : '');
    const featuresOf = (epicId) => features.filter((feature) => epicOf(feature) === epicId);
    const isDone = ({ status }) => normalizeString(status).toLowerCase() === 'termine';
    /** Étiquettes « 3 tâche(s) » et « 1 terminée(s) ». */
    const badge = (color, text) => `<span class="inline-flex items-center px-2 py-1 rounded-full text-[11px] font-semibold ${color} whitespace-nowrap">${text}</span>`;
    const taskBadges = (matches) => {
      const found = tasks.filter((task) => matches(featureById.get(task.featureId)));
      return badge('bg-slate-100 text-slate-700', `${found.length} tâche(s)`) + badge('bg-emerald-100 text-emerald-700', `${found.filter(isDone).length} terminée(s)`);
    };

    const disabled = canManage ? '' : 'disabled';
    const toOptions = (empty, rows, field, fallback) => [`<option value="">${empty}</option>`, ...rows.map((row) => `<option value="${escapeHtml(row[field])}">${escapeHtml(row.name || row.title || fallback)}</option>`)].join('');
    const epicOptions = toOptions('Sans chantier', epics, 'epicId', 'Chantier');
    const select = (id, options) => `<select id="${id}" class="min-w-0 px-3 py-2 border border-slate-300 rounded-lg text-sm" ${disabled}>${options}</select>`;
    const link = (label, action, attributes = '') => `<button type="button" class="home-link" ${callAttrs(action)} ${attributes}>${label}</button>`;
    const editButtons = (id, editLabel, edit, remove) => (canManage ? `
              <button type="button" class="home-link" ${callAttrs(edit, id)}>${editLabel}</button>
              <button type="button" class="document-removal-btn" ${callAttrs(remove, id)}>Supprimer</button>
            ` : '');
    const draggableTaskRows = tasks.map((task) => `
          <div class="hierarchy-task-drag-item rounded-lg border border-slate-200 bg-white px-2 py-1.5" draggable="true" data-hierarchy-drag="${escapeHtml(task.taskId)}">
            <p class="text-xs font-semibold text-slate-800 truncate">${escapeHtml(task.title || 'Tâche')}</p>
            <p class="text-[11px] text-slate-500 truncate">${escapeHtml(featureById.get(task.featureId)?.name || 'Sans lot')}</p>
          </div>
        `).join('');

    const renderFeatureLine = (feature) => {
      const id = escapeHtml(feature.featureId);
      return `
        <li class="flex items-center justify-between gap-3 px-3 py-2 rounded-lg border border-slate-200 bg-white" ${canManage ? `draggable="true" data-hierarchy-drag="${id}" data-drop-feature="${id}"` : ''}>
          <div class="min-w-0">
            <p class="text-sm font-semibold text-slate-800 truncate">${escapeHtml(feature.name || 'Lot')}</p>
            <p class="text-xs text-slate-500 truncate">${escapeHtml(feature.description || 'Sans description')}</p>
          </div>
          <div class="flex items-center gap-2">
            ${taskBadges((found) => found === feature)}
            ${editButtons(feature.featureId, 'Modifier', 'openProjectFeatureEditor', 'deleteProjectFeature')}
          </div>
        </li>
      `;
    };
    const renderFeatures = (list, emptyText) => (list.length ? `<ul class="space-y-2">${list.map(renderFeatureLine).join('')}</ul>` : `<p class="text-xs text-slate-500">${emptyText}</p>`);

    const renderEpicBlock = (epic) => {
      const list = featuresOf(epic.epicId);
      return `
        <section class="rounded-xl border border-slate-200 bg-slate-50 p-3" ${canManage ? `data-drop-epic="${escapeHtml(epic.epicId)}"` : ''}>
          <div class="flex items-center justify-between gap-2 mb-2">
            <div class="min-w-0">
              <h4 class="text-sm font-bold text-slate-800 truncate">${escapeHtml(epic.name || 'Chantier')}</h4>
              <p class="text-xs text-slate-500 truncate">${escapeHtml(epic.description || 'Sans description')}</p>
            </div>
            <div class="flex items-center gap-2">
              ${badge('bg-indigo-100 text-indigo-700', `${list.length} lot(s)`)}
              ${taskBadges((feature) => epicOf(feature) === epic.epicId)}
              ${editButtons(epic.epicId, 'Éditer', 'editProjectEpicPrompt', 'deleteProjectEpic')}
            </div>
          </div>
          ${renderFeatures(list, 'Aucun lot rattaché.')}
        </section>
      `;
    };

    const noEpicFeatures = featuresOf('');
    const doneCount = tasks.filter(isDone).length;
    const withFeature = tasks.filter(({ featureId }) => featureById.has(featureId)).length;
    const tiles = [
      ['Tâches actives', tasks.length, 'text-slate-800'], ['Avec un lot', withFeature, 'text-indigo-700'], ['Sans lot', tasks.length - withFeature, 'text-amber-700'],
      ['Terminées', doneCount, 'text-emerald-700'], ['Avancement', `${tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0}%`, 'text-slate-800']
    ].map(([label, value, color]) => `
          <div class="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <p class="text-[11px] uppercase tracking-wide text-slate-500">${label}</p>
            <p class="text-lg font-bold ${color}">${value}</p>
          </div>`).join('');
    const quickMove = (title, from, to, action, label) => `
            <div class="rounded-lg border border-slate-200 bg-slate-50 p-2">
              <p class="text-xs font-semibold text-slate-700 mb-2">${title}</p>
              <div class="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-2">
                ${from}
                ${to}
                ${link(label, action, disabled)}
              </div>
            </div>`;

    return `
      <div class="rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 class="font-bold text-slate-800">Chantiers et lots</h3>
          <span class="text-xs text-slate-500">${epics.length} chantier(s) • ${features.length} lot(s)</span>
        </div>
        <div class="grid grid-cols-2 lg:grid-cols-5 gap-2 mb-4">${tiles}
        </div>
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-3 mb-4">
          <div class="rounded-xl border border-slate-200 bg-white p-3">
            <p class="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">Ajouter un chantier</p>
            <div class="flex gap-2">
              <input id="project-epic-name-input" type="text" placeholder="Nom du chantier" class="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-sm" ${disabled}>
              ${link('Créer', 'createProjectEpic', disabled)}
            </div>
          </div>
          <div class="rounded-xl border border-slate-200 bg-white p-3">
            <p class="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">Ajouter un lot</p>
            <div class="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-2">
              <input id="project-feature-name-input" type="text" placeholder="Nom du lot" class="min-w-0 px-3 py-2 border border-slate-300 rounded-lg text-sm" ${disabled}>
              ${select('project-feature-epic-select', epicOptions)}
            </div>
            <div class="mt-2">
              ${link('Créer', 'createProjectFeature', disabled)}
            </div>
          </div>
        </div>
        <section class="rounded-xl border border-slate-200 bg-white p-3 mb-4">
          <p class="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">Actions rapides</p>
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
            ${quickMove('Déplacer un lot vers un chantier', select('project-hierarchy-move-feature-id', toOptions('Sélectionner un lot', features, 'featureId', 'Lot')),
              select('project-hierarchy-move-epic-id', epicOptions), 'moveFeatureToEpicQuick', 'Déplacer')}
            ${quickMove('Affecter une tâche à un lot', select('project-hierarchy-move-task-id', toOptions('Sélectionner une tâche', tasks, 'taskId', 'Tâche')),
              select('project-hierarchy-move-task-feature-id', toOptions('Sans lot', features, 'featureId', 'Lot')), 'moveTaskToFeatureQuick', 'Affecter')}
          </div>
          ${canManage ? `
            <div class="mt-3 grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div class="rounded-lg border border-slate-200 bg-slate-50 p-2">
                <p class="text-xs font-semibold text-slate-700 mb-2">Glisser les tâches</p>
                <div class="space-y-2 max-h-44 overflow-auto">
                  ${draggableTaskRows || '<p class="text-xs text-slate-500">Aucune tâche active.</p>'}
                </div>
              </div>
              <div class="rounded-lg border border-dashed border-slate-300 bg-white p-2" data-drop-feature="">
                <p class="text-xs font-semibold text-slate-700 mb-1">Zone de dépôt : sans lot</p>
                <p class="text-[11px] text-slate-500">Déposez ici une tâche pour la détacher de son lot.</p>
              </div>
            </div>
          ` : ''}
        </section>
        <div class="space-y-3">
          ${canManage ? `
            <section id="project-feature-editor" class="hidden rounded-xl border border-indigo-200 bg-indigo-50 p-3">
              <div class="flex items-center justify-between gap-2 mb-2">
                <h4 class="text-sm font-bold text-indigo-900">Modifier le lot</h4>
                ${link('Fermer', 'cancelProjectFeatureEditor')}
              </div>
              <input id="project-feature-edit-id" type="hidden" value="">
              <div class="grid grid-cols-1 md:grid-cols-2 gap-2 mb-2">
                <input id="project-feature-edit-name" type="text" placeholder="Nom du lot" class="px-3 py-2 border border-slate-300 rounded-lg text-sm">
                <select id="project-feature-edit-epic" class="px-3 py-2 border border-slate-300 rounded-lg text-sm">${epicOptions}</select>
              </div>
              <textarea id="project-feature-edit-description" rows="2" placeholder="Description du lot" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"></textarea>
              <div class="mt-2 flex items-center justify-end gap-2">
                ${link('Annuler', 'cancelProjectFeatureEditor')}
                ${link('Enregistrer', 'saveProjectFeatureEditor')}
              </div>
            </section>
          ` : ''}
          ${epics.length > 0 ? epics.map(renderEpicBlock).join('') : '<p class="text-sm text-slate-500">Aucun chantier défini.</p>'}
          <section class="rounded-xl border border-dashed border-slate-300 bg-white p-3" ${canManage ? 'data-drop-epic=""' : ''}>
            <div class="flex items-center justify-between gap-2 mb-2">
              <h4 class="text-sm font-bold text-slate-700">Lots sans chantier</h4>
              <div class="flex items-center gap-2">
                ${badge('bg-slate-100 text-slate-700', noEpicFeatures.length)}
                ${taskBadges((feature) => epicOf(feature) === '')}
              </div>
            </div>
            ${renderFeatures(noEpicFeatures, 'Aucun lot sans chantier.')}
          </section>
        </div>
      </div>
    `;
  }

  global.TaskMDAHierarchy = {
    ensureStateShape,
    applyEventToState,
    renderProjectHierarchyPanel
  };
}(window));
