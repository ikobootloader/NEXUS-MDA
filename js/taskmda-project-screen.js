/** Écran projet : onglets, présentations des tâches, documents et notes, aperçu et journal. */
(function (global) {
  'use strict';

  const STATUSES = [['todo', 'À faire'], ['en-cours', 'En cours'], ['suspendu', 'Suspendu'], ['termine', 'Terminé']];
  const TABS = { overview: 'overview', library: 'library', docs: 'library', notes: 'library', chat: 'chat', team: 'team' };
  const PAGE_SIZE = 50;
  const FILTER_IDS = ['project-task-assignee-kind', 'project-task-status', 'project-task-theme-filter', 'project-task-third-party', 'project-task-filter-epic', 'project-task-filter-feature'];
  const FILE_KINDS = { image: 'Image', pdf: 'PDF', office: 'Office', other: 'Autre fichier' };
  const FILE_ICONS = { note: 'sticky_note_2', image: 'image', pdf: 'picture_as_pdf', office: 'description', other: 'draft' };
  const DAY = 86400000;
  const WEEK_WIDTH = 84;
  const COMPACT_KEY = 'taskmda_project_task_compact';

  // Journal : type d'événement → rubrique du filtre et phrase, complétée par le nom de l'élément.
  const ACTIVITIES = {
    CREATE_PROJECT: ['project', 'a créé le projet'],
    UPDATE_PROJECT: ['project', 'a modifié le projet'],
    CREATE_TASK: ['task', 'a créé la tâche'],
    UPDATE_TASK: ['task', 'a modifié la tâche'],
    DELETE_TASK: ['task', 'a supprimé la tâche'],
    MOVE_TASK_TO_FEATURE: ['task', 'a changé le lot de la tâche'],
    CREATE_DOCUMENT: ['document', 'a ajouté le document'],
    UPDATE_DOCUMENT: ['document', 'a modifié le document'],
    DELETE_DOCUMENT: ['document', 'a supprimé le document'],
    CREATE_NOTE: ['note', 'a écrit la note'],
    UPDATE_NOTE: ['note', 'a modifié la note'],
    DELETE_NOTE: ['note', 'a supprimé la note'],
    SEND_MESSAGE: ['message', 'a écrit un message'],
    UPDATE_MESSAGE: ['message', 'a modifié un message'],
    DELETE_MESSAGE: ['message', 'a supprimé un message'],
    ADD_MEMBER: ['member', 'a ajouté le membre'],
    REMOVE_MEMBER: ['member', 'a retiré le membre'],
    CREATE_INVITE: ['member', 'a invité'],
    UPDATE_INVITE: ['member', 'a mis à jour l’invitation de'],
    CREATE_GROUP: ['structure', 'a créé le groupe'],
    UPDATE_GROUP: ['structure', 'a modifié le groupe'],
    DELETE_GROUP: ['structure', 'a supprimé le groupe'],
    ADD_THEME: ['structure', 'a ajouté la thématique'],
    REMOVE_THEME: ['structure', 'a retiré la thématique'],
    CREATE_EPIC: ['structure', 'a créé le chantier'],
    UPDATE_EPIC: ['structure', 'a modifié le chantier'],
    DELETE_EPIC: ['structure', 'a supprimé le chantier'],
    CREATE_FEATURE: ['structure', 'a créé le lot'],
    UPDATE_FEATURE: ['structure', 'a modifié le lot'],
    DELETE_FEATURE: ['structure', 'a supprimé le lot'],
    MOVE_FEATURE_TO_EPIC: ['structure', 'a déplacé le lot']
  };
  const STATUS_ACTIVITIES = { termine: 'a terminé la tâche', suspendu: 'a suspendu la tâche', 'en-cours': 'a commencé la tâche', todo: 'a remis à faire la tâche' };
  const ID_KEYS = ['taskId', 'docId', 'noteId', 'groupId', 'inviteId', 'featureId', 'epicId', 'userId'];

  const byId = (id) => document.getElementById(id);
  const plural = (count) => (count > 1 ? 's' : '');
  const countOf = (count, word) => `${count} ${word}${plural(count)}`;
  const { icon, textButton } = global.TaskMDAWorkflowScreen;
  const capitalize = (text) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
  const startOfDay = (value) => new Date(new Date(value).setHours(0, 0, 0, 0));
  const daysBetween = (from, to) => Math.round((startOfDay(to) - startOfDay(from)) / DAY);
  const shortDate = (date) => date.toLocaleDateString('fr-FR', {
    day: 'numeric', month: 'short', ...(Math.abs(daysBetween(new Date(), date)) > 300 ? { year: 'numeric' } : {})
  });

  /** Échéance en quelques mots : « Demain », « 31 déc. », « 23 → 31 déc. » ; les mois et années gardent leur libellé. */
  function describeDate(label, time) {
    const [start, end] = (label.match(/\d{2}\/\d{2}\/\d{4}/g) || []).map((day) => new Date(`${day.split('/').reverse().join('-')}T00:00`));
    if (end) return `${start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear() ? start.getDate() : shortDate(start)} → ${shortDate(end)}`;
    if (start && label.length > 10) return label.replace(/[\d/]+/, shortDate(start)); // « À partir du … », « Jusqu'au … »
    if (!Number.isFinite(time)) return label === 'Non définie' ? '' : label;
    if (!/^\d{2}\/\d{2}\/\d{4}$/.test(label)) return label;
    const date = new Date(time);
    return { '-1': 'Hier', 0: 'Aujourd’hui', 1: 'Demain' }[daysBetween(new Date(), date)] || shortDate(date);
  }

  /** Champs d'échéance à enregistrer ; `mode` : date, month, year ou period. */
  function toDeadline(readDeadline, mode, start, end = '') {
    const only = (name, value) => (mode === name && value) || null;
    const fields = {
      deadlineMode: start || end ? mode : 'date', deadlineDate: only('date', start), deadlineMonth: only('month', start),
      deadlineYear: only('year', start), deadlineStart: only('period', start), deadlineEnd: only('period', end)
    };
    return { ...fields, dueDate: readDeadline(fields).dueDate || null };
  }

  function createModule(opts) {
    const { escapeHtml, toYmd } = opts;
    const quick = new Set(); // boutons rapides actifs : mine, late, urgent, done
    const limits = new Map(); // nombre de lignes affichées, par liste
    let archivesOpen = false;
    let calendarMonth = startOfDay(new Date());
    let calendarByYear = false;
    let calendarDay = '';
    let menuButton = null;
    let menuActions = [];

    const show = (id, html) => global.TaskMDAUI.patchHtml(byId(id), html);
    const tabOf = (view) => TABS[view] || 'tasks';
    const isDone = (task) => task.status === 'termine';

    // --- Navigation -------------------------------------------------------------------------------------------------

    function showView(view) {
      const tab = tabOf(view);
      const state = opts.getState();
      document.querySelectorAll('#project-tabs [role="tab"]').forEach((button) => {
        const selected = tabOf(button.dataset.projectView) === tab;
        button.classList.toggle('hidden', !opts.isViewAllowed(button.dataset.projectView));
        button.setAttribute('aria-selected', String(selected));
        button.tabIndex = selected ? 0 : -1;
      });
      document.querySelectorAll('#project-detail [role="tabpanel"]').forEach((panel) => {
        panel.classList.toggle('hidden', panel.id !== `project-panel-${tab}`);
      });
      document.querySelectorAll('.project-segment [data-project-view]').forEach((button) => {
        button.classList.toggle('hidden', !opts.isViewAllowed(button.dataset.projectView));
        button.setAttribute('aria-pressed', String(button.dataset.projectView === view));
      });
      document.querySelector('[data-quick-entry="project"]').classList.toggle('hidden', tab !== 'tasks' || !opts.canCreateTask(state));
      if (tab !== 'tasks') setFocus(false);
      render();
    }

    function setFocus(focused) {
      const screen = byId('project-detail');
      if (screen.classList.contains('is-focus') === focused) return;
      screen.classList.toggle('is-focus', focused);
      const button = byId('btn-project-work-focus');
      const label = focused ? 'Quitter le plein écran' : 'Plein écran';
      button.setAttribute('aria-pressed', String(focused));
      button.setAttribute('aria-label', label);
      button.title = label;
      button.firstElementChild.textContent = focused ? 'close_fullscreen' : 'open_in_full';
      // Refusé par certains postes : l'écran allégé suffit alors.
      if (focused) document.documentElement.requestFullscreen?.().catch(() => {});
      else if (document.fullscreenElement) void document.exitFullscreen();
    }

    // --- Menu « Autres actions » d'une tâche, d'un document ou d'une note ---------------------------------------------

    /** `actions` : [icône, libellé, action, dangereuse]. Le menu s'ouvre ensuite par l'attribut `popovertarget` du bouton. */
    function fillMenu(button, actions) {
      menuButton?.style.removeProperty('anchor-name');
      menuButton = button;
      menuButton.style.setProperty('anchor-name', '--project-item-menu');
      menuActions = actions;
      byId('project-item-menu').innerHTML = actions.map(([name, label, , danger, hint], index) => `
        <button type="button" data-menu-action="${index}" popovertarget="project-item-menu" popovertargetaction="hide"${danger ? ' class="is-danger"' : ''}>${icon(name)}<span>${escapeHtml(label)}${hint ? `<small>${hint}</small>` : ''}</span></button>`).join('');
    }

    const menuButtonHtml = (data, name) => `<button type="button" class="project-icon-btn" ${data} popovertarget="project-item-menu" aria-label="Autres actions : ${name}" title="Autres actions">${icon('more_horiz')}</button>`;

    function taskActions(task) {
      const state = opts.getState();
      const canEdit = opts.canEditTask(task, state);
      return [
        canEdit && ['event', 'Convertir en événement', () => opts.convertTaskToEvent(task.taskId)],
        canEdit && ['create_new_folder', 'Convertir en projet', () => opts.convertTask(task.taskId)],
        ['mail', 'Envoyer par e-mail', () => opts.emailTask(task.taskId)],
        canEdit && ['archive', 'Archiver', () => opts.archiveTask(task.taskId)],
        opts.canDeleteTask(task, state) && ['delete', 'Supprimer', () => opts.deleteTask(task.taskId), true]
      ].filter(Boolean);
    }

    // --- Une tâche : ligne, ligne courte ou carte ---------------------------------------------------------------------

    const formatDue = (task) => describeDate(opts.formatTaskDeadline(task), opts.getTaskEffectiveDueTimestamp(task));

    function describeSubtasks(task) {
      const subtasks = task.subtasks || [];
      return subtasks.length ? `${countOf(subtasks.filter((subtask) => subtask.done).length, 'sous-tâche')} sur ${subtasks.length}` : '';
    }

    function describeTask(task) {
      const state = opts.getState();
      const files = (task.attachments || []).length;
      return [
        opts.extractThemes(task.theme).join(', '),
        [opts.getEpicName(task, state), opts.getFeatureName(task, state)].filter(Boolean).join(' › '),
        opts.getGroupName(task, state),
        task.thirdParty === true && `Tiers${task.thirdPartyName ? ` : ${task.thirdPartyName}` : ''}`,
        opts.getRecurrenceLabel(task),
        describeSubtasks(task),
        files && countOf(files, 'fichier')
      ].filter(Boolean).join(' · ');
    }

    /** `layout` : `row` (liste), `short` (aperçu) ou `card` (tableau et cartes). */
    function renderTask(task, layout = 'row') {
      const state = opts.getState();
      const id = escapeHtml(task.taskId);
      const title = escapeHtml(task.title || 'Tâche');
      const locked = opts.canChangeStatus(task, state) ? '' : 'disabled';
      const { isOverdue, isDueToday } = opts.getTaskDueStatus(task);
      const details = describeTask(task);
      const people = opts.renderPeople(opts.getAssignees(task, state).map(({ userId, name }) => ({ userId, name })), 3);
      const due = `<time class="project-task-due${isOverdue ? ' is-late' : isDueToday ? ' is-today' : ''}" title="${escapeHtml(opts.formatTaskDeadline(task))}">${escapeHtml(formatDue(task))}</time>`;
      const check = `<input type="checkbox" class="project-check" data-task-check aria-label="Réalisée : ${title}" ${isDone(task) ? 'checked' : ''} ${locked}>`;
      const main = `<div class="project-task-main">
        <button type="button" class="project-task-title">${title}</button>${task.urgency === 'high' ? icon('flag', 'project-task-flag').replace('aria-hidden="true"', 'role="img" aria-label="Urgente" title="Urgente"') : ''}
        ${details ? `<span class="project-task-details">${escapeHtml(details)}</span>` : ''}${opts.buildLockHint(task)}
      </div>`;
      const status = `<select class="project-status" data-task-status aria-label="Statut : ${title}" ${locked}>${STATUSES.map(([key, label]) => `<option value="${key}"${key === (task.status || 'todo') ? ' selected' : ''}>${label}</option>`).join('')}</select>`;
      const menu = menuButtonHtml('data-task-menu', title);
      const className = `project-task task-completion-fx-anchor is-${layout}${isDone(task) ? ' is-done' : ''}`;
      const data = `data-task-entity-id="${id}" data-task-source-type="project" data-task-project-id="${escapeHtml(state.project.projectId)}"`;
      if (layout === 'short') return `<div class="${className}" ${data}>${check}${main}${due}</div>`;
      if (layout === 'card') {
        return `<article id="task-card-${id}" class="${className}" ${data} ${locked || opts.getView() !== 'kanban' ? '' : 'draggable="true"'}>
          <div class="project-task-head">${check}${main}${menu}</div>
          <div class="project-task-foot">${due}${status}<span class="project-task-people">${people}</span></div>
        </article>`;
      }
      return `<div id="task-card-${id}" class="${className}" ${data}>${check}${main}<span class="project-task-people">${people}</span>${due}${status}${menu}</div>`;
    }

    // --- Tâches : filtres ---------------------------------------------------------------------------------------------

    const listActiveTasks = (state) => opts.applyPendingTasks(state.tasks || []).filter((task) => !task.archivedAt);
    const readFilter = (id) => byId(id).value || 'all';
    const byDue = (a, b) => {
      const [first, second] = [opts.getTaskEffectiveDueTimestamp(a), opts.getTaskEffectiveDueTimestamp(b)];
      return first === second ? 0 : first - second;
    };

    function matchesHierarchy(value, wanted) {
      return wanted === 'all' || (wanted === '__none__' ? !value : value === wanted);
    }

    function listFilteredTasks(state) {
      const query = `${opts.getGlobalQuery()} ${byId('project-task-search').value}`.trim();
      const [people, status, theme, thirdParty, epicId, featureId] = FILTER_IDS.map(readFilter);
      const epicByFeature = new Map((state.features || []).filter((feature) => feature.status !== 'archived').map((feature) => [feature.featureId, feature.epicId || '']));
      return listActiveTasks(state).filter((task) => {
        const names = opts.getAssignees(task, state).map(({ name }) => name).join(' ');
        return opts.matchesQuery([task.title, task.description, names, task.theme, task.thirdPartyName, opts.getGroupName(task, state)], query)
          && (!quick.has('mine') || opts.isMine(task, state))
          && (!quick.has('late') || opts.getTaskDueStatus(task).isOverdue)
          && (!quick.has('urgent') || task.urgency === 'high')
          && (status === 'all' || (task.status || 'todo') === status)
          && opts.matchesPeople(task, state, people)
          && opts.matchesThirdParty(task, thirdParty)
          && (theme === 'all' || opts.matchesQuery([task.theme], theme))
          && matchesHierarchy(epicByFeature.get(task.featureId) || '', epicId)
          && matchesHierarchy(task.featureId || '', featureId);
      }).sort(byDue);
    }

    /** Listes proposées par « Filtrer » : membres et agents affectés, thématiques, chantiers et lots du projet. */
    function refreshFilters(state) {
      const fill = (id, label, groups) => {
        const select = byId(id);
        const previous = readFilter(id);
        select.innerHTML = `<option value="all">${label}</option>${groups.map(([value, text]) => `<option value="${escapeHtml(value)}">${escapeHtml(text)}</option>`).join('')}`;
        select.value = groups.some(([value]) => value === previous) ? previous : 'all';
      };
      const active = (items) => (items || []).filter((item) => item.status !== 'archived');
      const people = new Map(state.members.map((member) => [`person:${member.userId}`, opts.getUserName(member.userId, member.displayName)]));
      listActiveTasks(state).forEach((task) => opts.getAssignees(task, state).forEach(({ userId, agentId, name }) => {
        if (name) people.set(`person:${userId || agentId || name}`, name);
      }));
      const themes = [...new Set(listActiveTasks(state).flatMap((task) => opts.extractThemes(task.theme)))].sort((a, b) => a.localeCompare(b, 'fr'));
      fill('project-task-assignee-kind', 'Tout le monde', [
        ...[...people].sort((a, b) => a[1].localeCompare(b[1], 'fr')),
        ['members', 'Membres uniquement'], ['agents', 'Agents uniquement'], ['mixed', 'Agents et membres ensemble']
      ]);
      fill('project-task-theme-filter', 'Toutes', themes.map((theme) => [theme, theme]));
      fill('project-task-filter-epic', 'Tous', [['__none__', 'Sans chantier'], ...active(state.epics).map(({ epicId, name }) => [epicId, name || 'Chantier'])]);
      const epicId = readFilter('project-task-filter-epic');
      fill('project-task-filter-feature', 'Tous', [
        ['__none__', 'Sans lot'],
        ...active(state.features).filter((feature) => matchesHierarchy(feature.epicId || '', epicId)).map(({ featureId, name }) => [featureId, name || 'Lot'])
      ]);
    }

    function resetFilters() {
      quick.clear();
      limits.clear();
      calendarDay = '';
      byId('project-task-search').value = '';
      FILTER_IDS.forEach((id) => { byId(id).value = 'all'; });
    }

    // --- Tâches : présentations ---------------------------------------------------------------------------------------

    /** Premières lignes d'une liste, puis un bouton pour voir la suite. */
    function renderLimited(items, key, size, renderItem) {
      const limit = Math.max(size, limits.get(key) || 0);
      const hidden = items.length - limit;
      const more = hidden > 0 ? textButton(`Voir ${hidden > 1 ? `les ${hidden} autres` : 'l’autre'}`, `data-show-more="${key}" data-size="${limit + PAGE_SIZE}"`) : '';
      return items.slice(0, limit).map(renderItem).join('') + more;
    }

    function renderBoard(tasks, state) {
      const canCreate = opts.canCreateTask(state);
      return `<div id="kanban-board" class="project-board">${STATUSES.map(([key, label]) => {
        const column = tasks.filter((task) => (task.status || 'todo') === key);
        if (key === 'termine') column.sort((a, b) => Number(b.completedAt || 0) - Number(a.completedAt || 0));
        const add = canCreate ? `<button type="button" class="project-icon-btn kanban-col-add-btn" data-add-task="${key}" aria-label="Ajouter une tâche : ${label}" title="Ajouter une tâche">${icon('add')}</button>` : '';
        return `<section class="project-column" data-col="${key}" aria-label="${label}">
          <h3>${label} <span>${column.length}</span>${add}</h3>
          ${renderLimited(column, key, key === 'termine' ? 3 : 30, (task) => renderTask(task, 'card'))}
        </section>`;
      }).join('')}</div>`;
    }

    /** Début et fin d'une tâche ; `null` si elle n'a pas d'échéance. */
    function getTaskSpan(task) {
      const due = opts.getTaskEffectiveDueTimestamp(task);
      if (!Number.isFinite(due)) return null;
      const period = opts.getTaskPeriod(task);
      const end = startOfDay(due);
      const start = startOfDay(period ? opts.parseYmd(period.start) : (opts.parseYmd(task.requestDate) || task.createdAt || end));
      return { start: start > end ? end : start, end };
    }

    function renderPlanning(tasks) {
      const today = startOfDay(new Date());
      const spans = tasks.map(getTaskSpan);
      const dated = spans.filter(Boolean);
      const first = new Date(Math.min(today, ...dated.map(({ start }) => start)));
      const monday = new Date(first.getFullYear(), first.getMonth(), first.getDate() - ((first.getDay() + 6) % 7));
      const last = Math.max(today, ...dated.map(({ end }) => end));
      const weeks = Math.max(6, Math.ceil((daysBetween(monday, last) + 1) / 7));
      const part = (days) => `${((days / (weeks * 7)) * 100).toFixed(3)}%`;
      const now = `<b style="left:${part(daysBetween(monday, today) + 0.5)}" title="Aujourd’hui"></b>`;
      const heads = Array.from({ length: weeks }, (_, week) => {
        const date = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + week * 7);
        return `<span style="left:${part(week * 7)}">${date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', ...(week === 0 || date.getMonth() === 0 && date.getDate() < 8 ? { year: '2-digit' } : {}) })}</span>`;
      }).join('');
      const rows = tasks.map((task, index) => {
        const title = escapeHtml(task.title || 'Tâche');
        const span = spans[index];
        const state = isDone(task) ? 'is-done' : opts.getTaskDueStatus(task).isOverdue ? 'is-late' : '';
        const detail = span && [`Du ${span.start.toLocaleDateString('fr-FR')} au ${span.end.toLocaleDateString('fr-FR')}`, describeSubtasks(task)].filter(Boolean).join(', ');
        const bar = span
          ? `<i class="${state}" style="left:${part(daysBetween(monday, span.start))};width:${part(daysBetween(span.start, span.end) + 1)}" title="${detail}"></i>`
          : '<span class="project-planning-undated">Sans échéance</span>';
        return `<div class="project-planning-row" data-task-entity-id="${escapeHtml(task.taskId)}"><button type="button" class="project-task-title" title="${title}">${title}</button><div class="project-track">${now}${bar}</div></div>`;
      }).join('');
      return `<section id="project-planning" class="panel home-block project-planning" data-today="${daysBetween(monday, today) / 7}">
        <div style="min-width:${230 + weeks * WEEK_WIDTH}px;--weeks:${weeks}"><div class="project-planning-row is-head"><span>Tâche</span><div class="project-track">${heads}</div></div>${rows}</div>
      </section>`;
    }

    function renderCalendar(tasks) {
      const [year, month] = [calendarMonth.getFullYear(), calendarMonth.getMonth()];
      const today = toYmd(new Date());
      const spans = tasks.map((task) => {
        const due = opts.getTaskDueKey(task);
        const { start, end } = opts.getTaskPeriod(task) || { start: due, end: due };
        return { task, start, end };
      }).filter(({ end }) => end);
      const during = (from, to) => spans.filter(({ start, end }) => start <= to && end >= from).map(({ task }) => task);
      const inMonth = (index) => during(toYmd(new Date(year, index, 1)), toYmd(new Date(year, index + 1, 0)));
      const monthName = calendarMonth.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
      const head = `<div class="home-block-head project-calendar-head">
        <h2>${calendarByYear ? year : capitalize(monthName)}</h2>
        <div class="project-tools">
          <button type="button" class="project-icon-btn" data-calendar-step="-1" aria-label="Précédent">${icon('chevron_left')}</button>
          ${textButton('Aujourd’hui', 'data-calendar-step="0"')}
          <button type="button" class="project-icon-btn" data-calendar-step="1" aria-label="Suivant">${icon('chevron_right')}</button>
          <div class="project-segment" role="group" aria-label="Période affichée">
            <button type="button" data-calendar-year="" aria-pressed="${!calendarByYear}">Mois</button>
            <button type="button" data-calendar-year="1" aria-pressed="${calendarByYear}">Année</button>
          </div>
        </div>
      </div>`;
      if (calendarByYear) {
        const months = Array.from({ length: 12 }, (_, index) => {
          const count = inMonth(index).length;
          return `<button type="button" data-calendar-month="${index}"><strong>${capitalize(new Date(year, index, 1).toLocaleDateString('fr-FR', { month: 'long' }))}</strong><span class="home-row-text">${count ? countOf(count, 'tâche') : 'Rien de prévu'}</span></button>`;
        }).join('');
        return `<section class="panel home-block">${head}<div class="project-year">${months}</div></section>`;
      }
      const lead = (new Date(year, month, 1).getDay() + 6) % 7;
      const cells = Math.ceil((lead + new Date(year, month + 1, 0).getDate()) / 7) * 7;
      const days = Array.from({ length: cells }, (_, index) => {
        const date = new Date(year, month, index - lead + 1);
        const key = toYmd(date);
        const dayTasks = during(key, key);
        const chips = dayTasks.slice(0, 3).map((task) => {
          const title = escapeHtml(task.title || 'Tâche');
          const state = isDone(task) ? ' is-done' : opts.getTaskDueStatus(task).isOverdue ? ' is-late' : '';
          return `<button type="button" class="project-due${state}" data-task-entity-id="${escapeHtml(task.taskId)}" title="${title}">${title}</button>`;
        }).join('');
        const className = `project-day${date.getMonth() === month ? '' : ' is-outside'}${key === today ? ' is-today' : ''}${key === calendarDay ? ' is-selected' : ''}`;
        const label = `${date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}${dayTasks.length ? `, ${countOf(dayTasks.length, 'tâche')}` : ''}`;
        return `<div class="${className}"><button type="button" class="project-day-number" data-calendar-day="${key}" aria-label="${label}">${date.getDate()}</button>${chips}${dayTasks.length > 3 ? `<button type="button" class="project-day-more" data-calendar-day="${key}">+ ${dayTasks.length - 3}</button>` : ''}</div>`;
      }).join('');
      const listed = calendarDay ? during(calendarDay, calendarDay) : inMonth(month);
      const listTitle = calendarDay ? opts.parseYmd(calendarDay).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) : monthName;
      return `<section class="panel home-block">${head}<div class="project-month">${['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((day) => `<div class="project-weekday">${day}</div>`).join('')}${days}</div></section>
        <section class="panel home-block"><div class="home-block-head"><h2>Échéances : ${listTitle}</h2>${calendarDay ? textButton('Tout le mois', 'data-calendar-day=""') : ''}</div>
          ${renderLimited(listed, 'calendar', PAGE_SIZE, (task) => renderTask(task)) || '<p class="home-empty">Aucune tâche prévue.</p>'}</section>`;
    }

    const TASK_VIEWS = {
      kanban: renderBoard,
      list: (tasks) => `<section class="panel home-block">${renderLimited(tasks, 'list', PAGE_SIZE, (task) => renderTask(task))}</section>`,
      cards: (tasks) => `<div class="project-cards">${renderLimited(tasks, 'cards', PAGE_SIZE, (task) => renderTask(task, 'card'))}</div>`,
      gantt: renderPlanning,
      timeline: renderCalendar
    };

    function renderEmptyTasks(total, hiddenDone) {
      let content = 'Aucune tâche ne correspond.' + textButton('Effacer les filtres', 'data-clear-filters');
      if (!total) content = 'Aucune tâche pour l’instant.';
      else if (hiddenDone) content = `Tout est réalisé.${textButton(`Voir ${hiddenDone > 1 ? `les ${hiddenDone} tâches terminées` : 'la tâche terminée'}`, 'data-quick-filter="done"')}`;
      return `<section class="panel home-block project-empty">${content}</section>`;
    }

    /** Onglet Tâches : seule la présentation affichée est dessinée. */
    function renderTasks() {
      const state = opts.getState();
      const view = opts.getView();
      if (!state?.project || !TASK_VIEWS[view]) return;
      const filtered = listFilteredTasks(state);
      const showsDone = view === 'kanban' || quick.has('done') || readFilter('project-task-status') === 'termine';
      const visible = showsDone ? filtered : filtered.filter((task) => !isDone(task));
      const filterCount = FILTER_IDS.filter((id) => readFilter(id) !== 'all').length;
      document.querySelectorAll('.project-chip[data-quick-filter]').forEach((button) => button.setAttribute('aria-pressed', String(quick.has(button.dataset.quickFilter))));
      document.querySelector('.project-chip[data-quick-filter="done"]').classList.toggle('hidden', view === 'kanban');
      const filterButton = byId('btn-project-filters');
      filterButton.classList.toggle('is-active', filterCount > 0);
      filterButton.lastElementChild.textContent = filterCount ? `Filtrer (${filterCount})` : 'Filtrer';
      const isFiltered = Boolean(filterCount || quick.size || byId('project-task-search').value);
      document.querySelector('#project-panel-tasks .project-tools [data-clear-filters]').classList.toggle('hidden', !isFiltered);
      show('project-tasks-view', visible.length || view === 'timeline' || (view === 'kanban' && !isFiltered)
        ? TASK_VIEWS[view](visible, state)
        : renderEmptyTasks(listActiveTasks(state).length, filtered.length));
      const planning = byId('project-planning');
      if (planning && !planning.dataset.placed) {
        planning.dataset.placed = '1';
        planning.scrollLeft = Math.max(0, Number(planning.dataset.today) - 1) * WEEK_WIDTH;
      }
      renderArchives(state);
      opts.onTasksRendered();
    }

    function renderArchives(state) {
      const archived = opts.applyPendingTasks(state.tasks || []).filter((task) => task.archivedAt).sort((a, b) => b.archivedAt - a.archivedAt);
      const button = byId('view-archives');
      button.classList.toggle('hidden', !archived.length || !opts.isViewAllowed('archives'));
      button.setAttribute('aria-expanded', String(archivesOpen));
      button.textContent = archivesOpen ? 'Masquer les tâches archivées' : `Voir ${archived.length > 1 ? `les ${archived.length} tâches archivées` : 'la tâche archivée'}`;
      byId('archives-section').classList.toggle('hidden', !archivesOpen || button.classList.contains('hidden'));
      show('archived-tasks-container', renderLimited(archived, 'archives', PAGE_SIZE, (task) => {
        const id = escapeHtml(task.taskId);
        return `<div class="project-file" data-task-entity-id="${id}">
          <div class="project-task-main"><button type="button" class="project-task-title">${escapeHtml(task.title || 'Tâche')}</button><span class="project-task-details">Archivée le ${new Date(task.archivedAt).toLocaleDateString('fr-FR')}</span></div>
          ${opts.canEditTask(task, state) ? textButton('Restaurer', 'data-task-restore') : ''}
          ${opts.canDeleteTask(task, state) ? `<button type="button" class="project-icon-btn" data-task-delete aria-label="Supprimer : ${escapeHtml(task.title || 'Tâche')}" title="Supprimer">${icon('delete')}</button>` : ''}
        </div>`;
      }));
    }

    // --- Documents et notes -------------------------------------------------------------------------------------------

    function listDocuments(state) {
      const taskTitles = new Map((state.tasks || []).map((task) => [task.taskId, task.title || 'Tâche']));
      const noteTitles = new Map((state.notes || []).map((note) => [note.noteId, note.title || 'Note']));
      const attached = (state.tasks || []).flatMap((task) => (task.attachments || []).flatMap((file, attachmentIndex) => (file.shareToDocs === false ? [] : {
        ...file, sourceType: 'task-attachment', taskId: task.taskId, attachmentIndex, uploadedAt: task.updatedAt || task.createdAt,
        createdBy: task.createdBy, theme: file.theme || task.theme, linkedTaskIds: [task.taskId]
      })));
      const own = opts.applyPendingDocuments(state.documents || []).map((doc) => ({ ...doc, sourceType: 'project-doc', uploadedAt: doc.uploadedAt || doc.createdAt }));
      return [...attached, ...own].map((doc, index) => {
        const links = [...(doc.linkedTaskIds || []).map((id) => taskTitles.get(id)), ...(doc.linkedNoteIds || []).map((id) => noteTitles.get(id))].filter(Boolean);
        const theme = doc.theme === 'General' ? '' : String(doc.theme || '');
        const kind = opts.getDocumentCategory(doc);
        return {
          key: doc.docId || `${doc.taskId}-${doc.attachmentIndex}`, doc, kind, theme, links,
          title: doc.name || `Document ${index + 1}`, at: Number(doc.uploadedAt || 0), size: Number(doc.size || 0),
          author: opts.getUserName(doc.createdBy, doc.createdByName), search: [doc.name, doc.type, doc.notes, theme, ...links].join(' ')
        };
      });
    }

    function listNotes(state, mode) {
      const taskTitles = new Map((state.tasks || []).map((task) => [task.taskId, task.title || 'Tâche']));
      return opts.listNotes(state).filter((note) => opts.matchesNoteMode(note, mode)).map((note) => {
        const theme = String(note.theme || '');
        const links = (note.linkedTaskIds || []).map((id) => taskTitles.get(id)).filter(Boolean);
        const tags = (note.tags || []).map((tag) => `#${tag}`);
        return {
          key: note.noteId, note, kind: 'note', theme, links, tags, title: note.title || 'Note sans titre', at: Number(note.updatedAt || note.createdAt || 0), size: 0,
          author: opts.getUserName(note.createdBy, note.createdByName), search: [note.title, note.content, theme, ...tags, ...links].join(' ')
        };
      });
    }

    const SORTS = {
      recent: (a, b) => Number(Boolean(b.note?.pinnedAt)) - Number(Boolean(a.note?.pinnedAt)) || b.at - a.at,
      oldest: (a, b) => a.at - b.at,
      name: (a, b) => a.title.localeCompare(b.title, 'fr'),
      'size-desc': (a, b) => b.size - a.size,
      'size-asc': (a, b) => a.size - b.size
    };

    const documentRef = (doc) => opts.encodeDocumentRef(doc);

    function openLibraryItem({ doc, note }) {
      if (note) void opts.openNote(note.noteId);
      else void opts.openDocument(documentRef(doc));
    }

    function documentActions({ doc }, state) {
      const owned = doc.sourceType === 'project-doc';
      const canEdit = owned ? opts.canManageDocument(doc) : opts.canEditTask(state.tasks.find((task) => task.taskId === doc.taskId), state);
      return [
        ['open_in_full', 'Ouvrir', () => opts.openDocument(documentRef(doc))],
        canEdit && opts.isEditable(doc) && ['edit', 'Modifier le contenu', () => opts.editDocument(`${state.project.projectId}:${owned ? `project-doc:${doc.docId}` : `${doc.taskId}:${doc.attachmentIndex}`}`)],
        ['download', 'Télécharger', () => opts.downloadDocument(documentRef(doc))],
        ...(doc.linkedNoteIds || []).flatMap((noteId) => {
          const note = (state.notes || []).find((item) => item.noteId === noteId);
          return note ? [['sticky_note_2', `Ouvrir la note « ${note.title || 'Note'} »`, () => opts.openNote(noteId)]] : [];
        }),
        owned && ['delete', 'Retirer', () => opts.removeDocument(doc.docId), true],
        !owned && canEdit && ['delete', 'Supprimer', () => opts.removeAttachment(doc.taskId, doc.attachmentIndex), true]
      ].filter(Boolean);
    }

    function noteActions({ note }, state) {
      const { noteId } = note;
      const open = ['open_in_full', 'Ouvrir', () => opts.openNote(noteId)];
      const calendar = ['calendar_add_on', 'Ajouter au calendrier…', () => opts.openNoteCalendar(noteId)];
      const proposal = ['how_to_vote', 'Créer une proposition…', () => opts.openNoteProposal(noteId)];
      if (!opts.canManageNote(note, state)) return note.archivedAt ? [open] : [open, calendar, proposal];
      if (note.archivedAt) return [open, ['unarchive', 'Restaurer', () => opts.restoreNote(noteId)]];
      return [
        open,
        ['push_pin', note.pinnedAt ? 'Désépingler' : 'Épingler', () => opts.pinNote(note)],
        ['campaign', note.shareToGlobalFeed ? 'Retirer du fil d’info' : 'Publier au fil d’info', () => opts.publishNote(note)],
        calendar,
        proposal,
        ['task_alt', 'Convertir en tâche', () => opts.convertNote(noteId)],
        ['ios_share', 'Exporter…', () => opts.exportNote(note)],
        ['archive', 'Archiver', () => opts.archiveNote(noteId)],
        ['delete', 'Supprimer', () => opts.deleteNote(noteId), true]
      ];
    }

    const canAddDocument = (view) => view !== 'notes' && opts.isViewAllowed('docs') && opts.canAddDocument(opts.getState());

    /** Fichiers déposés, choisis ou liés : ils sont rangés dans le projet, puis complétés dans leur fiche. */
    function bindDocumentInputs() {
      const input = byId('project-doc-files');
      byId('btn-project-doc-new').addEventListener('click', ({ currentTarget }) => fillMenu(currentTarget, window.TaskMDALibrary.addActions(() => input.click(), async () => addDocuments(await opts.pickLinkedFiles()))));
      input.addEventListener('change', () => {
        const files = [...input.files];
        input.value = '';
        void addDocuments(files);
      });
      window.TaskMDALibrary.bindFileDrop(byId('project-panel-library'), addDocuments, () => canAddDocument(opts.getView()));
    }

    async function addDocuments(files) {
      if (files.length) await opts.addDocuments(files);
    }

    function renderLibraryIcon({ doc, kind }) {
      if (doc?.thumbnailDataUrl) return `<img class="project-file-thumb" src="${escapeHtml(doc.thumbnailDataUrl)}" alt="" loading="lazy">`;
      return icon(FILE_ICONS[kind], 'project-file-icon');
    }

    function renderLibraryItem(item) {
      const { doc, note, kind, theme, links, title, author, at, size, key } = item;
      const details = [
        note ? 'Note' : FILE_KINDS[kind], theme, author, ...(item.tags || []), note?.shareToGlobalFeed && 'Publiée au fil d’info',
        links.length && `Lié à : ${links.join(', ')}`, doc && window.TaskMDALibrary.describeLinkedFile(doc)
      ].filter(Boolean).join(' · ');
      return `<li id="project-${note ? 'note' : 'doc'}-${escapeHtml(key)}" class="project-file" data-library-key="${escapeHtml(key)}">
        ${renderLibraryIcon(item)}
        <div class="project-task-main"><button type="button" class="project-task-title" data-library-open>${escapeHtml(title)}</button>${note?.pinnedAt ? icon('push_pin', 'project-task-flag is-pin').replace('aria-hidden="true"', 'role="img" aria-label="Épinglée" title="Épinglée"') : ''}<span class="project-task-details">${escapeHtml(details)}</span></div>
        <span class="project-file-size">${size ? opts.formatFileSize(size) : ''}</span>
        <time class="project-task-due">${at ? escapeHtml(shortDate(new Date(at))) : ''}</time>
        ${menuButtonHtml('data-library-menu', escapeHtml(title))}
      </li>`;
    }

    function listLibrary(state, view, mode = 'all') {
      return [
        ...(view === 'notes' || !opts.isViewAllowed('docs') ? [] : listDocuments(state)),
        ...(view === 'docs' || !opts.isViewAllowed('notes') ? [] : listNotes(state, mode))
      ];
    }

    function renderLibrary() {
      const state = opts.getState();
      const view = opts.getView();
      if (!state?.project || tabOf(view) !== 'library') return;
      byId('docs-type-filter').classList.toggle('hidden', view === 'notes');
      byId('project-notes-filter').classList.toggle('hidden', view !== 'notes');
      byId('btn-project-note-new').classList.toggle('hidden', view === 'docs' || !opts.isViewAllowed('notes') || !opts.canCreateNote(state));
      byId('btn-project-doc-new').classList.toggle('hidden', !canAddDocument(view));
      const items = listLibrary(state, view, view === 'notes' ? readFilter('project-notes-filter') : 'all');
      const themeSelect = byId('docs-theme-filter');
      const themes = [...new Set(items.flatMap((item) => opts.extractThemes(item.theme)))].sort((a, b) => a.localeCompare(b, 'fr'));
      const theme = themes.includes(themeSelect.value) ? themeSelect.value : 'all';
      themeSelect.innerHTML = `<option value="all">Toutes les thématiques</option>${themes.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('')}`;
      themeSelect.value = theme;
      const type = view === 'notes' ? 'all' : readFilter('docs-type-filter');
      const query = `${opts.getGlobalQuery()} ${byId('docs-search-input').value}`.trim();
      const visible = items
        .filter((item) => (type === 'all' || item.kind === type) && (theme === 'all' || opts.extractThemes(item.theme).includes(theme)) && opts.matchesQuery([item.search], query))
        .sort(SORTS[byId('docs-sort').value]);
      show('documents-container', renderLimited(visible, 'library', PAGE_SIZE, renderLibraryItem)
        || `<li class="home-empty">${items.length ? 'Aucun document ni note ne correspond.' : 'Rien pour l’instant.'}</li>`);
      opts.onLibraryRendered();
    }

    function findLibraryItem(target) {
      const { libraryKey } = target.closest('[data-library-key]').dataset;
      const state = opts.getState();
      return [...listDocuments(state), ...opts.listNotes(state).map((note) => ({ key: note.noteId, note }))].find(({ key }) => key === libraryKey);
    }

    // --- En-tête et aperçu --------------------------------------------------------------------------------------------

    function renderHeader(state) {
      const { project } = state;
      const tasks = listActiveTasks(state);
      const done = tasks.filter(isDone).length;
      const finished = project.status === 'termine';
      const status = byId('project-summary-status');
      status.textContent = { urgent: 'Urgent', termine: 'Réalisé', planifie: 'Planifié' }[project.status] || 'En cours';
      status.dataset.status = project.status || 'en-cours';
      byId('project-kpi-done').textContent = String(done);
      byId('project-kpi-tasks').textContent = String(tasks.length);
      byId('project-progress-label').textContent = done > 1 ? 'tâches réalisées' : 'tâche réalisée';
      byId('project-tasks-count').textContent = String(tasks.length - done);
      byId('project-progress').value = tasks.length ? done / tasks.length : Number(finished);
      const { label, end } = opts.getProjectDeadline(project);
      const days = end && !finished ? daysBetween(new Date(), end) : null;
      const delay = days === null ? '' : days === 0 ? ', aujourd’hui' : days > 0 ? `, dans ${countOf(days, 'jour')}` : `, dépassée de ${countOf(-days, 'jour')}`;
      const deadline = byId('project-deadline');
      deadline.textContent = label ? `Échéance : ${label}${delay}` : '';
      deadline.classList.toggle('is-late', days < 0);
      byId('project-summary-priority').textContent = `Priorité ${opts.getPriorityLabel(project.priority).toLowerCase()}`;
      const others = state.members.filter((member) => member.userId !== opts.getMyId()).length;
      let sharing = 'Projet privé';
      if (project.sharingMode === 'shared') sharing = others ? `Partagé avec ${others} personne${plural(others)}` : 'Partagé, sans autre membre';
      byId('project-sharing').textContent = sharing;
    }

    function renderOverview(state) {
      if (opts.getView() !== 'overview') return;
      const next = listActiveTasks(state).filter((task) => !['termine', 'suspendu'].includes(task.status)).sort(byDue).slice(0, 5);
      show('project-next-tasks', next.map((task) => renderTask(task, 'short')).join('') || '<p class="home-empty">Aucune tâche en attente.</p>');
      const { project } = state;
      show('project-overview-team', state.members.slice(0, 5).map((member) => {
        const name = opts.getUserName(member.userId, member.displayName);
        return `<li class="project-person">${opts.renderPeople([{ userId: member.userId, name }], 1)}<div class="project-task-main"><span class="home-row-title">${escapeHtml(name)}</span><span class="project-task-details">${escapeHtml(opts.getRoleLabel(member))}</span></div></li>`;
      }).join(''));
      const created = project.createdAt ? ` le ${new Date(project.createdAt).toLocaleDateString('fr-FR')}` : '';
      byId('project-created').textContent = `Projet créé${created} par ${opts.getUserName(project.createdBy, project.createdByName)}`;
      const latest = listLibrary(state, 'library').sort((a, b) => b.at - a.at).slice(0, 3);
      show('project-latest-documents', latest.map((item) => `<li class="project-file" data-library-key="${escapeHtml(item.key)}">${renderLibraryIcon(item)}<div class="project-task-main"><button type="button" class="project-task-title" data-library-open>${escapeHtml(item.title)}</button><span class="project-task-details">${escapeHtml([item.author, item.at && shortDate(new Date(item.at))].filter(Boolean).join(', '))}</span></div></li>`).join('')
        || '<li class="home-empty">Aucun document ni note.</li>');
      const canRead = opts.canReadJournal(state) && opts.isViewAllowed('activity');
      byId('project-overview-journal').classList.toggle('hidden', !canRead);
      if (canRead) show('project-latest-activity', listActivities().slice(0, 4).map(renderActivity).join('') || '<li class="home-empty">Aucune activité.</li>');
    }

    // --- Journal ------------------------------------------------------------------------------------------------------

    const idOf = (payload = {}) => payload[ID_KEYS.find((key) => payload[key]) || ''] || '';
    const nameOf = (payload = {}) => payload.changes?.title || payload.changes?.name || payload.title || payload.name || payload.displayName || '';

    /** Événements du projet, du plus récent au plus ancien, en phrases lisibles. */
    function listActivities() {
      const events = [...opts.getEvents()].sort((a, b) => a.timestamp - b.timestamp);
      const names = new Map();
      return events.flatMap((event) => {
        const { type, payload = {} } = event;
        const id = idOf(payload);
        // Un membre peut être renommé ensuite : son nom actuel est préféré.
        const name = type.endsWith('_MEMBER') ? opts.getUserName(payload.userId, payload.displayName) : payload.theme && type.endsWith('_THEME') ? payload.theme : nameOf(payload) || names.get(id) || payload.email || '';
        if (id && name) names.set(id, name);
        if (!ACTIVITIES[type]) return [];
        let [kind, text] = ACTIVITIES[type];
        const changes = payload.changes || {};
        if (type === 'UPDATE_TASK') {
          if ('archivedAt' in changes) text = changes.archivedAt ? 'a archivé la tâche' : 'a restauré la tâche';
          else if (changes.status) text = STATUS_ACTIVITIES[changes.status] || text;
        }
        if (type === 'UPDATE_PROJECT') {
          if ('archivedForAllAt' in changes) text = changes.archivedForAllAt ? 'a archivé le projet pour tous' : 'a restauré le projet pour tous';
          else if (changes.status === 'termine') text = 'a terminé le projet';
        }
        if (type === 'ADD_MEMBER' && payload.roleChanged) text = 'a changé le rôle de';
        const quoted = kind === 'member' ? name : name && `« ${name} »`;
        return { kind, at: event.timestamp, authorId: event.author, author: opts.getUserName(event.author, payload.authorName), text: ['project', 'message'].includes(kind) ? text : `${text} ${quoted}`.trim() };
      }).reverse();
    }

    function formatMoment(at) {
      const date = new Date(at);
      const hour = date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      return `${{ 0: 'Aujourd’hui', 1: 'Hier' }[daysBetween(date, new Date())] || shortDate(date)} à ${hour}`;
    }

    const renderActivity = ({ authorId, author, text, at }) => `<li class="project-person">${opts.renderPeople([{ userId: authorId, name: author }], 1)}<div class="project-task-main"><span><strong>${escapeHtml(author)}</strong> ${escapeHtml(text)}</span><span class="project-task-details">${formatMoment(at)}</span></div></li>`;

    function renderJournal() {
      const activities = listActivities();
      const authorSelect = byId('activity-filter-author');
      const authors = new Map(activities.map(({ authorId, author }) => [authorId, author]));
      const author = authors.has(authorSelect.value) ? authorSelect.value : 'all';
      authorSelect.innerHTML = `<option value="all">Tous les auteurs</option>${[...authors].map(([id, name]) => `<option value="${escapeHtml(id)}">${escapeHtml(name)}</option>`).join('')}`;
      authorSelect.value = author;
      const kind = readFilter('activity-filter-type');
      const days = Number(byId('activity-filter-period').value);
      const visible = activities.filter((activity) => (kind === 'all' || activity.kind === kind) && (author === 'all' || activity.authorId === author) && (!days || Date.now() - activity.at <= days * DAY));
      show('activity-container', renderLimited(visible, 'journal', PAGE_SIZE, renderActivity) || '<li class="home-empty">Aucune activité ne correspond.</li>');
    }

    function openJournal() {
      renderJournal();
      const dialog = byId('project-journal');
      if (!dialog.open) dialog.showModal();
    }

    // --- Équipe et réglages -------------------------------------------------------------------------------------------

    function renderTeamSummaries(state) {
      const canManage = opts.canManageTeam(state);
      document.querySelectorAll('#project-panel-team [data-manage]').forEach((node) => node.classList.toggle('hidden', !canManage));
      byId('project-team-label').textContent = canManage ? 'Équipe et réglages' : 'Équipe';
      const active = (items) => (items || []).filter((item) => item.status !== 'archived');
      const list = (names, empty) => (names.length ? names.join(', ') : empty);
      byId('project-groups-summary').textContent = list((state.groups || []).map((group) => group.name), 'Aucun groupe');
      byId('project-themes-summary').textContent = list(state.themes || [], 'Aucune thématique');
      const [epics, features] = [active(state.epics).length, active(state.features).length];
      byId('project-structure-summary').textContent = epics || features ? `${epics} chantier${plural(epics)}, ${countOf(features, 'lot')}` : 'Aucun chantier';
    }

    // --- Projet entier ------------------------------------------------------------------------------------------------

    /** Redessine la vue affichée et ce qui dépend des tâches, documents et notes du projet. */
    function render() {
      const state = opts.getState();
      if (!state?.project) return;
      refreshFilters(state);
      renderHeader(state);
      renderOverview(state);
      renderTasks();
      renderLibrary();
      renderTeamSummaries(state);
      if (byId('project-journal').open) renderJournal();
    }

    function openArchives() {
      archivesOpen = true;
      renderTasks();
    }

    /** Changement de projet : ni filtre ni recherche ne passent de l'un à l'autre. */
    function reset() {
      resetFilters();
      archivesOpen = false;
      byId('docs-search-input').value = '';
      ['docs-type-filter', 'docs-theme-filter', 'project-notes-filter'].forEach((id) => { byId(id).value = 'all'; });
    }

    // --- Actions ------------------------------------------------------------------------------------------------------

    function clearFilters() {
      resetFilters();
      renderTasks();
    }

    function stepCalendar(step) {
      const offset = Number(step) * (calendarByYear ? 12 : 1);
      calendarMonth = offset ? new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + offset, 1) : startOfDay(new Date());
      calendarDay = '';
      renderTasks();
    }

    const findTask = (target) => {
      const { taskEntityId } = target.closest('[data-task-entity-id]').dataset;
      return opts.getState().tasks.find((task) => task.taskId === taskEntityId);
    };

    function onClick(event) {
      const { target } = event;
      const button = target.closest('button');
      const data = button?.dataset || {};
      if (!button && target.closest('[data-library-key]')) openLibraryItem(findLibraryItem(target)); // toute la ligne ouvre la fiche
      else if (data.projectView) opts.setView(data.projectView);
      else if ('openJournal' in data) opts.setView('activity');
      else if (data.quickFilter) {
        if (!quick.delete(data.quickFilter)) quick.add(data.quickFilter);
        limits.clear();
        renderTasks();
      } else if ('clearFilters' in data) clearFilters();
      else if (data.showMore) {
        limits.set(data.showMore, Number(data.size));
        ({ library: renderLibrary, journal: renderJournal }[data.showMore] || renderTasks)();
      } else if (data.addTask) opts.createTask(data.addTask);
      else if ('calendarStep' in data) stepCalendar(data.calendarStep);
      else if ('calendarYear' in data) {
        calendarByYear = Boolean(data.calendarYear);
        renderTasks();
      } else if (data.calendarMonth) {
        calendarMonth = new Date(calendarMonth.getFullYear(), Number(data.calendarMonth), 1);
        calendarByYear = false;
        renderTasks();
      } else if ('calendarDay' in data) {
        calendarDay = data.calendarDay === calendarDay ? '' : data.calendarDay;
        renderTasks();
      } else if ('taskMenu' in data) fillMenu(button, taskActions(findTask(button)));
      else if ('taskRestore' in data) void opts.restoreTask(findTask(button).taskId);
      else if ('taskDelete' in data) void opts.deleteTask(findTask(button).taskId);
      else if ('libraryOpen' in data) openLibraryItem(findLibraryItem(button));
      else if ('libraryMenu' in data) {
        const item = findLibraryItem(button);
        fillMenu(button, (item.note ? noteActions : documentActions)(item, opts.getState()));
      } else if (target.closest('[data-task-entity-id]') && !target.closest('input, select, label, a')) void opts.openTask(findTask(target).taskId);
    }

    async function onChange({ target }) {
      if (FILTER_IDS.includes(target.id)) {
        if (target.id === 'project-task-filter-epic') refreshFilters(opts.getState());
        limits.clear();
        renderTasks();
      } else if ('taskCheck' in target.dataset || 'taskStatus' in target.dataset) {
        const task = findTask(target);
        const status = 'taskStatus' in target.dataset ? target.value : target.checked ? 'termine' : 'todo';
        if (await opts.setTaskStatus(task.taskId, status)) return;
        // Refusé : la case ou la liste revient à l'état enregistré.
        if ('taskStatus' in target.dataset) target.value = task.status || 'todo';
        else target.checked = isDone(task);
      }
    }

    function onTabKeydown(event) {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      const tabs = [...document.querySelectorAll('#project-tabs [role="tab"]:not(.hidden)')];
      const next = tabs[(tabs.indexOf(document.activeElement) + step + tabs.length) % tabs.length];
      event.preventDefault();
      next.focus();
      opts.setView(next.dataset.projectView);
    }

    function setCompact(compact) {
      byId('project-panel-tasks').classList.toggle('is-compact', compact);
      byId('btn-project-compact').setAttribute('aria-pressed', String(compact));
    }

    function bindDragAndDrop(container) {
      const columnOf = (event) => event.target.closest('[data-col]');
      const mark = (column) => container.querySelectorAll('.is-target').forEach((item) => { if (item !== column) item.classList.remove('is-target'); });
      container.addEventListener('dragstart', (event) => {
        const card = event.target.closest?.('[draggable="true"]');
        if (!card) return;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', card.dataset.taskEntityId);
      });
      container.addEventListener('dragover', (event) => {
        const column = columnOf(event);
        mark(column);
        if (!column) return;
        event.preventDefault();
        column.classList.add('is-target');
      });
      container.addEventListener('dragend', () => mark(null));
      container.addEventListener('drop', (event) => {
        const column = columnOf(event);
        mark(null);
        if (!column) return;
        event.preventDefault();
        void opts.setTaskStatus(event.dataTransfer.getData('text/plain'), column.dataset.col);
      });
    }

    function bindDom() {
      const screen = byId('project-detail');
      const journal = byId('project-journal');
      [screen, journal].forEach((node) => node.addEventListener('click', onClick));
      screen.addEventListener('change', onChange);
      byId('project-tabs').addEventListener('keydown', onTabKeydown);
      byId('project-task-search').addEventListener('input', () => { limits.clear(); renderTasks(); });
      byId('docs-search-input').addEventListener('input', () => { limits.delete('library'); renderLibrary(); });
      ['docs-type-filter', 'docs-theme-filter', 'docs-sort', 'project-notes-filter'].forEach((id) => byId(id).addEventListener('change', renderLibrary));
      ['activity-filter-type', 'activity-filter-author', 'activity-filter-period'].forEach((id) => byId(id).addEventListener('change', renderJournal));
      byId('btn-project-note-new').addEventListener('click', () => void opts.createNote());
      bindDocumentInputs();
      byId('view-archives').addEventListener('click', () => { archivesOpen = !archivesOpen; renderTasks(); });
      byId('project-item-menu').addEventListener('click', (event) => {
        const { menuAction } = event.target.closest('button')?.dataset || {};
        if (menuAction) void menuActions[Number(menuAction)][2]();
      });
      setCompact(localStorage.getItem(COMPACT_KEY) === '1');
      byId('btn-project-compact').addEventListener('click', () => {
        const compact = !byId('project-panel-tasks').classList.contains('is-compact');
        localStorage.setItem(COMPACT_KEY, compact ? '1' : '0');
        setCompact(compact);
      });
      byId('btn-project-work-focus').addEventListener('click', () => setFocus(!screen.classList.contains('is-focus')));
      document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) setFocus(false); });
      journal.addEventListener('click', (event) => { if (event.target === journal || event.target.closest('[data-close]')) journal.close(); });
      bindDragAndDrop(byId('project-tasks-view'));
    }

    return { bindDom, showView, render, reset, setFocus, openArchives, openJournal };
  }

  global.TaskMDAProjectScreen = { createModule, STATUSES, countOf, icon, capitalize, startOfDay, daysBetween, describeDate, toDeadline };
}(window));
