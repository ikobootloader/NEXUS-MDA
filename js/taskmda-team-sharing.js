/**
 * Échanges d'équipe : file d'envoi, mot de passe d'équipe, signatures, droits, invitations et fichier de l'administrateur.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

let sharedFolderHandle = null;
let projectFolders = new Map();
let isPolling = false;
let pollInterval = null;
let knownEventIds = new Set();
// Projet -> fichiers du dossier partagé qu'aucune clé de ce poste n'ouvre.
const unreadableEventFiles = new Map();
// Projet -> fichiers mis de côté : signature absente, inconnue ou fausse.
const heldEventFiles = new Map();
const projectKeysToRenew = new Set();
// Projets dont la clé reste à contrôler (phrase secrète d'avant janvier 2027), et projets dont des fichiers gardent une ancienne clé.
const projectKeysToCheck = new Set();
const projectsToReseal = new Set();
const loggedLegacySharedKeyProjectIds = new Set();
const loggedInaccessibleSharedProjectIds = new Set();
const localSharedKeyProjectIds = new Set();
const creatorIdentityBackfillProjects = new Set();
// Dossier auquel ce poste est relié, même momentanément injoignable ; effacé par une déconnexion volontaire.
const SHARED_FOLDER_NAME_KEY = 'taskmda_shared_folder_name';

function getSharedFolderName() {
  return sharedFolderHandle ? String(sharedFolderHandle.name || '') : localStorage.getItem(SHARED_FOLDER_NAME_KEY);
}

const sharedOutbox = window.TaskMDAOutbox.createModule({
  getFolderName: getSharedFolderName,
  isConnected: () => !!sharedFolderHandle,
  read: () => getAllDecrypted('sharedOutbox', 'key'),
  readOne: (key) => getDecrypted('sharedOutbox', key, 'key'),
  write: (item) => putEncrypted('sharedOutbox', item, 'key'),
  remove: (key) => deleteFromStore('sharedOutbox', key),
  send: {
    project: async ({ projectId, payload }) => {
      if (!projectFolders.has(projectId)) await registerProject(projectId);
      const written = await writeEventToSharedFolderNow(projectId, payload);
      if (written && payload.type === EventTypes.CREATE_PROJECT) rememberSharedProject(projectId);
      return written;
    },
    // La version actuelle du message, qui a pu recevoir entre-temps la réaction d'un collègue.
    message: async ({ payload }) => {
      const { state } = await teamExchange.getKey().catch(() => ({}));
      if (!state) return false; // dossier injoignable : on ne sait pas si l'équipe a un mot de passe
      const message = await signatures.signMessage(normalizeSharedMessage(await getDecrypted('globalMessages', payload.messageId, 'messageId') || payload));
      const { messageId, createdAt } = message;
      return teamExchange.write('messages', state === 'ready' && isPrivateMessage(message)
        ? { messageId, createdAt, ...await invitations.sealFor(message, getMessageParticipantIds(message)) }
        : message);
    },
    post: ({ payload }) => teamExchange.write('feed', payload),
    workflow: ({ payload }) => teamExchange.write('workflow', payload),
    item: ({ payload }) => sharedItems.send(payload)
  },
  onChange: showSharedOutboxState
});
let sharedOutboxAlerted = false;

function showSharedOutboxState(status) {
  updateBackgroundSyncStatus(status);
  if (status.state === 'idle') sharedOutboxAlerted = false;
  if (status.sentLate) showToast(`${status.sentLate} modification${status.sentLate > 1 ? 's' : ''} en attente partagée${status.sentLate > 1 ? 's' : ''}`);
  if (!status.late || sharedOutboxAlerted) return;
  sharedOutboxAlerted = true;
  addNotification('Partage en attente', teamExchange.getState() === 'none'
    ? 'Ce que vous destinez à toute l’équipe attend un mot de passe d’équipe (Réglages › Dossier partagé). D’ici là, rien ne quitte ce poste.'
    : 'Des modifications n’ont pas pu être écrites dans le dossier partagé. Elles restent sur ce poste et partiront automatiquement dès qu’il répondra.', null, {
    actorName: 'Système',
    allowSelf: true,
    dedupeKey: 'shared-outbox-waiting'
  });
}

// Échanges hors projet du dossier partagé, chiffrés si l'équipe a choisi un mot de passe.
const TEAM_KEY_PREFIX = 'team-key:';
// Dossier pour lequel la protection a déjà été suggérée à l'administrateur : une seule fois par dossier.
const TEAM_PASSWORD_SUGGESTED_KEY = 'taskmda_team_password_suggested';
const teamExchange = window.TaskMDATeamExchange.createModule({
  getRoot: () => sharedFolderHandle,
  getFolderName: getSharedFolderName,
  crypto: window.TaskMDACrypto,
  uuid: uuidv4,
  readKey: (folder) => getDecrypted('appSettings', TEAM_KEY_PREFIX + folder, 'key'),
  findKey: async (keyId) => (await getAllDecrypted('appSettings', 'key')).find((row) => String(row.key).startsWith(TEAM_KEY_PREFIX) && row.keyId === keyId),
  saveKey: (record) => putEncrypted('appSettings', { ...record, key: TEAM_KEY_PREFIX + record.folder }, 'key'),
  isUnsafe: isUnsafeSharedRecord,
  sign: (name, payload) => (name === 'messages' ? null : signatures.sign(name, payload)),
  verify: verifyTeamItem,
  channels: {
    messages: {
      type: 'taskmda_global_message',
      idOf: (message) => message.messageId,
      resend: async ({ messageId, fromUserId }) => {
        const mine = isMyUserId(fromUserId) && await getDecrypted('globalMessages', messageId, 'messageId');
        if (mine) await shareGlobalMessage(mine);
        return !!mine;
      }
    },
    feed: {
      type: 'taskmda_global_post',
      idOf: (post) => post.postId,
      resend: async ({ postId, authorUserId }) => {
        const mine = isMyUserId(authorUserId) && await getDecrypted('globalPosts', postId, 'postId');
        if (mine) await shareGlobalFeedPost(mine);
        return !!mine;
      }
    },
    workflow: {
      type: 'taskmda_workflow_change',
      idOf: (change) => change.changeId,
      immutable: true,
      resend: async (change) => {
        const storeName = resolveSharedWorkflowStore(String(change.entityType || ''), change.entityId);
        if (!storeName || !isMyUserId(change.byUserId)) return false;
        const entity = await getDecrypted(storeName, change.entityId, WORKFLOW_SHARED_ID_FIELDS[storeName] || 'id');
        // Une suppression n'est renvoyée que si l'élément est bien absent de ce poste.
        if ((change.action === 'delete') === !!entity) return false;
        await shareWorkflowChange({ ...change, entity: entity || null, byUserId: currentUser.userId });
        return true;
      }
    },
    items: { type: 'taskmda_shared_item', idOf: window.TaskMDASharedItems.idOf, sealedOnly: true },
    people: { type: 'taskmda_person', idOf: (person) => person.userId, sealedOnly: true },
    invitations: { type: 'taskmda_invitation', idOf: window.TaskMDAInvitations.idOf, sealedOnly: true }
  },
  onStateChange: showTeamPasswordState,
  onPlainIgnored: () => addNotification('Échanges non protégés', 'Des éléments non chiffrés ont été trouvés dans le dossier partagé et écartés. L’application d’un collègue n’est sans doute pas à jour.', null, {
    actorName: 'Système',
    allowSelf: true,
    dedupeKey: 'team-plain-ignored'
  })
});

const signatures = window.TaskMDASignatures.createModule({
  crypto: window.TaskMDACrypto,
  getUserId: () => currentUser.userId,
  getMyKeys: () => invitations.getSigningKeys(),
  findSigner: (userId) => invitations.getSigner(userId),
  learnSigner: (userId, key, since) => invitations.learnSignKeys({ [userId]: key }, since),
  isManager: (userId) => [appBranding?.adminUserId, appBranding?.superAdminUserId].includes(userId),
  onHeld: reportHeldChange
});

/** Qui dit avoir écrit cet élément (`author`), à qui il appartient (`owner`), et depuis quand il est ainsi (`time`). */
const TEAM_ITEM_AUTHORS = {
  // L'annonce d'une tâche ou d'une note se retire avec elle, quelle que soit la personne qui la supprime.
  feed: (post) => ({ owner: post.authorUserId, time: getPostVersion(post), isOpen: !!post.deletedAt && (!!post.isAuto || isNotePost(post)) }),
  workflow: ({ byUserId, createdAt }) => ({ author: byUserId, time: createdAt }),
  items: ({ kind, version, byUserId, record }) => ({ author: byUserId, owner: record?.createdBy, time: version, isOpen: kind === 'activity' }),
  // Sans signature, la fiche d'une personne qui signe d'habitude n'est jamais valable : elle porte ses clés.
  people: ({ userId }) => ({ author: userId, time: Infinity }),
  invitations: ({ fromUserId, toUserId, status, createdAt, answeredAt }) => ({
    author: ['sent', 'withdrawn'].includes(status) ? fromUserId : toUserId, time: answeredAt || createdAt
  })
};

