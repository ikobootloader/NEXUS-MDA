/**
 * Messagerie : conversations, lecture, réactions, réponses et brouillon.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

let globalMessageReadMap = loadGlobalMessageReadMap();
let globalMessageHiddenGroupChannels = readHiddenIds(GLOBAL_MESSAGE_HIDDEN_GROUPS_STORAGE_KEY);
let globalMessageHiddenPeerConversations = readHiddenIds(GLOBAL_MESSAGE_HIDDEN_PEERS_STORAGE_KEY);
let globalMessageClearedConversations = loadClearedConversations();

/** Date de dernière lecture de chaque conversation, gardée sur ce poste. */
function loadGlobalMessageReadMap() {
  try {
    return Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem(GLOBAL_MESSAGE_READ_STORAGE_KEY)) || {}).map(([id, time]) => [id, Number(time)]).filter(([, time]) => time > 0));
  } catch {
    return {};
  }
}

function saveGlobalMessageReadMap() {
  try {
    localStorage.setItem(GLOBAL_MESSAGE_READ_STORAGE_KEY, JSON.stringify(globalMessageReadMap));
  } catch {
    // stockage du navigateur plein ou refusé : la lecture vaut jusqu'à la fermeture
  }
}

const getHiddenDocumentsStorageKey = () => `taskmda_hidden_documents_v1:${currentUser?.userId || getCurrentUserId()}`;

/** Documents de projet que la personne a retirés de sa seule vue (`projectId/docId`). */
const readHiddenDocuments = () => new Set(JSON.parse(localStorage.getItem(getHiddenDocumentsStorageKey()) || '[]'));
const writeHiddenDocuments = (keys) => localStorage.setItem(getHiddenDocumentsStorageKey(), JSON.stringify([...keys]));

/** Efface un fichier du dossier partagé ; `false` si celui-ci n'est pas connecté. Un fichier déjà absent convient. */
async function eraseDocumentFile(storagePath) {
  if (!sharedFolderHandle) return false;
  try {
    await window.TaskMDADocumentStorage.removeFile(sharedFolderHandle, storagePath);
  } catch (error) {
    if (error.name !== 'NotFoundError') throw error;
  }
  return true;
}

const hiddenIdsKey = (key) => `${key}:${String(currentUser?.userId || '').trim() || 'anonymous'}`;

function readHiddenIds(key) {
  try {
    return new Set(JSON.parse(localStorage.getItem(hiddenIdsKey(key)) || '[]'));
  } catch {
    return new Set();
  }
}

/** Retient sur ce poste les groupes et les personnes masqués par la personne. */
function saveHiddenConversations() {
  try {
    localStorage.setItem(hiddenIdsKey(GLOBAL_MESSAGE_HIDDEN_GROUPS_STORAGE_KEY), JSON.stringify([...globalMessageHiddenGroupChannels]));
    localStorage.setItem(hiddenIdsKey(GLOBAL_MESSAGE_HIDDEN_PEERS_STORAGE_KEY), JSON.stringify([...globalMessageHiddenPeerConversations]));
  } catch {
    // stockage du navigateur plein ou refusé : le choix vaut jusqu'à la fermeture
  }
}

function refreshGlobalMessageHiddenGroupsForCurrentUser() {
  globalMessageHiddenGroupChannels = readHiddenIds(GLOBAL_MESSAGE_HIDDEN_GROUPS_STORAGE_KEY);
  globalMessageHiddenPeerConversations = readHiddenIds(GLOBAL_MESSAGE_HIDDEN_PEERS_STORAGE_KEY);
  globalMessageClearedConversations = loadClearedConversations();
}

/** Conversations que la personne a vidées pour elle seule : identifiant -> date du dernier message masqué. */
function loadClearedConversations() {
  return JSON.parse(localStorage.getItem(`taskmda_cleared_conversations_v1:${currentUser?.userId || 'anonymous'}`) || '{}');
}

function saveClearedConversation(conversationId, until) {
  globalMessageClearedConversations[conversationId] = until;
  localStorage.setItem(`taskmda_cleared_conversations_v1:${currentUser.userId}`, JSON.stringify(globalMessageClearedConversations));
}

/** Date jusqu'à laquelle une conversation est lue. Les discussions de projets comptent à partir de leur arrivée dans la messagerie. */
function getConversationLastRead(conversationId) {
  if (!globalMessageReadMap.projects) {
    globalMessageReadMap.projects = Date.now();
    saveGlobalMessageReadMap();
  }
  const isProject = conversationId.startsWith(window.TaskMDAMessenger.PROJECT_PREFIX);
  return globalMessageReadMap[conversationId] || (isProject ? globalMessageReadMap.projects : 0);
}

function setConversationLastRead(conversationId, time) {
  globalMessageReadMap[conversationId] = time;
  saveGlobalMessageReadMap();
}

/** Conversations masquées : les groupes par leur identifiant, les messages privés par la personne. */
const isConversationHidden = ({ id, kind, peerId }) => (kind === 'group' ? globalMessageHiddenGroupChannels.has(id) : kind === 'person' && globalMessageHiddenPeerConversations.has(peerId));

function setConversationHidden({ id, kind, peerId }, hidden) {
  const [list, key] = kind === 'group' ? [globalMessageHiddenGroupChannels, id] : [globalMessageHiddenPeerConversations, peerId];
  if (hidden) list.add(key);
  else list.delete(key);
  saveHiddenConversations();
}

