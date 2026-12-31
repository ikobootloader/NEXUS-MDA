// ══════════════════════════════════════════════════════════════
//  TASKMDA CRYPTO MODULE - AES-256-GCM Encryption
//  Chiffrement local des métadonnées utilisateur
//  Compatible avec TaskMDA Team Standalone
// ══════════════════════════════════════════════════════════════

(function() {
  'use strict';

  // ============================================================================
  // CONSTANTES
  // ============================================================================

  const STORAGE_KEY_ENCRYPTED = 'taskmda-team-encrypted-data';
  const SALT_KEY = 'taskmda-team-salt';
  const RECOVERY_KEY_BLOB = 'taskmda-team-recovery-blob';
  const ITER_COUNT = 600_000; // PBKDF2-SHA256 (recommandation OWASP actuelle) ; anciens comptes migrés au déverrouillage
  const LEGACY_ITERATION_CANDIDATES = [310_000, 250_000, 210_000, 200_000, 150_000, 100_000];
  // Nouveau mot de passe (création, changement, récupération). Un mot de passe existant plus court reste accepté
  // au déverrouillage, pour ne bloquer personne.
  const MIN_NEW_PASSWORD_LENGTH = 8;

  let cryptoKey = null; // Clé de chiffrement en mémoire uniquement
  let keyId = ''; // Sel de cette clé : il la désigne sans rien en dire
  /**
   * Fourni par l'application : la base locale, où `config` (`{ saltConfig, encrypted }`) accompagne les données.
   * - `readKeyConfig()`, `writeKeyConfig(config)` ;
   * - `reencrypt(encryptRow, config)` : rechiffre les données et enregistre `config`, en une seule transaction.
   */
  let localDatabase = null;

  // ============================================================================
  // CRYPTO — PBKDF2 → AES-256-GCM
  // ============================================================================

  async function deriveKey(password, salt, iterations = ITER_COUNT) {
    const raw = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: Math.max(50_000, Number(iterations) || ITER_COUNT), hash: 'SHA-256' },
      raw,
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    );
  }

  async function deriveRecoveryKey(recoveryCode, salt) {
    const raw = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(String(recoveryCode || '').trim()),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 210_000, hash: 'SHA-256' },
      raw,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function encrypt(data) {
    if (!cryptoKey) throw new Error('Crypto key not initialized');
    return encryptWithKey(data, cryptoKey);
  }

  async function encryptWithKey(data, key) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      new TextEncoder().encode(JSON.stringify(data))
    );
    return bufToHex(iv) + ':' + bufToHex(new Uint8Array(ct));
  }

  /** Données écrites avant le sel : si leur écriture échoue (quota), l'ancien couple reste en place. */
  function saveKeyConfig({ saltConfig, encrypted }) {
    localStorage.setItem(STORAGE_KEY_ENCRYPTED, encrypted);
    localStorage.setItem(SALT_KEY, JSON.stringify(saltConfig));
  }

  /**
   * Remplace la clé maître. Les données et la nouvelle configuration entrent ensemble dans la base ; avant, rien n'a changé,
   * et si l'application se ferme juste après, `restoreKeyConfig` termine à l'ouverture suivante.
   */
  async function changeKey(nextKey, salt, payload) {
    if (!localDatabase) throw new Error('Local database not registered: local data would become unreadable');
    const config = { saltConfig: buildSaltConfig(salt), encrypted: await encryptWithKey(payload, nextKey) };
    await localDatabase.reencrypt((row, idField) => encryptForDB(row, idField, nextKey), config);
    cryptoKey = nextKey;
    keyId = config.saltConfig.saltHex;
    saveKeyConfig(config);
  }

  async function restoreKeyConfig() {
    const config = await localDatabase?.readKeyConfig();
    const current = readJson(SALT_KEY);
    if (config && config.saltConfig.saltHex !== current?.saltHex && config.saltConfig.updatedAt > (current?.updatedAt || 0)) saveKeyConfig(config);
  }

  function readJson(storageKey) {
    try {
      return JSON.parse(localStorage.getItem(storageKey));
    } catch {
      return null;
    }
  }

  function parseStoredCipher(stored) {
    if (stored && typeof stored === 'object') {
      const ivHex = String(stored.iv || '').trim();
      const ctHex = String(stored.ct || stored.ciphertext || '').trim();
      if (ivHex && ctHex) return { ivHex, ctHex };
      throw new Error('Invalid encrypted payload object');
    }
    const raw = String(stored || '').trim();
    if (!raw) throw new Error('Empty encrypted payload');
    if (raw.startsWith('{') && raw.endsWith('}')) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          if (typeof parsed.encrypted === 'string') return parseStoredCipher(parsed.encrypted);
          if (typeof parsed.cipher === 'string') return parseStoredCipher(parsed.cipher);
          return parseStoredCipher(parsed);
        }
      } catch (_) {
        // fallback to colon format
      }
    }
    const sep = raw.indexOf(':');
    if (sep <= 0) throw new Error('Invalid encrypted payload format');
    const ivHex = raw.slice(0, sep).trim();
    const ctHex = raw.slice(sep + 1).trim();
    if (!ivHex || !ctHex) throw new Error('Invalid encrypted payload segments');
    return { ivHex, ctHex };
  }

  async function decrypt(stored, keyOverride = null) {
    const activeKey = keyOverride || cryptoKey;
    if (!activeKey) throw new Error('Crypto key not initialized');
    const { ivHex, ctHex } = parseStoredCipher(stored);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: hexToBuf(ivHex) },
      activeKey,
      hexToBuf(ctHex)
    );
    return JSON.parse(new TextDecoder().decode(plain));
  }

  async function encryptWithAesKey(data, key) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const payload = new TextEncoder().encode(JSON.stringify(data));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, payload);
    return { iv: bufToHex(iv), ct: bufToHex(new Uint8Array(ct)) };
  }

  async function decryptWithAesKey(stored, key) {
    const iv = hexToBuf(stored.iv || '');
    const ct = hexToBuf(stored.ct || '');
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    return JSON.parse(new TextDecoder().decode(plain));
  }

  // Sauvegardes exportées : chiffrées par un mot de passe d'export, indépendant de la session (lisibles sur un
  // poste neuf). PBKDF2-SHA256 (sel aléatoire) puis AES-256-GCM.
  const EXPORT_ITERATIONS = 600_000;
  // Bornes du nombre d'itérations lu dans un fichier importé : sans plafond, un fichier modifié peut occuper
  // un cœur processeur pendant des dizaines de minutes (jusqu'à ~4,3 milliards d'itérations).
  const IMPORT_MIN_ITERATIONS = 100_000;
  const IMPORT_MAX_ITERATIONS = 1_000_000;

  // Clé dérivée du mot de passe, conservable (chiffrée) pour sauvegarder sans le redemander.
  async function createBackupKey(password) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const key = await deriveKey(String(password || ''), salt, EXPORT_ITERATIONS);
    const raw = await crypto.subtle.exportKey('raw', key);
    return { keyHex: bufToHex(new Uint8Array(raw)), iterations: EXPORT_ITERATIONS, saltHex: bufToHex(salt) };
  }

  /** `data` : une valeur, ou des octets déjà compressés, écrits alors en base64 (`ctBase64`), un tiers plus court que l'hexadécimal. */
  async function encryptWithBackupKey(data, { keyHex, iterations, saltHex }) {
    const key = await crypto.subtle.importKey('raw', hexToBuf(keyHex), 'AES-GCM', false, ['encrypt']);
    if (data instanceof Uint8Array) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data));
      return { kdf: 'PBKDF2-SHA256', iterations, saltHex, iv: bufToHex(iv), ctBase64: bytesToBase64(ct) };
    }
    const { iv, ct } = await encryptWithAesKey(data, key);
    return { kdf: 'PBKDF2-SHA256', iterations, saltHex, iv, ct };
  }

  async function encryptWithPassword(data, password) {
    return encryptWithBackupKey(data, await createBackupKey(password));
  }

  async function decryptWithPassword(payload, password) {
    const iterations = Number(payload?.iterations) || EXPORT_ITERATIONS;
    if (!Number.isInteger(iterations) || iterations < IMPORT_MIN_ITERATIONS || iterations > IMPORT_MAX_ITERATIONS) {
      throw new Error('Invalid backup iteration count');
    }
    const key = await deriveKey(String(password || ''), hexToBuf(payload?.saltHex), iterations);
    if (payload?.ctBase64) return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: hexToBuf(payload.iv) }, key, base64ToBytes(payload.ctBase64)));
    return decryptWithAesKey({ iv: payload?.iv, ct: payload?.ct }, key);
  }

  function generateRecoveryCode() {
    const bytes = crypto.getRandomValues(new Uint8Array(12));
    const chunks = [];
    for (let i = 0; i < bytes.length; i += 3) {
      chunks.push(Array.from(bytes.slice(i, i + 3)).map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase());
    }
    return chunks.join('-');
  }

  async function setupRecoveryForCurrentKey() {
    if (!cryptoKey) throw new Error('Crypto key not initialized');
    const recoveryCode = generateRecoveryCode();
    const recoverySalt = crypto.getRandomValues(new Uint8Array(16));
    const recoveryKey = await deriveRecoveryKey(recoveryCode, recoverySalt);
    const rawKey = await crypto.subtle.exportKey('raw', cryptoKey);
    const wrapped = await encryptWithAesKey({
      keyHex: bufToHex(new Uint8Array(rawKey))
    }, recoveryKey);
    localStorage.setItem(RECOVERY_KEY_BLOB, JSON.stringify({
      version: 1,
      saltHex: bufToHex(recoverySalt),
      wrapped,
      forSalt: keyId
    }));
    return recoveryCode;
  }

  /** La clé de récupération ouvre-t-elle à coup sûr les données actuelles ? Celles d'avant décembre 2026 ne le disent pas. */
  const isRecoveryKeyCurrent = () => readJson(RECOVERY_KEY_BLOB)?.forSalt === keyId;

  /**
   * Clé maître remplacée sans que la personne ait rien demandé : sa clé de récupération n'est pas connue ici, et ouvre
   * toujours l'ancienne clé maître. Celle-ci ouvre donc la nouvelle (`links`, un maillon par remplacement).
   */
  async function linkRecoveryKey(previousKey, previousKeyId) {
    const blob = readJson(RECOVERY_KEY_BLOB);
    if (!blob) return;
    const keyHex = bufToHex(new Uint8Array(await crypto.subtle.exportKey('raw', cryptoKey)));
    const links = [...(blob.links || []), await encryptWithAesKey({ keyHex }, previousKey)];
    localStorage.setItem(RECOVERY_KEY_BLOB, JSON.stringify({ ...blob, links, ...(blob.forSalt === previousKeyId && { forSalt: keyId }) }));
  }

  const importMasterKey = (keyHex) => crypto.subtle.importKey('raw', hexToBuf(keyHex), { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);

  async function rotatePassword(newPassword) {
    if (!cryptoKey) throw new Error('Crypto key not initialized');
    const pwd = String(newPassword || '');
    if (pwd.length < MIN_NEW_PASSWORD_LENGTH) throw new Error(`Le mot de passe doit contenir au moins ${MIN_NEW_PASSWORD_LENGTH} caractères`);
    const payload = await loadEncryptedData();
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const nextKey = await deriveKey(pwd, salt, ITER_COUNT);
    await changeKey(nextKey, salt, payload || { config: {}, version: '1.0-encrypted', updatedAt: Date.now() });
    const recoveryCode = await setupRecoveryForCurrentKey();
    return { recoveryCode };
  }

  async function recoverAccessWithRecoveryCode(recoveryCode, newPassword) {
    const blobRaw = localStorage.getItem(RECOVERY_KEY_BLOB);
    if (!blobRaw) throw new Error('Aucune clé de récupération enregistrée');
    const blob = JSON.parse(blobRaw);
    const recoverySalt = hexToBuf(String(blob?.saltHex || ''));
    const recoveryKey = await deriveRecoveryKey(recoveryCode, recoverySalt);
    const unwrapped = await decryptWithAesKey(blob.wrapped, recoveryKey);
    const rawHex = String(unwrapped?.keyHex || '').trim();
    if (!rawHex) throw new Error('Clé de récupération invalide');
    try {
      cryptoKey = await importMasterKey(rawHex);
      for (const link of blob.links || []) cryptoKey = await importMasterKey((await decryptWithAesKey(link, cryptoKey)).keyHex);
      await restoreKeyConfig();
      await loadEncryptedData();
      return await rotatePassword(newPassword);
    } catch (error) {
      lock();
      throw error;
    }
  }

  async function verifyPassword(password) {
    const saltConfig = parseSaltConfig(localStorage.getItem(SALT_KEY));
    if (!saltConfig?.saltHex) return false;
    const encrypted = localStorage.getItem(STORAGE_KEY_ENCRYPTED);
    if (!encrypted) return false;
    try {
      await decryptWithPasswordCandidates(password, saltConfig, encrypted);
      return true;
    } catch {
      return false;
    }
  }

  function bytesToBase64(bytes) {
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    return btoa(binary);
  }

  function base64ToBytes(text) {
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  }

  const HEX_DIGITS = new TextEncoder().encode('0123456789abcdef');
  // Passe par un tableau d'octets : la sauvegarde automatique convertit plusieurs Mo sans figer l'écran.
  function bufToHex(b) {
    const out = new Uint8Array(b.length * 2);
    for (let i = 0; i < b.length; i += 1) {
      out[i * 2] = HEX_DIGITS[b[i] >> 4];
      out[i * 2 + 1] = HEX_DIGITS[b[i] & 15];
    }
    return new TextDecoder().decode(out);
  }

  const HEX_VALUES = new Int8Array(128).fill(-1);
  [...'0123456789abcdef'].forEach((digit, value) => { HEX_VALUES[digit.charCodeAt(0)] = HEX_VALUES[digit.toUpperCase().charCodeAt(0)] = value; });

  function hexToBuf(h) {
    const raw = String(h || '').trim();
    const a = new Uint8Array(raw.length >> 1);
    let isValid = raw.length > 0 && raw.length % 2 === 0;
    for (let i = 0; isValid && i < a.length; i += 1) {
      const high = HEX_VALUES[raw.charCodeAt(i * 2)];
      const low = HEX_VALUES[raw.charCodeAt(i * 2 + 1)];
      isValid = high >= 0 && low >= 0;
      a[i] = high * 16 + low;
    }
    if (!isValid) throw new Error('Invalid hex payload');
    return a;
  }

  function parseSaltConfig(raw) {
    const value = String(raw || '').trim();
    if (!value) return null;
    if (value.startsWith('{') && value.endsWith('}')) {
      try {
        const parsed = JSON.parse(value);
        const saltHex = String(parsed?.saltHex || '').trim();
        const iter = Number(parsed?.iter || parsed?.iterations || 0);
        if (!saltHex) return null;
        return {
          saltHex,
          iterations: Number.isFinite(iter) && iter >= 50_000 ? iter : null,
          encoded: true
        };
      } catch (_) {
        // fallback below
      }
    }
    return { saltHex: value, iterations: null, encoded: false };
  }

  const buildSaltConfig = (salt) => ({ version: 1, saltHex: bufToHex(salt), iter: ITER_COUNT, updatedAt: Date.now() });

  function buildIterationCandidates(primary) {
    const all = [Number(primary) || 0, ITER_COUNT, ...LEGACY_ITERATION_CANDIDATES];
    return [...new Set(all.filter((n) => Number.isFinite(n) && n >= 50_000))];
  }

  async function decryptWithPasswordCandidates(password, saltConfig, encryptedPayload) {
    const salt = hexToBuf(String(saltConfig?.saltHex || ''));
    const iterationsList = buildIterationCandidates(saltConfig?.iterations);
    let lastError = null;
    for (const iter of iterationsList) {
      try {
        const key = await deriveKey(password, salt, iter);
        const data = await decrypt(encryptedPayload, key);
        return { key, data, iter };
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError || new Error('Unable to decrypt payload with candidate key parameters');
  }

  // ============================================================================
  // STOCKAGE CHIFFRÉ
  // ============================================================================

  async function saveEncryptedData(dataToEncrypt) {
    if (!cryptoKey) {
      console.error('Cannot save: crypto key not initialized');
      return;
    }

    const encrypted = await encrypt(dataToEncrypt);
    localStorage.setItem(STORAGE_KEY_ENCRYPTED, encrypted);
  }

  async function loadEncryptedData() {
    const encrypted = localStorage.getItem(STORAGE_KEY_ENCRYPTED);
    if (!encrypted) {
      return null; // Pas de données chiffrées
    }

    return await decrypt(encrypted);
  }

  // ============================================================================
  // ÉCRAN DE VERROUILLAGE
  // ============================================================================

  function showLockScreen(mode) {
    const screen = document.getElementById('lockScreen');
    if (!screen) {
      console.error('Lock screen element not found');
      return;
    }

    screen.dataset.mode = mode;

    const lockError = document.getElementById('lockError');
    if (lockError) {
      lockError.textContent = '';
      lockError.classList.add('hidden');
    }

    const lockPassword = document.getElementById('lockPassword');
    const lockConfirm = document.getElementById('lockConfirm');

    if (lockPassword) lockPassword.value = '';
    if (lockConfirm) lockConfirm.value = '';

    const lockBtn = document.getElementById('lockBtn');
    const lockIcon = lockBtn?.querySelector('.material-symbols-outlined');
    const lockText = lockBtn?.querySelector('span:last-child');
    const forgotBtn = document.getElementById('lockForgotBtn');
    document.getElementById('lock-restore-wrap')?.classList.toggle('hidden', mode !== 'create');

    if (mode === 'create') {
      const lockTitle = document.getElementById('lockTitle');
      const lockSub = document.getElementById('lockSub');
      const lockConfirmWrap = document.getElementById('lockConfirmWrap');

      if (lockTitle) lockTitle.textContent = 'Créer un mot de passe';
      if (lockSub) lockSub.textContent = 'Vos données seront chiffrées (AES-256-GCM). Sans ce mot de passe, elles sont illisibles.';
      if (lockConfirmWrap) lockConfirmWrap.classList.remove('hidden');
      if (lockIcon) lockIcon.textContent = 'lock_open';
      if (lockText) lockText.textContent = 'Créer & déverrouiller';
      if (forgotBtn) forgotBtn.classList.add('hidden');
    } else {
      const lockTitle = document.getElementById('lockTitle');
      const lockSub = document.getElementById('lockSub');
      const lockConfirmWrap = document.getElementById('lockConfirmWrap');

      if (lockTitle) lockTitle.textContent = 'Déverrouiller';
      if (lockSub) lockSub.textContent = 'Entrez votre mot de passe pour déchiffrer vos données localement.';
      if (lockConfirmWrap) lockConfirmWrap.classList.add('hidden');
      if (lockIcon) lockIcon.textContent = 'lock_open';
      if (lockText) lockText.textContent = 'Déverrouiller';
      if (forgotBtn) forgotBtn.classList.remove('hidden');
    }

    screen.classList.remove('hidden');
    screen.classList.add('flex');
    setTimeout(() => lockPassword?.focus(), 150);
  }

  function hideLockScreen() {
    const screen = document.getElementById('lockScreen');
    if (screen) {
      screen.classList.add('hidden');
      screen.classList.remove('flex');
    }
  }

  function lock() {
    cryptoKey = null;
    keyId = '';
  }

  // Une seule soumission à la fois : chaque clic lance des dérivations PBKDF2 coûteuses (jusqu'à 7 sur mauvais
  // mot de passe), et deux soumissions simultanées pourraient lancer deux migrations de clé.
  let passwordSubmissionRunning = false;

  async function submitPassword(onSuccess) {
    if (passwordSubmissionRunning) return;
    passwordSubmissionRunning = true;
    const lockBtn = document.getElementById('lockBtn');
    if (lockBtn) lockBtn.disabled = true;
    try {
      await processPasswordSubmission(onSuccess);
    } finally {
      passwordSubmissionRunning = false;
      if (lockBtn) lockBtn.disabled = false;
    }
  }

  async function processPasswordSubmission(onSuccess) {
    const lockError = document.getElementById('lockError');
    const lockPassword = document.getElementById('lockPassword');
    const lockConfirm = document.getElementById('lockConfirm');
    const lockScreen = document.getElementById('lockScreen');

    if (!lockPassword || !lockScreen) {
      console.error('Lock screen elements not found');
      return;
    }

    const pwd = lockPassword.value;
    const mode = lockScreen.dataset.mode;

    const minLength = mode === 'create' ? MIN_NEW_PASSWORD_LENGTH : 4;
    if (pwd.length < minLength) {
      if (lockError) {
        lockError.textContent = `❌ Le mot de passe doit contenir au moins ${minLength} caractères`;
        lockError.classList.remove('hidden');
      }
      return;
    }

    if (mode === 'create') {
      const confirm = lockConfirm?.value || '';
      if (pwd !== confirm) {
        if (lockError) {
          lockError.textContent = '❌ Les mots de passe ne correspondent pas';
          lockError.classList.remove('hidden');
        }
        return;
      }

      // Create new encryption key
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const firstKey = await deriveKey(pwd, salt, ITER_COUNT);
      const config = {
        saltConfig: buildSaltConfig(salt),
        encrypted: await encryptWithKey({ config: {}, version: '1.0-encrypted', createdAt: Date.now() }, firstKey)
      };
      saveKeyConfig(config);
      await localDatabase?.writeKeyConfig(config);
      cryptoKey = firstKey;
      keyId = config.saltConfig.saltHex;

      const recoveryCode = await setupRecoveryForCurrentKey();

      hideLockScreen();

      // Call success callback if provided
      if (typeof onSuccess === 'function') {
        onSuccess({ isNewUser: true, recoveryCode });
      }
    } else {
      // Unlock existing data
      await restoreKeyConfig();
      const saltConfig = parseSaltConfig(localStorage.getItem(SALT_KEY));
      if (!saltConfig?.saltHex) {
        if (lockError) {
          lockError.textContent = '❌ Aucune donnée chiffrée trouvée';
          lockError.classList.remove('hidden');
        }
        return;
      }

      try {
        const encryptedPayload = localStorage.getItem(STORAGE_KEY_ENCRYPTED);
        if (!encryptedPayload) {
          throw new Error('Encrypted payload missing');
        }
        const unlocked = await decryptWithPasswordCandidates(pwd, saltConfig, encryptedPayload);
        cryptoKey = unlocked.key;
        keyId = saltConfig.saltHex;
        const decryptedData = unlocked.data;
        if ((await localDatabase?.readKeyConfig())?.saltConfig.saltHex !== keyId) {
          await localDatabase?.writeKeyConfig({ saltConfig: { ...readJson(SALT_KEY), saltHex: keyId }, encrypted: encryptedPayload });
        }

        const shouldMigrateSaltEncoding = !saltConfig.encoded;
        const shouldMigrateIterations = Number(unlocked.iter || 0) !== ITER_COUNT;
        if (shouldMigrateSaltEncoding || shouldMigrateIterations) {
          // Migration facultative : en cas d'échec, le déverrouillage continue avec la clé actuelle.
          try {
            const [previousKey, previousKeyId] = [cryptoKey, keyId];
            const freshSalt = crypto.getRandomValues(new Uint8Array(16));
            await changeKey(await deriveKey(pwd, freshSalt, ITER_COUNT), freshSalt, decryptedData);
            await linkRecoveryKey(previousKey, previousKeyId);
          } catch (migrationError) {
            console.warn('Key parameters migration skipped:', migrationError);
          }
        }

        hideLockScreen();

        // Call success callback if provided
        if (typeof onSuccess === 'function') {
          onSuccess({ isNewUser: false, data: decryptedData });
        }
      } catch (e) {
        const msg = String(e?.message || '').toLowerCase();
        const isDecryptError = e && (
          e.name === 'OperationError' ||
          e.name === 'DataError' ||
          e.name === 'SyntaxError' ||
          e.name === 'TypeError' ||
          msg.includes('invalid encrypted payload') ||
          msg.includes('unable to decrypt payload') ||
          msg.includes('invalid hex payload')
        );
        if (!isDecryptError) {
          console.error('Decryption error:', e);
        }
        if (lockError) {
          lockError.textContent = isDecryptError
            ? '❌ Mot de passe incorrect ou données chiffrées incompatibles'
            : '❌ Erreur de déchiffrement';
          lockError.classList.remove('hidden');
        }
        lock();
      }
    }
  }

  // ============================================================================
  // EVENT LISTENERS
  // ============================================================================

  function initCryptoUI() {
    // Toggle password visibility
    const toggleBtn = document.getElementById('toggleLockPassword');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        const input = document.getElementById('lockPassword');
        const icon = toggleBtn.querySelector('.material-symbols-outlined');
        if (input && icon) {
          if (input.type === 'password') {
            input.type = 'text';
            icon.textContent = 'visibility_off';
          } else {
            input.type = 'password';
            icon.textContent = 'visibility';
          }
        }
      });
    }

    // Enter key support on password field
    const lockPassword = document.getElementById('lockPassword');
    if (lockPassword) {
      lockPassword.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const mode = document.getElementById('lockScreen')?.dataset.mode;
          if (mode === 'create') {
            document.getElementById('lockConfirm')?.focus();
          } else {
            document.getElementById('lockBtn')?.click();
          }
        }
      });
    }

    // Enter key support on confirm field
    const lockConfirm = document.getElementById('lockConfirm');
    if (lockConfirm) {
      lockConfirm.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          document.getElementById('lockBtn')?.click();
        }
      });
    }

    const forgotBtn = document.getElementById('lockForgotBtn');
    if (forgotBtn) {
      forgotBtn.addEventListener('click', async () => {
        try {
          const answer = await window.TaskMDAUI.ask({
            title: 'Mot de passe oublié',
            fields: [
              { name: 'code', label: 'Clé de récupération', required: true },
              { name: 'password', label: `Nouveau mot de passe (${MIN_NEW_PASSWORD_LENGTH} caractères minimum)`, type: 'password', required: true, minlength: MIN_NEW_PASSWORD_LENGTH },
              { name: 'confirmation', label: 'Confirmez le nouveau mot de passe', type: 'password', required: true }
            ],
            validate: ({ password, confirmation }) => (password === confirmation ? '' : 'Les mots de passe ne correspondent pas'),
            confirmLabel: "Retrouver l'accès"
          });
          if (!answer) return;
          const result = await recoverAccessWithRecoveryCode(answer.code, answer.password);
          await window.TaskMDAUI.ask({
            title: 'Accès restauré',
            text: "Voici votre nouvelle clé de récupération : l'ancienne ne fonctionne plus. Conservez-la hors ligne.",
            fields: [{ name: 'code', label: 'Clé', value: result.recoveryCode, readonly: true }],
            confirmLabel: "J'ai noté la clé",
            cancelLabel: ''
          });
          hideLockScreen();
          window.dispatchEvent(new CustomEvent('taskmda-crypto-recovered'));
        } catch (error) {
          const lockError = document.getElementById('lockError');
          if (lockError) {
            lockError.textContent = '❌ Clé de récupération invalide';
            lockError.classList.remove('hidden');
          }
        }
      });
    }
  }

  // ============================================================================
  // CHIFFREMENT INDEXEDDB
  // ============================================================================

  /**
   * Chiffre un objet pour IndexedDB
   * Conserve l'ID en clair pour l'indexation, chiffre le reste dans _encrypted
   */
  async function encryptForDB(obj, idField, key = cryptoKey) {
    if (!key) {
      throw new Error('Crypto key not initialized');
    }

    const id = obj[idField];
    if (!id) {
      throw new Error(`Missing ID field: ${idField}`);
    }

    // Créer une copie pour ne pas modifier l'original
    const toEncrypt = { ...obj };
    delete toEncrypt[idField];

    const encrypted = await encryptWithKey(toEncrypt, key);

    return {
      [idField]: id,
      _encrypted: encrypted,
      _isEncrypted: true
    };
  }

  /**
   * Déchiffre un objet depuis IndexedDB
   */
  async function decryptFromDB(obj, idField) {
    if (!obj) return null;

    // Si l'objet n'est pas chiffré, le retourner tel quel (compatibilité)
    if (!obj._isEncrypted) {
      return obj;
    }

    if (!cryptoKey) {
      throw new Error('Crypto key not initialized - cannot decrypt');
    }

    return { [idField]: obj[idField], ...await decrypt(obj._encrypted) }; // l'identifiant en premier, comme avant le chiffrement
  }

  // ============================================================================
  // CHIFFREMENT E2E POUR PROJETS PARTAGÉS
  // ============================================================================

  /**
   * Génère une nouvelle clé de partage pour un projet
   */
  async function generateSharedKey() {
    return await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      true, // extractable
      ['encrypt', 'decrypt']
    );
  }

  /**
   * Exporte une clé de partage en hex
   */
  async function exportSharedKey(key) {
    const raw = await crypto.subtle.exportKey('raw', key);
    return bufToHex(new Uint8Array(raw));
  }

  /**
   * Importe une clé de partage depuis hex
   */
  async function importSharedKey(hexKey) {
    const raw = hexToBuf(hexKey);
    return await crypto.subtle.importKey(
      'raw',
      raw,
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    );
  }

  /**
   * Dérive une clé de partage depuis une passphrase
   * Utilise projectId comme salt pour garantir une clé unique par projet
   */
  async function deriveSharedKeyFromPassphrase(passphrase, projectId) {
    const salt = new TextEncoder().encode(projectId);

    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(passphrase),
      'PBKDF2',
      false,
      ['deriveKey']
    );

    return await crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: salt,
        iterations: 100000,
        hash: 'SHA-256'
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    );
  }

  /**
   * Déchiffre des données avec une clé partagée
   */
  async function decryptWithSharedKey(encrypted, sharedKey) {
    const [ivHex, ctHex] = encrypted.split(':');
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: hexToBuf(ivHex) },
      sharedKey,
      hexToBuf(ctHex)
    );
    return JSON.parse(new TextDecoder().decode(decrypted));
  }

  /**
   * Chiffre les octets d'un fichier avec une clé partagée : vecteur d'initialisation, puis contenu.
   */
  async function encryptBytesWithSharedKey(bytes, sharedKey) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    return new Blob([iv, await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, sharedKey, bytes)]);
  }

  async function decryptBytesWithSharedKey(bytes, sharedKey) {
    const data = new Uint8Array(bytes);
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.subarray(0, 12) }, sharedKey, data.subarray(12));
  }

  const ECDH_CURVE = { name: 'ECDH', namedCurve: 'P-256' };

  /**
   * Clés personnelles servant aux invitations : la clé publique est diffusée à l'équipe, la clé privée reste sur ce poste.
   */
  async function generateIdentityKeys() {
    const { privateKey, publicKey } = await crypto.subtle.generateKey(ECDH_CURVE, true, ['deriveBits']);
    return {
      privateKey: await crypto.subtle.exportKey('jwk', privateKey),
      publicKey: bufToHex(new Uint8Array(await crypto.subtle.exportKey('raw', publicKey)))
    };
  }

  /**
   * Clé propre à deux personnes : chacune l'obtient avec sa clé privée et la clé publique de l'autre, et elles seules.
   * `purpose` : une clé différente pour chaque usage.
   */
  async function derivePairKey(privateKeyJwk, publicKeyHex, purpose = 'taskmda-invitation') {
    const privateKey = await crypto.subtle.importKey('jwk', privateKeyJwk, ECDH_CURVE, false, ['deriveBits']);
    const publicKey = await crypto.subtle.importKey('raw', hexToBuf(publicKeyHex), ECDH_CURVE, false, []);
    const secret = await crypto.subtle.deriveBits({ name: 'ECDH', public: publicKey }, privateKey, 256);
    const material = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: new TextEncoder().encode(purpose) },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  const SIGN_CURVE = { name: 'ECDSA', namedCurve: 'P-256' };
  const SIGN_HASH = { name: 'ECDSA', hash: 'SHA-256' };

  /** Clés de signature d'une personne : la clé publique (`signKey`) est diffusée, la clé privée reste sur ce poste. */
  async function generateSigningKeys() {
    const { privateKey, publicKey } = await crypto.subtle.generateKey(SIGN_CURVE, true, ['sign', 'verify']);
    return {
      signPrivateKey: await crypto.subtle.exportKey('jwk', privateKey),
      signKey: bufToHex(new Uint8Array(await crypto.subtle.exportKey('raw', publicKey)))
    };
  }

  async function signText(text, signPrivateKey) {
    const key = await crypto.subtle.importKey('jwk', signPrivateKey, SIGN_CURVE, false, ['sign']);
    return bufToHex(new Uint8Array(await crypto.subtle.sign(SIGN_HASH, key, new TextEncoder().encode(text))));
  }

  async function verifyText(text, signature, signKey) {
    const key = await crypto.subtle.importKey('raw', hexToBuf(signKey), SIGN_CURVE, false, ['verify']);
    return crypto.subtle.verify(SIGN_HASH, key, hexToBuf(signature), new TextEncoder().encode(text));
  }

  // ============================================================================
  // API PUBLIQUE
  // ============================================================================

  window.TaskMDACrypto = {
    // Fonctions de chiffrement localStorage
    saveEncryptedData,
    loadEncryptedData,

    // Fonctions de chiffrement IndexedDB
    encryptForDB,
    decryptFromDB,

    // Fonctions bas niveau (pour usage avancé)
    encrypt,
    decrypt,

    // Sauvegardes exportées (mot de passe d'export)
    encryptWithPassword,
    decryptWithPassword,
    createBackupKey,
    encryptWithBackupKey,
    base64ToBytes,

    // Gestion de l'écran de verrouillage
    showLockScreen,
    submitPassword,
    rotatePassword,
    setupRecoveryForCurrentKey,
    verifyPassword,
    isRecoveryKeyCurrent,
    useLocalDatabase(database) {
      localDatabase = database;
    },

    // Clé de cette session, et onglet dont le mot de passe vient d'être changé ailleurs
    getKeyId: () => keyId,
    isSaltKey: (storageKey) => storageKey === SALT_KEY,

    // Initialisation de l'UI
    initCryptoUI,

    // Vérifier si un salt existe (= mot de passe configuré)
    hasSalt() {
      return !!localStorage.getItem(SALT_KEY);
    },

    hasRecoveryKey() {
      return !!localStorage.getItem(RECOVERY_KEY_BLOB);
    },

    // Vérifier si la clé crypto est initialisée
    isUnlocked() {
      return cryptoKey !== null;
    },

    lock,

    // Chiffrement E2E pour projets partagés
    generateSharedKey,
    exportSharedKey,
    importSharedKey,
    deriveSharedKeyFromPassphrase,
    encryptWithSharedKey: encryptWithKey,
    decryptWithSharedKey,
    encryptBytesWithSharedKey,
    decryptBytesWithSharedKey,
    generateIdentityKeys,
    derivePairKey,
    generateSigningKeys,
    signText,
    verifyText
  };

  // Log de chargement
  console.log('🔒 TaskMDA Crypto Module loaded');
})();
