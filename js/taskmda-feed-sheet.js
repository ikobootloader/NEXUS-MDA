/**
 * Fiche d'une information du Fil : la lire, l'écrire ou la corriger, à côté du fil.
 * Rien ne part avant « Publier » : une phrase inachevée arriverait chez toute l'équipe. Le brouillon reste sur ce poste.
 */
(function (global) {
  'use strict';

  const TITLES = { read: 'Information', write: 'Nouvelle information', edit: 'Modifier l’information' };
  const LINKS = {
    project: ['folder', 'Projet', 'Projet lié'],
    task: ['task_alt', 'Tâche', 'Tâche liée'],
    'calendar-info': ['event', 'Événement', 'Événement lié']
  };
  const DRAFT_DELAY = 1500;
  const SOURCES = ['CNSA', 'État', 'ARS', 'CAF', 'Assurance maladie', 'Éducation nationale', 'France Travail', 'Éditeur de logiciel'];

  const byId = (name) => document.getElementById(`feed-sheet-${name}`);
  const { icon, optionsHtml } = global.TaskMDAWorkflowScreen;
  const { isBlankText } = global.TaskMDAUI;
  const { IMPORTANCE_LEVELS, importanceBadge } = global.TaskMDACoreUtils;
  const isBlank = ({ title, html, files }) => !title && isBlankText(html) && !files.length;
  const newDraft = () => ({ title: '', html: '', importance: 'normal', isTargeted: false, units: [], isExternal: false, source: '', links: {}, files: [], created: [] });

  function createModule(opts) {
    const { api, escapeHtml, editor } = opts;
    let current = null; // { mode, item, draft, before }
    let turn = 0; // dernière ouverture demandée
    let stored = null; // brouillon d'une nouvelle information
    let draftOwner = '';
    let choices = { units: [], links: {}, people: [], sources: [] };
    let opener = null;
    let isSending = false;
    let draftTimer = 0;
    let menuActions = [];
    let readingZoom = null; // taille du texte, pour qui lit
    let typedMention = ''; // ce qui suit « @ », pendant la frappe
    const added = new Set(); // liens ajoutés, encore vides
    const drawn = new Map();

    const isWriting = () => Boolean(current) && current.mode !== 'read';

    // --- Brouillon -----------------------------------------------------------------------------------------------------

    function capture() {
      const { draft } = current;
      draft.title = byId('name').value.replace(/\s+/g, ' ').trim();
      draft.html = isBlankText(editor.read()) ? '' : editor.read();
    }

    /** Relit le brouillon de la personne, une seule fois. */
    async function loadDraft() {
      if (draftOwner === opts.getUserId()) return;
      draftOwner = opts.getUserId();
      stored = await opts.readDraft();
    }

    async function storeDraft(draft) {
      stored = draft && !isBlank(draft) ? draft : null;
      await opts.saveDraft(stored);
    }

    function keepDraft() {
      clearTimeout(draftTimer);
      draftTimer = 0;
      if (current?.mode !== 'write') return;
      capture();
      void storeDraft(current.draft);
    }

    function noteInput() {
      if (!isWriting()) return;
      clearTimeout(draftTimer);
      draftTimer = setTimeout(keepDraft, DRAFT_DELAY);
      suggestPeople();
    }

    const eraseFiles = (draft) => opts.eraseDocuments(draft.created);

    async function dropDraft() {
      const draft = stored;
      if (!draft) return;
      if (current?.mode === 'write') {
        current = null;
        hide();
      }
      await storeDraft(null);
      opts.redraw();
      global.TaskMDAUI.showUndo('Brouillon supprimé', {
        undo: async () => {
          await storeDraft(draft);
          opts.redraw();
        },
        commit: () => eraseFiles(draft)
      });
    }

    // --- Ouverture, fermeture ------------------------------------------------------------------------------------------

    async function open(postId) {
      if (current?.mode === 'read' && current.item.id === postId) return;
      turn += 1;
      const mine = turn;
      const item = await opts.find(postId);
      if (mine !== turn) return;
      if (!item) {
        opts.notify('Information introuvable');
        return;
      }
      await leave({ isReplaced: true });
      if (mine === turn) await begin({ mode: 'read', item });
    }

    async function compose() {
      if (current?.mode === 'write') {
        byId('name').focus();
        return;
      }
      turn += 1;
      await global.TaskMDAUI.settleUndo(); // annuler la publication précédente rendrait un second brouillon
      await leave({ isReplaced: true });
      await loadDraft();
      await begin({ mode: 'write', draft: stored || newDraft() });
    }

    async function edit(item) {
      turn += 1;
      await leave({ isReplaced: true });
      const { record } = item;
      const links = Object.fromEntries((record.refs || []).filter(({ type }) => type in LINKS).map((ref) => [ref.type, ref]));
      const draft = {
        title: record.title || '', html: item.html ? opts.stripFileBlocks(record.content || '') : '', importance: item.importance, isTargeted: item.units.length > 0, units: [...item.units], isExternal: Boolean(item.source), source: item.source, links,
        files: item.files.map(opts.toDescriptor), created: []
      };
      await begin({ mode: 'edit', item, draft });
      if (current?.item !== item) return;
      capture();
      current.before = JSON.stringify(draft);
    }

    async function begin(sheet) {
      const root = document.getElementById('feed-sheet');
      if (document.activeElement !== document.body && !root.contains(document.activeElement)) opener = document.activeElement;
      await opts.closeOthers();
      current = sheet;
      added.clear();
      drawn.clear();
      const writes = isWriting();
      const name = byId('name');
      name.readOnly = !writes;
      name.value = writes ? sheet.draft.title : '';
      root.classList.remove('hidden', 'is-large');
      byId('large').setAttribute('aria-pressed', 'false');
      byId('body').scrollTop = 0;
      ['text-block', 'infos', 'files', 'more', 'foot'].forEach((block) => byId(block).classList.toggle('hidden', !writes));
      byId('read').classList.toggle('hidden', writes);
      byId('zoom').classList.toggle('hidden', writes);
      readingZoom.show(opts.getReadingZoom());
      opts.setMenuCompact(true);
      if (writes) {
        setAllTools(false);
        editor.write(sheet.draft.html);
        editor.watch(noteInput);
        clearTimeout(draftTimer);
      }
      paint();
      opts.redraw();
      if (!writes) {
        byId('close').focus({ preventScroll: true });
        void opts.onRead(sheet.item.id);
        return;
      }
      name.focus({ preventScroll: true });
      const [audience, links, people, posts] = await Promise.all([opts.loadAudience(), opts.loadLinkChoices(), opts.loadPeople(), api.list()]);
      if (current !== sheet) return;
      const sources = [...new Set([...SOURCES, ...posts.map(({ externalSource }) => externalSource).filter(Boolean)])];
      choices = { units: audience.directory.units, links, people, sources };
      paint();
    }

    /** Ferme sans publier : un brouillon est gardé, une modification abandonnée se récupère. `isReplaced` : la fiche reste affichée, une autre information la remplit. */
    async function leave({ isReplaced = false } = {}) {
      const isClosing = !isReplaced && !document.getElementById('feed-sheet').classList.contains('hidden');
      if (isClosing) turn += 1; // une ouverture encore en lecture est abandonnée
      if (!current) {
        if (isClosing) hide();
        return;
      }
      const sheet = current;
      clearTimeout(draftTimer);
      if (isWriting()) capture();
      current = null;
      if (isReplaced) hidePeople();
      else hide();
      if (sheet.mode === 'write') {
        await storeDraft(sheet.draft);
        if (stored) opts.notify('Brouillon gardé sur ce poste');
      } else if (sheet.mode === 'edit' && sheet.before && JSON.stringify(sheet.draft) !== sheet.before) {
        global.TaskMDAUI.showUndo('Modification abandonnée', { undo: () => resume(sheet), commit: () => eraseFiles(sheet.draft), typed: { kind: 'feed', draft: sheet } });
      }
      opts.redraw();
    }

    /** Rouvre une modification abandonnée. */
    const resume = (sheet) => leave().then(() => begin(sheet));

    function hide() {
      hidePeople();
      document.getElementById('feed-sheet').classList.add('hidden');
      opts.setMenuCompact(false);
      if (document.activeElement === document.body) opener?.focus({ preventScroll: true });
    }

    /** Échap ferme d'abord un menu ouvert. */
    function escape() {
      if (current && !document.querySelector('#feed-sheet :popover-open')) void leave();
    }

    // --- Publication ---------------------------------------------------------------------------------------------------

    async function readRecord({ title, html, importance, isTargeted, units, isExternal, source, links, files }, item) {
      const others = (item?.record.refs || []).filter(({ type }) => !(type in LINKS));
      const audienceUnits = isTargeted ? units.map(({ key, type, label }) => ({ key, type, label })) : [];
      return {
        title, content: html, importance, audienceUnits, externalSource: isExternal ? source : '', mentions: await opts.findMentions(html), refs: [...others, ...Object.values(links).filter(Boolean)],
        linkedDocIds: files.map(({ id }) => id), files, summary: opts.summarize(html)
      };
    }

    async function publish() {
      if (isSending || !isWriting()) return;
      capture();
      const sheet = current;
      const { mode, item, draft } = sheet;
      if (isBlank(draft)) {
        opts.notify('Écrivez un texte ou joignez un fichier');
        editor.focus();
        return;
      }
      if (draft.isTargeted && !draft.units.length) {
        opts.notify('Choisissez au moins un destinataire, ou « Toute l’équipe »');
        byId('unit')?.focus();
        return;
      }
      if (draft.isExternal && !draft.source) {
        opts.notify('Indiquez la source, ou choisissez « Interne »');
        byId('source').focus();
        return;
      }
      isSending = true;
      try {
        const record = await readRecord(draft, item);
        const saved = mode === 'edit' ? await api.update(item.id, record) : await api.create(record);
        if (!saved.ok) return;
        await opts.shareDocuments(record.linkedDocIds, !draft.isTargeted);
        await opts.onRead(mode === 'edit' ? item.id : saved.post.postId); // son auteur la connaît déjà
        clearTimeout(draftTimer);
        if (current === sheet) {
          current = null;
          hide();
        }
        if (mode === 'write') await storeDraft(null);
        opts.offerUndo(mode === 'edit' ? 'Modification publiée' : 'Information publiée', { ...saved, undo: () => undoPublish(sheet, saved) }, opts.refresh);
        await opts.refresh();
      } finally {
        isSending = false;
      }
    }

    /** Une information retirée redevient un brouillon ; une correction annulée rend l'ancienne version à ses lecteurs. */
    async function undoPublish({ mode, item, draft }, saved) {
      const undone = await saved.undo();
      if (!undone.ok) return undone;
      if (mode === 'write') {
        await opts.shareDocuments(draft.files.map(({ id }) => id), false);
        await storeDraft(draft);
      } else await opts.shareDocuments(item.files.map(({ id }) => id), !item.units.length);
      return undone;
    }

    // --- Dessin --------------------------------------------------------------------------------------------------------

    function paint() {
      if (!current) return;
      const { mode, item } = current;
      byId('kind').textContent = TITLES[mode];
      if (mode === 'read') {
        byId('name').value = item.title || 'Information';
        const byline = `${item.author}, ${opts.describeMoment(item.at).replace(/^[AH]/, (letter) => letter.toLowerCase())}, ${opts.describeAudience(item)}${item.isEdited ? '. Modifiée depuis' : ''}.`;
        draw('read', `<p class="task-sheet-empty">${escapeHtml(byline)}</p>${importanceBadge(item.importance)}${opts.renderSource(item)}${opts.renderRelay(item)}<div class="feed-item-body markdown-content">${item.html}</div>${opts.renderLinks(item)}`);
        return;
      }
      byId('publish').textContent = mode === 'edit' ? 'Publier la modification' : 'Publier';
      byId('hint').textContent = mode === 'edit' ? 'L’équipe voit l’ancienne version d’ici là.' : 'Rien ne part avant « Publier ».';
      draw('files', `<div class="home-block-head"><h2>Documents</h2></div>
        ${global.TaskMDALibrary.fileRows(current.draft.files.map((file) => ({ file, remove: `data-act="remove-file" data-value="${escapeHtml(file.id)}"` })))}
        ${global.TaskMDALibrary.fileActions('feed-sheet-file-input', { link: 'data-act="link-files"' })}`);
      draw('infos', renderImportance() + renderAudience() + renderOrigin() + Object.keys(LINKS).filter(isShown).map(renderLink).join(''));
      draw('more', renderMore());
    }

    /** Remplace un bloc s'il a changé, sans perdre le clavier. */
    function draw(name, html) {
      if (drawn.get(name) === html) return;
      const block = byId(name);
      const focused = block.contains(document.activeElement) ? document.activeElement.id : '';
      drawn.set(name, html);
      block.innerHTML = html;
      if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
    }

    const isShown = (type) => added.has(type) || Boolean(current.draft.links[type]);

    function renderImportance() {
      return `<div class="task-sheet-info"><div class="task-sheet-label"><label for="feed-sheet-importance">Importance</label></div><select id="feed-sheet-importance" class="project-input">${optionsHtml(IMPORTANCE_LEVELS, current.draft.importance)}</select></div>`;
    }

    function renderPills(action, items) {
      if (!items.length) return '';
      return `<ul class="sheet-pills">${items.map(([value, label]) => `<li><span>${escapeHtml(label)}</span><button type="button" data-act="${action}" data-value="${escapeHtml(value)}" aria-label="Retirer ${escapeHtml(label)}" title="Retirer">${icon('close')}</button></li>`).join('')}</ul>`;
    }

    function renderAudience() {
      const { isTargeted, units } = current.draft;
      const choice = (value, symbol, label) => `<button type="button" id="feed-sheet-audience-${value}" data-act="audience" data-value="${value}" aria-pressed="${isTargeted === (value === 'units')}">${icon(symbol)}${label}</button>`;
      const free = choices.units.filter(({ key }) => !units.some((unit) => unit.key === key)).map((unit) => [unit.key, opts.describeUnit(unit)]).sort((a, b) => a[1].localeCompare(b[1], 'fr'));
      const empty = choices.units.length ? 'Ajouter un service, une communauté, un groupe' : 'Aucune unité : renseignez Workflow, Organisation';
      const issue = opts.getSharingIssue();
      return `<div class="task-sheet-info"><div class="task-sheet-label"><span>Pour qui ?</span></div>
        <div class="project-segment" role="group" aria-label="Pour qui ?">${choice('team', 'groups', 'Toute l’équipe')}${choice('units', 'group', 'Certaines unités')}</div>
        ${isTargeted ? `${renderPills('remove-unit', units.map((unit) => [unit.key, opts.describeUnit(unit)]))}
          <select id="feed-sheet-unit" class="project-input" aria-label="Ajouter un destinataire"${free.length ? '' : ' disabled'}><option value="">${empty}</option>${optionsHtml(free)}</select>
          <p class="task-sheet-empty">Les autres ne la voient pas dans l’application. N’y mettez pas de secret : le dossier partagé reste commun à l’équipe.</p>` : ''}
        ${issue ? `<p class="task-sheet-empty" role="status">${escapeHtml(issue)}</p>` : ''}</div>`;
    }

    function renderOrigin() {
      const { isExternal, source } = current.draft;
      const choice = (value, symbol, label) => `<button type="button" id="feed-sheet-origin-${value}" data-act="origin" data-value="${value}" aria-pressed="${Boolean(isExternal) === (value === 'external')}">${icon(symbol)}${label}</button>`;
      return `<div class="task-sheet-info"><div class="task-sheet-label"><span>D’où vient-elle ?</span></div>
        <div class="project-segment" role="group" aria-label="D’où vient-elle ?">${choice('internal', 'home_work', 'Interne')}${choice('external', 'public', 'Externe')}</div>
        ${isExternal ? `<input id="feed-sheet-source" class="project-input" list="feed-sheet-sources" maxlength="80" value="${escapeHtml(source)}" placeholder="Source : CNSA, ARS, éditeur…" aria-label="Source de l’information" autocomplete="off">
          <datalist id="feed-sheet-sources">${choices.sources.map((name) => `<option value="${escapeHtml(name)}"></option>`).join('')}</datalist>` : ''}
        <p class="task-sheet-empty">Interne : de la MDA ou du Département, même au sujet d’un texte de la CNSA.</p></div>`;
    }

    function renderLink(type) {
      const ref = current.draft.links[type];
      const list = choices.links[type] || [];
      // Un lien déjà posé reste proposé, même s'il a quitté la liste.
      const all = ref && !list.some(([id]) => id === ref.id) ? [[ref.id, ref.label], ...list] : list;
      return `<div class="task-sheet-info"><div class="task-sheet-label"><label for="feed-sheet-link-${type}">${LINKS[type][2]}</label></div>
        <select id="feed-sheet-link-${type}" class="project-input" data-link="${type}"><option value="">Aucun lien</option>${optionsHtml(all, ref?.id)}</select></div>`;
    }

    function renderMore() {
      const button = (act, value, symbol, label) => `<button type="button" class="project-chip" data-act="${act}" data-value="${value}">${icon(symbol)}<span>${label}</span></button>`;
      const types = Object.keys(LINKS).filter((type) => !isShown(type));
      byId('more').classList.toggle('hidden', !types.length);
      return `<div class="home-block-head"><h2>Ajouter</h2></div><div class="sheet-additions">${types.map((type) => button('add-link', type, LINKS[type][0], LINKS[type][1])).join('')}</div>`;
    }

    function setAllTools(shown) {
      byId('editor').classList.toggle('has-all-tools', shown);
      byId('all-tools').setAttribute('aria-expanded', String(shown));
    }

    // --- Personnes mentionnées -----------------------------------------------------------------------------------------

    const hidePeople = () => { if (byId('people').matches(':popover-open')) byId('people').hidePopover(); };

    function showPeople(people) {
      byId('people').innerHTML = people.length
        ? people.map((name) => `<button type="button" data-mention="${escapeHtml(name)}">${icon('alternate_email')}${escapeHtml(name)}</button>`).join('')
        : '<p class="popup-menu-note">Aucune personne connue sur ce poste.</p>';
      if (!byId('people').matches(':popover-open')) byId('people').showPopover();
    }

    /** « @ », puis le début d'un nom : la liste suit la frappe. */
    function suggestPeople() {
      const typed = /(?:^|\s)@([\p{L}\p{N}' .-]{0,30})$/u.exec(editor.readBeforeCaret());
      const people = typed ? choices.people.filter((name) => opts.normalizeSearch(name).startsWith(opts.normalizeSearch(typed[1]))) : [];
      if (people.length) {
        typedMention = `@${typed[1]}`;
        showPeople(people);
      } else hidePeople();
    }

    function mention(name) {
      hidePeople();
      editor.insertMention(`@[${name}] `, typedMention.length);
      typedMention = '';
      noteInput();
    }

    // --- Fichiers ------------------------------------------------------------------------------------------------------

    /** Un fichier joint reste privé jusqu'à la publication. */
    async function addFiles(files) {
      if (!files.length || !isWriting()) return;
      const sheet = current;
      const stored = await opts.storeFiles(files);
      if (!stored.length) return;
      const created = await opts.createDocuments(stored);
      sheet.draft.files.push(...created.map(opts.toDescriptor));
      sheet.draft.created.push(...created.map(({ id }) => id));
      if (current === sheet) {
        paint();
        keepDraft();
      } else if (sheet.mode === 'write') await storeDraft(sheet.draft);
    }

    async function removeFile(id) {
      const { draft } = current;
      draft.files = draft.files.filter((file) => file.id !== id);
      const isNew = draft.created.includes(id);
      draft.created = draft.created.filter((docId) => docId !== id);
      paint();
      keepDraft();
      if (isNew) await opts.eraseDocuments([id]);
    }

    async function composeFromFile() {
      if (!isWriting()) await compose();
      await opts.importIntoEditor();
      noteInput();
    }

    // --- Actions -------------------------------------------------------------------------------------------------------

    function fillMenu() {
      const { mode, item } = current;
      menuActions = mode === 'read' ? opts.listActions(item)
        : [['mail', 'Résumer un fichier ou un e-mail', composeFromFile], ...(mode === 'write' ? [null, ['delete', 'Supprimer le brouillon', async () => {
          capture();
          await storeDraft(current.draft);
          if (stored) await dropDraft();
          else await leave();
        }, true]] : [])];
      byId('menu').innerHTML = menuActions.map((action, index) => (action
        ? `<button type="button" data-menu-action="${index}" popovertarget="feed-sheet-menu" popovertargetaction="hide"${action[3] ? ' class="is-danger"' : ''}>${icon(action[0])}${escapeHtml(action[1])}</button>` : '<hr>')).join('');
    }

    function changeDraft(change) {
      change(current.draft);
      paint();
      keepDraft();
    }

    const ACTIONS = {
      close: () => void leave(),
      publish: () => void publish(),
      menu: fillMenu,
      large: () => byId('large').setAttribute('aria-pressed', String(document.getElementById('feed-sheet').classList.toggle('is-large'))),
      'all-tools': () => setAllTools(!byId('editor').classList.contains('has-all-tools')),
      mention() {
        typedMention = '';
        showPeople(choices.people);
        byId('people').querySelector('button')?.focus();
      },
      audience: (value) => changeDraft((draft) => { draft.isTargeted = value === 'units'; }),
      origin(value) {
        changeDraft((draft) => { draft.isExternal = value === 'external'; });
        byId('source')?.focus();
      },
      'remove-unit': (key) => changeDraft((draft) => { draft.units = draft.units.filter((unit) => unit.key !== key); }),
      'remove-file': (id) => void removeFile(id),
      async 'link-files'() {
        const sheet = current;
        const files = await opts.pickLinkedFiles();
        if (current === sheet) void addFiles(files);
      },
      'add-link'(type) {
        added.add(type);
        paint();
        byId(`link-${type}`).focus();
      }
    };

    function onChange({ target }) {
      if (target.id === 'feed-sheet-file-input') {
        const files = [...target.files];
        target.value = '';
        void addFiles(files);
      } else if (target.id === 'feed-sheet-unit' && target.value) {
        const unit = choices.units.find(({ key }) => key === target.value);
        changeDraft((draft) => { draft.units = [...draft.units, unit]; });
      } else if (target === byId('source')) keepDraft();
      else if (target === byId('importance')) changeDraft((draft) => { draft.importance = target.value; });
      else if (target.dataset.link) {
        const { link } = target.dataset;
        added.add(link);
        changeDraft((draft) => { draft.links[link] = target.value ? { type: link, id: target.value, label: target.selectedOptions[0].textContent } : null; });
      }
    }

    function bindDom() {
      const root = document.getElementById('feed-sheet');
      readingZoom = global.TaskMDAReader.createZoom({
        bar: byId('zoom'), area: byId('read'), steps: opts.readingZooms, labels: ['Réduire le texte', 'Agrandir le texte'], icons: ['text_decrease', 'text_increase'], onChange: opts.saveReadingZoom
      });
      root.addEventListener('click', ({ target }) => {
        const menuAction = target.closest('[data-menu-action]');
        const person = target.closest('[data-mention]');
        const button = target.closest('[data-act]');
        if (menuAction) void Promise.resolve(menuActions[Number(menuAction.dataset.menuAction)][2]()).then((done) => { if (done === true) void leave(); });
        else if (person) mention(person.dataset.mention);
        else if (!button) return;
        else if (button.dataset.act in opts.linkActions) void opts.linkActions[button.dataset.act](current.item, button.dataset.value);
        else ACTIONS[button.dataset.act](button.dataset.value);
      });
      root.addEventListener('change', onChange);
      root.addEventListener('input', ({ target }) => {
        if (target === byId('name') || target.closest('#feed-sheet-editor')) noteInput();
        else if (target === byId('source')) current.draft.source = target.value.replace(/\s+/g, ' ').trim();
      });
      root.addEventListener('keydown', (event) => {
        const { key, target } = event;
        const isMenuOpen = byId('people').matches(':popover-open');
        if (key === 'Enter' && (event.ctrlKey || event.metaKey) && isWriting()) {
          event.preventDefault();
          void publish();
        } else if (key === 'Enter' && target === byId('name')) {
          event.preventDefault();
          if (isWriting()) editor.focus();
        } else if (isMenuOpen && ['ArrowDown', 'ArrowUp'].includes(key)) {
          event.preventDefault();
          event.stopPropagation();
          const buttons = [...byId('people').querySelectorAll('button')];
          const index = buttons.indexOf(document.activeElement) + (key === 'ArrowDown' ? 1 : -1);
          buttons[(index + buttons.length) % buttons.length]?.focus();
        }
      }, true);
      global.TaskMDALibrary.bindFileDrop(root, addFiles, ({ target }) => isWriting() && !target.closest('#feed-sheet-editor'));
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') keepDraft(); });
      // L'information lue ici peut être corrigée ou retirée depuis un autre poste.
      opts.subscribe(async ({ storeName }) => {
        if (storeName !== 'globalPosts' || current?.mode !== 'read') return;
        const sheet = current;
        const item = await opts.find(sheet.item.id);
        if (current !== sheet) return;
        if (item) {
          sheet.item = item;
          paint();
        } else await leave();
      });
    }

    return {
      bindDom, open, compose, edit, resume, composeFromFile, dropDraft, escape, isWriting, close: leave,
      loadDraft, getDraft: () => stored
    };
  }

  global.TaskMDAFeedSheet = { createModule };
}(window));