/** Élément reçu, ou `null` s'il est mis de côté. */
async function verifyTeamItem(name, payload, signature) {
  if (name !== 'messages') return await signatures.check({ context: name, content: payload, signature, ...TEAM_ITEM_AUTHORS[name](payload) }) ? payload : null;
  const known = await getDecrypted('globalMessages', payload.messageId, 'messageId');
  // Jusqu'en décembre 2026, chaque poste gardait aussi les messages privés des autres.
  if (known && !isMyMessage(known)) await deleteFromStore('globalMessages', known.messageId);
  const content = payload.sealed ? await invitations.openSealed(payload) : payload;
  if (!content || content.messageId !== payload.messageId) return null;
  const message = normalizeSharedMessage(content);
  if (!message.messageId || !message.fromUserId || !message.toUserId || !message.conversationId || !isMyMessage(message)) return null;
  const checked = await signatures.checkMessage(message, known && normalizeSharedMessage(known));
  const isExposed = !payload.sealed && isPrivateMessage(message) && teamExchange.getState() === 'ready';
  if (checked && (isExposed || await signatures.isMineUnsigned(message))) await shareGlobalMessage(checked);
  return checked;
}

const reportedHolds = new Set();

/** Changement mis de côté : signalé une fois. */
function reportHeldChange({ userId, reason, key = '', by }) {
  const dedupeKey = `held:${userId}:${reason}:${key || by || ''}`;
  if (reportedHolds.has(dedupeKey) || notifications.some((item) => item.dedupeKey === dedupeKey)) return;
  reportedHolds.add(dedupeKey);
  const { name } = resolveKnownUserIdentity(userId);
  const isMe = isMyUserId(userId);
  const changes = `Des changements ${isMe ? 'en votre nom' : `au nom de ${name}`}`;
  const advice = isMe ? 'acceptez-les seulement s’ils viennent de vous.' : 'vérifiez auprès de cette personne avant d’accepter.';
  const body = {
    key: `${changes} portent une signature que ce poste ne connaît pas. Cela arrive après une réinstallation ou avec un second ordinateur : ${advice}`,
    unsigned: `${changes} ne sont pas signés. L’application n’est peut-être pas à jour sur un autre ordinateur : ${advice}`,
    altered: `${changes} ont été modifiés dans le dossier partagé, sans passer par l’application.`,
    other: `${changes} ont été écrits par ${by ? resolveKnownUserIdentity(by).name : 'une autre personne'}.`
  }[reason];
  const canAccept = reason === 'key' || reason === 'unsigned';
  addNotification('Changements mis de côté', `${body}${canAccept ? '' : ' Ils sont ignorés sur ce poste.'}`, null, {
    actorName: 'Système', allowSelf: true, dedupeKey,
    ...(canAccept && { actionType: 'accept-signer', actionLabel: 'Accepter', actionPayload: { userId, name, key } })
  });
}

