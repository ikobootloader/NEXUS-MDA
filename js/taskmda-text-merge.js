/**
 * Texte enrichi écrit par deux personnes en même temps : leurs changements sont réunis paragraphe par paragraphe, à partir de
 * la dernière version commune. Un paragraphe changé des deux côtés est gardé dans les deux versions : aucun texte n'est perdu.
 */
(function (global) {
  'use strict';

  // Temps laissé à un collègue pour recevoir mon enregistrement : d'ici là, il a pu écrire sans le connaître.
  const SETTLE_MS = 15000;
  const MAX_RETURNS = 5; // au-delà, deux postes pourraient se répondre sans fin

  /** Pour chaque paragraphe de `base`, sa place dans `next`, ou -1 (plus longue suite commune). */
  function findKept(base, next) {
    const lengths = Array.from({ length: base.length + 1 }, () => new Array(next.length + 1).fill(0));
    for (let i = base.length - 1; i >= 0; i -= 1) {
      for (let j = next.length - 1; j >= 0; j -= 1) {
        lengths[i][j] = base[i] === next[j] ? lengths[i + 1][j + 1] + 1 : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
      }
    }
    const places = new Array(base.length).fill(-1);
    for (let i = 0, j = 0; i < base.length && j < next.length;) {
      if (base[i] === next[j]) {
        places[i] = j;
        i += 1;
        j += 1;
      } else if (lengths[i + 1][j] >= lengths[i][j + 1]) i += 1;
      else j += 1;
    }
    return places;
  }

  /** Ajouts de `next`, rangés par place dans `base` ; autant de paragraphes changés que d'origine se remplacent un à un. */
  function findAdditions(base, next, places) {
    const additions = Array.from({ length: base.length + 1 }, () => []);
    let [from, start] = [0, 0];
    [...places, next.length].forEach((place, index) => {
      if (place < 0) return;
      const run = next.slice(start, place);
      run.forEach((block, rank) => additions[from + (run.length === index - from ? rank : 0)].push(block));
      [from, start] = [index + 1, place + 1];
    });
    return additions;
  }

  /** Listes de paragraphes : `base`, la version commune, puis les deux versions qui en viennent. */
  function mergeBlocks(base, mine, theirs) {
    const places = [mine, theirs].map((next) => findKept(base, next));
    const additions = [mine, theirs].map((next, index) => findAdditions(base, next, places[index]));
    const merged = [...base, null].flatMap((block, index) => [
      ...additions[0][index], ...additions[1][index], ...(places.every((kept) => kept[index] >= 0) ? [block] : [])
    ]);
    // Le même ajout, déjà réuni des deux côtés à des places différentes, n'est gardé qu'une fois.
    const count = (blocks, block) => blocks.filter((item) => item === block).length;
    return merged.filter((block, index) => base.includes(block)
      || count(merged.slice(0, index), block) < Math.max(count(mine, block), count(theirs, block)));
  }

  /** Chaque élément d'une liste à puces compte pour un paragraphe. */
  function splitBlocks(html) {
    const { body } = new DOMParser().parseFromString(html, 'text/html');
    return [...body.childNodes].flatMap((node) => {
      if (!['UL', 'OL'].includes(node.nodeName)) return node.outerHTML || node.textContent;
      return [...node.children].map((item) => {
        const list = node.cloneNode(false);
        list.append(item.cloneNode(true));
        return list.outerHTML;
      });
    });
  }

  const joinBlocks = (blocks) => blocks.join('').replace(/<\/(ul|ol)><\1>/g, '');

  /**
   * Suit le texte d'un éditeur ouvert. `editor` : `read()`, `write(html)`, et `replace(html)`, qui garde la place du curseur.
   * `receive(html)` reçoit le texte enregistré du poste ; `take(toStored)`, appelé juste après, donne celui qui est à enregistrer.
   */
  function createSession(editor, html) {
    editor.write(html);
    let stored = html;
    let saved = editor.read();
    // Paragraphes écrits ici : ceux qu'ils ont remplacés, la date, et combien de fois ils ont été remis après un oubli.
    const myBlocks = new Map();

    function noteTyping(before, after) {
      const kept = findKept(before, after);
      let [b, a] = [0, 0];
      [...before.keys(), before.length].filter((index) => index === before.length || kept[index] >= 0).forEach((index) => {
        const [replaced, written] = [before.slice(b, index), after.slice(a, index === before.length ? after.length : kept[index])];
        written.forEach((block, place) => {
          const isPaired = replaced.length === written.length;
          myBlocks.set(block, { replaced: isPaired ? [replaced[place]] : place ? [] : replaced, at: Date.now(), returns: 0 });
        });
        [b, a] = [index + 1, kept[index] + 1];
      });
    }

    /** Un collègue qui enregistre sans avoir reçu mon paragraphe l'efface ; passé le délai, c'est qu'il l'a voulu. */
    function isForgotten(block, next) {
      const mine = myBlocks.get(block);
      return !!mine && !next.includes(block) && (mine.isMissed || Date.now() - mine.at < SETTLE_MS) && mine.returns < MAX_RETURNS;
    }

    /** Texte d'un collègue arrivé pendant une saisie : il sera réuni à l'enregistrement, mais l'oubli se juge maintenant. */
    function notice(html) {
      if (html === stored) return;
      const next = splitBlocks(html);
      splitBlocks(saved).filter((block) => isForgotten(block, next)).forEach((block) => { myBlocks.get(block).isMissed = true; });
    }

    /** Ce que le collègue avait sous les yeux à la place de mon paragraphe. `seen` : un texte remis comme avant tournerait en rond. */
    const undoBlock = (block, next, seen = []) => (!seen.includes(block) && isForgotten(block, next)
      ? myBlocks.get(block).replaced.flatMap((before) => undoBlock(before, next, [...seen, block])) : [block]);

    /** `shown` : texte d'un collègue affiché ; `merged` : réuni au mien, à enregistrer ; vide s'il n'y a rien de nouveau. */
    function receive(html) {
      const mine = editor.read();
      const [mineBlocks, savedBlocks] = [mine, saved].map(splitBlocks);
      if (mine !== saved) noteTyping(savedBlocks, mineBlocks);
      if (html === stored) return '';
      const next = splitBlocks(html);
      const forgotten = savedBlocks.filter((block) => isForgotten(block, next));
      const base = savedBlocks.flatMap((block) => (forgotten.includes(block) ? undoBlock(block, next) : [block]));
      const merged = mine !== saved || forgotten.length ? joinBlocks(mergeBlocks(base, mineBlocks, next)) : html;
      forgotten.forEach((block) => Object.assign(myBlocks.get(block), { returns: myBlocks.get(block).returns + 1, at: Date.now(), isMissed: false }));
      if (merged !== mine) editor.replace(merged);
      stored = html;
      saved = merged === html ? editor.read() : html;
      return merged === html ? 'shown' : 'merged';
    }

    /** Texte à enregistrer, ou `null` s'il n'a pas changé. `toStored(html)` : forme sous laquelle il est gardé. */
    function take(toStored) {
      const mine = editor.read();
      if (mine === saved) return null;
      saved = mine;
      stored = toStored(mine);
      return stored;
    }

    return { notice, receive, take };
  }

  global.TaskMDATextMerge = { mergeBlocks, createSession };
}(window));
