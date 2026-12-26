/**
 * File d'attente du partage : ce qui doit rejoindre le dossier partagé est d'abord enregistré sur ce poste, puis
 * retiré une fois écrit dans le dossier. Une panne ou une fermeture de l'application ne perd donc aucun envoi.
 */
(function (global) {
  'use strict';

  const LATE_MS = 10000;

  /**
   * - `getFolderName()` : nom du dossier de destination, même momentanément injoignable ; `null` s'il n'y en a pas ;
   * - `isConnected()`, `read()`, `write(item)`, `remove(key)` ;
   * - `send[kind](item)` : écrit dans le dossier, renvoie `true` si c'est fait ;
   * - `onChange({ state, count, late, sentLate, elsewhere })`.
   */
  function createModule(opts) {
    let lastQueuedAt = 0;
    let writes = Promise.resolve();
    let nextRun = null;

    function inOrder(work) {
      const done = writes.then(work);
      writes = done.catch(() => {});
      return done;
    }

    async function list() {
      return (await opts.read()).sort((a, b) => a.queuedAt - b.queuedAt);
    }

    async function add(kind, id, payload, projectId = '') {
      const folder = opts.getFolderName();
      if (folder === null) return;
      lastQueuedAt = Math.max(lastQueuedAt + 1, Date.now());
      const item = { key: `${kind}:${id}`, kind, projectId, folder, payload, queuedAt: lastQueuedAt };
      await inOrder(() => opts.write(item));
      void flush();
    }

    /** Retire un élément envoyé, sauf s'il a été remplacé par une version plus récente pendant l'envoi. */
    function removeSent(item) {
      return inOrder(async () => {
        const current = (await opts.read()).find(({ key }) => key === item.key);
        if (current?.queuedAt === item.queuedAt) await opts.remove(item.key);
      });
    }

    async function run() {
      const folder = opts.isConnected() ? opts.getFolderName() : null;
      const ready = (await list()).filter((item) => folder !== null && item.folder === folder);
      if (ready.length) opts.onChange({ state: 'syncing', count: ready.length });
      const stopped = new Set();
      let late = false;
      let sentLate = 0;
      for (const item of ready) {
        // Après un échec, la suite du même projet attend : l'ordre des changements est conservé.
        const lane = `${item.kind}:${item.projectId}`;
        if (stopped.has(lane)) continue;
        if (!opts.isConnected() || opts.getFolderName() !== folder) break;
        const isLate = Date.now() - item.queuedAt > LATE_MS;
        if (await opts.send[item.kind](item)) {
          await removeSent(item);
          if (isLate) sentLate += 1;
        } else {
          stopped.add(lane);
          late = late || isLate;
        }
      }
      const waiting = await list();
      const elsewhere = folder === null ? '' : waiting.find((item) => item.folder !== folder)?.folder || '';
      opts.onChange({ state: waiting.length ? 'waiting' : 'idle', count: waiting.length, late, sentLate, elsewhere });
    }

    /** Envoie ce qui attend. Un seul envoi à la fois, tous onglets confondus ; les demandes rapprochées sont groupées. */
    function flush() {
      nextRun = nextRun || navigator.locks.request('taskmda-outbox', () => {
        nextRun = null;
        return run();
      }).catch((error) => console.error('Shared outbox failed:', error));
      return nextRun;
    }

    /** Dossier renommé ou déplacé : ce qui attendait `from` part vers `to`. */
    function redirect(from, to) {
      return inOrder(async () => {
        for (const item of await opts.read()) if (item.folder === from) await opts.write({ ...item, folder: to });
      });
    }

    return { add, flush, list, redirect };
  }

  global.TaskMDAOutbox = { createModule };
}(window));