/** Fait de bonne foi avant d'apprendre un retrait, un changement de rôle ou un archivage. */
async function reportMyRefusedChanges(projectId, events) {
  const { project } = await getProjectState(projectId, { ignoreAccessCheck: true });
  const [subject, end] = events.length > 1 ? [`${events.length} de vos changements`, 'n’ont pas été retenus'] : ['Un de vos changements', 'n’a pas été retenu'];
  addNotification('Changement non retenu', `${subject} dans « ${project.name} » ${end} : vos droits ou l’état du projet avaient changé entre-temps.`, projectId, {
    actorName: 'Système', allowSelf: true, dedupeKey: `refused:${events.at(-1).eventId}`
  });
}

/** Ce qui était mis de côté est à relire, au prochain passage. */
function releaseHeldChanges() {
  reportedHolds.clear();
  heldEventFiles.clear();
  teamExchange.releaseHeld();
}

/** Reconnaît une nouvelle clé. Un responsable de l'application le fait pour toute l'équipe. */
async function acceptSignKey(userId, key) {
  await invitations.learnSignKeys({ [userId]: key });
  signatures.settle(userId);
  if (sharedFolderHandle && isAppAdmin() && await adminFile.canSign()) {
    await adminFile.write(appBranding, { confirmed: { [userId]: (await invitations.getSigner(userId)).keys } });
  }
  releaseHeldChanges();
}

/** Avant une invitation ou un rôle : une nouvelle clé de cette personne attend-elle un accord ? `false` s'il est refusé. */
async function settlePendingKey(userId, ask) {
  const key = signatures.getPendingKey(userId);
  if (!key) return true;
  if (!await ask(resolveKnownUserIdentity(userId).name)) return false;
  await acceptSignKey(userId, key);
  return true;
}

