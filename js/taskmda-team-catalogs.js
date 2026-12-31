/**
 * Listes communes : thématiques, groupes, logiciels, liens rapides et réglages d'équipe.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

async function refreshGlobalTaxonomyCache() {
  const [themes, storedGroups, softwareVersions] = await Promise.all([
    getAllDecrypted('globalThemes', 'themeKey'), getAllDecrypted('globalGroups', 'groupKey'), getAllDecrypted('softwareVersions', 'softwareId')
  ]);
  const groups = new Map(storedGroups.map((group) => [group.groupKey, group]));
  // Anciennes clés, avec des espaces.
  for (const group of storedGroups.filter(({ name, groupKey }) => name && groupKey && normalizeCatalogKey(name) !== groupKey)) {
    const corrected = { ...group, groupKey: normalizeCatalogKey(group.name) };
    await deleteFromStore('globalGroups', group.groupKey);
    await putEncrypted('globalGroups', corrected, 'groupKey');
    groups.delete(group.groupKey);
    groups.set(corrected.groupKey, corrected);
  }

  globalThemeCatalog = (themes || [])
    .filter(item => item && item.themeKey && item.name)
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'fr'));
  globalGroupCatalog = [...groups.values()]
    .filter(item => item && item.groupKey && item.name)
    .map((item) => {
      const fromMemberUserIds = Array.isArray(item.memberUserIds) ? item.memberUserIds : [];
      const fromMemberIds = Array.isArray(item.memberIds) ? item.memberIds : [];
      const fromMembersArray = Array.isArray(item.members)
        ? item.members.map((m) => typeof m === 'string' ? m : (m?.userId || '')).filter(Boolean)
        : [];
      const memberUserIds = Array.from(new Set([
        ...fromMemberUserIds,
        ...fromMemberIds,
        ...fromMembersArray
      ].map(id => String(id || '').trim()).filter(Boolean)));
      return {
        ...item,
        memberUserIds
      };
    })
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'fr'));
  groupCatalog = (await readWorkflowMembers()).unitGroups
    .concat(globalGroupCatalog.map((group) => ({ ...group, source: 'local' })));
  globalSoftwareVersionCatalog = (softwareVersions || [])
    .filter(item => item && item.softwareId && item.softwareName && item.version)
    .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
}

/** Change des fiches communes d'un seul geste ; les droits sont déjà vérifiés par l'appelant. */
async function changeSharedRows(storeNames, work) {
  await nexusApi.workflow.load(storeNames);
  return nexusApi.workflow.run(work, { system: true });
}

/** Une thématique déjà au catalogue n'est pas réécrite : chaque écriture part à toute l'équipe. `renames` : l'écriture choisie remplace l'ancienne. */
async function upsertGlobalTheme(theme, { renames = false } = {}) {
  const name = String(theme || '').trim();
  const themeKey = normalizeCatalogKey(name);
  if (!themeKey) return;
  const existing = await getDecrypted('globalThemes', themeKey, 'themeKey');
  if (existing && (!renames || existing.name === name)) return;
  await changeSharedRows(['globalThemes'], (tx) => tx.put('globalThemes', { themeKey, name, createdAt: existing?.createdAt || Date.now() }));
}

async function getKnownUsersForGlobalGroups() {
  await refreshKnownUsersCache();
  return Array.from(knownUsersCache.values())
    .filter(u => u && u.userId && u.name)
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'fr'));
}

/**
 * Personnes à proposer dans une liste, avec le nom à y montrer (`choice`). Des homonymes y sont distingués par leur service
 * ou leur poste dans Workflow, sinon par la fin de leur identifiant ; les autres gardent leur nom.
 */
