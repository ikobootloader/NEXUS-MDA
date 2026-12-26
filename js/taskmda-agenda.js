/** Rubrique Calendrier : événements et échéances des tâches, par mois, semaine, année ou liste. S'ajoute à `taskmda-lists.js`. */
(function (global) {
  'use strict';

  const { countOf, icon, capitalize } = global.TaskMDAProjectScreen;
  const THEMES_KEY = 'taskmda_calendar_themes';
  const NO_THEME = 'Sans thématique';
  const DAY = 86400000;
  const SHARING = [['me', 'Moi seulement'], ['team', 'Toute l’équipe']];

  function createSection(tools, opts) {
    const { escapeHtml, toYmd, parseYmd } = opts;
    const { textButton } = tools;
    let day = toYmd(new Date()); // jour choisi ; la période affichée est celle qui le contient

    const addDays = (key, count) => {
      const date = parseYmd(key);
      return toYmd(new Date(date.getFullYear(), date.getMonth(), date.getDate() + count));
    };
    const mondayOf = (key) => addDays(key, -((parseYmd(key).getDay() + 6) % 7));
    const formatDay = (key, options) => capitalize(parseYmd(key).toLocaleDateString('fr-FR', options));
    const LONG = { weekday: 'long', day: 'numeric', month: 'long' };
    const isEvent = ({ kind }) => kind === 'event';
    const isOn = (item, from, to = from) => item.start <= to && item.end >= from;
    const describeHours = ({ from, to }) => (from ? `${from}${to ? ` à ${to}` : ''}` : to ? `jusqu’à ${to}` : '');

    const section = {
      key: 'calendar', root: 'global-calendar-section', content: 'global-calendar-container', word: 'événement', title: 'Calendrier', create: 'Nouvel événement', search: 'Rechercher une date',
      views: [['grid', 'calendar_month', 'Mois'], ['week', 'calendar_view_week', 'Semaine'], ['year', 'calendar_today', 'Année'], ['list', 'view_list', 'Liste']],
      viewId: (view) => `global-calendar-view-${view}`,
      getView: opts.getView,
      setView: opts.setView,
      isAllowed: opts.isViewAllowed,
      sharedKind: 'event',
      choices: { themes: JSON.parse(localStorage.getItem(THEMES_KEY) || '[]') },
      onFiltered: () => localStorage.setItem(THEMES_KEY, JSON.stringify(section.choices.themes || [])),
      idOf: ({ id }) => id,
      nameOf: ({ title }) => title,
      isLate: ({ isLate }) => isLate,
      showsDone: () => true,
      showsSort: () => false,
      drawsEmpty: () => true,
      compare: (a, b) => a.start.localeCompare(b.start) || a.kind.localeCompare(b.kind) || a.from.localeCompare(b.from) || tools.byName(a.title, b.title),
      texts: ({ title, text, theme, source, author, isPersonal }) => [title, text, theme, source, author, isPersonal ? 'Moi seulement' : 'Toute l’équipe'],
      quickFilters: () => [
        ['events', 'Événements', isEvent, 'tasks'],
        ['tasks', 'Échéances', (item) => !isEvent(item), 'events'],
        ['mine', 'Me concerne', ({ isMine }) => isMine],
        ['late', 'En retard', ({ isLate }) => isLate, 'events']
      ],
      filters: () => [
        ['themes', 'Thématiques', listThemes(), (item, themes) => themes.some((theme) => (item.themes.length ? item.themes.includes(theme) : theme === NO_THEME)), true],
        ['sharing', 'Pour qui', SHARING, ({ isPersonal }, value) => isPersonal === (value === 'me')]
      ],
      summarize(items) {
        const count = items.filter((item) => isOn(item, toYmd(new Date())) && !item.isDone).length;
        return count ? `${countOf(count, 'élément')} aujourd’hui` : 'Rien aujourd’hui';
      },
      onLate() {
        if (section.quick.has('late') && section.isAllowed('list')) section.setView('list');
      },
      load: async () => (await opts.load()).map((item) => ({ ...item, themes: opts.extractThemes(item.theme).filter((theme) => !['Général', 'General'].includes(theme)) })),
      isArchived: ({ isArchived }) => isArchived,
      canRestore: ({ canEdit }) => canEdit,
      canDelete: ({ canEdit }) => canEdit,
      describeArchive: (item) => describeDates(item),
      restore: ({ record }) => opts.restore(record.id),
      remove: ({ record }) => opts.remove(record.id),
      open: (item) => (isEvent(item) ? opts.openEvent(item.record.id) : opts.openTask(item.record)),
      startNew: () => opts.createEvent(day),
      itemActions: (item) => [
        ['open_in_full', 'Ouvrir', () => section.open(item)],
        ['content_copy', 'Dupliquer', () => opts.duplicate(item.record)],
        ...(item.canEdit ? [null, ['archive', 'Archiver', () => opts.archive(item.record.id)], ['delete', 'Supprimer', () => opts.remove(item.record.id), true]] : [])
      ],
      pageActions: () => [],
      render,
      actions: {
        'pick-day'(_, { dataset }) { day = dataset.key; return true; },
        'new-on'(_, { dataset }) {
          day = dataset.key;
          void opts.createEvent(day);
          return true;
        },
        step(_, { dataset }) { goTo(Number(dataset.step)); return true; },
        'pick-month'(_, { dataset }) {
          const today = toYmd(new Date());
          day = today.startsWith(dataset.key) ? today : `${dataset.key}-01`;
          void section.setView('grid');
        },
        'pick-date': () => { void askDate(); }
      },
      dropTargets: '[data-day]',
      drop(item, from, { dataset }) {
        const to = dataset.day;
        if (from === to) return;
        if (!isEvent(item)) {
          void tools.moveTask(item.record, from, to);
          return;
        }
        const shift = Math.round((parseYmd(to) - parseYmd(from)) / DAY);
        void opts.moveEvent(item.record, addDays(item.start, shift), addDays(item.end, shift));
      },
      bind(root) {
        // Flèches : passer d'un jour à l'autre.
        root.addEventListener('keydown', (event) => {
          const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
          if (!move || event.target.dataset.act !== 'pick-day') return;
          event.preventDefault();
          day = addDays(event.target.dataset.key, move);
          tools.draw(section);
          root.querySelector(`[data-focus="day:${day}"]`)?.focus();
        });
      }
    };

    /** Thématiques présentes, et celles déjà retenues, pour pouvoir les décocher. */
    function listThemes() {
      const names = new Set([...section.items.flatMap(({ themes }) => themes), ...(section.choices.themes || []).filter((theme) => theme !== NO_THEME)]);
      return [...[...names].sort(tools.byName), NO_THEME].map((theme) => [theme, theme]);
    }

    function goTo(step) {
      const view = section.getView();
      const date = parseYmd(day);
      if (!step) day = toYmd(new Date());
      else if (view === 'week') day = addDays(day, 7 * step);
      else day = toYmd(new Date(date.getFullYear() + (view === 'year' ? step : 0), date.getMonth() + (view === 'year' ? 0 : step), 1));
    }

    async function askDate() {
      const answer = await global.TaskMDAUI.ask({ title: 'Aller à une date', confirmLabel: 'Afficher', fields: [{ name: 'date', label: 'Date', type: 'date', value: day, required: true }] });
      if (!answer) return;
      day = answer.date;
      tools.draw(section);
    }

    /** Premier et dernier jour affichés, et le nom de la période. */
    function readPeriod() {
      const view = section.getView();
      const date = parseYmd(day);
      const year = date.getFullYear();
      if (view === 'year') return { from: `${year}-01-01`, to: `${year}-12-31`, label: String(year) };
      if (view === 'week') {
        const from = mondayOf(day);
        const to = addDays(from, 6);
        const start = formatDay(from, { day: 'numeric', ...(from.slice(0, 7) === to.slice(0, 7) ? {} : { month: 'long' }) });
        return { from, to, label: `${start} au ${formatDay(to, { day: 'numeric', month: 'long', year: 'numeric' })}` };
      }
      return { from: `${day.slice(0, 7)}-01`, to: toYmd(new Date(year, date.getMonth() + 1, 0)), label: formatDay(day, { month: 'long', year: 'numeric' }) };
    }

    // --- Dessin --------------------------------------------------------------------------------------------------------

    const describeDates = ({ start, end }) => {
      const format = { day: 'numeric', month: 'long', year: 'numeric' };
      return start === end ? formatDay(start, format) : `${formatDay(start, format)} au ${formatDay(end, format)}`;
    };

    function renderDetails(item, withHours) {
      const details = [
        withHours && escapeHtml(describeHours(item)),
        `${icon(isEvent(item) ? 'event' : 'task_alt')} ${isEvent(item) ? 'Événement' : escapeHtml(item.source)}`,
        escapeHtml(item.themes.join(', ')),
        item.isDone ? 'Terminée' : item.isLate ? '<span class="is-late">En retard</span>' : '',
        item.isPersonal ? `${icon('lock')} Moi seulement` : isEvent(item) ? escapeHtml(item.author) : ''
      ];
      return `<p class="list-details">${details.filter(Boolean).map((text) => `<span>${text}</span>`).join('')}</p>`;
    }

    function renderEntry(item, withDate) {
      const title = escapeHtml(item.title);
      const when = withDate ? `<span class="agenda-hours">${describeHours(item) || (isEvent(item) ? 'Journée' : 'Échéance')}</span>` : '';
      return `<div class="agenda-entry" data-item="${escapeHtml(item.id)}">${when}
        <div><button type="button" class="agenda-title${item.isDone ? ' is-done' : ''}" data-act="open" data-focus="entry:${escapeHtml(item.id)}" data-action-utility="excluded">${title}</button>${renderDetails(item, !withDate)}</div>
        ${isEvent(item) ? tools.menuButtonHtml(section, 'item-menu', item.id, title) : ''}</div>`;
    }

    function renderChip(item, key) {
      const title = escapeHtml(item.title);
      const state = `${isEvent(item) ? ' is-event' : ''}${item.isDone ? ' is-done' : item.isLate ? ' is-late' : ''}${item.start < key ? ' is-continued' : ''}`;
      const label = escapeHtml([item.title, describeDates(item), describeHours(item)].filter(Boolean).join(', '));
      return `<button type="button" class="project-due${state}" data-act="open" data-item="${escapeHtml(item.id)}" data-focus="chip:${escapeHtml(item.id)}:${key}" ${item.canEdit ? 'draggable="true"' : ''} data-action-utility="excluded" title="${label}">${item.isPersonal ? icon('lock') : ''}${item.from && item.start === key ? `<b>${item.from}</b> ` : ''}${title}</button>`;
    }

    function renderDay(items, date, { max, title, className = '' }) {
      const key = toYmd(date);
      const all = items.filter((item) => isOn(item, key));
      const shown = all.length > max ? all.slice(0, max - 1) : all;
      const label = formatDay(key, LONG);
      const more = all.length > shown.length ? `<button type="button" class="project-day-more" data-act="pick-day" data-key="${key}" data-action-utility="excluded">+ ${all.length - shown.length}</button>` : '';
      return `<div class="project-day${className}${key === toYmd(new Date()) ? ' is-today' : ''}${key === day ? ' is-selected' : ''}" data-day="${key}">
        <button type="button" class="project-day-number" data-act="pick-day" data-key="${key}" data-focus="day:${key}" aria-pressed="${key === day}" aria-label="${label}${all.length ? `, ${countOf(all.length, 'élément')}` : ''}" data-action-utility="excluded">${title}</button>
        <button type="button" class="project-icon-btn agenda-add" data-act="new-on" data-key="${key}" aria-label="Nouvel événement : ${label}" title="Nouvel événement" data-action-utility="excluded">${icon('add')}</button>
        ${shown.map((item) => renderChip(item, key)).join('')}${more}</div>`;
    }

    function renderSelectedDay(items) {
      const entries = items.filter((item) => isOn(item, day));
      return `<section class="panel home-block agenda-day" aria-label="Journée choisie"><div class="home-block-head"><h2>${formatDay(day, LONG)}</h2></div>
        ${entries.map((item) => renderEntry(item, false)).join('') || '<p class="list-details">Journée libre.</p>'}
        ${textButton('Ajouter un événement', `data-act="new-on" data-key="${day}" data-focus="new-on"`)}</section>`;
    }

    function renderHead(label) {
      const step = (value, name, title) => `<button type="button" class="project-icon-btn" data-act="step" data-step="${value}" data-focus="step:${value}" data-action-utility="excluded" aria-label="${title}" title="${title}">${icon(name)}</button>`;
      return `<div class="home-block-head project-calendar-head"><h2><button type="button" class="agenda-period" data-act="pick-date" data-focus="pick-date" data-action-utility="excluded" title="Aller à une date">${label}${icon('expand_more')}</button></h2>
        <div class="project-tools">${step(-1, 'chevron_left', 'Précédent')}${textButton('Aujourd’hui', 'data-act="step" data-step="0" data-focus="step:0"')}${step(1, 'chevron_right', 'Suivant')}</div></div>`;
    }

    function renderList(items, { from, to, label }) {
      // Les retards se lisent d'un coup, quelle que soit leur date.
      const isLateOnly = section.quick.has('late');
      const shown = isLateOnly ? items : items.filter((item) => isOn(item, from, to));
      const dayOf = (item) => (!isLateOnly && item.start < from ? from : item.start);
      const head = isLateOnly ? '<div class="home-block-head"><h2>En retard</h2></div>' : renderHead(label);
      return `<section class="panel home-block">${head}${shown.length ? '' : '<p class="list-details">Rien sur cette période.</p>'}</section>
        ${[...new Set(shown.map(dayOf))].sort().map((key) => `<section class="panel home-block"><div class="home-block-head"><h2>${formatDay(key, { ...LONG, ...(key.slice(0, 4) === toYmd(new Date()).slice(0, 4) ? {} : { year: 'numeric' }) })}</h2></div>${shown.filter((item) => dayOf(item) === key).map((item) => renderEntry(item, true)).join('')}</section>`).join('')}`;
    }

    function renderYear(items, year, label) {
      const months = Array.from({ length: 12 }, (_, index) => {
        const key = `${year}-${String(index + 1).padStart(2, '0')}`;
        const inMonth = items.filter((item) => isOn(item, `${key}-01`, `${key}-31`));
        const events = inMonth.filter(isEvent).length;
        const counts = [events && countOf(events, 'événement'), inMonth.length - events && countOf(inMonth.length - events, 'échéance')].filter(Boolean).join(', ');
        return `<button type="button" data-act="pick-month" data-key="${key}" data-focus="month:${key}" data-action-utility="excluded"><strong>${formatDay(`${key}-01`, { month: 'long' })}</strong><span class="home-row-text">${counts || 'Rien de prévu'}</span></button>`;
      }).join('');
      return `<section class="panel home-block">${renderHead(label)}<div class="project-year">${months}</div></section>`;
    }

    function render(items) {
      const period = readPeriod();
      const view = section.getView();
      const date = parseYmd(day);
      if (view === 'list') return renderList(items, period);
      if (view === 'year') return renderYear(items, date.getFullYear(), period.label);
      const grid = view === 'week'
        ? `<div class="agenda-week">${Array.from({ length: 7 }, (_, index) => parseYmd(addDays(period.from, index))).map((weekday) => renderDay(items, weekday, { max: Infinity, title: capitalize(weekday.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' })) })).join('')}</div>`
        : tools.renderMonth(date.getFullYear(), date.getMonth(), (cell) => renderDay(items, cell, { max: 3, title: cell.getDate(), className: cell.getMonth() === date.getMonth() ? '' : ' is-outside' }));
      return `<div class="agenda"><section class="panel home-block">${renderHead(period.label)}${grid}</section>${renderSelectedDay(items)}</div>`;
    }

    return section;
  }

  /** Événements et tâches datées sous une même forme. */
  function toEntry(kind, record, fields) {
    return { kind, record, id: `${kind}:${record.id || record.taskId}`, from: '', to: '', text: '', source: '', author: '', isDone: false, isLate: false, isArchived: false, ...fields };
  }

  global.TaskMDAAgenda = { createSection, toEntry };
}(window));