const confirmInvitedKey = (name) => window.TaskMDAUI.askConfirm(
  `Inviter ${name} malgré le changement de sa clé ?\n\nCela arrive après une réinstallation. Vérifiez auprès de cette personne avant de lui donner accès au projet.`,
  { confirmLabel: 'Inviter', cancelLabel: 'Ne pas inviter' }
);

/** `null` si la personne renonce. */
async function acceptSigner({ userId, name, key }) {
  if (!await window.TaskMDAUI.askConfirm(
    `Accepter les changements faits au nom de ${name} ?\n\nVérifiez d’abord qu’ils viennent bien de cette personne.${key && isAppAdmin() ? ' Votre accord vaudra pour toute l’équipe.' : ''}`,
    { confirmLabel: 'Accepter' }
  )) return null;
  if (key) await acceptSignKey(userId, key);
  else {
    signatures.acceptUnsigned(userId);
    await invitations.acceptUnsigned(userId);
    releaseHeldChanges();
  }
  return true;
}

const sharedItems = window.TaskMDASharedItems.createModule({
  exchange: teamExchange,
  read: getDecrypted,
  readAll: getAllDecrypted,
  write: (...args) => putEncrypted(...args),
  remove: deleteFromStore,
  hasFolder: () => getSharedFolderName() !== null,
  queue: (id, item) => sharedOutbox.add('item', id, item),
  listQueued: async () => (await sharedOutbox.list()).filter(({ kind }) => kind === 'item').map(({ payload }) => payload),
  getAuthor: getItemAuthor,
  // Le registre RGPD est tenu par toute l'équipe ; le reste appartient à son auteur.
  canManage: (record, kind) => kind === 'activity' || canManageStandaloneItem(record),
  clean: (kind, record) => {
    if (kind === 'activity') return window.TaskMDARgpd.normalize(record);
    if (kind === 'proposal' || kind === 'answer') return window.TaskMDAProposals.clean(kind, record);
    return kind === 'note' ? { ...record, contentHtml: sanitizeRichTextHtmlPreserve(record.contentHtml || '') } : record;
  },
  onRemoved: async (kind, record, byUserId) => {
    if (kind === 'activity') await logRgpd('delete', record, byUserId);
    if (kind === 'proposal') await sharedItems.remove('answer', `${record.id}-${currentUser.userId}`);
  },
  onReceived: (received) => {
    refreshAfterOtherTabChange();
    void refreshHome();
    const proposals = received.filter(({ kind }) => kind === 'proposal' || kind === 'answer');
    if (proposals.length) void proposalsRuntime.announce(proposals);
  }
});

function getItemAuthor() {
  return { createdBy: String(currentUser?.userId || ''), createdByName: String(currentUser?.name || '') };
}

/** Événement ou document hors projet : son auteur et l'administrateur. Sans auteur, il date d'avant le partage : il est à ce poste. */
function canManageStandaloneItem(record) {
  return !record.createdBy || isMyUserId(record.createdBy) || isAppAdmin();
}

async function syncTeamExchanges() {
  await teamExchange.refresh();
  await readTeamSigners();
  await sharedItems.sync().catch((error) => console.warn('Shared items sync failed, retried while polling:', error));
  await syncGlobalMessagesFromSharedFolder();
  await syncGlobalFeedFromSharedFolder();
  await syncWorkflowFromSharedFolder();
  await syncInvitations();
  if (adminFile.mustConfirm()) await loadAppBrandingConfig();
}

const RIGHTS_RECORD_KEY = 'rights-watch';
const rights = window.TaskMDARights.createModule({
  isSuperAdmin: (userId, time) => !!appBranding?.superAdmins?.some((item) => item.userId === userId && item.from <= time && (!item.to || time <= item.to)),
  readRole: (member) => normalizeProjectRole(readMemberRole(member).role),
  getAssigneeIds: (task, state) => getTaskAssigneeEntries(task, state).map((entry) => entry.userId),
  isDone: (task) => normalizeTaskStatusValue(task.status) === 'termine',
  read: async () => (await getDecrypted('appSettings', RIGHTS_RECORD_KEY, 'key'))?.items || [],
  write: (items) => putEncrypted('appSettings', { key: RIGHTS_RECORD_KEY, items }, 'key')
});