async function distinguishPeople(people) {
  const myOtherIds = new Set([...getCurrentUserIdAliases()].filter((id) => id !== currentUser.userId));
  const shown = people.filter(({ userId }) => !myOtherIds.has(userId));
  const homonyms = [...Map.groupBy(shown, ({ name }) => normalizeSearch(name).trim()).values()].filter((group) => group.length > 1);
  if (!homonyms.length) return shown.map((person) => ({ ...person, choice: person.name }));
  const [agents, services, titles] = await Promise.all(['workflowAgents', 'workflowServices', 'workflowJobTitles'].map((storeName) => getAllDecrypted(storeName, 'id')));
  const agentOf = ({ agentId, userId }) => agents.find(({ id, metadata }) => id === agentId || (userId && metadata?.userId === userId));
  const nameIn = (rows, id) => rows.find((row) => row.id === id)?.name;
  const choices = new Map();
  const outdated = new Set();
  homonyms.forEach((group) => {
    // Un collègue ajouté par son nom avant sa première connexion a une fiche provisoire : elle s'efface devant son vrai compte.
    const accounts = new Set(invitations.findByName(group[0].name).map(({ userId }) => userId));
    const isProvisional = (person) => accounts.size > 0 && !accounts.has(person.userId) && person.userId !== currentUser.userId && !agentOf(person);
    const distinct = group.filter((person) => !isProvisional(person));
    group.filter(isProvisional).forEach((person) => outdated.add(person));
    if (distinct.length < 2) return;
    const clues = distinct.map((person) => {
      const agent = agentOf(person);
      return [nameIn(services, agent?.serviceId), nameIn(titles, agent?.titleRefId) || agent?.title];
    });
    distinct.forEach((person, index) => {
      if (person.userId === currentUser.userId) return; // sur son propre poste, chacun garde son nom
      const clue = clues[index].find((value, rank) => value && clues.every((other, place) => place === index || other[rank] !== value));
      choices.set(person, `${person.name} (${String(clue || `compte ${(person.userId || person.agentId).slice(-4)}`).replace(/[[\]]/g, '')})`);
    });
  });
  return shown.filter((person) => !outdated.has(person)).map((person) => ({ ...person, choice: choices.get(person) || person.name }));
}

const listPeopleToChoose = async () => distinguishPeople(await getKnownUsersForGlobalGroups());

async function deleteGlobalThemeByKey(themeKey) {
  if (!isValidIdbKey(themeKey)) return;
  await changeSharedRows(['globalThemes'], (tx) => tx.remove('globalThemes', themeKey));
}

async function deleteGlobalGroupByKey(groupKey) {
  if (!isValidIdbKey(groupKey)) return;
  await changeSharedRows(['globalGroups'], (tx) => tx.remove('globalGroups', groupKey));
}

async function repairGlobalGroupsMembersFromProjects() {
  if (globalGroupMemberRepairAttempted) return 0;
  globalGroupMemberRepairAttempted = true;

  const groups = await getAllDecrypted('globalGroups', 'groupKey');
  const emptyGroups = (groups || []).filter((group) => {
    const ids = Array.isArray(group?.memberUserIds) ? group.memberUserIds : [];
    return ids.length === 0 && String(group?.groupKey || '').trim();
  });
  if (emptyGroups.length === 0) return 0;

  const projects = await getAllProjects();
  if (!projects || projects.length === 0) return 0;

  const membersByGroupKey = new Map();
  for (const project of projects) {
    const projectId = String(project?.projectId || '').trim();
    if (!projectId) continue;
    let state = null;
    try {
      state = await getProjectState(projectId, { ignoreAccessCheck: true });
    } catch {
      state = null;
    }
    if (!state) continue;
    const userGroups = Array.isArray(state.userGroups) ? state.userGroups : [];
    userGroups.forEach((group) => {
      const key = normalizeCatalogKey(group?.name || '');
      if (!key) return;
      const memberIds = Array.from(new Set((group?.memberUserIds || []).map((id) => String(id || '').trim()).filter(Boolean)));
      if (memberIds.length === 0) return;
      if (!membersByGroupKey.has(key)) membersByGroupKey.set(key, new Set());
      const bucket = membersByGroupKey.get(key);
      memberIds.forEach((id) => bucket.add(id));
    });
  }

  const repaired = [];
  for (const group of emptyGroups) {
    const key = String(group.groupKey || '').trim();
    if (!key) continue;
    const membersSet = membersByGroupKey.get(key);
    const memberUserIds = membersSet ? Array.from(membersSet) : [];
    if (memberUserIds.length === 0) continue;
    repaired.push({ ...group, memberUserIds, members: memberUserIds });
  }
  if (repaired.length) await changeSharedRows(['globalGroups'], (tx) => repaired.forEach((group) => tx.put('globalGroups', group)));
  return repaired.length;
}

