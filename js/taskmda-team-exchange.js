/**
 * Échanges de l'équipe hors projet (messages, fil d'info, Workflow) dans le dossier partagé : un fichier par élément,
 * dans `global/<canal>/events`, toujours chiffré : sans mot de passe d'équipe, rien n'est écrit. Une clé aléatoire protège les données,
 * et le dossier n'en contient qu'une copie chiffrée par le mot de passe (`config/team-key.json`). Changer le mot de passe change
 * aussi la clé : tout est chiffré de nouveau, et qui n'a que l'ancienne ne lit plus rien et n'est plus lu.
 */
(function (global) {
  'use strict';

  const KEY_FILE = 'team-key.json';
  const KEY_TYPE = 'taskmda_team_key';
  const RECHECK_MS = 2000;
  const MAX_ATTEMPTS = 3;
  const FILES_READ_TOGETHER = 16;

  /**
   * - `getRoot()`, `getFolderName()` : dossier relié ;
   * - `readKey(folder)`, `findKey(keyId)`, `saveKey(record)` : clé conservée, chiffrée, sur ce poste ;
   * - `channels[nom]` : `type` et `idOf(payload)` ; `immutable` si un fichier n'est jamais modifié ; `resend(payload)` renvoie
   *   la version locale d'un élément écrit par la personne connectée, ou `false` s'il n'est pas d'elle ; `sealedOnly` pour un
   *   canal qui n'a jamais eu d'élément en clair, où chaque élément garde le même fichier ;
   * - `sign(name, payload)` : signature de la personne connectée, ou `null` ; `verify(name, payload, signature)` : contenu à
   *   lire, ou `null` s'il est mis de côté ;
   * - `isUnsafe(path, payload)` ; `onStateChange(state)` ; `onPlainIgnored()`.
   *
   * États : `none` (pas de mot de passe d'équipe : rien ne s'écrit, et les éléments en clair d'avant 2027 se lisent encore), `ready`, `locked` (mot de passe à saisir), `unknown` (pas encore lu).
   */
  function createModule(opts) {
    const { channels, crypto } = opts;
    let status = { state: 'unknown' };
    let checkedAt = 0;
    const readFiles = new Map();
    const heldFiles = new Set();
    const failures = new Map(); // chemin -> essais

    const parse = (text) => {
      try {
        return JSON.parse(text);
      } catch {
        return null;
      }
    };

    async function writeText(fileHandle, text) {
      const writable = await fileHandle.createWritable();
      await writable.write(text);
      await writable.close();
    }

    async function openEvents(name) {
      const root = await opts.getRoot().getDirectoryHandle('global', { create: true });
      const channel = await root.getDirectoryHandle(name, { create: true });
      return channel.getDirectoryHandle('events', { create: true });
    }

    async function listEntries(name) {
      const entries = [];
      for await (const entry of (await openEvents(name)).values()) {
        if (entry.kind === 'file' && entry.name.endsWith('.json')) entries.push(entry);
      }
      return entries;
    }

    // ------------------------------------------------------------- Protection

    const openConfig = () => opts.getRoot().getDirectoryHandle('config', { create: true });

    /** `null` si le dossier n'a pas de fichier de protection ; `{}` s'il est illisible. Un dossier injoignable est une erreur. */
    async function readKeyFile() {
      const config = await openConfig();
      try {
        const file = await (await config.getFileHandle(KEY_FILE)).getFile();
        const content = parse(await file.text());
        return content?.type === KEY_TYPE && content.keyId && content.wrapped ? content : {};
      } catch (error) {
        if (error?.name === 'NotFoundError') return null;
        throw error;
      }
    }

    async function writeKeyFile({ keyId, wrapped, convertedAt, resealedAt }) {
      const handle = await (await openConfig()).getFileHandle(KEY_FILE, { create: true });
      await writeText(handle, JSON.stringify({ type: KEY_TYPE, version: 1, keyId, wrapped, convertedAt, resealedAt }));
    }

    function setStatus(next) {
      const changed = next.state !== status.state || next.keyId !== status.keyId;
      status = next;
      checkedAt = Date.now();
      if (!changed) return;
      readFiles.clear();
      heldFiles.clear();
      opts.onStateChange(next.state);
    }

    /** Relit la protection du dossier. Si son fichier a disparu, il est rétabli : aucun retour aux envois en clair. */
    async function refresh() {
      let record = await opts.readKey(opts.getFolderName());
      let file = await readKeyFile();
      const known = !record && file?.keyId && await opts.findKey(file.keyId);
      if (known) { // même dossier, sous un nouveau nom
        record = { ...known, folder: opts.getFolderName() };
        await opts.saveKey(record);
      }
      // Fichier illisible, ou remplacé par celui d'un ancien mot de passe.
      if (record && file && (!file.keyId || record.formerKeys?.some(({ keyId }) => keyId === file.keyId))) file = null;
      if (record && !file) {
        file = record;
        await writeKeyFile(record);
      }
      if (!file) return setStatus({ state: 'none' });
      if (record?.keyId !== file.keyId) return setStatus({ state: 'locked', keyId: file.keyId, file });
      const current = { ...record, wrapped: file.wrapped, convertedAt: record.convertedAt || file.convertedAt || null, resealedAt: record.resealedAt || file.resealedAt || null };
      if (JSON.stringify(current) !== JSON.stringify(record)) await opts.saveKey(current);
      const key = status.keyId === current.keyId && status.key ? status.key : await crypto.importSharedKey(current.keyHex);
      const formerKeys = status.keyId === current.keyId && status.formerKeys
        ? status.formerKeys
        : new Map(await Promise.all((current.formerKeys || []).map(async ({ keyId, keyHex }) => [keyId, await crypto.importSharedKey(keyHex)])));
      return setStatus({ state: 'ready', keyId: current.keyId, key, formerKeys, record: current });
    }

    /** À appeler au changement de dossier. */
    function reset() {
      status = { state: 'unknown' };
      checkedAt = 0;
      readFiles.clear();
      heldFiles.clear();
    }

    /** Protège le dossier par un mot de passe, ou change ce mot de passe et la clé : chacun devra saisir le nouveau. */
    async function protect(password) {
      await refresh();
      if (status.state === 'locked') return false;
      const { record } = status;
      const keyHex = await crypto.exportSharedKey(await crypto.generateSharedKey());
      const formerKeys = record ? [{ keyId: record.keyId, keyHex: record.keyHex }, ...(record.formerKeys || [])] : [];
      const next = {
        keyId: opts.uuid(), keyHex, formerKeys, convertedAt: record?.convertedAt || null, resealedAt: null,
        folder: opts.getFolderName(), wrapped: await crypto.encryptWithPassword({ keyHex, formerKeys }, password)
      };
      await opts.saveKey(next);
      await writeKeyFile(next);
      await refresh();
      await convert();
      return status.state === 'ready';
    }

    /** Renvoie `false` si le mot de passe ne convient pas. */
    async function unlock(password) {
      await refresh();
      if (status.state !== 'locked') return status.state === 'ready';
      const { keyId, wrapped, convertedAt = null, resealedAt = null } = status.file;
      let keyHex;
      let formerKeys;
      try {
        ({ keyHex, formerKeys = [] } = await crypto.decryptWithPassword(wrapped, password));
      } catch {
        return false;
      }
      await opts.saveKey({ keyId, keyHex, formerKeys, convertedAt, resealedAt, folder: opts.getFolderName(), wrapped });
      await refresh();
      return status.state === 'ready';
    }

    /** État du dossier, clé d'équipe et clés d'avant, pour les fichiers hors projet. */
    async function getKey() {
      if (Date.now() - checkedAt > RECHECK_MS) await refresh();
      return { state: status.state, key: status.key || null, formerKeys: [...(status.formerKeys?.values() || [])] };
    }

    /** Contenu d'un fichier à chiffrer de nouveau : encore en clair, ou sous une clé d'avant. Sinon `null`. */
    async function readUnconverted(name, content) {
      const { type, sealedOnly } = channels[name];
      if (content?.type !== type) return null;
      if (content.payload) return sealedOnly || status.record.convertedAt ? null : content;
      const key = status.formerKeys.get(content.keyId);
      const opened = key && await crypto.decryptWithSharedKey(content.encrypted, key).catch(() => null);
      return opened?.type === type ? opened : null;
    }

    async function convertFile(name, entry) {
      for (;;) {
        const file = await entry.getFile();
        const content = await readUnconverted(name, parse(await file.text()));
        if (!content) return;
        const sealed = await seal(name, content.payload, content.signature);
        // Modifié entre-temps par un collègue : on repart de sa version.
        if ((await entry.getFile()).lastModified !== file.lastModified) continue;
        await writeText(entry, sealed);
        return;
      }
    }

    async function convertAll() {
      for (const name of Object.keys(channels)) {
        const entries = await listEntries(name);
        for (let start = 0; start < entries.length; start += FILES_READ_TOGETHER) {
          await Promise.all(entries.slice(start, start + FILES_READ_TOGETHER).map((entry) => convertFile(name, entry)));
        }
      }
    }

    const isConverted = () => status.state !== 'ready' || (status.record.convertedAt && (status.record.resealedAt || !status.formerKeys.size));

    /**
     * Chiffre avec la clé actuelle ce qui est encore en clair (`convertedAt`, une fois terminé) ou sous une clé d'avant
     * (`resealedAt`). Ensuite, tout nouveau fichier en clair ou sous une clé d'avant est écarté.
     */
    async function convert() {
      if (isConverted()) return;
      await navigator.locks.request('taskmda-team-key', async () => {
        await refresh();
        if (isConverted()) return;
        await convertAll();
        if (status.formerKeys.size) {
          // Un collègue a pu écrire avec l'ancienne clé, le temps que son poste apprenne le changement.
          await new Promise((resolve) => { setTimeout(resolve, 2 * RECHECK_MS); });
          await convertAll();
        }
        const now = Date.now();
        const done = { ...status.record, convertedAt: status.record.convertedAt || now, resealedAt: status.formerKeys.size ? now : null };
        await writeKeyFile(done);
        await opts.saveKey(done);
        await refresh();
      });
    }

    // -------------------------------------------------------- Lecture, écriture

    async function seal(name, payload, signature) {
      const { type } = channels[name];
      const encrypted = await crypto.encryptWithSharedKey({ type, payload, signature }, status.key);
      return JSON.stringify({ type, version: 2, keyId: status.keyId, encrypted });
    }

    /** Écrit un élément ; `false` s'il doit attendre (dossier injoignable, mot de passe à choisir ou à saisir). */
    async function write(name, payload) {
      if (!opts.getRoot()) return false;
      try {
        if (Date.now() - checkedAt > RECHECK_MS) await refresh();
        const { idOf, sealedOnly } = channels[name];
        if (status.state !== 'ready') return false;
        const fileName = `${sealedOnly ? '' : `${Number(payload.createdAt || Date.now())}_`}${idOf(payload)}.json`;
        await writeText(await (await openEvents(name)).getFileHandle(fileName, { create: true }), await seal(name, payload, await opts.sign(name, payload) || undefined));
        return true;
      } catch (error) {
        console.warn('Team exchange write failed:', name, error);
        return false;
      }
    }

    async function openContent(name, text) {
      const { type, resend, sealedOnly } = channels[name];
      const content = parse(text);
      if (content?.type !== type) return null;
      if (content.encrypted) {
        const isCurrent = content.keyId === status.keyId;
        const key = isCurrent ? status.key : status.formerKeys?.get(content.keyId);
        if (status.state !== 'ready' || !key) return null;
        try {
          const opened = await crypto.decryptWithSharedKey(content.encrypted, key);
          if (opened.type !== type) return null;
          if (isCurrent || !status.record.resealedAt) return opened;
          await resend?.(opened.payload);
          return null;
        } catch (error) {
          console.warn('Team exchange unreadable:', name, error);
          return null;
        }
      }
      if (!content.payload || sealedOnly) return null;
      if (status.state === 'locked' ? !status.file.convertedAt : !status.record?.convertedAt) return content;
      if (status.state === 'ready' && !await resend(content.payload)) opts.onPlainIgnored();
      return null;
    }

    // Un fichier de plus d'un mois ne change presque plus : il est contrôlé une fois par minute, et non à chaque passage.
    const [OLD_FILE_AGE, OLD_FILES_PACE] = [30 * 86400000, 60000];
    const fullPasses = new Map(); // canal -> dernier contrôle complet

    /** Fichiers à lire d'un canal, ouverts par lots : sur un dossier réseau, chacun se fait attendre. */
    async function* readChangedFiles(name) {
      const isFullPass = Date.now() - (fullPasses.get(name) || 0) > OLD_FILES_PACE;
      if (isFullPass) fullPasses.set(name, Date.now());
      const isOld = ({ entry }) => Number(entry.name.match(/^(\d{13})_/)?.[1] || Infinity) < Date.now() - OLD_FILE_AGE;
      const files = (await listEntries(name)).map((entry) => ({ entry, path: `global/${name}/events/${entry.name}` }))
        .filter((file) => readFiles.get(file.path) !== 'final' && (isFullPass || !readFiles.has(file.path) || !isOld(file)));
      for (let start = 0; start < files.length; start += FILES_READ_TOGETHER) {
        yield* (await Promise.all(files.slice(start, start + FILES_READ_TOGETHER).map(async ({ entry, path }) => {
          try {
            const file = await entry.getFile();
            const version = `${file.lastModified}:${file.size}`;
            return readFiles.get(path) === version ? null : { path, version, text: await file.text() };
          } catch (error) {
            console.warn('Team exchange read failed:', path, error);
            return null;
          }
        }))).filter(Boolean);
      }
    }

    /** Éléments nouveaux ou modifiés depuis la dernière lecture de ce canal. */
    async function* readNew(name) {
      if (status.state === 'unknown') return;
      for await (const { path, version, text } of readChangedFiles(name)) {
        let payload = null;
        try {
          const content = await openContent(name, text);
          if (content?.payload && !opts.isUnsafe(path, content.payload)) {
            payload = await opts.verify(name, content.payload, content.signature);
            if (!payload) heldFiles.add(path);
          }
        } catch (error) {
          console.warn('Team exchange read failed:', path, error);
          continue;
        }
        if (payload) {
          let isHandled = false;
          try {
            yield payload;
            isHandled = true;
          } finally {
            // Contenu que l'application n'a pas su utiliser : après quelques essais, il ne bloque plus les suivants.
            if (!isHandled) failures.set(path, (failures.get(path) || 0) + 1);
            if (failures.get(path) >= MAX_ATTEMPTS) readFiles.set(path, version);
          }
        }
        readFiles.set(path, payload && channels[name].immutable ? 'final' : version);
      }
    }

    /** Une clé vient d'être acceptée : ce qui était mis de côté est à revoir. */
    function releaseHeld() {
      heldFiles.forEach((path) => readFiles.delete(path));
      heldFiles.clear();
    }

    return { getState: () => status.state, refresh, reset, protect, unlock, getKey, convert, write, readNew, releaseHeld };
  }

  global.TaskMDATeamExchange = { createModule };
}(window));