const INVITATION_RECORD_KEY = 'invitation-keys';
// À augmenter quand un changement du partage oblige tous les postes à se mettre à jour. 2 : clé de projet remplaçable. 4 : messages privés. 5 : changements au-delà des droits refusés.
const SHARING_VERSION = 5;
const invitations = window.TaskMDAInvitations.createModule({
  exchange: teamExchange,
  crypto: window.TaskMDACrypto,
  version: SHARING_VERSION,
  onNewerVersion: (version) => addNotification(
    'Mise à jour',
    'Vos collègues utilisent une version plus récente de l’application. Mettez ce poste à jour pour continuer à tout recevoir.',
    null,
    { actorName: 'Système', allowSelf: true, dedupeKey: `sharing-version:${version}` }
  ),
  readRecord: () => getDecrypted('appSettings', INVITATION_RECORD_KEY, 'key'),
  saveRecord: (record) => putEncrypted('appSettings', { ...record, key: INVITATION_RECORD_KEY }, 'key'),
  getUser: () => currentUser,
  isMe: isMyUserId,
  normalizeName: normalizeSearch,
  readProjectKeys: async (projectId) => {
    const row = await getDecrypted('sharedKeys', projectId, 'projectId');
    const state = await getProjectState(projectId, { ignoreAccessCheck: true });
    return row?.sharedKey ? { sharedKey: row.sharedKey, previousKeys: row.previousKeys || [], creatorId: state?.project?.createdBy || null } : null;
  },
  joinProject: (projectId, { sharedKey, previousKeys, creatorId }) => attachSharedProjectKey(projectId, sharedKey, { previousKeys, creatorId }),
  adoptKeys: adoptProjectKey,
  canReplaceKey: async (projectId, userId) => {
    const state = await getProjectState(projectId, { ignoreAccessCheck: true });
    return isMyUserId(userId) || (!!state?.project && ['owner', 'manager'].includes(rights.getRole(state, { author: userId, timestamp: Date.now() })));
  },
  canOpen: async (projectId) => !!await getProjectState(projectId),
  listUnreadableProjects: () => [...unreadableEventFiles].map(([projectId, files]) => ({ projectId, count: files.size })),
  listManagedProjects: async () => (await getAllProjectStates())
    .filter((state) => normalizeSharingMode(state.project.sharingMode, 'private') === 'shared' && isProjectManagerOrOwner(state))
    .map((state) => ({
      projectId: state.project.projectId,
      projectName: state.project.name,
      members: (state.members || [])
        .filter((member) => member.userId !== currentUser.userId)
        .map((member) => ({
          userId: member.userId,
          roleLabel: member.roleLabel || getProjectRoleLabel(member.role),
          canInvite: canManageProjectMember(member, null, state)
        }))
    })),
  confirmNewKey: confirmInvitedKey,
  hasPendingKey: (userId) => !!signatures.getPendingKey(userId),
  settlePendingKey: (userId) => settlePendingKey(userId, confirmInvitedKey),
  onPerson: async ({ userId, name }, isNew) => {
    await rememberPeople([{ userId, name }]);
    if (!isNew) return;
    // Mes messages privés avec cette personne partent de nouveau : elle peut maintenant les ouvrir.
    for (const message of await getAllDecrypted('globalMessages', 'messageId')) {
      if (isPrivateMessage(message) && getMessageParticipantIds(message).includes(userId)) await shareGlobalMessage(message);
    }
  },
  onProposal: ({ id, fromUserId, fromName, projectName }) => addNotification('Invitation', `${fromName} vous invite dans « ${projectName} »`, null, {
    actorUserId: fromUserId, actorName: fromName, targetView: 'dashboard', dedupeKey: `invitation:${id}`
  }),
  onAnswer: ({ projectId, projectName, name, status }) => addNotification(
    'Invitation',
    status === 'accepted' ? `${name} a rejoint « ${projectName} »` : `${name} a décliné l’invitation dans « ${projectName} »`,
    projectId,
    { actorName: name, allowSelf: true }
  ),
  onKeyRequested: async (projectId) => addNotification(
    'Projet partagé',
    `La clé de « ${(await getProjectState(projectId, { ignoreAccessCheck: true })).project.name} » a changé. Elle a été demandée aux responsables du projet : les nouveautés s’afficheront à leur prochaine connexion.`,
    projectId,
    { actorName: 'Système', allowSelf: true, dedupeKey: `key-requested:${projectId}` }
  ),
  onKeyRequest: ({ projectId, projectName, userId, name }) => addNotification(
    'Projet partagé',
    `${name} demande la clé de « ${projectName} ». Pour l’envoyer, ajoutez cette personne aux membres du projet.`,
    projectId,
    { actorUserId: userId, actorName: name, dedupeKey: `key-request:${projectId}:${userId}` }
  ),
  onChange: () => {
    renderReceivedInvitations();
    if (currentProjectId) void refreshMemberViews({ projectId: currentProjectId });
  }
});

