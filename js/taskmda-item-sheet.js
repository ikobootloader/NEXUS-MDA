/** Fiche commune à un événement, un document et une note : lire et modifier au même endroit, à côté de la liste. Un fichier seul s'y lit aussi. */
(function (global) {
  'use strict';

  const TITLES = {
    event: ['Événement', 'Nouvel événement', 'Titre de l’événement'],
    document: ['Document', '', 'Nom du document'],
    note: ['Note', 'Nouvelle note', 'Titre de la note'],
    file: ['Fichier', '', 'Nom du fichier']
  };
  // Informations absentes de la fiche tant qu'elles ne sont pas remplies.
  const INFOS = {
    hours: ['schedule', 'Horaire'],
    end: ['date_range', 'Plusieurs jours'],
    theme: ['category', 'Thématique'],
    remarks: ['notes', 'Précisions'],
    tags: ['sell', 'Étiquettes'],
    tasks: ['task_alt', 'Tâche liée'],
    files: ['attach_file', 'Documents']
  };
  const FIRST_FIELDS = { hours: 'from', tags: 'tag', tasks: 'task' };
  const NAME_DELAY = 900;
  // Ce que d'autres reçoivent est envoyé moins souvent : chaque enregistrement écrit dans le dossier partagé.
  const TEXT_DELAY = { alone: 1200, shared: 10000 };
  const DAY = 86400000;

  const byId = (name) => document.getElementById(`item-sheet-${name}`);
  const { icon, optionsHtml } = global.TaskMDAWorkflowScreen;
  const { bindFields, isBlankText } = global.TaskMDAUI;
  const { IMPORTANCE_LEVELS } = global.TaskMDACoreUtils;
  const describeCalendar = (item) => global.TaskMDAFeed.describeCalendar(item);

  function createModule(opts) {
    const { escapeHtml, normalizeSearch } = opts;
    // { kind, target, record, canEdit, projectId, projectName, projects, tasks, files, back } ; sans `target`, l'élément n'existe pas encore
    let current = null;
    let turn = 0; // dernière ouverture demandée
    let choices = { themes: [], tags: [] };
    let opener = null; // reprend le clavier à la fermeture
    let failed = false;
    let pending = 0; // enregistrements en cours
    let shownName = '';
    let textSession = null; // texte de la note ouverte, suivi par `TaskMDATextMerge`
    let content = null; // contenu d'un document en cours de modification : `{ editor, doc, isChanged }`
    let passage = null; // dernier passage choisi dans la note : `{ text, html }`
    let nameTimer = 0;
    let textTimer = 0;
    let reloadTimer = 0;
    let focusNext = '';
    let paintTimer = 0;
    let queue = Promise.resolve();
    let menuActions = [];
    const added = new Set(); // informations ajoutées, encore vides
    const draw = global.TaskMDAUI.createDrawer(byId);

    const isNew = () => !current.target;
    const isNote = () => current.kind === 'note';
    const isPersonal = () => !current.projectId && opts.isPersonal(current.kind, current.record);
    const isFile = () => ['document', 'file'].includes(current.kind);
    const nameField = () => (isFile() ? 'name' : 'title');
    const findName = (list, name) => list.find((item) => normalizeSearch(item) === normalizeSearch(name));
    const readThemes = () => opts.readThemes(current.record.theme, current.projectName);

    // --- Enregistrement ------------------------------------------------------------------------------------------------

    /** Enregistre à son tour : deux écritures simultanées se croiseraient. `write(target)` renvoie `{ ok, undo, target }`. */
    function enqueue(write, message = '') {
      const sheet = current;
      pending += 1;
      failed = false;
      paintState();
      queue = queue.then(async () => {
        let result = null;
        try {
          result = await write(sheet.target);
        } catch (error) {
          console.error('[Fiche] enregistrement impossible', error);
          opts.notify('Enregistrement impossible');
        }
        pending -= 1;
        failed = !result?.ok;
        if (result?.ok) {
          if (result.target) sheet.target = result.target; // créé, ou rangé ailleurs
          if (message && result.undo) opts.offerUndo(message, { ...result, undo: () => undoOn(sheet, result) }, sheet.kind);
          await opts.refresh(sheet.kind, sheet.target);
        }
        if (!pending) await reload();
      });
      return queue;
    }

    /** Un document sorti d'un projet, puis remis, change d'identité : la fiche le suit. */
    async function undoOn(sheet, result) {
      pending += 1;
      const undone = await result.undo();
      pending -= 1;
      if (undone.ok && undone.target) sheet.target = undone.target;
      if (current === sheet) await reload();
      return undone;
    }

    /** Un champ change : gardé dans le brouillon d'un événement, ou enregistré aussitôt. Une note existe dès ses premiers mots. */
    function save(changes, message = '', sheet = current) {
      sheet.record = { ...sheet.record, ...changes };
      render();
      if (sheet.kind === 'event' && !sheet.target) return queue;
      return enqueue((target) => {
        if (target) return opts.update(sheet.kind, target, changes, sheet);
        const isEmpty = !sheet.record.title && isBlankText(sheet.record.contentHtml) && !changes.files;
        return isEmpty ? { ok: true } : opts.create(sheet.kind, sheet.record, { projectId: sheet.projectId });
      }, message);
    }

    const shownNumber = ({ versions = [] }) => versions.find(({ isCurrent }) => isCurrent)?.number;

    async function reload() {
      const sheet = current;
      if (!sheet?.target) return;
      const found = await opts.load(sheet.kind, sheet.target, sheet.isFresh);
      if (current !== sheet || pending) return;
      if (!found) {
        current = null;
        hide();
        opts.notify('Cet élément n’existe plus');
        return;
      }
      const shownVersion = shownNumber(sheet);
      Object.assign(sheet, found);
      if (sheet.kind === 'document' && !content && shownNumber(sheet) !== shownVersion) showPreview();
      if (isNote()) showStoredText();
      render();
    }

    /** Texte enregistré par un collègue. Pendant une saisie, il est réuni au prochain enregistrement. */
    function showStoredText() {
      const html = opts.readNoteHtml(current.record);
      if (!current.canEdit) draw('text', opts.sanitizeText(html) || '<p>Cette note est vide.</p>');
      else if (textTimer) textSession.notice(html);
      else saveText();
    }

    function saveName() {
      clearTimeout(nameTimer);
      nameTimer = 0;
      const field = byId('name');
      if (field.value === shownName) return;
      const name = field.value.replace(/\s+/g, ' ').trim();
      if (!name && !isNew() && !isNote()) {
        showName(current.record[nameField()]);
        opts.notify('Le nom ne peut pas être vide');
        return;
      }
      shownName = field.value;
      if (name !== (current.record[nameField()] || '')) void save({ [nameField()]: name }, isNew() || isNote() ? '' : 'Nom modifié');
    }

    function showName(name = '') {
      byId('name').value = name;
      shownName = byId('name').value;
    }

    function noteTextInput() {
      clearTimeout(textTimer);
      textTimer = setTimeout(saveText, isPersonal() ? TEXT_DELAY.alone : TEXT_DELAY.shared);
      paintState();
    }

    function saveText() {
      clearTimeout(textTimer);
      textTimer = 0;
      if (!current || !isNote() || !current.canEdit) return;
      if (textSession.receive(opts.readNoteHtml(current.record)) === 'merged') opts.notify('Un collègue a modifié cette note en même temps : vos deux textes sont réunis');
      clearTimeout(textTimer); // écrire dans l'éditeur compte comme une saisie
      textTimer = 0;
      const contentHtml = textSession.take((html) => (isBlankText(html) ? '' : html));
      if (contentHtml === null) {
        paintState();
        return;
      }
      void save({ contentHtml, content: opts.toPlainText(contentHtml) });
    }

    // --- Ouverture, fermeture ------------------------------------------------------------------------------------------

    /** Nouvel élément : un événement attend « Créer », une note s'enregistre d'elle-même. `place` : `{ projectId, projectName, tasks }` dans un projet. */
    async function compose(kind, record = {}, place = {}) {
      turn += 1;
      await leave({ isReplaced: true });
      await begin({ kind, target: null, isFresh: true, canEdit: true, projectId: null, projectName: '', projects: [], tasks: [], files: [], ...place, record: { ...opts.blank(kind), ...record } });
    }

    /** `back()` : rouvre la fiche d'où l'on vient. */
    async function open(kind, target, back = null) {
      const isShown = current?.kind === kind && JSON.stringify(current.target) === JSON.stringify(target);
      if (isShown && kind !== 'file') return;
      if (isShown) await leave({ isReplaced: true }); // le même fichier est relu une fois ses changements enregistrés
      turn += 1;
      const mine = turn;
      const found = await opts.load(kind, target);
      if (mine !== turn) return;
      if (!found) {
        opts.notify(kind === 'note' ? 'Note introuvable' : kind === 'event' ? 'Événement introuvable' : 'Document introuvable');
        return;
      }
      await leave({ isReplaced: true });
      if (mine === turn) await begin({ kind, target, back, ...found });
    }

    async function begin(sheet) {
      const root = document.getElementById('item-sheet');
      if (document.activeElement !== document.body && !root.contains(document.activeElement)) opener = document.activeElement;
      await opts.closeOthers();
      current = sheet;
      added.clear();
      draw.drawn.clear();
      failed = false;
      passage = null;
      const placeholder = TITLES[sheet.kind][2];
      const name = byId('name');
      name.placeholder = placeholder;
      name.setAttribute('aria-label', placeholder);
      name.readOnly = !sheet.canEdit;
      showName(sheet.record[nameField()]);
      byId('body').scrollTop = 0;
      root.classList.remove('hidden', 'is-large', 'has-large-text');
      byId('back').classList.toggle('hidden', !sheet.back);
      byId('large').classList.toggle('hidden', sheet.kind === 'event');
      byId('large').setAttribute('aria-pressed', 'false');
      byId('preview-block').classList.toggle('hidden', !isFile());
      byId('text-block').classList.toggle('hidden', !isNote());
      byId('editor').classList.toggle('hidden', !sheet.canEdit);
      byId('text').classList.toggle('hidden', sheet.canEdit);
      opts.setMenuCompact(true);
      if (isNote()) {
        const html = opts.readNoteHtml(sheet.record);
        if (sheet.canEdit) {
          textSession = global.TaskMDATextMerge.createSession(opts.editor, html);
          opts.editor.watch(noteTextInput);
          clearTimeout(textTimer);
          textTimer = 0;
        } else draw('text', opts.sanitizeText(html) || '<p>Cette note est vide.</p>');
      }
      paint();
      if (isNew()) name.focus();
      else byId('close').focus({ preventScroll: true });
      if (isFile()) showPreview();
      else byId('preview').replaceChildren(); // libère le fichier de la fiche précédente
      const loaded = await opts.loadChoices(sheet.kind);
      if (current !== sheet) return;
      choices = loaded;
      render();
    }

    function showPreview() {
      const sheet = current;
      const element = document.createElement('div'); // propre à cette fiche : un aperçu lent ne s'affiche pas dans la suivante
      element.innerHTML = '<p class="task-sheet-empty">Chargement de l’aperçu</p>';
      byId('preview').replaceChildren(element); // affiché avant d'être rempli : un PDF s'ajuste à sa largeur
      byId('preview').classList.add('is-folded');
      paintFold();
      void opts.renderPreview(element, sheet).catch((error) => {
        console.error('[Fiche] aperçu impossible', error);
        element.innerHTML = '<p class="task-sheet-empty">Aperçu indisponible</p>';
      });
      new ResizeObserver(paintFold).observe(element);
    }

    /** Un aperçu plus haut que son cadre est coupé, avec « Tout afficher » : seule la fiche défile. */
    function paintFold() {
      const preview = byId('preview');
      const isFolded = preview.classList.contains('is-folded');
      const isCut = isFolded && preview.scrollHeight > preview.clientHeight;
      const isLarge = document.getElementById('item-sheet').classList.contains('is-large');
      preview.classList.toggle('is-cut', isCut);
      byId('preview-fold').textContent = isFolded ? 'Tout afficher' : 'Réduire l’aperçu';
      byId('preview-fold').classList.toggle('hidden', Boolean(content) || isLarge || (isFolded && !isCut));
    }

    // --- Contenu d'un document -----------------------------------------------------------------------------------------

    /** `draft` : contenu modifié puis abandonné, repris avec « Annuler ». */
    async function editContent(draft = null) {
      const sheet = current;
      const doc = draft || await opts.readDocument(sheet);
      if (current !== sheet) return;
      if (doc.problem) {
        opts.notify(doc.problem);
        return;
      }
      const host = document.createElement('div');
      byId('preview').replaceChildren(host);
      byId('preview').classList.remove('is-folded');
      setLarge(true);
      try {
        const editor = await opts.openContent(host, doc, () => {
          content.isChanged = true;
          paintState();
        });
        if (current !== sheet) {
          editor.close();
          return;
        }
        content = { editor, doc, isChanged: Boolean(draft) };
      } catch (error) {
        console.error('[Fiche] contenu illisible', error);
        opts.notify('Ce fichier ne peut pas être modifié ici');
        showPreview();
      }
      paint();
    }

    function closeContent() {
      content.editor.close();
      content = null;
    }

    async function saveContent() {
      const value = content.editor.read();
      if (!value) {
        opts.notify('Choisissez d’abord le nouveau fichier');
        return false;
      }
      let isSaved = false;
      await enqueue(async (target) => {
        const saved = await opts.saveContent(target, value);
        isSaved = saved.ok;
        return saved;
      });
      if (!isSaved || !content) return isSaved;
      closeContent();
      showPreview();
      paint();
      opts.notify('Contenu enregistré');
      return true;
    }

    /** Quitte la modification du contenu ; ce qui n'est pas enregistré reste récupérable. */
    function dropContent() {
      const { target } = current;
      const { doc, editor, isChanged } = content;
      const value = isChanged && editor.read();
      closeContent();
      if (value?.dataUrl) {
        const draft = { target, doc: { ...doc, data: value.dataUrl, size: value.size } };
        opts.showUndo('Changements non enregistrés', { undo: () => resumeContent(draft), typed: { kind: 'content', draft } });
      }
    }

    async function resumeContent({ target, doc }) {
      await open('document', target);
      await editContent(doc);
    }

    /** Termine la saisie en cours ; un événement commencé reste récupérable. `isReplaced` : la fiche reste affichée, un autre élément la remplit. `isAway` : personne pour répondre, rien n'est demandé. */
    async function leave({ isReplaced = false, isAway = false } = {}) {
      const isClosing = !isReplaced && !document.getElementById('item-sheet').classList.contains('hidden');
      if (isClosing) turn += 1; // une ouverture encore en lecture est abandonnée
      if (!current) {
        if (isClosing) hide();
        return;
      }
      if (content?.isChanged && !isAway && await opts.askConfirm(`Enregistrer vos changements dans « ${current.record.name} » ?`, { confirmLabel: 'Enregistrer', cancelLabel: 'Ne pas enregistrer' })) await saveContent();
      if (!current) return;
      if (content) dropContent();
      const sheet = current;
      if (document.getElementById('item-sheet').contains(document.activeElement)) document.activeElement.blur();
      saveName();
      saveText();
      current = null;
      if (!isReplaced) hide();
      if (sheet.kind === 'event' && !sheet.target) {
        if (sheet.record.title) opts.showUndo('Création abandonnée', { undo: () => resume(sheet), typed: { kind: 'item', draft: sheet } });
        return;
      }
      await queue;
    }

    /** Rouvre une création abandonnée. */
    const resume = (sheet) => leave().then(() => begin(sheet));

    function hide() {
      if (content) closeContent();
      document.getElementById('item-sheet').classList.add('hidden');
      byId('preview').replaceChildren(); // libère le fichier affiché
      opts.setMenuCompact(false);
      if (document.activeElement === document.body) opener?.focus({ preventScroll: true });
    }

    async function create() {
      if (pending) return;
      const sheet = current;
      saveName();
      if (!sheet.record.title) {
        opts.notify('Donnez un titre à l’événement');
        byId('name').focus();
        return;
      }
      pending += 1;
      const created = await opts.create('event', sheet.record);
      pending -= 1;
      if (!created.ok) return;
      if (current === sheet) {
        current = null;
        hide();
      }
      opts.offerUndo('Événement créé', created, 'event');
      await opts.refresh('event', created.target);
      if (!current) await sheet.back?.();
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
      const [title, newTitle] = TITLES[current.kind];
      byId('kind').textContent = isNew() ? newTitle : `${title}${current.canEdit || current.kind === 'file' ? '' : ', en lecture seule'}`;
      byId('foot').classList.toggle('hidden', !(isNew() && current.kind === 'event'));
      byId('menu-button').classList.toggle('hidden', isNew() || current.kind === 'file');
      if (document.activeElement !== byId('name') && byId('name').value === shownName) showName(current.record[nameField()]);
      paintState();
      draw('notice', renderNotice());
      draw('preview-tools', isFile() ? renderPreviewTools() : '');
      draw('infos', FIELDS[current.kind].map((field) => (field in INFOS && !isFilled(field) ? '' : RENDERERS[field]())).join(''));
      draw('more', renderMore());
      fillOptions('theme-options', choices.themes.filter((theme) => !readThemes().includes(theme)));
      fillOptions('tag-options', choices.tags.filter((tag) => !(current.record.tags || []).includes(tag)));
      if (focusNext) byId(focusNext)?.focus();
      focusNext = '';
    }

    const fillOptions = (name, values) => { byId(name).innerHTML = values.map((value) => `<option value="${escapeHtml(value)}"></option>`).join(''); };

    function paintState() {
      if (!current) return;
      let state = ['check', 'Enregistré'];
      if (!current.canEdit) state = ['lock', 'Lecture seule'];
      else if (pending) state = ['sync', 'Enregistrement'];
      else if (content?.isChanged) state = ['edit', 'Pas encore enregistré'];
      else if (nameTimer || textTimer) state = ['edit', 'Saisie en cours'];
      else if (failed) state = ['error', 'Non enregistré'];
      else if (isNew()) state = ['edit', isNote() ? 'Enregistrée dès le premier mot' : 'Pas encore créé'];
      global.TaskMDAUI.showState(byId('state'), state);
    }

    const off = () => (current.canEdit ? '' : ' disabled');
    const textButton = (label, action, value = '') => `<button type="button" class="home-link" data-act="${action}" data-value="${escapeHtml(value)}">${label}</button>`;
    const info = (label, field, content) => `<div class="task-sheet-info"><div class="task-sheet-label">${field ? `<label for="item-sheet-${field}">${label}</label>` : `<span>${label}</span>`}</div>${content}</div>`;
    const input = (type, field, value, label = '') => `<input type="${type}" id="item-sheet-${field}" class="project-input" value="${escapeHtml(value || '')}"${label ? ` aria-label="${label}"` : ''}${off()}>`;

    /** `items` : `[valeur, libellé]` ; `openAction` rend le libellé cliquable. */
    function pills(action, items, openAction = '') {
      if (!items.length) return '';
      return `<ul class="sheet-pills">${items.map(([value, label]) => `<li>${openAction ? `<button type="button" class="sheet-pill-open" data-act="${openAction}" data-value="${escapeHtml(value)}">${escapeHtml(label)}</button>` : `<span>${escapeHtml(label)}</span>`}${current.canEdit
        ? `<button type="button" data-act="${action}" data-value="${escapeHtml(value)}" aria-label="Retirer ${escapeHtml(label)}" title="Retirer">${icon('close')}</button>` : ''}</li>`).join('')}</ul>`;
    }

    function renderNotice() {
      const { twin } = current;
      return twin ? `<p>Une autre note s’appelle « ${escapeHtml(twin.title)} ».</p>${textButton('L’ouvrir', 'open-twin')}${textButton('Réunir les deux', 'merge-twin')}` : '';
    }

    function renderPreviewTools() {
      if (content) return `<button type="button" class="btn-primary project-main-btn" data-act="save-content">Enregistrer</button>${textButton('Revenir à l’aperçu', 'cancel-content')}`;
      return `<button type="button" class="btn-primary project-main-btn" data-act="download">Télécharger</button>
        ${current.canEditContent ? textButton('Modifier le contenu', 'edit-content') : ''}<p class="task-sheet-empty">${escapeHtml(current.summary)}</p>`;
    }

    const FIELDS = {
      event: ['start', 'end', 'hours', 'share', 'theme', 'remarks', 'source'],
      document: ['versions', 'project', 'tasks', 'share', 'theme', 'remarks'],
      note: ['importance', 'calendar', 'share', 'feed', 'theme', 'tags', 'tasks', 'files'],
      file: []
    };
    function renderVersion({ id, number, note, isCurrent, details }) {
      const text = `<strong>Version ${number}</strong>${isCurrent ? '<span class="flow-tag is-good">Actuelle</span>' : ''}<small>${escapeHtml(details)}</small>${note ? `<span class="version-note">${escapeHtml(note)}</span>` : ''}`;
      if (isCurrent) return `<li><div>${text}</div></li>`;
      const action = (name, symbol, label) => `<button type="button" class="project-icon-btn" data-act="${name}" data-value="${escapeHtml(id)}" aria-label="${label} la version ${number}" title="${label}">${icon(symbol)}</button>`;
      return `<li><button type="button" class="version-open" data-act="open-version" data-value="${escapeHtml(id)}">${text}</button>${current.canVersion ? `${action('restore-version', 'history', 'Rétablir')}${action('erase-version', 'delete', 'Effacer')}` : ''}</li>`;
    }

    const RENDERERS = {
      versions: () => {
        const { versions, canVersion } = current;
        if (!canVersion && versions.length < 2) return '';
        return info('Versions', '', `${versions.length > 1 ? `<ol class="version-list">${versions.map(renderVersion).join('')}</ol>` : ''}
          ${canVersion ? `<label class="home-link task-sheet-file version-add">${icon('upload_file')}Déposer une nouvelle version<input type="file" id="item-sheet-version" class="sr-only"></label>` : ''}`);
      },
      importance: () => info('Importance', 'importance', `<select id="item-sheet-importance" class="project-input"${off()}>${optionsHtml(IMPORTANCE_LEVELS, current.record.importance || 'normal')}</select>`),
      start: () => info('Date', 'start', input('date', 'start', opts.readEventDates(current.record).start)),
      end: () => info('Dernier jour', 'end', input('date', 'end', opts.readEventDates(current.record).end)),
      hours: () => info('Horaire', 'from', `<div class="sheet-deadline">${input('time', 'from', current.record.startTime, 'De')}${input('time', 'to', current.record.endTime, 'À')}</div>`),
      project: () => (current.isAttachment
        ? info('Joint à la tâche', '', `<div class="task-sheet-links">${textButton(escapeHtml(current.tasks[0]?.[1] || 'Tâche'), 'open-task')}</div>`)
        : info('Rangé dans', 'project', `<select id="item-sheet-project" class="project-input"${off()}>${optionsHtml([['', 'Hors projet'], ...current.projects], current.projectId || '')}</select>`)),
      share: () => {
        if (current.projectId) return `<p class="task-sheet-empty">${icon('folder')} Visible par les membres du projet « ${escapeHtml(current.projectName)} ».</p>`;
        const choice = (mode, symbol, label) => `<button type="button" id="item-sheet-share-${mode}" data-act="share" data-value="${mode}" aria-pressed="${isPersonal() === (mode === 'me')}"${off()}>${icon(symbol)}${label}</button>`;
        const missing = isPersonal() ? '' : opts.getSharingIssue();
        return info('Pour qui ?', '', `<div class="project-segment" role="group" aria-label="Pour qui ?">${choice('me', 'lock', 'Moi seulement')}${choice('team', 'groups', 'Toute l’équipe')}</div>
          ${missing ? `<p class="task-sheet-empty" role="status">${missing}</p>` : ''}`);
      },
      feed: () => (current.projectId || !isPersonal() ? `<label class="sheet-switch"><input type="checkbox" role="switch" id="item-sheet-feed" class="settings-switch"${current.record.shareToGlobalFeed ? ' checked' : ''}${off()}><span>Publier dans le fil d’info<small>La note y apparaît, avec un lien pour l’ouvrir.</small></span></label>` : ''),
      theme: () => {
        const themes = readThemes();
        return info('Thématique', current.canEdit && !current.isAttachment ? 'theme' : '', `${themes.length ? (current.isAttachment ? `<p>${escapeHtml(themes.join(', '))}</p>` : pills('remove-theme', [[themes.join(', '), themes.join(', ')]])) : ''}
          ${current.canEdit && !current.isAttachment ? '<input id="item-sheet-theme" class="project-input" list="item-sheet-theme-options" placeholder="Choisir ou écrire, puis Entrée" autocomplete="off">' : ''}`);
      },
      remarks: () => (current.isAttachment ? '' : info(current.kind === 'event' ? 'Précisions' : 'Remarques', 'remarks', `<textarea id="item-sheet-remarks" class="project-input" rows="3"${off()}>${escapeHtml(current.record.notes || '')}</textarea>`)),
      source: () => {
        const { sourcePostId, sourcePostTitle = '', sourceNote } = current.record;
        return sourcePostId ? info(sourceNote ? 'Tiré de la note' : 'Tiré du Fil d’info', '', isNew() || !current.hasSource ? `<p>${escapeHtml(sourcePostTitle)}</p>` : `<div class="task-sheet-links">${textButton(escapeHtml(sourcePostTitle), 'open-source')}</div>`) : '';
      },
      calendar: () => {
        const found = describeCalendar(current);
        return found ? `<div class="feed-links"><button type="button" id="item-sheet-calendar" class="feed-link" data-act="calendar">${icon(found[0])}${escapeHtml(found[1])}</button></div>` : '';
      },
      tags: () => info('Étiquettes', current.canEdit ? 'tag' : '', `${pills('remove-tag', (current.record.tags || []).map((tag) => [tag, tag]))}
        ${current.canEdit ? '<input id="item-sheet-tag" class="project-input" list="item-sheet-tag-options" placeholder="Choisir ou écrire, puis Entrée" autocomplete="off">' : ''}`),
      tasks: () => {
        if (!current.projectId || current.isAttachment) return '';
        const linked = current.record.linkedTaskIds || [];
        const free = current.tasks.filter(([id]) => !linked.includes(id));
        return info('Tâches liées', current.canEdit ? 'task' : '', `${pills('remove-task', current.tasks.filter(([id]) => linked.includes(id)), 'open-task')}
          ${current.canEdit ? `<select id="item-sheet-task" class="project-input"><option value="">Lier une tâche</option>${optionsHtml(free)}</select>` : ''}`);
      },
      files: () => info('Documents', '', `${global.TaskMDALibrary.fileRows(current.files.map((file) => {
        const value = `data-value="${escapeHtml(file.id)}"`;
        return { file, open: `data-act="open-file" ${value}`, remove: current.canEdit && `data-act="remove-file" ${value}` };
      }))}
        ${current.canEdit ? global.TaskMDALibrary.fileActions('item-sheet-files', { link: 'data-act="link-files"', pick: 'data-act="link-document"', documents: current.freeDocuments }) : ''}`)
    };

    function isFilled(name) {
      const { record, kind } = current;
      if (added.has(name)) return true;
      return {
        hours: () => Boolean(record.startTime || record.endTime),
        end: () => opts.readEventDates(record).end !== opts.readEventDates(record).start,
        theme: () => kind === 'document' || readThemes().length > 0,
        remarks: () => kind === 'document' || Boolean(record.notes),
        tags: () => (record.tags || []).length > 0,
        tasks: () => kind === 'document' || (record.linkedTaskIds || []).length > 0,
        files: () => current.files.length > 0
      }[name]();
    }

    function renderMore() {
      if (!current.canEdit) return '';
      const rest = FIELDS[current.kind].filter((name) => name in INFOS && !isFilled(name) && (name !== 'tasks' || current.projectId));
      return rest.length ? `<div class="home-block-head"><h2>Ajouter une information</h2></div><div class="sheet-additions">${rest.map((name) => `<button type="button" class="project-chip" data-act="add" data-value="${name}">${icon(INFOS[name][0])}<span>${INFOS[name][1]}</span></button>`).join('')}</div>` : '';
    }

    // --- Champs --------------------------------------------------------------------------------------------------------

    function saveStart(value) {
      const { start, end } = opts.readEventDates(current.record);
      if (!value || Number(value.slice(0, 4)) < 1900 || value === start) return;
      const days = Math.round((opts.parseYmd(end) - opts.parseYmd(start)) / DAY); // la durée est gardée
      const last = opts.parseYmd(value);
      void save({ date: value, startDate: value, endDate: opts.toYmd(new Date(last.getFullYear(), last.getMonth(), last.getDate() + days)) }, 'Date modifiée');
    }

    function saveEnd(value) {
      const { start } = opts.readEventDates(current.record);
      if (value && Number(value.slice(0, 4)) < 1900) return;
      if (value && value < start) {
        opts.notify('Le dernier jour doit suivre le premier');
        return;
      }
      void save({ endDate: value || start }, 'Date modifiée');
    }

    function saveHours() {
      const startTime = byId('from').value;
      const endTime = byId('to').value;
      const { start, end } = opts.readEventDates(current.record);
      if (startTime === (current.record.startTime || '') && endTime === (current.record.endTime || '')) return;
      if (startTime && endTime && start === end && endTime <= startTime) {
        opts.notify('L’heure de fin doit suivre l’heure de début');
        return;
      }
      added.add('hours');
      void save({ startTime, endTime }, 'Horaire modifié');
    }

    function setTheme(text) {
      const theme = text.trim();
      if (!theme) return;
      byId('theme').value = '';
      render('theme');
      void save({ theme: findName(choices.themes, theme) || theme }, 'Thématique modifiée');
    }

    function addTag(text) {
      const tags = text.split(/[,;]/).map((tag) => tag.trim().replace(/^#/, '')).filter(Boolean);
      if (!tags.length) return;
      byId('tag').value = '';
      const before = current.record.tags || [];
      const next = tags.map((tag) => findName(choices.tags, tag) || tag).filter((tag) => !findName(before, tag));
      render('tag');
      if (next.length) void save({ tags: [...before, ...next] }, next.length > 1 ? 'Étiquettes ajoutées' : 'Étiquette ajoutée');
    }

    function addFiles(files) {
      if (!files.length) return;
      added.add('files');
      const sheet = current;
      void enqueue(async (target) => {
        // Une note peut commencer par un fichier.
        const note = target ? { ok: true, target } : await opts.create('note', sheet.record, { hasFiles: true, projectId: sheet.projectId });
        return note.ok ? { ...await opts.addNoteFiles(note.target, files, sheet), target: note.target } : note;
      }, files.length > 1 ? 'Documents ajoutés' : 'Document ajouté');
    }

    async function addVersion(file) {
      const sheet = current;
      const answer = await opts.askNewVersion(sheet, file);
      if (answer && current === sheet) await enqueue((target) => opts.addVersion(target, file, answer.note), 'Nouvelle version déposée');
    }

    function commit(field) {
      const name = field.id.replace('item-sheet-', '');
      const { value } = field;
      if (name === 'name') saveName();
      else if (name === 'start') saveStart(value);
      else if (name === 'end') saveEnd(value);
      else if (name === 'from' || name === 'to') saveHours();
      else if (name === 'theme') setTheme(value);
      else if (name === 'tag') addTag(value);
      else if (name === 'importance') void save({ importance: value }, 'Importance modifiée');
      else if (name === 'remarks') {
        added.add('remarks');
        if (value.trim() !== (current.record.notes || '')) void save({ notes: value.trim() }, current.kind === 'event' ? 'Précisions modifiées' : 'Remarques modifiées');
      } else if (name === 'feed') void save({ shareToGlobalFeed: field.checked }, field.checked ? 'Note publiée dans le fil d’info' : 'Note retirée du fil d’info');
      else if (name === 'task' && value) {
        added.add('tasks');
        void save({ linkedTaskIds: [...(current.record.linkedTaskIds || []), value] }, 'Tâche liée');
      } else if (name === 'project') void enqueue((target) => opts.moveDocument(target, value || null), value ? 'Document rangé dans le projet' : 'Document sorti du projet');
      else if (name === 'version') {
        const [file] = field.files;
        field.value = '';
        if (file) void addVersion(file);
      } else if (name === 'files') {
        const files = [...field.files];
        field.value = '';
        addFiles(files);
      }
    }

    const without = (field, value) => (current.record[field] || []).filter((item) => item !== value);

    const ACTIONS = {
      close: () => void leave(),
      create: () => void create(),
      async back() {
        const { back } = current;
        await leave();
        await back();
      },
      large: () => setLarge(!document.getElementById('item-sheet').classList.contains('is-large')),
      fold() {
        byId('preview').classList.toggle('is-folded');
        paintFold();
        byId('preview').scrollIntoView({ block: 'nearest' });
      },
      menu: () => fillMenu(),
      add(name) {
        added.add(name);
        render(FIRST_FIELDS[name] || name);
      },
      share(mode) {
        if (isPersonal() === (mode === 'me')) return;
        void save(opts.toSharing(current.kind, mode === 'team'), mode === 'team' ? 'Partagé avec toute l’équipe' : 'Réservé à vous seul');
      },
      'remove-theme'() {
        added.add('theme');
        void save({ theme: '' }, 'Thématique retirée');
      },
      'remove-tag'(tag) {
        added.add('tags');
        void save({ tags: without('tags', tag) }, 'Étiquette retirée');
      },
      'remove-task'(taskId) {
        added.add('tasks');
        void save({ linkedTaskIds: without('linkedTaskIds', taskId) }, 'Lien retiré');
      },
      'open-source'() {
        const { target, record: { sourcePostId, sourceNote } } = current;
        void (sourceNote ? open('note', sourceNote, () => open('event', target)) : opts.openPost(sourcePostId));
      },
      /** De la note à son événement ; une fois créé ou fermé, la note revient. */
      async calendar() {
        const sheet = current;
        saveName();
        saveText();
        await queue;
        if (current === sheet && sheet.target) await opts.openNoteCalendar(sheet.target, () => open('note', sheet.target));
      },
      'open-version'(id) {
        const { target, versions } = current;
        const { name } = versions.find((version) => version.id === id);
        void open('file', { name, read: () => opts.readVersion(target, id) }, () => open('document', target));
      },
      'restore-version'(id) {
        const { number } = current.versions.find((version) => version.id === id);
        void enqueue((target) => opts.restoreVersion(target, id), `Version ${number} rétablie`);
      },
      async 'erase-version'(id) {
        const sheet = current;
        const { number } = sheet.versions.find((version) => version.id === id);
        if (!await opts.askDelete(`Effacer définitivement la version ${number} ?\n\nSon fichier sera supprimé du dossier partagé, pour tout le monde. Cette action est irréversible.`, 'Effacer') || current !== sheet) return;
        await enqueue(async (target) => {
          const removed = await opts.removeVersion(target, id);
          if (removed.ok) opts.notify(removed.fileKept ? 'Version effacée ; son fichier est conservé car il sert encore ailleurs' : `Version ${number} effacée`);
          return removed;
        });
      },
      'open-task': (taskId) => opts.openTask(current, taskId),
      'remove-file': (id) => void enqueue((target) => opts.removeNoteFile(target, id), 'Document retiré de la note'),
      'link-document': (id) => void enqueue((target) => opts.linkNoteDocument(target, id), 'Document lié à la note'),
      'open-file'(id) {
        const { target } = current;
        void open('document', id, () => open('note', target));
      },
      async 'link-files'() {
        const sheet = current;
        const files = await opts.pickLinkedFiles();
        if (current === sheet) addFiles(files);
      },
      download: () => opts.download(current),
      'edit-content': () => void editContent(),
      'save-content': () => void saveContent(),
      'cancel-content'() {
        dropContent();
        showPreview();
        paint();
      },
      'open-twin': () => open('note', current.twin.noteId),
      'merge-twin': () => void mergeTwin()
    };

    function setLarge(isLarge) {
      document.getElementById('item-sheet').classList.toggle('is-large', isLarge);
      byId('large').setAttribute('aria-pressed', String(isLarge));
      paintFold();
    }

    /** Réunit deux notes de même titre : le texte écrit ici passe en tête de l'autre, qui reste seule. */
    async function mergeTwin() {
      const { twin } = current;
      saveText();
      await queue;
      const merged = await opts.mergeNotes(current.target, twin.noteId);
      if (!merged.ok) return;
      current = null;
      hide();
      await opts.refresh('note', twin.noteId);
      await open('note', twin.noteId);
      opts.notify('Notes réunies');
    }

    function fillMenu() {
      const isLargeText = document.getElementById('item-sheet').classList.contains('has-large-text');
      const text = current.kind === 'event' ? [] : [['format_size', isLargeText ? 'Texte à la taille normale' : 'Agrandir le texte', () => document.getElementById('item-sheet').classList.toggle('has-large-text')]];
      const calendar = isNote() ? [current.event ? ['event', 'Voir l’événement', ACTIONS.calendar] : ['calendar_add_on', 'Ajouter au calendrier…', ACTIONS.calendar]] : [];
      menuActions = [...text, ...calendar, ...opts.listActions(current, passage)];
      byId('menu').innerHTML = menuActions.map((action, index) => (action
        ? `<button type="button" data-menu-action="${index}" popovertarget="item-sheet-menu" popovertargetaction="hide"${action[3] ? ' class="is-danger"' : ''}>${icon(action[0])}${escapeHtml(action[1])}</button>` : '<hr>')).join('');
    }

    // --- Événements ----------------------------------------------------------------------------------------------------

    function onKeydown(event) {
      const { target, key } = event;
      if (key !== 'Enter' || !['item-sheet-name', 'item-sheet-theme', 'item-sheet-tag'].includes(target.id)) return;
      event.preventDefault();
      if (target.id !== 'item-sheet-name') commit(target);
      else if (isNote()) opts.editor.focus();
      else if (isNew()) void create();
      else target.blur();
    }

    function bindDom() {
      const root = document.getElementById('item-sheet');
      root.addEventListener('click', ({ target }) => {
        const item = target.closest('[data-menu-action]');
        const button = target.closest('[data-act]');
        if (item) void menuActions[Number(item.dataset.menuAction)][2]();
        else if (button) ACTIONS[button.dataset.act](button.dataset.value);
      });
      bindFields(root, (field) => { if (field.id.startsWith('item-sheet-')) commit(field); });
      root.addEventListener('input', ({ target, inputType }) => {
        const isChosen = !inputType || inputType === 'insertReplacementText'; // choisi dans la liste proposée
        if (target.id === 'item-sheet-name') {
          clearTimeout(nameTimer);
          nameTimer = setTimeout(saveName, NAME_DELAY);
          paintState();
        } else if (target.id === 'item-sheet-theme' && isChosen && findName(choices.themes, target.value)) setTheme(target.value);
        else if (target.id === 'item-sheet-tag' && isChosen && findName(choices.tags, target.value)) addTag(target.value);
        else if (target.closest('#item-sheet-editor')) noteTextInput(); // sans l'éditeur enrichi
      });
      root.addEventListener('keydown', onKeydown);
      root.addEventListener('focusout', () => render());
      global.TaskMDALibrary.bindFileDrop(root, addFiles, ({ target }) => isNote() && current.canEdit && !target.closest('#item-sheet-editor'));
      document.addEventListener('selectionchange', () => {
        const selection = global.getSelection();
        const text = String(selection).trim();
        if (!current || !isNote() || !text || !byId('text-block').contains(selection.anchorNode)) return;
        const copy = document.createElement('div');
        copy.append(selection.getRangeAt(0).cloneContents());
        passage = { text, html: copy.innerHTML };
      });
      document.addEventListener('visibilitychange', () => {
        if (!current || document.visibilityState !== 'hidden') return;
        saveName();
        saveText();
      });
      opts.subscribe(({ storeName }) => {
        if (!current?.target || !['localState', 'globalNotes', 'globalDocs', 'globalCalendarItems'].includes(storeName)) return;
        clearTimeout(reloadTimer);
        reloadTimer = setTimeout(() => void reload(), 120);
      });
    }

    return { bindDom, compose, open, resume, resumeContent, editContent, close: leave };
  }

  global.TaskMDAItemSheet = { createModule };
}(window));
