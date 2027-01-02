(function initTaskMdaUiModule(global) {
  'use strict';

  let toastTimer = null;

  function showToast(message, duration) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = String(message || '');
    toast.classList.remove('hidden');
    const timeout = Number.isFinite(duration) ? duration : 3000;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.add('hidden');
    }, timeout);
  }

  const UNDO_DELAY_MS = 8000;
  let undoOffer = null;
  let undoTimer = null;
  let undoSettling = Promise.resolve();

  function closeUndo() {
    clearTimeout(undoTimer);
    document.getElementById('undo-toast').classList.add('hidden');
    const offer = undoOffer;
    undoOffer = null;
    return offer;
  }

  /** Clôt l'offre en cours : l'action devient définitive. À attendre avant de fermer la session. */
  function settleUndo() {
    const offer = closeUndo();
    if (offer?.commit) undoSettling = Promise.all([undoSettling, offer.commit()]);
    return undoSettling;
  }

  /** Saisie abandonnée par la dernière fermeture d'une fiche, ou `null`. L'offre est close sans être validée : la saisie sera rouverte. */
  function takeTyped() {
    return undoOffer?.typed ? closeUndo().typed : null;
  }

  /** Propose d'annuler une action pendant quelques secondes ; `offer` : { undo, commit?, typed? }. `typed` : saisie abandonnée, `{ kind, draft }`. */
  function showUndo(message, offer) {
    void settleUndo();
    undoOffer = offer;
    document.getElementById('undo-toast').classList.remove('hidden');
    document.getElementById('undo-toast-message').textContent = message;
    startUndoTimer();
  }

  function startUndoTimer() {
    clearTimeout(undoTimer);
    if (undoOffer) undoTimer = setTimeout(settleUndo, UNDO_DELAY_MS);
  }

  function initUndoToast() {
    const toast = document.getElementById('undo-toast');
    document.getElementById('undo-toast-action').addEventListener('click', () => void closeUndo()?.undo());
    // Le délai est suspendu tant que la souris ou le clavier est sur le bandeau.
    ['mouseenter', 'focusin'].forEach((type) => toast.addEventListener(type, () => clearTimeout(undoTimer)));
    ['mouseleave', 'focusout'].forEach((type) => toast.addEventListener(type, startUndoTimer));
  }
  initUndoToast();

  // Rendu ciblé : le HTML d'origine de chaque élément est mémorisé, car le DOM affiché est ensuite
  // décoré (icônes, infobulles) et ne peut plus être comparé au nouveau HTML.
  const CARD_SELECTOR = '[data-task-entity-id], .library-item, .feed-post';
  const sources = new WeakMap();
  const holdsCards = (node) => !node.matches(CARD_SELECTOR) && !!node.querySelector(CARD_SELECTOR);
  const sourceOf = (node) => (holdsCards(node) ? node.cloneNode(false) : node).outerHTML;
  const keyOf = (node, index) => node.dataset.taskEntityId || node.id || node.dataset.item || `#${index}`;

  function remember(node) {
    sources.set(node, sourceOf(node));
    if (holdsCards(node)) Array.from(node.children).forEach(remember);
  }

  function patchChildren(parent, nextParent) {
    const current = new Map(Array.from(parent.children, (node, index) => [keyOf(node, index), node]));
    const nodes = Array.from(nextParent.children, (next, index) => {
      const old = current.get(keyOf(next, index));
      if (!old || sources.get(old) !== sourceOf(next)) {
        remember(next);
        return next;
      }
      if (holdsCards(next)) patchChildren(old, next);
      return old;
    });
    const kept = new Set(nodes);
    Array.from(parent.childNodes).forEach((node) => { if (!kept.has(node)) node.remove(); });
    nodes.forEach((node, index) => {
      if (parent.childNodes[index] !== node) parent.insertBefore(node, parent.childNodes[index] || null);
    });
  }

  /** Équivaut à `container.innerHTML = html`, en conservant les cartes inchangées (tâches, documents, notes). */
  function patchHtml(container, html) {
    const template = document.createElement('template');
    template.innerHTML = html;
    patchChildren(container, template.content);
  }

  /**
   * Dessin d'une fiche, bloc par bloc : un bloc n'est remplacé que s'il a changé, sans effacer une saisie en cours (`onBusy`)
   * ni perdre le focus. `find(name)` rend l'élément ; `fill(block, html)` le remplit. `draw.drawn` : ce qui est affiché, à vider quand la fiche change d'élément.
   */
  function createDrawer(find, { fill = (block, html) => { block.innerHTML = html; }, onBusy = () => {} } = {}) {
    const drawn = new Map();
    function draw(name, html) {
      if (drawn.get(name) === html) return;
      const block = find(name);
      const active = block.contains(document.activeElement) ? document.activeElement : null;
      if (active && 'defaultValue' in active && active.type !== 'checkbox' && active.value !== active.defaultValue) {
        onBusy();
        return;
      }
      drawn.set(name, html);
      fill(block, html);
      if (!block.hasAttribute('popover')) block.classList.toggle('hidden', !html);
      if (active?.id && document.activeElement !== active) document.getElementById(active.id)?.focus({ preventScroll: true });
    }
    return Object.assign(draw, { drawn });
  }

  /** État d'une fiche : « Enregistré », « Saisie en cours »… */
  function showState(element, [symbol, label]) {
    if (element.dataset.label === label) return;
    element.dataset.label = label;
    element.innerHTML = `<span class="material-symbols-outlined" aria-hidden="true">${symbol}</span><span>${label}</span>`;
  }

  /** Fenêtre fermée par `[data-close]` ou, sauf `sticky`, par un clic à côté ; `onAction` reçoit les autres clics. */
  function createDialog(id, onAction, { sticky = false } = {}) {
    const dialog = document.createElement('dialog');
    dialog.id = id;
    dialog.className = 'task-export';
    dialog.setAttribute('aria-labelledby', `${id}-title`);
    document.body.appendChild(dialog);
    dialog.addEventListener('click', (event) => {
      if ((event.target === dialog && !sticky) || event.target.closest('[data-close]')) dialog.close();
      else onAction?.(event);
    });
    // Les raccourcis de l'écran situé derrière ne doivent pas réagir.
    dialog.addEventListener('keydown', (event) => event.stopPropagation());
    return dialog;
  }

  const escapeHtml = (value) => global.TaskMDACoreUtils.escapeHtml(value);
  const FIELD_CLASS = 'class="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"';

  function renderField(field, index) {
    const { name, label, type = 'text', value = '', options = [], required, readonly, minlength, placeholder = '' } = field;
    const id = `question-field-${index}`;
    const common = `id="${id}" name="${escapeHtml(name)}" ${required ? 'required' : ''} ${index === 0 ? 'autofocus' : ''}`;
    if (type === 'checkbox') {
      return `<label class="task-export-option"><input type="checkbox" ${common} ${value ? 'checked' : ''}><span>${escapeHtml(label)}</span></label>`;
    }
    if (type === 'radio') {
      return `<fieldset><legend class="sr-only">${escapeHtml(label)}</legend>${options.map((option) => `
        <label class="task-export-option"><input type="radio" name="${escapeHtml(name)}" value="${escapeHtml(option.value)}" ${option.value === value ? 'checked' : ''}>
          <span><strong>${escapeHtml(option.label)}</strong><small>${escapeHtml(option.hint)}</small></span></label>`).join('')}</fieldset>`;
    }
    let control = `<input type="${type}" ${common} ${FIELD_CLASS} value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder)}" autocomplete="${type === 'password' ? 'new-password' : 'off'}" ${type === 'password' || name === 'code' ? 'spellcheck="false"' : ''} ${minlength ? `minlength="${minlength}"` : ''} ${readonly ? 'readonly' : ''}>`;
    if (type === 'textarea') control = `<textarea ${common} ${FIELD_CLASS} rows="3">${escapeHtml(value)}</textarea>`;
    if (type === 'select') {
      control = `<select ${common} ${FIELD_CLASS}>${options.map((option) => `<option value="${escapeHtml(option.value)}"${option.value === value ? ' selected' : ''}>${escapeHtml(option.label)}</option>`).join('')}</select>`;
    }
    return `<div class="question-field"><label for="${id}" class="text-sm font-semibold">${escapeHtml(label)}</label>${control}</div>`;
  }

  let questionDialog = null;
  let lastQuestion = Promise.resolve();

  async function openQuestion({ title, text = '', fields = [], confirmLabel = 'Valider', cancelLabel = 'Annuler', danger = false, validate }) {
    // L'événement en cours se termine d'abord : la touche Échap qui pose la question ne doit pas aussi la fermer.
    await new Promise((resolve) => setTimeout(resolve));
    const selection = document.getSelection();
    const range = selection.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
    questionDialog ||= createDialog('question', null, { sticky: true });
    const dialog = questionDialog;
    dialog.innerHTML = `
      <form method="dialog">
        <h3 id="question-title" class="text-lg font-extrabold">${escapeHtml(title)}</h3>
        ${text ? `<p class="question-text">${escapeHtml(text)}</p>` : ''}
        ${fields.map(renderField).join('')}
        <p class="question-error" role="alert"></p>
        <div class="task-export-actions">
          ${cancelLabel ? `<button type="button" class="document-removal-btn" data-close ${danger ? 'autofocus' : ''}>${escapeHtml(cancelLabel)}</button>` : ''}
          <button type="submit" value="ok" class="btn-primary px-4 py-2 rounded-lg text-white text-sm font-semibold${danger ? ' is-danger' : ''}" ${danger || fields.length ? '' : 'autofocus'}>${escapeHtml(confirmLabel)}</button>
        </div>
      </form>`;
    const form = dialog.querySelector('form');
    const readValues = () => Object.fromEntries(fields.map(({ name, type }) => {
      const control = form.elements[name];
      if (type === 'checkbox') return [name, control.checked];
      return [name, type === 'password' ? control.value : control.value.trim()];
    }));
    form.addEventListener('submit', async (event) => {
      const checking = validate?.(readValues());
      if (!checking) return;
      event.preventDefault();
      let error = checking;
      if (typeof checking !== 'string') {
        const submit = form.querySelector('[type="submit"]');
        submit.disabled = true;
        error = await checking;
        submit.disabled = false;
      }
      if (error) dialog.querySelector('.question-error').textContent = error;
      else dialog.close('ok');
    });
    const closed = new Promise((resolve) => dialog.addEventListener('close', resolve, { once: true }));
    dialog.returnValue = '';
    dialog.showModal();
    if (fields.length) document.activeElement.select?.();
    await closed;
    const answer = dialog.returnValue ? readValues() : null;
    dialog.innerHTML = ''; // une clé ou un mot de passe ne doit pas rester dans la page
    const editable = range?.startContainer.parentElement?.closest('[contenteditable="true"]');
    if (editable) {
      editable.focus();
      selection.removeAllRanges();
      selection.addRange(range);
    }
    return answer;
  }

  /**
   * Pose une question ; les demandes simultanées passent l'une après l'autre. Renvoie `null` si la personne renonce,
   * sinon les valeurs de `fields` par nom (`{ name, label, type?, value?, options?, required?, readonly?, minlength?, placeholder? }`).
   * `validate(valeurs)` renvoie un message d'erreur éventuel, tout de suite ou après une attente.
   */
  function ask(question) {
    const answer = lastQuestion.then(() => openQuestion(question));
    lastQuestion = answer.catch(() => {});
    return answer;
  }

  /** La première ligne de `message` est la question, la suite l'explique. Renvoie `true` ou `false`. */
  async function askConfirm(message, options = {}) {
    const [title, ...rest] = message.split('\n');
    return !!await ask({ title, text: rest.join('\n').trim(), confirmLabel: 'Continuer', ...options });
  }

  const askDelete = (message, confirmLabel = 'Supprimer') => askConfirm(message, { confirmLabel, danger: true });

  /** Message à lire, avec un seul bouton. */
  const tell = (title, text) => ask({ title, text, confirmLabel: 'Fermer', cancelLabel: '' });

  /** Texte mis en forme sans contenu : ni mots, ni image, ni vidéo, ni tableau. */
  const isBlankText = (html) => !String(html || '').replace(/<(?!img|iframe|video|table)[^>]*>|&nbsp;|\s/g, '');

  /**
   * Transmet chaque champ de `root` à `commit` dès qu'il change. Une date tapée au clavier change à chaque chiffre :
   * elle est transmise une fois complète (Entrée, ou en quittant le champ).
   */
  function bindFields(root, commit, typedKinds = ['date', 'time', 'month', 'number']) {
    let typed = null;
    const finish = (field) => {
      typed = null;
      commit(field);
    };
    root.addEventListener('keydown', ({ target, key }) => {
      if (!typedKinds.includes(target.type)) return;
      if (key === 'Enter') finish(target);
      else if (key !== 'Tab' && key !== 'Escape') typed = target;
    });
    root.addEventListener('change', ({ target }) => { if (target !== typed) commit(target); });
    root.addEventListener('focusout', ({ target }) => { if (target === typed) finish(target); });
  }

  global.TaskMDAUI = {
    showToast,
    showUndo,
    settleUndo,
    takeTyped,
    createDialog,
    ask,
    askConfirm,
    askDelete,
    tell,
    patchHtml,
    createDrawer,
    showState,
    isBlankText,
    bindFields
  };
}(window));

