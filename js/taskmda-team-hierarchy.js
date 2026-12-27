/**
 * Chantiers et lots d'un projet.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
 */

function renderProjectHierarchy(state) {
  const container = document.getElementById('project-hierarchy-panel');
  if (!container) return;
  const canManage = canManageProjectCollaboration(state);
  const html = window.TaskMDAHierarchy.renderProjectHierarchyPanel({ state, canManage });
  if (html === container.source) return;
  // Le changement d'un collègue n'efface pas la saisie en cours ; après un geste fait ici, `source` est vide et les champs aussi.
  const typed = container.source ? Array.from(container.querySelectorAll('input, textarea, select'), ({ id, value }) => [id, value]) : [];
  const isEditing = typed.length && document.getElementById('project-feature-editor')?.classList.contains('hidden') === false;
  const focusedId = container.contains(document.activeElement) && document.activeElement.id;
  container.source = html;
  container.innerHTML = html;
  typed.forEach(([id, value]) => { if (value) document.getElementById(id).value = value; });
  if (isEditing) document.getElementById('project-feature-editor').classList.remove('hidden');
  if (focusedId) document.getElementById(focusedId)?.focus();
}

/** Après une écriture sur les chantiers et lots ; un refus est déjà signalé par l'API. */
async function showHierarchyChange(result, message) {
  if (!result.ok) return;
  document.getElementById('project-hierarchy-panel').source = ''; // la saisie est enregistrée : les champs se vident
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

function openProjectFeatureEditor(featureIdEncoded) {
  const featureId = decodeURIComponent(featureIdEncoded);
  const feature = currentProjectState.features.find((item) => item.featureId === featureId);
  Object.entries({ id: featureId, name: feature.name, description: feature.description, epic: feature.epicId })
    .forEach(([field, value]) => { document.getElementById(`project-feature-edit-${field}`).value = value || ''; });
  document.getElementById('project-feature-editor').classList.remove('hidden');
  document.getElementById('project-feature-edit-name').select();
}

function cancelProjectFeatureEditor() {
  document.getElementById('project-feature-editor').classList.add('hidden');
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
  const taskId = event.dataTransfer.getData('text/plain');
  if (!currentProjectState.tasks.some((task) => task.taskId === taskId)) return; // un lot : il va dans le chantier autour
  event.preventDefault();
  event.stopPropagation();
  await moveTaskToFeature(taskId, decodeURIComponent(featureIdEncoded));
}
