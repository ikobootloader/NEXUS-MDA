/**
 * Chiffrement : mot de passe de session, base locale, sauvegardes, échanges avec le dossier partagé.
 * AES-256-GCM pour les données ; PBKDF2-SHA256 pour les mots de passe ; ECDH et ECDSA P-256 pour les personnes.
 */
(function () {
  'use strict';

  const DATA_KEY = 'taskmda-team-encrypted-data';
  const SALT_KEY = 'taskmda-team-salt';
  const RECOVERY_KEY = 'taskmda-team-recovery-blob';
  const ITERATIONS = 600_000; // recommandation OWASP pour PBKDF2-SHA256 ; anciens comptes renforcés au déverrouillage
  const FORMER_ITERATIONS = [310_000, 250_000, 210_000, 200_000, 150_000, 100_000];
  const RECOVERY_ITERATIONS = 210_000;
  const FORMER_PASSPHRASE_ITERATIONS = 100_000; // projets partagés par phrase secrète avant janvier 2027 : sert à les rejoindre, et à les reconnaître pour changer leur clé
  // Bornes du nombre d'itérations lu dans un fichier importé : sans plafond, un fichier modifié occuperait le processeur des dizaines de minutes.
  const IMPORT_ITERATIONS = [100_000, 1_000_000];
  // Un mot de passe plus ancien et plus faible reste accepté au déverrouillage, pour ne bloquer personne : il est signalé.
  const MIN_PASSWORD_LENGTH = 4;
  const PASSWORD_RULE = '12 caractères avec majuscule, minuscule, chiffre et signe\u00a0; 14 sans signe\u00a0; ou une phrase de 20 caractères';
  const AES = { name: 'AES-GCM', length: 256 };
  const AES_USES = ['encrypt', 'decrypt'];
  const ECDH_CURVE = { name: 'ECDH', namedCurve: 'P-256' };
  const SIGN_CURVE = { name: 'ECDSA', namedCurve: 'P-256' };
  const SIGN_HASH = { name: 'ECDSA', hash: 'SHA-256' };

  const { subtle } = crypto;
  const byId = (id) => document.getElementById(id);

  /**
   * Règle de la CNIL pour un mot de passe seul (80 bits, délibération 2022-100). Une copie des données s'attaque hors ligne, sans limite d'essais :
   * elle vaut pour tout secret nouveau. Renvoie ce qui ne va pas, ou rien.
   */
  function explainWeakPassword(password) {
    const kinds = [/\p{Lu}/u, /\p{Ll}/u, /\d/, /[^\p{L}\d]/u].filter((kind) => kind.test(password)).length;
    const isLongEnough = password.length >= ({ 4: 12, 3: 14 }[kinds] || (/^\d+$/.test(password) ? 25 : 20));
    const isObvious = password.length < 20 && /motdepasse|password|azerty|qwerty|12345|nexus|mdph/i.test(password.replace(/[^\p{L}\d]/gu, ''));
    return isLongEnough && !isObvious && new Set(password.toLowerCase()).size >= 8 ? '' : `Trop facile à deviner. Il faut : ${PASSWORD_RULE}.`;
  }
  const toBytes = (text) => new TextEncoder().encode(text);
  const randomBytes = (length) => crypto.getRandomValues(new Uint8Array(length));

  let cryptoKey = null; // en mémoire seulement
  let keyId = ''; // sel de cette clé : il la désigne sans rien en dire
  /**
   * Fourni par l'application : la base locale, où `config` (`{ saltConfig, encrypted }`) accompagne les données.
   * - `readKeyConfig()`, `writeKeyConfig(config)` ;
   * - `reencrypt(encryptRow, config)` : rechiffre les données et enregistre `config`, en une seule transaction.
   */
  let localDatabase = null;

  // --- Octets et texte ---------------------------------------------------------------------------------------------------

  function bytesToBase64(bytes) {
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    return btoa(binary);
  }

  function base64ToBytes(text) {
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  const HEX_DIGITS = toBytes('0123456789abcdef');
  /** Passe par un tableau d'octets : la sauvegarde automatique convertit plusieurs Mo sans figer l'écran. */
  function toHex(buffer) {
    const bytes = new Uint8Array(buffer);
    const out = new Uint8Array(bytes.length * 2);
    for (let i = 0; i < bytes.length; i += 1) {
      out[i * 2] = HEX_DIGITS[bytes[i] >> 4];
      out[i * 2 + 1] = HEX_DIGITS[bytes[i] & 15];
    }
    return new TextDecoder().decode(out);
  }

  const HEX_VALUES = new Int8Array(128).fill(-1);
  [...'0123456789abcdef'].forEach((digit, value) => { HEX_VALUES[digit.charCodeAt(0)] = HEX_VALUES[digit.toUpperCase().charCodeAt(0)] = value; });

  function fromHex(text) {
    const raw = String(text || '').trim();
    const bytes = new Uint8Array(raw.length >> 1);
    let isValid = raw.length > 0 && raw.length % 2 === 0;
    for (let i = 0; isValid && i < bytes.length; i += 1) {
      const high = HEX_VALUES[raw.charCodeAt(i * 2)];
      const low = HEX_VALUES[raw.charCodeAt(i * 2 + 1)];
      isValid = high >= 0 && low >= 0;
      bytes[i] = high * 16 + low;
    }
    if (!isValid) throw new Error('Invalid hex payload');
    return bytes;
  }

  function readJson(storageKey) {
    try { return JSON.parse(localStorage.getItem(storageKey)); } catch { return null; }
  }

  // --- Chiffrement symétrique --------------------------------------------------------------------------------------------

  async function derivePasswordKey(password, salt, iterations, extractable = true) {
    const material = await subtle.importKey('raw', toBytes(password), 'PBKDF2', false, ['deriveKey']);
    return subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, material, AES, extractable, AES_USES);
  }

  const deriveRecoveryKey = (code, salt) => derivePasswordKey(String(code || '').trim(), salt, RECOVERY_ITERATIONS, false);
  const generateKey = () => subtle.generateKey(AES, true, AES_USES);
  const importKey = async (keyHex) => subtle.importKey('raw', fromHex(keyHex), AES, true, AES_USES);
  const exportKey = async (key) => toHex(await subtle.exportKey('raw', key));

  /** Le vecteur d'initialisation est tiré au hasard à chaque appel : AES-GCM ne supporte pas qu'il resserve. */
  async function encryptBytes(bytes, key) {
    const iv = randomBytes(12);
    return { iv, ct: await subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes) };
  }
  const decryptBytes = (iv, ct, key) => subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);

  /** Deux écritures d'une valeur chiffrée : `{ iv, ct }`, et « iv:ct ». */
  async function seal(data, key) {
    const { iv, ct } = await encryptBytes(toBytes(JSON.stringify(data)), key);
    return { iv: toHex(iv), ct: toHex(ct) };
  }
  const unseal = async ({ iv, ct }, key) => JSON.parse(new TextDecoder().decode(await decryptBytes(fromHex(iv), fromHex(ct), key)));

  async function encryptText(data, key) {
    const { iv, ct } = await seal(data, key);
    return `${iv}:${ct}`;
  }
  async function decryptText(text, key) {
    const [iv, ct] = text.split(':');
    return unseal({ iv, ct }, key);
  }

  /** Comme `decryptText`, en acceptant les anciennes formes : un objet, ou le JSON d'un objet. */
  function decryptStored(stored, key = cryptoKey) {
    if (!key) throw new Error('Crypto key not initialized');
    let value = stored;
    if (typeof value === 'string' && value.trim().startsWith('{')) value = JSON.parse(value);
    while (value?.encrypted || value?.cipher) value = value.encrypted || value.cipher;
    return typeof value === 'string' ? decryptText(value.trim(), key) : unseal({ iv: value?.iv, ct: value?.ct || value?.ciphertext }, key);
  }

  // --- Clé de la session ---------------------------------------------------------------------------------------------------

  /** Données écrites avant le sel : si leur écriture échoue (quota), l'ancien couple reste en place. */
  function saveKeyConfig({ saltConfig, encrypted }) {
    localStorage.setItem(DATA_KEY, encrypted);
    localStorage.setItem(SALT_KEY, JSON.stringify(saltConfig));
  }

  const buildKeyConfig = async (key, salt, data) => ({
    saltConfig: { version: 1, saltHex: toHex(salt), iter: ITERATIONS, updatedAt: Date.now() },
    encrypted: await encryptText(data, key)
  });

  function useKey(key, saltHex) {
    cryptoKey = key;
    keyId = saltHex;
  }

  /**
   * Remplace la clé maître. Les données et la nouvelle configuration entrent ensemble dans la base ; avant, rien n'a changé,
   * et si l'application se ferme juste après, `restoreKeyConfig` termine à l'ouverture suivante.
   */
  async function changeKey(password, data) {
    if (!localDatabase) throw new Error('Local database not registered: local data would become unreadable');
    const salt = randomBytes(16);
    const key = await derivePasswordKey(password, salt, ITERATIONS);
    const config = await buildKeyConfig(key, salt, data);
    await localDatabase.reencrypt((row, idField) => encryptForDB(row, idField, key), config);
    useKey(key, config.saltConfig.saltHex);
    saveKeyConfig(config);
  }

  async function restoreKeyConfig() {
    const config = await localDatabase?.readKeyConfig();
    const current = readJson(SALT_KEY);
    if (config && config.saltConfig.saltHex !== current?.saltHex && config.saltConfig.updatedAt > (current?.updatedAt || 0)) saveKeyConfig(config);
  }

  /** Sel enregistré ; les premiers comptes n'ont que le sel, sans le nombre d'itérations. */
  function readSalt() {
    const raw = (localStorage.getItem(SALT_KEY) || '').trim();
    if (!raw.startsWith('{')) return raw ? { saltHex: raw, isFormer: true } : null;
    const config = readJson(SALT_KEY);
    return config?.saltHex ? { saltHex: config.saltHex, iterations: Number(config.iter || config.iterations) || 0 } : null;
  }

  async function openWithPassword(password, { saltHex, iterations }, encrypted) {
    const salt = fromHex(saltHex);
    let lastError;
    for (const count of new Set([iterations, ITERATIONS, ...FORMER_ITERATIONS].filter((number) => number >= 50_000))) {
      try {
        const key = await derivePasswordKey(password, salt, count);
        return { key, data: await decryptStored(encrypted, key), iterations: count };
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError;
  }

  async function verifyPassword(password) {
    const salt = readSalt();
    const encrypted = localStorage.getItem(DATA_KEY);
    return !!salt && !!encrypted && openWithPassword(password, salt, encrypted).then(() => true, () => false);
  }

  async function saveEncryptedData(data) {
    if (!cryptoKey) throw new Error('Crypto key not initialized');
    localStorage.setItem(DATA_KEY, await encryptText(data, cryptoKey));
  }

  async function loadEncryptedData() {
    const encrypted = localStorage.getItem(DATA_KEY);
    return encrypted ? decryptStored(encrypted) : null;
  }

  // --- Clé de récupération -------------------------------------------------------------------------------------------------

  async function setupRecoveryForCurrentKey() {
    if (!cryptoKey) throw new Error('Crypto key not initialized');
    const code = toHex(randomBytes(12)).toUpperCase().match(/.{6}/g).join('-');
    const salt = randomBytes(16);
    const wrapped = await seal({ keyHex: await exportKey(cryptoKey) }, await deriveRecoveryKey(code, salt));
    localStorage.setItem(RECOVERY_KEY, JSON.stringify({ version: 1, saltHex: toHex(salt), wrapped, forSalt: keyId }));
    return code;
  }

  /** La clé de récupération ouvre-t-elle à coup sûr les données actuelles ? Celles d'avant décembre 2026 ne le disent pas. */
  const isRecoveryKeyCurrent = () => readJson(RECOVERY_KEY)?.forSalt === keyId;

  /**
   * Clé maître remplacée sans que la personne ait rien demandé : sa clé de récupération n'est pas connue ici, et ouvre
   * toujours l'ancienne clé maître. Celle-ci ouvre donc la nouvelle (`links`, un maillon par remplacement).
   */
  async function linkRecoveryKey(previousKey, previousKeyId) {
    const blob = readJson(RECOVERY_KEY);
    if (!blob) return;
    const links = [...(blob.links || []), await seal({ keyHex: await exportKey(cryptoKey) }, previousKey)];
    localStorage.setItem(RECOVERY_KEY, JSON.stringify({ ...blob, links, ...(blob.forSalt === previousKeyId && { forSalt: keyId }) }));
  }

  async function rotatePassword(newPassword) {
    if (!cryptoKey) throw new Error('Crypto key not initialized');
    const password = String(newPassword || '');
    const weakness = explainWeakPassword(password);
    if (weakness) throw new Error(weakness);
    await changeKey(password, await loadEncryptedData() || { config: {}, version: '1.0-encrypted', updatedAt: Date.now() });
    return { recoveryCode: await setupRecoveryForCurrentKey() };
  }

  async function recoverAccess(code, newPassword) {
    const { saltHex, wrapped, links = [] } = readJson(RECOVERY_KEY);
    const { keyHex } = await unseal(wrapped, await deriveRecoveryKey(code, fromHex(saltHex)));
    try {
      cryptoKey = await importKey(keyHex);
      for (const link of links) cryptoKey = await importKey((await unseal(link, cryptoKey)).keyHex);
      await restoreKeyConfig();
      return await rotatePassword(newPassword);
    } catch (error) {
      lock();
      throw error;
    }
  }

  // --- Écran de verrouillage -----------------------------------------------------------------------------------------------

  function showLockError(message) {
    byId('lockError').textContent = message && `❌ ${message}`;
    byId('lockError').classList.toggle('hidden', !message);
  }

  function showLockScreen(mode) {
    const isNew = mode === 'create';
    const screen = byId('lockScreen');
    screen.dataset.mode = mode;
    showLockError('');
    byId('lockPassword').value = '';
    byId('lockConfirm').value = '';
    byId('lock-restore-wrap').classList.toggle('hidden', !isNew);
    byId('lockConfirmWrap').classList.toggle('hidden', !isNew);
    byId('lockForgotBtn').classList.toggle('hidden', isNew);
    byId('lockTitle').textContent = isNew ? 'Créer un mot de passe' : 'Déverrouiller';
    byId('lockSub').textContent = isNew
      ? `Il chiffre vos données : sans lui, elles sont illisibles. Au moins ${PASSWORD_RULE}.`
      : 'Entrez votre mot de passe pour déchiffrer vos données localement.';
    byId('lockBtn').lastElementChild.textContent = isNew ? 'Créer & déverrouiller' : 'Déverrouiller';
    screen.classList.replace('hidden', 'flex');
    setTimeout(() => byId('lockPassword').focus(), 150);
  }

  function showPassword(isShown) {
    byId('lockPassword').type = isShown ? 'text' : 'password';
    byId('toggleLockPassword').querySelector('.material-symbols-outlined').textContent = isShown ? 'visibility_off' : 'visibility';
  }

  /** Le mot de passe ne reste pas dans la page : une extension du navigateur, ou un code injecté, l'y lirait toute la session. */
  function hideLockScreen() {
    ['lockPassword', 'lockConfirm'].forEach((id) => { byId(id).value = ''; });
    showPassword(false);
    byId('lockScreen').classList.replace('flex', 'hidden');
  }

  function lock() {
    useKey(null, '');
  }

  // Une seule soumission à la fois : chaque clic lance des dérivations coûteuses, et deux soumissions
  // simultanées pourraient lancer deux changements de clé.
  let isSubmitting = false;

  async function submitPassword(onSuccess) {
    if (isSubmitting) return;
    isSubmitting = true;
    byId('lockBtn').disabled = true;
    try {
      const isNew = byId('lockScreen').dataset.mode === 'create';
      const password = byId('lockPassword').value;
      const weakness = explainWeakPassword(password);
      if (isNew && weakness) showLockError('Trop facile à deviner. Voir la règle ci-dessus.');
      else if (password.length < MIN_PASSWORD_LENGTH) showLockError(`Le mot de passe doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères`);
      else if (isNew && password !== byId('lockConfirm').value) showLockError('Les mots de passe ne correspondent pas');
      else {
        const result = await (isNew ? createSession(password) : openSession(password));
        if (!result) return;
        hideLockScreen();
        onSuccess({ ...result, isWeak: !!weakness });
      }
    } finally {
      isSubmitting = false;
      byId('lockBtn').disabled = false;
    }
  }

  async function createSession(password) {
    const salt = randomBytes(16);
    const key = await derivePasswordKey(password, salt, ITERATIONS);
    const config = await buildKeyConfig(key, salt, { config: {}, version: '1.0-encrypted', createdAt: Date.now() });
    saveKeyConfig(config);
    await localDatabase?.writeKeyConfig(config);
    useKey(key, config.saltConfig.saltHex);
    return { isNewUser: true, recoveryCode: await setupRecoveryForCurrentKey() };
  }

  async function openSession(password) {
    await restoreKeyConfig();
    const salt = readSalt();
    const encrypted = localStorage.getItem(DATA_KEY);
    if (!salt || !encrypted) return showLockError('Aucune donnée chiffrée trouvée');
    let opened;
    try {
      opened = await openWithPassword(password, salt, encrypted);
    } catch {
      lock();
      return showLockError('Mot de passe incorrect ou données chiffrées incompatibles');
    }
    try {
      useKey(opened.key, salt.saltHex);
      if ((await localDatabase?.readKeyConfig())?.saltConfig.saltHex !== keyId) {
        await localDatabase?.writeKeyConfig({ saltConfig: { ...readJson(SALT_KEY), saltHex: keyId }, encrypted });
      }
    } catch (error) {
      console.error('Session not opened:', error);
      lock();
      return showLockError('Vos données locales ne répondent pas. Rechargez la page.');
    }
    if (salt.isFormer || opened.iterations !== ITERATIONS) {
      // Facultatif : en cas d'échec, la session s'ouvre avec la clé actuelle.
      try {
        const [previousKey, previousKeyId] = [cryptoKey, keyId];
        await changeKey(password, opened.data);
        await linkRecoveryKey(previousKey, previousKeyId);
      } catch (error) {
        console.warn('Key parameters migration skipped:', error);
      }
    }
    return { isNewUser: false, data: opened.data };
  }

  async function recoverFromLockScreen() {
    const answer = await window.TaskMDAUI.ask({
      title: 'Mot de passe oublié',
      fields: [
        { name: 'code', label: 'Clé de récupération', required: true },
        { name: 'password', label: 'Nouveau mot de passe', type: 'password', required: true },
        { name: 'confirmation', label: 'Confirmez le nouveau mot de passe', type: 'password', required: true }
      ],
      validate: ({ password, confirmation }) => (password === confirmation ? explainWeakPassword(password) : 'Les mots de passe ne correspondent pas'),
      confirmLabel: "Retrouver l'accès"
    });
    if (!answer) return;
    let result;
    try {
      result = await recoverAccess(answer.code, answer.password);
    } catch (error) {
      console.error('Access not recovered:', error);
      showLockError('Clé de récupération invalide');
      return;
    }
    await window.TaskMDAUI.ask({
      title: 'Accès restauré',
      text: "Voici votre nouvelle clé de récupération : l'ancienne ne fonctionne plus. Conservez-la hors ligne.",
      fields: [{ name: 'code', label: 'Clé', value: result.recoveryCode, readonly: true }],
      confirmLabel: "J'ai noté la clé",
      cancelLabel: ''
    });
    hideLockScreen();
    window.dispatchEvent(new CustomEvent('taskmda-crypto-recovered'));
  }

  function initCryptoUI() {
    const field = byId('lockPassword');
    byId('toggleLockPassword').addEventListener('click', () => showPassword(field.type === 'password'));
    const onEnter = (input, action) => input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      action();
    });
    onEnter(field, () => (byId('lockScreen').dataset.mode === 'create' ? byId('lockConfirm').focus() : byId('lockBtn').click()));
    onEnter(byId('lockConfirm'), () => byId('lockBtn').click());
    byId('lockForgotBtn').addEventListener('click', () => void recoverFromLockScreen());
  }

  // --- Base locale : l'identifiant reste en clair, pour l'index ------------------------------------------------------------

  async function encryptForDB(row, idField, key = cryptoKey) {
    if (!key) throw new Error('Crypto key not initialized');
    const { [idField]: id, ...content } = row;
    if (!id) throw new Error(`Missing ID field: ${idField}`);
    return { [idField]: id, _encrypted: await encryptText(content, key), _isEncrypted: true };
  }

  /** Une ligne en clair est refusée : toute page ouverte depuis le disque partage cette base et pourrait y en déposer une. */
  async function decryptFromDB(row, idField) {
    if (!row) return null;
    if (!row._isEncrypted) throw new Error('Plain row refused');
    return { [idField]: row[idField], ...await decryptStored(row._encrypted) }; // l'identifiant en premier, comme avant le chiffrement
  }

  // --- Sauvegardes : un mot de passe indépendant de la session, pour rester lisibles sur un poste neuf -----------------------

  /** Clé dérivée du mot de passe, conservable (chiffrée) pour sauvegarder sans le redemander. */
  async function createBackupKey(password) {
    const salt = randomBytes(16);
    return { keyHex: await exportKey(await derivePasswordKey(password, salt, ITERATIONS)), iterations: ITERATIONS, saltHex: toHex(salt) };
  }

  /** `data` : une valeur, ou des octets déjà compressés, écrits alors en base64 (`ctBase64`), un tiers plus court que l'hexadécimal. */
  async function encryptWithBackupKey(data, { keyHex, iterations, saltHex }) {
    const key = await importKey(keyHex);
    const header = { kdf: 'PBKDF2-SHA256', iterations, saltHex };
    if (!(data instanceof Uint8Array)) return { ...header, ...await seal(data, key) };
    const { iv, ct } = await encryptBytes(data, key);
    return { ...header, iv: toHex(iv), ctBase64: bytesToBase64(new Uint8Array(ct)) };
  }

  const encryptWithPassword = async (data, password) => encryptWithBackupKey(data, await createBackupKey(password));

  async function decryptWithPassword(payload, password) {
    const iterations = Number(payload?.iterations) || ITERATIONS;
    if (!Number.isInteger(iterations) || iterations < IMPORT_ITERATIONS[0] || iterations > IMPORT_ITERATIONS[1]) throw new Error('Invalid backup iteration count');
    const key = await derivePasswordKey(String(password || ''), fromHex(payload?.saltHex), iterations, false);
    return payload.ctBase64 ? new Uint8Array(await decryptBytes(fromHex(payload.iv), base64ToBytes(payload.ctBase64), key)) : unseal(payload, key);
  }

  // --- Échanges ----------------------------------------------------------------------------------------------------------

  /** Octets d'un fichier : vecteur d'initialisation, puis contenu. */
  async function encryptBytesWithSharedKey(bytes, key) {
    const { iv, ct } = await encryptBytes(bytes, key);
    return new Blob([iv, ct]);
  }

  async function decryptBytesWithSharedKey(bytes, key) {
    const data = new Uint8Array(bytes);
    return decryptBytes(data.subarray(0, 12), data.subarray(12), key);
  }

  async function generateKeyPair(curve, uses) {
    const { privateKey, publicKey } = await subtle.generateKey(curve, true, uses);
    return [await subtle.exportKey('jwk', privateKey), await exportKey(publicKey)];
  }

  /** Clés servant aux invitations : la clé publique est diffusée à l'équipe, la clé privée reste sur ce poste. */
  async function generateIdentityKeys() {
    const [privateKey, publicKey] = await generateKeyPair(ECDH_CURVE, ['deriveBits']);
    return { privateKey, publicKey };
  }

  /** Clés de signature d'une personne : la clé publique (`signKey`) est diffusée, la clé privée reste sur ce poste. */
  async function generateSigningKeys() {
    const [signPrivateKey, signKey] = await generateKeyPair(SIGN_CURVE, ['sign', 'verify']);
    return { signPrivateKey, signKey };
  }

  const CODE_LETTERS = '023456789ABCDEFGHJKMNPQRSTUVWXYZ'; // sans I, L ni O, qui se confondent à l'oreille ou à l'œil

  /** Code court d'un texte, à comparer de vive voix : « K7MP-3QXT-9DHA », trop long pour en fabriquer un semblable. */
  async function makeSpokenCode(text) {
    const bytes = new Uint8Array(await subtle.digest('SHA-256', toBytes(text)));
    return [...bytes.slice(0, 12)].map((byte) => CODE_LETTERS[byte % 32]).join('').replace(/(.{4})(?=.)/g, '$1-');
  }

  /**
   * Clé propre à deux personnes : chacune l'obtient avec sa clé privée et la clé publique de l'autre, et elles seules.
   * `purpose` : une clé différente pour chaque usage.
   */
  async function derivePairKey(privateKeyJwk, publicKeyHex, purpose = 'taskmda-invitation') {
    const privateKey = await subtle.importKey('jwk', privateKeyJwk, ECDH_CURVE, false, ['deriveBits']);
    const publicKey = await subtle.importKey('raw', fromHex(publicKeyHex), ECDH_CURVE, false, []);
    const secret = await subtle.deriveBits({ name: 'ECDH', public: publicKey }, privateKey, 256);
    const material = await subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
    return subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: toBytes(purpose) }, material, AES, false, AES_USES);
  }

  async function signText(text, signPrivateKey) {
    const key = await subtle.importKey('jwk', signPrivateKey, SIGN_CURVE, false, ['sign']);
    return toHex(await subtle.sign(SIGN_HASH, key, toBytes(text)));
  }

  async function verifyText(text, signature, signKey) {
    const key = await subtle.importKey('raw', fromHex(signKey), SIGN_CURVE, false, ['verify']);
    return subtle.verify(SIGN_HASH, key, fromHex(signature), toBytes(text));
  }

  window.TaskMDACrypto = {
    useLocalDatabase(database) { localDatabase = database; },
    isUnlocked: () => cryptoKey !== null,
    hasSalt: () => !!localStorage.getItem(SALT_KEY),
    hasRecoveryKey: () => !!localStorage.getItem(RECOVERY_KEY),
    // Clé de cette session, et onglet dont le mot de passe vient d'être changé ailleurs
    getKeyId: () => keyId,
    isSaltKey: (storageKey) => storageKey === SALT_KEY,
    initCryptoUI, showLockScreen, submitPassword, lock, explainWeakPassword, PASSWORD_RULE,
    verifyPassword, rotatePassword, setupRecoveryForCurrentKey, isRecoveryKeyCurrent,
    saveEncryptedData, loadEncryptedData, encryptForDB, decryptFromDB,
    createBackupKey, encryptWithBackupKey, encryptWithPassword, decryptWithPassword, base64ToBytes,
    generateSharedKey: generateKey, exportSharedKey: exportKey, importSharedKey: importKey,
    deriveSharedKeyFromPassphrase: (passphrase, projectId, isFormer = false) => derivePasswordKey(passphrase, toBytes(projectId), isFormer ? FORMER_PASSPHRASE_ITERATIONS : ITERATIONS),
    encryptWithSharedKey: encryptText, decryptWithSharedKey: decryptText, encryptBytesWithSharedKey, decryptBytesWithSharedKey,
    generateIdentityKeys, derivePairKey, generateSigningKeys, signText, verifyText, makeSpokenCode
  };
}());
