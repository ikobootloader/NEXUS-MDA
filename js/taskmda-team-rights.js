/**
 * Droits de la personne connectée dans un projet, et groupes.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

async function resolveUserRowsByIds(userIds = []) {
  const [users, directory] = await Promise.all([getAllDecrypted('users', 'userId'), getAllDecrypted('directoryUsers', 'userId')]);
  const names = new Map([...directory, ...users].map(({ userId, name }) => [userId, name]));
  return [...new Set(userIds.filter(Boolean))].map((userId) => ({ userId, displayName: names.get(userId)?.trim() || fallbackDirectoryName(userId) }));
}

/** Groupe choisi pour une tâche : `global:<clé>` pour un groupe des référentiels, sinon l'identifiant d'un groupe du projet. */
function resolveTaskSelectedGroupContext(state, groupValue) {
  if (!state?.project || !groupValue) return null;
  if (groupValue.startsWith('global:')) {
    const group = groupCatalog.find(({ groupKey }) => `global:${groupKey}` === groupValue);
    return group ? { groupId: null, groupName: group.name, groupDescription: group.description || '', memberUserIds: group.memberUserIds || [] } : null;
  }
  const group = state.groups.find(({ groupId }) => groupId === groupValue);
  const name = group?.name || '';
  const people = (state.userGroups || []).find((item) => item.groupId === groupValue || (name && normalizeSearch(item.name) === normalizeSearch(name)));
  return { groupId: groupValue, groupName: name, groupDescription: group?.description || '', memberUserIds: people?.memberUserIds || [] };
}

/** Associe un groupe au projet, avec ses membres ; renvoie les champs à écrire dans la tâche, ou `null`. */
async function joinTaskGroup(projectId, groupValue) {
  const context = resolveTaskSelectedGroupContext(await getProjectState(projectId), groupValue);
  if (!context) {
    showToast('Groupe introuvable. Rechargez et réessayez.');
    return null;
  }
  const joined = await nexusApi.groups.join(projectId, {
    groupId: context.groupId, name: context.groupName, description: context.groupDescription, members: await resolveUserRowsByIds(context.memberUserIds)
  });
  if (!joined.ok) return null;
  if (joined.addedCount) showToast(`${joined.addedCount} membre(s) du groupe ajouté(s) au projet`);
  return { groupId: joined.group.groupId, groupName: context.groupName };
}

async function listTaskGroupMembers(state, groupValue) {
  const context = resolveTaskSelectedGroupContext(state, groupValue);
  return (await resolveUserRowsByIds(context?.memberUserIds)).map(({ userId, displayName }) => ({ userId, name: displayName }));
}

async function renderProjectGroupMemberSelect(state) {
  const select = document.getElementById('group-members-input');
  const members = await getProjectMembersResolved(state);
  const chosen = new Set(Array.from(select.selectedOptions, ({ value }) => value));
  select.innerHTML = members.map(member => `
        <option value="${escapeHtml(member.userId)}"${chosen.has(member.userId) ? ' selected' : ''}>${escapeHtml(member.displayNameResolved)}</option>
      `).join('');
}

function getMyProjectRole(state = currentProjectState) {
  if (!state?.project || !currentUser?.userId) return null;
  if (isSuperAdmin()) return 'owner';
  const member = (state?.members || []).find(m => m.userId === currentUser?.userId);
  if (member?.role) return member.role;
  const isRemoved = (state.removedMembers || []).some((m) => m.userId === currentUser.userId);
  if (!isRemoved && state.project.createdBy && state.project.createdBy === currentUser.userId) return 'owner';
  return null;
}

function normalizeProjectRole(role) {
  return getProjectRoleMeta(role).baseRole;
}

function hasProjectRole(state = currentProjectState) {
  return Boolean(getMyProjectRole(state));
}

function isProjectOwner(state = currentProjectState) {
  return normalizeProjectRole(getMyProjectRole(state)) === 'owner';
}

