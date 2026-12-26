/**
 * Messagerie : conversations, lecture, réactions, réponses et brouillon.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
 */

let globalMessageReadMap = loadGlobalMessageReadMap();
let globalMessageHiddenGroupChannels = loadGlobalMessageHiddenGroupChannels();
let globalMessageHiddenPeerConversations = loadGlobalMessageHiddenPeerConversations();
let globalMessageClearedConversations = loadClearedConversations();

function loadGlobalMessageReadMap() {
  try {
    const raw = localStorage.getItem(GLOBAL_MESSAGE_READ_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== 'object') return {};
    const cleaned = {};
    Object.entries(parsed).forEach(([key, value]) => {
      const ts = Number(value || 0);
      if (key && Number.isFinite(ts) && ts > 0) cleaned[String(key)] = ts;
    });
    return cleaned;
  } catch {
    return {};
  }
}

function saveGlobalMessageReadMap() {
  try {
    localStorage.setItem(GLOBAL_MESSAGE_READ_STORAGE_KEY, JSON.stringify(globalMessageReadMap || {}));
  } catch {
    // ignore quota/storage errors
  }
}

function getHiddenDocumentsStorageKey() {
  return `taskmda_hidden_documents_v1:${currentUser?.userId || getCurrentUserId()}`;
}

/** Documents de projet que la personne a retirés de sa seule vue (`projectId/docId`). */
function readHiddenDocuments() {
  return new Set(JSON.parse(localStorage.getItem(getHiddenDocumentsStorageKey()) || '[]'));
}

function writeHiddenDocuments(keys) {
  localStorage.setItem(getHiddenDocumentsStorageKey(), JSON.stringify([...keys]));
}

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

function getGlobalMessageHiddenGroupsStorageKey() {
  const uid = String(currentUser?.userId || '').trim() || 'anonymous';
  return `${GLOBAL_MESSAGE_HIDDEN_GROUPS_STORAGE_KEY}:${uid}`;
}

function loadGlobalMessageHiddenGroupChannels() {
  try {
    const raw = localStorage.getItem(getGlobalMessageHiddenGroupsStorageKey());
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.map((id) => String(id || '').trim()).filter(Boolean));
  } catch {
    return new Set();
  }
}

function saveGlobalMessageHiddenGroupChannels() {
  try {
    localStorage.setItem(
      getGlobalMessageHiddenGroupsStorageKey(),
      JSON.stringify(Array.from(globalMessageHiddenGroupChannels || []))
    );
  } catch {
    // ignore quota/storage errors
  }
}

function refreshGlobalMessageHiddenGroupsForCurrentUser() {
  globalMessageHiddenGroupChannels = loadGlobalMessageHiddenGroupChannels();
  globalMessageHiddenPeerConversations = loadGlobalMessageHiddenPeerConversations();
  globalMessageClearedConversations = loadClearedConversations();
}

// Fonctions pour masquer les conversations peer-to-peer
/** Conversations que la personne a vidées pour elle seule : identifiant -> date du dernier message masqué. */
function loadClearedConversations() {
  return JSON.parse(localStorage.getItem(`taskmda_cleared_conversations_v1:${currentUser?.userId || 'anonymous'}`) || '{}');
}

function saveClearedConversation(conversationId, until) {
  globalMessageClearedConversations[conversationId] = until;
  localStorage.setItem(`taskmda_cleared_conversations_v1:${currentUser.userId}`, JSON.stringify(globalMessageClearedConversations));
}

function getGlobalMessageHiddenPeersStorageKey() {
  const uid = String(currentUser?.userId || '').trim() || 'anonymous';
  return `${GLOBAL_MESSAGE_HIDDEN_PEERS_STORAGE_KEY}:${uid}`;
}

function loadGlobalMessageHiddenPeerConversations() {
  try {
    const raw = localStorage.getItem(getGlobalMessageHiddenPeersStorageKey());
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.map((id) => String(id || '').trim()).filter(Boolean));
  } catch {
    return new Set();
  }
}

function saveGlobalMessageHiddenPeerConversations() {
  try {
    localStorage.setItem(
      getGlobalMessageHiddenPeersStorageKey(),
      JSON.stringify(Array.from(globalMessageHiddenPeerConversations || []))
    );
  } catch {
    // ignore quota/storage errors
  }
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
  saveGlobalMessageHiddenGroupChannels();
  saveGlobalMessageHiddenPeerConversations();
}

