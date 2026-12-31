/** Fiche de tâche : une seule fiche, à côté de la liste, pour lire, créer et modifier. */
(function (global) {
  'use strict';

  const URGENCIES = [['low', 'Basse'], ['medium', 'Normale'], ['high', 'Urgente']];
  const DEADLINE_MODES = [['date', 'Jour'], ['month', 'Mois'], ['year', 'Année'], ['period', 'Période']];
  const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  const EMAILS = [['demande', 'Demande'], ['relance', 'Relance'], ['conclusion', 'Conclusion']];
  // Informations peu fréquentes : absentes de la fiche tant qu'elles ne sont pas remplies.
  const EXTRAS = {
    recurring: ['repeat', 'Répétition'],
    thirdParty: ['handshake', 'Réalisée par un tiers'],
    softwareName: ['apps', 'Logiciel concerné'],
    internalReference: ['tag', 'Référence interne'],
    rgpd: ['shield_person', 'Fiche RGPD']
  };
  const NO_CHOICES = { people: [], groups: [], themes: [], lots: [], software: [], thirdParties: [], projects: [] };
  const TITLE_DELAY = 900;
  // Une description enregistrée à chaque pause alourdirait l'historique du projet : seulement après un vrai arrêt.
  const TEXT_DELAY = 10000;
  const LOCK_RENEWAL = 5 * 60 * 1000;

  const byId = (id) => document.getElementById(id);
  const { icon, optionsHtml, textButton } = global.TaskMDAWorkflowScreen;
  const { bindFields, isBlankText } = global.TaskMDAUI;
  const toDate = (ymd) => new Date(`${ymd}T00:00`);
  const capitalize = (text) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
  const longDate = (ymd) => toDate(ymd).toLocaleDateString('fr-FR', {
    day: 'numeric', month: 'long', ...(ymd.startsWith(String(new Date().getFullYear())) ? {} : { year: 'numeric' })
  });
  const numbersIn = (text) => (String(text).match(/\d+/g) || []).map(Number);
  const pad = (number) => String(number).padStart(2, '0');

  function createModule(opts) {
    const { escapeHtml, normalizeSearch, toYmd } = opts;
    let current = null; // { ref, projectId, state, task } ; `ref` est vide pour un brouillon
    let choices = NO_CHOICES;
    let rgpdActivity = null;
    let deadlineMode = 'date';
    let shareFiles = true;
    let textEdit = null; // { target, lockId, lockedAt, session } pendant l'écriture de la description
    let openingText = false;
    let creating = false;
    let isMoving = false; // change de projet : sa référence disparaît, la fiche la suit
    let failed = false;
    let working = 0; // fichiers en cours de copie
    let dragged = null;
    let shownTitle = ''; // titre affiché avant la saisie
    let titleTimer = 0;
    let textTimer = 0;
    let reloadTimer = 0;
    let paintTimer = 0;
    let focusNext = '';
    let pressed = false; // bouton de souris enfoncé : redessiner ferait perdre le clic
    let skipped = false; // un bloc attend la fin d'une saisie pour être redessiné
    let queue = Promise.resolve();
    const waiting = []; // changements affichés, pas encore enregistrés
    const added = new Set(); // informations peu fréquentes ajoutées, encore vides
    const openMenus = new Set();
    const drawn = new Map();
    const mark = document.createElement('style'); // repère de la tâche ouverte dans la liste

    const isDraft = () => !current.ref;
    const entityId = () => String(current.task.taskId || current.task.id || '');
    const canEdit = () => isDraft() || !current.projectId || opts.canEdit(current.task, current.state);
    const canContribute = () => canEdit() || opts.canChangeStatus(current.task, current.state);
    const canDelete = () => !current.projectId || opts.canDelete(current.task, current.state);
    const listAssignees = () => opts.getAssignees(current.task, current.state);
    const isDone = () => current.task.status === 'termine';

    // --- Enregistrement -----------------------------------------------------------------------------------------------

    /**
     * Affiche le changement, puis l'enregistre à son tour : deux écritures simultanées d'une tâche hors projet s'effaceraient.
     * - `message` : texte du bandeau « Annuler », ou fonction qui le compose d'après le résultat ;
     * - `write(ref)` : autre écriture que la modification des champs.
     */
    function save(changes, { target = current, message = '', write } = {}) {
      const seen = Object.fromEntries(['subtasks', 'attachments'].filter((field) => field in changes).map((field) => [field, target.task[field] || []]));
      target.task = { ...target.task, ...changes };
      render();
      if (!target.ref) return queue;
      const entry = { ref: target.ref, changes };
      waiting.push(entry);
      failed = false;
      queue = queue.then(async () => {
        let result;
        try {
          result = await (write ? write(target.ref) : opts.tasksApi.update(target.ref, changes, { seen }));
        } catch (error) {
          console.error('[Fiche de tâche] enregistrement impossible', error);
          opts.notify('Enregistrement impossible');
        }
        waiting.splice(waiting.indexOf(entry), 1);
        if (result?.ok) {
          const text = typeof message === 'function' ? message(result) : message;
          if (text && result.undo) opts.offerUndo(text, result);
          await opts.refreshViews(result);
        } else {
          failed = true;
          drawn.clear();
        }
        await reload();
      });
      return queue;
    }

    /** Relit la tâche ; les changements encore en attente restent affichés. */
    async function reload() {
      const target = current;
      if (!target?.ref) return;
      const found = await opts.resolve(target.ref);
      if (current !== target) return;
      if (!found?.task) {
        if (isMoving) return;
        current = null;
        hide();
        opts.notify('Cette tâche n’existe plus');
        return;
      }
      target.state = found.state || null;
      target.task = withWaiting(found.task, target.ref);
      if (textEdit && textTimer) textEdit.session.notice(readDescription(target));
      else if (textEdit) saveText();
      render();
    }

    const withWaiting = (task, ref) => waiting.filter((entry) => entry.ref === ref).reduce((merged, entry) => ({ ...merged, ...entry.changes }), task);

    function reloadSoon() {
      clearTimeout(reloadTimer);
      reloadTimer = setTimeout(() => void reload(), 120);
    }

    function saveTitle() {
      clearTimeout(titleTimer);
      titleTimer = 0;
      const field = byId('task-sheet-title');
      if (field.value === shownTitle) return;
      const title = field.value.replace(/\s+/g, ' ').trim();
      if (!title && !isDraft()) {
        showTitle(current.task.title);
        opts.notify('Le titre est obligatoire');
        render();
        return;
      }
      shownTitle = field.value;
      void save({ title });
    }

    function showTitle(title) {
      const field = byId('task-sheet-title');
      if (field.value !== title) field.value = title;
      shownTitle = field.value;
    }

    function setStatus(status) {
      if (isDraft()) return save({ status });
      const repeats = status === 'termine' && current.task.recurring?.enabled;
      return save(repeats ? {} : { status }, {
        write: (ref) => opts.tasksApi.setStatus(ref, status),
        message: ({ transition }) => {
          if (transition?.nextDueDate) return `✅ Réalisée. La prochaine est prévue le ${longDate(transition.nextDueDate)}`;
          return status === 'termine' ? '✅ Tâche réalisée' : 'Statut modifié';
        }
      });
    }

    // --- Ouverture, fermeture ----------------------------------------------------------------------------------------

    function blankTask() {
      const { userId, name } = opts.getUser();
      return {
        title: '', status: 'todo', urgency: 'medium', ...toDeadline('date', ''),
        assignees: [{ userId, name }], assignee: name, assigneeUserId: userId,
        description: '', descriptionHtml: '', theme: '', featureId: null, groupId: null, groupName: null,
        requestDate: toYmd(new Date()), subtasks: [], attachments: [], linkedDocIds: [], recurring: null,
        thirdParty: false, thirdPartyName: null, softwareName: null, internalReference: null, sharingMode: 'private'
      };
    }

    /** Ouvre la fiche vide ; `prefill` reprend des champs de tâche, `workflowTaskId` relie la tâche créée à Workflow. */
    async function compose(prefill = {}, projectId = null) {
      leave();
      const state = projectId ? await opts.getState(projectId) : null;
      const { dueDate, assignees, ...fields } = Object.fromEntries(Object.entries(prefill).filter(([, value]) => value && value.length !== 0));
      const task = {
        ...blankTask(), theme: state?.themes?.[0] || '', ...fields,
        ...(dueDate ? toDeadline('date', dueDate) : {}), ...(assignees ? toAssignees(assignees) : {})
      };
      await opts.closeOthers();
      begin({ ref: '', projectId, state, task });
      byId('task-sheet-title').focus();
    }

    async function open(ref) {
      if (current && current.ref !== ref) leave();
      const found = await opts.resolve(ref);
      if (!found?.task) {
        opts.notify('Tâche introuvable');
        if (current) reloadSoon();
        else hide();
        return;
      }
      await opts.closeOthers();
      begin({ ref, projectId: found.projectId || null, state: found.state || null, task: withWaiting(found.task, ref) });
      byId('task-sheet').focus({ preventScroll: true });
    }

    function begin(next) {
      const isNew = current?.ref !== next.ref || !next.ref;
      current = next;
      if (isNew) {
        added.clear();
        drawn.clear();
        failed = false;
        rgpdActivity = null;
        choices = NO_CHOICES;
        shareFiles = (next.task.attachments || []).every((file) => file.shareToDocs !== false);
        deadlineMode = opts.readDeadline(next.task, next.task.dueDate).mode;
        showTitle(next.task.title || '');
        byId('task-sheet-body').scrollTop = 0;
      }
      const sheet = byId('task-sheet');
      if (sheet.classList.contains('hidden')) {
        sheet.classList.remove('hidden');
        opts.setMenuCompact(true);
      }
      paint();
      void loadChoices();
      void refreshRgpd();
    }

    async function loadChoices() {
      const target = current;
      const loaded = await opts.loadChoices(target.state, isDraft() || canEdit());
      if (current !== target) return;
      choices = loaded;
      const fill = (id, options) => {
        byId(id).innerHTML = options.map(([value, label = '']) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`).join('');
      };
      fill('task-sheet-people-options', [...choices.people.map(({ choice, label }) => [choice, label]), ...choices.groups.map(({ name }) => [name, 'Groupe'])]);
      fill('task-sheet-theme-options', choices.themes.map((name) => [name]));
      fill('task-sheet-software-options', choices.software.map((name) => [name]));
      fill('task-sheet-third-party-options', choices.thirdParties.map((name) => [name]));
      render();
    }

    async function refreshRgpd() {
      const target = current;
      if (!target?.ref) return;
      let activity = await opts.findRgpdActivity(rgpdContext());
      for (const entityId of target.task.movedFrom || []) activity ||= await opts.findRgpdActivity({ entityType: entityId.includes(':') ? 'task' : 'globalTask', entityId });
      if (current !== target) return;
      rgpdActivity = activity || null;
      render();
    }

    /** Termine la saisie en cours avant de changer de tâche ou de fermer ; un brouillon commencé reste récupérable. */
    function leave() {
      if (!current) return;
      if (byId('task-sheet').contains(document.activeElement)) document.activeElement.blur();
      saveTitle();
      finishText();
      if (!isDraft()) return;
      const draft = current;
      current = null;
      const { task } = draft;
      if (task.title || task.descriptionHtml || task.subtasks.length || task.attachments.length) {
        opts.showUndo('Brouillon abandonné', {
          async undo() {
            leave();
            await opts.closeOthers();
            begin(draft);
            byId('task-sheet-title').focus();
          }
        });
      }
    }

    /** La fiche se ferme aussitôt ; la promesse se termine quand tout est enregistré. */
    async function close() {
      if (!current) return;
      const id = entityId();
      const hadFocus = byId('task-sheet').contains(document.activeElement);
      leave();
      current = null;
      hide();
      if (hadFocus && id) document.querySelector(`.workspace [data-task-entity-id="${CSS.escape(id)}"] button`)?.focus({ preventScroll: true });
      await queue;
    }

    function hide() {
      openMenus.forEach((menu) => menu.hidePopover());
      byId('task-sheet').classList.add('hidden');
      setLarge(false);
      mark.textContent = '';
      opts.setMenuCompact(false);
    }

    function setLarge(large) {
      byId('task-sheet').classList.toggle('is-large', large);
      const button = byId('task-sheet-expand');
      const label = large ? 'Réduire la fiche' : 'Agrandir la fiche';
      button.setAttribute('aria-pressed', String(large));
      button.setAttribute('aria-label', label);
      button.title = label;
      button.firstElementChild.textContent = large ? 'close_fullscreen' : 'open_in_full';
    }

    /** Touche Échap : ferme d'abord un menu (le navigateur s'en charge), puis l'éditeur de texte, puis la fiche. */
    function escape() {
      if (!current || openMenus.size) return;
      if (textEdit) finishText();
      else void close();
    }

    async function create() {
      if (creating) return;
      const draft = current;
      document.activeElement?.blur();
      saveTitle();
      finishText();
      if (!draft.task.title) {
        byId('task-sheet-title').focus();
        return;
      }
      creating = true;
      paintState();
      const created = await opts.create(draft.task, draft.projectId).finally(() => { creating = false; });
      if (!created) {
        if (current === draft) paintState();
        return;
      }
      if (current === draft) {
        current = null;
        await open(created.ref);
      }
      opts.offerUndo('✅ Tâche créée', {
        undo() {
          if (current?.ref === created.ref) void close();
          return opts.tasksApi.remove(created.ref);
        }
      });
      await opts.refreshViews(created);
    }

    // --- Dessin --------------------------------------------------------------------------------------------------------

    /** Redessine après l'événement en cours, pour laisser le focus arriver dans son nouveau champ. */
    function render(focusId = '') {
      if (focusId) focusNext = focusId;
      if (!paintTimer) paintTimer = setTimeout(paint, 0);
    }

    function paint() {
      clearTimeout(paintTimer);
      paintTimer = 0;
      if (!current) return;
      if (pressed) {
        skipped = true;
        return;
      }
      const { task } = current;
      paintHead(task);
      paintText(task);
      draw('task-sheet-notice', renderNotice());
      draw('task-sheet-subtasks', renderSubtasks(task));
      draw('task-sheet-files', renderFiles(task));
      draw('task-sheet-follow', renderFollow(task));
      draw('task-sheet-details', renderDetails(task));
      draw('task-sheet-dates', canEdit() ? renderDates(task) : '');
      draw('task-sheet-more', renderMore());
      draw('task-sheet-link', renderLinkable());
      draw('task-sheet-actions', renderActions(task));
      if (focusNext) byId(focusNext)?.focus();
      focusNext = '';
    }

    /** Remplace un bloc s'il a changé, sans effacer une saisie en cours ni perdre le focus. */
    function draw(id, html) {
      if (drawn.get(id) === html) return;
      const block = byId(id);
      const active = block.contains(document.activeElement) ? document.activeElement : null;
      if (active && 'defaultValue' in active && active.type !== 'checkbox' && active.value !== active.defaultValue) {
        skipped = true;
        return;
      }
      drawn.set(id, html);
      block.innerHTML = html;
      if (!block.hasAttribute('popover')) block.classList.toggle('hidden', !html);
      if (active?.id) byId(active.id)?.focus({ preventScroll: true });
    }

    function releasePointer() {
      if (!pressed) return;
      // Le clic est envoyé juste après le relâchement.
      setTimeout(() => {
        pressed = false;
        if (skipped) {
          skipped = false;
          render();
        }
      }, 0);
    }

    function paintHead(task) {
      const draft = isDraft();
      const project = byId('task-sheet-project');
      project.innerHTML = `${icon(current.projectId ? 'folder' : 'task_alt')}<span>${escapeHtml(draft ? 'Nouvelle tâche' : current.state?.project.name || 'Hors projet')}</span>`;
      project.disabled = draft || !current.projectId;
      project.title = project.disabled ? '' : 'Ouvrir le projet';

      const siblings = draft ? [] : opts.listDisplayed();
      const rank = siblings.findIndex(({ id }) => id === entityId());
      [['task-sheet-previous', rank > 0 && siblings[rank - 1]], ['task-sheet-next', rank >= 0 && siblings[rank + 1]]].forEach(([id, sibling]) => {
        const button = byId(id);
        button.classList.toggle('hidden', rank < 0);
        button.disabled = !sibling;
        button.dataset.value = sibling ? sibling.ref : '';
      });
      mark.textContent = draft ? '' : `.workspace [data-task-entity-id="${CSS.escape(entityId())}"]{outline:2px solid var(--primary);outline-offset:-2px;border-radius:10px}`;

      ['task-sheet-expand', 'task-sheet-actions-button', 'task-sheet-done'].forEach((id) => byId(id).classList.toggle('hidden', draft));
      byId('task-sheet-foot').classList.toggle('hidden', !draft);
      byId('task-sheet-done').checked = isDone();
      byId('task-sheet-done').disabled = !canContribute();
      const title = byId('task-sheet-title');
      if (document.activeElement !== title && title.value === shownTitle) showTitle(task.title || '');
      title.readOnly = !canEdit();
      paintState();
    }

    function paintState() {
      let [name, label] = ['check', 'Enregistré'];
      if (isDraft()) [name, label] = creating ? ['sync', 'Création en cours'] : ['edit', 'Pas encore créée'];
      else if (!canContribute()) [name, label] = ['visibility', 'Lecture seule'];
      else if (waiting.length || working) [name, label] = ['sync', 'Enregistrement'];
      else if (titleTimer || textTimer) [name, label] = ['edit', 'Saisie en cours'];
      else if (failed) [name, label] = ['error', 'Non enregistré'];
      byId('task-sheet-create').disabled = creating;
      const state = byId('task-sheet-state');
      if (state.dataset.label === label) return;
      state.dataset.label = label;
      state.innerHTML = `${icon(name)}<span>${label}</span>`;
    }

    function renderNotice() {
      if (canEdit()) return '';
      return `${icon('info')}<p>${canContribute()
        ? 'Vous êtes responsable de cette tâche : vous pouvez changer son statut et cocher ses sous-tâches. Le reste revient à son auteur et aux responsables du projet.'
        : 'Vous pouvez lire cette tâche. Seuls son auteur et les responsables du projet peuvent la modifier.'}</p>`;
    }

    const removeButton = (action, value, label) => `<button type="button" class="project-icon-btn" data-sheet="${action}" data-value="${escapeHtml(value)}" aria-label="${escapeHtml(label)}" title="Retirer">${icon('close')}</button>`;
    const segment = (action, label, options, value) => `<div class="project-segment" role="group" aria-label="${label}">${options.map(([key, text]) => `<button type="button" id="task-sheet-${action}-${key}" data-sheet="${action}" data-value="${key}" aria-pressed="${key === value}">${text}</button>`).join('')}</div>`;

    /** `input` : identifiant du champ décrit par le libellé ; `remove` : information peu fréquente à retirer. */
    function info(label, content, { input = '', remove = '' } = {}) {
      return `<div class="task-sheet-info">
        <div class="task-sheet-label">${input ? `<label for="${input}">${label}</label>` : `<span>${label}</span>`}${remove && canEdit() ? removeButton('remove-extra', remove, `Retirer : ${label}`) : ''}</div>
        ${content}
      </div>`;
    }

    const plain = (value, empty = 'Aucune') => `<p>${escapeHtml(value || '') || empty}</p>`;
    const textField = (field, value, attributes = '') => `<input id="task-sheet-${field}" class="project-input" data-field="${field}" value="${escapeHtml(value || '')}" ${attributes}>`;

    // --- Suivi ----------------------------------------------------------------------------------------------------------

    function renderFollow(task) {
      const late = !isDone() && opts.isLate(task) ? ' is-late' : '';
      const editable = canEdit();
      const canChooseProject = editable && (isDraft() || choices.projects.length > 0 || current.projectId);
      const projectChoices = [
        ['', 'Hors projet'],
        ...(current.projectId && current.state ? [[current.projectId, current.state.project.name || 'Projet']] : []),
        ...choices.projects.filter(([id]) => id !== current.projectId)
      ];
      const project = canChooseProject
        ? info('Projet', `<select id="task-sheet-project-choice" class="project-input">${optionsHtml(projectChoices, current.projectId || '')}</select>`, { input: 'task-sheet-project-choice' })
        : '';
      const status = canContribute()
        ? info('Statut', `<select id="task-sheet-status" class="project-input">${optionsHtml(opts.statuses, task.status || 'todo')}</select>`, { input: 'task-sheet-status' })
        : info('Statut', plain(opts.statuses.find(([key]) => key === (task.status || 'todo'))?.[1]));
      const due = info(task.recurring?.enabled ? 'Prochaine échéance' : 'Échéance', editable
        ? `<button type="button" id="task-sheet-due" class="project-input task-sheet-button${late}" popovertarget="task-sheet-dates" aria-label="Échéance : ${escapeHtml(describeDue(task))}"><span>${escapeHtml(describeDue(task))}</span>${icon('calendar_today')}</button>`
        : `<p class="task-sheet-value${late}">${escapeHtml(describeDue(task))}</p>`);
      const urgency = info('Urgence', editable
        ? segment('urgency', 'Urgence', URGENCIES, task.urgency || 'medium')
        : plain(URGENCIES.find(([key]) => key === (task.urgency || 'medium'))?.[1]));
      return `${project}${status}${due}${urgency}${renderPeople(task)}`;
    }

    function renderPeople(task) {
      const editable = canEdit();
      const row = (picture, name, detail, remove) => `<li class="project-person">${picture}<div class="project-task-main"><span class="home-row-title">${escapeHtml(name)}</span><span class="project-task-details">${escapeHtml(detail)}</span></div>${editable ? remove : ''}</li>`;
      const rows = listAssignees().map((person, index) => {
        const known = knownOf(person);
        const detail = known?.label || person.email || (person.userId ? 'Membre' : person.agentId ? 'Agent' : 'Nom libre');
        return row(opts.renderPeople([{ userId: person.userId, name: person.name }], 1), known?.choice || person.name, detail, removeButton('remove-person', index, `Retirer ${person.name}`));
      });
      const groupName = opts.getGroupName(task, current.state) || task.groupName;
      if (groupName) rows.push(row(`<span class="task-sheet-group">${icon('group')}</span>`, groupName, 'Groupe', removeButton('remove-group', '', `Retirer le groupe ${groupName}`)));
      const list = rows.length ? `<ul>${rows.join('')}</ul>` : editable ? '' : plain('', 'Aucun responsable');
      return info('Responsables', `${list}${editable ? '<input id="task-sheet-people" class="project-input" list="task-sheet-people-options" aria-label="Ajouter un responsable" placeholder="Nom ou e-mail, puis Entrée" autocomplete="off">' : ''}`);
    }

    function toAssignees(assignees) {
      return { assignees, assignee: assignees[0]?.name || '', assigneeUserId: assignees[0]?.userId || null };
    }

    const hasSameId = (a, b) => (a.agentId && a.agentId === b.agentId) || (a.userId && a.userId === b.userId);
    const knownOf = (person) => choices.people.find((item) => hasSameId(item, person));
    const isHomonym = (person) => { const known = knownOf(person); return known && known.choice !== known.name; };
    const isSamePerson = (a, b) => hasSameId(a, b) || (!isHomonym(a) && !isHomonym(b) && normalizeSearch(a.name) === normalizeSearch(b.name));
    const mergePeople = (people, others) => others.reduce((all, person) => (all.some((item) => isSamePerson(item, person)) ? all : [...all, person]), people);
    const findPerson = (name) => choices.people.find((person) => normalizeSearch(person.choice) === normalizeSearch(name));
    const findGroup = (name) => choices.groups.find((group) => normalizeSearch(group.name) === normalizeSearch(name));

    async function addPerson(text) {
      const name = text.trim();
      const field = byId('task-sheet-people');
      if (!name) return;
      field.value = '';
      focusNext = 'task-sheet-people';
      const group = findGroup(name);
      if (group) {
        await addGroup(group);
        return;
      }
      const known = findPerson(name);
      if (!known && choices.people.some((person) => normalizeSearch(person.name) === normalizeSearch(name))) {
        opts.notify(`Plusieurs personnes s’appellent « ${name} » : choisissez dans la liste`);
        return;
      }
      const person = known ? { agentId: known.agentId || null, userId: known.userId || null, name: known.name } : { userId: null, ...opts.parsePerson(name) };
      const people = listAssignees();
      if (people.some((item) => isSamePerson(item, person))) {
        opts.notify(`${person.name} est déjà responsable de cette tâche`);
        return;
      }
      void save(toAssignees([...people, person]), { message: `Responsable ajouté : ${person.name}` });
    }

    /** Un groupe apporte ses membres. Pour un brouillon, il n'est associé au projet qu'à la création de la tâche. */
    async function addGroup({ value, name }) {
      const target = current;
      const { projectId, state } = target;
      const members = await opts.listGroupMembers(state, value);
      if (current !== target) return;
      const people = toAssignees(mergePeople(listAssignees(), members));
      if (isDraft()) {
        void save({ ...people, groupChoice: value, groupName: name });
        return;
      }
      void save({ ...people, groupName: name }, {
        message: `Groupe ajouté : ${name}`,
        async write(ref) {
          const joined = await opts.joinGroup(projectId, value);
          return joined ? opts.tasksApi.update(ref, { ...people, ...joined }) : { ok: false };
        }
      });
    }

    // --- Échéance ------------------------------------------------------------------------------------------------------

    /** Champs d'échéance d'une tâche ; `start` seul, sauf pour une période. */
    const toDeadline = (mode, start, end) => global.TaskMDAProjectScreen.toDeadline(opts.readDeadline, mode, start, end);

    function describeDue(task) {
      const { mode, date, month, year, start, end, dueDate } = opts.readDeadline(task, task.dueDate);
      if (!task.recurring?.enabled) {
        if (mode === 'month' && month) return capitalize(toDate(`${month}-01`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }));
        if (mode === 'year' && year) return `En ${year}`;
        if (mode === 'period' && start && end) return `Du ${longDate(start)} au ${longDate(end)}`;
        if (mode === 'period' && (start || end)) return start ? `À partir du ${longDate(start)}` : `Jusqu’au ${longDate(end)}`;
      }
      const day = task.recurring?.enabled ? task.dueDate : date || dueDate;
      if (!day) return 'Aucune';
      const near = { '-1': 'Hier', 0: 'Aujourd’hui', 1: 'Demain' }[Math.round((toDate(day) - toDate(toYmd(new Date()))) / 86400000)];
      return near ? `${near}, ${longDate(day)}` : `${capitalize(WEEKDAYS[toDate(day).getDay()])} ${longDate(day)}`;
    }

    function inDays(count) {
      const date = new Date();
      date.setDate(date.getDate() + count);
      return toYmd(date);
    }

    function renderDates(task) {
      const deadline = opts.readDeadline(task, task.dueDate);
      const mode = task.recurring?.enabled ? 'date' : deadlineMode;
      const valueOf = (wanted, value) => escapeHtml((deadline.mode === wanted && value) || '');
      const day = task.recurring?.enabled ? task.dueDate || '' : valueOf('date', deadline.date || deadline.dueDate);
      const field = (label, type, part, value) => `<label class="project-field">${label}<input id="task-sheet-date-${part}" class="project-input" type="${type}" data-date="${part}" value="${value}"${type === 'number' ? ' min="1900" max="2200"' : ''}></label>`;
      const quick = [[inDays(0), 'Aujourd’hui'], [inDays(1), 'Demain'], [inDays(((8 - new Date().getDay()) % 7) || 7), 'Lundi'], [inDays(14), 'Dans 2 semaines']];
      const fields = {
        date: () => `<div class="task-sheet-chips">${quick.map(([value, label]) => `<button type="button" class="project-chip" data-sheet="due" data-value="${value}" aria-pressed="${value === day}">${label}</button>`).join('')}</div>${field('Date', 'date', 'start', day)}`,
        month: () => field('Mois', 'month', 'start', valueOf('month', deadline.month)),
        year: () => field('Année', 'number', 'start', valueOf('year', deadline.year)),
        period: () => field('Du', 'date', 'start', valueOf('period', deadline.start)) + field('Au', 'date', 'end', valueOf('period', deadline.end))
      };
      return `${task.recurring?.enabled ? '' : segment('deadline-mode', 'Précision de l’échéance', DEADLINE_MODES, mode)}
        ${fields[mode]()}
        ${deadline.dueDate ? textButton('Retirer l’échéance', 'data-sheet="due" data-value=""') : ''}`;
    }

    function setDue(value, mode = 'date') {
      byId('task-sheet-dates').hidePopover();
      render('task-sheet-due');
      void save(toDeadline(mode, value), { message: value ? 'Échéance modifiée' : 'Échéance retirée' });
    }

    function saveDate(field) {
      const { value } = field;
      if (value && Number(value.slice(0, 4)) < 1900) return; // année encore incomplète
      const mode = current.task.recurring?.enabled ? 'date' : deadlineMode;
      if (mode !== 'period') {
        setDue(value, mode);
        return;
      }
      const before = opts.readDeadline(current.task, current.task.dueDate);
      let [start, end] = before.mode === 'period' ? [before.start, before.end] : ['', ''];
      if (field.dataset.date === 'start') start = value;
      else end = value;
      if (start && end && start > end) [start, end] = [value, value];
      if (value && !(start && end)) focusNext = field.dataset.date === 'start' ? 'task-sheet-date-end' : 'task-sheet-date-start';
      void save(toDeadline('period', start, end), { message: 'Échéance modifiée' });
    }

    // --- Répétition ----------------------------------------------------------------------------------------------------

    let repeatDialog = null;

    function openRepeat() {
      repeatDialog ||= createRepeatDialog();
      const config = { ...opts.recurrence.createDefaultConfig(), startDate: toYmd(new Date()), ...opts.readRepeat(current.task.recurring) };
      const toFrench = (monthDay) => monthDay.split('-').reverse().join('/');
      repeatDialog.innerHTML = `
        <form class="task-repeat">
          <h2 id="task-repeat-title">Répéter la tâche</h2>
          <div class="task-repeat-line">Répéter tous les
            <input class="project-input" type="number" min="1" max="99" name="interval" aria-label="Intervalle" value="${config.interval}">
            <select class="project-input" name="frequency" aria-label="Unité">${optionsHtml([['weekly', 'semaines'], ['monthly', 'mois'], ['yearly', 'ans']], config.frequency)}</select>
          </div>
          <div class="task-sheet-chips" data-for="weekly" role="group" aria-label="Jours de la semaine">${[1, 2, 3, 4, 5, 6, 0].map((day) => `<label class="project-chip"><input type="checkbox" class="sr-only" name="weekday" value="${day}"${(config.weekdays || []).includes(day) ? ' checked' : ''}>${WEEKDAYS[day].slice(0, 3)}.</label>`).join('')}</div>
          <label data-for="monthly">Jours du mois<input class="project-input" name="monthDays" placeholder="1, 15" value="${(config.monthDays || []).join(', ')}"></label>
          <label data-for="yearly">Dates dans l’année<input class="project-input" name="yearDates" placeholder="15/01, 30/06" value="${(config.yearDates || []).map(toFrench).join(', ')}"></label>
          <label>À partir du<input class="project-input" type="date" name="startDate" value="${escapeHtml(config.startDate || '')}"></label>
          <div class="task-repeat-line">Fin
            <select class="project-input" name="endType" aria-label="Fin de la répétition">${optionsHtml([['infinite', 'jamais'], ['count', 'après un nombre de fois'], ['until', 'à une date']], config.endType)}</select>
            <input class="project-input" type="number" min="1" name="endCount" aria-label="Nombre de fois" value="${config.endCount || 10}">
            <input class="project-input" type="date" name="endDate" aria-label="Date de fin" value="${escapeHtml(config.endDate || '')}">
          </div>
          <p class="task-repeat-summary" role="status"></p>
          <div class="task-repeat-actions">
            ${current.task.recurring?.enabled ? textButton('Ne plus répéter', 'data-repeat-stop') : ''}
            ${textButton('Annuler', 'data-close')}
            <button type="submit" class="btn-primary project-main-btn">Enregistrer</button>
          </div>
        </form>`;
      describeRepeat();
      repeatDialog.showModal();
    }

    function createRepeatDialog() {
      const dialog = opts.createDialog('task-repeat', (event) => {
        if (!event.target.closest('[data-repeat-stop]')) return;
        dialog.close();
        void save({ recurring: null }, { message: 'La tâche ne se répète plus' });
      }, { sticky: true });
      dialog.addEventListener('input', describeRepeat);
      dialog.addEventListener('submit', (event) => {
        event.preventDefault();
        const recurring = readRepeat();
        if (explainRepeat(recurring)) return;
        dialog.close();
        added.delete('recurring');
        void save({ recurring, ...toDeadline('date', firstOccurrence(recurring)) }, { message: 'Répétition enregistrée' });
      });
      return dialog;
    }

    function readRepeat() {
      const { elements } = repeatDialog.querySelector('form');
      return {
        enabled: true,
        frequency: elements.frequency.value,
        interval: Number(elements.interval.value),
        weekdays: Array.from(repeatDialog.querySelectorAll('[name="weekday"]:checked'), ({ value }) => Number(value)).sort(),
        monthDays: numbersIn(elements.monthDays.value),
        yearDates: elements.yearDates.value.split(',').map(numbersIn)
          .filter(([day, month]) => day >= 1 && day <= 31 && month >= 1 && month <= 12).map(([day, month]) => `${pad(month)}-${pad(day)}`),
        endType: elements.endType.value,
        endCount: Number(elements.endCount.value),
        endDate: elements.endDate.value,
        startDate: elements.startDate.value
      };
    }

    /** Ce qui manque pour répéter la tâche, ou rien. */
    function explainRepeat(config) {
      if (opts.recurrence.validateRecurrenceConfig(config).valid) return '';
      if (config.frequency === 'weekly' && !config.weekdays.length) return 'Choisissez au moins un jour.';
      if (config.frequency === 'monthly' && !config.monthDays.some((day) => day >= 1 && day <= 31)) return 'Indiquez au moins un jour, entre 1 et 31.';
      if (config.frequency === 'yearly' && !config.yearDates.length) return 'Indiquez au moins une date, par exemple 15/01.';
      return 'Complétez l’intervalle, la date de départ et la fin.';
    }

    function describeRepeat() {
      const config = readRepeat();
      repeatDialog.querySelectorAll('[data-for]').forEach((part) => part.classList.toggle('hidden', part.dataset.for !== config.frequency));
      const { elements } = repeatDialog.querySelector('form');
      elements.endCount.classList.toggle('hidden', config.endType !== 'count');
      elements.endDate.classList.toggle('hidden', config.endType !== 'until');
      repeatDialog.querySelector('.task-repeat-summary').textContent = explainRepeat(config) || opts.recurrence.formatRecurrenceLabel(config);
    }

    /** Garde l'échéance actuelle si elle convient, sinon la première date à venir. */
    function firstOccurrence(config) {
      const dates = opts.recurrence.generateOccurrenceDates(config);
      return dates.find((date) => date === current.task.dueDate) || dates.find((date) => date >= toYmd(new Date())) || dates[dates.length - 1] || '';
    }

    // --- Classement ----------------------------------------------------------------------------------------------------

    const hasExtra = (name) => added.has(name) || (name === 'rgpd' ? Boolean(rgpdActivity) : name === 'recurring' ? current.task.recurring?.enabled : Boolean(current.task[name]));
    // Une fiche RGPD se rattache à une tâche existante.
    const extraNames = () => Object.keys(EXTRAS).filter((name) => name !== 'rgpd' || !isDraft());

    function renderDetails(task) {
      const editable = canEdit();
      const theme = opts.normalizeTheme(task.theme) === 'General' ? '' : task.theme;
      const visibility = [['private', 'Moi seul'], ['shared', 'Toute l’équipe']];
      const parts = [];
      if (!current.projectId) {
        const mode = task.sharingMode === 'shared' ? 'shared' : 'private';
        parts.push(info('Qui peut la voir', editable ? segment('visibility', 'Qui peut la voir', visibility, mode) : plain(visibility.find(([key]) => key === mode)[1])));
      }
      parts.push(editable
        ? info('Thématique', textField('theme', theme, 'list="task-sheet-theme-options" placeholder="Choisir ou écrire"'), { input: 'task-sheet-theme' })
        : info('Thématique', plain(theme)));
      if (current.projectId) parts.push(renderLot(task, editable));
      parts.push(editable
        ? info('Demandée le', textField('requestDate', task.requestDate, 'type="date"'), { input: 'task-sheet-requestDate' })
        : info('Demandée le', plain(task.requestDate && longDate(task.requestDate), 'Non précisé')));
      extraNames().filter(hasExtra).forEach((name) => {
        const removable = name !== 'rgpd' || !rgpdActivity;
        parts.push(info(EXTRAS[name][1], renderExtra(name, task, editable), removable ? { remove: name } : {}));
      });
      if (editable && extraNames().some((name) => !hasExtra(name))) {
        parts.push(`<button type="button" id="task-sheet-add" class="home-link task-sheet-add" popovertarget="task-sheet-more">Ajouter une information</button>`);
      }
      return parts.join('');
    }

    function renderLot(task, editable) {
      const all = choices.lots.flatMap(({ lots }) => lots);
      const value = task.featureId || '';
      const known = opts.getLotName(task, current.state);
      if (!editable) return info('Lot', plain(known, 'Aucun lot'));
      const groups = choices.lots.map(({ name, lots }) => (name ? `<optgroup label="${escapeHtml(name)}">${optionsHtml(lots, value)}</optgroup>` : optionsHtml(lots, value))).join('');
      const missing = value && !all.some(([id]) => id === value) ? optionsHtml([[value, known || 'Lot archivé']], value) : '';
      return info('Lot', `<select id="task-sheet-featureId" class="project-input" data-field="featureId"><option value="">Aucun lot</option>${missing}${groups}</select>`, { input: 'task-sheet-featureId' });
    }

    function renderExtra(name, task, editable) {
      if (name === 'recurring') {
        const label = escapeHtml(opts.recurrence.formatRecurrenceLabel(opts.readRepeat(task.recurring)));
        return editable ? `<button type="button" id="task-sheet-recurring" class="project-input task-sheet-button" data-sheet="repeat" aria-label="Répétition : ${label}"><span>${label}</span>${icon('repeat')}</button>` : `<p>${label}</p>`;
      }
      if (name === 'rgpd') return renderRgpd();
      const [field, attributes, empty] = {
        thirdParty: ['thirdPartyName', 'maxlength="120" list="task-sheet-third-party-options" placeholder="Nom, si vous le connaissez" aria-label="Nom du tiers"', 'Oui'],
        softwareName: ['softwareName', 'maxlength="120" list="task-sheet-software-options" aria-label="Logiciel concerné"', 'Aucun'],
        internalReference: ['internalReference', 'aria-label="Référence interne"', 'Aucune']
      }[name];
      return editable ? textField(field, task[field], attributes) : plain(task[field], empty);
    }

    const rgpdContext = () => ({
      entityType: current.projectId ? 'task' : 'globalTask',
      entityId: current.projectId ? `${current.projectId}:${current.task.taskId}` : current.task.id,
      label: `${current.projectId ? 'Tâche' : 'Tâche hors projet'}: ${current.task.title}`
    });

    /** Les boutons `data-rgpd-context-action` sont traités par l'écran RGPD. */
    function renderRgpd() {
      if (rgpdActivity) {
        return `<button type="button" class="project-input task-sheet-button" data-rgpd-context-action="open" data-rgpd-activity-id="${escapeHtml(rgpdActivity.id)}"><span>${escapeHtml(rgpdActivity.title || 'Fiche RGPD')}</span>${icon('open_in_new')}</button>`;
      }
      const { entityType, entityId: id, label } = rgpdContext();
      const source = `data-rgpd-source-type="${entityType}" data-rgpd-source-id="${escapeHtml(id)}" data-rgpd-source-label="${escapeHtml(label)}"`;
      return `<div class="task-sheet-links">${textButton('Créer la fiche', `id="task-sheet-rgpd" data-rgpd-context-action="generate" ${source}`)}${textButton('Lier une fiche existante', `data-rgpd-context-action="link" ${source}`)}</div>`;
    }

    function renderMore() {
      if (!canEdit()) return '';
      return extraNames().filter((name) => !hasExtra(name)).map((name) => `<button type="button" data-sheet="add-extra" data-value="${name}" popovertarget="task-sheet-more" popovertargetaction="hide">${icon(EXTRAS[name][0])}${EXTRAS[name][1]}</button>`).join('');
    }

    function addExtra(name) {
      if (name === 'recurring') {
        openRepeat();
        return;
      }
      added.add(name);
      render({ thirdParty: 'task-sheet-thirdPartyName' }[name] || `task-sheet-${name}`);
      if (name === 'thirdParty') void save({ thirdParty: true });
    }

    function removeExtra(name) {
      added.delete(name);
      render('task-sheet-add');
      const label = `${EXTRAS[name][1]} : information retirée`;
      if (name === 'recurring') void save({ recurring: null }, { message: 'La tâche ne se répète plus' });
      else if (name === 'thirdParty') void save({ thirdParty: false, thirdPartyName: null }, { message: label });
      else if (name !== 'rgpd' && current.task[name]) void save({ [name]: null }, { message: label });
    }

    function saveField(field, value) {
      const text = value.trim() || null;
      if (field === 'requestDate' && text && Number(text.slice(0, 4)) < 1900) return;
      if (field in EXTRAS) added.add(field); // vidée, l'information reste affichée jusqu'à la fermeture
      const next = field === 'theme' ? opts.normalizeTheme(value) : text;
      const before = field === 'theme' ? opts.normalizeTheme(current.task.theme) : current.task[field] || null;
      if (next !== before) void save({ [field]: next });
    }

    /** Déplace la tâche affichée, ou annule son déplacement, puis rouvre la fiche là où elle est arrivée. */
    async function followMove(move) {
      const target = current;
      isMoving = true;
      try {
        const moved = await move();
        if (!moved.ok) return moved;
        await opts.refreshViews(moved);
        if (current === target) {
          current = null;
          await open(moved.ref);
        }
        return moved;
      } finally {
        isMoving = false;
      }
    }

    async function changeProject(projectId) {
      const target = current;
      if (!isDraft()) {
        const nextProjectId = projectId || null;
        if (nextProjectId === target.projectId || !canEdit()) {
          drawn.delete('follow');
          render();
          return;
        }
        saveTitle();
        if (textEdit) finishText();
        await queue;
        if (current !== target) return;
        const sourceName = target.state?.project.name || 'Hors projet';
        const destinationName = nextProjectId
          ? choices.projects.find(([id]) => id === nextProjectId)?.[1] || target.state?.project.name || 'le projet choisi'
          : 'Hors projet';
        const leavesTeam = !nextProjectId && target.state?.project.sharingMode === 'shared';
        const confirmed = await global.TaskMDAUI.askConfirm(
          `Déplacer cette tâche ?\nElle sera déplacée de « ${sourceName} » vers « ${destinationName} ». Ses pièces jointes seront conservées. ${target.projectId ? 'Les documents du projet restent dans leur projet.' : ''}${leavesTeam ? '\nHors projet, elle reste sur ce poste, visible par vous seul : les autres membres du projet ne la verront plus, même s’ils en sont responsables.' : ''}`,
          { confirmLabel: 'Déplacer' }
        );
        if (!confirmed || current !== target) {
          drawn.delete('follow');
          render();
          return;
        }
        const moved = await followMove(() => opts.moveTask(target.ref, nextProjectId));
        if (!moved.ok) {
          drawn.delete('follow');
          render();
          return;
        }
        opts.offerUndo(`Tâche déplacée vers « ${moved.projectName || 'Hors projet'} »`, { ...moved, undo: () => (current?.ref === moved.ref ? followMove(moved.undo) : moved.undo()) });
        return;
      }
      const state = projectId ? await opts.getState(projectId) : null;
      if (current !== target) return;
      const { task } = current;
      const keepsTheme = task.theme && task.theme !== current.state?.themes?.[0];
      Object.assign(current, {
        projectId: projectId || null,
        state,
        task: {
          ...task, featureId: null, groupChoice: '', groupName: null, linkedDocIds: [],
          theme: keepsTheme ? task.theme : state?.themes?.[0] || ''
        }
      });
      render();
      await loadChoices();
    }

    // --- Description ---------------------------------------------------------------------------------------------------


    function paintText(task) {
      const writer = isDraft() || !current.projectId ? '' : opts.getTextWriter(current.state, task.taskId);
      const editable = canEdit() && !writer;
      const busy = byId('task-sheet-text-busy');
      busy.textContent = writer ? `${writer} écrit ici en ce moment.${canEdit() ? ' Vous pouvez modifier tout le reste.' : ''}` : '';
      busy.classList.toggle('hidden', !writer);
      byId('task-sheet-text').classList.toggle('hidden', Boolean(textEdit));
      byId('task-sheet-editor').classList.toggle('hidden', !textEdit);
      const button = byId('task-sheet-text-edit');
      button.classList.toggle('hidden', !editable && !textEdit);
      button.textContent = textEdit ? 'Terminer' : 'Modifier';
      if (textEdit) return;
      const text = `${task.descriptionHtml || ''}|${task.description || ''}|${editable}`;
      if (drawn.get('text') === text) return;
      drawn.set('text', text);
      const view = byId('task-sheet-text');
      const blank = isBlankText(task.descriptionHtml || task.description);
      view.classList.toggle('is-blank', blank);
      view.classList.toggle('is-editable', editable);
      if (blank) view.textContent = editable ? 'Ajouter une description' : 'Aucune description';
      else opts.renderText(task, view);
    }

    const readDescription = ({ task }) => task.descriptionHtml || task.description || '';

    /** La description se réserve le temps de l'écriture, dans un projet partagé ; le reste de la tâche reste libre. */
    async function startText() {
      if (textEdit || openingText || !canEdit()) return;
      const target = current;
      openingText = true;
      const shared = target.ref && target.state?.project.sharingMode === 'shared';
      const lock = shared ? await opts.lockText(target.projectId, target.task.taskId) : { ok: true, lockId: '' };
      openingText = false;
      if (current !== target) {
        if (lock.lockId) void opts.unlockText(target.projectId, target.task.taskId, lock.lockId);
        return;
      }
      if (!lock.ok) {
        await reload();
        return;
      }
      const editor = { ...opts.editor, read: () => opts.editor.read().html };
      textEdit = { target, lockId: lock.lockId, lockedAt: Date.now(), session: global.TaskMDATextMerge.createSession(editor, readDescription(target)) };
      paint();
      opts.editor.focus(noteTextInput);
    }

    function noteTextInput() {
      if (!textEdit) return;
      clearTimeout(textTimer);
      textTimer = setTimeout(saveText, TEXT_DELAY);
      paintState();
    }

    function saveText() {
      clearTimeout(textTimer);
      textTimer = 0;
      if (!textEdit) return;
      const { target, lockId, session } = textEdit;
      // Deux personnes ont pu commencer à écrire avant que la réservation de l'une n'arrive chez l'autre.
      if (session.receive(readDescription(target)) === 'merged') opts.notify('Un collègue a modifié cette description en même temps : vos deux textes sont réunis');
      clearTimeout(textTimer); // écrire dans l'éditeur compte comme une saisie
      textTimer = 0;
      const descriptionHtml = session.take((html) => (isBlankText(html) ? '' : html));
      if (descriptionHtml === null) {
        render();
        return;
      }
      void save({ description: opts.editor.read().text, descriptionHtml }, { target });
      if (lockId && Date.now() - textEdit.lockedAt > LOCK_RENEWAL) {
        textEdit.lockedAt = Date.now();
        void opts.lockText(target.projectId, target.task.taskId, lockId);
      }
    }

    function finishText() {
      if (!textEdit) return;
      saveText();
      const { target, lockId } = textEdit;
      textEdit = null;
      if (lockId) queue = queue.then(() => opts.unlockText(target.projectId, target.task.taskId, lockId)).catch((error) => console.error('[Fiche de tâche] réservation non levée', error));
      render();
    }

    /** Ajoute un texte à la fin de la description. */
    async function appendText(text) {
      await startText();
      return Boolean(textEdit) && opts.editor.append(text);
    }

    // --- Sous-tâches ---------------------------------------------------------------------------------------------------

    /** Anciennes tâches : une sous-tâche peut être un simple texte, ou porter `text` au lieu de `label`. */
    const listSubtasks = () => (current.task.subtasks || []).map((raw, index) => ({
      raw,
      id: String(raw?.id || `subtask-${index}`),
      label: typeof raw === 'string' ? raw : String(raw?.label || raw?.text || raw?.title || ''),
      done: Boolean(raw?.done)
    }));

    function renderSubtasks() {
      const subtasks = listSubtasks();
      const editable = canEdit();
      if (!subtasks.length && !editable) return '';
      const done = subtasks.filter((subtask) => subtask.done).length;
      const rows = subtasks.map(({ id, label, done: isChecked }, index) => {
        const name = escapeHtml(label);
        const key = escapeHtml(id);
        return `<li data-rank="${index}"${isChecked ? ' class="is-done"' : ''}>
          <input type="checkbox" id="task-sheet-check-${key}" class="project-check" data-subtask-done="${key}" aria-label="Réalisée : ${name}" ${isChecked ? 'checked' : ''} ${canContribute() ? '' : 'disabled'}>
          ${editable ? `<input type="text" id="task-sheet-subtask-${key}" data-subtask="${key}" aria-label="Sous-tâche ${index + 1}" value="${name}">
          <button type="button" id="task-sheet-move-${key}" class="project-icon-btn task-sheet-handle" data-move="${index}" draggable="true" aria-label="Déplacer : ${name}. Flèches haut et bas." title="Glisser, ou flèches haut et bas">${icon('drag_indicator')}</button>
          ${removeButton('remove-subtask', id, `Supprimer : ${label}`)}` : `<span>${name}</span>`}
        </li>`;
      }).join('');
      return `<div class="home-block-head"><h2>Sous-tâches</h2>${subtasks.length ? `<span class="task-sheet-count">${done} sur ${subtasks.length}</span>` : ''}</div>
        ${subtasks.length ? `<div class="task-sheet-progress" role="progressbar" aria-label="Sous-tâches réalisées" aria-valuemin="0" aria-valuemax="${subtasks.length}" aria-valuenow="${done}"><i style="width:${(done / subtasks.length) * 100}%"></i></div><ul class="task-sheet-rows">${rows}</ul>` : ''}
        ${editable ? '<input id="task-sheet-subtask-new" class="project-input" aria-label="Nouvelle sous-tâche" placeholder="Ajouter une sous-tâche" autocomplete="off">' : ''}`;
    }

    const saveSubtasks = (subtasks, message = '') => save({ subtasks }, { message });

    /** Seule la sous-tâche touchée change de forme, pour que les ajouts des collègues restent reconnus. */
    function editSubtask(id, changes) {
      void saveSubtasks(listSubtasks().map((subtask) => (subtask.id === id ? { id: subtask.raw?.id || opts.uuid(), label: subtask.label, done: subtask.done, ...changes } : subtask.raw)));
    }

    function addSubtasks(labels) {
      const texts = labels.map((label) => label.trim()).filter(Boolean);
      byId('task-sheet-subtask-new').value = '';
      if (!texts.length) return;
      render('task-sheet-subtask-new');
      void saveSubtasks([...(current.task.subtasks || []), ...texts.map((label) => ({ id: opts.uuid(), label, done: false }))], texts.length > 1 ? `${texts.length} sous-tâches ajoutées` : '');
    }

    function renameSubtask(field) {
      const id = field.dataset.subtask;
      const label = field.value.trim();
      const before = listSubtasks().find((subtask) => subtask.id === id)?.label;
      if (!label) field.value = before || '';
      else if (label !== before) editSubtask(id, { label });
    }

    function moveSubtask(from, to) {
      const subtasks = [...(current.task.subtasks || [])];
      if (from === to || to < 0 || to >= subtasks.length) return;
      render(`task-sheet-move-${listSubtasks()[from].id}`);
      subtasks.splice(to, 0, ...subtasks.splice(from, 1));
      void saveSubtasks(subtasks);
    }

    // --- Documents -----------------------------------------------------------------------------------------------------

    const isLinked = (doc) => (isDraft() ? current.task.linkedDocIds.includes(doc.docId) : (doc.linkedTaskIds || []).includes(current.task.taskId));
    const projectDocuments = () => (current.projectId ? opts.listDocuments(current.state) : []);

    function renderFiles(task) {
      const editable = canEdit();
      const files = task.attachments || [];
      const linked = projectDocuments().filter(isLinked);
      if (!files.length && !linked.length && !editable) return '';
      const row = (name, size, symbol, openData, remove) => `<li>${icon(symbol)}<div class="project-task-main"><span class="home-row-title">${escapeHtml(name)}</span>${size ? `<span class="project-task-details">${escapeHtml(size)}</span>` : ''}</div>${textButton('Ouvrir', openData)}${editable ? remove : ''}</li>`;
      const rows = [
        ...files.map((file, index) => row(file.name || 'Document', file.size ? opts.formatSize(file.size) : '', 'attach_file', `data-sheet="open-file" data-value="${index}"`, removeButton('remove-file', index, `Retirer ${file.name || 'le document'}`))),
        ...linked.map((doc) => row(doc.name || 'Document', 'Document du projet', 'description', `data-sheet="open-document" data-value="${escapeHtml(doc.docId)}"`, removeButton('unlink-document', doc.docId, `Retirer ${doc.name || 'le document'}`)))
      ];
      return `<div class="home-block-head"><h2>Documents</h2></div>
        ${rows.length ? `<ul class="task-sheet-rows">${rows.join('')}</ul>` : '<p class="task-sheet-empty">Aucun document joint.</p>'}
        ${editable ? `<div class="task-sheet-links">
          ${global.TaskMDALibrary.filePicker('task-sheet-file-input')}
          ${textButton('Lier un fichier de ce poste', 'data-sheet="link-file"')}
          ${projectDocuments().some((doc) => !isLinked(doc)) ? textButton('Lier un document du projet', 'id="task-sheet-link-button" popovertarget="task-sheet-link"') : ''}
        </div>
        <label class="task-sheet-option"><input type="checkbox" id="task-sheet-share"${shareFiles ? ' checked' : ''}>Afficher aussi dans la rubrique Documents</label>` : ''}`;
    }

    function renderLinkable() {
      if (!canEdit()) return '';
      return projectDocuments().filter((doc) => !isLinked(doc)).map((doc) => `<button type="button" data-sheet="link-document" data-value="${escapeHtml(doc.docId)}" popovertarget="task-sheet-link" popovertargetaction="hide">${icon('description')}${escapeHtml(doc.name || 'Document')}</button>`).join('');
    }

    /** `ids` : identifiants des fichiers cités dans la description. */
    async function addFiles(files, ids = new Map()) {
      if (!files.length || !canEdit()) return;
      const target = current;
      const records = files.map((file) => ({
        ...(ids.has(file) ? { id: ids.get(file) } : {}),
        name: file.name, size: file.size, type: file.type || 'application/octet-stream', shareToDocs: shareFiles, file
      }));
      if (isDraft()) {
        attach(target, records);
        return;
      }
      working += 1;
      paintState();
      let stored = null;
      try {
        stored = await opts.storeFiles(records, { projectId: target.projectId, theme: target.task.theme });
      } catch (error) {
        console.error('[Fiche de tâche] fichier non joint', error);
        opts.notify(`Fichier non joint : ${error.message}`);
      }
      working -= 1;
      if (stored) attach(target, stored);
      else if (current) paintState();
    }

    function attach(target, records) {
      void save({ attachments: [...(target.task.attachments || []), ...records] }, {
        target, message: records.length > 1 ? `${records.length} fichiers joints` : `Fichier joint : ${records[0].name}`
      });
    }

    async function linkFile() {
      const target = current;
      const records = await opts.pickLinkedFiles(target.projectId);
      if (records.length) attach(target, records.map((record) => ({ ...record, shareToDocs: shareFiles })));
    }

    function setLinked(docId, linked) {
      if (isDraft()) {
        const others = current.task.linkedDocIds.filter((id) => id !== docId);
        void save({ linkedDocIds: linked ? [...others, docId] : others });
        return;
      }
      const { projectId, task } = current;
      const doc = projectDocuments().find((item) => item.docId === docId);
      const others = (doc.linkedTaskIds || []).filter((id) => id !== task.taskId);
      void save({}, { write: () => opts.linkDocument(projectId, docId, linked ? [...others, task.taskId] : others) });
      if (!linked) opts.showUndo('Document retiré de la tâche', { undo: () => opts.linkDocument(projectId, docId, [...others, task.taskId]) });
    }

    const openFile = (index) => opts.openFile(current.task.attachments[index], { projectId: current.projectId, taskId: current.task.taskId, index });
    const openDocument = (docId) => opts.openDocument(projectDocuments().find((doc) => doc.docId === docId), { projectId: current.projectId, taskId: current.task.taskId });

    /** Fichier joint à un brouillon, retrouvé par son identifiant dans la description. */
    const findDraftFile = (id) => (current && isDraft() && current.task.attachments.find((file) => file.id === id)?.file) || null;

    // --- Autres actions ------------------------------------------------------------------------------------------------

    function renderActions(task) {
      if (isDraft()) return '';
      const button = (action, value, symbol, label, className = '') => `<button type="button" data-sheet="${action}" data-value="${value}" popovertarget="task-sheet-actions" popovertargetaction="hide"${className ? ` class="${className}"` : ''}>${icon(symbol)}${label}</button>`;
      const advised = opts.adviseEmail(task);
      const rest = [
        canEdit() && button('convert', '', 'create_new_folder', 'Convertir en projet'),
        canEdit() && (task.archivedAt ? button('restore', '', 'unarchive', 'Restaurer') : button('archive', '', 'archive', 'Archiver')),
        canDelete() && button('delete', '', 'delete', 'Supprimer', 'is-danger')
      ].filter(Boolean).join('');
      return `<p class="popup-menu-note">Préparer un e-mail</p>
        ${EMAILS.map(([key, label]) => button('email', key, 'mail', `${label}${key === advised ? '<span class="project-badge">Conseillé</span>' : ''}`)).join('')}
        ${rest ? `<hr>${rest}` : ''}`;
    }

    /** Ferme la fiche, termine ses enregistrements, puis agit sur la tâche. */
    async function leaveAnd(act, message) {
      const { ref } = current;
      await close();
      const result = await act(ref);
      if (!result.ok) return;
      opts.offerUndo(message, result);
      await opts.refreshViews(result);
    }

    const ACTIONS = {
      close: () => void close(),
      create: () => void create(),
      expand: () => setLarge(!byId('task-sheet').classList.contains('is-large')),
      open: (ref) => void open(ref),
      project: () => void opts.openProject(current.projectId),
      'edit-text': () => (textEdit ? finishText() : void startText()),
      urgency: (urgency) => void save({ urgency }),
      visibility(sharingMode) {
        void save({ sharingMode });
        if (sharingMode === 'shared' && !opts.hasFolder()) opts.notify('L’équipe la verra dès qu’un dossier partagé sera relié');
      },
      'deadline-mode'(mode) {
        deadlineMode = mode;
        render(`task-sheet-deadline-mode-${mode}`);
      },
      due: (value) => setDue(value),
      repeat: openRepeat,
      'add-extra': addExtra,
      'remove-extra': removeExtra,
      'remove-person'(index) {
        const people = listAssignees();
        const [removed] = people.splice(Number(index), 1);
        render('task-sheet-people');
        void save(toAssignees(people), { message: `Responsable retiré : ${removed.name}` });
      },
      'remove-group'() {
        render('task-sheet-people');
        void save({ groupId: null, groupName: null, ...(isDraft() ? { groupChoice: '' } : {}) }, { message: 'Groupe retiré' });
      },
      'remove-subtask'(id) {
        render('task-sheet-subtask-new');
        void saveSubtasks(listSubtasks().filter((subtask) => subtask.id !== id).map(({ raw }) => raw), 'Sous-tâche supprimée');
      },
      'open-file': (index) => void openFile(Number(index)),
      'remove-file'(index) {
        render('task-sheet-file-input');
        void save({ attachments: current.task.attachments.filter((_, rank) => rank !== Number(index)) }, { message: 'Document retiré' });
      },
      'open-document': (docId) => void openDocument(docId),
      'link-file': () => void linkFile(),
      'link-document': (docId) => setLinked(docId, true),
      'unlink-document': (docId) => setLinked(docId, false),
      email: (template) => void opts.sendEmail(current.ref, template),
      convert: () => void opts.convert(current.ref),
      archive: () => void leaveAnd(opts.tasksApi.archive, 'Tâche archivée'),
      restore: () => void leaveAnd(opts.tasksApi.restore, 'Tâche restaurée'),
      delete: () => void leaveAnd(opts.tasksApi.removeLater, 'Tâche supprimée')
    };

    // --- Événements ----------------------------------------------------------------------------------------------------

    function commit(field) {
      const { field: name, date, subtask, subtaskDone } = field.dataset;
      if (field.id === 'task-sheet-title') saveTitle();
      else if (field.id === 'task-sheet-done') void setStatus(field.checked ? 'termine' : 'todo');
      else if (field.id === 'task-sheet-status') void setStatus(field.value);
      else if (field.id === 'task-sheet-project-choice') void changeProject(field.value);
      else if (field.id === 'task-sheet-people') {
        if (findPerson(field.value) || findGroup(field.value)) void addPerson(field.value);
      } else if (field.id === 'task-sheet-file-input') {
        void addFiles(Array.from(field.files));
        field.value = '';
      } else if (field.id === 'task-sheet-share') {
        shareFiles = field.checked;
        if (current.task.attachments?.length) void save({ attachments: current.task.attachments.map((file) => ({ ...file, shareToDocs: shareFiles })) });
      } else if (subtaskDone) editSubtask(subtaskDone, { done: field.checked });
      else if (subtask) renameSubtask(field);
      else if (date) saveDate(field);
      else if (name) saveField(name, field.value);
    }

    function onKeydown(event) {
      const { target, key } = event;
      if (target.id === 'task-sheet-title' && key === 'Enter') {
        event.preventDefault();
        if (isDraft()) void create();
        else target.blur();
      } else if (target.id === 'task-sheet-people' && key === 'Enter') {
        event.preventDefault();
        void addPerson(target.value);
      } else if (target.id === 'task-sheet-subtask-new' && key === 'Enter') {
        event.preventDefault();
        addSubtasks([target.value]);
      } else if (target.dataset.subtask && key === 'Enter') {
        target.blur();
        byId('task-sheet-subtask-new').focus();
      } else if (target.dataset.move && ['ArrowUp', 'ArrowDown'].includes(key)) {
        event.preventDefault();
        moveSubtask(Number(target.dataset.move), Number(target.dataset.move) + (key === 'ArrowUp' ? -1 : 1));
      }
    }

    const holdsFiles = (event) => Array.from(event.dataTransfer?.types || []).includes('Files');
    const clearDropMarks = () => document.querySelectorAll('.task-sheet .is-target').forEach((row) => row.classList.remove('is-target'));

    function onDragover(event) {
      clearDropMarks();
      if (dragged !== null) {
        const row = event.target.closest('[data-rank]');
        if (!row) return;
        event.preventDefault();
        row.classList.add('is-target');
      } else if (holdsFiles(event) && canEdit()) {
        event.preventDefault();
        byId('task-sheet').classList.add('is-drop');
      }
    }

    function onDrop(event) {
      byId('task-sheet').classList.remove('is-drop');
      clearDropMarks();
      if (dragged !== null) {
        const row = event.target.closest('[data-rank]');
        event.preventDefault();
        if (row) moveSubtask(dragged, Number(row.dataset.rank));
        dragged = null;
        return;
      }
      const files = Array.from(event.dataTransfer?.files || []);
      if (!files.length || !canEdit()) return;
      event.preventDefault();
      // L'éditeur insérerait lui-même les images, sans joindre les fichiers.
      event.stopPropagation();
      if (textEdit && event.target.closest('#task-sheet-editor')) {
        void opts.editor.insertFiles(event, files).then(({ ids, attachable }) => addFiles(attachable, ids));
      } else {
        void addFiles(files);
      }
    }

    function bindDom() {
      const sheet = byId('task-sheet');
      document.head.appendChild(mark);
      sheet.addEventListener('click', (event) => {
        const button = event.target.closest('[data-sheet]');
        if (button) ACTIONS[button.dataset.sheet](button.dataset.value, button);
        else if (event.target.closest('#task-sheet-text.is-editable') && !event.target.closest('a') && !String(global.getSelection())) void startText();
      });
      bindFields(sheet, commit);
      sheet.addEventListener('input', ({ target, inputType }) => {
        if (target.id === 'task-sheet-title') {
          clearTimeout(titleTimer);
          titleTimer = setTimeout(saveTitle, TITLE_DELAY);
          paintState();
        } else if (target.id === 'task-sheet-people' && (!inputType || inputType === 'insertReplacementText') && (findPerson(target.value) || findGroup(target.value))) {
          void addPerson(target.value); // choisi dans la liste proposée
        } else if (target.closest('#task-sheet-editor')) noteTextInput();
      });
      sheet.addEventListener('keydown', onKeydown);
      sheet.addEventListener('focusout', () => {
        if (skipped && !pressed) {
          skipped = false;
          render();
        }
      });
      sheet.addEventListener('focusin', ({ target }) => {
        if (textEdit && !target.closest('#task-sheet-text-block')) finishText();
      });
      sheet.addEventListener('paste', (event) => {
        if (event.target.id !== 'task-sheet-subtask-new') return;
        const lines = event.clipboardData.getData('text').split(/\r?\n/).filter((line) => line.trim());
        if (lines.length < 2) return;
        event.preventDefault();
        addSubtasks(lines);
      });
      sheet.addEventListener('toggle', ({ target, newState }) => {
        if (!target.hasAttribute('popover')) return;
        if (newState === 'open') openMenus.add(target);
        else openMenus.delete(target);
      }, true);
      sheet.addEventListener('dragstart', (event) => {
        const rank = event.target.dataset?.move;
        if (rank === undefined) return;
        dragged = Number(rank);
        event.dataTransfer.setData('text/plain', rank);
      });
      sheet.addEventListener('dragover', onDragover);
      sheet.addEventListener('dragleave', ({ relatedTarget }) => {
        if (!sheet.contains(relatedTarget)) sheet.classList.remove('is-drop');
      });
      sheet.addEventListener('dragend', () => {
        dragged = null;
        clearDropMarks();
      });
      sheet.addEventListener('drop', onDrop, true);
      sheet.addEventListener('pointerdown', () => { pressed = true; });
      ['pointerup', 'pointercancel', 'dragend'].forEach((type) => global.addEventListener(type, releasePointer));
      // Un clic ailleurs dans la page termine l'écriture ; les fenêtres de l'éditeur (image, émoji) sont hors de cette zone.
      byId('main-content').addEventListener('pointerdown', ({ target }) => {
        if (textEdit && !target.closest('#task-sheet-text-block')) finishText();
      });
      document.addEventListener('visibilitychange', () => {
        if (!current || document.visibilityState !== 'hidden') return;
        saveTitle();
        saveText();
      });
      opts.subscribe(({ storeName }) => {
        if (current?.ref && (storeName === 'localState' || storeName === 'globalTasks')) reloadSoon();
      });
    }

    return { bindDom, open, compose, close, escape, appendText, findDraftFile, refreshRgpd, isOpen: () => Boolean(current) };
  }

  global.TaskMDATaskSheet = { createModule };
}(window));