/** Affiche à nouveau toutes les conversations masquées ; `restore()` les masque comme avant. */
function unhideAllConversations() {
  const before = [globalMessageHiddenGroupChannels, globalMessageHiddenPeerConversations];
  const apply = ([groups, people]) => {
    globalMessageHiddenGroupChannels = groups;
    globalMessageHiddenPeerConversations = people;
    saveHiddenConversations();
  };
  apply([new Set(), new Set()]);
  return { count: before[0].size + before[1].size, restore: () => apply(before) };
}

/** Nombre affiché à côté d'« Échanges » dans le menu. */
function showUnreadCount(count) {
  const badge = document.getElementById('nav-exchanges-count');
  badge.textContent = count > 99 ? '99+' : String(count);
  badge.title = `${count} message${count > 1 ? 's' : ''} non lu${count > 1 ? 's' : ''}`;
  badge.classList.toggle('hidden', count === 0);
}

/** Conversation désignée par un autre écran ou une ancienne notification : son identifiant, une personne, un groupe ou tout le monde. */
function toConversationId(channel) {
  const value = String(channel || '');
  if (!value || isGlobalBroadcastTarget(value)) return getGlobalBroadcastConversationId();
  if (value.startsWith(GLOBAL_MESSAGE_GROUP_SELECTION_PREFIX)) return value.slice(GLOBAL_MESSAGE_GROUP_SELECTION_PREFIX.length);
  return value.includes('__') || value.startsWith(window.TaskMDAMessenger.PROJECT_PREFIX) ? value : getDirectConversationId(currentUser.userId, value);
}

/** Destinataires d'un message hors projet, tels que tous les postes les lisent. */
function buildMessageRecipientFields({ id, kind, peerId, memberIds }) {
  const base = { conversationId: id, source: sharedFolderHandle ? 'shared' : 'local' };
  if (kind === 'team') return { ...base, toUserId: GLOBAL_MESSAGE_BROADCAST_USER_ID, toUserIds: [], toName: GLOBAL_MESSAGE_BROADCAST_LABEL };
  const toUserIds = normalizeGlobalMessageUserIds([currentUser.userId, ...memberIds]);
  if (kind === 'group') return { ...base, toUserId: `${GLOBAL_MESSAGE_GROUP_TARGET_PREFIX}${id}`, toUserIds, toName: `Groupe: ${getGroupConversationName(toUserIds)}` };
  return { ...base, toUserId: peerId, toUserIds, toName: resolveKnownUserIdentity(peerId, '').name };
}

/** Nom d'un groupe : celui du référentiel, celui qu'il portait à l'envoi, ou ses membres. */
function getGroupConversationName(memberIds, record) {
  const known = findGlobalGroupNameByMembers(memberIds);
  if (known) return known;
  const sent = String(record?.toName || '').replace(/^Groupe: /, '');
  const isListOfPeople = !sent || sent === formatGlobalMessageRecipientLabel(memberIds.filter((id) => id !== record.fromUserId));
  return isListOfPeople ? formatGlobalMessageRecipientLabel(memberIds.filter((id) => id !== currentUser?.userId)) || 'Canal de groupe' : sent;
}

