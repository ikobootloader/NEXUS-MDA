/**
 * Événements, notes et documents hors projet destinés à « Toute l'équipe », activités du registre RGPD, propositions et avis. Un fichier par élément dans le canal `items`,
 * toujours chiffré avec la clé d'équipe ; un retrait y laisse une marque sans contenu. `sharedAt` est la version de
 * l'élément dans le dossier : elle seule départage deux postes, le classement personnel (favori) n'y change rien.
 */
(function (global) {
  'use strict';

  const KINDS = {
    event: { store: 'globalCalendarItems', key: 'id', mode: 'sharingMode', team: 'shared', personal: [] },
    note: { store: 'globalNotes', key: 'noteId', mode: 'visibility', team: 'transverse', personal: ['favoriteAt', 'pinnedAt'] },
    document: { store: 'globalDocs', key: 'id', mode: 'sharingMode', team: 'shared', personal: [] },
    // Le registre est celui de l'équipe, même pour une activité d'avant son partage : elle est alors proposée à l'envoi.
    activity: { store: 'rgpdActivities', key: 'id', mode: 'sharingMode', team: 'shared', initial: 'shared', personal: [] },
    proposal: { store: 'proposals', key: 'id', mode: 'sharingMode', team: 'shared', personal: [] },
    // Un avis par personne et par proposition : seul son auteur l'écrit, et deux avis simultanés ne se croisent pas.
    answer: { store: 'proposalAnswers', key: 'id', mode: 'sharingMode', team: 'shared', personal: [] }
  };
  const isShared = (kind, record) => Boolean(record) && (record[KINDS[kind].mode] ?? KINDS[kind].initial) === KINDS[kind].team;
  const isSent = (kind, record) => Boolean(record?.sharedAt) && isShared(kind, record);
  const idOf = ({ kind, id }) => `${kind}-${id}`;

  /**
   * - `exchange` : échanges de l'équipe ;
   * - `read(store, id, key)`, `readAll(store, key)`, `write(store, record, key)`, `remove(store, id)` : données du poste ;
   * - `hasFolder()` : ce poste est relié à un dossier, même injoignable ; `queue(id, item)` : met en attente d'envoi, `listQueued()` ;
   * - `getAuthor()` : `{ createdBy, createdByName }` ; `canManage(record, kind)`, `clean(kind, record)` ;
   * - `onReceived(received)` : éléments arrivés, `[{ kind, record }]`, sans les retraits ; `onRemoved(kind, record, byUserId)` : un collègue en a retiré un.
   */
  function createModule(opts) {
    const read = (kind, id) => opts.read(KINDS[kind].store, id, KINDS[kind].key);
    const write = (kind, record) => opts.write(KINDS[kind].store, record, KINDS[kind].key);

    /** Contenu envoyé à l'équipe : sans le classement personnel. */
    function toShared(kind, record) {
      const { sharedAt, updatedAt, ...content } = record;
      KINDS[kind].personal.forEach((field) => delete content[field]);
      return content;
    }

    const queue = (kind, id, version, record) => opts.queue(idOf({ kind, id }), {
      kind, id, version, byUserId: opts.getAuthor().createdBy, record: record && { ...toShared(kind, record), updatedAt: record.updatedAt }
    });
    const nextVersion = (before) => Math.max(Date.now(), (before?.sharedAt || 0) + 1);

    /** Enregistre un élément sur ce poste ; l'équipe reçoit ce qui a changé, ou son retrait s'il n'est plus pour elle. */
    async function save(kind, data) {
      const { key } = KINDS[kind];
      const record = data.createdBy ? data : { ...data, ...opts.getAuthor() };
      const before = await read(kind, record[key]);
      const wasSent = isSent(kind, before);
      const goes = isShared(kind, record) && opts.hasFolder();
      const changed = !wasSent || JSON.stringify(toShared(kind, before)) !== JSON.stringify(toShared(kind, record));
      if (!(goes ? changed : wasSent && !isShared(kind, record))) return write(kind, record);
      const sharedAt = nextVersion(before);
      await write(kind, { ...record, sharedAt });
      return queue(kind, record[key], sharedAt, goes ? record : null);
    }

    async function remove(kind, id) {
      const before = await read(kind, id);
      await opts.remove(KINDS[kind].store, id);
      if (isSent(kind, before)) await queue(kind, id, nextVersion(before), null);
    }

    /** Lit ce que les collègues ont envoyé. Un élément personnel n'est jamais remplacé. */
    async function sync() {
      const waiting = new Map((await opts.listQueued()).map((item) => [idOf(item), item.version]));
      const received = [];
      let removed = 0;
      for await (const { kind, id, version, record, byUserId } of opts.exchange.readNew('items')) {
        if (!Object.hasOwn(KINDS, kind) || !id || !(version > 0) || waiting.get(idOf({ kind, id })) >= version) continue;
        const current = await read(kind, id);
        if (current && (!isSent(kind, current) || current.sharedAt >= version)) continue;
        if (!record) {
          if (!current) continue;
          await opts.remove(KINDS[kind].store, id);
          await opts.onRemoved(kind, current, byUserId);
          removed += 1;
        } else {
          if (record[KINDS[kind].key] !== id || !isShared(kind, record)) continue;
          const personal = Object.fromEntries(KINDS[kind].personal.map((field) => [field, current?.[field] ?? null]));
          const cleaned = { ...opts.clean(kind, record), ...personal, sharedAt: version };
          await write(kind, cleaned);
          received.push({ kind, record: cleaned });
        }
      }
      if (received.length || removed) opts.onReceived(received);
    }

    /** Écrit un élément en attente, sauf si un collègue a enregistré entre-temps une version plus récente. */
    async function send(item) {
      await sync();
      const current = await read(item.kind, item.id);
      if (item.record && !(current?.sharedAt <= item.version)) return true;
      return opts.exchange.write('items', item);
    }

    // Éléments marqués « Toute l'équipe » sans avoir jamais été envoyés : anciennes versions, ou poste sans dossier.
    async function listUnsent(kind) {
      return (await opts.readAll(KINDS[kind].store, KINDS[kind].key)).filter((record) => isShared(kind, record) && !record.sharedAt && opts.canManage(record, kind));
    }

    const countUnsent = async (kind) => (opts.hasFolder() ? (await listUnsent(kind)).length : 0);

    /** Les partage, ou les garde pour soi. */
    async function settleUnsent(kind, share) {
      for (const record of await listUnsent(kind)) await save(kind, share ? record : { ...record, [KINDS[kind].mode]: 'private' });
    }

    /** Élément de ce poste ; `null` si cette sorte n'existe pas. */
    const find = (kind, id) => (Object.hasOwn(KINDS, kind) && id ? read(kind, id) : null);

    return { save, remove, sync, send, countUnsent, settleUnsent, find };
  }

  global.TaskMDASharedItems = { createModule, idOf };
}(window));
