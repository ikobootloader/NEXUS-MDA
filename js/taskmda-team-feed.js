/**
 * Fil d'info : mentions, destinataires, envoi et réception.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

function normalizeMentionHandle(value) {
  const raw = String(value || '').toLowerCase();
  const noAccent = raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return noAccent.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'agent';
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
  const raw = String(content || '');
  const sanitizedHtml = sanitizeProjectDescriptionHtml(raw, { allowRichTextInlineStyles: true });
  const host = document.createElement('div');
  host.innerHTML = sanitizedHtml;

  const replaceMentionsInTextNode = (textNode) => {
    const text = String(textNode?.textContent || '');
    if (!text || !text.includes('@')) return;
    let cursor = 0;
    const parts = [];

    for (const match of text.matchAll(MENTION_PATTERN)) {
      const end = match.index + match[0].length;
      if (match.index > cursor) parts.push(document.createTextNode(text.slice(cursor, match.index)));
      const [, name, handle] = match;
      const found = catalog.find(name, handle);
      const [user] = found;
      const isAlone = found.length === 1 && user.choice === user.name;
      const mentionLabel = isAlone ? `@${user.name} (@${user.handle})` : `@${name || (found.length === 1 ? user.choice : handle)}`;
      const mentionEl = document.createElement('span');
      mentionEl.className = 'feed-mention';
      mentionEl.textContent = mentionLabel;
      parts.push(mentionEl);
      cursor = end;
    }
    if (!parts.length) return;
    if (cursor < text.length) {
      parts.push(document.createTextNode(text.slice(cursor)));
    }
    textNode.replaceWith(...parts);
  };

  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  const textNodes = [];
  let current = null;
  while ((current = walker.nextNode())) {
    textNodes.push(current);
  }
  textNodes.forEach(replaceMentionsInTextNode);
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

function listFeedUnitIds(values) {
  const out = [];
  const visit = (value) => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    String(value ?? '').split(',').forEach((part) => {
      const id = part.trim();
      if (id) out.push(id);
    });
  };
  visit(values);
  return Array.from(new Set(out));
}

function buildFeedUnitDirectory(communities, services, groups) {
  const units = [];
  (communities || []).forEach((row) => {
    if (row?.id) units.push({ key: `community:${row.id}`, type: 'community', label: String(row.name || 'Communauté').trim(), parentKey: '' });
  });
  (services || []).forEach((row) => {
    if (row?.id) units.push({ key: `service:${row.id}`, type: 'service', label: String(row.name || 'Service').trim(), parentKey: row.communityId ? `community:${row.communityId}` : '' });
  });
  (groups || []).forEach((row) => {
    if (row?.id) units.push({ key: `group:${row.id}`, type: 'group', label: String(row.name || 'Groupe').trim(), parentKey: row.serviceId ? `service:${row.serviceId}` : '' });
  });
  return { units, byKey: new Map(units.map((unit) => [unit.key, unit])) };
}

/**
 * Unités dont l'utilisateur est membre, étendues vers le haut (groupe → service → communauté) :
 * une information ciblant une unité touche ainsi toutes les unités qu'elle contient.
 */
function computeFeedMemberUnitKeys(myAgents, groups, directory) {
  const keys = new Set();
  const agentIds = new Set((myAgents || []).map((agent) => String(agent?.id || '')).filter(Boolean));
  (myAgents || []).forEach((agent) => {
    listFeedUnitIds([agent?.communityId, agent?.communityIds]).forEach((id) => keys.add(`community:${id}`));
    listFeedUnitIds([agent?.serviceId, agent?.serviceIds]).forEach((id) => keys.add(`service:${id}`));
    listFeedUnitIds(agent?.groupIds).forEach((id) => keys.add(`group:${id}`));
  });
  (groups || []).forEach((group) => {
    if (group?.id && listFeedUnitIds(group.memberAgentIds).some((id) => agentIds.has(id))) keys.add(`group:${group.id}`);
  });
  Array.from(keys).forEach((key) => {
    let parentKey = directory.byKey.get(key)?.parentKey || '';
    for (let depth = 0; parentKey && depth < 5; depth += 1) {
      keys.add(parentKey);
      parentKey = directory.byKey.get(parentKey)?.parentKey || '';
    }
  });
  return keys;
}

/**
 * Groupes = unités Workflow (communautés, services, groupes), référence commune partagée entre postes.
 * Membres = comptes reliés aux agents de l'unité ou d'une unité qu'elle contient : même règle que la
 * diffusion ciblée du fil (`getWorkflowAgentsForIdentity` puis `computeFeedMemberUnitKeys`).
 */
