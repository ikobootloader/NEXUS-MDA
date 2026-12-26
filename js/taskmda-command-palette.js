/**
 * Palette Ctrl + K : une fenêtre, un champ, une liste pilotée au clavier.
 * `search(texte)` fournit les lignes : { icon, title, meta, badge, run, create? }.
 */
(function (global) {
  'use strict';

  function createModule({ onOpen, search }) {
    let dialog = null;
    let input = null;
    let list = null;
    let items = [];
    let active = 0;
    let timer = null;
    let loading = null;
    let request = 0;

    function select(index) {
      active = index;
      [...list.children].forEach((row, i) => {
        row.classList.toggle('is-active', i === active);
        row.setAttribute('aria-selected', String(i === active));
      });
      if (!items.length) return input.removeAttribute('aria-activedescendant');
      input.setAttribute('aria-activedescendant', `palette-option-${active}`);
      return list.children[active].scrollIntoView({ block: 'nearest' });
    }

    function renderRow(item, index) {
      const row = document.createElement('div');
      row.id = `palette-option-${index}`;
      row.className = 'header-search-item';
      row.setAttribute('role', 'option');
      row.innerHTML = `
        <span class="material-symbols-outlined header-search-item-icon" aria-hidden="true"></span>
        <span class="palette-text"><span class="header-search-item-title"></span><span class="header-search-item-meta"></span></span>
        <span class="header-search-item-badge"></span>`;
      const fill = (selector, text) => { row.querySelector(selector).textContent = text || ''; };
      fill('.header-search-item-icon', item.icon);
      fill('.header-search-item-title', item.title);
      fill('.header-search-item-meta', item.meta);
      fill('.header-search-item-badge', item.badge);
      return row;
    }

    async function load() {
      clearTimeout(timer);
      timer = null;
      request += 1;
      const current = request;
      const found = await search(input.value.trim());
      // Une réponse plus lente que la frappe est ignorée.
      if (current !== request) return;
      items = found;
      list.replaceChildren(...items.map(renderRow));
      dialog.querySelector('.palette-empty').hidden = items.length > 0;
      select(0);
    }

    function refresh() {
      loading = load();
      return loading;
    }

    async function choose(pick) {
      // Entrée tapée avant la fin de la recherche : on attend la liste qui correspond au texte.
      await (timer ? refresh() : loading);
      const item = pick();
      if (!item || !dialog.open) return;
      close();
      await item.run();
    }

    function onKeydown(event) {
      // Les raccourcis de l'écran situé derrière ne doivent pas réagir.
      event.stopPropagation();
      if (event.isComposing) return;
      const key = event.key.toLowerCase();
      const withCtrl = event.ctrlKey || event.metaKey;
      if (withCtrl && key === 'k') {
        event.preventDefault();
        close();
      } else if ((key === 'arrowdown' || key === 'arrowup') && items.length) {
        event.preventDefault();
        select((active + (key === 'arrowdown' ? 1 : -1) + items.length) % items.length);
      } else if (key === 'enter' && event.target === input) {
        event.preventDefault();
        void choose(() => (withCtrl ? items.find((item) => item.create) : items[active]));
      }
    }

    function build() {
      dialog = document.createElement('dialog');
      dialog.id = 'command-palette';
      dialog.className = 'command-palette';
      dialog.setAttribute('aria-label', 'Chercher, ouvrir ou créer');
      dialog.innerHTML = `
        <div class="palette-search">
          <span class="material-symbols-outlined" aria-hidden="true">search</span>
          <input type="text" maxlength="300" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-autocomplete="list"
            aria-controls="palette-list" aria-label="Chercher, ouvrir ou créer" placeholder="Chercher, ouvrir ou créer…">
        </div>
        <div id="palette-list" class="palette-list" role="listbox" aria-label="Résultats"></div>
        <p class="palette-empty header-search-empty" hidden>Aucun résultat</p>
        <p class="palette-help"><kbd>↑</kbd> <kbd>↓</kbd> choisir <kbd>Entrée</kbd> valider <kbd>Ctrl</kbd> + <kbd>Entrée</kbd> créer la tâche <kbd>Échap</kbd> fermer</p>`;
      document.body.appendChild(dialog);
      input = dialog.querySelector('input');
      list = dialog.querySelector('.palette-list');
      dialog.addEventListener('keydown', onKeydown);
      dialog.addEventListener('click', (event) => {
        if (event.target === dialog) close();
      });
      list.addEventListener('click', (event) => {
        const index = [...list.children].indexOf(event.target.closest('[role="option"]'));
        if (index >= 0) void choose(() => items[index]);
      });
      input.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(refresh, 120);
      });
    }

    function open() {
      if (!dialog) build();
      if (dialog.open) return;
      input.value = '';
      onOpen();
      dialog.showModal();
      input.focus();
      void refresh();
    }

    function close() {
      clearTimeout(timer);
      timer = null;
      dialog.close();
    }

    return { open };
  }

  global.TaskMDACommandPalette = { createModule };
}(window));
