/**
 * Export des tâches vers un agenda (ICS), un tableur (CSV) ou un autre logiciel (JSON).
 * `toIcs`, `toCsv` et `toJson` ne font que mettre en forme ; `createModule` gère la fenêtre d'export.
 */
(function (global) {
  'use strict';

  const { normalizeTaskStatusValue, parseHtmlInert, toCsv: buildCsv } = global.TaskMDACoreUtils;
  const PRIORITIES = { high: 1, low: 9 };
  // Champs relus par l'import de tâches. Pièces jointes exclues : leur contenu reste dans l'application.
  const JSON_FIELDS = [
    'title', 'description', 'descriptionHtml', 'status', 'urgency', 'theme', 'groupName',
    'requestDate', 'dueDate', 'deadlineMode', 'deadlineDate', 'deadlineMonth', 'deadlineYear', 'deadlineStart', 'deadlineEnd',
    'recurring', 'subtasks', 'assignee', 'assigneeUserId', 'assignees',
    'thirdParty', 'thirdPartyName', 'softwareName', 'createdAt', 'updatedAt', 'completedAt', 'archivedAt'
  ];
  const taskId = (task) => task.id || task.taskId;

  // -------------------------------------------------------------------- Agenda

  /** Seules les tâches datées et encore ouvertes ont leur place dans un agenda. */
  const isForCalendar = ({ task, dueKey }) => Boolean(dueKey) && !task.archivedAt && normalizeTaskStatusValue(task.status) !== 'termine';

  const icsText = (value) => String(value || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const icsStamp = (time) => new Date(time).toISOString().replace(/[-:]|\.\d+/g, '');
  const icsDay = (ymd, shift = 0) => {
    const [y, m, d] = ymd.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + shift)).toISOString().slice(0, 10).replace(/-/g, '');
  };

  /** Une ligne ICS ne dépasse pas 75 octets ; la suite commence par une espace. */
  function foldLine(line) {
    const encoder = new TextEncoder();
    let size = 0;
    let folded = '';
    for (const char of line) {
      const bytes = encoder.encode(char).length;
      if (size + bytes > 75) {
        folded += '\r\n ';
        size = 1;
      }
      folded += char;
      size += bytes;
    }
    return folded;
  }

  /** La description n'est pas reprise : un agenda est souvent synchronisé avec un service externe. */
  function toIcs(entries, now = Date.now()) {
    const events = entries.filter(isForCalendar).flatMap(({ task, dueKey }) => {
      const start = task.deadlineMode === 'period' && task.deadlineStart < dueKey ? task.deadlineStart || dueKey : dueKey;
      const changedAt = Number(task.updatedAt || task.createdAt) || now;
      return [
        'BEGIN:VEVENT',
        `UID:${icsText(taskId(task))}@nexus-mda`,
        `DTSTAMP:${icsStamp(now)}`,
        `LAST-MODIFIED:${icsStamp(changedAt)}`,
        `SEQUENCE:${Math.floor(changedAt / 1000)}`,
        `DTSTART;VALUE=DATE:${icsDay(start)}`,
        `DTEND;VALUE=DATE:${icsDay(dueKey, 1)}`,
        `SUMMARY:${icsText(task.title)}`,
        `DESCRIPTION:${icsText(task.sourceProjectName)}`,
        `CATEGORIES:${icsText(task.theme)}`,
        `PRIORITY:${PRIORITIES[task.urgency] || 5}`,
        'TRANSP:TRANSPARENT',
        'END:VEVENT'
      ];
    });
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//NEXUS MDA//Taches//FR', 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR', '']
      .map(foldLine).join('\r\n');
  }

  // ------------------------------------------------------------ Tableur et JSON

  function toCsv(entries) {
    const rows = entries.map(({ task, labels }) => ({
      Titre: task.title,
      Projet: task.sourceProjectName,
      Thématique: task.theme,
      ...labels,
      Archivée: task.archivedAt ? 'Oui' : 'Non',
      Description: task.descriptionHtml ? parseHtmlInert(task.descriptionHtml).textContent.trim() : task.description
    }));
    return buildCsv(rows, Object.keys(rows[0] || {}));
  }

  function toJson(entries, now = Date.now()) {
    const tasks = entries.map(({ task }) => ({
      id: taskId(task),
      project: task.sourceType === 'project' ? task.sourceProjectName : null,
      ...Object.fromEntries(JSON_FIELDS.filter((field) => task[field] != null).map((field) => [field, task[field]])),
      // Réimportée, une tâche reste privée tant qu'elle n'est pas partagée volontairement.
      sharingMode: 'private'
    }));
    return JSON.stringify({ format: 'nexus-mda-tasks', version: 1, exportedAt: new Date(now).toISOString(), tasks }, null, 2);
  }

  const FORMATS = {
    ics: {
      label: 'Agenda (.ics)',
      help: 'Outlook, Google Agenda, téléphone. Titre, projet et échéance des tâches datées et non terminées.',
      mime: 'text/calendar;charset=utf-8',
      select: isForCalendar,
      build: toIcs
    },
    csv: { label: 'Tableur (.csv)', help: 'Excel, LibreOffice. Une ligne par tâche, description comprise.', mime: 'text/csv;charset=utf-8', build: toCsv },
    json: { label: 'Autre logiciel (.json)', help: 'Données complètes, sans les pièces jointes. Relu par « Importer des tâches ».', mime: 'application/json;charset=utf-8', build: toJson }
  };

  // ------------------------------------------------------------------- Fenêtre

  /** `loadScopes()` renvoie `[{ label, entries }]`, entries = `[{ task, dueKey, labels }]` ; `exportYear(année)` enregistre un classeur Excel. */
  function createModule({ loadScopes, exportYear, download, notify }) {
    let dialog = null;
    let scopes = [];

    const checked = (name) => dialog.querySelector(`[name="${name}"]:checked`).value;
    const isYearChosen = () => checked('task-export-scope') === 'year';
    const readYear = () => dialog.querySelector('[name="task-export-year"]');
    const getSelection = () => {
      const format = checked('task-export-format');
      const { entries } = scopes[Number(checked('task-export-scope'))];
      return { format, entries: entries.filter(FORMATS[format].select || (() => true)) };
    };
    const option = (name, value, label, help, isFirst) => `
      <label class="task-export-option">
        <input type="radio" name="${name}" value="${value}"${isFirst ? ' checked' : ''}>
        <span><strong>${label}</strong>${help ? `<small>${help}</small>` : ''}</span>
      </label>`;

    function refresh() {
      const isYear = isYearChosen();
      dialog.querySelector('.task-export-year').classList.toggle('hidden', !isYear);
      dialog.querySelector('.task-export-formats').classList.toggle('hidden', isYear);
      if (isYear) {
        dialog.querySelector('.task-export-count').textContent = 'Classeur Excel, une ligne par tâche.';
        dialog.querySelector('[type="submit"]').disabled = false;
        return;
      }
      const { entries } = getSelection();
      dialog.querySelector('.task-export-count').textContent = entries.length
        ? `${entries.length} tâche${entries.length > 1 ? 's' : ''} dans le fichier.`
        : 'Aucune tâche à exporter avec ce choix.';
      dialog.querySelector('[type="submit"]').disabled = !entries.length;
    }

    function build() {
      dialog = document.createElement('dialog');
      dialog.id = 'task-export';
      dialog.className = 'task-export';
      dialog.setAttribute('aria-labelledby', 'task-export-title');
      document.body.appendChild(dialog);
      dialog.addEventListener('change', refresh);
      dialog.addEventListener('click', (event) => {
        if (event.target === dialog || event.target.closest('[data-close]')) dialog.close();
      });
      // Les raccourcis de l'écran situé derrière ne doivent pas réagir.
      dialog.addEventListener('keydown', (event) => event.stopPropagation());
      dialog.addEventListener('submit', (event) => {
        event.preventDefault();
        if (isYearChosen()) {
          dialog.close();
          exportYear(Number(readYear().value)).catch((error) => {
            console.error('Error exporting completed tasks by year:', error);
            notify('Erreur export Excel annuel');
          });
          return;
        }
        const { format, entries } = getSelection();
        download(FORMATS[format].build(entries), format, FORMATS[format].mime);
        dialog.close();
        notify(`Export généré (${entries.length} tâche${entries.length > 1 ? 's' : ''})`);
      });
    }

    async function open() {
      scopes = await loadScopes();
      if (!dialog) build();
      if (dialog.open) return;
      dialog.innerHTML = `
        <form>
          <h3 id="task-export-title" class="section-title text-xl font-extrabold">Exporter des tâches</h3>
          <fieldset><legend>Quelles tâches ?</legend>${scopes.map(({ label, entries }, i) => option('task-export-scope', i, `${label} (${entries.length})`, '', i === 0)).join('')}
            ${option('task-export-scope', 'year', 'Tâches réalisées dans une année', '')}
            <label class="question-field task-export-year hidden">Année<input type="number" name="task-export-year" value="${new Date().getFullYear()}" min="2000" max="2100" required class="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"></label></fieldset>
          <fieldset class="task-export-formats"><legend>Pour quel usage ?</legend>${Object.entries(FORMATS).map(([key, { label, help }], i) => option('task-export-format', key, label, help, i === 0)).join('')}</fieldset>
          <p class="task-export-warning"><span class="material-symbols-outlined" aria-hidden="true">lock_open</span>Le fichier n'est pas chiffré : toute personne qui l'obtient peut le lire.</p>
          <div class="task-export-actions">
            <span class="task-export-count" role="status"></span>
            <button type="button" class="task-action-btn task-action-btn-subtle" data-close data-action-kind="close">Annuler</button>
            <button type="submit" class="btn-primary px-4 py-2 rounded-lg text-white text-sm font-semibold">Exporter</button>
          </div>
        </form>`;
      refresh();
      dialog.showModal();
    }

    return { open };
  }

  global.TaskMDATaskExport = { createModule, toIcs, toCsv, toJson };
}(window));
