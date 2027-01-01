/**
 * Cadre de lecture commun aux PDF et aux documents Word : les pages défilent sous une barre avec le numéro de page, le zoom,
 * la recherche dans tout le document et le plein écran. Chaque format fournit ses pages, leur texte et sa façon d'agrandir.
 */
(function (global) {
  'use strict';

  const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4]; // 1 : la page prend toute la largeur
  const SPOT = 1e6; // repère d'un caractère : numéro du morceau de texte × SPOT + position dans ce morceau

  const button = (act, icon, label) => `<button type="button" class="project-icon-btn" data-reader="${act}" aria-label="${label}" title="${label}"><span class="material-symbols-outlined" aria-hidden="true">${icon}</span></button>`;

  /**
   * Zoom commun aux lecteurs et au texte d'une information : boutons Réduire, pourcentage et Agrandir ajoutés à `bar`, et Ctrl + molette sur `area`.
   * `onChange(zoom)` suit un geste ; `show(zoom)` affiche une valeur venue d'ailleurs, sans l'appeler.
   */
  function createZoom({ bar, area, steps, labels: [less, more], icons: [lessIcon, moreIcon] = ['zoom_out', 'zoom_in'], onChange }) {
    bar.insertAdjacentHTML('beforeend', `${button('out', lessIcon, less)}<button type="button" class="home-link" data-reader="fit" title="Revenir à 100 %"></button>${button('in', moreIcon, more)}`);
    const act = (name) => bar.querySelector(`[data-reader="${name}"]`);
    let zoom = 1;
    function show(next) {
      zoom = next;
      act('out').disabled = zoom === steps[0];
      act('in').disabled = zoom === steps.at(-1);
      act('fit').textContent = `${Math.round(zoom * 100)} %`;
    }
    function set(next) {
      if (!next || next === zoom) return;
      show(next);
      onChange(next);
    }
    const by = (step) => set(steps[steps.indexOf(zoom) + step]);
    const ACTIONS = { out: () => by(-1), in: () => by(1), fit: () => set(1) };
    bar.addEventListener('click', ({ target }) => ACTIONS[target.closest('[data-reader]')?.dataset.reader]?.());
    area.addEventListener('wheel', (event) => {
      if (!event.ctrlKey) return;
      event.preventDefault(); // Ctrl + molette agrandit le contenu, pas toute l'application
      by(event.deltaY < 0 ? 1 : -1);
    }, { passive: false });
    show(1);
    return { show };
  }

  /** Pour comparer : sans accents ni majuscules, avec une seule sorte d'espace et d'apostrophe. */
  const fold = (text) => global.TaskMDACoreUtils.normalizeSearch(text).replace(/\s+/g, ' ').replace(/[’‘]/g, "'");

  /** Texte d'une page à comparer, et le repère de chacun de ses caractères. Une fin de ligne vaut une espace. */
  function foldPage(pieces) {
    const letters = [];
    const spots = [];
    pieces.forEach(({ str, hasEOL }, index) => {
      [...str.split(''), hasEOL ? ' ' : ''].forEach((raw, at) => {
        for (const letter of fold(raw)) {
          if (letter === ' ' && letters.at(-1) === ' ') continue;
          letters.push(letter);
          spots.push(index * SPOT + at);
        }
      });
    });
    return { text: letters.join(''), spots };
  }

  /**
   * Installe le cadre dans `host`, à la place de son contenu.
   * - `content` : éléments à y faire défiler ; `pages` : ceux qui sont des pages ;
   * - `readPage(rang)` : `[{ str, hasEOL }]`, texte de la page, lu une seule fois ; `nodesOf(rang)` : nœuds de texte correspondants, ou rien si la page n'est pas dessinée ;
   * - `applyZoom(zoom, cadre)` : met les pages à l'échelle, aussi quand le cadre change de largeur ; `onClose()` : fiche fermée, ou autre fichier.
   * Renvoie `{ reader, frame, paintFound }`.
   */
  function create(host, { content, pages, readPage, nodesOf, applyZoom, onClose = () => {} }) {
    const reader = document.createElement('div');
    reader.className = 'reader';
    reader.innerHTML = `<div class="reader-bar" role="toolbar" aria-label="Lecture du document">
        ${button('previous', 'keyboard_arrow_up', 'Page précédente')}${button('next', 'keyboard_arrow_down', 'Page suivante')}
        <label>Page <input class="project-input" type="number" min="1" max="${pages.length}" value="1"> sur ${pages.length}</label>
        <span class="reader-zoom"><span class="reader-hint">Ctrl + molette</span><span class="reader-zoom" data-part="zoom"></span>${button('find', 'search', 'Rechercher dans le document (Ctrl + F)')}${button('full', 'fullscreen', 'Plein écran')}</span>
      </div>
      <div class="reader-bar reader-find" role="search" hidden>
        <input class="project-input is-search" type="search" placeholder="Rechercher dans le document" aria-label="Rechercher dans le document">
        <span role="status"></span>
        ${button('found-previous', 'keyboard_arrow_up', 'Résultat précédent')}${button('found-next', 'keyboard_arrow_down', 'Résultat suivant')}${button('find-close', 'close', 'Fermer la recherche')}
      </div>
      <div class="reader-pages" tabindex="0" role="document" aria-label="Pages du document"></div>`;
    const frame = reader.querySelector('.reader-pages');
    const input = reader.querySelector('[type="number"]');
    const find = reader.querySelector('.reader-find');
    const query = find.querySelector('input');
    const act = (name) => reader.querySelector(`[data-reader="${name}"]`);
    const texts = []; // texte à comparer de chaque page
    let found = []; // résultats, dans l'ordre du document
    let chosen = -1;
    let isAiming = false; // le résultat choisi attend que sa page soit dessinée
    let searches = 0;
    let zoom = 1;
    let place = [0, 0]; // milieu du cadre, en part de la hauteur et de la largeur totales

    // --- Page et zoom ----------------------------------------------------------------------------------------------------

    const topOf = (page) => page.getBoundingClientRect().top - frame.getBoundingClientRect().top + frame.scrollTop;
    const isAtEnd = () => frame.scrollTop > 0 && frame.scrollTop + frame.clientHeight >= frame.scrollHeight - 2;
    function currentPage() {
      if (isAtEnd()) return pages.length;
      const line = frame.getBoundingClientRect().top + frame.clientHeight / 3;
      return Math.max(1, pages.findLastIndex((page) => page.getBoundingClientRect().top <= line) + 1);
    }
    const goTo = (number) => { frame.scrollTop = topOf(pages[Math.min(pages.length, Math.max(1, number)) - 1]) - 8; };
    function paintBar() {
      const number = currentPage();
      if (document.activeElement !== input) input.value = number;
      act('previous').disabled = number === 1 && frame.scrollTop < 9;
      act('next').disabled = number === pages.length;
    }
    function onMove() {
      place = [(frame.scrollTop + frame.clientHeight / 2) / frame.scrollHeight, (frame.scrollLeft + frame.clientWidth / 2) / frame.scrollWidth];
      paintBar();
    }
    /** Met à l'échelle ; ce qui était au milieu du cadre y reste. */
    function resize() {
      const [down, across] = place;
      applyZoom(zoom, frame);
      frame.scrollTop = down * frame.scrollHeight - frame.clientHeight / 2;
      frame.scrollLeft = across * frame.scrollWidth - frame.clientWidth / 2;
      paintBar();
    }
    createZoom({ bar: reader.querySelector('[data-part="zoom"]'), area: frame, steps: ZOOMS, labels: ['Réduire', 'Agrandir'], onChange(next) { zoom = next; resize(); } });

    // --- Recherche -------------------------------------------------------------------------------------------------------

    function rangeOf({ page, first, last }) {
      const nodes = nodesOf(page);
      if (!nodes) return null;
      const range = document.createRange();
      range.setStart(nodes[Math.floor(first / SPOT)], first % SPOT);
      range.setEnd(nodes[Math.floor(last / SPOT)], last % SPOT + 1);
      return range;
    }
    /** Surligne les résultats des pages dessinées, et amène à l'écran celui qui est choisi. */
    function paintFound() {
      const ranges = found.map(rangeOf);
      const current = ranges[chosen];
      CSS.highlights.set('reader-found', new Highlight(...ranges.filter((range) => range && range !== current)));
      CSS.highlights.set('reader-chosen', new Highlight(...(current ? [current] : [])));
      if (!isAiming || !current) return;
      isAiming = false;
      const box = current.getBoundingClientRect();
      const view = frame.getBoundingClientRect();
      if (box.top < view.top || box.bottom > view.bottom) frame.scrollTop += box.top - view.top - frame.clientHeight / 3;
      if (box.left < view.left || box.right > view.right) frame.scrollLeft += box.left - view.left - frame.clientWidth / 3;
    }
    function choose(index) {
      if (!found.length) return;
      chosen = (index + found.length) % found.length;
      isAiming = true;
      const { page } = found[chosen];
      if (!nodesOf(page)) goTo(page + 1);
      paintFound();
      paintCount();
    }
    function paintCount(empty = '') {
      find.querySelector('[role="status"]').textContent = chosen >= 0 ? `${chosen + 1} sur ${found.length}` : empty;
      find.querySelectorAll('[data-reader^="found-"]').forEach((item) => { item.disabled = !found.length; });
    }
    const readText = (index) => (texts[index] ??= Promise.resolve(readPage(index)).then(foldPage).catch(() => foldPage([])));

    /** Cherche dans tout le document, en partant de la page affichée. Une nouvelle recherche arrête la précédente. */
    async function search() {
      const run = ++searches;
      const wanted = find.hidden ? '' : fold(query.value).trim();
      const start = currentPage() - 1;
      let hasText = false;
      let pause = performance.now();
      found = [];
      chosen = -1;
      paintFound();
      paintCount();
      if (wanted.length < 2) return;
      paintCount('Recherche…');
      for (let page = 0; page < pages.length; page += 1) {
        if (performance.now() - pause > 30) { // montre ce qui est trouvé, et laisse l'écran et le clavier répondre
          paintFound();
          if (chosen >= 0) paintCount();
          await new Promise((resolve) => setTimeout(resolve));
          pause = performance.now();
        }
        const { text, spots } = await readText(page);
        if (run !== searches || !reader.isConnected) return;
        hasText ||= Boolean(text.trim());
        const before = found.length;
        for (let at = text.indexOf(wanted); at >= 0; at = text.indexOf(wanted, at + wanted.length)) found.push({ page, first: spots[at], last: spots[at + wanted.length - 1] });
        if (chosen < 0 && page >= start && found.length > before) choose(before);
      }
      if (chosen < 0) choose(0);
      paintFound();
      paintCount(hasText ? 'Aucun résultat' : 'Pas de texte : document sans doute scanné');
    }
    function openFind() {
      const wasHidden = find.hidden;
      find.hidden = false;
      query.focus();
      query.select();
      if (wasHidden) void search();
    }
    function closeFind() {
      find.hidden = true;
      void search();
      frame.focus({ preventScroll: true });
    }
    /** Ctrl + F du navigateur ne verrait que les pages dessinées. Dans le champ, il garde son rôle habituel. */
    function onShortcut(event) {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'f' || event.target === query || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      openFind();
    }

    // --- Gestes ----------------------------------------------------------------------------------------------------------

    /** Le plein écran se quitte aussi avec Échap, ou quand la fiche se ferme : le bouton suit. */
    function paintFull() {
      const isFull = document.fullscreenElement === reader;
      const full = act('full');
      full.title = isFull ? 'Quitter le plein écran (Échap)' : 'Plein écran';
      full.setAttribute('aria-label', full.title);
      full.firstElementChild.textContent = isFull ? 'fullscreen_exit' : 'fullscreen';
      frame.focus({ preventScroll: true }); // les flèches et Page suivante font défiler aussitôt
    }

    const ACTIONS = {
      previous: () => goTo(currentPage() - 1), next: () => goTo(currentPage() + 1),
      find: () => (find.hidden ? openFind() : closeFind()), 'find-close': closeFind,
      full: () => void (document.fullscreenElement === reader ? document.exitFullscreen() : reader.requestFullscreen()),
      'found-previous': () => choose(chosen - 1), 'found-next': () => choose(chosen + 1)
    };
    reader.addEventListener('click', ({ target }) => ACTIONS[target.closest('[data-reader]')?.dataset.reader]?.());
    input.addEventListener('change', () => { goTo(Math.round(Number(input.value)) || currentPage()); input.value = currentPage(); });
    query.addEventListener('input', () => void search());
    find.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && event.target === query) choose(chosen + (event.shiftKey ? -1 : 1));
      else if (event.key === 'Escape') {
        event.stopPropagation(); // ferme la recherche, pas la fiche
        closeFind();
      }
    });
    document.addEventListener('keydown', onShortcut);
    reader.addEventListener('fullscreenchange', paintFull);
    frame.addEventListener('scroll', onMove, { passive: true });
    new ResizeObserver((_, observer) => {
      if (reader.isConnected) return resize();
      observer.disconnect();
      document.removeEventListener('keydown', onShortcut);
      CSS.highlights.delete('reader-found');
      CSS.highlights.delete('reader-chosen');
      return onClose();
    }).observe(frame);

    frame.append(...content);
    host.replaceChildren(reader);
    applyZoom(zoom, frame);
    onMove();
    return { reader, frame, paintFound };
  }

  global.TaskMDAReader = { create, createZoom };
}(window));
