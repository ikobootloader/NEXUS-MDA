/**
 * Correcteur : travail sur les textes, sans écran ni IA. Données personnelles repérées, découpage, comparaison, vocabulaire du service.
 */
(function (global) {
  'use strict';

  /** Ce qui se reconnaît à sa forme. Les noms et la santé ne se repèrent pas ainsi : l'écran le rappelle. L'ordre compte. */
  const PERSONAL = [
    ['IBAN', 'IBAN', /(?<![\p{L}\p{N}])FR\d{2}(?:\s?[\dA-Z]{4}){5}\s?[\dA-Z]{3}(?![\p{L}\p{N}])/giu],
    ['numéro de sécurité sociale', 'numéros de sécurité sociale', /(?<!\d)[1-478][\s.-]?\d{2}[\s.-]?(?:0[1-9]|1[0-2]|[2-9]\d)[\s.-]?(?:\d{2}|2[AB])[\s.-]?\d{3}[\s.-]?\d{3}(?:[\s.-]?\d{2})?(?!\d)/gi],
    ['adresse e-mail', 'adresses e-mail', /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu],
    ['numéro de téléphone', 'numéros de téléphone', /(?<!\d)(?:(?:\+|00)33[\s.-]?(?:\(0\)[\s.-]?)?|0)[1-9](?:[\s./-]?\d{2}){4}(?!\d)/g],
    ['date de naissance', 'dates de naissance', /(?<=(?<!\p{L})(?:née?s?|né\(e\)|naissance)(?!\p{L})[^.\n\d]{0,60})(?:\d{1,2}(?:er)?[\s/.-](?:\d{1,2}|\p{L}{3,9})[\s/.-]\d{2,4}|(?<=\p{L}\s)\d{4}(?!\d))/giu]
  ];

  /** `{ found: ['2 adresses e-mail'], masked }` : `masked` est le texte où chaque donnée repérée est remplacée par son nom. */
  function findPersonalData(text) {
    const found = [];
    const masked = PERSONAL.reduce((current, [one, many, pattern]) => {
      let count = 0;
      const next = current.replace(pattern, () => { count += 1; return `[${one}]`; });
      if (count) found.push(`${count} ${count > 1 ? many : one}`);
      return next;
    }, text);
    return { found, masked };
  }

  /**
   * Morceaux coupés entre deux paragraphes dès `min` caractères ; au-delà de `max`, entre deux lignes, sinon entre deux phrases.
   * Un petit modèle suit mieux un texte court, et un paragraphe modifié ne change pas les autres morceaux.
   * `before` et `after` : blancs autour du morceau, remis tels quels.
   */
  function splitText(text, min = 400, max = 1500) {
    const units = text.split(/(?<=\n)(?=[^\n])/).flatMap((line) => (line.length > max ? line.split(/(?<=[.!?…]\s+)(?=\S)/) : [line]));
    const pieces = [];
    units.forEach((unit) => {
      const last = pieces.at(-1);
      const isFull = last === undefined || last.length + unit.length > max || (last.length >= min && /\n[^\S\n]*\n$/.test(last));
      if (isFull) pieces.push(unit);
      else pieces[pieces.length - 1] += unit;
    });
    // Une formule de politesse seule serait prise pour un message.
    if (pieces.length > 1 && pieces.at(-1).length < min && pieces.at(-2).length + pieces.at(-1).length <= max) pieces.push(pieces.splice(-2).join(''));
    return pieces.map((piece) => {
      const [, before, body, after] = piece.match(/^(\s*)([\s\S]*?)(\s*)$/);
      return { before, body, after };
    });
  }

  const wordsOf = (text) => text.match(/[\p{L}\p{N}]+|\s+|[^\s\p{L}\p{N}]/gu) || [];

  /** Différences mot à mot : `[['same' | 'removed' | 'added', texte]]`. */
  function compare(former, next) {
    const a = wordsOf(former);
    const b = wordsOf(next);
    const width = b.length + 1;
    const common = new Uint16Array((a.length + 1) * width); // plus longue suite commune à partir de (i, j)
    for (let i = a.length - 1; i >= 0; i -= 1) {
      for (let j = b.length - 1; j >= 0; j -= 1) {
        common[i * width + j] = a[i] === b[j] ? common[(i + 1) * width + j + 1] + 1 : Math.max(common[(i + 1) * width + j], common[i * width + j + 1]);
      }
    }
    // Suite de groupes : ce qui reste, puis ce qui est retiré et ajouté.
    const groups = [{ same: '', removed: '', added: '' }];
    const isChanged = ({ removed, added }) => removed || added;
    let i = 0;
    let j = 0;
    while (i < a.length || j < b.length) {
      if (i < a.length && j < b.length && a[i] === b[j]) {
        if (isChanged(groups.at(-1))) groups.push({ same: '', removed: '', added: '' });
        groups.at(-1).same += a[i];
        i += 1;
        j += 1;
      } else if (j >= b.length || (i < a.length && common[(i + 1) * width + j] >= common[i * width + j + 1])) {
        groups.at(-1).removed += a[i];
        i += 1;
      } else {
        groups.at(-1).added += b[j];
        j += 1;
      }
    }
    // Un blanc resté seul entre deux changements hacherait la lecture : il les rejoint.
    const merged = groups.reduce((list, group) => {
      const last = list.at(-1);
      if (last && isChanged(last) && isChanged(group) && /^[^\S\n]+$/.test(group.same)) {
        last.removed += group.same + group.removed;
        last.added += group.same + group.added;
      } else list.push(group);
      return list;
    }, []);
    return merged.flatMap(({ same, removed, added }) => [['same', same], ['removed', removed], ['added', added]]).filter(([, text]) => text);
  }

  /** Nombres et sigles qui ont disparu ou sont apparus : ce qu'une reformulation ne doit jamais changer. */
  function findChangedFacts(former, next) {
    const factsOf = (text) => text.match(/\d+|(?<![\p{L}\p{N}])\p{Lu}{2,}(?![\p{L}\p{N}])/gu) || [];
    const without = (list, others) => {
      const left = [...others];
      return [...new Set(list.filter((fact) => {
        const index = left.indexOf(fact);
        if (index >= 0) left.splice(index, 1);
        return index < 0;
      }))];
    };
    const a = factsOf(former);
    const b = factsOf(next);
    return { lost: without(a, b), added: without(b, a) };
  }

  /** Lignes « terme : définition » dont le terme figure dans le texte. */
  function findVocabulary(vocabulary, text) {
    return vocabulary.split('\n').map((line) => line.trim()).filter((line) => {
      const term = line.split(':')[0].trim();
      return line.includes(':') && term && new RegExp(`(?<![\\p{L}\\p{N}])${RegExp.escape(term)}(?![\\p{L}\\p{N}])`, 'iu').test(text);
    });
  }

  /** Texte déjà lisible dans une réponse `{"texte": "…"}` encore incomplète. */
  function readPartialAnswer(json) {
    const [, text = ''] = json.match(/^\s*\{\s*"texte"\s*:\s*"((?:[^"\\\x00-\x1f]|\\(?:["\\/bfnrt]|u[\da-f]{4}))*)/i) || [];
    return JSON.parse(`"${text}"`);
  }

  global.TaskMDACorrectorTexts = { readPartialAnswer, findPersonalData, splitText, compare, findChangedFacts, findVocabulary };
}(window));
