/**
 * Fil d'info : mentions, destinataires, envoi et réception.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

function normalizeMentionHandle(value) {
  return String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'agent';
}

/** Personnes que l'on peut citer, avec leur identifiant de mention (`handle`), et recherche de celles que désigne une mention. */
async function buildGlobalMentionCatalog(knownUsers = null) {
  const users = (await distinguishPeople(knownUsers || await getKnownUsersForGlobalGroups())).map((user) => ({ ...user, handle: normalizeMentionHandle(user.choice) }));
  /** Un nom que rien ne distingue désigne tous ses homonymes : mieux vaut prévenir une personne de trop que d'en oublier une. */
  const findByName = (text) => {
    const isSame = (value, searched) => normalizeSearch(value).trim() === normalizeSearch(searched).trim();
    const found = users.filter(({ choice }) => isSame(choice, text));
    return found.length ? found : users.filter(({ name }) => isSame(name, text) || isSame(name, text.replace(/ \([^()]*\)$/, '')));
  };
  const findByHandle = (text) => {
    const handle = normalizeMentionHandle(text);
    const found = users.filter((user) => user.handle === handle);
    return found.length ? found : users.filter(({ name }) => normalizeMentionHandle(name) === handle);
  };
  return { users, find: (name, handle) => (name ? findByName(name) : findByHandle(handle)) };
}

// `@[Nom]`, ou `@identifiant` tapé à la main ; une adresse e-mail n'est pas une mention.
const MENTION_PATTERN = /@\[([^\]]+)\]|(?<![\w.-])@([a-z0-9][a-z0-9._-]{1,30})/gi;

const extractMentionedUserIdsFromText = (text, catalog) => new Set([...text.matchAll(MENTION_PATTERN)].flatMap(([, name, handle]) => catalog.find(name, handle).map(({ userId }) => userId)));

function renderGlobalFeedContentHtml(content, catalog) {
  const host = document.createElement('div');
  host.innerHTML = sanitizeProjectDescriptionHtml(String(content || ''), { allowRichTextInlineStyles: true });
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  const texts = [];
  while (walker.nextNode()) texts.push(walker.currentNode);
  texts.forEach((node) => {
    const text = node.textContent;
    const parts = [];
    let cursor = 0;
    for (const match of text.matchAll(MENTION_PATTERN)) {
      const [whole, name, handle] = match;
      const found = catalog.find(name, handle);
      const [user] = found;
      const isAlone = found.length === 1;
      const mention = document.createElement('span');
      mention.className = 'feed-mention';
      mention.textContent = isAlone && user.choice === user.name ? `@${user.name} (@${user.handle})` : `@${name || (isAlone ? user.choice : handle)}`;
      parts.push(text.slice(cursor, match.index), mention);
      cursor = match.index + whole.length;
    }
    if (parts.length) node.replaceWith(...parts, text.slice(cursor));
  });
  return host.innerHTML;
}

const getPostVersion = (post) => Math.max(Number(post?.updatedAt || 0), Number(post?.deletedAt || 0), Number(post?.createdAt || 0));

/** Range une information reçue si elle est plus récente que celle de ce poste ; `null` sinon. */
async function receiveGlobalPost(post) {
  const postId = String(post.postId || '').trim();
  if (!postId) return null;
  const existing = await getDecrypted('globalPosts', postId, 'postId');
  if (existing && (existing.authorUserId !== post.authorUserId || getPostVersion(existing) >= getPostVersion(post))) return null;
  const isRemoved = Boolean(Number(post.deletedAt || 0));
  const asList = (value) => (Array.isArray(value) && !isRemoved ? value : []);
  const received = {
    postId,
    authorUserId: String(post.authorUserId || ''),
    authorName: String(post.authorName || ''),
    title: isRemoved ? '' : String(post.title || ''),
    content: isRemoved ? '' : String(post.content || ''),
    importance: window.TaskMDACoreUtils.normalizeImportance(post.importance),
    mentions: asList(post.mentions).map((id) => String(id || '').trim()).filter(Boolean),
    refs: asList(post.refs),
    linkedDocIds: asList(post.linkedDocIds).map(String),
    files: asList(post.files).map(({ id, name, type, size, storagePath }) => ({
      id: String(id || ''), name: String(name || 'Document'), type: String(type || ''), size: Number(size) || 0, storagePath: String(storagePath || '')
    })),
    createdAt: Number(post.createdAt || Date.now()),
    updatedAt: getPostVersion(post),
    editedAt: Number(post.editedAt || 0) || null,
    deletedAt: Number(post.deletedAt || 0) || null,
    source: 'shared',
    isAuto: Boolean(post.isAuto),
    autoKind: String(post.autoKind || '').trim(),
    sourceEventId: String(post.sourceEventId || '').trim(),
    audienceUnits: normalizeFeedAudienceUnits(post.audienceUnits),
    externalSource: typeof post.externalSource === 'string' ? post.externalSource.slice(0, 80) : null, // rien de dit : déduit à l'affichage
    relay: isRemoved ? null : normalizeFeedRelay(post.relay)
  };
  await putEncrypted('globalPosts', received, 'postId');
  return { received, existing };
}