async function buildWorkflowUnitGroups() {
  const [communities, services, groups, agents, users, directoryUsers] = await Promise.all([
    getAllDecrypted('workflowCommunities', 'id'),
    getAllDecrypted('workflowServices', 'id'),
    getAllDecrypted('workflowGroups', 'id'),
    getAllDecrypted('workflowAgents', 'id'),
    getAllDecrypted('users', 'userId'),
    getAllDecrypted('directoryUsers', 'userId')
  ]);
  const directory = buildFeedUnitDirectory(communities, services, groups);
  const membersByKey = new Map(directory.units.map((unit) => [unit.key, new Set()]));
  const accounts = new Map();
  [].concat(users || [], directoryUsers || []).forEach((row) => {
    const userId = String(row?.userId || '').trim();
    if (userId && !accounts.has(userId)) accounts.set(userId, String(row?.name || '').trim());
  });
  (agents || []).forEach((agent) => {
    const userId = String(agent?.metadata?.userId || '').trim();
    if (userId && !accounts.has(userId)) accounts.set(userId, String(agent?.displayName || '').trim());
  });
  accounts.forEach((name, userId) => {
    const accountAgents = window.TaskMDAWorkflow.getWorkflowAgentsForIdentity(agents, userId, name) || [];
    if (!accountAgents.length) return;
    computeFeedMemberUnitKeys(accountAgents, groups, directory).forEach((key) => membersByKey.get(key)?.add(userId));
  });
  return directory.units.map((unit) => ({
    groupKey: unit.key,
    name: `${FEED_UNIT_TYPE_LABELS[unit.type]} · ${unit.label}`,
    description: 'Workflow › Organisation',
    memberUserIds: Array.from(membersByKey.get(unit.key) || []),
    source: 'workflow'
  }));
}

/** Validateurs possibles d'une proposition, agents, unités puis comptes ; `count` : comptes qui peuvent répondre, sans le mien. */
async function loadVoters() {
  const [groups, people, agents] = await Promise.all([
    buildWorkflowUnitGroups(), listPeopleToChoose(), getAllDecrypted('workflowAgents', 'id')
  ]);
  const isMe = (userId) => getCurrentUserIdAliases().has(userId);
  const accountsByAgent = new Map((agents || []).map((agent) => [String(agent.id || ''), new Set()]));
  people.forEach(({ userId, name }) => {
    if (!userId) return;
    window.TaskMDAWorkflow.getWorkflowAgentsForIdentity(agents, userId, name)
      .forEach((agent) => accountsByAgent.get(String(agent.id || ''))?.add(userId));
  });
  const named = (agents || []).filter((agent) => String(agent.id || '').trim())
    .map((agent) => ({ agent, agentId: agent.id, userId: agent.metadata?.userId || '', name: String(agent.displayName || agent.title || agent.handle || 'Sans nom').trim() }));
  const agentVoters = (await distinguishPeople(named)).map(({ agent, choice }) => {
    const linkedUserId = String(agent.metadata?.userId || '').trim();
    const knownUserIds = accountsByAgent.get(String(agent.id)) || new Set();
    const userId = linkedUserId || (knownUserIds.size === 1 ? [...knownUserIds][0] : '');
    return {
      key: `agent:${agent.id}`,
      label: `Agent · ${choice}`,
      count: userId && !isMe(userId) ? 1 : 0
    };
  });
  return [
    ...agentVoters,
    ...groups.map(({ groupKey, name, memberUserIds }) => ({ key: groupKey, label: name, count: memberUserIds.filter((userId) => !isMe(userId)).length })),
    ...people.filter(({ userId }) => userId && !isMe(userId)).map(({ userId, choice }) => ({ key: `user:${userId}`, label: choice, count: 1 }))
  ];
}