/** Groupes à qui écrire : les siens, ceux des référentiels et ceux des projets lisibles par tous. */
async function loadMessageGroups() {
  await refreshGlobalTaxonomyCache();
  const projects = new Map((await getAllProjects()).map((project) => [project.projectId, project]));
  return groupCatalog
    .filter(({ projectId, memberUserIds = [] }) => !projectId || memberUserIds.includes(currentUser.userId) || normalizeProjectReadAccess(projects.get(projectId)?.readAccess) === 'public')
    .map(({ groupKey, name, projectId, memberUserIds = [] }) => ({
      key: groupKey, name, memberIds: memberUserIds,
      detail: `${memberUserIds.length} personne${memberUserIds.length > 1 ? 's' : ''}${projects.has(projectId) ? `, projet ${projects.get(projectId).name}` : ''}`
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

const renderGlobalMessages = () => listsRuntime.render('messages');

const getDirectConversationId = (userA, userB) => (userA && userB ? [userA, userB].sort().join('__') : '');
const getGlobalBroadcastConversationId = () => 'global__all';
const isGlobalBroadcastTarget = (userId) => userId === GLOBAL_MESSAGE_BROADCAST_TARGET || userId === GLOBAL_MESSAGE_BROADCAST_USER_ID;
const isGlobalGroupTarget = (userId) => String(userId || '').startsWith(GLOBAL_MESSAGE_GROUP_TARGET_PREFIX);
const isGlobalGroupConversationId = (conversationId) => String(conversationId || '').startsWith(GLOBAL_MESSAGE_GROUP_CONVERSATION_PREFIX);

/** Identifiants sans vide ni doublon, toujours dans le même ordre : l'identifiant d'un groupe en dépend. */
const normalizeGlobalMessageUserIds = (userIds) => [...new Set((userIds || []).map((id) => String(id || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));

function getGroupConversationId(userIds) {
  const ids = normalizeGlobalMessageUserIds(userIds);
  return ids.length < 2 ? '' : `${GLOBAL_MESSAGE_GROUP_CONVERSATION_PREFIX}${ids.join('__')}`;
}

const parseGroupConversationMemberIds = (conversationId) => (isGlobalGroupConversationId(conversationId)
  ? normalizeGlobalMessageUserIds(String(conversationId).slice(GLOBAL_MESSAGE_GROUP_CONVERSATION_PREFIX.length).split('__'))
  : []);

/** Personnes d'une conversation, expéditeur compris ; aucune pour un message à toute l'équipe. */
function getGlobalMessageRecipientIds({ toUserIds, toUserId, conversationId, fromUserId }) {
  const listed = normalizeGlobalMessageUserIds(Array.isArray(toUserIds) ? toUserIds : []);
  if (listed.length) return listed;
  const inGroup = isGlobalGroupTarget(toUserId) ? parseGroupConversationMemberIds(conversationId) : [];
  if (inGroup.length) return inGroup;
  return toUserId && !isGlobalBroadcastTarget(toUserId) ? normalizeGlobalMessageUserIds([fromUserId, toUserId]) : [];
}

const isPrivateMessage = (msg) => !isGlobalBroadcastTarget(msg.toUserId);

const getMessageParticipantIds = (msg) => [...new Set([msg.fromUserId, ...getGlobalMessageRecipientIds(msg)])];

/** Message adressé à toute l'équipe, ou dont cette personne est l'auteur ou un destinataire. */
const isMyMessage = (msg) => !isPrivateMessage(msg) || getMessageParticipantIds(msg).some((userId) => getCurrentUserIdAliases().has(userId));

function isGlobalMessageVisibleForUser(msg, userId) {
  if (!userId || !msg) return false;
  if (Number(msg.receivedAt || msg.createdAt || 0) <= Number(globalMessageClearedConversations[msg.conversationId] || 0)) return false;
  return msg.fromUserId === userId || msg.toUserId === userId || isGlobalBroadcastTarget(msg.toUserId)
    || (isGlobalGroupTarget(msg.toUserId) && getGlobalMessageRecipientIds(msg).includes(userId));
}

/** Groupe des référentiels composé des mêmes personnes ; soi-même n'est pas compté. */
function findGlobalGroupNameByMembers(memberIds) {
  const toKey = (ids) => normalizeGlobalMessageUserIds(ids).filter((id) => id !== currentUser?.userId).join('\n');
  const key = toKey(memberIds);
  return (key && groupCatalog.find((group) => toKey(group.memberUserIds) === key)?.name) || '';
}

/** Message tel qu'il est signé, envoyé et reçu. */
function normalizeSharedMessage(msg) {
  const text = (value) => String(value || '');
  const createdAt = Number(msg.createdAt || Date.now());
  const { messageId, authorName, excerpt } = msg.replyTo || {};
  return {
    messageId: text(msg.messageId).trim(),
    conversationId: text(msg.conversationId),
    fromUserId: text(msg.fromUserId),
    fromName: text(msg.fromName),
    toUserId: text(msg.toUserId),
    toUserIds: getGlobalMessageRecipientIds(msg),
    toName: text(msg.toName),
    content: text(msg.content),
    contentHtml: sanitizeProjectDescriptionHtml(msg.contentHtml || ''),
    attachments: Array.isArray(msg.attachments) ? msg.attachments : [],
    replyTo: msg.replyTo && typeof msg.replyTo === 'object' ? { messageId: text(messageId).trim(), authorName: text(authorName).trim(), excerpt: text(excerpt).trim() } : null,
    reactions: normalizeMessageReactions(msg.reactions),
    reactionTimes: Object.fromEntries(Object.entries(msg.reactionTimes || {}).map(([userId, time]) => [userId, Number(time) || 0])),
    createdAt,
    editedAt: Number(msg.editedAt || 0) || undefined,
    deletedAt: Number(msg.deletedAt || 0) || undefined,
    updatedAt: Number(msg.updatedAt || msg.editedAt || msg.deletedAt || createdAt),
    source: 'shared',
    signature: msg.signature,
    reactionSignatures: { ...msg.reactionSignatures }
  };
}

/** Annonce un message reçu d'un collègue, s'il s'adresse à cette personne. */
function notifyReceivedMessage(msg) {
  const { messageId, conversationId, fromUserId, fromName, toUserId, toUserIds, toName } = msg;
  const me = currentUser?.userId;
  const isBroadcast = isGlobalBroadcastTarget(toUserId);
  const isGroup = isGlobalGroupTarget(toUserId) || isGlobalGroupConversationId(conversationId);
  if (fromUserId === me || !(toUserId === me || isBroadcast || (isGroup && toUserIds.includes(me)))) return;
  const author = fromName || fallbackDirectoryName(fromUserId);
  const [title, text, hint, linkLabel] = isBroadcast
    ? ['Canal général', `${author} a publié dans le canal général`, GLOBAL_MESSAGE_BROADCAST_TARGET, 'Ouvrir le canal']
    : isGroup
      ? ['Canal groupe', `${author} a écrit dans ${toName || 'un canal de groupe'}`, `${GLOBAL_MESSAGE_GROUP_SELECTION_PREFIX}${conversationId}`, 'Ouvrir le canal']
      : ['Message hors projet', `${author} vous a écrit`, '', 'Ouvrir la messagerie'];
  addNotification(title, text, null, {
    targetView: 'messages', targetType: 'global-message', targetId: messageId, hint, linkLabel, actorUserId: fromUserId, actorName: fromName, dedupeKey: `global-message:${messageId}`
  });
}

async function syncGlobalMessagesFromSharedFolder() {
  if (!sharedFolderHandle) return { loaded: 0 };
  const { getReaction, mergeMessages } = window.TaskMDAListMerge;
  let loaded = 0;
  try {
    // Sur un poste qui n'a encore rien reçu, les anciens messages arrivent sans être annoncés un par un.
    const announcedFrom = await getDatabase().count('globalMessages') ? 0 : Date.now() - 86400000;
    for await (const msg of teamExchange.readNew('messages')) {
      const { messageId } = msg;
      const existing = await getDecrypted('globalMessages', messageId, 'messageId');
      const me = String(currentUser?.userId || '');
      const merged = { ...(existing ? mergeMessages(existing, msg) : msg), receivedAt: existing ? existing.receivedAt : Date.now() };
      // Un collègue a écrit le fichier sans connaître mon dernier changement : il repart, avec les siens.
      const isMissing = (field) => String(merged[field] || '') !== String(msg[field] || '');
      if (getReaction(merged.reactions, me) !== getReaction(msg.reactions, me)
        || (msg.fromUserId === me && (isMissing('content') || isMissing('deletedAt')))) await shareGlobalMessage(merged);
      if (existing && JSON.stringify(merged) === JSON.stringify(existing)) continue;
      await putEncrypted('globalMessages', merged, 'messageId');
      loaded += 1;
      if (existing) continue;
      // Une conversation masquée revient au prochain message.
      globalMessageHiddenGroupChannels.delete(msg.conversationId);
      if (msg.toUserId === me) globalMessageHiddenPeerConversations.delete(msg.fromUserId);
      saveHiddenConversations();
      if (msg.createdAt >= announcedFrom) notifyReceivedMessage(msg);
    }
  } catch (error) {
    if (error?.name !== 'NotFoundError') {
      console.warn('Global message shared sync failed:', error);
    }
  }
  if (loaded > 0 && isGlobalViewActive('messages')) await renderGlobalMessages();
  return { loaded };
}

/** « Léa », « Léa et Paul » ou « Léa, Paul +3 ». */
function formatGlobalMessageRecipientLabel(recipientIds) {
  const names = recipientIds.map((id) => resolveKnownUserIdentity(id).name);
  return names.length > 2 ? `${names[0]}, ${names[1]} +${names.length - 2}` : names.join(' et ');
}

/** Pièces jointes d'un message : à télécharger si le fichier y est contenu, à ouvrir s'il est dans le dossier partagé. */
function renderMessageAttachments(attachments) {
  if (!attachments?.length) return '';
  const chips = attachments.map((file, index) => {
    const [name, type, path] = [String(file.name || `fichier-${index + 1}`), String(file.type || ''), String(file.storagePath || '').trim()];
    const href = escapeHtml(sanitizeDownloadHref(file.data || '', type) || '');
    const isImage = type.startsWith('image/');
    const className = `message-attachment-chip ${isImage ? 'is-image' : 'is-file'}`;
    const content = `
      ${href && isImage ? `<span class="message-attachment-thumb"><img src="${href}" alt="${escapeHtml(name)}" loading="lazy"></span>` : '<span class="material-symbols-outlined text-base">attach_file</span>'}
      <span class="message-attachment-meta">
        <span class="message-attachment-name">${escapeHtml(name)}</span>
        <span class="message-attachment-size">${escapeHtml(formatFileSize(Number(file.size || 0)))}</span>
      </span>`;
    return href
      ? `<a href="${href}" download="${escapeHtml(name)}" class="${className}">${content}</a>`
      : `<button type="button" class="${className}${path ? '' : ' opacity-60 pointer-events-none'}" data-storage-attachment-open="1" data-storage-path="${escapeHtml(path)}"
          data-storage-name="${escapeHtml(name)}" data-storage-type="${escapeHtml(type || 'application/octet-stream')}"${path ? '' : ' disabled'}>${content}</button>`;
  });
  return `<div class="message-attachments">${chips.join('')}</div>`;
}

async function openStoredAttachmentFromPath(storagePath, fileName = 'fichier', mimeType = 'application/octet-stream') {
  if (!storagePath || !sharedFolderHandle) {
    showToast('Fichier indisponible');
    return;
  }
  try {
    downloadDataUrl(await window.TaskMDADocumentStorage.readDataUrl(sharedFolderHandle, storagePath, mimeType), fileName, mimeType);
  } catch (_) {
    showToast('Impossible de lire le fichier');
  }
}

/** Fait défiler la discussion d'un projet pour montrer un message en entier, avec ses boutons. */
function ensureMessageRowActionsVisible(messageId) {
  requestAnimationFrame(() => {
    const container = document.getElementById('messages-container');
    const row = document.getElementById(`message-item-${messageId}`);
    if (!row) return;
    const [frame, line] = [container.getBoundingClientRect(), row.getBoundingClientRect()];
    if (line.bottom > frame.bottom - 6) container.scrollBy({ top: Math.max(0, line.bottom - frame.bottom) + 70, behavior: 'smooth' });
    else if (line.top < frame.top) container.scrollBy({ top: line.top - frame.top - 20, behavior: 'smooth' });
  });
}

const formatMessageDateTime = (value) => (Number(value) > 0
  ? new Date(Number(value)).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  : '');

function getMessagePlainSnippet(msg, maxLen = 90) {
  const text = getProjectDescriptionPlainText(msg?.contentHtml) || String(msg?.content || '').replace(/\s+/g, ' ').trim();
  return text.length > maxLen ? `${text.slice(0, maxLen - 1).trimEnd()}…` : text || '(message)';
}

/** Réactions reçues d'un collègue : émoji -> personnes, sans vide ni doublon. */
function normalizeMessageReactions(reactions) {
  if (!reactions || typeof reactions !== 'object') return {};
  return Object.fromEntries(Object.entries(reactions)
    .map(([emoji, userIds]) => [emoji.trim(), [...new Set((Array.isArray(userIds) ? userIds : []).map((id) => String(id || '').trim()).filter(Boolean))]])
    .filter(([emoji, userIds]) => emoji && userIds.length));
}

function renderMessageReplyContext(replyTo) {
  if (!replyTo?.messageId) return '';
  const excerpt = escapeHtml(replyTo.excerpt || '(message)');
  return `
        <div class="discussion-reply-context" title="${excerpt}">
          <span class="material-symbols-outlined">reply</span>
          <div class="discussion-reply-context-text">
            <p class="discussion-reply-context-author">${escapeHtml(replyTo.authorName || 'Message')}</p>
            <p class="discussion-reply-context-excerpt">${excerpt}</p>
          </div>
        </div>
      `;
}

function renderProjectMessageReactions(messageId, reactions) {
  const chips = Object.entries(normalizeMessageReactions(reactions)).map(([emoji, userIds]) => {
    const names = escapeHtml([...new Set(userIds.map(resolveReactionUserName))].join(', '));
    const count = `${userIds.length} réaction${userIds.length > 1 ? 's' : ''}`;
    return `
      <button type="button" class="discussion-reaction-chip ${userIds.includes(currentUser?.userId) ? 'is-mine' : ''}" ${callAttrs('toggleProjectMessageReaction', messageId, emoji)}
        title="${count}" aria-label="${escapeHtml(emoji)} ${count} - ${names}">
        <span class="discussion-reaction-emoji" title="${names}">${escapeHtml(emoji)}</span>
        <span class="discussion-reaction-count">${userIds.length}</span>
      </button>`;
  });
  return chips.length ? `<div class="discussion-reactions">${chips.join('')}</div>` : '';
}

/** Nom d'une personne qui a réagi : le sien, celui du projet, celui de ses messages ou celui de l'annuaire. */
function resolveReactionUserName(userId) {
  const { members = [], messages = [] } = currentProjectState || {};
  return (userId === currentUser?.userId && currentUser.name)
    || members.find((member) => member.userId === userId)?.displayName
    || messages.find((message) => message.author === userId && message.authorName)?.authorName
    || resolveKnownUserIdentity(userId).name;
}

function renderProjectReactionPicker(messageId, reactions, isOpen) {
  const mine = window.TaskMDAListMerge.getReaction(normalizeMessageReactions(reactions), currentUser?.userId);
  return `
        <div class="discussion-reaction-picker ${isOpen ? 'is-open' : ''}">
          ${MESSAGE_REACTION_EMOJIS.map((emoji) => `<button type="button" class="discussion-reaction-pick-btn ${mine === emoji ? 'is-selected' : ''}" ${callAttrs('toggleProjectMessageReaction', messageId, emoji)} title="Réagir ${emoji}">${emoji}</button>`).join('')}
        </div>
      `;
}

function updateProjectReplyComposerUi() {
  const { authorName, excerpt } = projectMessageReplyTarget || {};
  document.getElementById('project-message-reply-context').classList.toggle('hidden', !projectMessageReplyTarget);
  document.getElementById('project-message-reply-context-text').textContent = projectMessageReplyTarget ? `${authorName} · ${excerpt}` : '';
}

function renderMessages(messages) {
  const container = document.getElementById('messages-container');
  const allMessages = nexusApi.applyPendingMessages(currentProjectId, messages || []);
  if (!allMessages.some(({ messageId }) => messageId === projectReactionPickerMessageId)) projectReactionPickerMessageId = '';
  updateProjectReplyComposerUi();
  const query = messageFilters.query.trim().toLowerCase();
  // Les messages arrivent dans le désordre : chaque poste reçoit d'abord les siens.
  const filtered = [...allMessages].sort((a, b) => Number(a.timestamp || 0) - Number(b.timestamp || 0)).filter((msg) => (
    (!query || [msg.content, msg.contentHtml, msg.authorName].some((value) => String(value || '').toLowerCase().includes(query)))
    && (!messageFilters.onlyMine || msg.author === currentUser?.userId)));

  if (filtered.length === 0) {
    const emptyLabel = allMessages.length === 0 ? 'Aucun message' : 'Aucun message ne correspond aux filtres';
    container.innerHTML = `<p class="text-gray-500 text-center py-8">${emptyLabel}</p>`;
    return;
  }

  // On ne revient en bas du fil que si la personne y était déjà.
  const scrollTop = container.scrollHeight - container.scrollTop - container.clientHeight < 40 ? null : container.scrollTop;
  const actionButton = (name, label, action, messageId) => `<button ${callAttrs(action, messageId)} class="project-icon-btn" title="${label}" aria-label="${label}"><span class="material-symbols-outlined" aria-hidden="true">${name}</span></button>`;
  container.innerHTML = filtered.map((msg) => {
    const { messageId } = msg;
    const side = msg.author === currentUser?.userId ? 'is-mine' : 'is-other';
    const { userId, name, avatarDataUrl } = resolveKnownUserIdentity(msg.author, msg.authorName || 'Utilisateur');
    const text = String(msg.content || '');
    const displayContent = msg.editedAt ? text.replace(/\n?\s*\(modifi(?:e|é)\)\s*$/i, '').trimEnd() : text;
    const canEdit = canEditProjectMessage(msg, currentProjectState);
    return `
          <div id="message-item-${escapeHtml(messageId)}" class="discussion-message-row ${side}">
            <span class="discussion-avatar" style="${safeAvatarInlineStyle(avatarDataUrl, stringToColor(userId || name))}">${escapeHtml(getInitials(name))}</span>
            <div class="discussion-message-wrap">
              <div class="discussion-message-meta">
                <span class="discussion-author">${escapeHtml(name)}</span>
                <span class="discussion-time">${formatMessageDateTime(msg.timestamp)}</span>
                ${msg.editedAt ? '<span class="discussion-edited">(modifié)</span>' : ''}
              </div>
              <div class="discussion-bubble ${side}">
                ${editingMessageId === messageId ? `
                  <div class="space-y-2">
                    <textarea id="message-edit-input-${escapeHtml(messageId)}" data-message-draft class="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">${escapeHtml(editingMessageDraft)}</textarea>
                    <div class="flex items-center gap-2 text-xs">
                      <button ${callAttrs('saveEditedMessage', messageId)} class="home-link">Enregistrer</button>
                      <button ${callAttrs('cancelEditMessage')} class="home-link">Annuler</button>
                    </div>
                  </div>
                ` : `
                  ${renderMessageReplyContext(msg.replyTo)}
                  <div class="markdown-content">${sanitizeProjectDescriptionHtml(msg.contentHtml || '') || renderSafeMarkdown(displayContent)}</div>
                  ${renderMessageAttachments(msg.attachments)}
                  ${renderProjectMessageReactions(messageId, msg.reactions)}
                  ${renderProjectReactionPicker(messageId, msg.reactions, projectReactionPickerMessageId === messageId)}
                  <div class="discussion-message-actions flex items-center gap-2 text-xs">
                    ${actionButton('reply', 'Répondre', 'setProjectMessageReply', messageId)}
                    <button ${callAttrs('toggleProjectReactionPicker', messageId)} class="project-icon-btn discussion-react-trigger-btn" title="Réagir" aria-label="Réagir"><span aria-hidden="true">👍</span></button>
                    ${canEdit ? actionButton('edit', 'Modifier', 'startEditMessage', messageId) + actionButton('delete', 'Supprimer', 'deleteMessage', messageId) : ''}
                  </div>
                `}
              </div>
            </div>
          </div>
        `;
  }).join('');

  container.scrollTop = scrollTop ?? container.scrollHeight;
}

const setProjectTaskStatus = (taskId, status) => taskLifecycleDomainRuntime.setProjectTaskStatus(taskId, status);
const deleteTask = (taskId) => taskLifecycleDomainRuntime.deleteTask(taskId);
const archiveTask = (taskId) => taskLifecycleDomainRuntime.archiveTask(taskId);
const removeAttachment = (taskId, attachmentIndex) => taskLifecycleDomainRuntime.removeAttachment(taskId, attachmentIndex);

const redrawMessages = () => renderMessages(currentProjectState?.messages);

function setProjectMessageReply(messageId) {
  const msg = currentProjectState?.messages.find((row) => row.messageId === messageId);
  if (!msg) return;
  projectMessageReplyTarget = { messageId, authorName: msg.authorName || fallbackDirectoryName(msg.author), excerpt: getMessagePlainSnippet(msg) };
  updateProjectReplyComposerUi();
  document.getElementById('message-input').focus();
  ensureMessageRowActionsVisible(messageId);
}

function clearProjectMessageReply() {
  projectMessageReplyTarget = null;
  updateProjectReplyComposerUi();
}

function toggleProjectReactionPicker(messageId) {
  projectReactionPickerMessageId = projectReactionPickerMessageId === messageId ? '' : messageId;
  redrawMessages();
  if (projectReactionPickerMessageId) ensureMessageRowActionsVisible(messageId);
}

async function toggleProjectMessageReaction(messageId, emoji) {
  const reacted = await nexusApi.messages.react({ projectId: currentProjectId, messageId }, emoji);
  if (!reacted.ok) return;
  projectReactionPickerMessageId = '';
  await refreshMessageViews(reacted);
}

function stopEditingMessage() {
  editingMessageId = null;
  editingMessageDraft = '';
}

function startEditMessage(messageId) {
  const msg = currentProjectState?.messages.find((row) => row.messageId === messageId);
  if (!msg) return;
  if (!canEditProjectMessage(msg, currentProjectState)) {
    showToast('Action non autorisée');
    return;
  }
  editingMessageId = messageId;
  editingMessageDraft = msg.content || '';
  redrawMessages();
  document.getElementById(`message-edit-input-${messageId}`)?.focus();
}

function cancelEditMessage() {
  stopEditingMessage();
  redrawMessages();
}

async function saveEditedMessage(messageId) {
  const content = applyProfanityFilterToText(document.getElementById(`message-edit-input-${messageId}`).value.trim());
  const saved = await nexusApi.messages.update({ projectId: currentProjectId, messageId }, content);
  if (!saved.ok) return;
  stopEditingMessage();
  offerUndo('Message modifié', saved, refreshMessageViews);
  await refreshMessageViews(saved);
}

async function deleteMessage(messageId) {
  const removed = await nexusApi.messages.removeLater({ projectId: currentProjectId, messageId });
  if (!removed.ok) return;
  if (editingMessageId === messageId) stopEditingMessage();
  if (projectMessageReplyTarget?.messageId === messageId) clearProjectMessageReply();
  const commit = async () => {
    if ((await removed.commit()).ok) await refreshMessageViews(removed);
  };
  offerUndo('Message supprimé', { ...removed, commit }, refreshMessageViews);
}

async function deleteProjectConversation() {
  const state = await getProjectState(currentProjectId);
  if (!state?.project) return;
  const targets = state.messages.filter((msg) => canDeleteProjectMessage(msg, state));
  if (!targets.length) {
    showToast(state.messages.length ? 'Action non autorisée' : 'Aucun message à supprimer');
    return;
  }
  if (!await window.TaskMDAUI.askDelete(`Supprimer ${targets.length} message${targets.length > 1 ? 's' : ''} de cette conversation ?`)) return;
  await runWithLoading(async () => {
    for (const { messageId } of targets) await nexusApi.messages.remove({ projectId: currentProjectId, messageId });
  });
  stopEditingMessage();
  clearProjectMessageReply();
  projectReactionPickerMessageId = '';
  showToast(targets.length < state.messages.length ? `${targets.length} message(s) supprimé(s) (droits limités)` : 'Conversation supprimée');
  await showProjectDetail(currentProjectId);
}

let taskTitleContextMenuEl = null;

function hideTaskTitleContextMenu() {
  taskTitleContextMenuEl?.classList.add('hidden');
}

function getSelectedTextFromTaskTitleInput() {
  const { value, selectionStart, selectionEnd } = document.getElementById('task-sheet-title');
  return value.slice(selectionStart, selectionEnd).trim();
}

function appendTextToTaskDescriptionEditor(text) {
  const quill = projectDescriptionQuillEditors.get('task-description-editor');
  const insertAt = Math.max(0, quill.getLength() - 1);
  const added = `${quill.getText().trim() ? '\n' : ''}${text}`;
  quill.insertText(insertAt, added, 'user');
  quill.setSelection(insertAt + added.length, 0, 'user');
  return true;
}

/** Menu du titre d'une tâche, pour le texte choisi (`data-selected-text`). */
function ensureTaskTitleContextMenu() {
  if (taskTitleContextMenuEl) return taskTitleContextMenuEl;
  const menu = document.createElement('div');
  menu.id = 'task-title-context-menu';
  menu.className = 'task-title-context-menu hidden';
  menu.innerHTML = '<button type="button" data-copy-to="clipboard">Copier le texte</button><button type="button" data-copy-to="description">Copier dans la description</button>';
  document.body.appendChild(menu);
  menu.addEventListener('click', async ({ target }) => {
    const { copyTo } = target.dataset;
    if (!copyTo) return;
    const text = menu.getAttribute('data-selected-text');
    hideTaskTitleContextMenu();
    if (copyTo === 'clipboard') showToast(await copyTextToClipboard(text) ? 'Texte copié dans le presse-papiers' : 'Copie impossible');
    else showToast(await taskSheetRuntime.appendText(text) ? 'Texte ajouté à la description' : 'Description indisponible');
  });
  taskTitleContextMenuEl = menu;
  return menu;
}

function openMessageImagePreview(src, altText = '') {
  void itemsRuntime.openFile({ name: altText || 'Image', type: src.match(/^data:([^;,]+)/)?.[1] || 'image/png', data: src });
}

/** Insère du HTML déjà nettoyé là où se trouve le curseur, ou à la fin. */
function insertHtmlAtCursor(editable, html) {
  editable.focus();
  const selection = window.getSelection();
  const range = selection.rangeCount ? selection.getRangeAt(0) : document.createRange();
  if (!selection.rangeCount) {
    range.selectNodeContents(editable);
    range.collapse(false);
  }
  range.deleteContents();
  const { content } = Object.assign(document.createElement('template'), { innerHTML: html });
  const last = content.lastChild;
  range.insertNode(content);
  if (last) {
    range.setStartAfter(last);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
  }
  editable.dispatchEvent(new Event('input', { bubbles: true }));
}

const renderEmojiButtons = () => extendedEmojiPalette
  .map((emoji) => `<button type="button" class="emoji-picker-btn" data-emoji="${emoji}" aria-label="Insérer ${emoji}">${emoji}</button>`).join('');

/** Émojis ou fichiers, sous la zone de message ; `name` : `emoji-picker` ou `message-files`. */
function toggleComposerPanel(name, isOpen) {
  const panel = document.getElementById(`${name}-panel`);
  const opens = isOpen ?? panel.classList.contains('hidden');
  panel.classList.toggle('hidden', !opens);
  document.getElementById(`btn-toggle-${name}`).setAttribute('aria-pressed', String(opens));
  if (!opens) return;
  const messages = panel.closest('.discussion-main');
  setTimeout(() => { messages.scrollTop = messages.scrollHeight; }, 50);
}

/** Zone de message d'un projet : images collées ou déposées, émojis, fichiers, filtres de la discussion. */
function bindProjectDiscussion() {
  const byId = (id) => document.getElementById(id);
  const input = byId('message-input');
  const insertImages = async (event, files) => {
    event.preventDefault();
    event.stopPropagation();
    const count = await insertImageFilesIntoDiscussionInput(input, files);
    if (count) showToast(`${count} image(s) insérée(s) dans le message`);
  };
  input.addEventListener('paste', (event) => {
    // Des cellules Excel arrivent en texte et en image : le navigateur colle alors le texte.
    const { files, types } = event.clipboardData;
    if (files.length && !types.some((type) => type.startsWith('text/'))) void insertImages(event, [...files]);
  });
  input.addEventListener('drop', (event) => { if (event.dataTransfer.files.length) void insertImages(event, [...event.dataTransfer.files]); });

  byId('emoji-picker-panel').innerHTML = renderEmojiButtons();
  byId('emoji-picker-panel').addEventListener('click', ({ target }) => {
    const { emoji } = target.closest('[data-emoji]')?.dataset || {};
    if (emoji) insertTextAtCursor(input, emoji);
  });
  ['emoji-picker', 'message-files'].forEach((name) => byId(`btn-toggle-${name}`).addEventListener('click', () => toggleComposerPanel(name)));
  document.addEventListener('click', ({ target }) => {
    if (!target.closest('#emoji-picker-panel, #btn-toggle-emoji-picker')) toggleComposerPanel('emoji-picker', false);
    if (!target.closest('#project-discussion-composer')) toggleComposerPanel('message-files', false);
  });

  const files = byId('message-files');
  files.addEventListener('change', () => {
    byId('message-files-list').textContent = [...files.files].map(({ name, size }) => `${name} (${formatFileSize(size)})`).join(' • ') || 'Aucun fichier sélectionné';
  });
  window.TaskMDALibrary.bindFileDrop(files.parentElement, (dropped) => {
    const list = new DataTransfer();
    dropped.forEach((file) => list.items.add(file));
    files.files = list.files;
    files.dispatchEvent(new Event('change', { bubbles: true }));
  });

  byId('messages-container').addEventListener('click', (event) => {
    const image = event.target.closest('.markdown-content img');
    if (!image) return;
    event.preventDefault();
    openMessageImagePreview(image.getAttribute('src'), image.alt || 'Image message');
  });
  byId('btn-clear-project-message-reply').addEventListener('click', clearProjectMessageReply);
  const filter = (change) => {
    Object.assign(messageFilters, change);
    redrawMessages();
  };
  byId('chat-search-input').addEventListener('input', ({ target }) => filter({ query: target.value }));
  byId('chat-filter-mine').addEventListener('change', ({ target }) => filter({ onlyMine: target.checked }));
}

let isSendingMessage = false;

async function sendMessage() {
  const projectId = currentProjectId;
  if (!projectId || isSendingMessage) return;
  isSendingMessage = true;
  try {
    await sendProjectMessage(projectId);
  } finally {
    isSendingMessage = false;
  }
}

async function sendProjectMessage(projectId) {
  const state = await getProjectState(projectId);
  if (!state?.project || !canSendProjectMessage(state)) {
    showToast('Action non autorisée');
    return;
  }

  const input = document.getElementById('message-input');
  const filesInput = document.getElementById('message-files');
  const filesList = document.getElementById('message-files-list');
  const content = applyProfanityFilterToText(coreUtils.htmlToText(input.innerHTML));
  const contentHtml = sanitizeProjectDescriptionHtml(input.innerHTML);
  const replyTo = projectMessageReplyTarget;
  const files = [...filesInput.files];
  if (!content && !contentHtml && !files.length) return;

  // Le champ se libère tout de suite ; en cas d'échec, le texte y revient devant ce qui a été tapé depuis.
  clearDiscussionInput(input);
  const giveBack = () => { input.innerHTML = `${contentHtml}${input.innerHTML}`; };
  let sent;
  try {
    const attachments = await runWithLoading(() => readMessageFiles(files, projectId));
    sent = await nexusApi.messages.send({ content, contentHtml, attachments, replyTo }, { projectId });
  } catch (error) {
    giveBack();
    showToast(`❌ ${error.message}`);
    return;
  }
  if (!sent.ok) {
    giveBack();
    return;
  }

  toggleComposerPanel('emoji-picker', false);
  toggleComposerPanel('message-files', false);
  filesInput.value = '';
  filesList.textContent = 'Aucun fichier sélectionné';
  clearProjectMessageReply();
  await refreshMessageViews(sent);
  const container = document.getElementById('messages-container');
  container.scrollTop = container.scrollHeight;
}