/** Prévient d'une mention, ou d'une information destinée à l'une de ses unités ; une correction ne prévient que si elle ajoute l'une ou l'autre. */
async function notifyReceivedPost({ received, existing }, audienceContext) {
  const me = String(currentUser?.userId || '');
  if (!me || received.deletedAt || received.authorUserId === me) return;
  const details = {
    targetView: 'feed',
    targetType: 'global-post',
    targetId: received.postId,
    actorUserId: received.authorUserId,
    actorName: received.authorName,
    linkLabel: 'Ouvrir l’information'
  };
  if (received.mentions.includes(me)) {
    if (existing?.mentions?.includes(me)) return;
    addNotification('Mention', `${received.authorName || fallbackDirectoryName(received.authorUserId)} vous a mentionné`, null, {
      ...details, dedupeKey: `global-post-mention:${received.postId}:${me}`
    });
  } else if (isGlobalPostForMyUnitsInContext(received, audienceContext) && !(existing && isGlobalPostForMyUnitsInContext(existing, audienceContext))) {
    const units = received.audienceUnits.map((unit) => unit.label).filter(Boolean).join(', ');
    addNotification('Information', `${received.relay ? 'Information transmise' : 'Nouvelle information'} pour ${units || 'votre unité'}`, null, {
      ...details, dedupeKey: `global-post-audience:${received.postId}:${me}`
    });
  }
}

async function syncGlobalFeedFromSharedFolder() {
  if (!sharedFolderHandle) return { loaded: 0 };
  let loaded = 0;
  let audienceContext = null;
  try {
    for await (const post of teamExchange.readNew('feed')) {
      const change = await receiveGlobalPost(post);
      if (!change) continue;
      loaded += 1;
      audienceContext = audienceContext || await buildFeedAudienceContext();
      await notifyReceivedPost(change, audienceContext);
    }
  } catch (error) {
    if (error?.name !== 'NotFoundError') {
      console.warn('Global feed shared sync failed:', error);
    }
  }
  if (loaded > 0) {
    if (isGlobalViewActive('feed')) await renderGlobalFeed();
    await refreshHome();
  }
  return { loaded };
}

// ============================================================================
// DIFFUSION CIBLÉE DU FIL D'INFO : unités = communautés / services / groupes du Workflow.
// Filtre d'affichage uniquement : les fichiers du dossier partagé restent lisibles.
// ============================================================================
const FEED_UNIT_TYPE_LABELS = Object.freeze({ community: 'Communauté', service: 'Service', group: 'Groupe' });
let feedAudienceContextCache = null;

/** Identifiants d'unités, quelle que soit leur écriture : liste, listes imbriquées ou texte à virgules. */
const listFeedUnitIds = (values) => [...new Set([values].flat(Infinity).flatMap((value) => String(value ?? '').split(',')).map((id) => id.trim()).filter(Boolean))];

function buildFeedUnitDirectory(communities, services, groups) {
  const toUnits = (rows, type, parentType, parentField) => rows.filter(({ id }) => id).map((row) => ({
    key: `${type}:${row.id}`, type, label: String(row.name || FEED_UNIT_TYPE_LABELS[type]).trim(), parentKey: row[parentField] ? `${parentType}:${row[parentField]}` : ''
  }));
  const units = [...toUnits(communities, 'community'), ...toUnits(services, 'service', 'community', 'communityId'), ...toUnits(groups, 'group', 'service', 'serviceId')];
  return { units, byKey: new Map(units.map((unit) => [unit.key, unit])) };
}

