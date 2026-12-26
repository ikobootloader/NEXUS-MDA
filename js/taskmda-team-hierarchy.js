/**
 * Chantiers et lots d'un projet.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
 */

function renderProjectHierarchy(state) {
  const container = document.getElementById('project-hierarchy-panel');
  if (!container) return;
  const canManage = canManageProjectCollaboration(state);
  container.innerHTML = window.TaskMDAHierarchy.renderProjectHierarchyPanel({
    state,
    canManage,
    escapeHtml
  });
}

/** Après une écriture sur les chantiers et lots ; un refus est déjà signalé par l'API. */
async function showHierarchyChange(result, message) {
  if (!result.ok) return;
  currentProjectState = await getProjectState(currentProjectId);
  renderProjectHierarchy(currentProjectState);
  projectScreenRuntime.render();
  showToast(message);
}

async function createProjectEpic() {
  const name = document.getElementById('project-epic-name-input').value;
  await showHierarchyChange(await nexusApi.epics.create(currentProjectId, { name }), 'Chantier créé');
}

async function createProjectFeature() {
  const name = document.getElementById('project-feature-name-input').value;
  const epicId = document.getElementById('project-feature-epic-select').value;
  await showHierarchyChange(await nexusApi.features.create(currentProjectId, { name, epicId }), 'Lot créé');
}

async function editProjectEpicPrompt(epicIdEncoded) {
  const epicId = decodeURIComponent(epicIdEncoded);
  const epic = (currentProjectState.epics || []).find((item) => item.epicId === epicId);
  const answer = await window.TaskMDAUI.ask({
    title: 'Renommer le chantier',
    fields: [{ name: 'name', label: 'Nom', value: epic?.name || '', required: true }],
    confirmLabel: 'Renommer'
  });
  if (!answer?.name) return;
  await showHierarchyChange(await nexusApi.epics.update(currentProjectId, epicId, { name: answer.name }), 'Chantier mis à jour');
}

async function deleteProjectEpic(epicIdEncoded) {
  const epicId = decodeURIComponent(epicIdEncoded);
  const epic = (currentProjectState.epics || []).find((item) => item.epicId === epicId);
  if (!await window.TaskMDAUI.askDelete(`Supprimer le chantier « ${epic?.name || 'Chantier'} » ? Ses lots seront détachés.`)) return;
  await showHierarchyChange(await nexusApi.epics.remove(currentProjectId, epicId), 'Chantier supprimé');
}

async function openProjectFeatureEditor(featureIdEncoded) {
  if (!currentProjectId || !currentProjectState) return;
  if (!canManageProjectCollaboration(currentProjectState)) {
    showToast('Action non autorisée');
    return;
  }
  const featureId = decodeURIComponent(String(featureIdEncoded || ''));
  const feature = (currentProjectState.features || []).find((item) => String(item?.featureId || '') === featureId);
  if (!feature) {
    showToast('Lot introuvable');
    return;
  }
  const editor = document.getElementById('project-feature-editor');
  const idInput = document.getElementById('project-feature-edit-id');
  const nameInput = document.getElementById('project-feature-edit-name');
  const descInput = document.getElementById('project-feature-edit-description');
  const epicInput = document.getElementById('project-feature-edit-epic');
  if (!editor || !idInput || !nameInput || !descInput || !epicInput) {
    showToast('Éditeur de lot indisponible');
    return;
  }
  idInput.value = featureId;
  nameInput.value = String(feature.name || '');
  descInput.value = String(feature.description || '');
  epicInput.value = String(feature.epicId || '');
  editor.classList.remove('hidden');
  nameInput.focus();
  nameInput.select();
}

function cancelProjectFeatureEditor() {
  const editor = document.getElementById('project-feature-editor');
  const idInput = document.getElementById('project-feature-edit-id');
  const nameInput = document.getElementById('project-feature-edit-name');
  const descInput = document.getElementById('project-feature-edit-description');
  const epicInput = document.getElementById('project-feature-edit-epic');
  if (idInput) idInput.value = '';
  if (nameInput) nameInput.value = '';
  if (descInput) descInput.value = '';
  if (epicInput) epicInput.value = '';
  if (editor) editor.classList.add('hidden');
}

async function saveProjectFeatureEditor() {
  const [featureId, name, description, epicId] = ['id', 'name', 'description', 'epic']
    .map((field) => document.getElementById(`project-feature-edit-${field}`).value.trim());
  await showHierarchyChange(await nexusApi.features.update(currentProjectId, featureId, { name, description, epicId: epicId || null }), 'Lot mis à jour');
}

async function deleteProjectFeature(featureIdEncoded) {
  const featureId = decodeURIComponent(featureIdEncoded);
  const feature = (currentProjectState.features || []).find((item) => item.featureId === featureId);
  if (!await window.TaskMDAUI.askDelete(`Supprimer le lot « ${feature?.name || 'Lot'} » ? Ses tâches seront détachées.`)) return;
  await showHierarchyChange(await nexusApi.features.remove(currentProjectId, featureId), 'Lot supprimé');
}

async function moveFeatureToEpic(featureId, epicId) {
  if (!featureId) return showToast('Sélectionnez un lot');
  await showHierarchyChange(await nexusApi.features.move(currentProjectId, featureId, epicId), 'Lot déplacé');
}

async function moveTaskToFeature(taskId, featureId) {
  if (!taskId) return showToast('Sélectionnez une tâche');
  await showHierarchyChange(await nexusApi.features.assignTask(currentProjectId, taskId, featureId), 'Tâche déplacée');
}

async function moveFeatureToEpicQuick() {
  await moveFeatureToEpic(document.getElementById('project-hierarchy-move-feature-id').value, document.getElementById('project-hierarchy-move-epic-id').value);
}

async function moveTaskToFeatureQuick() {
  await moveTaskToFeature(document.getElementById('project-hierarchy-move-task-id').value, document.getElementById('project-hierarchy-move-task-feature-id').value);
}

function allowHierarchyDrop(event) {
  if (!event) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
}

function startHierarchyDrag(event, idEncoded) {
  event.dataTransfer.setData('text/plain', decodeURIComponent(idEncoded));
  event.dataTransfer.effectAllowed = 'move';
}

async function dropFeatureOnEpic(event, epicIdEncoded) {
  event.preventDefault();
  await moveFeatureToEpic(event.dataTransfer.getData('text/plain'), decodeURIComponent(epicIdEncoded));
}

async function dropTaskOnFeature(event, featureIdEncoded) {
  event.preventDefault();
  await moveTaskToFeature(event.dataTransfer.getData('text/plain'), decodeURIComponent(featureIdEncoded));
}