/** Nom, couleurs, administration et rôles : communs à l'équipe, modifiés par l'administrateur. */
async function saveBranding(patch) {
  if (!isAppAdmin()) return false;
  if (sharedFolderHandle) {
    if (!await adminFile.canSign()) {
      showToast('Ce poste n’a pas votre clé d’administrateur : voyez Réglages › Personnes et droits');
      return false;
    }
    for (const role of ['adminUserId', 'superAdminUserId']) {
      if (patch[role] && patch[role] !== appBranding[role] && !await settlePendingKey(patch[role], (name) => window.TaskMDAUI.askConfirm(
        `Confier ce rôle à ${name} malgré le changement de sa clé ?\n\nCela arrive après une réinstallation. Vérifiez auprès de cette personne avant de lui donner des droits.`,
        { confirmLabel: 'Confier', cancelLabel: 'Ne pas confier' }
      ))) return false;
    }
  }
  await saveAppBrandingConfig({ ...appBranding, ...patch, updatedAt: Date.now() }, { sync: true });
  return true;
}

/** Clé de l'administrateur perdue : la personne se propose, ses collègues l'acceptent ou non. */
async function takeOverAdministration() {
  if (!await window.TaskMDAUI.askConfirm(
    'Reprendre l’administration avec ce poste ?\n\nÀ faire seulement si l’administrateur ne peut plus utiliser l’application. Chaque collègue devra l’accepter dans ses notifications.',
    { confirmLabel: 'Reprendre' }
  )) return;
  const next = normalizeAppBrandingConfig({ ...appBranding, ...(!isAppAdmin() && { adminUserId: currentUser.userId }), updatedAt: Date.now() });
  await adminFile.write(next, { isTakeover: true });
  await saveAppBrandingConfig(next, { sync: false });
  showToast('Vos collègues devront l’accepter à leur prochaine connexion');
}

async function saveProjectRoles(roleCatalog) {
  if (!await saveBranding({ roleCatalog })) return false;
  if (currentProjectState) {
    await renderProjectCollaborationPanels(currentProjectState, { includeExtended: false });
  }
  return true;
}

async function renderProjectCollaborationPanels(state, options = {}) {
  if (!state) return;
  const includeExtended = options.includeExtended === true;
  await projectMembersDomainRuntime?.renderProjectMembers?.(state);
  projectMembersDomainRuntime?.renderProjectInvitations?.(state);
  projectMembersDomainRuntime?.renderProjectPermissionMatrix?.(state);
  if (!includeExtended) return;
  await projectMembersDomainRuntime?.renderProjectGroups?.(state);
  projectMembersDomainRuntime?.renderProjectThemes?.(state);
}

async function addGlobalTheme(name) {
  await upsertGlobalTheme(name, { renames: true });
  await refreshGlobalTaxonomyCache();
}

/** Thématiques partagées entre postes : renommage et suppression réservés à l'Admin application. */
async function removeGlobalTheme(name) {
  if (!isAppAdmin()) {
    showToast('Action réservée à l’administrateur');
    return false;
  }
  const theme = globalThemeCatalog.find((item) => item.name === name);
  if (theme) await deleteGlobalThemeByKey(theme.themeKey);
  await refreshGlobalTaxonomyCache();
  return true;
}

async function renameGlobalTheme({ from, to }) {
  // Seule la casse change : la même fiche est gardée.
  if (normalizeCatalogKey(from) !== normalizeCatalogKey(to) && !await removeGlobalTheme(from)) return false;
  await addGlobalTheme(to);
  return true;
}

async function removeGlobalGroup(groupKey) {
  await deleteGlobalGroupByKey(groupKey);
  await refreshGlobalTaxonomyCache();
}

async function canEditSiVersions() {
  if (isAppAdmin()) return true;
  const agents = await getAllDecrypted('workflowAgents', 'id');
  return !!window.TaskMDAWorkflow.isWorkflowManagerForIdentity(agents, currentUser?.userId, currentUser?.name);
}

/** Tâches ouvertes qui citent un logiciel : ni archivées, ni suspendues, ni terminées. */
async function listSoftwareTasks() {
  const tasks = await getGlobalTasksList();
  return tasks.filter((task) => String(task.softwareName || '').trim() && !task.archivedAt && !CARDS_HIDDEN_TASK_STATUSES.has(task.status || 'todo'));
}