/**
 * Unités dont l'utilisateur est membre, étendues vers le haut (groupe → service → communauté) :
 * une information ciblant une unité touche ainsi toutes les unités qu'elle contient.
 */
function computeFeedMemberUnitKeys(myAgents, groups, directory) {
  const agentIds = new Set(myAgents.map(({ id }) => id));
  const toKeys = (type, values) => listFeedUnitIds(values).map((id) => `${type}:${id}`);
  const keys = new Set([
    ...myAgents.flatMap((agent) => [...toKeys('community', [agent.communityId, agent.communityIds]), ...toKeys('service', [agent.serviceId, agent.serviceIds]), ...toKeys('group', agent.groupIds)]),
    ...groups.filter(({ memberAgentIds }) => listFeedUnitIds(memberAgentIds).some((id) => agentIds.has(id))).map(({ id }) => `group:${id}`)
  ]);
  // Une clé ajoutée pendant le parcours est visitée à son tour : on remonte ainsi jusqu'à la communauté.
  keys.forEach((key) => {
    const { parentKey } = directory.byKey.get(key) || {};
    if (parentKey) keys.add(parentKey);
  });
  return keys;
}

/** Nom de chaque compte ; la première liste qui le connaît l'emporte. */
function readAccountNames(...lists) {
  const names = new Map();
  lists.flat().forEach(({ userId, name }) => { if (userId && !names.has(userId)) names.set(userId, String(name || '').trim()); });
  return names;
}

/**
 * Groupes = unités Workflow (communautés, services, groupes), référence commune partagée entre postes.
 * Membres = comptes reliés aux agents de l'unité ou d'une unité qu'elle contient : même règle que la
 * diffusion ciblée du fil (`getWorkflowAgentsForIdentity` puis `computeFeedMemberUnitKeys`).
 * Rend aussi les agents, et ceux de chaque compte (`agentsByAccount`).
 */
async function readWorkflowMembers() {
  const [communities, services, groups, agents, users, directoryUsers] = await Promise.all([
    getAllDecrypted('workflowCommunities', 'id'),
    getAllDecrypted('workflowServices', 'id'),
    getAllDecrypted('workflowGroups', 'id'),
    getAllDecrypted('workflowAgents', 'id'),
    getAllDecrypted('users', 'userId'),
    getAllDecrypted('directoryUsers', 'userId')
  ]);
  const { units, ...directory } = buildFeedUnitDirectory(communities, services, groups);
  const accounts = readAccountNames(users, directoryUsers, agents.map(({ metadata, displayName }) => ({ userId: metadata?.userId, name: displayName })));
  const agentsByAccount = new Map([...accounts].map(([userId, name]) => [userId, window.TaskMDAWorkflow.getWorkflowAgentsForIdentity(agents, userId, name)]));
  const keysByAccount = [...agentsByAccount].map(([userId, mine]) => [userId, computeFeedMemberUnitKeys(mine, groups, directory)]);
  const unitGroups = units.map(({ key, type, label }) => ({
    groupKey: key, name: `${FEED_UNIT_TYPE_LABELS[type]} · ${label}`, description: 'Workflow › Organisation', source: 'workflow',
    memberUserIds: keysByAccount.filter(([, keys]) => keys.has(key)).map(([userId]) => userId)
  }));
  return { agents, agentsByAccount, unitGroups };
}

/** Validateurs possibles d'une proposition, agents, unités puis comptes ; `count` : comptes qui peuvent répondre, sans le mien. */
async function loadVoters() {
  const [{ agents, agentsByAccount, unitGroups }, people] = await Promise.all([readWorkflowMembers(), listPeopleToChoose()]);
  const isMe = isMyUserId;
  const accountsByAgent = new Map(agents.map((agent) => [agent, []]));
  // Ma seconde identité et les fiches provisoires d'un collègue, absentes de la liste, ne comptent pas comme d'autres comptes.
  people.forEach(({ userId }) => agentsByAccount.get(userId)?.forEach((agent) => accountsByAgent.get(agent).push(userId)));
  const named = agents.map((agent) => ({ agent, agentId: agent.id, userId: agent.metadata?.userId || '', name: String(agent.displayName || agent.title || agent.handle || 'Sans nom').trim() }));
  const agentVoters = (await distinguishPeople(named)).map(({ agent, choice }) => {
    const accounts = accountsByAgent.get(agent);
    const userId = agent.metadata?.userId || (accounts.length === 1 ? accounts[0] : '');
    return { key: `agent:${agent.id}`, label: `Agent · ${choice}`, count: userId && !isMe(userId) ? 1 : 0 };
  });
  return [
    ...agentVoters,
    ...unitGroups.map(({ groupKey, name, memberUserIds }) => ({ key: groupKey, label: name, count: memberUserIds.filter((userId) => !isMe(userId)).length })),
    ...people.filter(({ userId }) => userId && !isMe(userId)).map(({ userId, choice }) => ({ key: `user:${userId}`, label: choice, count: 1 }))
  ];
}

