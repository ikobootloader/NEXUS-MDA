/**
 * Droits de la personne connectée dans un projet, et groupes.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
 */

async function resolveUserRowsByIds(userIds = []) {
  const ids = Array.from(new Set((userIds || []).map(id => String(id || '').trim()).filter(Boolean)));
  if (ids.length === 0) return [];
  const users = await getAllDecrypted('users', 'userId');
  const usersById = new Map((users || []).map(user => [String(user.userId || ''), user]));
  const directory = await getAllDecrypted('directoryUsers', 'userId');
  const directoryById = new Map((directory || []).map(user => [String(user.userId || ''), user]));
  return ids.map((userId) => {
    const user = usersById.get(userId) || directoryById.get(userId);
    return {
      userId,
      displayName: String(user?.name || '').trim() || fallbackDirectoryName(userId)
    };
  });
}

async function resolveTaskSelectedGroupContext(state, rawGroupValue = '') {
  const rawValue = String(rawGroupValue || '').trim();
  if (!state?.project || !rawValue) return null;
  if (rawValue.startsWith('global:')) {
    const groupKey = rawValue.slice('global:'.length);
    const globalGroup = (groupCatalog || []).find(group => String(group.groupKey || '') === groupKey);
    if (!globalGroup) return null;
    return {
      scope: 'global',
      groupKey,
      groupId: null,
      groupName: String(globalGroup.name || '').trim(),
      groupDescription: String(globalGroup.description || '').trim(),
      memberUserIds: Array.from(new Set((globalGroup.memberUserIds || []).map(id => String(id || '').trim()).filter(Boolean)))
    };
  }
  const projectGroup = (state.groups || []).find(group => group.groupId === rawValue);
  const groupName = String(projectGroup?.name || '').trim();
  const linkedUserGroup = (state.userGroups || []).find(group =>
    group.groupId === rawValue || (groupName && normalizeSearch(group.name) === normalizeSearch(groupName))
  );
  return {
    scope: 'project',
    groupKey: normalizeCatalogKey(groupName),
    groupId: rawValue,
    groupName,
    groupDescription: String(projectGroup?.description || '').trim(),
    memberUserIds: Array.from(new Set((linkedUserGroup?.memberUserIds || []).map(id => String(id || '').trim()).filter(Boolean)))
  };
}

/** Associe un groupe au projet, avec ses membres ; renvoie les champs à écrire dans la tâche, ou `null`. */
async function joinTaskGroup(projectId, groupValue) {
  const context = await resolveTaskSelectedGroupContext(await getProjectState(projectId), groupValue);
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
  const context = await resolveTaskSelectedGroupContext(state, groupValue);
  return (await resolveUserRowsByIds(context?.memberUserIds)).map(({ userId, displayName }) => ({ userId, name: displayName }));
}

async function renderMemberSelectOptions(state, selectId) {
  const select = document.getElementById(selectId);
  if (!select) return;
  const members = await getProjectMembersResolved(state);
  select.innerHTML = members.map(member => `
        <option value="${escapeHtml(member.userId)}">${escapeHtml(member.displayNameResolved)}</option>
      `).join('');
}

async function renderProjectGroupMemberSelect(state) {
  await renderMemberSelectOptions(state, 'group-members-input');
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

function canEditTaskInProject(task, state = currentProjectState) {
  if (!task || isProjectReadOnly(state)) return false;
  if (isProjectManagerOrOwner(state)) return true;
  return task.createdBy === currentUser?.userId;
}

function canChangeTaskStatus(task, state = currentProjectState) {
  if (!task || isProjectReadOnly(state)) return false;
  if (canEditTaskInProject(task, state)) return true;
  const assigneeEntries = getTaskAssigneeEntries(task, state);
  if (assigneeEntries.some(a => a.userId && a.userId === currentUser?.userId)) return true;
  const me = normalizeSearch(currentUser?.name || '');
  return assigneeEntries.some(a => normalizeSearch(a.name || '') === me);
}

function canDeleteTaskInProject(task, state = currentProjectState) {
  if (!task || isProjectReadOnly(state)) return false;
  if (isProjectManagerOrOwner(state)) return true;
  return task.createdBy === currentUser?.userId;
}

function canSendProjectMessage(state = currentProjectState) {
  return !isProjectReadOnly(state) && hasProjectRole(state);
}

function canEditProjectMessage(msg, state = currentProjectState) {
  if (!msg || isProjectReadOnly(state)) return false;
  if (isProjectManagerOrOwner(state)) return true;
  return msg.author === currentUser?.userId;
}

function canDeleteProjectMessage(msg, state = currentProjectState) {
  return canEditProjectMessage(msg, state);
}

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

function getGroupNameById(state, groupId) {
  if (!groupId) return '';
  const group = (state?.groups || []).find(g => g.groupId === groupId);
  return group?.name || '';
}

function getTaskGroupName(task, state = currentProjectState) {
  if (!task) return '';
  if (task.groupName) return String(task.groupName);
  return getGroupNameById(state, task.groupId);
}

function getTaskFeature(task, state = currentProjectState) {
  if (!task || !state) return null;
  const featureId = String(task.featureId || '').trim();
  if (!featureId) return null;
  const feature = (state.features || []).find((item) => String(item?.featureId || '').trim() === featureId);
  if (!feature) return null;
  if (String(feature.status || '').trim().toLowerCase() === 'archived') return null;
  return feature;
}

function getTaskFeatureName(task, state = currentProjectState) {
  const feature = getTaskFeature(task, state);
  return feature ? String(feature.name || '').trim() : '';
}

function getTaskEpic(task, state = currentProjectState) {
  const feature = getTaskFeature(task, state);
  if (!feature || !state) return null;
  const epicId = String(feature.epicId || '').trim();
  if (!epicId) return null;
  const epic = (state.epics || []).find((item) => String(item?.epicId || '').trim() === epicId);
  if (!epic) return null;
  if (String(epic.status || '').trim().toLowerCase() === 'archived') return null;
  return epic;
}

function getTaskEpicName(task, state = currentProjectState) {
  const epic = getTaskEpic(task, state);
  return epic ? String(epic.name || '').trim() : '';
}
