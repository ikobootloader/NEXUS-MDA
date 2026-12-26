/**
 * Fichier `config/app-branding.json` du dossier partagé : réglages communs, administrateur et super-administrateur.
 * Il reste lisible par tous, mais il est signé : seuls l'administrateur et le super-administrateur en place peuvent le changer,
 * et donc désigner les suivants. Il porte aussi les nouvelles clés qu'ils ont confirmées pour toute l'équipe (`confirmed`). Chaque poste retient leurs clés ; un fichier sans signature reconnue est écarté et signalé.
 * Les versions précédentes de l'application lisent ce fichier comme avant.
 */
(function (global) {
  'use strict';

  const FILE_NAME = 'app-branding.json';
  const FILE_TYPE = 'taskmda_app_branding';

  const fileText = ({ payload, signers, updatedBy, updatedAt, confirmed }) => JSON.stringify([FILE_TYPE, payload, signers, updatedBy, updatedAt, ...(confirmed ? [confirmed] : [])]);
  const grantText = ({ signers, by, at }) => JSON.stringify(['taskmda_admin_grant', signers, by, at]);
  /** `signers` : identifiant -> clé publique, ou `null` tant que cette personne n'a rien signé. */
  const allows = (signers, userId, key) => Object.hasOwn(signers, userId) && (signers[userId] === null || signers[userId] === key);

  /**
   * - `getRoot()`, `crypto`, `isUnsafe(path, payload)` ;
   * - `getUserId()`, `getMyKeys()` : `{ signPrivateKey, signKey }` ; `findKey(userId)` : clé déjà connue de cette personne, ou `null` ;
   * - `readTrust()`, `saveTrust(trust)` : `{ signers, at, file }`, dernier fichier accepté de ce dossier, sur ce poste ;
   *   `previous` tant que les collègues n'ont pas confirmé une administration reprise ici ; `isFirst` tant que le premier fichier
   *   écrit dans ce dossier n'a pas été relu.
   */
  function createModule(opts) {
    const { crypto } = opts;
    let isUnconfirmed = false;

    const openConfig = () => opts.getRoot().getDirectoryHandle('config', { create: true });

    /** `null` si le fichier est absent ou illisible ; un dossier injoignable est une erreur. */
    async function readFile() {
      const config = await openConfig();
      try {
        const file = JSON.parse(await (await (await config.getFileHandle(FILE_NAME)).getFile()).text());
        return file?.type === FILE_TYPE && file.payload && !opts.isUnsafe(`config/${FILE_NAME}`, file) ? file : null;
      } catch (error) {
        if (error?.name === 'NotFoundError' || error instanceof SyntaxError) return null;
        throw error;
      }
    }

    async function writeFile(file) {
      const writable = await (await (await openConfig()).getFileHandle(FILE_NAME, { create: true })).createWritable();
      await writable.write(JSON.stringify(file, null, 2));
      await writable.close();
    }

    const verify = (text, { signature, key }) => crypto.verifyText(text, signature, key).catch(() => false);
    const isSigned = (file) => !!(file.signature && file.key && file.signers && file.updatedBy);

    /** Peut-on suivre les désignations, de celles que ce poste connaît jusqu'à la personne qui a signé le fichier ? */
    async function isRecognised(file, { signers, at }) {
      let current = signers;
      if (allows(current, file.updatedBy, file.key)) return true;
      for (const grant of Array.isArray(file.grants) ? file.grants : []) {
        if (!(grant?.at > at) || !grant.signers || !allows(current, grant.by, grant.key) || !await verify(grantText(grant), grant)) continue;
        current = grant.signers;
        if (allows(current, file.updatedBy, file.key)) return true;
      }
      return false;
    }

    async function keyOf(userId) {
      return userId === opts.getUserId() ? (await opts.getMyKeys()).signKey : opts.findKey(userId);
    }

    const managersOf = ({ adminUserId, superAdminUserId }) => [...new Set([adminUserId, superAdminUserId].filter(Boolean))];

    async function accept(file, previous, isFirst = false) {
      isUnconfirmed = isFirst;
      await opts.saveTrust({ signers: file.signers, at: file.updatedAt, file, ...(previous && { previous }), ...(isFirst && { isFirst }) });
      return { status: 'accepted', payload: file.payload };
    }

    /**
     * Compare le fichier du dossier à ce que ce poste connaît. `local` : réglages de ce poste ; `isNew` : ce poste n'en a jamais reçu.
     * Renvoie `{ status, payload, by }` :
     * - `absent` ; `plain` : jamais signé dans ce dossier ;
     * - `accepted` : à appliquer ;
     * - `restored` : fichier disparu ou ancien, le dernier accepté est remis en place ;
     * - `altered` : modifié sans signature valable ; `unknown` : bien signé, par une personne que ce poste ne reconnaît pas.
     *   `isRestored` : le bon fichier a été remis en place, ce que fait seulement le poste de l'administrateur.
     */
    async function read({ local, isNew }) {
      const [file, trust] = [await readFile(), await opts.readTrust()];
      if (!trust && !file) return { status: 'absent' };
      if (!trust && !isSigned(file)) return { status: 'plain', payload: file.payload };
      const isValid = !!file && isSigned(file) && await verify(fileText(file), file);
      // Deux personnes ont relié un dossier vide en même temps : le dernier fichier écrit l'emporte sur les deux postes.
      if (trust?.isFirst && isValid) return accept(file);
      // Administration reprise ici : la réponse de ceux qui l'exerçaient l'emporte.
      if (isValid && trust?.previous && file.updatedAt >= trust.previous.at && await isRecognised(file, trust.previous)) return accept(file);
      if (!file || (isValid && trust && file.updatedAt < trust.at)) {
        await writeFile(trust.file);
        return { status: 'restored', payload: trust.file.payload };
      }
      const refuse = async (status) => {
        // Un responsable en place dont la clé a changé : à confirmer, pas à effacer.
        const isKeyChange = status === 'unknown' && file.updatedBy !== opts.getUserId() && !!trust && Object.hasOwn(trust.signers, file.updatedBy);
        const isRestored = !!trust && !isKeyChange && await canSign();
        if (isRestored) await writeFile(trust.file);
        return { status, isRestored, by: file.updatedBy, id: file.signature || JSON.stringify(file.payload) };
      };
      if (!isValid) return refuse('altered');
      if (!trust && isNew) return accept(file);
      const known = trust || {
        signers: Object.fromEntries(await Promise.all(managersOf(local).map(async (userId) => [userId, await keyOf(userId) || null]))), at: local.updatedAt
      };
      return await isRecognised(file, known) ? accept(file) : refuse('unknown');
    }

    /**
     * Accepte la personne qui a signé le fichier, après vérification auprès d'elle ; `null` si le fichier a changé depuis.
     * Sur le poste d'un autre responsable, la nouvelle clé est confirmée pour toute l'équipe.
     */
    async function acceptUnknown(id) {
      const file = await readFile();
      if (file?.signature !== id || !await verify(fileText(file), file)) return null;
      const trust = await opts.readTrust();
      if (!trust || !Object.hasOwn(trust.signers, file.updatedBy) || !await canSign()) return accept(file);
      const { adminUserId, superAdminUserId } = trust.file.payload;
      await write({ ...file.payload, adminUserId, superAdminUserId, updatedAt: file.updatedAt + 1 }, { keys: { [file.updatedBy]: file.key } });
      return { status: 'accepted', payload: (await opts.readTrust()).file.payload };
    }

    /** Faux si ce poste sait que la clé attendue pour cette personne n'est pas la sienne. */
    async function canSign() {
      const trust = await opts.readTrust();
      return !trust || allows(trust.signers, opts.getUserId(), (await opts.getMyKeys()).signKey);
    }

    /** L'administrateur a-t-il encore à faire connaître sa clé ? */
    async function mustSign() {
      const trust = await opts.readTrust();
      return !trust || trust.signers[opts.getUserId()] === null;
    }

    /**
     * `isTakeover` : signer sans y être autorisé ; chaque collègue, ou un responsable en place, devra l'accepter.
     * `isFirst` : le dossier n'avait pas encore ce fichier.
     */
    async function write(payload, { keys = {}, confirmed = {}, isTakeover = false, isFirst = false } = {}) {
      if (!isTakeover && !await canSign()) return false;
      const trust = await opts.readTrust();
      const me = opts.getUserId();
      const { signPrivateKey, signKey } = await opts.getMyKeys();
      const updatedAt = Math.max(payload.updatedAt, (trust?.at || 0) + 1);
      const signers = Object.fromEntries(await Promise.all(managersOf(payload)
        .map(async (userId) => [userId, (userId === me ? signKey : keys[userId] || trust?.signers[userId] || await keyOf(userId)) || null])));
      const grants = [...(trust?.file.grants || [])];
      if (JSON.stringify(signers) !== JSON.stringify(trust?.signers)) {
        const grant = { signers, by: me, at: updatedAt, key: signKey };
        grants.push({ ...grant, signature: await crypto.signText(grantText(grant), signPrivateKey) });
      }
      const file = { type: FILE_TYPE, version: 1, payload: { ...payload, updatedAt }, signers, updatedBy: me, updatedAt, key: signKey, grants, confirmed: { ...trust?.file.confirmed, ...confirmed } };
      file.signature = await crypto.signText(fileText(file), signPrivateKey);
      await writeFile(file);
      await accept(file, trust?.previous || (isTakeover && trust), isFirst || !!trust?.isFirst);
      return true;
    }

    /** Aucun administrateur connu et ce n'est pas nous : le fichier reste sans signature jusqu'à sa venue. */
    const writeUnsigned = (payload) => writeFile({ type: FILE_TYPE, version: 1, payload, updatedBy: opts.getUserId(), updatedAt: payload.updatedAt });

    return { read, write, writeUnsigned, canSign, mustSign, acceptUnknown, mustConfirm: () => isUnconfirmed };
  }

  global.TaskMDAAdminFile = { createModule };
}(window));