/** Mes clés parmi les validateurs : mon compte, mes fiches agent et les unités dont je fais partie. */
async function loadMyVoterKeys() {
  const mine = [...getCurrentUserIdAliases()];
  const { agents, unitGroups } = await readWorkflowMembers();
  const agentIds = new Set(mine.flatMap((userId) => window.TaskMDAWorkflow.getWorkflowAgentsForIdentity(agents, userId, currentUser?.name).map(({ id }) => id)));
  return new Set([
    ...mine.map((userId) => `user:${userId}`),
    ...[...agentIds].map((id) => `agent:${id}`),
    ...unitGroups.filter(({ memberUserIds }) => memberUserIds.some((userId) => mine.includes(userId))).map(({ groupKey }) => groupKey)
  ]);
}

/**
 * Conversion explicite des groupes métier locaux (Référentiels) en groupes Workflow, référence commune.
 * Réservée aux profils autorisés à modifier le Workflow. Un groupe Workflow de même nom (casse et accents
 * ignorés) est complété plutôt que dupliqué ; chaque membre devient l'agent relié à son compte (créé au besoin).
 * Identifiants déterministes : deux postes qui convertissent le même groupe produisent les mêmes entités.
 * Les liens « Groupes referentiel » des tâches et procédures Workflow sont reportés sur le groupe converti.
 */