const ADMIN_TRUST_PREFIX = 'admin-trust:';
const adminFile = window.TaskMDAAdminFile.createModule({
  getRoot: () => sharedFolderHandle,
  crypto: window.TaskMDACrypto,
  isUnsafe: isUnsafeSharedRecord,
  getUserId: () => currentUser.userId,
  getMyKeys: invitations.getSigningKeys,
  findKey: async (userId) => (await invitations.getSigner(userId))?.keys[0] || null,
  readTrust: () => getDecrypted('appSettings', ADMIN_TRUST_PREFIX + getSharedFolderName(), 'key'),
  saveTrust: async (trust) => {
    await putEncrypted('appSettings', { ...trust, key: ADMIN_TRUST_PREFIX + getSharedFolderName() }, 'key');
    await invitations.learnSignKeys(trust.file.confirmed || {});
    await invitations.learnSignKeys(trust.signers);
  }
});

/** Réglages communs du dossier : appliqués s'ils viennent de l'administrateur, sinon laissés de côté et signalés. */
async function syncAdminFile() {
  const local = appBranding;
  const found = await adminFile.read({ local, isNew: local.updatedAt <= 1 });
  if (found.status === 'altered' || found.status === 'unknown') return reportAdminFile(found);
  if (found.payload) appBranding = normalizeAppBrandingConfig(found.payload);
  const isManager = isAppAdmin();
  // Changement fait hors connexion : il reste à envoyer.
  const keepsLocal = local.updatedAt > appBranding.updatedAt && (found.status === 'plain' || isManager);
  if (keepsLocal) appBranding = local;
  await saveAppBrandingConfig(appBranding, { sync: false });
  if (isManager && (keepsLocal || await adminFile.mustSign())) await adminFile.write(appBranding, { isFirst: found.status === 'absent' });
  else if (found.status === 'absent') await adminFile.writeUnsigned(appBranding);
}

function reportAdminFile({ status, by, isRestored, id }) {
  const { name } = resolveKnownUserIdentity(by, 'Une personne inconnue');
  const outcome = isRestored ? 'Vos réglages ont été remis en place.' : 'Ce poste garde les réglages précédents.';
  const isPending = status === 'unknown' && !isRestored;
  let body = `Le fichier qui désigne l’administrateur a été modifié sans son accord. ${outcome}`;
  if (status === 'unknown') body = `${name} a pris l’administration de l’équipe, mais ce poste ne reconnaît pas sa signature. ${outcome}`;
  if (isPending) body += ' Cela arrive aussi après une réinstallation : vérifiez auprès de cette personne avant d’accepter.';
  addNotification('Sécurité', body, null, {
    actorName: 'Système', allowSelf: true, targetView: 'settings', dedupeKey: `admin-file:${id}`,
    ...(isPending && { actionType: 'accept-admin', actionLabel: 'Accepter', actionPayload: { id, name } })
  });
}

/** `null` si la personne renonce, `false` si le fichier a changé entre-temps. */
async function acceptAdmin({ id, name }) {
  if (!sharedFolderHandle) {
    showToast('Reliez d’abord le dossier partagé');
    return null;
  }
  if (!await window.TaskMDAUI.askConfirm(
    `Accepter ${name} comme responsable de l’application ?\n\nCette personne pourra modifier les réglages de l’équipe. Vérifiez d’abord auprès d’elle.`,
    { confirmLabel: 'Accepter' }
  )) return null;
  const accepted = await adminFile.acceptUnknown(id);
  if (!accepted) return false;
  await saveAppBrandingConfig(accepted.payload, { sync: false });
  releaseHeldChanges();
  return true;
}

/** Clés des collègues, à connaître avant de lire leurs changements. */
async function readTeamSigners() {
  await invitations.readPeople().catch((error) => console.warn('Team signers unavailable, retried while polling:', error));
}

async function syncInvitations() {
  try {
    await invitations.sync();
    await retireFormerPassphraseKeys();
    await renewProjectKeys();
    void resealProjects();
  } catch (error) {
    console.warn('Invitations sync failed:', error);
  }
}

/** Invitations reçues : visibles sur tous les écrans jusqu'à la réponse. */
function renderReceivedInvitations() {
  const container = document.getElementById('project-invitations');
  const received = invitations.list();
  container.classList.toggle('hidden', !received.length);
  container.innerHTML = received.map(({ id, fromName, projectName, roleLabel }) => `
        <div class="project-invitation" data-invitation-id="${escapeHtml(id)}">
          <span class="material-symbols-outlined" aria-hidden="true">group_add</span>
          <p><strong>${escapeHtml(fromName)}</strong> vous invite dans « ${escapeHtml(projectName)} » <span class="project-invitation-role">${escapeHtml(roleLabel)}</span></p>
          <button type="button" class="project-invitation-decline" data-invitation-answer="decline">Décliner</button>
          <button type="button" class="btn-primary px-4 py-2 rounded-lg text-white text-sm font-semibold" data-invitation-answer="accept">Rejoindre</button>
        </div>`).join('');
}

