/**
 * Fiche à droite des rubriques Propositions, État du SI, Cartographie et RGPD, des dossiers surveillés et de l'aide : ouverture, retour, saisie,
 * création et annulation. Chaque sorte de fiche est décrite par `addTypes` ; chaque champ est enregistré dès qu'il est quitté.
 */
(function (global) {
  'use strict';

  const { createMenu, icon, escapeHtml, optionsHtml, textButton, iconButton } = global.TaskMDAWorkflowScreen;
  const byId = (name) => document.getElementById(`side-sheet-${name}`);
  const isSame = (a, b) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');

  /** `opts` : `notify`, `closeOthers()`, `setMenuCompact(compact)`, `offerUndo(message, result, refresh)`, `formatFileSize`, `addFiles(files, place)` : `{ ids, discard() }` ou `null`. */
  function createModule(opts) {
    const types = {};
    const menu = createMenu('side-sheet-menu');
    let current = null; // { type, id, record, draft } ; `draft` : fiche pas encore créée
    let path = []; // fiches d'où l'on vient
    let opener = null; // reprend le clavier à la fermeture
    let pending = 0;
    let failed = false;
    let turn = 0;
    let drawn = '';

    const root = () => document.getElementById('side-sheet');
    const kind = () => types[current.type];
    const record = () => current.draft || current.record;
    const isNew = () => Boolean(current.draft);
    const canEdit = () => !kind().canEdit || kind().canEdit(record());
    const off = () => (canEdit() ? '' : ' disabled');

    // --- Champs --------------------------------------------------------------------------------------------------------

    const field = (key, label, control) => `<div class="task-sheet-info"><label class="task-sheet-label" for="side-${key}">${label}</label>${control}</div>`;
    const attributes = (key) => `id="side-${key}" data-key="${key}"${off()}`;
    const datalist = (key, list) => `<datalist id="side-${key}-list">${list.map((value) => `<option value="${escapeHtml(value)}"></option>`).join('')}</datalist>`;

    /** Champs d'une fiche ; `key` est aussi le nom de la donnée enregistrée. */
    const fields = {
      text: (key, label, { type = 'text', hint = '', list = null } = {}) => field(key, label,
        `<input class="project-input" ${attributes(key)} type="${type}" value="${escapeHtml(record()[key] ?? '')}" placeholder="${escapeHtml(hint)}"${list ? ` list="side-${key}-list"` : ''} autocomplete="off">${list ? datalist(key, list) : ''}`),
      area: (key, label, hint = '') => field(key, label, `<textarea class="project-input" ${attributes(key)} rows="2" placeholder="${escapeHtml(hint)}">${escapeHtml(record()[key] ?? '')}</textarea>`),
      choice: (key, label, list) => field(key, label, `<select class="project-input" ${attributes(key)}>${optionsHtml(list, record()[key])}</select>`),
      toggle: (key, label, hint = '') => `<label class="sheet-switch"><input type="checkbox" class="project-check" ${attributes(key)}${record()[key] ? ' checked' : ''}><span>${label}${hint ? `<small>${hint}</small>` : ''}</span></label>`,
      /** Étiquettes choisies dans une liste ou écrites. */
      words(key, label, suggestions = []) {
        const values = record()[key] || [];
        const pills = values.map((value) => `<li>${escapeHtml(value)}${canEdit() ? `<button type="button" data-take="${key}" data-value="${escapeHtml(value)}" aria-label="Retirer ${escapeHtml(value)}">${icon('close')}</button>` : ''}</li>`).join('');
        const input = canEdit() ? `<input class="project-input" id="side-${key}" data-word="${key}" list="side-${key}-list" placeholder="Choisir ou écrire, puis Entrée" autocomplete="off">${datalist(key, suggestions.filter((value) => !values.includes(value)))}` : '';
        return field(key, label, `${pills ? `<ul class="sheet-pills">${pills}</ul>` : ''}${input || (pills ? '' : '<p class="task-sheet-empty">Non renseigné</p>')}`);
      }
    };
    const block = (title, content, tools = '') => `<section class="home-block">${title || tools ? `<div class="home-block-head"><h2>${title}</h2>${tools}</div>` : ''}<div class="side-fields">${content}</div></section>`;
    /** Lignes « nom : valeur » ; les vides sont omises. `value` est du HTML. */
    const facts = (list) => `<dl class="side-facts">${list.filter(([, value]) => value).map(([name, value]) => `<dt>${name}</dt><dd>${value}</dd>`).join('')}</dl>`;
    const folded = (id, title, content) => `<details id="side-${id}" class="flow-rules"><summary>${title}</summary><div>${content}</div></details>`;
    const link = (type, id, label, className = 'project-task-title') => `<button type="button" class="${className}" data-open="${type}" data-value="${escapeHtml(id)}">${escapeHtml(label)}</button>`;

    // --- Fichiers joints : zone de dépôt, puis rangement dans Documents ----------------------------------------------------

    const fileZone = `<input type="file" id="side-files" data-input="files" multiple class="hidden" aria-label="Fichiers à joindre">
      <button type="button" id="side-drop" class="drop-zone" data-act="pick-files">${icon('upload_file')}<span><strong>Déposer des fichiers ici, ou cliquer pour les choisir</strong><small>Ils sont aussi rangés dans Documents.</small></span></button>`;
    /** Fichiers choisis avant la création : ils ne sont rangés qu'avec la fiche. */
    const chosenFiles = (files) => (files.length ? `<ul class="side-rows">${files.map((file, index) => `<li>${icon('description')}<div class="project-task-main">${escapeHtml(file.name)}<p class="list-details">${escapeHtml(opts.formatFileSize(file.size))}</p></div>${iconButton('close', 'Retirer', `data-act="drop-chosen" data-value="${index}"`)}</li>`).join('')}</ul>` : '');

    function chooseFiles(input) {
      current.draft.files = [...current.draft.files, ...input.files];
      input.value = '';
      paint();
    }

    /** Range les fichiers, puis enregistre la fiche avec `write(ids)`. `place` : `{ rubric, theme }`. Un refus ou « Annuler » les retire. */
    async function saveWithFiles(files, place, write) {
      const added = await opts.addFiles(files, place);
      if (!added) return { ok: false };
      const result = await write(added.ids);
      if (!result.ok) {
        await added.discard();
        return result;
      }
      const undo = async () => {
        const undone = await result.undo();
        if (undone.ok) await added.discard();
        return undone;
      };
      return { ...result, undo, count: added.ids.length };
    }

    // --- Enregistrement ------------------------------------------------------------------------------------------------

    /** Suit un geste jusqu'à son enregistrement ; `message` propose de l'annuler. Un geste abandonné ne renvoie rien. */
    async function track(saving, message = '') {
      pending += 1;
      failed = false;
      paintState();
      const result = await saving;
      pending -= 1;
      failed = Boolean(result) && !result.ok;
      if (result?.ok && result.undo && message) opts.offerUndo(message, result, refresh);
      if (!result?.ok) drawn = ''; // refusé ou abandonné : les champs reprennent la valeur enregistrée
      if (!pending) await refresh();
      return result;
    }

    function save(changes, message = 'Modification enregistrée') {
      if (isNew()) {
        Object.assign(current.draft, changes);
        paint();
        return undefined;
      }
      if (Object.entries(changes).every(([key, value]) => isSame(current.record[key], value))) return undefined;
      const before = current.record;
      current.record = { ...before, ...changes };
      return track(kind().save(current.id, changes, before), message);
    }

    function saveName() {
      const { nameKey } = kind();
      const name = byId('name').value.replace(/\s+/g, ' ').trim();
      if (!nameKey || !canEdit() || (!isNew() && name === kind().nameOf(current.record))) return;
      if (!name && !isNew()) {
        byId('name').value = kind().nameOf(current.record);
        opts.notify('Le nom ne peut pas être vide');
        return;
      }
      void save({ [nameKey]: name }, 'Nom modifié');
    }

    // --- Ouverture, fermeture ------------------------------------------------------------------------------------------

    async function open(type, id = '', { isBack = false } = {}) {
      if (current?.type === type && !isNew() && current.id === id) return refresh();
      turn += 1;
      const mine = turn;
      const found = await types[type].load(id);
      if (mine !== turn) return undefined;
      if (!found) {
        opts.notify('Cet élément n’existe plus');
        return undefined;
      }
      const from = current && !isNew() ? [current.type, current.id, kind().nameOf(current.record)] : null;
      const isInside = Boolean(from && root().contains(document.activeElement));
      const previous = path;
      finish();
      await begin({ type, id, record: found });
      path = isBack ? previous : isInside ? [...previous, from] : [];
      paint();
      byId('close').focus({ preventScroll: true });
      return undefined;
    }

    /** Nouvelle fiche : rien n'est enregistré avant « Créer ». */
    async function compose(type, values = {}) {
      turn += 1;
      finish();
      path = [];
      await begin({ type, id: '', draft: { ...types[type].blank(), ...values } });
      byId('name').focus();
    }

    async function begin(sheet) {
      if (document.activeElement !== document.body && !root().contains(document.activeElement)) opener = document.activeElement;
      await opts.closeOthers();
      current = sheet;
      drawn = '';
      failed = false;
      root().classList.remove('hidden', 'is-large');
      opts.setMenuCompact(true);
      byId('name').value = kind().nameOf(record());
      paint();
      byId('body').scrollTop = 0;
    }

    /** Termine la saisie en cours ; une création abandonnée reste récupérable. */
    function finish() {
      if (!current) return;
      if (root().contains(document.activeElement)) document.activeElement.blur();
      const sheet = current;
      kind().onClose?.();
      current = null;
      if (sheet.draft && types[sheet.type].nameOf(sheet.draft)) global.TaskMDAUI.showUndo(sheet.draft.id ? 'Modification abandonnée' : 'Création abandonnée', { undo: () => close().then(() => begin(sheet)) });
    }

    async function close() {
      if (!current) return;
      finish();
      hide();
    }
    function hide() {
      turn += 1;
      if (current) kind().onClose?.();
      current = null;
      path = [];
      root().classList.add('hidden');
      opts.setMenuCompact(false);
      if (document.activeElement === document.body) opener?.focus({ preventScroll: true });
    }

    function goBack() {
      const [type, id] = path.pop();
      void open(type, id, { isBack: true });
    }

    async function create() {
      if (pending) return;
      saveName();
      const { type, draft } = current;
      const problem = kind().check?.(draft) || (kind().nameOf(draft) ? null : ['name', 'Donnez un nom']);
      if (problem) {
        opts.notify(problem[1]);
        (problem[0] === 'name' ? byId('name') : document.getElementById(`side-${problem[0]}`))?.focus();
        return;
      }
      const result = await track(kind().create(draft), kind().createdMessage);
      if (!result?.ok || current?.draft !== draft) return;
      hide();
      if (result.id) await open(type, result.id);
    }

    /** Relit l'élément puis redessine ; la fiche se ferme s'il n'existe plus. */
    async function refresh() {
      if (!current || isNew()) return paint();
      const sheet = current;
      const found = await kind().load(sheet.id);
      if (current !== sheet) return undefined;
      if (!found) return hide();
      const wasShown = byId('name').value === kind().nameOf(sheet.record);
      sheet.record = found;
      if (wasShown) byId('name').value = kind().nameOf(found);
      return paint();
    }

    // --- Dessin --------------------------------------------------------------------------------------------------------

    function paintState() {
      const state = byId('state');
      const text = !current || isNew() || !kind().nameKey ? '' : pending ? 'Enregistrement…' : failed ? 'Non enregistré' : '';
      if (state.textContent !== text) state.textContent = text;
    }

    /** Une saisie commencée n'est jamais remplacée : le dessin attend que le champ soit quitté. */
    function isTyping() {
      const field = document.activeElement;
      return byId('body').contains(field) && field.matches('input:not([type="checkbox"]), textarea') && field.value !== field.defaultValue;
    }

    function paint() {
      if (!current) return;
      const type = kind();
      const isLocked = !canEdit() || !type.nameKey || type.canRename?.(record()) === false;
      byId('kind').textContent = !isNew() ? type.label : current.draft.id ? 'Modification' : type.newLabel;
      byId('back').classList.toggle('hidden', !path.length);
      if (path.length) byId('back').title = `Revenir à « ${path.at(-1)[2]} »`;
      byId('menu-button').classList.toggle('hidden', isNew() || !type.menu?.(record()).length);
      byId('large').setAttribute('aria-pressed', String(root().classList.contains('is-large')));
      byId('name').readOnly = isLocked;
      byId('name').placeholder = type.placeholder || '';
      byId('foot').classList.toggle('hidden', !isNew());
      byId('create').textContent = type.createLabel || 'Créer';
      byId('foot-text').textContent = type.footText || 'Le nom suffit. Le reste se complète quand vous voulez.';
      byId('notice').classList.toggle('hidden', canEdit() || !type.readOnlyText);
      byId('notice').innerHTML = `${icon('lock')} ${type.readOnlyText || ''}`;
      paintState();
      if (isTyping()) return;
      const html = type.render(record(), tools);
      if (html === drawn) return;
      const body = byId('main');
      const focused = body.contains(document.activeElement) ? document.activeElement.id : '';
      const opened = [...body.querySelectorAll('details[open][id]')].map(({ id }) => id);
      body.innerHTML = html;
      drawn = html;
      opened.forEach((id) => { const node = document.getElementById(id); if (node) node.open = true; });
      if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
      type.onPaint?.(record());
    }

    // --- Gestes --------------------------------------------------------------------------------------------------------

    const ACTIONS = {
      close: () => void close(),
      back: goBack,
      create: () => void create(),
      'pick-files': () => document.getElementById('side-files').click(),
      'drop-chosen'(draft, { dataset }) {
        draft.files = draft.files.filter((file, index) => index !== Number(dataset.value));
        paint();
      },
      large() {
        root().classList.toggle('is-large');
        paint();
      }
    };

    function onClick(event) {
      const button = event.target.closest('button');
      if (!button) return;
      const { dataset } = button;
      if ('menuAction' in dataset) void menu.run(dataset.menuAction);
      else if ('menu' in dataset) menu.fill(button, kind().menu(record()));
      else if (dataset.open) void open(dataset.open, dataset.value);
      else if (dataset.take) void save({ [dataset.take]: record()[dataset.take].filter((value) => value !== dataset.value) });
      else if (dataset.act) (kind().actions?.[dataset.act] || ACTIONS[dataset.act])(record(), button);
    }

    function addWords(input) {
      const key = input.dataset.word;
      const words = input.value.split(/[,;]/).map((word) => word.trim()).filter(Boolean);
      input.value = '';
      if (words.length) void save({ [key]: [...new Set([...(record()[key] || []), ...words])] });
    }

    function commit(input) {
      const { dataset } = input;
      if (input === byId('name')) saveName();
      else if (dataset.word) addWords(input);
      else if (dataset.input === 'files' && isNew()) chooseFiles(input);
      else if (dataset.input) kind().inputs[dataset.input](record(), input);
      else if (dataset.key) {
        const value = input.type === 'checkbox' ? input.checked : input.value.trim();
        if (input.type === 'date' && value && Number(value.slice(0, 4)) < 1900) return;
        void save({ [dataset.key]: value });
      }
    }

    function onKeydown(event) {
      const { target, key } = event;
      if (key === 'Enter' && !event.isComposing && target.matches('input:not([type="checkbox"], [type="date"]), #side-sheet-name')) {
        event.preventDefault();
        if (isNew() && target === byId('name')) void create();
        else if (target === byId('name')) target.blur();
        else {
          const { value } = target;
          commit(target);
          if (target.value === value) target.defaultValue = value; // déjà enregistré : ne plus l'être en quittant le champ
        }
      }
    }

    function bindDom() {
      root().addEventListener('click', (event) => { if (current) onClick(event); });
      global.TaskMDAUI.bindFields(root(), (field) => { if (current) commit(field); }, ['date']);
      root().addEventListener('input', ({ target }) => { if (current && target.dataset.live) kind().inputs[target.dataset.live](record(), target); });
      root().addEventListener('keydown', (event) => { if (current) onKeydown(event); });
      // Un fichier se dépose n'importe où sur une fiche qui en accepte ; il suit le même chemin qu'un fichier choisi.
      global.TaskMDALibrary.bindFileDrop(root(), (files) => {
        const input = document.getElementById('side-files');
        const list = new DataTransfer();
        files.forEach((file) => list.items.add(file));
        input.files = list.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }, () => Boolean(current && document.getElementById('side-files')));
      root().addEventListener('focusout', () => setTimeout(paint, 0));
      document.addEventListener('visibilitychange', () => {
        if (current && document.visibilityState === 'hidden' && root().contains(document.activeElement)) document.activeElement.blur();
      });
    }

    const tools = { ...fields, block, facts, folded, link, field, datalist, icon, escapeHtml, textButton, iconButton, fileZone, chosenFiles, isNew, track, save, paint };

    return {
      bindDom, open, compose, close, refresh, track, saveWithFiles, addTypes: (added) => Object.assign(types, added),
      /** Sorte et identifiant de la fiche affichée. */
      getShown: () => (current ? { type: current.type, id: current.id } : null)
    };
  }

  global.TaskMDASideSheet = { createModule };
}(window));
