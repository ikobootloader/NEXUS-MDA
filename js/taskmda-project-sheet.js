/** Fiche de projet : une seule fiche, à côté de la liste, pour créer et modifier. */
(function (global) {
  'use strict';

  const DEADLINE_MODES = [['date', 'Une date'], ['month', 'Un mois'], ['year', 'Une année'], ['period', 'Une période']];
  const PRIORITIES = ['basse', 'normale', 'haute', 'critique'];
  // Informations absentes de la fiche tant qu'elles ne sont pas remplies.
  const INFOS = {
    deadline: ['event', 'Échéance'],
    description: ['notes', 'Description'],
    themes: ['category', 'Thématiques'],
    files: ['attach_file', 'Documents'],
    priority: ['flag', 'Priorité'],
    status: ['pending_actions', 'Statut'],
    internalReference: ['tag', 'Référence interne'],
    phrase: ['key', 'Phrase secrète']
  };
  const FIRST_FIELDS = { deadline: 'deadline-start', themes: 'theme', files: 'files' };
  const NAME_DELAY = 900;
  const TEXT_DELAY = 10000;
  const LOCK_RENEWAL = 5 * 60 * 1000;

  const byId = (name) => document.getElementById(`project-sheet-${name}`);
  const icon = (name) => `<span class="material-symbols-outlined" aria-hidden="true">${name}</span>`;
  const isBlankText = (html) => !String(html || '').replace(/<(?!img|iframe|video)[^>]*>|&nbsp;|\s/g, '');

  function createModule(opts) {
    const { escapeHtml, normalizeSearch } = opts;
    // { projectId, project, state, members, groups, themes, files, phrase, hasKey } ; `projectId` est vide pour un brouillon
    let current = null;
    let turn = 0; // dernière ouverture demandée
    let choices = { people: [], groups: [], themes: [] };
    let deadlineMode = 'date';
    let textEdit = null; // { target, lockId, lockedAt, saved } pendant l'écriture de la description
    let openingText = false;
    let creating = false;
    let opener = null; // reprend le clavier à la fermeture
    let failed = false;
    let pending = 0; // enregistrements en cours
    let shownName = '';
    let typedDate = null;
    let nameTimer = 0;
    let textTimer = 0;
    let reloadTimer = 0;
    let paintTimer = 0;
    let focusNext = '';
    let pressed = false; // bouton de souris enfoncé : redessiner ferait perdre le clic
    let skipped = false; // un bloc attend la fin d'une saisie pour être redessiné
    let queue = Promise.resolve();
    const added = new Set(); // informations ajoutées, encore vides
    const drawn = new Map();

    const isDraft = () => !current.projectId;
    const isShared = () => current.project.sharingMode === 'shared';
    const sameText = (a, b) => normalizeSearch(a) === normalizeSearch(b);

    // --- Enregistrement ------------------------------------------------------------------------------------------------

    /** Enregistre à son tour : deux écritures simultanées se croiseraient. `write` renvoie `{ ok, undo }` ou rien. */
    function enqueue(write, message = '') {
      const target = current;
      pending += 1;
      failed = false;
      paintState();
      queue = queue.then(async () => {
        let result = null;
        try {
          result = await write(target.projectId);
        } catch (error) {
          console.error('[Fiche de projet] enregistrement impossible', error);
          opts.notify('Enregistrement impossible');
        }
        pending -= 1;
        failed = !result?.ok;
        if (result?.ok) {
          if (message && result.undo) opts.offerUndo(message, result);
          await opts.refreshViews(target.projectId);
        }
        if (!pending) await reload();
      });
      return queue;
    }

    /** Un champ change : gardé dans le brouillon, ou enregistré aussitôt pour un projet existant. */
    function save(changes, message, target = current) {
      target.project = { ...target.project, ...changes };
      render();
      if (!target.projectId) return queue;
      return enqueue(() => opts.update(target.projectId, changes), message);
    }

    async function reload() {
      const target = current;
      if (!target?.projectId) return;
      const found = await opts.load(target.projectId);
      if (current !== target || pending) return;
      if (!found) {
        current = null;
        hide();
        opts.notify('Ce projet ne peut plus être modifié');
        return;
      }
      Object.assign(target, found, { phrase: found.hasKey ? found.phrase : target.phrase });
      render();
    }

    function saveName() {
      clearTimeout(nameTimer);
      nameTimer = 0;
      const field = byId('name');
      if (field.value === shownName) return;
      const name = field.value.replace(/\s+/g, ' ').trim();
      if (!name && !isDraft()) {
        showName(current.project.name);
        opts.notify('Le nom du projet est obligatoire');
        render();
        return;
      }
      shownName = field.value;
      if (name !== current.project.name) void save({ name }, 'Nom du projet modifié');
    }

    function showName(name) {
      const field = byId('name');
      if (field.value !== name) field.value = name;
      shownName = field.value;
    }

    // --- Ouverture, fermeture ------------------------------------------------------------------------------------------

    const blank = () => ({
      projectId: '', state: null, members: [], people: [], groups: [], themes: [], files: [], phrase: '', hasKey: false,
      project: { name: '', status: 'en-cours', priority: 'normale', sharingMode: 'private', readAccess: 'private', description: '', internalReference: null, ...toDeadline('date', '') }
    });

    async function compose() {
      turn += 1;
      await leave({ isReplaced: true });
      await begin(blank());
    }

    async function open(projectId) {
      if (current?.projectId === projectId) {
        byId('name').focus();
        return;
      }
      turn += 1;
      const mine = turn;
      const found = await opts.load(projectId);
      if (mine !== turn) return;
      if (!found) {
        opts.notify('Action non autorisée');
        return;
      }
      await leave({ isReplaced: true });
      if (mine === turn) await begin({ ...blank(), projectId, ...found });
    }

    async function begin(next) {
      if (document.activeElement !== document.body && !document.getElementById('project-sheet').contains(document.activeElement)) opener = document.activeElement;
      await opts.closeOthers();
      current = next;
      added.clear();
      drawn.clear();
      failed = false;
      deadlineMode = readDeadline().mode;
      showName(next.project.name || '');
      byId('body').scrollTop = 0;
      document.getElementById('project-sheet').classList.remove('hidden');
      opts.setMenuCompact(true);
      paint();
      byId('name').focus();
      const loaded = await opts.loadChoices();
      if (current !== next) return;
      choices = loaded;
      render();
    }

    /** Termine la saisie en cours ; un brouillon commencé reste récupérable. `isReplaced` : la fiche reste affichée, un autre projet la remplit. */
    async function leave({ isReplaced = false } = {}) {
      const isClosing = !isReplaced && !document.getElementById('project-sheet').classList.contains('hidden');
      if (isClosing) turn += 1; // une ouverture encore en lecture est abandonnée
      if (!current) {
        if (isClosing) hide();
        return;
      }
      const target = current;
      if (document.getElementById('project-sheet').contains(document.activeElement)) document.activeElement.blur();
      saveName();
      finishText();
      current = null;
      if (!isReplaced) hide();
      if (!target.projectId) {
        if (JSON.stringify(target) !== JSON.stringify(blank()) || target.files.length) {
          opts.showUndo('Création abandonnée', { undo: () => leave().then(() => begin(target)) });
        }
        return;
      }
      await queue;
    }

    function hide() {
      document.getElementById('project-sheet').classList.add('hidden');
      opts.setMenuCompact(false);
      if (document.activeElement === document.body) opener?.focus({ preventScroll: true });
    }

    /** Touche Échap : termine d'abord l'écriture de la description, puis ferme la fiche. */
    function escape() {
      if (!current) return;
      if (textEdit) finishText();
      else void leave();
    }

    async function create() {
      if (creating) return;
      const draft = current;
      document.activeElement?.blur();
      saveName();
      finishText();
      if (!draft.project.name) {
        opts.notify('Donnez un nom au projet');
        byId('name').focus();
        return;
      }
      creating = true;
      paintState();
      const created = await opts.create(draft);
      creating = false;
      if (!created) {
        if (current === draft) paintState();
        return;
      }
      if (current === draft) {
        current = null;
        hide();
      }
      await opts.showCreated(created);
    }

    // --- Dessin --------------------------------------------------------------------------------------------------------

    /** Redessine après l'événement en cours, pour laisser le focus arriver dans son nouveau champ. */
    function render(focusName = '') {
      if (focusName) focusNext = focusName;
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
      byId('kind').textContent = isDraft() ? 'Nouveau projet' : 'Modifier le projet';
      byId('foot').classList.toggle('hidden', !isDraft());
      if (document.activeElement !== byId('name') && byId('name').value === shownName) showName(current.project.name || '');
      paintState();
      draw('share', renderShare());
      paintText();
      draw('infos', Object.keys(RENDERERS).filter(isFilled).map((name) => RENDERERS[name]()).join(''));
      draw('more', renderMore());
      fillOptions('people-options', [...choices.people.filter((name) => !isInTeam(name)).map((name) => [name, '']), ...freeGroups().map(({ name }) => [name, 'Groupe'])]);
      fillOptions('theme-options', choices.themes.filter((name) => !current.themes.some((theme) => sameText(theme, name))).map((name) => [name, '']));
      if (focusNext) byId(focusNext)?.focus();
      focusNext = '';
    }

    function fillOptions(name, options) {
      byId(name).innerHTML = options.map(([value, label]) => `<option value="${escapeHtml(value)}">${label}</option>`).join('');
    }

    /** Remplace un bloc s'il a changé, sans effacer une saisie en cours ni perdre le focus. */
    function draw(name, html) {
      if (drawn.get(name) === html) return;
      const block = byId(name);
      const active = block.contains(document.activeElement) ? document.activeElement : null;
      if (active && 'defaultValue' in active && active.type !== 'checkbox' && active.value !== active.defaultValue) {
        skipped = true;
        return;
      }
      drawn.set(name, html);
      block.innerHTML = html;
      block.classList.toggle('hidden', !html);
      if (active?.id) document.getElementById(active.id)?.focus({ preventScroll: true });
    }

    function redrawSkipped() {
      if (!skipped || pressed) return;
      skipped = false;
      render();
    }

    function paintState() {
      if (!current) return;
      let [name, label] = ['check', 'Enregistré'];
      if (isDraft()) [name, label] = creating ? ['sync', 'Création en cours'] : ['edit', 'Pas encore créé'];
      else if (pending) [name, label] = ['sync', 'Enregistrement'];
      else if (nameTimer || textTimer) [name, label] = ['edit', 'Saisie en cours'];
      else if (failed) [name, label] = ['error', 'Non enregistré'];
      byId('create').disabled = creating;
      const state = byId('state');
      if (state.dataset.label === label) return;
      state.dataset.label = label;
      state.innerHTML = `${icon(name)}<span>${label}</span>`;
    }

    const textButton = (label, action) => `<button type="button" class="home-link" data-act="${action}" data-action-utility="excluded">${label}</button>`;
    const options = (list, value) => list.map(([key, label]) => `<option value="${escapeHtml(key)}"${key === value ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('');
    const info = (label, field, content) => `<div class="task-sheet-info"><div class="task-sheet-label">${field ? `<label for="project-sheet-${field}">${label}</label>` : `<span>${label}</span>`}</div>${content}</div>`;

    /** `items` : `[valeur, libellé, retirable, précision]`. */
    function pills(action, items) {
      if (!items.length) return '';
      return `<ul class="sheet-pills">${items.map(([value, label, isRemovable, title = '']) => `<li${title ? ` title="${escapeHtml(title)}"` : ''}><span>${escapeHtml(label)}</span>${isRemovable
        ? `<button type="button" data-act="${action}" data-value="${escapeHtml(value)}" data-action-utility="excluded" aria-label="Retirer ${escapeHtml(label)}" title="Retirer">${icon('close')}</button>` : ''}</li>`).join('')}</ul>`;
    }

    // --- Pour qui ? ----------------------------------------------------------------------------------------------------

    const isInTeam = (name) => (isDraft() ? current.people : current.members.map((member) => member.name)).some((item) => sameText(item, name));
    const freeGroups = () => choices.groups.filter(({ name }) => !current.groups.some((group) => sameText(group.name, name)));

    function renderShare() {
      const choice = (mode, symbol, label) => `<button type="button" id="project-sheet-mode-${mode}" data-act="share" data-value="${mode}" data-action-utility="excluded" aria-pressed="${isShared() === (mode === 'shared')}">${icon(symbol)}${label}</button>`;
      const who = info('Pour qui ?', '', `<div class="project-segment" role="group" aria-label="Pour qui ?">${choice('private', 'lock', 'Moi seulement')}${choice('shared', 'groups', 'Avec des collègues')}</div>`);
      if (!isShared()) return who;
      const people = isDraft()
        ? [['', 'Vous', false], ...current.people.map((name) => [name, name, true])]
        : current.members.map((member) => [member.userId, member.isMe ? 'Vous' : member.name, member.canRemove]);
      const groups = current.groups.map(({ value, name }) => [value, `Groupe ${name}`, isDraft(), isDraft() ? '' : 'Les groupes se gèrent dans l’onglet Équipe du projet']);
      return `${who}
        ${info('Équipe', 'person', `${pills('remove-person', people)}${pills('remove-group', groups)}
          <input id="project-sheet-person" class="project-input" list="project-sheet-people-options" placeholder="Nom d’une personne ou d’un groupe, puis Entrée" autocomplete="off">
          <p class="task-sheet-empty">Chaque personne reçoit une invitation. Les échanges du projet sont chiffrés.</p>`)}
        <label class="sheet-switch"><input type="checkbox" role="switch" id="project-sheet-public" class="settings-switch"${current.project.readAccess === 'public' ? ' checked' : ''}><span>Lisible par toute l’équipe<small>Les autres peuvent lire le projet, sans le modifier.</small></span></label>`;
    }

    function share(sharingMode) {
      if (sharingMode === current.project.sharingMode) return;
      const { projectId, phrase } = current;
      current.project = { ...current.project, sharingMode };
      render(sharingMode === 'shared' ? 'person' : '');
      if (sharingMode === 'shared' && !opts.hasFolder()) opts.notify('Le projet sera partagé dès qu’un dossier partagé sera relié');
      if (projectId) void enqueue(() => opts.share(projectId, sharingMode, phrase), sharingMode === 'shared' ? 'Projet partagé avec l’équipe' : 'Projet réservé à vous seul');
    }

    const findName = (list, name) => list.find((item) => sameText(item.name || item, name));

    function addPerson(text) {
      const name = text.trim();
      if (!name) return;
      byId('person').value = '';
      const group = findName(freeGroups(), name);
      if (isInTeam(name) || (!group && findName(current.groups, name))) {
        opts.notify(`${name} est déjà dans l’équipe`);
        return;
      }
      if (isDraft()) {
        if (group) current.groups = [...current.groups, group];
        else current.people = [...current.people, findName(choices.people, name) || name];
      } else if (group) void enqueue((projectId) => opts.addGroup(projectId, group.value));
      else void enqueue((projectId) => opts.addPerson(projectId, name));
      render('person');
    }

    // --- Informations --------------------------------------------------------------------------------------------------

    const readDeadline = () => opts.readDeadline(current.project, current.project.deadlineAt);

    function toDeadline(mode, start, end) {
      const { dueDate, ...fields } = global.TaskMDAProjectScreen.toDeadline(opts.readDeadline, mode, start, end);
      return { ...fields, deadlineAt: dueDate || null };
    }

    const RENDERERS = {
      deadline() {
        const { mode, date, month, year, start, end, dueDate } = readDeadline();
        const values = mode === deadlineMode ? { date: date || dueDate, month, year, period: start }[mode] : '';
        const type = { date: 'date', period: 'date', month: 'month', year: 'number' }[deadlineMode];
        const field = (name, value, label, attributes = '') => `<input id="project-sheet-deadline-${name}" class="project-input" type="${type}" data-deadline value="${escapeHtml(value || '')}" aria-label="${label}" ${attributes}>`;
        const isPeriod = deadlineMode === 'period';
        return info('Échéance', 'deadline-mode', `<div class="sheet-deadline">
          <select id="project-sheet-deadline-mode" class="project-input">${options(DEADLINE_MODES, deadlineMode)}</select>
          ${field('start', values, isPeriod ? 'Début' : 'Échéance', type === 'number' ? 'min="1900" max="2200" placeholder="2027"' : '')}
          ${isPeriod ? field('end', mode === 'period' ? end : '', 'Fin') : ''}</div>`);
      },
      themes: () => info('Thématiques', 'theme', `${pills('remove-theme', current.themes.map((name) => [name, name, true]))}
        <input id="project-sheet-theme" class="project-input" list="project-sheet-theme-options" placeholder="Choisir ou écrire, puis Entrée" autocomplete="off">`),
      files: () => info('Documents', '', `${isDraft() ? pills('remove-file', current.files.map((file, index) => [index, file.name, true])) : ''}
        ${current.documentCount ? `<p class="task-sheet-empty">${current.documentCount} document${current.documentCount > 1 ? 's' : ''} dans le projet</p>` : ''}
        <div class="task-sheet-links"><label class="home-link task-sheet-file">Joindre des fichiers<input type="file" id="project-sheet-files" class="sr-only" multiple></label>
        ${textButton('Lier un fichier de ce poste', 'link-files')}</div>`),
      priority: () => info('Priorité', 'priority', `<select id="project-sheet-priority" class="project-input" data-field="priority">${options(PRIORITIES.map((key) => [key, opts.getPriorityLabel(key)]), opts.normalizePriority(current.project.priority))}</select>`),
      status: () => info('Statut', 'status', `<select id="project-sheet-status" class="project-input">${options(opts.statuses, current.project.status || 'en-cours')}</select>`),
      internalReference: () => info('Référence interne', 'internalReference', `<input id="project-sheet-internalReference" class="project-input" data-field="internalReference" value="${escapeHtml(current.project.internalReference || '')}" placeholder="PRJ-2027-01">`),
      phrase: () => info('Phrase secrète', 'phrase', `<input id="project-sheet-phrase" class="project-input" value="${escapeHtml(current.phrase)}" autocomplete="off"${current.hasKey ? ' readonly' : ''}>
        <p class="task-sheet-empty">Pour rejoindre le projet sans invitation. ${current.hasKey ? 'Choisie au premier partage, elle ne change plus.' : 'À choisir avant le premier partage : elle ne change plus ensuite.'}</p>`)
    };

    function isFilled(name) {
      if (added.has(name)) return isAllowed(name);
      return {
        deadline: () => Boolean(readDeadline().dueDate),
        description: () => !isBlankText(current.project.description),
        themes: () => current.themes.length > 0,
        files: () => current.files.length > 0 || current.documentCount > 0,
        priority: () => !isDraft(),
        status: () => !isDraft(),
        internalReference: () => Boolean(current.project.internalReference),
        phrase: () => isAllowed('phrase') && Boolean(current.phrase)
      }[name]();
    }

    /** La phrase secrète se choisit avant le premier partage ; ensuite, elle s'affiche seulement si elle existe. */
    const isAllowed = (name) => name !== 'phrase' || (current.hasKey ? isShared() && Boolean(current.phrase) : !isDraft() || isShared());

    function renderMore() {
      const rest = Object.keys(INFOS).filter((name) => isAllowed(name) && !isFilled(name));
      return rest.length ? `<div class="home-block-head"><h2>Ajouter une information</h2></div><div class="sheet-additions">${rest.map((name) => `<button type="button" class="project-chip" data-act="add" data-value="${name}" data-action-utility="excluded">${icon(INFOS[name][0])}<span>${INFOS[name][1]}</span></button>`).join('')}</div>` : '';
    }

    function addInfo(name) {
      added.add(name);
      render(name === 'description' ? '' : FIRST_FIELDS[name] || name);
      if (name === 'description') void startText();
    }

    function saveDeadline() {
      const start = byId('deadline-start').value;
      const end = byId('deadline-end')?.value || '';
      const isTyping = (value) => value && Number(value.slice(0, 4)) < 1900;
      if (isTyping(start) || isTyping(end) || (deadlineMode === 'period' && Boolean(start) !== Boolean(end))) return;
      if (end && end < start) {
        opts.notify('La fin doit suivre le début');
        return;
      }
      const changes = toDeadline(deadlineMode, start, end);
      if (Object.entries(changes).every(([field, value]) => (current.project[field] || null) === (value || null))) return;
      added.add('deadline'); // vidée, l'échéance reste affichée jusqu'à la fermeture
      void save(changes, 'Échéance du projet modifiée');
    }

    function addTheme(text) {
      const theme = text.trim();
      if (!theme) return;
      byId('theme').value = '';
      render('theme');
      if (findName(current.themes, theme)) return;
      const known = findName(choices.themes, theme) || theme;
      current.themes = [...current.themes, known];
      if (!isDraft()) void enqueue((projectId) => opts.setTheme(projectId, known, true), `Thématique ajoutée : ${known}`);
    }

    function addFiles(files) {
      if (!files.length) return;
      if (isDraft()) {
        current.files = [...current.files, ...files];
        render();
      } else void enqueue((projectId) => opts.addFiles(projectId, files), files.length > 1 ? 'Documents ajoutés' : 'Document ajouté');
    }

    // --- Description ---------------------------------------------------------------------------------------------------

    function paintText() {
      const writer = isDraft() ? '' : opts.getWriter(current.state);
      byId('text-block').classList.toggle('hidden', !textEdit && !isFilled('description'));
      byId('text-busy').textContent = writer ? `${writer} modifie ce projet en ce moment.` : '';
      byId('text-busy').classList.toggle('hidden', !writer);
      byId('text').classList.toggle('hidden', Boolean(textEdit));
      byId('editor').classList.toggle('hidden', !textEdit);
      byId('text-edit').classList.toggle('hidden', Boolean(writer));
      byId('text-edit').textContent = textEdit ? 'Terminer' : 'Modifier';
      if (textEdit) return;
      const { description } = current.project;
      if (drawn.get('text') === description) return;
      drawn.set('text', description);
      const isBlank = isBlankText(description);
      byId('text').classList.toggle('is-blank', isBlank);
      if (isBlank) byId('text').textContent = 'Ajouter une description';
      else byId('text').innerHTML = opts.sanitizeText(description);
    }

    /** Dans un projet partagé, le projet se réserve le temps d'écrire sa description. */
    async function startText() {
      if (textEdit || openingText) return;
      const target = current;
      openingText = true;
      const lock = target.projectId && isShared() ? await opts.lock(target.projectId) : { ok: true, lockId: '' };
      openingText = false;
      if (current !== target) {
        if (lock.lockId) void opts.unlock(target.projectId, lock.lockId);
        return;
      }
      if (!lock.ok) {
        await reload();
        return;
      }
      opts.editor.write(target.project.description || '');
      textEdit = { target, lockId: lock.lockId, lockedAt: Date.now(), saved: opts.editor.read() };
      paint();
      opts.editor.focus();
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
      const { target, lockId, saved } = textEdit;
      const html = opts.editor.read();
      if (html === saved) {
        render();
        return;
      }
      textEdit.saved = html;
      added.add('description');
      void save({ description: isBlankText(html) ? '' : html }, 'Description du projet modifiée', target);
      if (lockId && Date.now() - textEdit.lockedAt > LOCK_RENEWAL) {
        textEdit.lockedAt = Date.now();
        void opts.lock(target.projectId, lockId);
      }
    }

    function finishText() {
      if (!textEdit) return;
      saveText();
      const { target, lockId } = textEdit;
      textEdit = null;
      if (lockId) queue = queue.then(() => opts.unlock(target.projectId, lockId)).catch((error) => console.error('[Fiche de projet] réservation non levée', error));
      render();
    }

    // --- Événements ----------------------------------------------------------------------------------------------------

    const ACTIONS = {
      close: () => void leave(),
      create: () => void create(),
      share,
      add: addInfo,
      'edit-text': () => (textEdit ? finishText() : void startText()),
      'remove-person'(value) {
        if (isDraft()) {
          current.people = current.people.filter((name) => name !== value);
          render('person');
        } else void enqueue((projectId) => opts.removePerson(projectId, value));
      },
      'remove-group'(value) {
        current.groups = current.groups.filter((group) => group.value !== value);
        render('person');
      },
      'remove-theme'(theme) {
        added.add('themes');
        current.themes = current.themes.filter((item) => item !== theme);
        render('theme');
        if (!isDraft()) void enqueue((projectId) => opts.setTheme(projectId, theme, false), `Thématique retirée : ${theme}`);
      },
      'remove-file'(index) {
        added.add('files');
        current.files = current.files.filter((_, rank) => rank !== Number(index));
        render('files');
      },
      'link-files': async () => {
        const target = current;
        const files = await opts.pickLinkedFiles(target.projectId);
        if (current === target) addFiles(files);
      }
    };

    function commit(field) {
      const name = field.id.replace('project-sheet-', '');
      if (name === 'name') saveName();
      else if (name === 'person') {
        if (findName(choices.people, field.value) || findName(freeGroups(), field.value)) addPerson(field.value);
      } else if (name === 'theme') addTheme(field.value);
      else if (name === 'public') void save({ readAccess: field.checked ? 'public' : 'private' }, field.checked ? 'Projet lisible par toute l’équipe' : 'Projet réservé à ses membres');
      else if (name === 'status') {
        current.project = { ...current.project, status: field.value };
        if (!isDraft()) void enqueue((projectId) => opts.setStatus(projectId, field.value));
      } else if (name === 'phrase') current.phrase = field.value.trim();
      else if (name === 'files') {
        const files = Array.from(field.files);
        field.value = '';
        if (opts.canStoreFiles()) addFiles(files);
      } else if (name === 'deadline-mode') {
        deadlineMode = field.value;
        added.add('deadline');
        render('deadline-start');
      } else if ('deadline' in field.dataset) saveDeadline();
      else if (field.dataset.field) {
        const value = field.value.trim() || null;
        added.add(field.dataset.field);
        if (value !== (current.project[field.dataset.field] || null)) void save({ [field.dataset.field]: value }, `${INFOS[field.dataset.field][1]} du projet modifiée`);
      }
    }

    function onKeydown(event) {
      const { target, key } = event;
      const { id } = target;
      if (['date', 'month', 'number'].includes(target.type)) {
        // Une date tapée au clavier change à chaque chiffre : elle est enregistrée une fois complète.
        if (key === 'Enter') {
          typedDate = null;
          commit(target);
        } else if (key !== 'Tab' && key !== 'Escape') typedDate = target;
        return;
      }
      if (key !== 'Enter' || !['project-sheet-name', 'project-sheet-person', 'project-sheet-theme'].includes(id)) return;
      event.preventDefault();
      if (id === 'project-sheet-person') addPerson(target.value);
      else if (id === 'project-sheet-theme') addTheme(target.value);
      else if (isDraft()) void create();
      else target.blur();
    }

    function bindDom() {
      const sheet = document.getElementById('project-sheet');
      sheet.addEventListener('click', (event) => {
        const button = event.target.closest('[data-act]');
        if (button) ACTIONS[button.dataset.act](button.dataset.value);
        else if (event.target.closest('#project-sheet-text') && !event.target.closest('a') && !String(global.getSelection())) void startText();
      });
      sheet.addEventListener('change', ({ target }) => {
        if (target !== typedDate) commit(target);
      });
      sheet.addEventListener('input', ({ target, inputType }) => {
        const isChosen = !inputType || inputType === 'insertReplacementText'; // choisi dans la liste proposée
        if (target.id === 'project-sheet-name') {
          clearTimeout(nameTimer);
          nameTimer = setTimeout(saveName, NAME_DELAY);
          paintState();
        } else if (target.id === 'project-sheet-person' && isChosen && (findName(choices.people, target.value) || findName(freeGroups(), target.value))) addPerson(target.value);
        else if (target.id === 'project-sheet-theme' && isChosen && findName(choices.themes, target.value)) addTheme(target.value);
        else if (target.closest('#project-sheet-editor')) noteTextInput();
      });
      sheet.addEventListener('keydown', onKeydown);
      sheet.addEventListener('focusout', ({ target }) => {
        if (target === typedDate) {
          typedDate = null;
          commit(target);
        }
        redrawSkipped();
      });
      sheet.addEventListener('focusin', ({ target }) => {
        if (textEdit && !target.closest('#project-sheet-text-block')) finishText();
      });
      const holdsFiles = (event) => Array.from(event.dataTransfer?.types || []).includes('Files');
      sheet.addEventListener('dragover', (event) => {
        if (!holdsFiles(event) || event.target.closest('#project-sheet-editor')) return;
        event.preventDefault();
        sheet.classList.add('is-drop');
      });
      sheet.addEventListener('dragleave', ({ relatedTarget }) => {
        if (!sheet.contains(relatedTarget)) sheet.classList.remove('is-drop');
      });
      sheet.addEventListener('drop', (event) => {
        sheet.classList.remove('is-drop');
        const files = Array.from(event.dataTransfer?.files || []);
        if (!files.length || event.target.closest('#project-sheet-editor')) return;
        event.preventDefault();
        if (opts.canStoreFiles()) addFiles(files);
      });
      sheet.addEventListener('pointerdown', () => { pressed = true; });
      ['pointerup', 'pointercancel'].forEach((type) => global.addEventListener(type, () => {
        // Le clic est envoyé juste après le relâchement.
        if (pressed) setTimeout(() => { pressed = false; redrawSkipped(); }, 0);
      }));
      // Un clic ailleurs dans la page termine l'écriture ; les fenêtres de l'éditeur (image, émoji) sont hors de cette zone.
      document.getElementById('main-content').addEventListener('pointerdown', ({ target }) => {
        if (textEdit && !target.closest('#project-sheet-text-block')) finishText();
      });
      document.addEventListener('visibilitychange', () => {
        if (!current || document.visibilityState !== 'hidden') return;
        saveName();
        saveText();
      });
      opts.subscribe(({ storeName }) => {
        if (!current?.projectId || storeName !== 'localState') return;
        clearTimeout(reloadTimer);
        reloadTimer = setTimeout(() => void reload(), 120);
      });
    }

    return { bindDom, compose, open, close: leave, escape };
  }

  global.TaskMDAProjectSheet = { createModule };
}(window));
