/* Fusion des listes élément par élément : sous-tâches, pièces jointes, responsables, liens, membres de groupe. */
(function initTaskMdaListMergeModule(global) {
  'use strict';

  function getItemKey(item) {
    if (!item || typeof item !== 'object') return String(item);
    return String(item.id || item.docId || item.storagePath || item.agentId || item.userId
      || [item.name || item.label || item.text || item.title, item.email, item.size].filter(Boolean).join('|'));
  }

  /** Éléments par clé stable ; les doublons sont numérotés, pour n'en perdre aucun. */
  function getItems(list) {
    const items = new Map();
    (Array.isArray(list) ? list : []).forEach((item) => {
      const base = getItemKey(item);
      let key = base;
      for (let n = 2; items.has(key); n += 1) key = `${base}#${n}`;
      items.set(key, item);
    });
    return items;
  }

  const getKeys = (list) => [...getItems(list).keys()];

  /** Clés des éléments ajoutés, modifiés ou retirés entre deux versions d'une liste. */
  function getChangedKeys(before, after) {
    const [a, b] = [getItems(before), getItems(after)];
    return [...new Set([...a.keys(), ...b.keys()])].filter((key) => JSON.stringify(a.get(key)) !== JSON.stringify(b.get(key)));
  }

  /**
   * `list`, où les seuls éléments `keys` sont repris de `source` (ou retirés s'ils n'y sont plus).
   * L'ordre est celui de `order` ; les autres éléments suivent, par date (`timeOf`) si elle est connue.
   */
  function mergeItems(list, source, keys, { order = getKeys(source), timeOf } = {}) {
    const items = getItems(list);
    const from = getItems(source);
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

  /** Réactions d'un message : `{ emoji: [userId] }`, une seule par personne. */
  const getReaction = (reactions, userId) => Object.keys(reactions || {}).find((emoji) => reactions[emoji].includes(userId)) || '';

  function setReaction(reactions, userId, emoji) {
    const others = Object.entries(reactions || {}).map(([key, userIds]) => [key, userIds.filter((id) => id !== userId)]);
    const next = Object.fromEntries(others.filter(([, userIds]) => userIds.length));
    if (emoji) next[emoji] = [...(next[emoji] || []), userId];
    return next;
  }

  /**
   * Deux versions d'un message hors projet, changées en même temps : le texte modifié en dernier, et la dernière réaction de
   * chacun (`reactionTimes`). Une suppression l'emporte toujours.
   */
  function mergeMessages(a, b) {
    const [older, newer] = Number(a.updatedAt) > Number(b.updatedAt) ? [b, a] : [a, b];
    if (older.deletedAt || newer.deletedAt) return newer.deletedAt ? newer : older;
    const merged = {
      ...newer,
      reactionTimes: { ...older.reactionTimes, ...newer.reactionTimes },
      reactionSignatures: { ...older.reactionSignatures, ...newer.reactionSignatures }
    };
    if (Number(older.editedAt || 0) > Number(newer.editedAt || 0)) {
      ['content', 'contentHtml', 'editedAt', 'signature'].forEach((field) => { merged[field] = older[field]; });
    }
    Object.entries(older.reactionTimes || {}).forEach(([userId, time]) => {
      if (time <= (newer.reactionTimes?.[userId] || 0)) return;
      merged.reactions = setReaction(merged.reactions, userId, getReaction(older.reactions, userId));
      merged.reactionTimes[userId] = time;
      merged.reactionSignatures[userId] = older.reactionSignatures?.[userId];
    });
    return merged;
  }

  global.TaskMDAListMerge = { getItems, getKeys, getChangedKeys, mergeItems, keepOthersItems, getReaction, setReaction, mergeMessages };
})(window);