/** Fichiers joints à une version : enregistrés dans Documents, partagés si un dossier l'est. */
async function addSheetFiles(files, { rubric, theme }) {
  try {
    const stored = await docStorageBindingRuntime.storeDocumentFiles(files, { projectId: 'global', scope: 'global', rubric, theme });
    if (!stored.length) return null;
    const ids = await createStandaloneDocuments(stored, { theme, sharingMode: sharedFolderHandle ? 'shared' : 'private' });
    return { ids, discard: () => cleanupGlobalDocsByIds(ids) };
  } catch (error) {
    showToast(`Ajout impossible : ${error.message}`);
    return null;
  }
}

// Logiciels : la fiche Workflow › Référentiels › Logiciels est le référentiel. Fiches et versions sont rapprochées
// par nom normalisé (casse, accents, espaces de bord ignorés), même règle qu'État du SI et le Workflow.
function softwareNameKey(name) {
  return normalizeSearch(name).trim();
}

/** Nom courant et anciens noms (alias conservés au renommage dans le Workflow) d'une fiche logiciel. */
function softwareNamesOf(item) {
  return [item?.name].concat(Array.isArray(item?.metadata?.aliases) ? item.metadata.aliases : []);
}

const SOFTWARE_VERSIONS_SHARED_KEY = 'taskmda_software_versions_shared_v1';
const EVOLUTIONS_SHARED_KEY = 'taskmda_evolutions_shared_v1';
const SHARED_THEMES_ONCE_KEY = 'taskmda_global_themes_shared_v1';

/**
 * Envoi unique (une fois par poste), au dossier partagé, des lignes saisies avant le partage de ce store.
 * Les lignes saisies ensuite sont diffusées à chaque enregistrement. Sans dossier partagé : réessayé plus tard.
 */
async function shareExistingRowsOnce(storeName, idField, flagKey) {
  if (!sharedFolderHandle || localStorage.getItem(flagKey) === '1') return 0;
  const rows = await getAllDecrypted(storeName, idField);
  for (const row of (rows || [])) {
    await putWorkflowRowAndShare(storeName, row, idField);
  }
  localStorage.setItem(flagKey, '1');
  return (rows || []).length;
}

/** Versions et évolutions de l'État du SI : envoi unique par un profil autorisé à saisir. */
async function shareExistingSiRowsOnce() {
  if (!sharedFolderHandle || !(await canEditSiVersions())) return;
  await shareExistingRowsOnce('softwareVersions', 'softwareId', SOFTWARE_VERSIONS_SHARED_KEY);
  await shareExistingRowsOnce('workflowEvolutions', 'id', EVOLUTIONS_SHARED_KEY);
}

/** Thématiques : envoi unique par tout poste (leur création est ouverte à tous). */
async function shareExistingThemesOnce() {
  return shareExistingRowsOnce('globalThemes', 'themeKey', SHARED_THEMES_ONCE_KEY);
}

/**
 * Crée la fiche Workflow des logiciels qui n'en ont pas.
 */
async function ensureWorkflowSoftwareFiches(names = []) {
  const existing = await getAllDecrypted('workflowSoftware', 'id');
  const known = new Set((existing || []).flatMap((item) => softwareNamesOf(item).map(softwareNameKey)).filter(Boolean));
  const created = [];
  for (const rawName of names) {
    const name = String(rawName || '').trim();
    const key = softwareNameKey(name);
    if (!key || known.has(key)) continue;
    known.add(key);
    const row = window.TaskMDASi.buildSoftware(name, key, [...(existing || []), ...created]);
    await putWorkflowRowAndShare('workflowSoftware', row, 'id');
    created.push(row);
  }
  return created;
}

const SOFTWARE_FICHE_BACKFILL_KEY = 'taskmda_software_fiche_backfill_v1';

/**
 * Rattrapage, une seule fois par poste (par le premier profil autorisé à saisir) : fiche Workflow pour chaque
 * logiciel des versions existantes. Unique pour qu'une fiche supprimée ou renommée ensuite ne soit pas recréée.
 */