async function convertLocalGroupsToWorkflow(groupKeys = null) {
  if (!(await canEditSiVersions())) {
    showToast('Conversion réservée aux Admins application et managers Workflow');
    return 0;
  }
  const localGroups = (await getAllDecrypted('globalGroups', 'groupKey')).filter(({ groupKey }) => !groupKeys || groupKeys.includes(groupKey));
  if (!localGroups.length) return 0;
  const [workflowGroups, agents, users, directoryUsers, workflowTasks, procedures] = await Promise.all([
    getAllDecrypted('workflowGroups', 'id'),
    getAllDecrypted('workflowAgents', 'id'),
    getAllDecrypted('users', 'userId'),
    getAllDecrypted('directoryUsers', 'userId'),
    getAllDecrypted('workflowTasks', 'id'),
    getAllDecrypted('workflowProcedures', 'id')
  ]);
  const accountNames = readAccountNames(users, directoryUsers);
  const toHex = (value) => Array.from(new TextEncoder().encode(value), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const changedGroups = new Set();
  const changedAgents = new Set();
  const keyMap = new Map();
  const stamp = Date.now();
  const dates = { createdAt: stamp, updatedAt: stamp };

  for (const local of localGroups) {
    const name = String(local.name || local.groupKey).trim();
    const nameKey = normalizeSearch(name).trim();
    let group = workflowGroups.find((row) => normalizeSearch(row.name || '').trim() === nameKey);
    if (!group) {
      group = {
        id: `wf-group-local-${toHex(nameKey)}`, name, description: String(local.description || '').trim(), type: 'metier', serviceId: null, memberAgentIds: [],
        metadata: { convertedFrom: 'globalGroup' }, ...dates
      };
      workflowGroups.push(group);
    }
    const memberAgentIds = new Set(listFeedUnitIds(group.memberAgentIds));
    for (const userId of (local.memberUserIds || []).filter(Boolean)) {
      const displayName = accountNames.get(userId) || userId;
      let [agent] = window.TaskMDAWorkflow.getWorkflowAgentsForIdentity(agents, userId, displayName);
      if (!agent) {
        agent = {
          id: `wf-agent-user-${toHex(userId)}`, displayName, handle: buildUniqueWorkflowAgentHandle(displayName, agents), title: 'Agent',
          serviceId: null, serviceIds: [], communityId: null, communityIds: [], groupIds: [], managerAgentId: null,
          mission: '', responsibilities: [], skills: [], tools: [], canEditWorkflow: false, metadata: { userId, source: 'group_conversion' }, ...dates
        };
        agents.push(agent);
        changedAgents.add(agent);
      }
      memberAgentIds.add(agent.id);
      const agentGroupIds = listFeedUnitIds(agent.groupIds);
      if (!agentGroupIds.includes(group.id)) {
        Object.assign(agent, { groupIds: [...agentGroupIds, group.id], updatedAt: stamp });
        changedAgents.add(agent);
      }
    }
    Object.assign(group, { memberAgentIds: [...memberAgentIds], updatedAt: stamp });
    changedGroups.add(group);
    keyMap.set(local.groupKey, `group:${group.id}`);
  }
  const converted = await changeSharedRows(['workflowGroups', 'workflowAgents', 'workflowTasks', 'workflowProcedures', 'globalGroups'], (tx) => {
    changedGroups.forEach((group) => tx.put('workflowGroups', group));
    changedAgents.forEach((agent) => tx.put('workflowAgents', agent));
    for (const [storeName, rows] of [['workflowTasks', workflowTasks], ['workflowProcedures', procedures]]) {
      for (const row of rows) {
        const keys = listFeedUnitIds(row.linkedGroupKeys);
        if (keys.some((key) => keyMap.has(key))) tx.put(storeName, { ...row, linkedGroupKeys: Array.from(new Set(keys.map((key) => keyMap.get(key) || key))) });
      }
    }
    localGroups.forEach((local) => tx.remove('globalGroups', local.groupKey));
  });
  await refreshGlobalTaxonomyCache();
  return converted.ok ? localGroups.length : 0;
}

const isGlobalPostForMyUnitsInContext = (post, ctx) => (post.audienceUnits || []).some(({ key }) => ctx.memberKeys.has(key));

/** Visible : information publique, ou auteur, personne mentionnée, membre d'une unité ciblée, super-admin. */
const isGlobalPostVisibleInContext = (post, ctx) => !post.audienceUnits?.length || ctx.isSuperAdmin || post.authorUserId === ctx.userId
  || Boolean(post.mentions?.includes(ctx.userId)) || isGlobalPostForMyUnitsInContext(post, ctx);

async function buildFeedAudienceContext() {
  const [communities, services, groups, agents] = await Promise.all([
    getAllDecrypted('workflowCommunities', 'id'),
    getAllDecrypted('workflowServices', 'id'),
    getAllDecrypted('workflowGroups', 'id'),
    getAllDecrypted('workflowAgents', 'id')
  ]);
  const directory = buildFeedUnitDirectory(communities, services, groups);
  const myAgents = window.TaskMDAWorkflow.getWorkflowAgentsForIdentity(agents, currentUser?.userId, currentUser?.name);
  feedAudienceContextCache = {
    directory,
    memberKeys: computeFeedMemberUnitKeys(myAgents, groups, directory),
    userId: String(currentUser?.userId || ''),
    isSuperAdmin: isSuperAdmin()
  };
  return feedAudienceContextCache;
}

async function filterVisibleGlobalPosts(posts) {
  const ctx = await buildFeedAudienceContext();
  return posts.filter((post) => isGlobalPostVisibleInContext(post, ctx));
}

const isNotePost = (post) => /^(global|project)-note:/.test(post.sourceEventId || '');

/** Une activité automatique, ou une note montrée dans le fil, ne se modifie pas ici. */
function canManageGlobalPost(post) {
  return !post.isAuto && !isNotePost(post) && (isMyUserId(post.authorUserId) || isSuperAdmin());
}

function normalizeFeedAudienceUnits(raw) {
  const seen = new Set();
  return (Array.isArray(raw) ? raw : []).map((unit) => {
    const key = String(unit?.key || '').trim();
    const type = key.split(':')[0];
    if (!/^(community|service|group):.+$/.test(key) || seen.has(key)) return null;
    seen.add(key);
    return { key, type, label: String(unit?.label || '').trim().slice(0, 120) };
  }).filter(Boolean);
}

function normalizeFeedRelay(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    originPostId: String(raw.originPostId || '').trim(),
    originAuthorName: String(raw.originAuthorName || '').trim().slice(0, 120),
    originCreatedAt: Number(raw.originCreatedAt || 0) || null,
    byName: String(raw.byName || '').trim().slice(0, 120),
    comment: String(raw.comment || '').trim().slice(0, 1000)
  };
}