async function answerInvitation(event) {
  const button = event.target.closest('[data-invitation-answer]');
  if (!button) return;
  const { invitationId } = button.closest('[data-invitation-id]').dataset;
  const { projectName } = invitations.list().find((item) => item.id === invitationId);
  button.disabled = true;
  try {
    if (button.dataset.invitationAnswer === 'decline') {
      showToast(await invitations.decline(invitationId) ? 'Invitation déclinée' : 'Réponse non envoyée : le dossier partagé ne répond pas');
      return;
    }
    const projectId = await runWithLoading(() => invitations.accept(invitationId));
    showToast(`Vous avez rejoint « ${projectName} »`);
    await showProjectDetail(projectId);
  } catch (error) {
    console.error('Invitation answer failed:', error);
    button.disabled = false;
    showToast('Impossible de rejoindre ce projet pour le moment. Réessayez, ou demandez une nouvelle invitation.');
  }
}

function showTeamPasswordState() {
  const state = sharedFolderHandle ? teamExchange.getState() : '';
  const alerts = {
    locked: ['Mot de passe d’équipe', 'Les échanges de l’équipe sont maintenant protégés. Saisissez le mot de passe d’équipe dans Réglages › Dossier partagé ; d’ici là, vos messages restent en attente sur ce poste.'],
    none: isAppAdmin() && localStorage.getItem(TEAM_PASSWORD_SUGGESTED_KEY) !== getSharedFolderName() && ['Échanges non chiffrés', 'Les messages, le fil d’info et Workflow sont lisibles par toute personne ayant accès au dossier partagé. Vous pouvez les protéger par un mot de passe d’équipe dans Réglages › Dossier partagé.']
  };
  if (state === 'ready') {
    updateNotifications(notifications.filter(({ dedupeKey }) => !dedupeKey?.startsWith('team-password:')));
  }
  if (!alerts[state]) return;
  if (state === 'none') localStorage.setItem(TEAM_PASSWORD_SUGGESTED_KEY, getSharedFolderName());
  addNotification(...alerts[state], null, {
    actorName: 'Système', allowSelf: true, targetView: 'settings', dedupeKey: `team-password:${state}`
  });
}

/** Demande le mot de passe d'équipe jusqu'à ce qu'il convienne ou que la personne reporte. */
async function askTeamPassword() {
  let text = `Les messages, le fil d’info, Workflow et les événements, notes et documents de l’équipe sont chiffrés dans le dossier « ${getSharedFolderName()} ». Demandez ce mot de passe à votre administrateur ; il ne sera demandé qu’une fois sur ce poste.`;
  for (;;) {
    const answer = await window.TaskMDAUI.ask({
      title: 'Mot de passe d’équipe',
      text,
      fields: [{ name: 'password', label: 'Mot de passe', type: 'password', required: true }],
      cancelLabel: 'Plus tard'
    });
    if (!answer) return;
    if (await runWithLoading(() => teamExchange.unlock(answer.password))) break;
    text = 'Ce mot de passe ne convient pas. Vérifiez-le auprès de votre administrateur.';
  }
  await syncTeamExchanges();
  void sharedOutbox.flush();
  showToast('Échanges de l’équipe accessibles');
}