async function backfillWorkflowSoftwareFromVersions() {
  if (localStorage.getItem(SOFTWARE_FICHE_BACKFILL_KEY) === '1') return [];
  if (!(await canEditSiVersions())) return [];
  const versions = await getAllDecrypted('softwareVersions', 'softwareId');
  const created = await ensureWorkflowSoftwareFiches((versions || []).map((entry) => entry?.softwareName));
  localStorage.setItem(SOFTWARE_FICHE_BACKFILL_KEY, '1');
  return created;
}

/**
 * Réglages de l'équipe, choisis par l'administrateur et reçus par tous sur le canal Workflow. Pour chacun : le réglage
 * de ce poste qui en tenait lieu avant, valable tant que rien n'est enregistré pour l'équipe, et sa lecture.
 */
const TEAM_SETTINGS = {
  'team:links': ['quickAccessLinks', (value) => normalizeQuickAccessLinks(value)],
  'team:menu': ['viewOptions', (value) => normalizeViewOptions(value).sections],
  'team:archive': ['taskAutoArchiveSettings', (value) => normalizeTaskAutoArchiveMonths(value?.months)]
};
const TEAM_SETTINGS_SHARED_KEY = 'taskmda_team_settings_shared';

async function readTeamSetting(key) {
  const row = await getDecrypted('appSettings', key, 'key');
  if (row) return row.value;
  const [formerKey, read] = TEAM_SETTINGS[key];
  return read((await getDecrypted('appSettings', formerKey, 'key'))?.value);
}

async function saveTeamSetting(key, value) {
  if (!isAppAdmin()) return false;
  await putWorkflowRowAndShare('appSettings', { key, value, updatedAt: Date.now() }, 'key');
  return true;
}

/** Une fois par dossier relié, l'administrateur envoie les réglages d'équipe de son poste. */
async function shareTeamSettingsOnce() {
  const folder = getSharedFolderName();
  if (!isAppAdmin() || teamExchange.getState() === 'locked' || localStorage.getItem(TEAM_SETTINGS_SHARED_KEY) === folder) return;
  for (const [key, [formerKey]] of Object.entries(TEAM_SETTINGS)) {
    const former = await getDecrypted('appSettings', formerKey, 'key');
    // La date d'origine : un choix plus récent, venu d'un autre poste, garde la priorité.
    const row = await getDecrypted('appSettings', key, 'key')
      || { key, value: await readTeamSetting(key), updatedAt: former?.updatedAt || 2 };
    await putWorkflowRowAndShare('appSettings', row, 'key');
  }
  localStorage.setItem(TEAM_SETTINGS_SHARED_KEY, folder);
}

/** Poste qui rejoint une équipe : ses réglages d'avant s'effacent devant ceux de l'administrateur. */
async function yieldToTeamSettings() {
  if (isAppAdmin()) return;
  for (const key of Object.keys(TEAM_SETTINGS)) {
    const row = await getDecrypted('appSettings', key, 'key');
    if (row && row.source !== 'shared') await putEncrypted('appSettings', { key, value: row.value, updatedAt: 1 }, 'key');
  }
}

function normalizeQuickAccessCategory(rawCategory) {
  return String(rawCategory || '').trim().replace(/\s+/g, ' ').slice(0, 80);
}

function resolveQuickAccessCategoryFromCatalog(rawCategory, categoryCatalog = []) {
  const normalized = normalizeQuickAccessCategory(rawCategory);
  if (!normalized) return '';
  const key = normalizeSearch(normalized);
  const match = (Array.isArray(categoryCatalog) ? categoryCatalog : [])
    .find((item) => normalizeSearch(normalizeQuickAccessCategory(item)) === key);
  return match ? normalizeQuickAccessCategory(match) : normalized;
}

function normalizeQuickAccessUrl(rawUrl) {
  let value = String(rawUrl || '').trim();
  if (!value) return '';
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) {
    value = `https://${value}`;
  }
  try {
    const parsed = new URL(value);
    if (!/^https?:$/i.test(parsed.protocol)) return '';
    return parsed.toString();
  } catch (_) {
    return '';
  }
}

function normalizeQuickAccessLinkEntry(raw, fallbackIndex = 0) {
  const row = raw && typeof raw === 'object' ? raw : {};
  const name = String(row.name || row.title || '').trim();
  const url = normalizeQuickAccessUrl(row.url || row.href || '');
  if (!name || !url) return null;
  return {
    id: String(row.id || `quick-link-${fallbackIndex}-${uuidv4()}`),
    name: name.slice(0, 120),
    url: url.slice(0, 500),
    category: normalizeQuickAccessCategory(row.category || row.group || ''),
    description: String(row.description || '').trim().slice(0, 240),
    createdAt: Number(row.createdAt || Date.now()) || Date.now(),
    updatedAt: Number(row.updatedAt || Date.now()) || Date.now()
  };
}

