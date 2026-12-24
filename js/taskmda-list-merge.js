/* Fusion des listes élément par élément : sous-tâches, pièces jointes, responsables, liens, membres de groupe. */
(function initTaskMdaListMergeModule(global) {
  'use strict';

  function getItemKey(item) {
    if (!item || typeof item !== 'object') return String(item);
    return String(item.id || item.docId || item.storagePath || item.agentId || item.userId
      || [item.name || item.label || item.text || item.title, item.email, item.size].filter(Boolean).join('|'));
  }

  /** Éléments par clé stable ; les doublons sont numérotés, pour n'en perdre aucun. */
  function indexItems(list) {
    const items = new Map();
    (Array.isArray(list) ? list : []).forEach((item) => {
      const base = getItemKey(item);
      let key = base;
      for (let n = 2; items.has(key); n += 1) key = `${base}#${n}`;
      items.set(key, item);
    });
    return items;
  }

  const getKeys = (list) => [...indexItems(list).keys()];

  /** Clés des éléments ajoutés, modifiés ou retirés entre deux versions d'une liste. */
  function getChangedKeys(before, after) {
    const [a, b] = [indexItems(before), indexItems(after)];
    return [...new Set([...a.keys(), ...b.keys()])].filter((key) => JSON.stringify(a.get(key)) !== JSON.stringify(b.get(key)));
  }

  /**
   * `list`, où les seuls éléments `keys` sont repris de `source` (ou retirés s'ils n'y sont plus).
   * L'ordre est celui de `order` ; les autres éléments suivent, par date (`timeOf`) si elle est connue.
   */
  function mergeItems(list, source, keys, { order = getKeys(source), timeOf } = {}) {
    const items = indexItems(list);
    const from = indexItems(source);
    keys.forEach((key) => (from.has(key) ? items.set(key, from.get(key)) : items.delete(key)));
    const rank = (key) => (order.includes(key) ? order.indexOf(key) : order.length);
    const byTime = (a, b) => (timeOf ? timeOf(a) - timeOf(b) || (a < b ? -1 : 1) : 0);
    return [...items].sort(([a], [b]) => rank(a) - rank(b) || byTime(a, b)).map(([, item]) => item);
  }

  /** Listes de `changes` limitées à ce qui diffère de `seen`, leur version affichée : le reste est repris de `current`. */
  function keepOthersItems(current, changes, seen = {}) {
    return Object.fromEntries(Object.entries(changes).map(([field, value]) => [
      field,
      Array.isArray(value) && Array.isArray(seen[field])
        ? mergeItems(current[field], value, getChangedKeys(seen[field], value))
        : value
    ]));
  }

  global.TaskMDAListMerge = { getKeys, getChangedKeys, mergeItems, keepOthersItems };
})(window);
