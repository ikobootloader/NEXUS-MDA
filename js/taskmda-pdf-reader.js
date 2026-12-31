/**
 * Lecteur de PDF : les pages se suivent dans un cadre qui défile. Chacune est dessinée quand elle approche de l'écran,
 * puis libérée quand elle s'en éloigne : un long document s'ouvre aussi vite qu'un court. Le texte se sélectionne, se copie
 * et se cherche dans tout le document, pages non dessinées comprises.
 */
(function (global) {
  'use strict';

  const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4]; // 1 : la page prend toute la largeur
  const MAX_PIXELS = 12e6; // au-delà, une page agrandie perd un peu en netteté plutôt que de saturer la mémoire

  const SPOT = 1e6; // repère d'un caractère : numéro du morceau de texte × SPOT + position dans ce morceau

  const button = (act, icon, label) => `<button type="button" class="project-icon-btn" data-pdf="${act}" aria-label="${label}" title="${label}"><span class="material-symbols-outlined" aria-hidden="true">${icon}</span></button>`;

  /** Pour comparer : sans accents ni majuscules, avec une seule sorte d'espace et d'apostrophe. */
  const fold = (text) => global.TaskMDACoreUtils.normalizeSearch(text).replace(/\s+/g, ' ').replace(/[’‘]/g, "'");

  /** Texte d'une page à comparer, et le repère de chacun de ses caractères. Une fin de ligne vaut une espace. */
  function foldPage(items) {
    const letters = [];
    const spots = [];
    items.forEach(({ str, hasEOL }, index) => {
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

  /** Affiche le PDF dans `host`. Rejette si le fichier est illisible ou protégé. */
  async function open(host, bytes) {
    const pdf = await global.pdfjsLib.getDocument({ data: bytes, isEvalSupported: false }).promise;
    const { width, height } = (await pdf.getPage(1)).getViewport({ scale: 1 });
    host.innerHTML = `<div class="pdf-reader">
      <div class="pdf-bar" role="toolbar" aria-label="Lecture du PDF">
        ${button('previous', 'keyboard_arrow_up', 'Page précédente')}${button('next', 'keyboard_arrow_down', 'Page suivante')}
        <label>Page <input class="project-input" type="number" min="1" max="${pdf.numPages}" value="1"> sur ${pdf.numPages}</label>
        <span class="pdf-zoom" aria-label="Zoom du PDF"><span class="pdf-wheel-hint">Ctrl + molette</span>${button('out', 'zoom_out', 'Réduire')}<button type="button" class="home-link" data-pdf="fit" title="Revenir à 100 %"></button>${button('in', 'zoom_in', 'Agrandir')}${button('find', 'search', 'Rechercher dans le PDF (Ctrl + F)')}${button('full', 'fullscreen', 'Plein écran')}</span>
      </div>
      <div class="pdf-bar pdf-find" role="search" hidden>
        <input class="project-input is-search" type="search" placeholder="Rechercher dans le PDF" aria-label="Rechercher dans le PDF">
        <span role="status"></span>
        ${button('found-previous', 'keyboard_arrow_up', 'Résultat précédent')}${button('found-next', 'keyboard_arrow_down', 'Résultat suivant')}${button('find-close', 'close', 'Fermer la recherche')}
      </div>
      <div class="pdf-pages" tabindex="0" role="document" aria-label="Pages du PDF">${Array.from({ length: pdf.numPages }, (_, index) => `<section class="pdf-page" data-page="${index + 1}" aria-label="Page ${index + 1}" style="aspect-ratio:${width} / ${height}"></section>`).join('')}</div></div>`;
    const reader = host.firstElementChild;
    const frame = reader.querySelector('.pdf-pages');
    const input = reader.querySelector('[type="number"]');
    const find = reader.querySelector('.pdf-find');
    const query = find.querySelector('input');
    const pages = [...frame.children];
    const near = new Set(); // pages à l'écran ou proches
    const layers = new Map(); // page dessinée → morceaux de son texte
    const texts = []; // texte à comparer de chaque page, lu une seule fois
    let found = []; // résultats, dans l'ordre du document
    let chosen = -1;
    let isAiming = false; // le résultat choisi attend que sa page soit dessinée
    let searches = 0;
    let zoom = 1;
    let place = [0, 0]; // milieu du cadre, en part de la hauteur et de la largeur totales
    let drawing = Promise.resolve(); // une page à la fois

    async function draw(section) {
      const shownWidth = section.clientWidth;
      if (!near.has(section) || !shownWidth || Number(section.dataset.width) === shownWidth) return;
      const page = await pdf.getPage(Number(section.dataset.page));
      const size = page.getViewport({ scale: 1 });
      section.style.aspectRatio = `${size.width} / ${size.height}`;
      const scale = shownWidth / size.width;
      const viewport = page.getViewport({ scale });
      const density = Math.min(global.devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / (viewport.width * viewport.height)));
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width * density);
      canvas.height = Math.floor(viewport.height * density);
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: page.getViewport({ scale: scale * density }) }).promise;
      const textDivs = [];
      const text = document.createElement('div');
      text.className = 'pdf-text';
      await global.pdfjsLib.renderTextLayer({ textContent: await page.getTextContent(), container: text, viewport, textDivs }).promise;
      if (!near.has(section)) return;
      section.dataset.width = shownWidth;
      section.replaceChildren(canvas, text); // l'ancien dessin reste visible jusque-là
      layers.set(section, textDivs);
      paintFound();
    }
    const plan = (section) => {
      drawing = drawing.then(() => draw(section)).catch((error) => {
        if (reader.isConnected) console.warn('[PDF] page illisible', section.dataset.page, error);
      });
    };
    const watcher = new IntersectionObserver((entries) => entries.forEach(({ target, isIntersecting }) => {
      if (isIntersecting) {
        near.add(target);
        plan(target);
      } else if (near.delete(target)) {
        delete target.dataset.width;
        layers.delete(target);
        target.replaceChildren();
      }
    }), { root: frame, rootMargin: '100% 0px' });

    const isAtEnd = () => frame.scrollTop > 0 && frame.scrollTop + frame.clientHeight >= frame.scrollHeight - 2;
    const currentPage = () => (isAtEnd() ? pages.length : Math.max(1, pages.findLastIndex((section) => section.offsetTop <= frame.scrollTop + frame.clientHeight / 3) + 1));
    const goTo = (number) => { frame.scrollTop = pages[Math.min(pages.length, Math.max(1, number)) - 1].offsetTop - 8; };
    function onMove() {
      place = [(frame.scrollTop + frame.clientHeight / 2) / frame.scrollHeight, (frame.scrollLeft + frame.clientWidth / 2) / frame.scrollWidth];
      paintBar();
    }
    /** Après un agrandissement : ce qui était au milieu du cadre y reste, et les pages proches sont redessinées. */
    function keepPlace() {
      const [down, across] = place;
      frame.scrollTop = down * frame.scrollHeight - frame.clientHeight / 2;
      frame.scrollLeft = across * frame.scrollWidth - frame.clientWidth / 2;
      near.forEach(plan);
      paintBar();
    }
    function paintBar() {
      const number = currentPage();
      if (document.activeElement !== input) input.value = number;
      reader.querySelector('[data-pdf="previous"]').disabled = number === 1 && frame.scrollTop < 9;
      reader.querySelector('[data-pdf="next"]').disabled = number === pages.length;
      reader.querySelector('[data-pdf="out"]').disabled = zoom === ZOOMS[0];
      reader.querySelector('[data-pdf="in"]').disabled = zoom === ZOOMS.at(-1);
      reader.querySelector('[data-pdf="fit"]').textContent = `${Math.round(zoom * 100)} %`;
    }
    function setZoom(next) {
      if (!next || next === zoom) return;
      zoom = next;
      frame.style.setProperty('--zoom', zoom);
      keepPlace();
    }
    const zoomBy = (step) => setZoom(ZOOMS[ZOOMS.indexOf(zoom) + step]);

    function rangeOf({ page, first, last }) {
      const spans = layers.get(pages[page]);
      if (!spans) return null;
      const range = document.createRange();
      range.setStart(spans[Math.floor(first / SPOT)].firstChild, first % SPOT);
      range.setEnd(spans[Math.floor(last / SPOT)].firstChild, last % SPOT + 1);
      return range;
    }
    /** Surligne les résultats des pages dessinées, et amène à l'écran celui qui est choisi. */
    function paintFound() {
      const ranges = found.map(rangeOf);
      const current = ranges[chosen];
      CSS.highlights.set('pdf-found', new Highlight(...ranges.filter((range) => range && range !== current)));
      CSS.highlights.set('pdf-chosen', new Highlight(...(current ? [current] : [])));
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
      if (!layers.has(pages[page])) goTo(page + 1);
      paintFound();
      paintCount();
    }
    function paintCount(empty = '') {
      find.querySelector('[role="status"]').textContent = found.length ? `${chosen + 1} sur ${found.length}` : empty;
      find.querySelectorAll('[data-pdf^="found-"]').forEach((item) => { item.disabled = !found.length; });
    }
    const readText = (index) => (texts[index] ??= pdf.getPage(index + 1).then((page) => page.getTextContent()).then(({ items }) => foldPage(items)).catch(() => foldPage([])));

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
        if (performance.now() - pause > 30) { // laisse l'écran et le clavier répondre
          await new Promise((resolve) => setTimeout(resolve));
          pause = performance.now();
        }
        const { text, spots } = await readText(page);
        if (run !== searches || !reader.isConnected) return;
        hasText ||= Boolean(text.trim());
        const before = found.length;
        for (let at = text.indexOf(wanted); at >= 0; at = text.indexOf(wanted, at + wanted.length)) found.push({ page, first: spots[at], last: spots[at + wanted.length - 1] });
        if (found.length === before) continue;
        if (chosen < 0 && page >= start) choose(before);
        else if (layers.has(pages[page])) paintFound();
        if (chosen >= 0) paintCount();
      }
      if (chosen < 0) choose(0);
      if (!found.length) paintCount(hasText ? 'Aucun résultat' : 'Pas de texte : document sans doute scanné');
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

    /** Le plein écran se quitte aussi avec Échap, ou quand la fiche se ferme : le bouton suit. */
    function paintFull() {
      const isFull = document.fullscreenElement === reader;
      const full = reader.querySelector('[data-pdf="full"]');
      full.title = isFull ? 'Quitter le plein écran (Échap)' : 'Plein écran';
      full.setAttribute('aria-label', full.title);
      full.firstElementChild.textContent = isFull ? 'fullscreen_exit' : 'fullscreen';
      frame.focus({ preventScroll: true }); // les flèches et Page suivante font défiler aussitôt
    }

    const ACTIONS = {
      previous: () => goTo(currentPage() - 1), next: () => goTo(currentPage() + 1),
      out: () => zoomBy(-1), in: () => zoomBy(1), fit: () => setZoom(1),
      find: () => (find.hidden ? openFind() : closeFind()), 'find-close': closeFind,
      full: () => void (document.fullscreenElement === reader ? document.exitFullscreen() : reader.requestFullscreen()),
      'found-previous': () => choose(chosen - 1), 'found-next': () => choose(chosen + 1)
    };
    reader.addEventListener('click', ({ target }) => ACTIONS[target.closest('[data-pdf]')?.dataset.pdf]?.());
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
    frame.addEventListener('wheel', (event) => {
      if (!event.ctrlKey) return;
      event.preventDefault(); // Ctrl + molette agrandit la page, pas toute l'application
      zoomBy(event.deltaY < 0 ? 1 : -1);
    }, { passive: false });
    new ResizeObserver((_, observer) => {
      if (!reader.isConnected) { // fiche fermée, ou autre fichier
        observer.disconnect();
        watcher.disconnect();
        near.clear();
        document.removeEventListener('keydown', onShortcut);
        CSS.highlights.delete('pdf-found');
        CSS.highlights.delete('pdf-chosen');
        void pdf.destroy();
      } else keepPlace();
    }).observe(frame);
    pages.forEach((section) => watcher.observe(section));
    onMove();
  }

  global.TaskMDAPdfReader = { open };
}(window));
