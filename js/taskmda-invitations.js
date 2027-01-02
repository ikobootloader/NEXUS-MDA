/**
 * Invitations aux projets partagés, acceptées en un clic. Chaque personne diffuse à l'équipe une clé publique (canal
 * `people`) ; la clé d'un projet est envoyée chiffrée pour une seule personne (canal `invitations`, un fichier par projet
 * et par personne). Une nouvelle clé, après le départ d'un membre, suit le même chemin et s'applique sans question ; un
 * poste qui ne l'a pas reçue la demande, et l'autre ordinateur de la même personne peut la lui donner. Ces canaux n'existent que si l'équipe a choisi un mot de passe : sans lui, toute personne ayant accès
 * au dossier pourrait diffuser sa propre clé au nom d'un collègue.
 * Les mêmes clés chiffrent un message privé pour ses seuls participants (`sealFor`, `openSealed`).
 */
(function (global) {
  'use strict';

  const MESSAGE_PURPOSE = 'taskmda-message';

  const idOf = ({ projectId, toUserId }) => `${projectId}_${toUserId}`;

  /**
   * - `exchange`, `crypto` : échanges de l'équipe et chiffrement ;
   * - `version` : version du partage sur ce poste, `onNewerVersion(version)` : un collègue en a une plus récente ;
   * - `readRecord()`, `saveRecord(record)` : clés personnelles, clés connues des collègues et réponses attendues, sur ce poste ;
   * - `getUser()`, `isMe(userId)`, `normalizeName(name)` ;
   * - `readProjectKeys(projectId)` : `{ sharedKey, previousKeys, creatorId }` ou `null` ; `joinProject(projectId, keys)`, `adoptKeys(projectId, keys)` ;
   * - `listManagedProjects()` : projets dont l'utilisateur est responsable, avec leurs autres membres ;
   * - `canReplaceKey(projectId, userId)` : cette personne est-elle responsable du projet, ou moi ? `canOpen(projectId)`, `listUnreadableProjects()` : `{ projectId, count }`, projets dont des fichiers restent fermés ;
   * - `confirmNewKey(name)` : la clé d'un collègue a changé, faut-il l'accepter ?
   * - `hasPendingKey(userId)` : une nouvelle clé de signature attend un accord ; `settlePendingKey(userId)` le demande, `false` s'il est refusé ;
   * - `onPerson(person, isNew)`, `onProposal(proposal)`, `onAnswer(answer)`, `onKeyRequested(projectId)`, `onKeyRequest(request)`, `onChange()`.
   */
  function createModule(opts) {
    const { exchange, crypto, version } = opts;
    const people = new Map();
    const invitations = new Map();
    const proposals = new Map();
    const toReview = new Set();
    const newcomers = new Set();
    const keyRequests = new Map();
    let membersToCheck = false;
    let creating = null;
    let cached = null;
    let updates = Promise.resolve();

    /** À appeler au changement de dossier. */
    function reset() {
      [people, invitations, proposals, toReview, newcomers, keyRequests].forEach((items) => items.clear());
      cached = null;
      membersToCheck = true;
      opts.onChange();
    }

    async function saveRecord(record) {
      cached = null;
      await opts.saveRecord(record);
    }

    async function readRecord() {
      const record = await opts.readRecord();
      if (record?.signsSince) return record;
      creating ||= createRecord(record).finally(() => { creating = null; });
      return creating;
    }

    /** `record` : fiche d'avant les signatures, à compléter. `signsSince` : ce que cette personne écrit ensuite est signé. */
    async function createRecord(record) {
      const created = {
        ...(record || { ...await crypto.generateIdentityKeys(), trusted: {}, awaiting: {} }),
        ...(!record?.signKey && await crypto.generateSigningKeys()),
        trustedSigners: record?.trustedSigners || {}, otherSignKeys: {}, signersSince: {}, signsSince: Date.now()
      };
      await saveRecord(created);
      return created;
    }

    /** Un changement à la fois : deux écritures simultanées s'écraseraient. */
    function updateRecord(change) {
      const done = updates.then(async () => {
        const record = await readRecord();
        change(record);
        await saveRecord(record);
      });
      updates = done.catch(() => {});
      return done;
    }

    let published = ''; // ma fiche, telle que ce poste l'a écrite
    async function publishMe() {
      const { userId, name } = opts.getUser();
      const { publicKey, signKey, signsSince } = await readRecord();
      const known = people.get(userId);
      const me = { userId, name, publicKey, signKey, signsSince, version };
      const isKnown = Object.keys(me).every((key) => known?.[key] === me[key]);
      // Déjà écrite d'ici : si elle a changé depuis, un autre poste de la même personne l'a fait ; les deux ne se répondent pas sans fin.
      if (known && (isKnown || published === JSON.stringify(me))) return;
      if (!await exchange.write('people', { ...me, createdAt: Date.now() })) return;
      people.set(userId, me);
      published = JSON.stringify(me);
    }

    /** Retient la première clé vue de chaque collègue : un remplacement devra être confirmé. */
    async function welcomeNewcomers() {
      const { trusted } = await readRecord();
      const unknown = [...newcomers].filter((userId) => !trusted[userId]);
      if (unknown.length) await updateRecord((record) => unknown.forEach((userId) => { record.trusted[userId] = people.get(userId).publicKey; }));
      for (const userId of newcomers) await opts.onPerson(people.get(userId), unknown.includes(userId));
      newcomers.clear();
      membersToCheck = true;
    }

    /** À lire avant les changements des collègues : leurs clés servent à les vérifier. */
    async function readPeople() {
      cached = null;
      if (exchange.getState() !== 'ready') return;
      let changed = false;
      for await (const person of exchange.readNew('people')) {
        changed = true;
        people.set(person.userId, person);
        if (!opts.isMe(person.userId)) newcomers.add(person.userId);
        if (person.version > version) opts.onNewerVersion(person.version);
        for (const [id, invitation] of invitations) if (invitation.fromUserId === person.userId) toReview.add(id);
      }
      if (changed) opts.onChange();
    }

    async function sync() {
      if (exchange.getState() !== 'ready') return;
      await readPeople();
      let changed = false;
      await publishMe();
      if (newcomers.size) await welcomeNewcomers();
      for await (const invitation of exchange.readNew('invitations')) {
        changed = true;
        invitations.set(idOf(invitation), invitation);
        toReview.add(idOf(invitation));
      }
      for (const id of [...toReview]) if (await review(id)) toReview.delete(id);
      if (membersToCheck) await inviteMembers();
      await requestMissingKeys();
      if (changed) opts.onChange();
    }

    // -------------------------------------------------------------- Réception

    async function open({ sealed, projectId, fromUserId, toUserId }) {
      try {
        const pairKey = await crypto.derivePairKey((await readRecord()).privateKey, people.get(fromUserId).publicKey);
        const content = await crypto.decryptWithSharedKey(sealed, pairKey);
        // Une invitation recopiée pour un autre projet ou une autre personne n'est pas valable.
        return content.projectId === projectId && content.fromUserId === fromUserId && content.toUserId === toUserId ? content : null;
      } catch (error) {
        console.warn('Invitation unreadable:', projectId, error);
        return null;
      }
    }

    /** Renvoie `false` si l'invitation est à revoir au prochain passage. */
    async function review(id) {
      const invitation = invitations.get(id);
      const { projectId, fromUserId, toUserId, status } = invitation;
      if (opts.isMe(toUserId)) {
        if (status !== 'sent') {
          proposals.delete(id);
          // Demande de mon autre ordinateur : celui-ci ouvre le projet, il lui répond.
          if (status === 'missing' && !isUnreadable(projectId)) await shareWithMyself(projectId);
          return true;
        }
        if (!people.has(fromUserId)) return false;
        const alreadyIn = !!await opts.readProjectKeys(projectId);
        // Une clé ne remplace celle d'un projet déjà ouvert que si elle vient bien d'un de ses responsables, ou de mon autre ordinateur.
        if (alreadyIn && !(await isKnown(fromUserId) && await opts.canReplaceKey(projectId, fromUserId))) return false;
        const content = await open(invitation);
        if (!content) return true;
        if (alreadyIn) {
          await opts.adoptKeys(projectId, content);
          if (opts.isMe(fromUserId)) return true; // laissée en place, pour mes autres ordinateurs
          return answer(id, 'accepted', { alreadyIn });
        }
        const proposal = { ...content, id, fromName: people.get(fromUserId).name };
        proposals.set(id, proposal);
        opts.onProposal(proposal);
        return true;
      }
      if (status === 'missing') return answerKeyRequest(invitation);
      if (opts.isMe(fromUserId) && (status === 'accepted' || status === 'declined')) {
        const awaited = (await readRecord()).awaiting[id];
        if (awaited) {
          await updateRecord((record) => { delete record.awaiting[id]; });
          if (!invitation.alreadyIn) opts.onAnswer({ ...awaited, status });
        }
      }
      return true;
    }

    /** Remplace l'invitation par sa réponse : la clé chiffrée quitte le dossier. */
    async function answer(id, status, details = {}) {
      const answered = { ...invitations.get(id), ...details, status, sealed: null, answeredAt: Date.now() };
      if (!await exchange.write('invitations', answered)) return false;
      invitations.set(id, answered);
      proposals.delete(id);
      return true;
    }

    async function accept(id) {
      const proposal = proposals.get(id);
      const { projectId } = proposal;
      await opts.joinProject(projectId, proposal);
      // Dossier injoignable : la réponse repartira au prochain passage.
      if (!await answer(id, 'accepted')) toReview.add(id);
      proposals.delete(id);
      opts.onChange();
      return projectId;
    }

    async function decline(id) {
      const declined = await answer(id, 'declined');
      opts.onChange();
      return declined;
    }

    // ----------------------------------------------------------------- Envoi

    /** La clé publique de cette personne est-elle celle déjà retenue sur ce poste ? */
    async function isKnown(userId) {
      const person = people.get(userId);
      if (person && userId === opts.getUser().userId) return person.publicKey === (await readRecord()).publicKey;
      return !!person && !opts.hasPendingKey(userId) && (await readRecord()).trusted[userId] === person.publicKey;
    }

    /** Renvoie `sent`, `unreachable` (collègue jamais connecté), `cancelled`, `failed`, ou l'état des échanges s'ils sont fermés. */
    async function send({ projectId, projectName, userId, roleLabel }) {
      if (exchange.getState() !== 'ready') return exchange.getState();
      if (!await opts.settlePendingKey(userId)) return 'cancelled';
      await readPeople();
      if (newcomers.size) await welcomeNewcomers();
      const person = people.get(userId);
      if (!person) return 'unreachable';
      const keys = await opts.readProjectKeys(projectId);
      if (!keys) return 'failed';
      if (!await isKnown(userId)) {
        if (!await opts.confirmNewKey(person.name)) return 'cancelled';
        await updateRecord((record) => { record.trusted[userId] = person.publicKey; });
      }
      const invitation = { projectId, fromUserId: opts.getUser().userId, toUserId: userId };
      try {
        const pairKey = await crypto.derivePairKey((await readRecord()).privateKey, person.publicKey);
        invitation.sealed = await crypto.encryptWithSharedKey({ ...invitation, projectName, roleLabel, ...keys }, pairKey);
      } catch (error) {
        console.warn('Invitation not sealed:', userId, error);
        return 'failed';
      }
      Object.assign(invitation, { status: 'sent', createdAt: Date.now() });
      const id = idOf(invitation);
      if (!opts.isMe(userId)) await updateRecord((record) => { record.awaiting[id] = { projectId, projectName, name: person.name }; });
      if (!await exchange.write('invitations', invitation)) {
        membersToCheck = true;
        return 'failed';
      }
      invitations.set(id, invitation);
      return 'sent';
    }

    /** Membres d'un projet partagé jamais invités (ajoutés avant leur première connexion, par exemple) : ils le sont d'office. */
    async function inviteMembers() {
      membersToCheck = false;
      for (const { projectId, projectName, members } of await opts.listManagedProjects()) {
        for (const { userId, roleLabel, canInvite } of members) {
          if (!canInvite || !await isKnown(userId) || invitations.has(idOf({ projectId, toUserId: userId }))) continue;
          await send({ projectId, projectName, userId, roleLabel });
        }
      }
    }

    // ------------------------------------------------------- Changement de clé

    /** Transmet la nouvelle clé d'un projet à ses membres. Les absents la demanderont à leur prochaine connexion. */
    async function shareKeys(projectId) {
      const project = (await opts.listManagedProjects()).find((item) => item.projectId === projectId);
      for (const { userId, roleLabel } of project?.members || []) {
        const declined = invitations.get(idOf({ projectId, toUserId: userId }))?.status === 'declined';
        if (!declined && await isKnown(userId)) await send({ projectId, projectName: project.projectName, userId, roleLabel });
      }
      await shareWithMyself(projectId);
    }

    /** Une personne peut avoir deux ordinateurs : une clé changée sur l'un doit arriver sur l'autre. */
    async function shareWithMyself(projectId) {
      const { userId } = opts.getUser();
      if (await opts.readProjectKeys(projectId) && await isKnown(userId)) await send({ projectId, projectName: '', userId, roleLabel: '' });
    }

    const isUnreadable = (projectId) => opts.listUnreadableProjects().some((project) => project.projectId === projectId);

    /** Fichiers chiffrés avec une clé inconnue de ce poste : elle est demandée, une seule fois tant que rien de nouveau n'arrive. */
    async function requestMissingKeys() {
      for (const { projectId, count } of opts.listUnreadableProjects()) {
        if (keyRequests.get(projectId) === count || !await opts.canOpen(projectId)) continue;
        const request = { projectId, fromUserId: '', toUserId: opts.getUser().userId, status: 'missing', createdAt: Date.now() };
        if (!await exchange.write('invitations', request)) return;
        keyRequests.set(projectId, count);
        invitations.set(idOf(request), request);
        await opts.onKeyRequested(projectId);
      }
    }

    /** Seul un responsable répond, et seulement à un membre ; une autre personne lui est signalée. */
    async function answerKeyRequest({ projectId, toUserId }) {
      if (!people.has(toUserId)) return false;
      const project = (await opts.listManagedProjects()).find((item) => item.projectId === projectId);
      if (!project) return true;
      const member = project.members.find((item) => item.userId === toUserId);
      if (member && await isKnown(toUserId)) {
        return await send({ projectId, projectName: project.projectName, userId: toUserId, roleLabel: member.roleLabel }) !== 'failed';
      }
      opts.onKeyRequest({ projectId, projectName: project.projectName, userId: toUserId, name: people.get(toUserId).name });
      return true;
    }

    /** Membre retiré : une invitation restée sans réponse n'ouvre plus rien. */
    async function withdraw(projectId, userId) {
      const id = idOf({ projectId, toUserId: userId });
      if (invitations.get(id)?.status === 'sent') await answer(id, 'withdrawn');
    }

    // -------------------------------------------------------- Messages privés

    /**
     * Contenu lisible par ces seules personnes et par moi : sa clé, tirée au hasard, est chiffrée pour chacune. Une personne dont
     * la clé n'est pas encore reconnue n'y figure pas.
     */
    async function sealFor(content, userIds) {
      const me = opts.getUser().userId;
      const { privateKey, publicKey } = await readRecord();
      const key = await crypto.generateSharedKey();
      const keyHex = await crypto.exportSharedKey(key);
      const keys = {};
      for (const userId of new Set([me, ...userIds])) {
        const recipientKey = userId === me ? publicKey : await isKnown(userId) && people.get(userId).publicKey;
        if (recipientKey) keys[userId] = await crypto.encryptWithSharedKey(keyHex, await crypto.derivePairKey(privateKey, recipientKey, MESSAGE_PURPOSE));
      }
      return { by: me, keys, sealed: await crypto.encryptWithSharedKey(content, key) };
    }

    /** `null` si ce contenu n'est pas pour cette personne. */
    async function openSealed({ by, keys, sealed }) {
      const me = opts.getUser().userId;
      const { privateKey, publicKey } = await readRecord();
      const senderKey = by === me ? publicKey : people.get(by)?.publicKey;
      if (!senderKey || !keys?.[me]) return null;
      try {
        const keyHex = await crypto.decryptWithSharedKey(keys[me], await crypto.derivePairKey(privateKey, senderKey, MESSAGE_PURPOSE));
        return await crypto.decryptWithSharedKey(sealed, await crypto.importSharedKey(keyHex));
      } catch (error) {
        console.warn('Private message unreadable:', by, error);
        return null;
      }
    }

    // ------------------------------------------------------ Clés de signature

    /** `{ keys, since }` : clés reconnues de cette personne, et date depuis laquelle elle signe ; `null` si elle n'en a pas. */
    async function getSigner(userId) {
      cached ||= await readRecord();
      const { signKey, signsSince, trustedSigners, otherSignKeys, signersSince } = cached;
      const isMine = userId === opts.getUser().userId;
      const main = isMine ? signKey : trustedSigners[userId];
      if (!main) return null;
      return { keys: [main, ...(otherSignKeys[userId] || [])], since: isMine ? Math.max(signsSince, signersSince[userId] || 0) : signersSince[userId] };
    }

    /**
     * Clés à reconnaître : `{ userId: signKey }`, ou plusieurs clés, la plus récente en premier. Elle sert à confier un rôle ;
     * les autres restent valables, pour ce qu'elles ont déjà signé et pour une personne qui a deux ordinateurs.
     */
    async function learnSignKeys(signKeys, since) {
      const me = opts.getUser().userId;
      const next = [];
      for (const [userId, value] of Object.entries(signKeys)) {
        const keys = [].concat(value || []);
        const known = await getSigner(userId);
        const isKnown = keys.every((key) => known?.keys.includes(key)) && (userId === me || (known?.keys[0] === keys[0] && (!since || known.since)));
        if (keys.length && !isKnown) next.push([userId, keys]);
      }
      if (!next.length) return;
      await updateRecord((record) => next.forEach(([userId, keys]) => {
        const main = userId === me ? record.signKey : keys[0];
        // Clé acceptée en connaissance de cause : la fiche qu'elle signe apporte aussi la nouvelle clé des invitations.
        if (!since && record.trustedSigners[userId] && record.trustedSigners[userId] !== main) delete record.trusted[userId];
        const all = new Set([...keys, record.trustedSigners[userId], ...(record.otherSignKeys[userId] || [])]);
        if (userId !== me) record.trustedSigners[userId] = main;
        record.otherSignKeys[userId] = [...all].filter((key) => key && key !== main);
        if (since) record.signersSince[userId] ||= since;
      }));
    }

    /** Ce que cette personne a écrit sans signature jusqu'ici est accepté. */
    const acceptUnsigned = (userId) => updateRecord((record) => { record.signersSince[userId] = Date.now(); });

    /** `null` si les invitations sont indisponibles, sinon `unreachable`, `none` ou l'état de l'invitation. */
    function getStatus(projectId, userId) {
      if (exchange.getState() !== 'ready') return null;
      if (!people.has(userId)) return 'unreachable';
      return invitations.get(idOf({ projectId, toUserId: userId }))?.status || 'none';
    }

    /** Faux aussi pour une personne qui n'a jamais ouvert de version capable de recevoir une invitation. */
    const isUpToDate = (userId) => people.get(userId)?.version >= version;

    const findByName = (name) => [...people.values()]
      .filter((person) => !opts.isMe(person.userId) && opts.normalizeName(person.name) === opts.normalizeName(name));

    return {
      reset, sync, accept, decline, send, sealFor, openSealed, shareKeys, withdraw, getStatus, isUpToDate, findByName,
      readPeople, learnSignKeys, getSigner, acceptUnsigned,
      getSigningKeys: async () => {
        const { signPrivateKey, signKey, signsSince } = await readRecord();
        return { signPrivateKey, signKey, signsSince };
      },
      checkMembers: () => { membersToCheck = true; },
      list: () => [...proposals.values()]
    };
  }

  global.TaskMDAInvitations = { createModule, idOf };
}(window));
