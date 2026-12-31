/**
 * Saisie d'une tâche en une ligne : « Appeler la CAF demain #droits @Marie !urgent ».
 * - échéance en début ou en fin de phrase : demain, vendredi, dans 3 jours, 12/01, 12 janvier…
 * - `#thématique`, `@responsable`, `!urgent` ou `!basse` n'importe où.
 * Ce qui n'est pas reconnu reste dans le titre.
 * `findMoment` lit aussi la date et les heures d'un texte, pour l'inscrire au calendrier.
 */
(function initQuickEntryModule(global) {
  'use strict';

  const { normalizeSearch, toYmd } = global.TaskMDACoreUtils;
  const MONTHS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
  const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  const URGENCIES = { urgent: 'high', urgente: 'high', haute: 'high', basse: 'low', faible: 'low' };

  const DATE_FORMS = [
    "(?<word>aujourd'hui|demain|apres[- ]demain)",
    `(?<weekday>${WEEKDAYS.join('|')})(?: prochain)?`,
    'dans (?<count>\\d{1,3}|une?) (?<unit>jours?|semaines?|mois)',
    '(?<day>\\d{1,2})/(?<month>\\d{2})(?:/(?<year>\\d{4}))?',
    `(?<dayName>\\d{1,2}|1er) (?<monthName>${MONTHS.join('|')})(?: (?<yearName>\\d{4}))?`
  ];
  const DATE = DATE_FORMS.join('|');
  const FULL_DATE = `(?:(?:pour|avant|d'ici) )?(?:le )?(?:${DATE})`;
  const DATE_AT_END = new RegExp(`(?:^| )${FULL_DATE}[.]?$`);
  const DATE_AT_START = new RegExp(`^${FULL_DATE}(?: ?[:,-])? `);
  // « la réunion de lundi », « chaque lundi » : la date décrit la tâche, ce n'est pas son échéance.
  const DESCRIBES_TASK = /(?:^|[ '])(?:de|d|du|des|depuis|entre|et|la|ce|chaque|dossier)$/;

  // Sans accents ni majuscules, à longueur constante : les positions valent aussi pour le texte d'origine.
  const fold = (text) => Array.from(text, (char) => {
    const plain = normalizeSearch(char).replace('’', "'");
    return plain.length === char.length ? plain : char;
  }).join('');
  const keyOf = (value) => normalizeSearch(value).replace(/[\s_-]+/g, ' ').trim();

  function calendarDate(year, month, day) {
    const date = new Date(year, month, day);
    return date.getMonth() === month && date.getDate() === day ? date : null;
  }

  function resolveDate(found, today) {
    const inDays = (days) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + days);
    if (found.word) return inDays(found.word === 'demain' ? 1 : found.word.startsWith('apres') ? 2 : 0);
    if (found.weekday) return inDays(((WEEKDAYS.indexOf(found.weekday) - today.getDay() + 6) % 7) + 1);
    if (found.unit) {
      const count = Number(found.count) || 1;
      if (found.unit !== 'mois') return inDays(count * (found.unit.startsWith('semaine') ? 7 : 1));
      const lastDay = new Date(today.getFullYear(), today.getMonth() + count + 1, 0).getDate();
      return new Date(today.getFullYear(), today.getMonth() + count, Math.min(today.getDate(), lastDay));
    }
    const day = parseInt(found.day || found.dayName, 10);
    const month = found.month ? Number(found.month) - 1 : MONTHS.indexOf(found.monthName);
    const year = Number(found.year || found.yearName);
    if (year) return calendarDate(year, month, day);
    const thisYear = calendarDate(today.getFullYear(), month, day);
    return thisYear && thisYear >= inDays(0) ? thisYear : calendarDate(today.getFullYear() + 1, month, day);
  }

  function extractDate(text, today) {
    const folded = fold(text);
    const atEnd = folded.match(DATE_AT_END);
    const match = atEnd && !DESCRIBES_TASK.test(folded.slice(0, atEnd.index)) ? atEnd : folded.match(DATE_AT_START);
    const date = match && resolveDate(match.groups, today);
    const title = match && (text.slice(0, match.index) + text.slice(match.index + match[0].length)).trim();
    return date && title ? { title, dueDate: toYmd(date) } : { title: text, dueDate: null };
  }

  // Dans un texte, une date écrite en toutes lettres est plus sûre que « demain » ou qu'un jour de la semaine.
  const [WORD, WEEKDAY, COUNT, ...WRITTEN] = DATE_FORMS;
  const TEXT_DATES = [WRITTEN.join('|'), WORD, COUNT, WEEKDAY].map((form) => new RegExp(`(?<![\\w/.])(?:${form})(?![\\w/])`, 'g'));
  const DAY_NAME = `(?:(?:${WEEKDAYS.join('|')}) )?`;
  const RANGE_START = new RegExp(`(?:du|les) ${DAY_NAME}(\\d{1,2}|1er) (?:au|et) ${DAY_NAME}$`); // « du 12 au » 14 janvier
  const RANGE_END = new RegExp(`^ au ${DAY_NAME}(?:${WRITTEN.join('|')})`); // 28 janvier « au 3 février »
  const TIME = '([01]?\\d|2[0-3])(?: ?h(?:eures?)?(?: ?([0-5]\\d))?|:([0-5]\\d))(?!\\w)';
  const TIMES = new RegExp(`(?<![\\w/:])${TIME}(?: ?(?:a|-|jusqu'a) ?${TIME})?`);
  const REPEATS = /(?:chaque|tous les|les|du(?: [a-z]+ au)?) $/; // « ouvert du lundi au vendredi »

  /** Premier moment écrit dans un texte : `{ start, end, from, to }`, ou `null`. `today` : le jour où il a été écrit ; `minDay` : ne rien proposer avant ce jour. */
  function findMoment(text, today = new Date(), minDay = today) {
    const folded = normalizeSearch(String(text || '')).replace(/\s+/g, ' ').replace(/’/g, "'"); // les positions d'origine ne servent pas ici
    const firstDay = new Date(minDay.getFullYear(), minDay.getMonth(), minDay.getDate());
    for (const form of TEXT_DATES) {
      for (const match of folded.matchAll(form)) {
        const { groups, index } = match;
        const before = folded.slice(0, index);
        const after = folded.slice(index + match[0].length);
        if (groups.word?.startsWith('aujourd') || (groups.weekday && REPEATS.test(before))) continue;
        const last = after.match(RANGE_END);
        let end = last && resolveDate(last.groups, today);
        // « du 15 mars au 20 avril 2025 » : le début emprunte l'année de la fin au lieu de basculer à l'année suivante.
        const endYear = Number(last?.groups.year || last?.groups.yearName);
        const hasYear = Boolean(groups.year || groups.yearName);
        let start = !hasYear && endYear && end
          ? resolveDate({ ...groups, year: String(endYear), yearName: String(endYear) }, today)
          : resolveDate(groups, today);
        if (start && !hasYear && endYear && end && start > end) {
          start = resolveDate({ ...groups, year: String(endYear - 1), yearName: String(endYear - 1) }, today);
        }
        if (!start) continue;
        end = end || start;
        const first = before.match(RANGE_START);
        if (first && !groups.weekday) start = calendarDate(start.getFullYear(), start.getMonth(), parseInt(first[1], 10)) || start;
        if (end < start) end = start;
        if (end < firstDay) continue; // « circulaire du 3 mars 2025 » ; une période en cours reste proposée
        const [, fromHour, fromMinute, fromOther, toHour, toMinute, toOther] = after.match(TIMES) || before.match(TIMES) || [];
        const clock = (hour, ...minutes) => (hour ? `${hour.padStart(2, '0')}:${minutes.find(Boolean) || '00'}` : '');
        const [from, to] = [clock(fromHour, fromMinute, fromOther), clock(toHour, toMinute, toOther)];
        return { start: toYmd(start), end: toYmd(end), from, to: to > from ? to : '' };
      }
    }
    return null;
  }

  function findTheme(raw, themes) {
    const key = keyOf(raw);
    const exact = themes.find((theme) => keyOf(theme) === key);
    const starting = key.length >= 3 ? themes.filter((theme) => keyOf(theme).startsWith(key)) : [];
    return exact || (starting.length === 1 ? starting[0] : raw.replace(/_/g, ' '));
  }

  /** La seule personne dont le nom contient chacun des mots donnés, sinon `null`. */
  function findPerson(words, people) {
    const keys = keyOf(words).split(' ');
    const found = people.filter((person) => {
      const parts = keyOf(person.name).split(' ');
      return keys.every((key) => parts.some((part) => part.startsWith(key)));
    });
    return found.length === 1 ? found[0] : null;
  }

  function parse(text, { today = new Date(), themes = [], people = [] } = {}) {
    const foundThemes = [];
    const assignees = [];
    const unknown = [];
    let urgency = null;
    const rest = String(text || '').normalize('NFC')
      .replace(/(^|\s)#(\p{L}[\p{L}\d_-]*)/gu, (_, space, raw) => {
        const theme = findTheme(raw, themes);
        if (!foundThemes.includes(theme)) foundThemes.push(theme);
        return space;
      })
      .replace(/(^|\s)!(\p{L}+)/gu, (whole, space, raw) => {
        const level = URGENCIES[normalizeSearch(raw)];
        if (!level) return whole;
        urgency = level;
        return space;
      })
      .replace(/(^|\s)@(\p{L}[\p{L}'’-]*)( \p{L}[\p{L}'’-]*)?/gu, (whole, space, first, second = '') => {
        const both = second && findPerson(first + second, people);
        const person = both || findPerson(first, people);
        if (!person) {
          unknown.push(`@${first}`);
          return whole;
        }
        if (!assignees.includes(person)) assignees.push(person);
        return both ? space : space + second;
      })
      .replace(/\s+/g, ' ').trim();
    // Un nom non reconnu en fin de phrase ne doit pas masquer l'échéance qui le précède.
    const [unknownTail] = rest.match(/(?: @\S+)*$/);
    const { title, dueDate } = extractDate(rest.slice(0, rest.length - unknownTail.length), today);
    return { title: title + unknownTail, dueDate, urgency, theme: foundThemes.join('; ') || null, assignees, unknown };
  }

  const chip = (icon, label, kind = '') => {
    const node = document.createElement('span');
    node.className = `quick-entry-chip ${kind}`;
    node.innerHTML = `<span class="material-symbols-outlined" aria-hidden="true">${icon}</span>`;
    node.append(label);
    return node;
  };

  function describe(entry) {
    const chips = [];
    if (entry.dueDate) {
      const [year, month, day] = entry.dueDate.split('-').map(Number);
      chips.push(['event', new Date(year, month - 1, day).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })]);
    }
    if (entry.urgency) chips.push(['priority_high', entry.urgency === 'high' ? 'Urgente' : 'Peu urgente']);
    if (entry.theme) chips.push(['sell', entry.theme]);
    entry.assignees.forEach((person) => chips.push(['person', person.name]));
    entry.unknown.forEach((name) => chips.push(['help', `${name} : personne non trouvée`, 'is-unknown']));
    return chips;
  }

  /**
   * Barre de saisie. `opts` :
   * - `loadContext()` : thématiques et personnes proposées, relues à chaque prise de focus ;
   * - `create(entry, context)` : enregistre, renvoie `true` si la tâche est créée ;
   * - `openForm(entry)` : ouvre le formulaire complet prérempli.
   */
  function mountBar(container, opts) {
    container.innerHTML = `
      <form class="quick-entry" autocomplete="off">
        <span class="material-symbols-outlined quick-entry-icon" aria-hidden="true">bolt</span>
        <input type="text" maxlength="300" aria-label="Nouvelle tâche en une ligne" placeholder="Nouvelle tâche : Appeler la CAF demain #droits" title="Échéance : demain, vendredi, dans 3 jours, 12/01 — #thématique — @responsable — !urgent">
        <button type="button" class="quick-entry-form-btn">Détails</button>
        <button type="submit" class="quick-entry-submit">Créer</button>
        <div class="quick-entry-chips" aria-live="polite"></div>
      </form>`;
    const form = container.firstElementChild;
    const input = form.querySelector('input');
    const chips = form.querySelector('.quick-entry-chips');
    let context = {};
    let loading = null;

    const preview = () => chips.replaceChildren(...describe(parse(input.value, context)).map((details) => chip(...details)));
    const load = () => {
      loading = opts.loadContext().then((loaded) => {
        context = loaded;
        preview();
      });
      return loading;
    };
    const read = async () => {
      await (loading || load());
      return parse(input.value, context);
    };
    const reset = (text) => {
      input.value = text;
      preview();
    };

    input.addEventListener('focus', () => void load());
    input.addEventListener('input', preview);
    form.querySelector('.quick-entry-form-btn').addEventListener('click', async () => {
      const entry = await read();
      reset('');
      opts.openForm(entry);
    });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const text = input.value;
      if (!text.trim()) return input.focus();
      const entry = await read();
      // Vidé tout de suite : Entrée deux fois de suite ne crée pas deux tâches.
      if (!input.value) return undefined;
      reset('');
      if (!await opts.create(entry, context) && !input.value) reset(text);
      return undefined;
    });
  }

  global.TaskMDAQuickEntry = { parse, describe, findMoment, mountBar };
}(window));
