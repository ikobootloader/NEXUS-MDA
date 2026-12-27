(function initTaskMdaHierarchyModule(global) {
  'use strict';

  function normalizeString(value) {
    return String(value || '').trim();
  }

  function normalizeStatus(value) {
    const key = normalizeString(value).toLowerCase();
    if (key === 'archived' || key === 'done' || key === 'closed') return 'archived';
    return 'active';
  }

  function ensureStateShape(state) {
    if (!state || typeof state !== 'object') return;
    if (!Array.isArray(state.epics)) state.epics = [];
    if (!Array.isArray(state.features)) state.features = [];
    if (!Array.isArray(state.tasks)) state.tasks = [];
  }

  function applyEventToState(state, event) {
    ensureStateShape(state);
    const payload = event.payload || {};
    const ts = Number(event.timestamp || Date.now()) || Date.now();
    const author = normalizeString(event.author || '');

    switch (event.type) {
      case 'CREATE_EPIC': {
        const epicId = normalizeString(payload.epicId);
        const name = normalizeString(payload.name);
        if (!epicId || !name) return;
        if (state.epics.some((epic) => normalizeString(epic.epicId) === epicId)) return;
        state.epics.push({
          epicId,
          name,
          description: normalizeString(payload.description),
          status: normalizeStatus(payload.status),
          createdBy: author || null,
          createdAt: ts
        });
        return;
      }
      case 'UPDATE_EPIC': {
        const epicId = normalizeString(payload.epicId);
        if (!epicId) return;
        state.epics = state.epics.map((epic) => {
          if (normalizeString(epic.epicId) !== epicId) return epic;
          const changes = payload.changes && typeof payload.changes === 'object' ? payload.changes : {};
          const next = { ...epic, ...changes, updatedAt: ts };
          if (Object.prototype.hasOwnProperty.call(changes, 'status')) {
            next.status = normalizeStatus(changes.status);
          }
          return next;
        });
        return;
      }
      case 'DELETE_EPIC': {
        const epicId = normalizeString(payload.epicId);
        if (!epicId) return;
        state.epics = state.epics.map((epic) => (
          normalizeString(epic.epicId) === epicId
            ? { ...epic, status: 'archived', archivedAt: ts, updatedAt: ts }
            : epic
        ));
        state.features = state.features.map((feature) => (
          normalizeString(feature.epicId) === epicId
            ? { ...feature, epicId: null, updatedAt: ts }
            : feature
        ));
        return;
      }
      case 'CREATE_FEATURE': {
        const featureId = normalizeString(payload.featureId);
        const name = normalizeString(payload.name);
        if (!featureId || !name) return;
        if (state.features.some((feature) => normalizeString(feature.featureId) === featureId)) return;
        const epicId = normalizeString(payload.epicId) || null;
        state.features.push({
          featureId,
          epicId,
          name,
          description: normalizeString(payload.description),
          status: normalizeStatus(payload.status),
          createdBy: author || null,
          createdAt: ts
        });
        return;
      }
      case 'UPDATE_FEATURE': {
        const featureId = normalizeString(payload.featureId);
        if (!featureId) return;
        state.features = state.features.map((feature) => {
          if (normalizeString(feature.featureId) !== featureId) return feature;
          const changes = payload.changes && typeof payload.changes === 'object' ? payload.changes : {};
          const next = { ...feature, ...changes, updatedAt: ts };
          if (Object.prototype.hasOwnProperty.call(changes, 'status')) {
            next.status = normalizeStatus(changes.status);
          }
          if (Object.prototype.hasOwnProperty.call(changes, 'epicId')) {
            const epicId = normalizeString(changes.epicId);
            next.epicId = epicId || null;
          }
          return next;
        });
        return;
      }
      case 'DELETE_FEATURE': {
        const featureId = normalizeString(payload.featureId);
        if (!featureId) return;
        state.features = state.features.map((feature) => (
          normalizeString(feature.featureId) === featureId
            ? { ...feature, status: 'archived', archivedAt: ts, updatedAt: ts }
            : feature
        ));
        state.tasks = state.tasks.map((task) => (
          normalizeString(task.featureId) === featureId
            ? { ...task, featureId: null, updatedAt: ts }
            : task
        ));
        return;
      }
      case 'MOVE_FEATURE_TO_EPIC': {
        const featureId = normalizeString(payload.featureId);
        if (!featureId) return;
        const epicId = normalizeString(payload.epicId) || null;
        state.features = state.features.map((feature) => (
          normalizeString(feature.featureId) === featureId
            ? { ...feature, epicId, updatedAt: ts }
            : feature
        ));
        return;
      }
      case 'MOVE_TASK_TO_FEATURE': {
        const taskId = normalizeString(payload.taskId);
        if (!taskId) return;
        const featureId = normalizeString(payload.featureId) || null;
        state.tasks = state.tasks.map((task) => (
          normalizeString(task.taskId) === taskId
            ? { ...task, featureId, updatedAt: ts }
            : task
        ));
        return;
      }
    }
  }

  function renderProjectHierarchyPanel({ state, canManage }) {
    const escapeHtml = (value) => global.TaskMDACoreUtils.escapeHtml(value);
    ensureStateShape(state);
    const epics = (state.epics || []).filter((epic) => normalizeStatus(epic.status) !== 'archived');
    const features = (state.features || []).filter((feature) => normalizeStatus(feature.status) !== 'archived');
    const tasks = (Array.isArray(state.tasks) ? state.tasks : []).filter((task) => !task?.archivedAt);

    const featureById = new Map(
      features
        .map((feature) => [normalizeString(feature.featureId), feature])
        .filter((entry) => !!entry[0])
    );

    // Un collègue a pu supprimer le chantier entre-temps.
    const epicOf = ({ epicId }) => (epics.some((epic) => epic.epicId === epicId) ? epicId : '__none__');
    const taskCountByFeature = new Map();
    const taskDoneCountByFeature = new Map();
    const taskCountByEpic = new Map();
    const taskDoneCountByEpic = new Map();
    let taskWithoutFeatureCount = 0;
    let taskDoneCount = 0;
    tasks.forEach((task) => {
      const isDone = normalizeString(task.status).toLowerCase() === 'termine';
      if (isDone) taskDoneCount += 1;
      const featureId = normalizeString(task.featureId);
      if (!featureId || !featureById.has(featureId)) {
        taskWithoutFeatureCount += 1;
        return;
      }
      taskCountByFeature.set(featureId, (taskCountByFeature.get(featureId) || 0) + 1);
      if (isDone) taskDoneCountByFeature.set(featureId, (taskDoneCountByFeature.get(featureId) || 0) + 1);
      const epicId = epicOf(featureById.get(featureId));
      taskCountByEpic.set(epicId, (taskCountByEpic.get(epicId) || 0) + 1);
      if (isDone) taskDoneCountByEpic.set(epicId, (taskDoneCountByEpic.get(epicId) || 0) + 1);
    });

    const featuresByEpic = new Map();
    features.forEach((feature) => {
      const epicId = epicOf(feature);
      if (!featuresByEpic.has(epicId)) featuresByEpic.set(epicId, []);
      featuresByEpic.get(epicId).push(feature);
    });

    const epicOptions = [
      '<option value="">Sans chantier</option>',
      ...epics.map((epic) => `<option value="${escapeHtml(epic.epicId)}">${escapeHtml(epic.name)}</option>`)
    ].join('');
    const featureOptions = [
      '<option value="">Sans lot</option>',
      ...features.map((feature) => `<option value="${escapeHtml(feature.featureId)}">${escapeHtml(feature.name)}</option>`)
    ].join('');
    const taskOptions = [
      '<option value="">Sélectionner une tâche</option>',
      ...tasks
        .slice()
        .sort((a, b) => String(a?.title || '').localeCompare(String(b?.title || ''), 'fr', { sensitivity: 'base' }))
        .map((task) => `<option value="${escapeHtml(normalizeString(task.taskId))}">${escapeHtml(task.title || 'Tâche')}</option>`)
    ].join('');
    const draggableTaskRows = tasks
      .slice()
      .sort((a, b) => String(a?.title || '').localeCompare(String(b?.title || ''), 'fr', { sensitivity: 'base' }))
      .map((task) => {
        const taskId = normalizeString(task.taskId);
        const taskIdEncoded = encodeURIComponent(taskId);
        const feature = featureById.get(normalizeString(task.featureId));
        const featureLabel = feature ? String(feature.name || 'Lot') : 'Sans lot';
        return `
          <div class="hierarchy-task-drag-item rounded-lg border border-slate-200 bg-white px-2 py-1.5" draggable="true" ondragstart="startHierarchyDrag(event, ${global.TaskMDACoreUtils.jsArg(taskIdEncoded)})">
            <p class="text-xs font-semibold text-slate-800 truncate">${escapeHtml(task.title || 'Tâche')}</p>
            <p class="text-[11px] text-slate-500 truncate">${escapeHtml(featureLabel)}</p>
          </div>
        `;
      }).join('');

    const renderFeatureLine = (feature) => {
      const featureId = normalizeString(feature.featureId);
      const featureIdEncoded = encodeURIComponent(featureId);
      const count = taskCountByFeature.get(featureId) || 0;
      const doneCount = taskDoneCountByFeature.get(featureId) || 0;
      return `
        <li class="flex items-center justify-between gap-3 px-3 py-2 rounded-lg border border-slate-200 bg-white" ${canManage ? `draggable="true" ondragstart="startHierarchyDrag(event, ${global.TaskMDACoreUtils.jsArg(featureIdEncoded)})" ondragover="allowHierarchyDrop(event)" ondrop="dropTaskOnFeature(event, ${global.TaskMDACoreUtils.jsArg(featureIdEncoded)})"` : ''}>
          <div class="min-w-0">
            <p class="text-sm font-semibold text-slate-800 truncate">${escapeHtml(feature.name || 'Lot')}</p>
            <p class="text-xs text-slate-500 truncate">${escapeHtml(feature.description || 'Sans description')}</p>
          </div>
          <div class="flex items-center gap-2">
            <span class="inline-flex items-center px-2 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 whitespace-nowrap">${count} tâche(s)</span>
            <span class="inline-flex items-center px-2 py-1 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700 whitespace-nowrap">${doneCount} terminée(s)</span>
            ${canManage ? `
              <button type="button" class="home-link" onclick="openProjectFeatureEditor(${global.TaskMDACoreUtils.jsArg(featureIdEncoded)})">Modifier</button>
              <button type="button" class="document-removal-btn" onclick="deleteProjectFeature(${global.TaskMDACoreUtils.jsArg(featureIdEncoded)})">Supprimer</button>
            ` : ''}
          </div>
        </li>
      `;
    };

    const renderEpicBlock = (epic) => {
      const epicId = normalizeString(epic.epicId);
      const epicIdEncoded = encodeURIComponent(epicId);
      const featureList = featuresByEpic.get(epicId) || [];
      const epicTaskCount = taskCountByEpic.get(epicId) || 0;
      const epicDoneCount = taskDoneCountByEpic.get(epicId) || 0;
      return `
        <section class="rounded-xl border border-slate-200 bg-slate-50 p-3" ${canManage ? `ondragover="allowHierarchyDrop(event)" ondrop="dropFeatureOnEpic(event, ${global.TaskMDACoreUtils.jsArg(epicIdEncoded)})"` : ''}>
          <div class="flex items-center justify-between gap-2 mb-2">
            <div class="min-w-0">
              <h4 class="text-sm font-bold text-slate-800 truncate">${escapeHtml(epic.name || 'Chantier')}</h4>
              <p class="text-xs text-slate-500 truncate">${escapeHtml(epic.description || 'Sans description')}</p>
            </div>
            <div class="flex items-center gap-2">
              <span class="inline-flex items-center px-2 py-1 rounded-full text-[11px] font-semibold bg-indigo-100 text-indigo-700 whitespace-nowrap">${featureList.length} lot(s)</span>
              <span class="inline-flex items-center px-2 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 whitespace-nowrap">${epicTaskCount} tâche(s)</span>
              <span class="inline-flex items-center px-2 py-1 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700 whitespace-nowrap">${epicDoneCount} terminée(s)</span>
              ${canManage ? `
                <button type="button" class="home-link" onclick="editProjectEpicPrompt(${global.TaskMDACoreUtils.jsArg(epicIdEncoded)})">Éditer</button>
                <button type="button" class="document-removal-btn" onclick="deleteProjectEpic(${global.TaskMDACoreUtils.jsArg(epicIdEncoded)})">Supprimer</button>
              ` : ''}
            </div>
          </div>
          ${featureList.length > 0
            ? `<ul class="space-y-2">${featureList.map(renderFeatureLine).join('')}</ul>`
            : '<p class="text-xs text-slate-500">Aucun lot rattaché.</p>'}
        </section>
      `;
    };

    const noEpicFeatures = featuresByEpic.get('__none__') || [];
    const noEpicTaskCount = taskCountByEpic.get('__none__') || 0;
    const noEpicDoneCount = taskDoneCountByEpic.get('__none__') || 0;
    const taskWithFeatureCount = Math.max(0, tasks.length - taskWithoutFeatureCount);
    const completionRate = tasks.length > 0 ? Math.round((taskDoneCount / tasks.length) * 100) : 0;

    return `
      <div class="rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 class="font-bold text-slate-800">Chantiers et lots</h3>
          <span class="text-xs text-slate-500">${epics.length} chantier(s) • ${features.length} lot(s)</span>
        </div>
        <div class="grid grid-cols-2 lg:grid-cols-5 gap-2 mb-4">
          <div class="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <p class="text-[11px] uppercase tracking-wide text-slate-500">Tâches actives</p>
            <p class="text-lg font-bold text-slate-800">${tasks.length}</p>
          </div>
          <div class="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <p class="text-[11px] uppercase tracking-wide text-slate-500">Avec un lot</p>
            <p class="text-lg font-bold text-indigo-700">${taskWithFeatureCount}</p>
          </div>
          <div class="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <p class="text-[11px] uppercase tracking-wide text-slate-500">Sans lot</p>
            <p class="text-lg font-bold text-amber-700">${taskWithoutFeatureCount}</p>
          </div>
          <div class="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <p class="text-[11px] uppercase tracking-wide text-slate-500">Terminées</p>
            <p class="text-lg font-bold text-emerald-700">${taskDoneCount}</p>
          </div>
          <div class="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <p class="text-[11px] uppercase tracking-wide text-slate-500">Avancement</p>
            <p class="text-lg font-bold text-slate-800">${completionRate}%</p>
          </div>
        </div>
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-3 mb-4">
          <div class="rounded-xl border border-slate-200 bg-white p-3">
            <p class="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">Ajouter un chantier</p>
            <div class="flex gap-2">
              <input id="project-epic-name-input" type="text" placeholder="Nom du chantier" class="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-sm" ${canManage ? '' : 'disabled'}>
              <button type="button" class="home-link" onclick="createProjectEpic()" ${canManage ? '' : 'disabled'}>Créer</button>
            </div>
          </div>
          <div class="rounded-xl border border-slate-200 bg-white p-3">
            <p class="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">Ajouter un lot</p>
            <div class="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-2">
              <input id="project-feature-name-input" type="text" placeholder="Nom du lot" class="min-w-0 px-3 py-2 border border-slate-300 rounded-lg text-sm" ${canManage ? '' : 'disabled'}>
              <select id="project-feature-epic-select" class="min-w-0 px-3 py-2 border border-slate-300 rounded-lg text-sm" ${canManage ? '' : 'disabled'}>${epicOptions}</select>
            </div>
            <div class="mt-2">
              <button type="button" class="home-link" onclick="createProjectFeature()" ${canManage ? '' : 'disabled'}>Créer</button>
            </div>
          </div>
        </div>
        <section class="rounded-xl border border-slate-200 bg-white p-3 mb-4">
          <p class="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-2">Actions rapides</p>
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div class="rounded-lg border border-slate-200 bg-slate-50 p-2">
              <p class="text-xs font-semibold text-slate-700 mb-2">Déplacer un lot vers un chantier</p>
              <div class="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-2">
                <select id="project-hierarchy-move-feature-id" class="min-w-0 px-3 py-2 border border-slate-300 rounded-lg text-sm" ${canManage ? '' : 'disabled'}>
                  <option value="">Sélectionner un lot</option>
                  ${features.map((feature) => `<option value="${escapeHtml(feature.featureId)}">${escapeHtml(feature.name || 'Lot')}</option>`).join('')}
                </select>
                <select id="project-hierarchy-move-epic-id" class="min-w-0 px-3 py-2 border border-slate-300 rounded-lg text-sm" ${canManage ? '' : 'disabled'}>
                  ${epicOptions}
                </select>
                <button type="button" class="home-link" onclick="moveFeatureToEpicQuick()" ${canManage ? '' : 'disabled'}>Déplacer</button>
              </div>
            </div>
            <div class="rounded-lg border border-slate-200 bg-slate-50 p-2">
              <p class="text-xs font-semibold text-slate-700 mb-2">Affecter une tâche à un lot</p>
              <div class="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-2">
                <select id="project-hierarchy-move-task-id" class="min-w-0 px-3 py-2 border border-slate-300 rounded-lg text-sm" ${canManage ? '' : 'disabled'}>
                  ${taskOptions}
                </select>
                <select id="project-hierarchy-move-task-feature-id" class="min-w-0 px-3 py-2 border border-slate-300 rounded-lg text-sm" ${canManage ? '' : 'disabled'}>
                  ${featureOptions}
                </select>
                <button type="button" class="home-link" onclick="moveTaskToFeatureQuick()" ${canManage ? '' : 'disabled'}>Affecter</button>
              </div>
            </div>
          </div>
          ${canManage ? `
            <div class="mt-3 grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div class="rounded-lg border border-slate-200 bg-slate-50 p-2">
                <p class="text-xs font-semibold text-slate-700 mb-2">Glisser les tâches</p>
                <div class="space-y-2 max-h-44 overflow-auto">
                  ${draggableTaskRows || '<p class="text-xs text-slate-500">Aucune tâche active.</p>'}
                </div>
              </div>
              <div class="rounded-lg border border-dashed border-slate-300 bg-white p-2" ondragover="allowHierarchyDrop(event)" ondrop="dropTaskOnFeature(event, '')">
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
                <button type="button" class="home-link" onclick="cancelProjectFeatureEditor()">Fermer</button>
              </div>
              <input id="project-feature-edit-id" type="hidden" value="">
              <div class="grid grid-cols-1 md:grid-cols-2 gap-2 mb-2">
                <input id="project-feature-edit-name" type="text" placeholder="Nom du lot" class="px-3 py-2 border border-slate-300 rounded-lg text-sm">
                <select id="project-feature-edit-epic" class="px-3 py-2 border border-slate-300 rounded-lg text-sm">${epicOptions}</select>
              </div>
              <textarea id="project-feature-edit-description" rows="2" placeholder="Description du lot" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"></textarea>
              <div class="mt-2 flex items-center justify-end gap-2">
                <button type="button" class="home-link" onclick="cancelProjectFeatureEditor()">Annuler</button>
                <button type="button" class="home-link" onclick="saveProjectFeatureEditor()">Enregistrer</button>
              </div>
            </section>
          ` : ''}
          ${epics.length > 0 ? epics.map(renderEpicBlock).join('') : '<p class="text-sm text-slate-500">Aucun chantier défini.</p>'}
          <section class="rounded-xl border border-dashed border-slate-300 bg-white p-3" ${canManage ? 'ondragover="allowHierarchyDrop(event)" ondrop="dropFeatureOnEpic(event, \'\')"' : ''}>
            <div class="flex items-center justify-between gap-2 mb-2">
              <h4 class="text-sm font-bold text-slate-700">Lots sans chantier</h4>
              <div class="flex items-center gap-2">
                <span class="inline-flex items-center px-2 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700">${noEpicFeatures.length}</span>
                <span class="inline-flex items-center px-2 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700">${noEpicTaskCount} tâche(s)</span>
                <span class="inline-flex items-center px-2 py-1 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700">${noEpicDoneCount} terminée(s)</span>
              </div>
            </div>
            ${noEpicFeatures.length > 0
              ? `<ul class="space-y-2">${noEpicFeatures.map(renderFeatureLine).join('')}</ul>`
              : '<p class="text-xs text-slate-500">Aucun lot sans chantier.</p>'}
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
