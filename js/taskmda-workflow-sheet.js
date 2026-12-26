/**
 * Fiche Workflow, à côté de la liste : la même pour un service, un agent, un processus, une tâche ou un logiciel.
 * Chaque champ est enregistré aussitôt. Les règles sont dans `taskmda-workflow.js`.
 */
(function (global) {
  'use strict';

  const { TYPES, FIELDS, STATUS_CODES, BLANK, CODES, idList, labelOf, optionsOf, actionLabel, targetOf, isListKind, isEmpty, fieldOf, isSame, toYmd, formatDay, today, inDays, countOf, nameList, normalize } = global.TaskMDAWorkflow;
  const { createMenu, icon, escapeHtml, optionsHtml, textButton, iconButton, tag, details, newLabel } = global.TaskMDAWorkflowScreen;
  const NAME_DELAY = 900;
  const TEXT_DELAY = 10000; // le mode opératoire part dans le dossier partagé à chaque enregistrement
  const HISTORY_SIZE = 5;
  const STEP_ICONS = { action: 'play_arrow', validation: 'verified', decision: 'call_split', notification: 'notifications', input: 'login', output: 'logout' };
  const RGPD_TYPES = { task: 'workflowTask', software: 'workflowSoftware', process: 'workflowProcess', procedure: 'workflowProcedure' };

  const byId = (name) => document.getElementById(`workflow-sheet-${name}`);
  const isBlankText = (html) => !String(html || '').replace(/<(?!img|iframe|video)[^>]*>|&nbsp;|\s/g, '');
  const toOptions = (choices) => choices.map(([value, label]) => ({ value, label }));
  const codeOptions = (kind) => toOptions(Object.entries(CODES[kind]));

  function createModule(flow, opts) {
    const { rows, get, nameOf, nameIn } = flow;
    const { screen } = opts;
    const { people, link, badge, beneficiary, describeChange, settle } = screen.parts;
    const menu = createMenu('workflow-sheet-menu');

    // { kind, id, draft, added, chosen, source, showsAll, rgpd } ; `draft` : fiche pas encore créée
    let current = null;
    let path = []; // fiches d'où l'on vient
    let opener = null; // reprend le clavier à la fermeture
    let pending = 0; // enregistrements en cours
    let failed = false;
    let shownName = '';
    let savedText = ''; // texte de l'éditeur au dernier enregistrement
    let shownText = ''; // texte de la fiche, tel qu'affiché
    let typed = null; // date en cours de frappe
    let dragged = '';
    let nameTimer = 0;
    let textTimer = 0;
    let paintTimer = 0;
    let focusNext = '';
    let gestures = [];
    const drawn = new Map();

    const row = () => current.draft || get(current.kind, current.id);
    const isNew = () => Boolean(current.draft);
    const nameKey = () => TYPES[current.kind].name;
    const canEdit = () => flow.canEdit();
    const read = (key) => (isNew() ? row()[key] : flow.read(current.kind, row(), key));
    const gesture = (run) => `data-run="${gestures.push(run) - 1}"`;
    const off = () => (canEdit() ? '' : ' disabled');

    // --- Enregistrement ------------------------------------------------------------------------------------------------

    /** Suit un geste jusqu'à son enregistrement, avec « Annuler ». */
    async function track(saving) {
      pending += 1;
      failed = false;
      paintState();
      const result = await settle(saving);
      pending -= 1;
      failed = !result.ok;
      render();
      return result;
    }

    function save(key, value, message = '') {
      if (isNew()) {
        current.draft[key] = value;
        render();
        return;
      }
      if (isSame(read(key), value)) return;
      void track(flow.change(current.kind, current.id, { [key]: value }, message));
    }

    function saveName() {
      clearTimeout(nameTimer);
      nameTimer = 0;
      const field = byId('name');
      if (!current || field.value === shownName) return;
      const name = field.value.replace(/\s+/g, ' ').trim();
      if (!name && !isNew()) {
        showName();
        opts.notify('Le nom ne peut pas être vide');
        return;
      }
      shownName = field.value;
      save(nameKey(), name, 'Nom modifié');
    }

    function showName() {
      byId('name').value = nameIn(current.kind, row());
      shownName = byId('name').value;
    }

    const hasText = () => current.kind === 'procedure';
    function noteTextInput() {
      clearTimeout(textTimer);
      textTimer = setTimeout(saveText, TEXT_DELAY);
      paintState();
      render();
    }
    function saveText() {
      clearTimeout(textTimer);
      textTimer = 0;
      if (!current || !hasText() || !canEdit()) return;
      const html = opts.editor.read();
      if (html === savedText) return;
      savedText = html;
      shownText = isBlankText(html) ? '' : html;
      if (isNew()) current.draft.wikiBodyHtml = shownText;
      else void track(flow.change(current.kind, current.id, { wikiBodyHtml: shownText }).then(({ message, ...result }) => result)); // enregistré au fil de la frappe, sans annonce
    }
    function showText() {
      shownText = row().wikiBodyHtml || '';
      const html = opts.sanitizeHtml(shownText);
      if (canEdit()) {
        opts.editor.write(html);
        opts.editor.watch(noteTextInput);
        clearTimeout(textTimer);
        textTimer = 0;
        savedText = opts.editor.read();
      }
      showReading(html);
    }
    /** Texte à lire, où `[[Nom]]` et `[[Nom|Libellé]]` ouvrent une procédure. */
    function showReading(html) {
      byId('text').innerHTML = html ? html.replace(/\[\[([^\]|<]+)(?:\|([^\]<]+))?\]\]/g, (_, name, label) => `<button type="button" class="home-link" data-procedure="${name.replace(/"/g, '&quot;')}" data-action-utility="excluded">${label || name}</button>`) : '<p>Ce mode opératoire est vide.</p>';
    }

    // --- Ouverture, fermeture ------------------------------------------------------------------------------------------

    async function open(kind, id, { isBack = false } = {}) {
      if (!get(kind, id)) {
        opts.notify('Cet élément n’existe plus');
        return;
      }
      if (current?.id === id) return;
      const from = current && !isNew() ? [current.kind, current.id] : null;
      const isInside = Boolean(from && document.getElementById('workflow-sheet').contains(document.activeElement));
      const previous = path;
      await finish();
      await begin({ kind, id });
      path = isBack ? previous : from && isInside ? [...previous, from] : [];
      paint();
      byId('close').focus({ preventScroll: true });
      void refreshRgpd();
    }

    /** Nouvelle fiche : le nom suffit, rien n'est enregistré avant « Créer ». */
    async function compose(kind, values = {}) {
      if (!canEdit()) {
        opts.notify('Lecture seule : l’administrateur et les gestionnaires Workflow peuvent modifier');
        return;
      }
      await finish();
      path = [];
      const lists = Object.fromEntries(FIELDS[kind].filter(([, , sort]) => isListKind(sort)).map(([key]) => [key, []]));
      await begin({ kind, id: '', draft: { ...lists, ...JSON.parse(JSON.stringify(BLANK[kind] || {})), ...values } });
      byId('name').focus();
    }

    async function begin(sheet) {
      const root = document.getElementById('workflow-sheet');
      if (document.activeElement !== document.body && !root.contains(document.activeElement)) opener = document.activeElement;
      await opts.closeOthers();
      current = { added: new Set(), chosen: '', source: '', showsAll: false, rgpd: null, isReading: false, ...sheet };
      drawn.clear();
      failed = false;
      byId('name').readOnly = !canEdit();
      byId('body').scrollTop = 0;
      root.classList.remove('hidden');
      root.classList.toggle('is-large', sheet.kind === 'process' && !sheet.draft);
      opts.setMenuCompact(true);
      byId('text-block').classList.toggle('hidden', !hasText());
      showName();
      if (hasText()) showText();
      paint();
    }

    /** Termine la saisie en cours ; une création abandonnée reste récupérable. */
    async function finish() {
      if (!current) return;
      const sheet = current;
      if (document.getElementById('workflow-sheet').contains(document.activeElement)) document.activeElement.blur();
      saveName();
      saveText();
      current = null;
      if (sheet.draft && nameIn(sheet.kind, sheet.draft)) global.TaskMDAUI.showUndo('Création abandonnée', { undo: () => close().then(() => begin(sheet)) });
    }

    async function close() {
      if (!current) return;
      await finish();
      hide();
    }
    function hide() {
      current = null;
      path = [];
      document.getElementById('workflow-sheet').classList.add('hidden');
      opts.setMenuCompact(false);
      if (document.activeElement === document.body) opener?.focus({ preventScroll: true });
    }

    function goBack() {
      const [kind, id] = path.pop();
      if (get(kind, id)) void open(kind, id, { isBack: true });
      else if (path.length) goBack();
      else paint();
    }

    async function create() {
      saveName();
      saveText();
      const { kind, draft, processId } = current;
      if (!nameIn(kind, draft)) {
        opts.notify('Donnez un nom');
        byId('name').focus();
        return;
      }
      const result = await track(kind === 'template' && processId ? flow.createTemplate(processId, { ...draft, status: 'draft' }) : flow.create(kind, draft));
      if (!result.ok || current?.draft !== draft) return;
      hide();
      if (kind !== 'task') await open(kind, result.id);
    }

    /** Redessine avec les données à jour ; la fiche se ferme si son élément n'existe plus. */
    function refresh() {
      if (!current) return;
      if (!row()) {
        hide();
        return;
      }
      // Le texte d'un collègue remplace le nôtre seulement si rien n'est en cours de saisie.
      if (hasText() && !isNew() && !textTimer && !pending && (row().wikiBodyHtml || '') !== shownText && !byId('text-block').contains(document.activeElement)) showText();
      render();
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
      if (!current || !row()) return;
      const { kind } = current;
      gestures = [];
      byId('kind').textContent = isNew() ? newLabel(kind) : TYPES[kind].label;
      byId('back').classList.toggle('hidden', !path.length);
      if (path.length) byId('back').title = `Revenir à « ${nameOf(...path.at(-1))} »`;
      byId('menu-button').classList.toggle('hidden', isNew());
      byId('foot').classList.toggle('hidden', !isNew());
      byId('foot-text').textContent = kind === 'task' ? 'Le nom suffit.' : 'Le nom suffit. Le reste se complète quand vous voulez.';
      byId('large').setAttribute('aria-pressed', String(document.getElementById('workflow-sheet').classList.contains('is-large')));
      if (document.activeElement !== byId('name') && byId('name').value === shownName) showName();
      paintState();
      draw('notice', canEdit() ? '' : `<p>${icon('lock')} Lecture seule. L’administrateur et les gestionnaires Workflow peuvent modifier.</p>`);
      draw('main', isNew() ? '' : MAIN[kind]?.(row()) || '');
      draw('infos', renderFields());
      draw('parts', isNew() ? '' : PARTS[kind]?.(row()) || '');
      draw('more', renderMore());
      draw('links', isNew() ? '' : renderCitedBy() + renderHistory());
      draw('rgpd', isNew() ? '' : renderRgpd());
      if (hasText()) paintText();
      if (focusNext) byId(focusNext)?.focus({ preventScroll: true });
      focusNext = '';
    }

    /** Remplace un bloc s'il a changé, sans effacer une saisie en cours ni perdre le focus. */
    function draw(name, html) {
      if (drawn.get(name) === html) return;
      const block = byId(name);
      const active = block.contains(document.activeElement) ? document.activeElement : null;
      if (active && 'defaultValue' in active && active.type !== 'checkbox' && active.value !== active.defaultValue) return;
      drawn.set(name, html);
      global.TaskMDAUI.patchHtml(block, html);
      block.classList.toggle('hidden', !html);
      if (active?.id && document.activeElement !== active) document.getElementById(active.id)?.focus({ preventScroll: true });
    }

    function paintState() {
      if (!current) return;
      let [name, label] = ['check', 'Enregistré'];
      if (!canEdit()) [name, label] = ['lock', 'Lecture seule'];
      else if (pending) [name, label] = ['sync', 'Enregistrement'];
      else if (nameTimer || textTimer) [name, label] = ['edit', 'Saisie en cours'];
      else if (failed) [name, label] = ['error', 'Non enregistré'];
      else if (isNew()) [name, label] = ['edit', 'Pas encore créé'];
      const state = byId('state');
      if (state.dataset.label === label) return;
      state.dataset.label = label;
      state.innerHTML = `${icon(name)}<span>${label}</span>`;
    }

    function paintText() {
      const isReading = current.isReading || !canEdit();
      byId('editor').classList.toggle('hidden', isReading);
      byId('text').classList.toggle('hidden', !isReading);
      byId('version').textContent = isNew() ? '' : `Version ${row().version || 1}`;
      byId('text-tools').classList.toggle('hidden', !canEdit());
      byId('reading').textContent = isReading ? 'Modifier' : 'Lire';
      const headings = [...(isReading ? byId('text') : opts.editor.getElement()).querySelectorAll('h1, h2, h3')].map((node) => node.textContent.trim());
      draw('contents', headings.filter(Boolean).length > 1 ? `<strong>Sommaire</strong>${headings.map((title, index) => (title ? textButton(escapeHtml(title), `data-heading="${index}"`) : '')).join('')}` : '');
    }

    const block = (title, body, extra = '') => `<section class="home-block"><div class="home-block-head"><h2>${title}</h2>${extra}</div>${body}</section>`;
    const counted = (title, count) => `${title} <span class="flow-count">${count}</span>`;
    const action = (label, run, className = '') => (canEdit() ? `<button type="button" class="${className || 'home-link'}" data-action-utility="excluded" ${gesture(run)}>${label}</button>` : '');
    const mainAction = (label, run) => action(label, run, 'btn-primary project-main-btn');
    const adder = (label, run) => (canEdit() ? `<button type="button" class="project-chip" data-action-utility="excluded" ${gesture(run)}>${icon('add')}${label}</button>` : '');
    const cross = (label, run) => (canEdit() ? iconButton('close', `Supprimer ${label}`, gesture(run)) : '');
    const menuButton = (name, value, label) => iconButton('more_horiz', label, `data-menu="${name}" data-value="${escapeHtml(value)}" popovertarget="workflow-sheet-menu"`);
    const table = (heads, lines, empty) => (lines.length ? `<div class="flow-scroll"><table class="flow-table"><thead><tr>${heads.map((head) => `<th>${head}</th>`).join('')}</tr></thead><tbody>${lines.map((cells) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : `<p class="task-sheet-empty">${empty}</p>`);

    // --- Champs --------------------------------------------------------------------------------------------------------

    const info = (label, key, content) => `<div class="task-sheet-info"><div class="task-sheet-label">${key ? `<label for="workflow-sheet-${key}">${label}</label>` : `<span>${label}</span>`}</div>${content}</div>`;
    /** `items` : `[valeur, libellé, sorte]` ; la sorte rend le libellé cliquable. */
    function pills(key, items) {
      return items.length ? `<ul class="sheet-pills">${items.map(([value, label, kind]) => `<li>${kind ? `<button type="button" class="sheet-pill-open" data-open="${kind}:${escapeHtml(value)}" data-action-utility="excluded">${escapeHtml(label)}</button>` : `<span>${escapeHtml(label)}</span>`}${canEdit()
        ? `<button type="button" data-take="${key}" data-value="${escapeHtml(value)}" data-action-utility="excluded" aria-label="Retirer ${escapeHtml(label)}" title="Retirer">${icon('close')}</button>` : ''}</li>`).join('')}</ul>` : '';
    }
    const picker = (key, label, choices) => (canEdit() && choices.length ? `<select id="workflow-sheet-${key}" class="project-input" data-put="${key}" aria-label="Ajouter : ${label.toLowerCase()}"><option value="">Ajouter</option>${optionsHtml(choices)}</select>` : '');
    const byLabel = (choices) => choices.sort((a, b) => String(a[1]).localeCompare(String(b[1]), 'fr'));
    const choicesOf = (kind) => byLabel(flow.list(kind).filter((item) => item.id !== current.id).map((item) => [item.id, nameIn(kind, item) || 'Sans nom']));

    // Éléments d'autres rubriques : `[clé, nom]`. Une unité de Workflow est aussi un groupe commun.
    const listOutside = (store, id, name) => rows[store].map((item) => [String(item[id]), item[name] || 'Sans nom']);
    const OUTSIDE = {
      docs: () => listOutside('globalDocs', 'id', 'name'),
      tasks: () => listOutside('globalTasks', 'id', 'title'),
      themes: () => listOutside('globalThemes', 'themeKey', 'name'),
      groups: () => [...['community', 'service', 'group'].flatMap((kind) => choicesOf(kind).map(([id, name]) => [`${kind}:${id}`, `${TYPES[kind].label} ${name}`])), ...listOutside('globalGroups', 'groupKey', 'name')]
    };

    function renderField([key, label, sort]) {
      const value = read(key);
      const target = targetOf(sort);
      const select = (choices, chosen = value) => `<select id="workflow-sheet-${key}" class="project-input" data-key="${key}"${off()}>${optionsHtml(choices, chosen)}</select>`;
      const input = (type, extra = '') => info(label, key, `<input type="${type}" id="workflow-sheet-${key}" class="project-input" data-key="${key}" value="${escapeHtml(value ?? '')}"${extra}${off()}>`);
      if (OUTSIDE[sort]) {
        const ids = idList(value);
        const all = OUTSIDE[sort]();
        return info(label, key, pills(key, ids.map((one) => [one, all.find(([known]) => known === one)?.[1] || 'Élément supprimé'])) + picker(key, label, byLabel(all.filter(([known]) => !ids.includes(known)))));
      }
      if (target && isListKind(sort)) {
        const ids = idList(value);
        return info(label, key, (pills(key, ids.map((id) => [id, nameOf(target, id) || 'Élément supprimé', get(target, id) && target])) || (canEdit() ? '' : '<p class="task-sheet-empty">Aucun</p>')) + picker(key, label, choicesOf(target).filter(([id]) => !ids.includes(id))));
      }
      if (target) {
        const free = target === 'jobTitle' ? choicesOf(target).filter(([id]) => id === value || get(target, id).active !== false) : choicesOf(target);
        const known = !value || get(target, value) || String(value).startsWith('user:') ? free : [[value, 'Élément supprimé'], ...free];
        // Un membre de NEXUS sans fiche agent peut être responsable : sa fiche est créée, sans aucun droit.
        const members = sort === 'owner' ? flow.listUsers().filter(([userId]) => !rows.agents.some((agent) => agent.metadata?.userId === userId)) : [];
        return info(label, key, `<div class="flow-linked"><select id="workflow-sheet-${key}" class="project-input" data-key="${key}"${off()}>${optionsHtml([['', 'Aucun'], ...known], value)}${members.length ? `<optgroup label="Autres membres de NEXUS">${optionsHtml(members.map(([userId, name]) => [`user:${userId}`, name]), value)}</optgroup>` : ''}</select>${get(target, value) ? iconButton('arrow_forward', `Ouvrir ${nameOf(target, value)}`, `data-open="${target}:${escapeHtml(value)}"`) : ''}</div>`);
      }
      if (sort.startsWith('=')) {
        const choices = optionsOf(sort.slice(1), value);
        return info(label, key, select(value ? choices : [['', 'Non précisé'], ...choices]));
      }
      if (sort === 'account') return info(label, key, select([['', 'Aucun'], ...flow.listUsers(), ...(value && !flow.listUsers().some(([userId]) => userId === value) ? [[value, flow.userName(value) || value]] : [])]));
      if (sort === 'bool') return `<label class="sheet-switch"><input type="checkbox" role="switch" id="workflow-sheet-${key}" class="settings-switch" data-key="${key}"${value ? ' checked' : ''}${off()}><span>${label}</span></label>`;
      if (sort === 'words') return info(label, canEdit() ? key : '', pills(key, idList(value).map((word) => [word, word])) + (canEdit() ? `<input id="workflow-sheet-${key}" class="project-input" data-word="${key}" placeholder="Écrire, puis Entrée" autocomplete="off">` : ''));
      if (sort === 'long') return info(label, key, `<textarea id="workflow-sheet-${key}" class="project-input" data-key="${key}" rows="2"${off()}>${escapeHtml(value || '')}</textarea>`);
      return input({ number: 'number', date: 'date', color: 'color' }[sort] || 'text', sort === 'number' ? ' min="0"' : '');
    }

    const isShown = ([key, , , presence]) => !presence || current.added.has(key) || (presence === '+' && !isEmpty(read(key)) && !(key === 'title' && current.kind === 'agent' && row().titleRefId));
    function renderFields() {
      const { kind } = current;
      const source = isNew() && kind === 'template' && rows.processes.length ? info('Partir d’un processus', 'source', `<select id="workflow-sheet-source" class="project-input" data-source>${optionsHtml([['', 'Un modèle vide'], ...choicesOf('process')], current.processId)}</select>`) : '';
      const parent = kind === 'step' && get('process', row().processId) ? `<p class="task-sheet-empty">Dans le processus ${link('process', row().processId, 'home-link')}</p>` : '';
      return `<div class="flow-fields">${parent}${source}${FIELDS[kind].filter(isShown).map(renderField).join('')}</div>`;
    }
    function renderMore() {
      const rest = canEdit() ? FIELDS[current.kind].filter((field) => !isShown(field)) : [];
      return rest.length ? `<div class="home-block-head"><h2>Ajouter une information</h2></div><div class="sheet-additions">${rest.map(([key, label]) => `<button type="button" class="project-chip" data-add="${key}" data-action-utility="excluded">${icon('add')}<span>${label}</span></button>`).join('')}</div>` : '';
    }

    // --- Schéma d'un processus ------------------------------------------------------------------------------------------

    const STEP = { width: 156, height: 60, across: 206, down: 104 };
    /** Étapes en colonnes, dans l'ordre des liaisons ; une étape sans liaison garde son rang. */
    function placeSteps(steps, flows) {
      const order = new Map(steps.map((step, index) => [step.id, index]));
      const columns = new Map();
      steps.forEach((step, index) => {
        const before = flows.filter((item) => item.toStepId === step.id && order.get(item.fromStepId) < index).map((item) => (columns.get(item.fromStepId) ?? 0) + 1);
        const isAlone = !flows.some((item) => item.fromStepId === step.id || item.toStepId === step.id);
        columns.set(step.id, isAlone ? index : Math.max(0, ...before));
      });
      const used = new Map();
      return new Map(steps.map((step) => {
        const column = columns.get(step.id);
        const line = used.get(column) || 0;
        used.set(column, line + 1);
        return [step.id, [column * STEP.across, line * STEP.down + 24]];
      }));
    }
    /** Tracé d'une liaison et place de son texte ; un retour en arrière passe au-dessus ou au-dessous des étapes. */
    function traceFlow([ax, ay], [bx, by]) {
      const { width, height } = STEP;
      if (bx > ax) {
        const [x1, y1, x2, y2] = [ax + width, ay + height / 2, bx, by + height / 2];
        const half = (x2 - x1) / 2;
        return { path: `M ${x1} ${y1} C ${x1 + half} ${y1}, ${x2 - half} ${y2}, ${x2 - 3} ${y2}`, x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
      }
      if (ay === by) {
        const [x1, x2, top] = [ax + width / 2, bx + width / 2, ay - 20];
        return { path: `M ${x1} ${ay} C ${x1} ${top}, ${x2} ${top}, ${x2} ${by - 3}`, x: (x1 + x2) / 2, y: ay - 14 };
      }
      const [x1, y1, x2, y2] = [ax + width / 2, ay + (by < ay ? 0 : height), bx + width / 2, by + (by < ay ? height : 0)];
      return { path: `M ${x1} ${y1} C ${x1} ${(y1 + y2) / 2}, ${x2} ${(y1 + y2) / 2}, ${x2} ${y2}`, x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
    }

    function renderDrawing(steps, flows) {
      const places = placeSteps(steps, flows);
      const width = Math.max(...[...places.values()].map(([x]) => x)) + STEP.width;
      const height = Math.max(...[...places.values()].map(([, y]) => y)) + STEP.height + 24;
      const drawnFlows = flows.filter((item) => places.has(item.fromStepId) && places.has(item.toStepId)).map((item) => ({ item, ...traceFlow(places.get(item.fromStepId), places.get(item.toStepId)) }));
      const chosenClass = (id) => (current.chosen === id ? ' is-chosen' : '');
      return `<div class="flow-scroll"><div class="flow-schema" style="width:${width}px;height:${height}px">
        <svg width="${width}" height="${height}" aria-hidden="true"><defs><marker id="workflow-arrow" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8 z"></path></marker></defs>${drawnFlows.map(({ item, path: line }) => `<path class="flow-line-path is-${escapeHtml(item.flowType || 'sequence')}${chosenClass(item.id)}" d="${line}" marker-end="url(#workflow-arrow)"></path>`).join('')}</svg>
        ${drawnFlows.map(({ item, x, y }) => `<button type="button" id="workflow-sheet-flow-${escapeHtml(item.id)}" class="flow-word${chosenClass(item.id)}" data-pick="${escapeHtml(item.id)}" data-action-utility="excluded" aria-pressed="${current.chosen === item.id}" style="left:${x}px;top:${y}px" aria-label="Liaison de ${escapeHtml(nameOf('step', item.fromStepId))} à ${escapeHtml(nameOf('step', item.toStepId))}" title="${escapeHtml(labelOf('flowType', item.flowType || 'sequence'))}">${escapeHtml(item.label || item.condition || '') || '<i></i>'}</button>`).join('')}
        ${steps.map((step) => { const [x, y] = places.get(step.id); return `<button type="button" id="workflow-sheet-step-${escapeHtml(step.id)}" class="flow-step${chosenClass(step.id)}${current.source && current.source !== step.id ? ' is-possible' : ''}" data-pick="${escapeHtml(step.id)}" data-step="${escapeHtml(step.id)}" data-action-utility="excluded" aria-pressed="${current.chosen === step.id}" draggable="${canEdit()}" style="left:${x}px;top:${y}px">
          <small>${icon(STEP_ICONS[step.stepType] || 'play_arrow')}${escapeHtml(labelOf('stepType', step.stepType || 'action'))}</small><b>${escapeHtml(nameIn('step', step))}</b><small class="${flow.isAssigned(step) ? '' : 'is-late'}">${escapeHtml(nameOf('role', step.roleId) || nameOf('agent', step.ownerAgentId) || 'Sans rôle')}</small></button>`; }).join('')}
      </div></div>`;
    }

    const partField = (label, content) => `<label class="project-field">${label}${content}</label>`;
    const partSelect = (label, key, choices, value) => partField(label, `<select id="workflow-sheet-part-${key}" class="project-input" data-part-key="${key}"${off()}>${optionsHtml(choices, value)}</select>`);
    const partInput = (label, key, value, type = 'text') => partField(label, `<input type="${type}" id="workflow-sheet-part-${key}" class="project-input" data-part-key="${key}" value="${escapeHtml(value ?? '')}"${type === 'number' ? ' min="0"' : ''}${off()}>`);

    function renderChosen(steps, flows) {
      const step = steps.find(({ id }) => id === current.chosen);
      const chosenFlow = flows.find(({ id }) => id === current.chosen);
      if (current.source) return `<p class="flow-hint">${icon('ads_click')}<span>Cliquez l’étape qui suit « ${escapeHtml(nameOf('step', current.source))} ».</span>${action('Annuler', () => { current.source = ''; render(); })}</p>`;
      if (step) {
        return `<div class="flow-chosen"><div class="flow-fields">${partInput('Étape', 'title', step.title)}${partSelect('Type', 'stepType', optionsOf('stepType', step.stepType), step.stepType || 'action')}${partSelect('Rôle attendu', 'roleId', [['', 'Aucun'], ...choicesOf('role')], step.roleId)}${partSelect('Agent, facultatif', 'ownerAgentId', [['', 'Aucun'], ...choicesOf('agent')], step.ownerAgentId)}${partInput('Durée, en minutes', 'estimatedDurationMinutes', step.estimatedDurationMinutes, 'number')}</div>
          <div class="project-tools">${action('Relier à une étape', () => { current.source = step.id; render(); })}${textButton('Toute la fiche', `data-open="step:${escapeHtml(step.id)}"`)}${canEdit() ? menuButton('step', step.id, `Actions : ${nameIn('step', step)}`) : ''}</div></div>`;
      }
      if (chosenFlow) {
        const choices = steps.map(({ id, title }) => [id, title]);
        return `<div class="flow-chosen"><div class="flow-fields">${partSelect('De', 'fromStepId', choices, chosenFlow.fromStepId)}${partSelect('Vers', 'toStepId', choices, chosenFlow.toStepId)}${partSelect('Type', 'flowType', optionsOf('flowType', chosenFlow.flowType), chosenFlow.flowType || 'sequence')}${partInput('Texte sur la flèche', 'label', chosenFlow.label)}${partInput('Condition', 'condition', chosenFlow.condition)}</div>
          <div class="project-tools">${action('Supprimer la liaison', () => track(flow.removeFlow(chosenFlow.id)))}</div></div>`;
      }
      return steps.length > 1 && canEdit() ? '<p class="task-sheet-empty">Cliquez une étape ou une flèche pour la modifier. Glissez une étape sur une autre pour les relier.</p>' : '';
    }

    const formatMinutes = (minutes) => (minutes >= 60 ? `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${String(minutes % 60).padStart(2, '0')}` : ''}` : `${minutes} min`);
    function renderSteps(process) {
      const steps = flow.stepsOf(process.id);
      const flows = flow.flowsOf(process.id);
      const minutes = steps.reduce((sum, step) => sum + (Number(step.estimatedDurationMinutes) || 0), 0);
      const tools = `<div class="project-tools">${minutes ? `<span class="task-sheet-empty">Environ ${formatMinutes(minutes)}</span>` : ''}${canEdit() ? `<button type="button" id="workflow-sheet-add-step" class="project-chip" data-menu="add-step" data-value="${escapeHtml(process.id)}" popovertarget="workflow-sheet-menu" data-action-utility="excluded">${icon('add')}Étape</button>${steps.length > 1 ? menuButton('schema', process.id, 'Actions sur tout le schéma') : ''}` : ''}</div>`;
      return block(counted('Étapes', steps.length), (steps.length ? renderDrawing(steps, flows) : '<p class="task-sheet-empty">Ajoutez une première étape : elles se relient toutes seules, dans l’ordre.</p>') + renderChosen(steps, flows), tools);
    }

    function savePart(key, value) {
      const { chosen } = current;
      if (get('step', chosen)) {
        if (key === 'title' && !value) {
          opts.notify('Le nom ne peut pas être vide');
          drawn.delete('main');
          render();
        } else void track(flow.change('step', chosen, { [key]: key === 'estimatedDurationMinutes' ? Number(value) || 0 : value || (key === 'title' ? '' : null) }));
      } else void track(flow.changeFlow(chosen, { [key]: value }));
    }

    async function choosePart(saving) {
      const result = await track(saving);
      if (!result.ok || !current) return;
      Object.assign(current, { chosen: result.id || '', source: '' });
      render('part-title');
    }

    function pick(id) {
      if (current.source && get('step', id)) {
        void choosePart(flow.linkSteps(current.source, id));
        return;
      }
      current.chosen = current.chosen === id ? '' : id;
      render();
    }

    // --- Validation d'un processus --------------------------------------------------------------------------------------

    function renderValidation(process) {
      const validation = flow.validationOf(process);
      const given = (level) => validation.approvers.filter((entry) => entry.level === level);
      const levels = validation.levelRules.map(({ level, requiredRoleIds, quorum }) => {
        const approvals = given(level);
        const isDone = level <= validation.level;
        return `<li>${icon(isDone ? 'check_circle' : 'radio_button_unchecked', isDone ? 'flow-done' : '')}<div><strong>Niveau ${level}</strong> : ${escapeHtml(nameList(requiredRoleIds.map((id) => nameOf('role', id)).filter(Boolean)) || 'toute personne habilitée')}
          <p class="project-task-details">${approvals.length ? escapeHtml(approvals.map(({ byUserId, at }) => `${flow.userName(byUserId) || 'Membre inconnu'}, ${formatDay(toYmd(new Date(at))).toLowerCase()}`).join(' ; ')) : `${countOf(quorum, 'accord')} à donner`}</p></div></li>`;
      }).join('');
      const decide = (label, run, className) => `<button type="button" class="${className}" data-action-utility="excluded" ${gesture(() => track(run(process.id)))}>${label}</button>`;
      const decisions = [
        ['draft', 'paused'].includes(process.status || 'draft') && mainAction('Soumettre en revue', () => track(flow.submitProcess(process.id))),
        flow.canReject(process) && decide('Refuser', flow.rejectProcess, 'home-link'),
        flow.canApprove(process) && decide(`Approuver le niveau ${flow.nextLevelOf(validation)}`, flow.approveProcess, 'btn-primary project-main-btn')
      ].filter(Boolean).join('');
      return block('Validation', `<ul class="flow-links">${levels}</ul>${decisions ? `<div class="project-tools">${decisions}</div>` : ''}${process.status === 'review' && !flow.canApprove(process) ? '<p class="task-sheet-empty">Votre accord n’est pas attendu à ce niveau.</p>' : ''}${canEdit() ? renderRules(validation) : ''}`, tag('processStatus', process.status || 'draft'));
    }

    function renderRules({ levelRules, mode }) {
      return `<details class="flow-rules"><summary>Modifier les règles</summary><div class="flow-fields">
        ${levelRules.map(({ requiredRoleIds, quorum }, index) => `<div class="flow-level"><strong>Niveau ${index + 1}</strong><label>Accords <input type="number" min="1" class="project-input" id="workflow-sheet-quorum-${index}" data-quorum="${index}" value="${quorum}"></label>${levelRules.length > 1 ? iconButton('close', `Retirer le niveau ${index + 1}`, gesture(() => track(flow.changeRules(current.id, (rules) => rules.levelRules.splice(index, 1), 'Niveau retiré')))) : ''}
          <div class="flow-level-roles">${requiredRoleIds.length ? `<ul class="sheet-pills">${requiredRoleIds.map((id) => `<li><span>${escapeHtml(nameOf('role', id) || 'Rôle supprimé')}</span>${iconButton('close', `Retirer ${nameOf('role', id)}`, gesture(() => changeRoles(index, (ids) => ids.filter((roleId) => roleId !== id))))}</li>`).join('')}</ul>` : ''}
          <select class="project-input" id="workflow-sheet-role-${index}" data-role-level="${index}" aria-label="Rôle qui approuve le niveau ${index + 1}"><option value="">Ajouter un rôle</option>${optionsHtml(choicesOf('role').filter(([id]) => !requiredRoleIds.includes(id)))}</select></div></div>`).join('')}
        <div>${action('Ajouter un niveau', () => track(flow.changeRules(current.id, (rules) => rules.levelRules.push({ requiredRoleIds: [], quorum: 1 }), 'Niveau ajouté')))}</div>
        <label class="sheet-switch"><input type="checkbox" role="switch" class="settings-switch" id="workflow-sheet-mode" data-mode${mode === 'sequential' ? ' checked' : ''}><span>Un niveau après l’autre<small>Le suivant attend que le précédent soit complet.</small></span></label></div></details>`;
    }
    const changeRoles = (index, modify) => track(flow.changeRules(current.id, (rules) => { rules.levelRules[index].requiredRoleIds = modify(rules.levelRules[index].requiredRoleIds); }));

    // --- Blocs propres à une sorte --------------------------------------------------------------------------------------

    /** Pose les questions d'un élément à ajouter, puis l'enregistre. */
    async function askThen(title, fields, run, confirmLabel = 'Ajouter') {
      const answer = await global.TaskMDAUI.ask({ title, fields, confirmLabel });
      if (answer) await track(run(answer));
    }
    const choice = (name, label, options, value) => ({ name, label, type: 'select', options, value: value ?? options[0]?.value, required: true });
    const dateField = (name, label, value = '', required = false) => ({ name, label, type: 'date', value, required });

    // Liste à cocher : une ancienne ligne peut être un simple texte.
    const checklistOf = (task) => (task.checklist || []).map((entry, index) => (entry && typeof entry === 'object' ? { ...entry, id: entry.id || `chk-${index + 1}` } : { id: `chk-${index + 1}`, label: String(entry || ''), done: false })).filter(({ label }) => label);
    const saveChecklist = (modify, message) => save('checklist', modify(checklistOf(row())), message);
    function renderChecklist(task) {
      const items = checklistOf(task);
      const done = items.filter((item) => item.done).length;
      return block(items.length ? counted('À cocher', `${done} sur ${items.length}`) : 'À cocher', `${items.length ? `<ul class="flow-links">${items.map(({ id, label, done: isDone }) => `<li><label class="flow-check"><input type="checkbox" class="project-check" id="workflow-sheet-line-${escapeHtml(id)}" data-line="${escapeHtml(id)}"${isDone ? ' checked' : ''}${off()}><span>${escapeHtml(label)}</span></label>${cross(label, () => saveChecklist((list) => list.filter((item) => item.id !== id), 'Ligne supprimée'))}</li>`).join('')}</ul>` : ''}
        ${canEdit() ? '<input id="workflow-sheet-new-line" class="project-input" data-new-line placeholder="Ajouter une ligne, puis Entrée" aria-label="Ajouter une ligne à cocher" autocomplete="off">' : ''}`,
      done < items.length ? action('Tout cocher', () => saveChecklist((list) => list.map((item) => ({ ...item, done: true })), 'Liste cochée')) : '');
    }

    function renderTemplate(template) {
      const steps = template.templateSteps || [];
      const variants = rows.templates.filter((other) => other.parentTemplateId === template.id);
      const status = template.status || 'draft';
      const [label, next] = { draft: ['Publier', 'published'], published: ['Archiver', 'archived'], archived: ['Réactiver', 'draft'] }[status] || ['Publier', 'published'];
      return block('Utiliser', `<div class="project-tools">${mainAction('Créer un processus', () => screen.askProcess(template.id))}${action('Créer une variante', () => screen.askVariant(template.id))}${action(label, () => track(flow.setTemplateStatus(template.id, next)))}</div>
        ${variants.map(({ id }) => `<p class="task-sheet-empty">Variante : ${link('template', id, 'home-link')}</p>`).join('')}${get('template', template.parentTemplateId) ? `<p class="task-sheet-empty">Variante de ${link('template', template.parentTemplateId, 'home-link')}</p>` : ''}`, tag('templateStatus', status))
        + block(counted('Étapes', steps.length), steps.length ? `<ol class="flow-numbers">${steps.map((step) => `<li>${escapeHtml(step.title || 'Étape')} <small>${escapeHtml(labelOf('stepType', step.stepType || 'action'))}</small></li>`).join('')}</ol>` : '<p class="task-sheet-empty">Un modèle vide : dessinez un processus, puis « Créer un modèle ».</p>', `<span class="task-sheet-empty">Version ${template.version || 1}</span>`);
    }

    const everyone = () => [...choicesOf('agent').map(([id, name]) => [`agent:${id}`, name]), ...choicesOf('group').map(([id, name]) => [`group:${id}`, `Groupe ${name}`]), ...choicesOf('role').map(([id, name]) => [`role:${id}`, `Rôle ${name}`]), ...flow.listUsers().filter(([userId]) => !rows.agents.some((agent) => agent.metadata?.userId === userId)).map(([userId, name]) => [`user:${userId}`, `${name}, membre de NEXUS`])];
    const askVersion = (software, version) => askThen(version ? `Version ${version.version}` : `Nouvelle version de ${software.name}`, [
      { name: 'version', label: 'Version', value: version?.version || '', required: true }, { ...choice('environment', 'Environnement', [{ value: '', label: 'Non précisé' }, ...codeOptions('environment')], version ? version.environment || '' : 'production'), required: false },
      dateField('effectiveDate', 'En service le', version ? version.effectiveDate || '' : today()), { name: 'notes', label: 'Notes', type: 'textarea', value: version?.notes || '' }
    ], (values) => flow.saveVersion(software.id, version?.softwareId, values), version ? 'Enregistrer' : 'Ajouter');

    function withProfiles(software, ask) {
      const profiles = flow.profilesOf(software.id).map(({ id, name }) => ({ value: id, label: name }));
      if (!profiles.length) opts.notify('Créez d’abord un profil');
      else if (!everyone().length) opts.notify('Ajoutez d’abord un agent, un groupe ou un rôle');
      else ask(profiles);
    }
    const askAccess = (software) => withProfiles(software, (profiles) => askThen(`Donner un accès à ${software.name}`, [
      choice('beneficiary', 'Personne, groupe ou rôle', toOptions(everyone())), choice('profileId', 'Profil', profiles), choice('status', 'État', codeOptions('permissionStatus')), dateField('startDate', 'Début', today()), dateField('endDate', 'Fin'), dateField('reviewDate', 'Prochaine revue', inDays(90)), { name: 'notes', label: 'Motif' }
    ], (values) => flow.addAccess(software.id, values), 'Donner l’accès'));
    const askRequest = (software) => withProfiles(software, (profiles) => askThen(`Demander un accès à ${software.name}`, [
      choice('action', 'Demande', codeOptions('requestAction')), choice('beneficiary', 'Pour', toOptions(everyone())), choice('profileId', 'Profil', profiles), { name: 'justification', label: 'Motif' }, choice('state', 'Envoyer', toOptions([['sent', 'Maintenant'], ['draft', 'Plus tard, garder en brouillon']]))
    ], ({ state, ...values }) => flow.addRequest(software.id, { ...values, isDraft: state === 'draft' }), 'Valider'));

    function renderSoftware(software) {
      const { id } = software;
      const note = (text) => (text ? `<p class="project-task-details">${escapeHtml(text)}</p>` : '');
      const stateOf = (access) => (flow.isExpired(access) ? '<span class="flow-tag is-bad">Expirée</span>' : tag('permissionStatus', access.status));
      return block('Versions', table(['Version', 'Environnement', 'En service', ''], flow.versionsOf(software).map((version) => [`${canEdit() ? textButton(escapeHtml(version.version), gesture(() => askVersion(software, version))) : `<strong>${escapeHtml(version.version)}</strong>`}${note(version.notes)}`, escapeHtml(labelOf('environment', version.environment) || 'Non précisé'), version.effectiveDate ? formatDay(version.effectiveDate) : 'Non précisé', cross(`la version ${version.version}`, () => track(flow.removeVersion(id, version.softwareId)))]), 'Aucune version.'), adder('Version', () => askVersion(software)))
        + block('Qui y a accès', table(['Personne ou groupe', 'Profil', 'État', 'Revue', ''], flow.accessesOf(id).map((access) => [beneficiary(access), escapeHtml(access.profileName || ''), stateOf(access), formatDay(access.reviewDate), menuButton('access', access.id, `Accès de ${flow.beneficiaryOf(access)}`)]), 'Personne pour le moment.'), adder('Accès', () => askAccess(software)))
        + block('Demandes', table(['Demande', 'Pour', 'État', ''], flow.requestsOf(id).map((request) => [`${escapeHtml(labelOf('requestAction', request.action))} le profil ${escapeHtml(request.profileName || '')}${note(request.justification)}`, beneficiary(request), tag('requestStatus', request.status), menuButton('request', request.id, `Demande de ${flow.beneficiaryOf(request)}`)]), 'Aucune demande.'), adder('Demande', () => askRequest(software)))
        + block('Profils', table(['Profil', 'Droit', 'Données', ''], flow.profilesOf(id).map((profile) => [`${escapeHtml(profile.name)}${note(profile.description)}`, escapeHtml(labelOf('permissionLevel', profile.level)), escapeHtml(labelOf('sensitivity', profile.sensitivity)), cross(`le profil ${profile.name}`, () => track(flow.removePart('profile', profile.id)))]), 'Aucun profil.'),
          adder('Profil', () => askThen('Nouveau profil', [{ name: 'name', label: 'Nom', required: true }, choice('level', 'Droit', codeOptions('permissionLevel')), choice('sensitivity', 'Données', codeOptions('sensitivity')), { name: 'description', label: 'Description' }], (values) => flow.addProfile(id, values))));
    }

    function renderPlan(plan) {
      const { id } = plan;
      const running = flow.activationOf(id);
      const past = flow.partsOf('contingencyActivations', id).filter((activation) => activation !== running).sort((a, b) => Number(b.startedAt) - Number(a.startedAt));
      const dayOf = (timestamp) => formatDay(toYmd(new Date(Number(timestamp)))).toLowerCase();
      const actions = flow.actionsOf(id);
      const alerts = flow.alertsOf(plan);
      return block(running ? 'Plan déclenché' : 'Déclenchement', `<p class="task-sheet-empty">${running ? `Depuis ${dayOf(running.startedAt)}, par ${escapeHtml(flow.userName(running.initiatorUserId) || 'un membre inconnu')}.` : 'Déclencher crée une tâche urgente par action.'}</p>
          <div class="project-tools">${running ? mainAction('Clore la crise', () => track(flow.closePlan(id))) : mainAction('Déclencher le plan', () => screen.startPlan(id))}</div>${alerts.length ? `<p class="is-late">${icon('warning')}${escapeHtml(nameList(alerts.map(({ text }) => text)))}</p>` : ''}
          ${past.map((activation) => `<p class="task-sheet-empty">Déclenché : ${dayOf(activation.startedAt)}${activation.endedAt ? `, clos : ${dayOf(activation.endedAt)}` : ''}.</p>`).join('')}`, tag('planStatus', plan.status || 'draft', plan.status === 'active' ? 'bad' : undefined))
        + block(counted('Actions', actions.length), actions.length ? `<ul class="flow-links">${actions.map((item, index) => `<li><span class="flow-count">${index + 1}</span><div>${canEdit() ? textButton(escapeHtml(item.title), gesture(() => askPlanAction(id, item))) : escapeHtml(item.title)}<p class="project-task-details">${escapeHtml(nameOf('agent', item.ownerAgentId) || 'Sans responsable')}</p></div>
            <select class="project-status" id="workflow-sheet-action-${escapeHtml(item.id)}" data-plan-action="${escapeHtml(item.id)}" aria-label="État : ${escapeHtml(item.title)}"${off()}>${optionsHtml(optionsOf('actionStatus', item.status), item.status || 'todo')}</select>${index && canEdit() ? iconButton('arrow_upward', `Monter ${item.title}`, gesture(() => track(flow.raiseAction(id, index)))) : ''}${cross(item.title, () => track(flow.removePart('action', item.id)))}</li>`).join('')}</ul>` : '<p class="task-sheet-empty">Aucune action : déclencher ce plan ne créerait aucune tâche.</p>', adder('Action', () => askPlanAction(id)))
        + block('Exercices', table(['Date', 'Résultat', 'Notes', ''], flow.exercisesOf(id).map((exercise) => [formatDay(exercise.exerciseDate), tag('exerciseResult', exercise.result), escapeHtml(exercise.notes || ''), cross('cet exercice', () => track(flow.removePart('exercise', exercise.id)))]), 'Jamais testé.'),
          adder('Exercice', () => askThen('Nouvel exercice', [dateField('exerciseDate', 'Date', today(), true), choice('result', 'Résultat', codeOptions('exerciseResult')), { name: 'notes', label: 'Notes', type: 'textarea' }], (values) => flow.addPlanPart(id, 'exercise', values))))
        + block('Revues', table(['Date', 'Constats', ''], flow.reviewsOf(id).map((review) => [formatDay(review.reviewDate), escapeHtml(review.findings || ''), cross('cette revue', () => track(flow.removePart('review', review.id)))]), 'Aucune revue.'),
          adder('Revue', () => askThen('Nouvelle revue', [dateField('reviewDate', 'Date', today(), true), dateField('nextReviewDate', 'Prochaine revue', inDays(182)), { name: 'findings', label: 'Constats', type: 'textarea' }], (values) => flow.addPlanPart(id, 'review', values))));
    }
    const askPlanAction = (planId, item) => askThen(item ? 'Modifier l’action' : 'Nouvelle action', [{ name: 'title', label: 'Action', value: item?.title || '', required: true }, { ...choice('ownerAgentId', 'Responsable', [{ value: '', label: 'Aucun' }, ...toOptions(choicesOf('agent'))], item?.ownerAgentId || ''), required: false }],
      ({ title, ownerAgentId }) => { const values = { title, ownerAgentId: ownerAgentId || null }; return item ? flow.changeAction(item.id, values) : flow.addPlanPart(planId, 'action', values); }, item ? 'Enregistrer' : 'Ajouter');

    // Le schéma et la crise en cours passent avant les champs, le reste après.
    const MAIN = { process: (process) => renderSteps(process) + renderValidation(process), contingencyPlan: (plan) => (flow.activationOf(plan.id) ? renderPlan(plan) : '') };
    const PARTS = { task: renderChecklist, template: renderTemplate, software: renderSoftware, contingencyPlan: (plan) => (flow.activationOf(plan.id) ? '' : renderPlan(plan)) };

    // --- Liens, historique, RGPD ----------------------------------------------------------------------------------------

    function renderCitedBy() {
      const { kind, id } = current;
      const found = flow.citedBy(kind, id).filter((item) => !(kind === 'process' && item.kind === 'step'));
      if (!found.length) return '';
      const shown = found.slice(0, 8);
      return block(counted('Cité par', found.length), `<ul class="flow-links">${shown.map((item) => `<li>${badge(item.kind, get(item.kind, item.id))}<div>${link(item.kind, item.id)}${details(TYPES[item.kind].label, item.label)}</div></li>`).join('')}</ul>${found.length > shown.length ? textButton('Tout voir dans Liens', gesture(() => screen.showLinks(kind, id))) : ''}`);
    }

    function renderHistory() {
      const { kind, id } = current;
      const entries = flow.historyOf(kind, id);
      if (!entries.length) return '';
      const shown = current.showsAll ? entries : entries.slice(0, HISTORY_SIZE);
      // Le statut d'un processus et ses accords suivent la validation : ils ne se rétablissent pas un par un.
      const restorable = ({ key, before }) => canEdit() && key !== 'canEditWorkflow' && !(kind === 'process' && key === 'status') && !isSame(read(key), before);
      const line = (entry) => {
        const when = `${escapeHtml(flow.userName(entry.by) || 'Auteur inconnu')}, ${formatDay(toYmd(new Date(entry.at))).toLowerCase()} à ${new Date(entry.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
        const changes = entry.changes.map((change) => `<p>${describeChange(change)}${restorable(change) ? ` ${textButton('Rétablir', gesture(() => track(flow.restoreField(kind, id, change.key, change.before))))}` : ''}</p>`).join('');
        return `<li><div>${changes || `<p>${escapeHtml(actionLabel(entry.action))}</p>`}<p class="project-task-details">${when}</p></div></li>`;
      };
      return `<details class="home-block list-group flow-history"><summary><h2>Historique</h2><span>${entries.length}</span>${icon('expand_more')}</summary><ul class="flow-links">${shown.map(line).join('')}</ul>${shown.length < entries.length ? textButton(`Afficher la suite (${entries.length - shown.length})`, gesture(() => { current.showsAll = true; render(); })) : ''}</details>`;
    }

    const rgpdContext = () => ({ entityType: RGPD_TYPES[current.kind] || `workflow-${current.kind}`, entityId: current.id, label: `${TYPES[current.kind].label} : ${nameOf(current.kind, current.id)}` });
    async function refreshRgpd() {
      const sheet = current;
      if (!sheet?.id) return;
      const activity = await opts.findRgpdActivity(rgpdContext());
      if (current !== sheet) return;
      sheet.rgpd = activity || null;
      render();
    }
    /** Les boutons `data-rgpd-context-action` sont traités par l'écran RGPD. */
    function renderRgpd() {
      if (current.rgpd) return `<div class="home-block-head"><h2>Fiche RGPD</h2></div><button type="button" class="home-link" data-rgpd-context-action="open" data-rgpd-activity-id="${escapeHtml(current.rgpd.id)}" data-action-utility="excluded">${escapeHtml(current.rgpd.title || 'Ouvrir la fiche')}</button>`;
      const { entityType, entityId, label } = rgpdContext();
      const source = `data-rgpd-source-type="${escapeHtml(entityType)}" data-rgpd-source-id="${escapeHtml(entityId)}" data-rgpd-source-label="${escapeHtml(label)}"`;
      return `<div class="home-block-head"><h2>Fiche RGPD</h2></div><div class="task-sheet-links">${textButton('Créer la fiche', `data-rgpd-context-action="generate" ${source}`)}${textButton('Lier une fiche existante', `data-rgpd-context-action="link" ${source}`)}</div>`;
    }

    // --- Gestes --------------------------------------------------------------------------------------------------------

    const MENUS = {
      item: () => screen.actionsOf(current.kind, current.id, true),
      'add-step': (processId) => Object.entries(CODES.stepType).map(([type, label]) => [STEP_ICONS[type], label, () => choosePart(flow.addStep(processId, type, get('step', current.chosen) ? current.chosen : ''))]),
      schema: (processId) => [['linear_scale', 'Relier toutes les étapes dans l’ordre', () => track(flow.relink(processId, true))], ['link_off', 'Retirer toutes les liaisons', () => track(flow.relink(processId, false))]],
      step: (id) => [
        ['arrow_back', 'Placer avant', () => track(flow.moveStep(id, -1))], ['arrow_forward', 'Placer après', () => track(flow.moveStep(id, 1))], ['content_copy', 'Dupliquer', () => choosePart(flow.duplicateStep(id))],
        ['call_split', 'Ajouter une branche oui / non', () => track(flow.addBranches(id))], null, ['delete', 'Supprimer', () => screen.removeItems('step', [id]), true]
      ],
      access(id) {
        const access = rows.permissionAssignments.find((item) => item.id === id);
        const notes = [access.startDate && `Début : ${formatDay(access.startDate)}`, access.endDate && `Fin : ${formatDay(access.endDate)}`, access.notes].filter(Boolean).map((text) => ['info', text, () => {}]);
        return !canEdit() ? notes : [...notes, ...(notes.length ? [null] : []), ...(access.status === 'review_due' || flow.pendingReviewOf(id) ? [['check', 'Conserver après revue', () => track(flow.reviewAccess(id, true))]] : []),
          ...Object.entries(CODES.permissionStatus).filter(([status]) => status !== access.status).map(([status, label]) => ['key', label, () => track(status === 'revoked' && flow.pendingReviewOf(id) ? flow.reviewAccess(id, false) : flow.setAccessStatus(id, status))]), null, ['delete', 'Supprimer', () => track(flow.removePart('access', id)), true]];
      },
      request(id) {
        const request = rows.permissionRequests.find((item) => item.id === id);
        const by = ['info', `Demandée par ${flow.userName(request.requestedByUserId) || 'un membre inconnu'}`, () => {}];
        return !canEdit() ? [by] : [by, null, ...flow.requestMoves(request).map(([move, label, symbol]) => [symbol, label, () => track(flow.moveRequest(id, move))]), ['delete', 'Supprimer', () => track(flow.removePart('request', id)), true]];
      },
      procedures: () => choicesOf('procedure').map(([, name]) => ['article', name, () => opts.editor.insertText(`[[${name}]]`)])
    };

    const ACTIONS = {
      close: () => void close(),
      back: goBack,
      create: () => void create(),
      large() {
        document.getElementById('workflow-sheet').classList.toggle('is-large');
        paint();
      },
      reading() {
        saveText();
        current.isReading = !current.isReading;
        if (current.isReading) showReading(opts.sanitizeHtml(opts.editor.read()));
        paint();
      }
    };

    const dataOf = (value) => value.split(/:(.*)/);
    const readControl = (field) => (field.type === 'checkbox' ? field.checked : field.type === 'number' ? (field.value === '' ? null : Number(field.value)) : field.tagName === 'SELECT' && !field.value ? null : field.value.trim());

    function onClick(event) {
      const button = event.target.closest('button');
      if (!button || button.closest('.project-editor-wrap')) return;
      const { dataset } = button;
      if ('menuAction' in dataset) void menu.run(dataset.menuAction);
      else if (dataset.menu) menu.fill(button, MENUS[dataset.menu](dataset.value));
      else if (dataset.run) void gestures[Number(dataset.run)]();
      else if (dataset.open) void open(...dataOf(dataset.open));
      else if (dataset.pick) pick(dataset.pick);
      else if (dataset.take) {
        current.added.add(dataset.take);
        save(dataset.take, idList(read(dataset.take)).filter((item) => item !== dataset.value));
      } else if (dataset.add) {
        current.added.add(dataset.add);
        render(dataset.add);
      } else if (dataset.heading) (current.isReading || !canEdit() ? byId('text') : opts.editor.getElement()).querySelectorAll('h1, h2, h3')[Number(dataset.heading)].scrollIntoView({ block: 'start' });
      else if (dataset.procedure) {
        const found = rows.procedures.find((procedure) => normalize(procedure.title) === normalize(dataset.procedure));
        if (found) void open('procedure', found.id);
        else opts.notify(`Procédure introuvable : ${dataset.procedure}`);
      } else if (dataset.act) ACTIONS[dataset.act]();
    }

    function commit(field) {
      const { dataset } = field;
      if (field === byId('name')) saveName();
      else if (dataset.key) {
        const value = readControl(field);
        if (field.type === 'date' && value && Number(value.slice(0, 4)) < 1900) return;
        current.added.add(dataset.key);
        save(dataset.key, value);
      } else if (dataset.partKey) savePart(dataset.partKey, field.value.trim());
      else if (dataset.word) addWords(field);
      else if (dataset.put && field.value) {
        current.added.add(dataset.put);
        save(dataset.put, [...idList(read(dataset.put)), field.value]);
        render(dataset.put);
      } else if (dataset.line) saveChecklist((items) => items.map((item) => (item.id === dataset.line ? { ...item, done: field.checked } : item)), field.checked ? 'Ligne cochée' : 'Ligne décochée');
      else if ('newLine' in dataset) addLine(field);
      else if (dataset.planAction) void track(flow.changeAction(dataset.planAction, { status: field.value }));
      else if (dataset.quorum) void track(flow.changeRules(current.id, (rules) => { rules.levelRules[Number(dataset.quorum)].quorum = Math.max(1, Number(field.value) || 1); }));
      else if (dataset.roleLevel && field.value) void changeRoles(Number(dataset.roleLevel), (ids) => [...ids, field.value]);
      else if ('mode' in dataset) void track(flow.changeRules(current.id, (rules) => { rules.mode = field.checked ? 'sequential' : 'level'; }));
      else if ('source' in dataset) {
        current.processId = field.value;
        if (!byId('name').value.trim() && field.value) {
          byId('name').value = `Modèle ${nameOf('process', field.value)}`;
          saveName();
        }
        render();
      }
    }

    function addWords(field) {
      const key = field.dataset.word;
      const words = field.value.split(/[,;]/).map((word) => word.trim()).filter(Boolean);
      if (!words.length) return;
      field.value = '';
      current.added.add(key);
      save(key, idList([...idList(read(key)), ...words]));
      render(key);
    }
    function addLine(field) {
      const label = field.value.trim();
      if (!label) return;
      field.value = '';
      saveChecklist((items) => [...items, { id: `chk-${opts.uuid()}`, label, done: false }], 'Ligne ajoutée');
      render('new-line');
    }

    function onKeydown(event) {
      const { target, key } = event;
      if (target.type === 'date') {
        // Une date tapée au clavier change à chaque chiffre : elle est enregistrée une fois complète.
        if (key === 'Enter') {
          typed = null;
          commit(target);
        } else if (key !== 'Tab' && key !== 'Escape') typed = target;
        return;
      }
      if (key === 'Escape' && current.source) {
        event.stopPropagation();
        current.source = '';
        render();
        return;
      }
      if (key !== 'Enter' || event.isComposing || !target.matches('input:not([type="checkbox"]), #workflow-sheet-name')) return;
      event.preventDefault();
      if (target === byId('name')) {
        if (isNew()) void create();
        else target.blur();
      } else commit(target);
    }

    function bindDragAndDrop(root) {
      const mark = (node) => root.querySelectorAll('.is-target').forEach((step) => { if (step !== node) step.classList.remove('is-target'); });
      const stepAt = (event) => { const node = dragged && event.target.closest('[data-step]'); return node && node.dataset.step !== dragged ? node : null; };
      root.addEventListener('dragstart', (event) => {
        const node = event.target.closest?.('[data-step]');
        if (!node || !canEdit()) return;
        dragged = node.dataset.step;
        event.dataTransfer.effectAllowed = 'link';
        event.dataTransfer.setData('text/plain', nameOf('step', dragged));
      });
      root.addEventListener('dragover', (event) => {
        const node = stepAt(event);
        mark(node);
        if (!node) return;
        event.preventDefault();
        node.classList.add('is-target');
      });
      root.addEventListener('dragend', () => { dragged = ''; mark(null); });
      root.addEventListener('drop', (event) => {
        const node = stepAt(event);
        const from = dragged;
        dragged = '';
        mark(null);
        if (!node) return;
        event.preventDefault();
        void choosePart(flow.linkSteps(from, node.dataset.step));
      });
    }

    function bindDom() {
      const root = document.getElementById('workflow-sheet');
      root.addEventListener('click', onClick);
      root.addEventListener('change', ({ target }) => { if (current && target !== typed) commit(target); });
      root.addEventListener('input', ({ target }) => {
        if (target === byId('name')) {
          clearTimeout(nameTimer);
          nameTimer = setTimeout(saveName, NAME_DELAY);
          paintState();
        } else if (target.closest('#workflow-sheet-editor')) noteTextInput(); // sans l'éditeur enrichi
      });
      root.addEventListener('keydown', (event) => { if (current) onKeydown(event); });
      root.addEventListener('focusout', ({ target }) => {
        if (current && target === typed) {
          typed = null;
          commit(target);
        }
        render();
      });
      bindDragAndDrop(root);
      document.addEventListener('visibilitychange', () => {
        if (!current || document.visibilityState !== 'hidden') return;
        saveName();
        saveText();
      });
    }

    return { bindDom, open, compose, close, refresh, refreshRgpd };
  }

  global.TaskMDAWorkflowSheet = { createModule };
}(window));