/** Affiche à nouveau toutes les conversations masquées ; `restore()` les masque comme avant. */
function unhideAllConversations() {
  const before = [globalMessageHiddenGroupChannels, globalMessageHiddenPeerConversations];
  const apply = ([groups, people]) => {
    globalMessageHiddenGroupChannels = groups;
    globalMessageHiddenPeerConversations = people;
    saveGlobalMessageHiddenGroupChannels();
    saveGlobalMessageHiddenPeerConversations();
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
  if (kind === 'group') return { ...base, toUserId: buildGlobalGroupTargetUserId(id), toUserIds, toName: formatGlobalMessageNamedGroupLabel(toUserIds) };
  return { ...base, toUserId: peerId, toUserIds, toName: resolveKnownUserIdentity(peerId, '').name };
}

/** Nom d'un groupe : celui du référentiel, celui qu'il portait à l'envoi, ou ses membres. */
function getGroupConversationName(memberIds, record) {
  const known = findGlobalGroupNameByMembers(memberIds);
  if (known) return known;
  const sent = String(record?.toName || '');
  const isListOfPeople = !sent || sent === formatGlobalMessageGroupChannelLabel(memberIds.filter((id) => id !== record.fromUserId), true);
  return (isListOfPeople ? formatGlobalMessageGroupChannelLabel(memberIds) : sent).replace(/^Groupe: /, '');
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

async function renderGlobalMessages() {
  await listsRuntime.render('messages');
}

function getDirectConversationId(userA, userB) {
  const a = String(userA || '').trim();
  const b = String(userB || '').trim();
  if (!a || !b) return '';
  return [a, b].sort().join('__');
}

function getGlobalBroadcastConversationId() {
  return 'global__all';
}

function isGlobalBroadcastTarget(userId) {
  const target = String(userId || '').trim();
  return target === GLOBAL_MESSAGE_BROADCAST_TARGET || target === GLOBAL_MESSAGE_BROADCAST_USER_ID;
}

function isGlobalGroupTarget(userId) {
  return String(userId || '').trim().startsWith(GLOBAL_MESSAGE_GROUP_TARGET_PREFIX);
}

function isGlobalGroupConversationId(conversationId) {
  return String(conversationId || '').trim().startsWith(GLOBAL_MESSAGE_GROUP_CONVERSATION_PREFIX);
}

function normalizeGlobalMessageUserIds(userIds = []) {
  return Array.from(new Set((userIds || [])
    .map((id) => String(id || '').trim())
    .filter(Boolean)))
    .sort((a, b) => a.localeCompare(b, 'fr'));
}

function getGroupConversationId(userIds = []) {
  const normalized = normalizeGlobalMessageUserIds(userIds);
  if (normalized.length < 2) return '';
  return `${GLOBAL_MESSAGE_GROUP_CONVERSATION_PREFIX}${normalized.join('__')}`;
}

function parseGroupConversationMemberIds(conversationId) {
  const raw = String(conversationId || '').trim();
  if (!isGlobalGroupConversationId(raw)) return [];
  const payload = raw.slice(GLOBAL_MESSAGE_GROUP_CONVERSATION_PREFIX.length);
  return normalizeGlobalMessageUserIds(payload.split('__'));
}

function buildGlobalGroupTargetUserId(conversationId) {
  const cid = String(conversationId || '').trim();
  if (!cid) return '';
  return `${GLOBAL_MESSAGE_GROUP_TARGET_PREFIX}${cid}`;
}

function getGlobalMessageRecipientIds(msg) {
  const fromField = Array.isArray(msg?.toUserIds) ? msg.toUserIds : [];
  const normalizedField = normalizeGlobalMessageUserIds(fromField);
  if (normalizedField.length > 0) return normalizedField;
  const toUserId = String(msg?.toUserId || '').trim();
  if (isGlobalGroupTarget(toUserId)) {
    const fromConversation = parseGroupConversationMemberIds(String(msg?.conversationId || ''));
    if (fromConversation.length > 0) return fromConversation;
  }
  if (toUserId && !isGlobalBroadcastTarget(toUserId)) {
    const sender = String(msg?.fromUserId || '').trim();
    return normalizeGlobalMessageUserIds([sender, toUserId]);
  }
  return [];
}

const isPrivateMessage = (msg) => !isGlobalBroadcastTarget(msg.toUserId);

const getMessageParticipantIds = (msg) => [...new Set([msg.fromUserId, ...getGlobalMessageRecipientIds(msg)])];

/** Message adressé à toute l'équipe, ou dont cette personne est l'auteur ou un destinataire. */
const isMyMessage = (msg) => !isPrivateMessage(msg) || getMessageParticipantIds(msg).some((userId) => getCurrentUserIdAliases().has(userId));

function isGlobalMessageVisibleForUser(msg, userId) {
  const me = String(userId || '').trim();
  if (!me || !msg) return false;
  if (Number(msg.createdAt || 0) <= Number(globalMessageClearedConversations[msg.conversationId] || 0)) return false;
  const fromId = String(msg.fromUserId || '').trim();
  const toId = String(msg.toUserId || '').trim();
  if (fromId === me) return true;
  if (toId === me) return true;
  if (isGlobalBroadcastTarget(toId)) return true;
  if (!isGlobalGroupTarget(toId)) return false;
  return getGlobalMessageRecipientIds(msg).includes(me);
}

function formatGlobalMessageGroupChannelLabel(memberIds = [], includeSelf = false) {
  const me = String(currentUser?.userId || '').trim();
  const filtered = (memberIds || []).filter((id) => includeSelf ? true : String(id || '') !== me);
  const recipientsLabel = formatGlobalMessageRecipientLabel(filtered);
  return recipientsLabel ? `Groupe: ${recipientsLabel}` : 'Canal de groupe';
}

function findGlobalGroupNameByMembers(memberIds = []) {
  const me = String(currentUser?.userId || '').trim();
  const normalized = Array.from(new Set((memberIds || [])
    .map((id) => String(id || '').trim())
    .filter((id) => id && id !== me)))
    .sort();
  if (normalized.length === 0) return '';
  for (const group of (groupCatalog || [])) {
    const groupMembers = Array.from(new Set(((group?.memberUserIds || [])
      .map((id) => String(id || '').trim())
      .filter((id) => id && id !== me))))
      .sort();
    if (groupMembers.length !== normalized.length) continue;
    if (groupMembers.every((id, idx) => id === normalized[idx])) {
      return String(group?.name || '').trim();
    }
  }
  return '';
}

function formatGlobalMessageNamedGroupLabel(memberIds = [], fallbackLabel = '') {
  const groupName = findGlobalGroupNameByMembers(memberIds);
  if (groupName) return `Groupe: ${groupName}`;
  const fallback = String(fallbackLabel || '').trim();
  if (fallback) return fallback;
  return formatGlobalMessageGroupChannelLabel(memberIds);
}

/** Message tel qu'il est signé, envoyé et reçu. */
function normalizeSharedMessage(msg) {
  const incomingCreatedAt = Number(msg.createdAt || Date.now());
  const incomingUpdatedAt = Number(msg.updatedAt || msg.editedAt || msg.deletedAt || incomingCreatedAt);
  const normalizedRecipientIds = getGlobalMessageRecipientIds(msg);
  return {
    messageId: String(msg.messageId || '').trim(),
    conversationId: String(msg.conversationId || ''),
    fromUserId: String(msg.fromUserId || ''),
    fromName: String(msg.fromName || ''),
    toUserId: String(msg.toUserId || ''),
    toUserIds: normalizedRecipientIds,
    toName: String(msg.toName || ''),
    content: String(msg.content || ''),
    contentHtml: sanitizeProjectDescriptionHtml(msg.contentHtml || ''),
    attachments: Array.isArray(msg.attachments) ? msg.attachments : [],
    replyTo: msg.replyTo && typeof msg.replyTo === 'object'
      ? {
          messageId: String(msg.replyTo.messageId || '').trim(),
          authorName: String(msg.replyTo.authorName || '').trim(),
          excerpt: String(msg.replyTo.excerpt || '').trim()
        }
      : null,
    reactions: normalizeMessageReactions(msg.reactions),
    reactionTimes: Object.fromEntries(Object.entries(msg.reactionTimes || {}).map(([userId, time]) => [userId, Number(time) || 0])),
    createdAt: incomingCreatedAt,
    editedAt: Number(msg.editedAt || 0) || undefined,
    deletedAt: Number(msg.deletedAt || 0) || undefined,
    updatedAt: incomingUpdatedAt,
    source: 'shared',
    signature: msg.signature,
    reactionSignatures: { ...msg.reactionSignatures }
  };
}

async function syncGlobalMessagesFromSharedFolder() {
  if (!sharedFolderHandle) return { loaded: 0 };
  const { getReaction, mergeMessages } = window.TaskMDAListMerge;
  let loaded = 0;
  try {
    for await (const msg of teamExchange.readNew('messages')) {
      const { messageId } = msg;
      const existing = await getDecrypted('globalMessages', messageId, 'messageId');
      const me = String(currentUser?.userId || '');
      const merged = existing ? mergeMessages(existing, msg) : msg;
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
      saveGlobalMessageHiddenGroupChannels();
      saveGlobalMessageHiddenPeerConversations();
      const toUserId = String(msg.toUserId || '');
      const isBroadcast = isGlobalBroadcastTarget(toUserId);
      const isGroup = isGlobalGroupTarget(toUserId) || isGlobalGroupConversationId(String(msg.conversationId || ''));
      const isForMe = toUserId === me || isBroadcast || (isGroup && msg.toUserIds.includes(me));
      if (isForMe && String(msg.fromUserId || '') !== me) {
        const hintValue = isBroadcast
          ? GLOBAL_MESSAGE_BROADCAST_TARGET
          : (isGroup
            ? `${GLOBAL_MESSAGE_GROUP_SELECTION_PREFIX}${String(msg.conversationId || '').trim()}`
            : '');
        addNotification(
          isBroadcast ? 'Canal général' : (isGroup ? 'Canal groupe' : 'Message hors projet'),
          isBroadcast
            ? `${msg.fromName || fallbackDirectoryName(msg.fromUserId)} a publié dans le canal général`
            : (isGroup
              ? `${msg.fromName || fallbackDirectoryName(msg.fromUserId)} a écrit dans ${String(msg.toName || 'un canal de groupe')}`
              : `${msg.fromName || fallbackDirectoryName(msg.fromUserId)} vous a écrit`),
          null,
          {
            targetView: 'messages',
            actorUserId: msg.fromUserId,
            actorName: msg.fromName || '',
            targetType: 'global-message',
            targetId: messageId,
            hint: hintValue,
            dedupeKey: `global-message:${messageId}`,
            linkLabel: isBroadcast || isGroup ? 'Ouvrir le canal' : 'Ouvrir la messagerie'
          }
        );
      }
    }
  } catch (error) {
    if (error?.name !== 'NotFoundError') {
      console.warn('Global message shared sync failed:', error);
    }
  }
  if (loaded > 0 && workspaceMode === 'global' && globalWorkspaceView === 'messages') {
    await renderGlobalMessages();
  }
  return { loaded };
}

function formatGlobalMessageRecipientLabel(recipientIds = []) {
  const labels = recipientIds
    .map((id) => resolveKnownUserIdentity(id, knownUsersCache.get(String(id || '').trim())?.name || '').name || fallbackDirectoryName(id))
    .filter(Boolean);
  if (labels.length === 0) return '';
  if (labels.length === 1) return labels[0];
  if (labels.length === 2) return `${labels[0]} et ${labels[1]}`;
  return `${labels[0]}, ${labels[1]} +${labels.length - 2}`;
}

function renderMessageAttachments(attachments) {
  if (!attachments || attachments.length === 0) return '';
  return `
        <div class="message-attachments">
          ${attachments.map((att, idx) => {
        const isImage = String(att.type || '').startsWith('image/');
        const label = escapeHtml(att.name || `fichier-${idx + 1}`);
        const rawName = String(att.name || `fichier-${idx + 1}`);
        const safeHref = sanitizeDownloadHref(att.data || '', String(att.type || ''));
        const href = safeHref ? safeHref.replace(/"/g, '&quot;') : '#';
        const sizeLabel = formatFileSize(Number(att.size || 0));
        const hasStoragePath = String(att.storagePath || '').trim().length > 0;
        const isDownloadable = Boolean(safeHref) || hasStoragePath;
        const preview = safeHref && isImage
          ? `
                <span class="message-attachment-thumb">
                  <img src="${href}" alt="${label}" loading="lazy">
                </span>
              `
          : `
                <span class="material-symbols-outlined text-base">attach_file</span>
              `;
        if (safeHref) {
          return `
                <a href="${href}" download="${escapeHtml(rawName)}" class="message-attachment-chip ${isImage ? 'is-image' : 'is-file'}">
                  ${preview}
                  <span class="message-attachment-meta">
                    <span class="message-attachment-name">${label}</span>
                    <span class="message-attachment-size">${escapeHtml(sizeLabel)}</span>
                  </span>
                </a>
              `;
        }
        return `
              <button
                type="button"
                class="message-attachment-chip ${isImage ? 'is-image' : 'is-file'} ${isDownloadable ? '' : 'opacity-60 pointer-events-none'}"
                data-storage-attachment-open="1"
                data-storage-path="${escapeHtml(String(att.storagePath || ''))}"
                data-storage-name="${escapeHtml(rawName)}"
                data-storage-type="${escapeHtml(String(att.type || 'application/octet-stream'))}"
                ${isDownloadable ? '' : 'disabled'}
              >
                ${preview}
                <span class="message-attachment-meta">
                  <span class="message-attachment-name">${label}</span>
                  <span class="message-attachment-size">${escapeHtml(sizeLabel)}</span>
                </span>
              </button>
            `;
      }).join('')}
        </div>
      `;
}

async function openStoredAttachmentFromPath(storagePath = '', fileName = 'fichier', mimeType = 'application/octet-stream') {
  const path = String(storagePath || '').trim();
  if (!path || !sharedFolderHandle || !window.TaskMDADocumentStorage?.readDataUrl) {
    showToast('Fichier indisponible');
    return;
  }
  try {
    const dataUrl = await window.TaskMDADocumentStorage.readDataUrl(sharedFolderHandle, path, String(mimeType || 'application/octet-stream'));
    const safeHref = sanitizeDownloadHref(dataUrl, String(mimeType || 'application/octet-stream'));
    if (!safeHref) {
      showToast('Fichier illisible');
      return;
    }
    const a = document.createElement('a');
    a.href = safeHref;
    a.download = String(fileName || 'fichier');
    document.body.appendChild(a);
    a.click();
    a.remove();
  } catch (_) {
    showToast('Impossible de lire le fichier');
  }
}

function ensureMessageRowActionsVisible(containerId, rowId, options = {}) {
  const container = document.getElementById(String(containerId || '').trim());
  const row = document.getElementById(String(rowId || '').trim());
  if (!container || !row) return;
  const smooth = options?.smooth !== false;
  requestAnimationFrame(() => {
    const cRect = container.getBoundingClientRect();
    const rRect = row.getBoundingClientRect();
    const bottomOverflow = rRect.bottom - cRect.bottom;
    const topOverflow = cRect.top - rRect.top;
    if (bottomOverflow > -6) {
      container.scrollTo({
        top: container.scrollTop + Math.max(0, bottomOverflow) + 70,
        behavior: smooth ? 'smooth' : 'auto'
      });
    } else if (topOverflow > 0) {
      container.scrollTo({
        top: Math.max(0, container.scrollTop - topOverflow - 20),
        behavior: smooth ? 'smooth' : 'auto'
      });
    }
  });
}

function formatMessageDateTime(value) {
  const timestamp = Number(value || 0);
  if (!Number.isFinite(timestamp) || timestamp <= 0) return '';
  return new Date(timestamp).toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function getMessagePlainSnippet(msg, maxLen = 90) {
  const html = sanitizeProjectDescriptionHtml(msg?.contentHtml || '');
  let source = '';
  if (html) {
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    source = String(tmp.textContent || '');
  } else {
    source = String(msg?.content || '');
  }
  const collapsed = source.replace(/\s+/g, ' ').trim();
  if (!collapsed) return '(message)';
  if (collapsed.length <= maxLen) return collapsed;
  return `${collapsed.slice(0, Math.max(12, maxLen - 1)).trimEnd()}…`;
}

function normalizeMessageReactions(reactions) {
  const out = {};
  if (!reactions || typeof reactions !== 'object') return out;
  Object.entries(reactions).forEach(([emoji, userIds]) => {
    const safeEmoji = String(emoji || '').trim();
    if (!safeEmoji) return;
    const uniqueIds = Array.from(new Set(
      (Array.isArray(userIds) ? userIds : [])
        .map((id) => String(id || '').trim())
        .filter(Boolean)
    ));
    if (uniqueIds.length > 0) out[safeEmoji] = uniqueIds;
  });
  return out;
}

function getUserReactionEmoji(reactions, userId) {
  const uid = String(userId || '').trim();
  if (!uid) return '';
  const normalized = normalizeMessageReactions(reactions);
  const found = Object.entries(normalized).find(([, userIds]) => Array.isArray(userIds) && userIds.includes(uid));
  return found ? String(found[0] || '') : '';
}

function renderMessageReplyContext(replyTo) {
  if (!replyTo?.messageId) return '';
  const author = escapeHtml(String(replyTo.authorName || 'Message').trim() || 'Message');
  const excerpt = escapeHtml(String(replyTo.excerpt || '').trim() || '(message)');
  return `
        <div class="discussion-reply-context" title="${excerpt}">
          <span class="material-symbols-outlined">reply</span>
          <div class="discussion-reply-context-text">
            <p class="discussion-reply-context-author">${author}</p>
            <p class="discussion-reply-context-excerpt">${excerpt}</p>
          </div>
        </div>
      `;
}

function renderProjectMessageReactions(messageId, reactions) {
  const normalized = normalizeMessageReactions(reactions);
  const entries = Object.entries(normalized);
  if (entries.length === 0) return '';
  const currentUserId = String(currentUser?.userId || '').trim();
  return `
        <div class="discussion-reactions">
          ${entries.map(([emoji, userIds]) => {
        const count = Array.isArray(userIds) ? userIds.length : 0;
        const mine = Array.isArray(userIds) && userIds.includes(currentUserId);
        const userNames = resolveReactionUserNames(userIds);
        const usersFull = userNames.join(', ');
        return `
              <button
                type="button"
                class="discussion-reaction-chip ${mine ? 'is-mine' : ''}"
                onclick="toggleProjectMessageReaction(${jsArg(String(messageId || ''))}, ${jsArg(emoji)})"
                title="${count} reaction(s)"
                aria-label="${escapeHtml(`${emoji} ${count} reaction(s) - ${usersFull || 'aucun nom disponible'}`)}"
              >
                <span class="discussion-reaction-emoji" title="${escapeHtml(usersFull || `${count} reaction(s)`)}">${escapeHtml(emoji)}</span>
                <span class="discussion-reaction-count">${count}</span>
              </button>
            `;
      }).join('')}
        </div>
      `;
}

function resolveReactionUserName(userId) {
  const id = String(userId || '').trim();
  if (!id) return '';
  if (id === String(currentUser?.userId || '').trim()) {
    return String(currentUser?.name || fallbackDirectoryName(id));
  }
  const member = (currentProjectState?.members || []).find((row) => String(row?.userId || '').trim() === id);
  if (member?.displayName) return String(member.displayName);
  const fromMessages = (currentProjectState?.messages || []).find((row) => String(row?.author || '').trim() === id && String(row?.authorName || '').trim());
  if (fromMessages?.authorName) return String(fromMessages.authorName);
  const known = knownUsersCache.get(id);
  if (known?.name) return String(known.name);
  return fallbackDirectoryName(id);
}

function resolveReactionUserNames(userIds) {
  return Array.from(new Set(
    (Array.isArray(userIds) ? userIds : [])
      .map((id) => resolveReactionUserName(id))
      .map((name) => String(name || '').trim())
      .filter(Boolean)
  ));
}

function renderProjectReactionPicker(messageId, reactions, isOpen = false) {
  const id = escapeHtml(String(messageId || ''));
  const selectedEmoji = getUserReactionEmoji(reactions, currentUser?.userId);
  return `
        <div class="discussion-reaction-picker ${isOpen ? 'is-open' : ''}">
          ${MESSAGE_REACTION_EMOJIS.map((emoji) => `
            <button type="button" class="discussion-reaction-pick-btn ${selectedEmoji === emoji ? 'is-selected' : ''}" onclick="toggleProjectMessageReaction(${jsArg(id)}, ${jsArg(emoji)})" title="Réagir ${escapeHtml(emoji)}">${escapeHtml(emoji)}</button>
          `).join('')}
        </div>
      `;
}

function updateProjectReplyComposerUi() {
  const wrap = document.getElementById('project-message-reply-context');
  const text = document.getElementById('project-message-reply-context-text');
  if (!wrap || !text) return;
  if (!projectMessageReplyTarget) {
    wrap.classList.add('hidden');
    text.textContent = '';
    return;
  }
  const author = String(projectMessageReplyTarget.authorName || 'Message').trim() || 'Message';
  const excerpt = String(projectMessageReplyTarget.excerpt || '').trim() || '(message)';
  text.textContent = `${author} · ${excerpt}`;
  wrap.classList.remove('hidden');
}

function getProjectReplyPayload() {
  if (!projectMessageReplyTarget?.messageId) return null;
  return {
    messageId: String(projectMessageReplyTarget.messageId),
    authorName: String(projectMessageReplyTarget.authorName || '').trim(),
    excerpt: String(projectMessageReplyTarget.excerpt || '').trim()
  };
}

function renderMessages(messages) {
  const container = document.getElementById('messages-container');
  if (!container) return;

  const allMessages = nexusApi.applyPendingMessages(currentProjectId, messages || []);
  if (projectReactionPickerMessageId) {
    const stillExists = allMessages.some((msg) => String(msg?.messageId || '') === String(projectReactionPickerMessageId));
    if (!stillExists) projectReactionPickerMessageId = '';
  }
  updateProjectReplyComposerUi();
  // Les messages arrivent dans le désordre : chaque poste reçoit d'abord les siens.
  let filtered = [...allMessages].sort((a, b) => Number(a.timestamp || 0) - Number(b.timestamp || 0));
  if (messageFilters.query.trim()) {
    const q = messageFilters.query.trim().toLowerCase();
    filtered = filtered.filter(msg => [msg.content, msg.contentHtml, msg.authorName].some(v => String(v || '').toLowerCase().includes(q)));
  }
  if (messageFilters.onlyMine && currentUser?.userId) {
    filtered = filtered.filter(msg => msg.author === currentUser.userId);
  }

  if (filtered.length === 0) {
    const emptyLabel = allMessages.length === 0 ? 'Aucun message' : 'Aucun message ne correspond aux filtres';
    container.innerHTML = `<p class="text-gray-500 text-center py-8">${emptyLabel}</p>`;
    return;
  }

  // On ne revient en bas du fil que si la personne y était déjà.
  const scrollTop = container.scrollHeight - container.scrollTop - container.clientHeight < 40 ? null : container.scrollTop;
  container.innerHTML = filtered.map((msg, idx) => {
    const mine = msg.author === currentUser?.userId;
    const identity = resolveKnownUserIdentity(msg.author, msg.authorName || 'Utilisateur');
    const avatarHtml = `<span class="discussion-avatar" style="${
      safeAvatarInlineStyle(identity.avatarDataUrl, stringToColor(identity.userId || identity.name || String(idx)))
    }">${escapeHtml(getInitials(identity.name))}</span>`;
    const timeLabel = formatMessageDateTime(msg.timestamp);
    const contentRaw = String(msg.content || '');
    const contentHtml = sanitizeProjectDescriptionHtml(msg.contentHtml || '');
    const displayContent = msg.editedAt
      ? contentRaw.replace(/\n?\s*\(modifi(?:e|é)\)\s*$/i, '').trimEnd()
      : contentRaw;
    const replyContextHtml = renderMessageReplyContext(msg.replyTo);
    const reactionsHtml = renderProjectMessageReactions(msg.messageId, msg.reactions);
    const pickerOpen = String(projectReactionPickerMessageId || '') === String(msg.messageId || '');
    const replyBtn = `
          <button
            onclick="setProjectMessageReply(${jsArg(String(msg.messageId || ''))})"
            class="workspace-action-inline discussion-action-icon-btn"
            data-action-kind="manage"
            title="Répondre"
            aria-label="Répondre"
          >
            <span class="material-symbols-outlined" aria-hidden="true">reply</span>
          </button>
        `;
    const reactBtn = `
          <button
            onclick="toggleProjectReactionPicker(${jsArg(String(msg.messageId || ''))})"
            class="workspace-action-inline discussion-action-icon-btn discussion-react-trigger-btn"
            data-action-kind="default"
            title="Réagir"
            aria-label="Réagir"
          >
            <span class="taskmda-action-icon" aria-hidden="true">👍</span>
            <span class="taskmda-action-label">Réagir</span>
          </button>
        `;

    return `
          <div id="message-item-${msg.messageId}" class="discussion-message-row ${mine ? 'is-mine' : 'is-other'}">
            ${avatarHtml}
            <div class="discussion-message-wrap">
              <div class="discussion-message-meta">
                <span class="discussion-author">${escapeHtml(identity.name || 'Utilisateur')}</span>
                <span class="discussion-time">${timeLabel}</span>
                ${msg.editedAt ? '<span class="discussion-edited">(modifié)</span>' : ''}
              </div>
              <div class="discussion-bubble ${mine ? 'is-mine' : 'is-other'}">
                ${editingMessageId === msg.messageId ? `
                  <div class="space-y-2">
                    <textarea id="message-edit-input-${msg.messageId}" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">${escapeHtml(editingMessageDraft)}</textarea>
                    <div class="flex items-center gap-2 text-xs">
                      <button onclick="saveEditedMessage(${jsArg(msg.messageId)})" class="workspace-action-inline" data-action-kind="save">Enregistrer</button>
                      <button onclick="cancelEditMessage()" class="workspace-action-inline" data-action-kind="close">Annuler</button>
                    </div>
                  </div>
                ` : `
                  ${replyContextHtml}
                  <div class="markdown-content">${contentHtml || renderSafeMarkdown(displayContent)}</div>
                  ${renderMessageAttachments(msg.attachments)}
                  ${reactionsHtml}
                  ${renderProjectReactionPicker(msg.messageId, msg.reactions, pickerOpen)}
                  <div class="discussion-message-actions flex items-center gap-2 text-xs">
                    ${replyBtn}
                    ${reactBtn}
                    ${canEditProjectMessage(msg, currentProjectState) ? `<button onclick="startEditMessage(${jsArg(String(msg.messageId || ''))})" class="workspace-action-inline" data-action-kind="edit">Éditer</button>` : ''}
                    ${canDeleteProjectMessage(msg, currentProjectState) ? `<button onclick="deleteMessage(${jsArg(String(msg.messageId || ''))})" class="workspace-action-inline" data-action-kind="danger">Supprimer</button>` : ''}
                  </div>
                `}
              </div>
                </div>
              </div>
            </div>
          </div>
        `;
  }).join('');

  container.scrollTop = scrollTop ?? container.scrollHeight;
}

function setProjectTaskStatus(taskId, status) {
  return taskLifecycleDomainRuntime.setProjectTaskStatus(taskId, status);
}

async function deleteTask(taskId) {
  await taskLifecycleDomainRuntime?.deleteTask?.(taskId);
}

async function archiveTask(taskId) {
  await taskLifecycleDomainRuntime?.archiveTask?.(taskId);
}

async function removeAttachment(taskId, attachmentIndex) {
  await taskLifecycleDomainRuntime?.removeAttachment?.(taskId, attachmentIndex);
}

function setProjectMessageReply(messageId) {
  const id = String(messageId || '').trim();
  if (!id || !currentProjectState) return;
  const msg = (currentProjectState.messages || []).find((row) => String(row?.messageId || '') === id);
  if (!msg) return;
  projectMessageReplyTarget = {
    messageId: id,
    authorName: String(msg.authorName || fallbackDirectoryName(msg.author || '')),
    excerpt: getMessagePlainSnippet(msg)
  };
  updateProjectReplyComposerUi();
  document.getElementById('message-input')?.focus();
  ensureMessageRowActionsVisible('messages-container', `message-item-${id}`);
}

function clearProjectMessageReply() {
  projectMessageReplyTarget = null;
  updateProjectReplyComposerUi();
}

function toggleProjectReactionPicker(messageId) {
  const id = String(messageId || '').trim();
  if (!id) return;
  projectReactionPickerMessageId = (projectReactionPickerMessageId === id) ? '' : id;
  if (currentProjectState) {
    renderMessages(currentProjectState.messages || []);
    if (projectReactionPickerMessageId) {
      ensureMessageRowActionsVisible('messages-container', `message-item-${id}`);
    }
  }
}

async function toggleProjectMessageReaction(messageId, emoji) {
  const reacted = await nexusApi.messages.react({ projectId: currentProjectId, messageId }, emoji);
  if (!reacted.ok) return;
  projectReactionPickerMessageId = '';
  await refreshMessageViews(reacted);
}

function startEditMessage(messageId) {
  if (!currentProjectState) return;
  const msg = (currentProjectState.messages || []).find(m => m.messageId === messageId);
  if (!msg) return;
  if (!canEditProjectMessage(msg, currentProjectState)) {
    showToast('Action non autorisée');
    return;
  }
  editingMessageId = messageId;
  editingMessageDraft = msg.content || '';
  renderMessages(currentProjectState.messages || []);
  setTimeout(() => {
    const input = document.getElementById(`message-edit-input-${messageId}`);
    if (input) input.focus();
  }, 0);
}

function cancelEditMessage() {
  editingMessageId = null;
  editingMessageDraft = '';
  if (currentProjectState) {
    renderMessages(currentProjectState.messages || []);
  }
}

async function saveEditedMessage(messageId) {
  const content = applyProfanityFilterToText(document.getElementById(`message-edit-input-${messageId}`).value.trim());
  const saved = await nexusApi.messages.update({ projectId: currentProjectId, messageId }, content);
  if (!saved.ok) return;
  editingMessageId = null;
  editingMessageDraft = '';
  offerUndo('Message modifié', saved, refreshMessageViews);
  addNotification('Message', 'Un message a été modifié', saved.projectId, {
    targetType: 'message',
    targetId: messageId,
    targetView: 'chat',
    linkLabel: 'Ouvrir le message'
  });
  await refreshMessageViews(saved);
}

async function deleteMessage(messageId) {
  const removed = await nexusApi.messages.removeLater({ projectId: currentProjectId, messageId });
  if (!removed.ok) return;
  if (editingMessageId === messageId) {
    editingMessageId = null;
    editingMessageDraft = '';
  }
  if (String(projectMessageReplyTarget?.messageId || '') === String(messageId || '')) {
    clearProjectMessageReply();
  }
  const commit = async () => {
    if (!(await removed.commit()).ok) return;
    addNotification('Message', 'Un message a été supprimé', removed.projectId, {
      targetView: 'chat',
      linkLabel: 'Ouvrir la discussion'
    });
    await refreshMessageViews(removed);
  };
  offerUndo('Message supprimé', { ...removed, commit }, refreshMessageViews);
}

async function deleteProjectConversation() {
  if (!currentProjectId) return;
  const state = await getProjectState(currentProjectId);
  if (!state?.project) return;
  const allMessages = Array.isArray(state.messages) ? state.messages : [];
  if (allMessages.length === 0) {
    showToast('Aucun message à supprimer');
    return;
  }
  const targets = allMessages.filter((msg) => canDeleteProjectMessage(msg, state));
  if (targets.length === 0) {
    showToast('Action non autorisée');
    return;
  }
  const noun = targets.length > 1 ? 'messages' : 'message';
  if (!await window.TaskMDAUI.askDelete(`Supprimer ${targets.length} ${noun} de cette conversation ?`)) return;
  await runWithLoading(async () => {
    for (const msg of targets) await nexusApi.messages.remove({ projectId: currentProjectId, messageId: msg.messageId });
  });
  if (editingMessageId) {
    editingMessageId = null;
    editingMessageDraft = '';
  }
  clearProjectMessageReply();
  projectReactionPickerMessageId = '';
  if (targets.length < allMessages.length) {
    showToast(`${targets.length} message(s) supprimé(s) (droits limités)`);
  } else {
    showToast('Conversation supprimée');
  }
  await showProjectDetail(currentProjectId);
}

let taskTitleContextMenuEl = null;

function hideTaskTitleContextMenu() {
  if (!taskTitleContextMenuEl) return;
  taskTitleContextMenuEl.classList.add('hidden');
  taskTitleContextMenuEl.removeAttribute('data-selected-text');
}

function getSelectedTextFromTaskTitleInput() {
  const input = document.getElementById('task-sheet-title');
  const start = Number.isFinite(input.selectionStart) ? Number(input.selectionStart) : 0;
  const end = Number.isFinite(input.selectionEnd) ? Number(input.selectionEnd) : 0;
  if (end <= start) return '';
  return String(input.value || '').slice(start, end).trim();
}

function appendTextToTaskDescriptionEditor(textValue) {
  const text = String(textValue || '').trim();
  if (!text) return false;
  const quill = projectDescriptionQuillEditors.get('task-description-editor');
  if (quill) {
    const currentPlain = String(quill.getText() || '').trim();
    const insertAt = Math.max(0, quill.getLength() - 1);
    const prefix = currentPlain ? '\n' : '';
    quill.insertText(insertAt, `${prefix}${text}`, 'user');
    quill.setSelection(insertAt + prefix.length + text.length, 0, 'user');
    return true;
  }
  const editor = document.getElementById('task-description-editor');
  if (editor) {
    const existing = String(editor.textContent || '').trim();
    const separator = existing ? '\n' : '';
    editor.textContent = `${existing}${separator}${text}`;
    return true;
  }
  const fallback = document.getElementById('task-description');
  if (fallback instanceof HTMLTextAreaElement) {
    const existing = String(fallback.value || '').trim();
    const separator = existing ? '\n' : '';
    fallback.value = `${existing}${separator}${text}`;
    return true;
  }
  return false;
}

function ensureTaskTitleContextMenu() {
  if (taskTitleContextMenuEl) return taskTitleContextMenuEl;
  const menu = document.createElement('div');
  menu.id = 'task-title-context-menu';
  menu.className = 'task-title-context-menu hidden';
  menu.innerHTML = `
        <button type="button" data-task-title-action="copy-clipboard">Copier le texte</button>
        <button type="button" data-task-title-action="copy-description">Copier dans la description</button>
      `;
  document.body.appendChild(menu);
  menu.addEventListener('click', async (event) => {
    const btn = event.target instanceof Element ? event.target.closest('button[data-task-title-action]') : null;
    if (!(btn instanceof HTMLButtonElement)) return;
    const action = String(btn.getAttribute('data-task-title-action') || '').trim();
    const selectedText = String(menu.getAttribute('data-selected-text') || '').trim();
    if (!selectedText) {
      hideTaskTitleContextMenu();
      return;
    }
    if (action === 'copy-clipboard') {
      const ok = await copyTextToClipboard(selectedText);
      showToast(ok ? 'Texte copié dans le presse-papiers' : 'Copie impossible');
    } else if (action === 'copy-description') {
      const inserted = await taskSheetRuntime.appendText(selectedText);
      showToast(inserted ? 'Texte ajouté à la description' : 'Description indisponible');
    }
    hideTaskTitleContextMenu();
  });
  taskTitleContextMenuEl = menu;
  return menu;
}

function openMessageImagePreview(src, altText = '') {
  void itemsRuntime.openFile({ name: altText || 'Image', type: src.match(/^data:([^;,]+)/)?.[1] || 'image/png', data: src });
}

function insertHtmlAtCursor(editable, html) {
  if (!editable || !editable.isContentEditable) return;
  editable.focus();
  const selection = window.getSelection();
  if (!selection) return;
  let range = null;
  if (selection.rangeCount > 0) {
    range = selection.getRangeAt(0);
  } else {
    range = document.createRange();
    range.selectNodeContents(editable);
    range.collapse(false);
  }
  range.deleteContents();
  const template = document.createElement('template');
  template.innerHTML = String(html || '');
  const fragment = template.content;
  const last = fragment.lastChild;
  range.insertNode(fragment);
  if (last) {
    range.setStartAfter(last);
    range.setEndAfter(last);
    selection.removeAllRanges();
    selection.addRange(range);
  }
  editable.dispatchEvent(new Event('input', { bubbles: true }));
}

// Project editor / Quill module moved to taskmda-editor.js
function renderEmojiPicker() {
  const panel = document.getElementById('emoji-picker-panel');
  if (!panel || panel.dataset.ready === '1') return;
  panel.innerHTML = extendedEmojiPalette
    .map((emoji) => `<button type="button" class="emoji-picker-btn" data-emoji="${emoji}" aria-label="Insérer ${emoji}">${emoji}</button>`)
    .join('');
  panel.dataset.ready = '1';
}

function toggleEmojiPicker(forceOpen) {
  const panel = document.getElementById('emoji-picker-panel');
  const toggle = document.getElementById('btn-toggle-emoji-picker');
  if (!panel) return;
  const nextOpen = typeof forceOpen === 'boolean' ? forceOpen : !emojiPickerOpen;
  emojiPickerOpen = nextOpen;
  panel.classList.toggle('hidden', !nextOpen);
  if (toggle) {
    toggle.classList.toggle('bg-primary', nextOpen);
    toggle.classList.toggle('text-white', nextOpen);
    toggle.classList.toggle('bg-slate-100', !nextOpen);
    toggle.classList.toggle('text-slate-700', !nextOpen);
  }
  if (nextOpen) {
    renderEmojiPicker();
    const discussionMain = panel.closest('.discussion-main');
    if (discussionMain) {
      setTimeout(() => {
        discussionMain.scrollTop = discussionMain.scrollHeight;
      }, 50);
    }
  }
}

function toggleProjectMessageFilesPanel(forceOpen) {
  const panel = document.getElementById('message-files-panel');
  const toggle = document.getElementById('btn-toggle-message-files');
  if (!panel) return;
  const nextOpen = typeof forceOpen === 'boolean' ? forceOpen : !projectMessageFilesPanelOpen;
  projectMessageFilesPanelOpen = nextOpen;
  panel.classList.toggle('hidden', !nextOpen);
  if (toggle) {
    toggle.classList.toggle('bg-primary', nextOpen);
    toggle.classList.toggle('text-white', nextOpen);
    toggle.classList.toggle('bg-slate-100', !nextOpen);
    toggle.classList.toggle('text-slate-700', !nextOpen);
  }
  if (nextOpen) {
    const discussionMain = panel.closest('.discussion-main');
    if (discussionMain) {
      setTimeout(() => {
        discussionMain.scrollTop = discussionMain.scrollHeight;
      }, 50);
    }
  }
}

async function sendMessage() {
  if (!currentProjectId) return;
  const state = await getProjectState(currentProjectId);
  if (!state?.project || !canSendProjectMessage(state)) {
    showToast('Action non autorisée');
    return;
  }

  const input = document.getElementById('message-input');
  const filesInput = document.getElementById('message-files');
  const filesList = document.getElementById('message-files-list');
  const content = applyProfanityFilterToText(getDiscussionInputPlainText(input));
  const contentHtml = getDiscussionInputHtml(input);
  const replyTo = getProjectReplyPayload();
  let attachments = [];

  try {
    attachments = await runWithLoading(async () => readMessageFiles());
  } catch (error) {
    showToast(`❌ ${error.message}`);
    return;
  }

  if (!content && !contentHtml && attachments.length === 0) return;

  const sent = await nexusApi.messages.send({ content, contentHtml, attachments, replyTo }, { projectId: currentProjectId });
  if (!sent.ok) return;
  addNotification('Message', attachments.length > 0 ? 'Message envoyé avec pièces jointes' : 'Nouveau message envoyé', currentProjectId, {
    targetType: 'message',
    targetId: sent.message.messageId,
    targetView: 'chat',
    linkLabel: 'Ouvrir le message'
  });

  clearDiscussionInput(input);
  toggleEmojiPicker(false);
  toggleProjectMessageFilesPanel(false);
  if (filesInput) filesInput.value = '';
  if (filesList) filesList.textContent = 'Aucun fichier sélectionné';
  clearProjectMessageReply();
  await refreshMessageViews(sent);
  const container = document.getElementById('messages-container');
  container.scrollTop = container.scrollHeight;
}