/** Mes clés parmi les validateurs : mon compte, mes fiches agent et les unités dont je fais partie. */
async function loadMyVoterKeys() {
  const mine = [...getCurrentUserIdAliases()];
  const [groups, agents] = await Promise.all([buildWorkflowUnitGroups(), getAllDecrypted('workflowAgents', 'id')]);
  const agentIds = new Set(mine.flatMap((userId) => window.TaskMDAWorkflow.getWorkflowAgentsForIdentity(agents, userId, currentUser?.name).map(({ id }) => id)));
  return new Set([
    ...mine.map((userId) => `user:${userId}`),
    ...[...agentIds].map((id) => `agent:${id}`),
    ...groups.filter(({ memberUserIds }) => memberUserIds.some((userId) => mine.includes(userId))).map(({ groupKey }) => groupKey)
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
  const wanted = Array.isArray(groupKeys) ? new Set(groupKeys) : null;
  const changedGroups = new Set();
  const localGroups = ((await getAllDecrypted('globalGroups', 'groupKey')) || [])
    .filter((group) => group?.groupKey && (!wanted || wanted.has(group.groupKey)));
  if (!localGroups.length) return 0;
  const [workflowGroups, agents, users, directoryUsers, workflowTasks, procedures] = await Promise.all([
    getAllDecrypted('workflowGroups', 'id'),
    getAllDecrypted('workflowAgents', 'id'),
    getAllDecrypted('users', 'userId'),
    getAllDecrypted('directoryUsers', 'userId'),
    getAllDecrypted('workflowTasks', 'id'),
    getAllDecrypted('workflowProcedures', 'id')
  ]);
  const accountNames = new Map();
  [].concat(users || [], directoryUsers || []).forEach((row) => {
    const userId = String(row?.userId || '').trim();
    if (userId && !accountNames.has(userId)) accountNames.set(userId, String(row?.name || '').trim());
  });
  const toHex = (value) => Array.from(new TextEncoder().encode(value), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const changedAgents = new Set();
  const keyMap = new Map();
  const stamp = Date.now();

  for (const local of localGroups) {
    const name = String(local.name || local.groupKey).trim();
    const nameKey = normalizeSearch(name).trim();
    let group = (workflowGroups || []).find((row) => normalizeSearch(row?.name || '').trim() === nameKey);
    if (!group) {
      group = {
        id: `wf-group-local-${toHex(nameKey)}`,
        name,
        description: String(local.description || '').trim(),
        type: 'metier',
        serviceId: null,
        memberAgentIds: [],
        metadata: { convertedFrom: 'globalGroup' },
        createdAt: stamp,
        updatedAt: stamp
      };
      workflowGroups.push(group);
    }
    const memberAgentIds = new Set(listFeedUnitIds(group.memberAgentIds));
    for (const rawUserId of (local.memberUserIds || [])) {
      const userId = String(rawUserId || '').trim();
      if (!userId) continue;
      const displayName = accountNames.get(userId) || userId;
      let agent = (window.TaskMDAWorkflow.getWorkflowAgentsForIdentity(agents, userId, displayName) || [])[0];
      if (!agent) {
        agent = {
          id: `wf-agent-user-${toHex(userId)}`,
          displayName,
          handle: buildUniqueWorkflowAgentHandle(displayName, agents),
          title: 'Agent',
          serviceId: null,
          serviceIds: [],
          communityId: null,
          communityIds: [],
          groupIds: [],
          managerAgentId: null,
          mission: '',
          responsibilities: [],
          skills: [],
          tools: [],
          canEditWorkflow: false,
          metadata: { userId, source: 'group_conversion' },
          createdAt: stamp,
          updatedAt: stamp
        };
        agents.push(agent);
        changedAgents.add(agent);
      }
      memberAgentIds.add(agent.id);
      const agentGroupIds = listFeedUnitIds(agent.groupIds);
      if (!agentGroupIds.includes(group.id)) {
        agent.groupIds = agentGroupIds.concat(group.id);
        agent.updatedAt = stamp;
        changedAgents.add(agent);
      }
    }
    group.memberAgentIds = Array.from(memberAgentIds);
    group.updatedAt = stamp;
    changedGroups.add(group);
    keyMap.set(local.groupKey, `group:${group.id}`);
  }
  const converted = await changeSharedRows(['workflowGroups', 'workflowAgents', 'workflowTasks', 'workflowProcedures', 'globalGroups'], (tx) => {
    changedGroups.forEach((group) => tx.put('workflowGroups', group));
    changedAgents.forEach((agent) => tx.put('workflowAgents', agent));
    for (const [storeName, rows] of [['workflowTasks', workflowTasks], ['workflowProcedures', procedures]]) {
      for (const row of (rows || [])) {
        const keys = listFeedUnitIds(row?.linkedGroupKeys);
        if (keys.some((key) => keyMap.has(key))) tx.put(storeName, { ...row, linkedGroupKeys: Array.from(new Set(keys.map((key) => keyMap.get(key) || key))) });
      }
    }
    localGroups.forEach((local) => tx.remove('globalGroups', local.groupKey));
  });
  await refreshGlobalTaxonomyCache();
  return converted.ok ? localGroups.length : 0;
}

function getFeedPostAudience(post) {
  return Array.isArray(post?.audienceUnits) ? post.audienceUnits : [];
}

function isGlobalPostForMyUnitsInContext(post, ctx) {
  return getFeedPostAudience(post).some((unit) => ctx.memberKeys.has(String(unit?.key || '')));
}

// Visible : information publique, ou auteur, personne mentionnée, membre d'une unité ciblée, super-admin.
function isGlobalPostVisibleInContext(post, ctx) {
  if (!getFeedPostAudience(post).length || ctx.isSuperAdmin) return true;
  const me = ctx.userId;
  if (me && String(post?.authorUserId || '') === me) return true;
  if (me && (Array.isArray(post?.mentions) ? post.mentions : []).map((id) => String(id || '')).includes(me)) return true;
  return isGlobalPostForMyUnitsInContext(post, ctx);
}

async function buildFeedAudienceContext() {
  const [communities, services, groups, agents] = await Promise.all([
    getAllDecrypted('workflowCommunities', 'id'),
    getAllDecrypted('workflowServices', 'id'),
    getAllDecrypted('workflowGroups', 'id'),
    getAllDecrypted('workflowAgents', 'id')
  ]);
  const directory = buildFeedUnitDirectory(communities, services, groups);
  const myAgents = window.TaskMDAWorkflow.getWorkflowAgentsForIdentity(agents, currentUser?.userId, currentUser?.name) || [];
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
  return (Array.isArray(posts) ? posts : []).filter((post) => isGlobalPostVisibleInContext(post, ctx));
}

const isNotePost = (post) => /^(global|project)-note:/.test(post.sourceEventId || '');

/** Une activité automatique, ou une note montrée dans le fil, ne se modifie pas ici. */
function canManageGlobalPost(post) {
  return !post.isAuto && !isNotePost(post) && (getCurrentUserIdAliases().has(post.authorUserId) || isSuperAdmin());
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

async function syncWorkflowFromSharedFolder() {
  if (!sharedFolderHandle) return { loaded: 0 };
  let loaded = 0;
  const referentialStoresLoaded = new Set();
  const teamSettingsLoaded = new Set();
  let hasEvolutions = false;
  try {
    for await (const payload of teamExchange.readNew('workflow')) {
      const changeId = String(payload.changeId || '').trim();
      if (!changeId || knownWorkflowChangeIds.has(changeId)) continue;
      const entityType = String(payload.entityType || '').trim();
      const action = String(payload.action || '').trim();
      const entity = payload.entity || null;
      const idField = WORKFLOW_SHARED_ID_FIELDS[WORKFLOW_SHARED_STORES[entityType]] || 'id';
      const entityId = String(payload.entityId || entity?.[idField] || '').trim();
      const storeName = resolveSharedWorkflowStore(entityType, entityId);
      if (!storeName || !entityId) continue;

      if (action !== 'delete' && (!entity || String(entity[idField] || '') !== entityId)) continue;
      const changed = await receiveWorkflowChange(storeName, entityId, idField, { action, updatedAt: payload.updatedAt, entity });
      knownWorkflowChangeIds.add(changeId);
      if (!changed) continue;
      loaded += 1;
      if (storeName === 'appSettings') teamSettingsLoaded.add(entityId);
      else if (storeName === 'workflowEvolutions') hasEvolutions = true;
      else if (WORKFLOW_SHARED_ID_FIELDS[storeName]) referentialStoresLoaded.add(storeName);
    }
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

async function cleanupGlobalDocsByIds(docIds = []) {
  const normalizedIds = Array.from(new Set(
    (Array.isArray(docIds) ? docIds : [])
      .map((id) => String(id || '').trim())
      .filter(Boolean)
  ));
  if (normalizedIds.length === 0) return;
  for (const docId of normalizedIds) {
    const doc = await nexusApi.documents.get(docId);
    if (!doc) continue;
    if (doc.storageMode === 'fs'
      && doc.storagePath
      && sharedFolderHandle
      && window.TaskMDADocumentStorage?.removeFile) {
      try {
        await window.TaskMDADocumentStorage.removeFile(sharedFolderHandle, doc.storagePath);
      } catch (_) {}
    }
    await nexusApi.documents.remove(docId);
  }
}

function renderGlobalFeed() {
  return listsRuntime.render('feed');
}

/** Ouvre le projet, la tâche, la note ou l'événement lié à une information. */
async function openGlobalFeedReference(type, refId) {
  const id = decodeURIComponent(refId);
  if (type === 'project') await showProjectDetail(id, { resetScroll: true });
  else if (type === 'task') {
    await showGlobalWorkspace('tasks');
    await openGlobalTaskDetails(id);
  } else if (type === 'project-note') {
    const [projectId, noteId] = id.split(':');
    await showProjectDetail(projectId, { resetScroll: true });
    setProjectView('notes');
    await itemsRuntime.openNote({ projectId, noteId });
  } else if (type === 'global-note') {
    await showGlobalWorkspace('notes');
    await itemsRuntime.openNote(id);
  } else if (type === 'calendar-info') {
    await showGlobalWorkspace('calendar');
    await itemsRuntime.openEvent(id);
  } else if (type === 'evolution') {
    await showGlobalWorkspace('si');
    await siRuntime.openEvolution(id);
  } else if (type === 'proposal') {
    await openProposal(id);
  } else if (type === 'triage') {
    await showGlobalWorkspace('si');
    siRuntime.openTriage();
  }
}

async function openProposal(id) {
  await showGlobalWorkspace('proposals');
  await proposalsRuntime.open(id);
}

function openGlobalFeedPost(postId) {
  return feedRuntime.openPost(postId);
}