function isProjectManagerOrOwner(state = currentProjectState) {
  const role = normalizeProjectRole(getMyProjectRole(state));
  return role === 'owner' || role === 'manager';
}

/** Un projet archivé pour tous se consulte, mais ne se modifie plus avant sa restauration. */
function isProjectReadOnly(state = currentProjectState) {
  return Boolean(state?.project?.archivedForAllAt);
}

function canEditProjectMeta(state = currentProjectState) {
  return !isProjectReadOnly(state) && isProjectManagerOrOwner(state);
}

function canManageProjectDocument(doc, state = currentProjectState) {
  if (isProjectReadOnly(state)) return false;
  return canEditProjectMeta(state) || Boolean(doc?.createdBy && doc.createdBy === currentUser?.userId);
}

function canDeleteProjectMeta(state = currentProjectState) {
  return isProjectOwner(state);
}

function canCreateTaskInProject(state = currentProjectState) {
  return !isProjectReadOnly(state) && hasProjectRole(state);
}

const isMineOrManaged = (authorId, state) => isProjectManagerOrOwner(state) || authorId === currentUser?.userId;

function canEditTaskInProject(task, state = currentProjectState) {
  return Boolean(task) && !isProjectReadOnly(state) && isMineOrManaged(task.createdBy, state);
}

function canChangeTaskStatus(task, state = currentProjectState) {
  if (!task || isProjectReadOnly(state)) return false;
  if (canEditTaskInProject(task, state)) return true;
  const assigneeEntries = getTaskAssigneeEntries(task, state);
  if (assigneeEntries.some(a => a.userId && a.userId === currentUser?.userId)) return true;
  const me = normalizeSearch(currentUser?.name || '');
  return assigneeEntries.some(a => normalizeSearch(a.name || '') === me);
}

const canDeleteTaskInProject = canEditTaskInProject;

function canSendProjectMessage(state = currentProjectState) {
  return !isProjectReadOnly(state) && hasProjectRole(state);
}

function canEditProjectMessage(msg, state = currentProjectState) {
  return Boolean(msg) && !isProjectReadOnly(state) && isMineOrManaged(msg.author, state);
}

const canDeleteProjectMessage = canEditProjectMessage;

function canReadProjectActivity(state = currentProjectState) {
  return isProjectManagerOrOwner(state);
}

/** Son propre rôle ne se change pas ; un manager n'agit que sur les simples membres, sans pouvoir les promouvoir. */
function canManageProjectMember(member, nextRole, state = currentProjectState) {
  if (member.userId === currentUser?.userId || isProjectReadOnly(state)) return false;
  if (isProjectOwner(state)) return true;
  return canManageProjectCollaboration(state) && member.role === 'member' && (nextRole || 'member') === 'member';
}

function canManageProjectCollaboration(state = currentProjectState) {
  return !isProjectReadOnly(state) && isProjectManagerOrOwner(state);
}

const getGroupNameById = (state, groupId) => (groupId && state?.groups?.find((group) => group.groupId === groupId)?.name) || '';
const getTaskGroupName = (task, state = currentProjectState) => task?.groupName || getGroupNameById(state, task?.groupId);

const isActiveItem = (item) => item && String(item.status || '').trim().toLowerCase() !== 'archived';

/** Lot de la tâche, et chantier de ce lot ; `null` s'il n'y en a pas, ou s'il est archivé. */
function getTaskFeature(task, state = currentProjectState) {
  const feature = task?.featureId && state?.features?.find(({ featureId }) => featureId === task.featureId);
  return isActiveItem(feature) ? feature : null;
}

function getTaskEpic(task, state = currentProjectState) {
  const id = getTaskFeature(task, state)?.epicId;
  const epic = id && state.epics?.find(({ epicId }) => epicId === id);
  return isActiveItem(epic) ? epic : null;
}

const getTaskFeatureName = (task, state = currentProjectState) => getTaskFeature(task, state)?.name || '';
const getTaskEpicName = (task, state = currentProjectState) => getTaskEpic(task, state)?.name || '';
