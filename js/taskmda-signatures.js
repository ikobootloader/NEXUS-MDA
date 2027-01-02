/**
 * Signature des changements écrits dans le dossier partagé, et vérification à la réception. Un changement douteux n'est pas
 * appliqué : il est mis de côté et signalé. Une personne dont ce poste ne connaît pas encore la clé est crue sans signature,
 * comme avant ; dès que sa clé est connue, ce qu'elle a fait depuis doit être signé. Une date se choisit : sans signature, un
 * changement ancien n'est donc cru que s'il arrive avec le reste de l'historique, pas dans un projet que ce poste suit déjà.
 * Signature : `{ by, since, key, value }`, la personne, la date depuis laquelle elle signe, sa clé publique et la valeur. Les versions précédentes de l'application l'ignorent.
 */
(function (global) {
  'use strict';

  const textOf = (context, content, { by, since }) => JSON.stringify([context, content, by, since]);

  /**
   * - `crypto`, `getUserId()`, `getMyKeys()` : `{ signPrivateKey, signKey, signsSince }` ;
   * - `findSigner(userId)` : `{ keys, since }`, clés reconnues de cette personne et date depuis laquelle elle signe, ou `null` ;
   * - `learnSigner(userId, key, since)` : première clé vue ;
   * - `isManager(userId)` : peut modifier ce qu'un autre a écrit ;
   * - `onHeld({ userId, reason, key, by })` : changement mis de côté. `key` : clé inconnue ; `unsigned` : sans signature ;
   *   `altered` : modifié après signature ; `other` : écrit par `by` au nom de `userId`.
   */
  function createModule(opts) {
    const { crypto } = opts;
    // Clés inconnues rencontrées depuis l'ouverture, en attente d'un accord.
    const pendingKeys = new Map();
    // Éléments sans signature mis de côté, par personne, et ceux qui ont été acceptés depuis l'ouverture.
    const unsignedItems = new Map();
    const acceptedItems = new Set();

    async function sign(context, content) {
      const { signPrivateKey, signKey, signsSince } = await opts.getMyKeys();
      const author = { by: opts.getUserId(), since: signsSince };
      return { ...author, key: signKey, value: await crypto.signText(textOf(context, content, author), signPrivateKey) };
    }

    const verify = (context, content, signature) => crypto.verifyText(textOf(context, content, signature), signature.value, signature.key).catch(() => false);

    function hold(userId, reason, details = {}) {
      if (reason === 'key') pendingKeys.set(userId, details.key);
      if (details.itemId) unsignedItems.set(userId, [...(unsignedItems.get(userId) || []), details.itemId]);
      opts.onHeld({ userId, reason, ...details });
      return false;
    }

    /**
     * `author` : la personne qui dit avoir fait ce changement ; `owner` : celle à qui l'élément appartient ; `time` : sa date ;
     * `isOpen` : tout le monde peut modifier cet élément ; `isLate` : il arrive alors que ce poste suivait déjà ce projet, `itemId` le désigne.
     */
    async function check({ context, content, signature, author, owner, time, isOpen = false, isLate = false, itemId }) {
      if (!signature) {
        const userId = author || owner;
        const known = userId && await opts.findSigner(userId);
        const isBefore = !(time >= known?.since) && !(isLate && known?.since);
        return !known || isBefore || acceptedItems.has(itemId) || hold(userId, 'unsigned', { itemId });
      }
      const { by, since, key } = signature;
      if (!await verify(context, content, signature)) return hold(author || owner || by, 'altered');
      const signer = await opts.findSigner(by);
      if (signer && !signer.keys.includes(key)) return hold(by, 'key', { key });
      if (author && author !== by && await opts.findSigner(author)) return hold(author, 'other', { by });
      if (owner && owner !== by && !isOpen && !opts.isManager(by) && await opts.findSigner(owner)) return hold(owner, 'other', { by });
      if (!signer?.since) await opts.learnSigner(by, key, since);
      return true;
    }

    // ------------------------------------------------- Messages hors projet

    // Un même fichier porte le message et les réactions de chacun, et le dernier qui réagit le réécrit en entier : le message
    // garde la signature de son auteur, et chaque réaction celle de la personne.
    const CONTENT_FIELDS = ['messageId', 'conversationId', 'fromUserId', 'fromName', 'toUserId', 'toUserIds', 'toName', 'content', 'contentHtml', 'attachments', 'replyTo'];
    const readContent = (message) => [...CONTENT_FIELDS.map((field) => message[field] ?? null), ...['createdAt', 'editedAt', 'deletedAt'].map((field) => Number(message[field] || 0))];
    const readReaction = (message, userId) => [message.messageId, global.TaskMDAListMerge.getReaction(message.reactions, userId), Number(message.reactionTimes?.[userId] || 0)];
    const contentTime = (message) => Math.max(...['createdAt', 'editedAt', 'deletedAt'].map((field) => Number(message[field] || 0)));
    const isSame = (a, b) => JSON.stringify(a) === JSON.stringify(b);

    /** Ajoute au message ce que la personne doit signer : son texte, ou celui qu'un responsable a changé, et sa réaction. */
    async function signMessage(message) {
      const me = opts.getUserId();
      const signed = { ...message, reactionSignatures: { ...message.reactionSignatures } };
      const mayWrite = message.fromUserId === me || opts.isManager(me);
      if (mayWrite && !(message.signature && await verify('message', readContent(message), message.signature))) {
        signed.signature = await sign('message', readContent(message));
      }
      const mine = message.reactionSignatures?.[me];
      if (message.reactionTimes?.[me] && !(mine && await verify('reaction', readReaction(message, me), mine))) {
        signed.reactionSignatures[me] = await sign('reaction', readReaction(message, me));
      }
      return signed;
    }

    /** Message reçu, sans les réactions douteuses ; `null` s'il est mis de côté. `known` : le même sur ce poste. */
    async function checkMessage(message, known) {
      const isKnown = known && isSame(readContent(known), readContent(message));
      // Un message déjà reçu reste à son auteur, quoi que dise celui qui le remplace.
      if (!isKnown && !await check({
        context: 'message', content: readContent(message), signature: message.signature, owner: known?.fromUserId || message.fromUserId, time: contentTime(message),
        isLate: !!known && contentTime(message) > contentTime(known), itemId: `messages:${message.messageId}`
      })) return null;
      const checked = { ...message, ...(isKnown && { signature: known.signature || message.signature }) };
      if (message.deletedAt) return checked;
      const { getReaction, setReaction } = global.TaskMDAListMerge;
      const people = new Set([...Object.values(message.reactions || {}).flat(), ...Object.keys(message.reactionTimes || {})]);
      checked.reactionTimes = { ...message.reactionTimes };
      checked.reactionSignatures = { ...message.reactionSignatures };
      for (const userId of people) {
        const content = readReaction(message, userId);
        const isKnownReaction = known && isSame(readReaction(known, userId), content);
        if (isKnownReaction) {
          checked.reactionSignatures[userId] = known.reactionSignatures?.[userId] || checked.reactionSignatures[userId];
          continue;
        }
        if (await check({ context: 'reaction', content, signature: message.reactionSignatures?.[userId], author: userId, time: content[2] })) continue;
        checked.reactions = setReaction(checked.reactions, userId, getReaction(known?.reactions, userId));
        checked.reactionTimes[userId] = known?.reactionTimes?.[userId] || 0;
        checked.reactionSignatures[userId] = known?.reactionSignatures?.[userId];
      }
      return checked;
    }

    /** Mon texte ou ma réaction ont perdu leur signature : un poste pas à jour a réécrit le message. */
    async function isMineUnsigned(message) {
      const me = opts.getUserId();
      const { since } = await opts.findSigner(me);
      return (message.fromUserId === me && !message.signature && contentTime(message) >= since)
        || (!message.reactionSignatures?.[me] && message.reactionTimes?.[me] >= since);
    }

    return {
      sign, check, signMessage, checkMessage, isMineUnsigned,
      getPendingKey: (userId) => pendingKeys.get(userId) || null,
      settle: (userId) => pendingKeys.delete(userId),
      /** La personne confirme ce qui a été mis de côté sans signature : ces éléments, et pas les suivants. */
      acceptUnsigned: (userId) => unsignedItems.get(userId)?.forEach((itemId) => acceptedItems.add(itemId)),
      reset: () => [pendingKeys, unsignedItems, acceptedItems].forEach((items) => items.clear())
    };
  }

  global.TaskMDASignatures = { createModule };
}(window));
