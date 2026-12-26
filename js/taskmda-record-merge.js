/**
 * Fiches Workflow modifiées par plusieurs personnes. La fiche entière circule dans le dossier partagé, avec la date du
 * dernier changement de chaque champ et de chaque élément de liste (`fieldTimes`) : le plus récent l'emporte sur tous les
 * postes, quel que soit l'ordre d'arrivée. `fieldTimes` : `*` pour tout ce qui n'a pas changé depuis, `at` pour le
 * `updatedAt` de la fiche quand ces dates ont été écrites.
 */
(function initTaskMdaRecordMergeModule(global) {
  'use strict';

  const { getItems, mergeItems } = global.TaskMDAListMerge;
  const NOT_COMPARED = ['fieldTimes', 'updatedAt', 'source'];
  /** Un formulaire enregistre « rien » sous forme de texte ou de liste vide : ce n'est pas un changement. */
  const isEmpty = (value) => value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length);
  const isList = (value) => Array.isArray(value) || isEmpty(value);
  const isSame = (a, b) => (isEmpty(a) && isEmpty(b)) || JSON.stringify(a) === JSON.stringify(b);
  const dateOf = (record) => Number(record.updatedAt || record.createdAt || 0);
  const itemCell = (field, key) => `${field}/${key}`;
  const orderCell = (field) => `${field}#`;

  /** Sans dates de champs, ou avec des dates qu'une ancienne version n'a pas tenues à jour, toute la fiche a la même date. */
  function readTimes(record) {
    const times = record.fieldTimes;
    return times && times.at === record.updatedAt ? times : { '*': dateOf(record) };
  }

  const timeOf = (times, cell) => times[cell] ?? times['*'] ?? 0;

  /** Différences entre deux versions : un champ, ou un élément si le champ est une liste. */
  function listDifferences(a, b) {
    const fields = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((field) => !NOT_COMPARED.includes(field) && !isSame(a[field], b[field]));
    return fields.flatMap((field) => {
      if (!isList(a[field]) || !isList(b[field])) return [{ field, cell: field, a: a[field], b: b[field] }];
      const [itemsA, itemsB] = [getItems(a[field]), getItems(b[field])];
      const keys = [...new Set([...itemsA.keys(), ...itemsB.keys()])].filter((key) => !isSame(itemsA.get(key), itemsB.get(key)));
      return [
        ...keys.map((key) => ({ field, key, cell: itemCell(field, key), a: itemsA.get(key), b: itemsB.get(key) })),
        { field, cell: orderCell(field), isOrder: true }
      ];
    });
  }

  /** `a`, où les différences retenues sont reprises de `b`. */
  function takeFrom(a, b, taken) {
    const result = { ...a };
    const lists = new Map();
    taken.forEach((difference) => {
      const { field, key, isOrder } = difference;
      if (key === undefined && !isOrder) {
        if (field in b) result[field] = b[field];
        else delete result[field];
        return;
      }
      if (!lists.has(field)) lists.set(field, { keys: [], order: a[field] });
      if (isOrder) lists.get(field).order = b[field];
      else lists.get(field).keys.push(key);
    });
    lists.forEach(({ keys, order }, field) => {
      result[field] = mergeItems(a[field], b[field], keys, { order: [...getItems(order).keys()], timeOf: () => 0 });
    });
    return result;
  }

  /**
   * Date les changements de `row` par rapport à la fiche enregistrée. `received` : changements de collègues reçus depuis
   * l'ouverture de l'application. Si `row` porte des `fieldTimes` plus anciennes, celles de la version affichée, un
   * changement que l'auteur n'avait pas sous les yeux et n'a pas remplacé est gardé.
   */
  function stampChanges({ record: stored, deletedAt = 0 }, row, now, received = []) {
    if (!stored) return !deletedAt || dateOf(row) > deletedAt ? row : { ...row, updatedAt: Math.max(now, deletedAt + 1) };
    const times = { ...readTimes(stored) };
    const seen = row.fieldTimes || times;
    const isUnseen = ({ cell, b }) => {
      const changes = received.filter((change) => change.id === cell && change.time > timeOf(seen, cell));
      return changes.some((change) => change.time === timeOf(times, cell)) && changes.some((change) => isSame(change.before, b));
    };
    const mine = listDifferences(stored, row).filter((difference) => difference.isOrder || !isUnseen(difference));
    mine.forEach(({ cell }) => { times[cell] = Math.max(now, timeOf(times, cell) + 1); });
    times.at = row.updatedAt;
    return { ...takeFrom(stored, row, mine), updatedAt: row.updatedAt, fieldTimes: times };
  }

  function mergeRecords(local, incoming) {
    const [mine, theirs] = [readTimes(local), readTimes(incoming)];
    const isNewer = ({ cell, a, b, isOrder, field }) => {
      const gap = timeOf(theirs, cell) - timeOf(mine, cell);
      // À date égale, un choix identique sur tous les postes.
      return gap ? gap > 0 : JSON.stringify(isOrder ? incoming[field] : b ?? null) > JSON.stringify(isOrder ? local[field] : a ?? null);
    };
    const taken = listDifferences(local, incoming).filter(isNewer);
    const times = {};
    const cells = new Set(['*', ...Object.keys(mine), ...Object.keys(theirs)]);
    cells.forEach((cell) => { times[cell] = Math.max(timeOf(mine, cell), timeOf(theirs, cell)); });
    const updatedAt = Math.max(dateOf(local), dateOf(incoming));
    const record = { ...takeFrom(local, incoming, taken), updatedAt, fieldTimes: { ...times, at: updatedAt } };
    return { record, changed: taken.map(({ cell, a }) => ({ id: cell, before: a, time: timeOf(theirs, cell) })) };
  }

  /**
   * Applique un changement reçu à `{ record, deletedAt }`. Renvoie le nouvel état, et `changed` : ce qui a changé, vide s'il
   * n'y a rien à enregistrer. Une suppression l'emporte sur ce qui la précède ; un changement plus récent rétablit la fiche.
   */
  function applyChange({ record, deletedAt = 0 }, { action, updatedAt, entity }) {
    if (action === 'delete') {
      const deleted = Math.max(deletedAt, Number(updatedAt || 0));
      const isGone = !!record && dateOf(record) <= deleted;
      return { record: isGone ? null : record, deletedAt: deleted, changed: isGone ? [{ id: '*' }] : [] };
    }
    if (!record) {
      const isStale = deletedAt > 0 && dateOf(entity) <= deletedAt;
      return { record: isStale ? null : entity, deletedAt, changed: isStale ? [] : [{ id: '*' }] };
    }
    return { deletedAt, ...mergeRecords(record, entity) };
  }

  global.TaskMDARecordMerge = { stampChanges, applyChange };
})(window);