/** Magasin de chaque type de fiche partagée par le canal Workflow. */
const WORKFLOW_SHARED_STORES = {
  community: 'workflowCommunities',
  service: 'workflowServices',
  group: 'workflowGroups',
  agent: 'workflowAgents',
  task: 'workflowTasks',
  procedure: 'workflowProcedures',
  software: 'workflowSoftware',
  job_title: 'workflowJobTitles',
  role: 'workflowRoles',
  process: 'workflowProcesses',
  step: 'workflowProcessSteps',
  flow: 'workflowFlows',
  template: 'workflowProcessTemplates',
  metric: 'workflowMetrics',
  audit: 'workflowAudit',
  history: 'workflowHistory',
  permission_profile: 'workflowPermissionProfiles',
  permission_assignment: 'workflowPermissionAssignments',
  permission_request: 'workflowPermissionRequests',
  permission_review: 'workflowPermissionReviews',
  permission_audit: 'workflowPermissionAudit',
  contingency_plan: 'workflowContingencyPlans',
  contingency_action: 'workflowContingencyActions',
  contingency_activation: 'workflowContingencyActivations',
  contingency_exercise: 'workflowContingencyExercises',
  contingency_review: 'workflowContingencyReviews',
  contingency_audit: 'workflowContingencyAudit',
  // Versions logicielles de l'État du SI : partagées par le même canal que le Workflow.
  software_version: 'softwareVersions',
  evolution: 'workflowEvolutions',
  // Thématiques globales : référentiel de classement commun à tous les postes.
  global_theme: 'globalThemes',
  // Réglages choisis par l'administrateur (TEAM_SETTINGS).
  team_setting: 'appSettings'
};
const WORKFLOW_ENTITY_TYPES = Object.fromEntries(Object.entries(WORKFLOW_SHARED_STORES).map(([type, storeName]) => [storeName, type]));

/** Magasin d'une fiche reçue ou renvoyée ; parmi les réglages, seuls ceux de l'équipe circulent. */
function resolveSharedWorkflowStore(entityType, entityId) {
  const storeName = WORKFLOW_SHARED_STORES[entityType];
  return storeName === 'appSettings' && !Object.hasOwn(TEAM_SETTINGS, entityId) ? null : storeName;
}

// Champ identifiant des stores partagés par le canal Workflow (« id » par défaut).
const WORKFLOW_SHARED_ID_FIELDS = { softwareVersions: 'softwareId', globalThemes: 'themeKey', appSettings: 'key' };

/** Fiche visée par un changement reçu ; `storeName` est absent si elle n'est pas de celles qui circulent. */
function readWorkflowTarget({ entityType, entityId, entity }) {
  const idField = WORKFLOW_SHARED_ID_FIELDS[WORKFLOW_SHARED_STORES[entityType]] || 'id';
  const id = String(entityId || entity?.[idField] || '').trim();
  return { storeName: id && resolveSharedWorkflowStore(entityType, id), idField, entityId: id };
}

