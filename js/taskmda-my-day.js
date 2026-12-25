/** « Mes tâches » de l'accueil : en retard, du jour, à venir et sans échéance. */
(function (global) {
  'use strict';

  const DAYS_AHEAD = 7;
  const MAX_ROWS = 6;
  const GROUPS = [
    { key: 'late', label: 'En retard' },
    { key: 'today', label: 'Aujourd’hui' },
    { key: 'next', label: `${DAYS_AHEAD} prochains jours` },
    { key: 'undated', label: 'Sans échéance' }
  ];

  function createModule(opts) {
    function groupOf(task) {
      const { isOverdue, isDueToday, daysUntilDue } = opts.getTaskDueStatus(task);
      if (isOverdue) return 'late';
      if (isDueToday) return 'today';
      if (daysUntilDue === null) return 'undated';
      return daysUntilDue <= DAYS_AHEAD ? 'next' : null;
    }

    function renderTask(task) {
      const ref = opts.buildGlobalTaskRef(task);
      const title = opts.escapeHtml(task.title || 'Tâche');
      const meta = [task.sourceProjectName, task.dueDate && opts.formatTaskDeadline(task)].filter(Boolean).join(' · ');
      return `<li class="my-day-task" data-task-entity-id="${opts.escapeHtml(task.taskId || task.id)}" data-task-project-id="${opts.escapeHtml(task.sourceProjectId || '')}">
        <button type="button" class="my-day-check" data-my-day-done="${ref}" aria-label="Marquer « ${title} » comme réalisée"></button>
        <button type="button" class="my-day-open" data-my-day-open="${ref}">
          <span class="my-day-title">${title}${task.urgency === 'high' ? '<span class="my-day-urgent">Urgent</span>' : ''}</span>
          <span class="my-day-meta">${opts.escapeHtml(meta)}</span>
        </button>
      </li>`;
    }

    function renderGroup({ key, label }, tasks) {
      const hiddenCount = tasks.length - MAX_ROWS;
      return `<section id="my-day-${key}" class="my-day-group">
        <h3>${label} <span class="my-day-count">${tasks.length}</span></h3>
        <ul>${tasks.slice(0, MAX_ROWS).map(renderTask).join('')}</ul>
        ${hiddenCount > 0 ? `<button type="button" class="my-day-more" data-my-day-all>Voir ${hiddenCount} autre${hiddenCount > 1 ? 's' : ''}</button>` : ''}
      </section>`;
    }

    /** Mes tâches à faire, par groupe d'échéance. */
    async function listGroups() {
      const { tasks, stateByProjectId } = await opts.tasksApi.list();
      const groups = new Map(GROUPS.map(({ key }) => [key, []]));
      tasks
        .filter((task) => !task.archivedAt && !['termine', 'suspendu'].includes(task.status))
        .filter((task) => opts.isMine(task, stateByProjectId.get(task.sourceProjectId)))
        .forEach((task) => groups.get(groupOf(task))?.push(task));
      groups.forEach((rows, key) => {
        if (key !== 'undated') rows.sort((a, b) => opts.getTaskEffectiveDueTimestamp(a) - opts.getTaskEffectiveDueTimestamp(b));
      });
      return groups;
    }

    /** Résumé des échéances jusqu'à demain, ou une chaîne vide. */
    async function summarizeDue() {
      const groups = await listGroups();
      const due = [
        [groups.get('late'), 'en retard'],
        [groups.get('today'), 'à rendre aujourd’hui'],
        [groups.get('next').filter((task) => opts.getTaskDueStatus(task).daysUntilDue === 1), 'à rendre demain']
      ].filter(([tasks]) => tasks.length);
      if (!due.length) return '';
      const [[first, label]] = due;
      if (due.length === 1 && first.length === 1) return `« ${first[0].title || 'Tâche'} » est ${label} (${first[0].sourceProjectName || 'Hors projet'}).`;
      const parts = due.map(([tasks, when], index) => `${tasks.length} ${index ? '' : `tâche${tasks.length > 1 ? 's' : ''} `}${when}`);
      const last = parts.pop();
      return `${parts.length ? `${parts.join(', ')} et ` : ''}${last}.`;
    }

    function render(groups) {
      const filled = GROUPS.filter(({ key }) => groups.get(key).length);
      global.TaskMDAUI.patchHtml(document.getElementById('my-day-groups'), filled.length
        ? filled.map((group) => renderGroup(group, groups.get(group.key))).join('')
        : '<p class="my-day-empty">Rien en attente. Ajoutez une tâche ci-dessus.</p>');
    }

    function bindDom() {
      document.getElementById('my-day-groups').addEventListener('click', (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        if (button.dataset.myDayDone) void opts.markDone(button.dataset.myDayDone);
        else if (button.dataset.myDayOpen) void opts.openTask(button.dataset.myDayOpen);
        else void opts.showAll();
      });
    }

    return { listGroups, render, bindDom, summarizeDue };
  }

  global.TaskMDAMyDay = { createModule };
}(window));