function normalizeQuickAccessLinks(rawList) {
  const list = Array.isArray(rawList) ? rawList : [];
  const seen = new Set();
  const rows = [];
  list.forEach((item, index) => {
    const normalized = normalizeQuickAccessLinkEntry(item, index);
    if (!normalized) return;
    if (seen.has(normalized.id)) normalized.id = `quick-link-${index}-${uuidv4()}`;
    seen.add(normalized.id);
    rows.push(normalized);
  });
  return rows.sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
}

async function getQuickAccessLinks() {
  return normalizeQuickAccessLinks(await readTeamSetting('team:links'));
}

// Accueil: liens d'accès rapide (bloc "Démarrage rapide"), affichage limité pour ne pas surcharger.
const DASHBOARD_QUICK_LINKS_VISIBLE_MAX = 6;
let dashboardQuickLinksExpanded = false;

async function renderDashboardQuickLinks() {
  const wrap = document.getElementById('dashboard-quick-links');
  const list = document.getElementById('dashboard-quick-links-list');
  if (!wrap || !list) return;
  const links = await getQuickAccessLinks();
  wrap.classList.toggle('hidden', links.length === 0);
  if (!links.length) {
    list.innerHTML = '';
    return;
  }
  const visible = dashboardQuickLinksExpanded ? links : links.slice(0, DASHBOARD_QUICK_LINKS_VISIBLE_MAX);
  const hiddenCount = links.length - visible.length;
  const linksHtml = visible.map((link) => {
    const title = [link.category, link.description].filter(Boolean).join(' — ') || link.url;
    return `<a class="dashboard-quick-link" href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(title)}"><span class="dashboard-quick-link-name">${escapeHtml(link.name)}</span><span class="material-symbols-outlined" aria-hidden="true">open_in_new</span></a>`;
  }).join('');
  const toggleHtml = links.length > DASHBOARD_QUICK_LINKS_VISIBLE_MAX
    ? `<button type="button" class="dashboard-quick-link dashboard-quick-link-more" onclick="toggleDashboardQuickLinks()" aria-expanded="${dashboardQuickLinksExpanded ? 'true' : 'false'}">${dashboardQuickLinksExpanded ? 'Réduire' : `+${hiddenCount} autre${hiddenCount > 1 ? 's' : ''}`}</button>`
    : '';
  list.innerHTML = linksHtml + toggleHtml;
}

function toggleDashboardQuickLinks() {
  dashboardQuickLinksExpanded = !dashboardQuickLinksExpanded;
  void renderDashboardQuickLinks();
}

async function saveTeamLinks(list) {
  const categories = (await getQuickAccessLinks()).map((link) => link.category);
  return saveTeamSetting('team:links', normalizeQuickAccessLinks(list)
    .map((link) => ({ ...link, category: resolveQuickAccessCategoryFromCatalog(link.category, categories) })));
}

/** Met à jour l'écran Réglages, s'il est affiché. */
async function renderGlobalSettings() {
  if (workspaceMode === 'global' && globalWorkspaceView === 'settings') await settingsRuntime.render();
}

/** Ouvre une page des Réglages, et y montre au besoin un réglage. */
async function openSettingsPage(page, name) {
  settingsRuntime.choose(page, name);
  await showGlobalWorkspace('settings');
}

async function syncProjectTaxonomyToGlobal(state) {
  if (!state?.project) return;
  const themes = state.themes || [];
  for (const theme of themes) {
    await upsertGlobalTheme(theme);
  }
  await refreshGlobalTaxonomyCache();
}

function setActiveSidebarNav(navKey) {
  shellUiRuntime?.setActiveSidebarNav(navKey);
}

/** Groupe Workflow affiché, retrouvé à la prochaine ouverture. */
function setActiveWorkflowSidebarGroup(group) {
  localStorage.setItem('taskmda_sidebar_workflow_group', group);
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 18000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(options.headers || {})
      }
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}