async function syncWorkflowFromSharedFolder() {
  if (!sharedFolderHandle) return { loaded: 0 };
  let loaded = 0;
  const referentialStoresLoaded = new Set();
  const teamSettingsLoaded = new Set();
  let hasEvolutions = false;
  try {
    const readKey = WORKFLOW_READ_PREFIX + getSharedFolderName();
    isFirstWorkflowReading = !await getDecrypted('appSettings', readKey, 'key');
    for await (const payload of teamExchange.readNew('workflow')) {
      const changeId = String(payload.changeId || '').trim();
      if (!changeId || knownWorkflowChangeIds.has(changeId)) continue;
      const { storeName, idField, entityId } = readWorkflowTarget(payload);
      const { action, entity } = payload;
      if (!storeName) continue;

      if (action !== 'delete' && (!entity || String(entity[idField] || '') !== entityId)) continue;
      const changed = await receiveWorkflowChange(storeName, entityId, idField, { action, updatedAt: payload.updatedAt, entity });
      knownWorkflowChangeIds.add(changeId);
      if (!changed) continue;
      loaded += 1;
      if (storeName === 'appSettings') teamSettingsLoaded.add(entityId);
      else if (storeName === 'workflowEvolutions') hasEvolutions = true;
      else if (WORKFLOW_SHARED_ID_FIELDS[storeName]) referentialStoresLoaded.add(storeName);
    }
    if (isFirstWorkflowReading && ['ready', 'none'].includes(teamExchange.getState())) await putEncrypted('appSettings', { key: readKey }, 'key');
    // Un droit ou une fiche qui vient d'arriver peut rendre valable un changement mis de côté.
    if (loaded) teamExchange.releaseHeld();
    await shareTeamSettingsOnce();
  } catch (error) {
    if (error?.name !== 'NotFoundError') {
      console.warn('Workflow shared sync failed:', error);
    }
  }
  if (loaded > 0 && workspaceMode === 'global' && globalWorkspaceView === 'workflow') {
    await renderWorkflowWorkspace();
  }
  // Versions logicielles et thématiques reçues : catalogue rafraîchi (et État du SI s'il est affiché).
  if (referentialStoresLoaded.size > 0) {
    await refreshGlobalTaxonomyCache();
    if ((referentialStoresLoaded.has('softwareVersions') || referentialStoresLoaded.has('workflowSoftware')) && isGlobalViewActive('si')) await listsRuntime.render('si');
  }
  if (hasEvolutions && isGlobalViewActive('si')) {
    await listsRuntime.render('si');
    await sideSheet.refresh();
  } else if (hasEvolutions && isGlobalViewActive('feed')) await renderGlobalFeed();
  if (teamSettingsLoaded.has('team:menu')) await loadViewOptions();
  if (teamSettingsLoaded.has('team:links')) await renderDashboardQuickLinks();
  if (teamSettingsLoaded.size > 0) await renderGlobalSettings();
  return { loaded };
}

/** Enregistre des documents hors projet et renvoie leurs identifiants ; en cas d'échec, aucun n'est gardé. */
async function createStandaloneDocuments(files, shared) {
  const ids = [];
  for (const file of files) {
    const created = await nexusApi.documents.create({ ...file, ...shared }, { silent: true });
    if (!created.ok) {
      await cleanupGlobalDocsByIds(ids);
      throw new Error(created.message);
    }
    ids.push(created.document.id);
  }
  return ids;
}

/** Supprime des documents hors projet avec leur fichier. */
async function cleanupGlobalDocsByIds(ids) {
  for (const id of ids) {
    const doc = await nexusApi.documents.get(id);
    if (!doc) continue;
    if (doc.storageMode === 'fs') await eraseDocumentFile(doc.storagePath).catch((error) => console.warn('Document file not erased:', error));
    await nexusApi.documents.remove(id);
  }
}

const renderGlobalFeed = () => listsRuntime.render('feed');

/** Ouvre le projet, la tâche, la note ou l'événement lié à une information. */
async function openGlobalFeedReference(type, refId) {
  const id = decodeURIComponent(refId);
  const inWorkspace = (view, open) => async () => {
    await showGlobalWorkspace(view);
    await open(id);
  };
  const openings = {
    project: () => showProjectDetail(id, { resetScroll: true }),
    task: inWorkspace('tasks', openGlobalTaskDetails),
    async 'project-note'() {
      const [projectId, noteId] = id.split(':');
      await showProjectDetail(projectId, { resetScroll: true });
      setProjectView('notes');
      await itemsRuntime.openNote({ projectId, noteId });
    },
    'global-note': inWorkspace('notes', itemsRuntime.openNote),
    'calendar-info': inWorkspace('calendar', itemsRuntime.openEvent),
    evolution: inWorkspace('si', siRuntime.openEvolution),
    proposal: inWorkspace('proposals', proposalsRuntime.open),
    triage: inWorkspace('si', siRuntime.openTriage)
  };
  if (Object.hasOwn(openings, type)) await openings[type]();
}

async function openProposal(id) {
  await showGlobalWorkspace('proposals');
  await proposalsRuntime.open(id);
}

const openGlobalFeedPost = (postId) => feedRuntime.openPost(postId);