/** Réglages › Dossier partagé : saisir, choisir ou changer le mot de passe d'équipe, selon l'état du dossier relié. */
async function openTeamPassword() {
  if (!sharedFolderHandle) return showToast('Reliez d’abord un dossier partagé');
  try {
    await teamExchange.refresh();
  } catch (error) {
    console.warn('Team exchange state unavailable:', error);
    return showToast('Le dossier partagé ne répond pas');
  }
  if (teamExchange.getState() === 'locked') return askTeamPassword();
  const isProtected = teamExchange.getState() === 'ready';
  if (!isAppAdmin()) {
    return window.TaskMDAUI.tell('Mot de passe d’équipe', `${isProtected ? 'Les échanges de l’équipe sont protégés.' : 'Les échanges de l’équipe ne sont pas protégés.'} Seul l’administrateur peut choisir ou changer ce mot de passe.`);
  }
  const answer = await window.TaskMDAUI.ask({
    title: isProtected ? 'Changer le mot de passe d’équipe' : 'Protéger les échanges de l’équipe',
    text: `${isProtected
      ? 'Les postes déjà autorisés continuent de fonctionner. Le nouveau mot de passe sera demandé sur les prochains postes.'
      : 'Les messages, le fil d’info, Workflow et les événements, notes et documents de l’équipe seront chiffrés dans le dossier partagé. Chaque collègue saisira ce mot de passe une seule fois sur son poste.\n\nMettez d’abord tous les postes à jour : une version plus ancienne ne verrait plus ces échanges.'}\n\nAu moins ${window.TaskMDACrypto.PASSWORD_RULE}.`,
    fields: [
      { name: 'password', label: 'Mot de passe', type: 'password', required: true },
      { name: 'confirmation', label: 'Confirmez le mot de passe', type: 'password', required: true }
    ],
    validate: ({ password, confirmation }) => (password === confirmation ? window.TaskMDACrypto.explainWeakPassword(password) : 'Les mots de passe ne correspondent pas'),
    confirmLabel: isProtected ? 'Changer' : 'Protéger'
  });
  if (!answer) return;
  try {
    const done = await runWithLoading(() => teamExchange.protect(answer.password));
    showToast(done ? (isProtected ? 'Mot de passe d’équipe changé' : 'Échanges de l’équipe protégés') : 'Un autre mot de passe vient d’être choisi pour ce dossier');
  } catch (error) {
    console.error('Team password failed:', error);
    showToast(isProtected ? 'Mot de passe non changé : le dossier partagé ne répond pas' : 'La protection se terminera dès que le dossier partagé répondra');
  }
}

// Projets dont la création est déjà dans un dossier partagé.
const SHARED_PROJECT_IDS_KEY = 'taskmda_shared_project_ids';

function loadSharedProjectIds() {
  return new Set(JSON.parse(localStorage.getItem(SHARED_PROJECT_IDS_KEY) || '[]'));
}

function rememberSharedProject(projectId) {
  localStorage.setItem(SHARED_PROJECT_IDS_KEY, JSON.stringify([...loadSharedProjectIds().add(projectId)]));
}

/** Projets partagés créés sur ce poste et jamais envoyés, par exemple faute de dossier relié à ce moment-là. */
async function listUnsharedProjects() {
  const shared = loadSharedProjectIds();
  const waiting = new Set((await sharedOutbox.list()).map((item) => item.key));
  const myIds = getCurrentUserIdAliases();
  const found = [];
  for (const state of filterVisibleProjectStates(await getAllDecrypted('localState', 'projectId'))) {
    const { projectId, name, sharingMode } = state.project;
    if (normalizeSharingMode(sharingMode, 'private') !== 'shared' || shared.has(projectId)) continue;
    if (!localSharedKeyProjectIds.has(projectId) || unreadableEventFiles.has(projectId)) continue;
    // Contenu d'un collègue : projet déjà partagé ailleurs, dont ce poste n'a pas tout l'historique.
    const authors = [...state.tasks, ...state.documents, ...state.notes].map((item) => item.createdBy)
      .concat(state.messages.map((message) => message.author));
    if (authors.some((id) => id && !myIds.has(id))) continue;
    const events = await getProjectEvents(projectId);
    const creation = events.find((event) => event.type === EventTypes.CREATE_PROJECT);
    if (myIds.has(creation?.author) && !waiting.has(`project:${creation.eventId}`)) found.push({ projectId, name, events });
  }
  return found;
}

async function offerUnsharedProjects() {
  const projects = await listUnsharedProjects();
  if (!projects.length) return;
  const many = projects.length > 1;
  const names = projects.map(({ name }) => `« ${name} »`).join(', ');
  const accepted = await window.TaskMDAUI.askConfirm(
    `Partager ${many ? 'ces projets' : 'ce projet'} dans le dossier « ${getSharedFolderName()} » ?\n`
    + `${names}\n\nVos collègues ne ${many ? 'les' : 'le'} voient pas encore. Les membres recevront une invitation.`,
    { confirmLabel: 'Partager', cancelLabel: 'Pas maintenant' }
  );
  if (!accepted) return;
  let failed = 0;
  for (const { projectId, events } of projects) {
    failed += (await syncProjectBootstrapToSharedSpace(projectId, null, events)).failed;
  }
  if (failed) showToast('Le partage se terminera dès que le dossier répondra.');
  else showToast(many ? `${projects.length} projets partagés` : 'Projet partagé');
}

function shareGlobalMessage(message) {
  return sharedOutbox.add('message', message.messageId, message);
}

function shareGlobalFeedPost(post) {
  return sharedOutbox.add('post', post.postId, post);
}

function shareWorkflowChange(change) {
  return sharedOutbox.add('workflow', change.changeId, change);
}
