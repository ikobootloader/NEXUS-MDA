/**
 * Lecture des PDF dans le cadre commun (`taskmda-reader.js`) : chaque page est dessinée quand elle approche de l'écran, puis
 * libérée quand elle s'en éloigne : un long document s'ouvre aussi vite qu'un court. Le texte se sélectionne et se copie.
 */
(function (global) {
  'use strict';

  const MAX_PIXELS = 12e6; // au-delà, une page agrandie perd un peu en netteté plutôt que de saturer la mémoire

  /** Affiche le PDF dans `host`. Rejette si le fichier est illisible ou protégé. */
  async function open(host, bytes) {
    const pdf = await global.pdfjsLib.getDocument({ data: bytes }).promise;
    const { width, height } = (await pdf.getPage(1)).getViewport({ scale: 1 });
    const near = new Set(); // pages à l'écran ou proches
    const layers = new Map(); // page dessinée → morceaux de son texte
    let drawing = Promise.resolve(); // une page à la fois
    const pages = Array.from({ length: pdf.numPages }, (_, index) => {
      const section = document.createElement('section');
      section.className = 'pdf-page';
      section.dataset.page = index + 1;
      section.setAttribute('aria-label', `Page ${index + 1}`);
      section.style.aspectRatio = `${width} / ${height}`;
      return section;
    });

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
      await page.render({ canvas, viewport: page.getViewport({ scale: scale * density }) }).promise;
      const text = document.createElement('div');
      text.className = 'pdf-text';
      text.style.setProperty('--total-scale-factor', scale);
      const textLayer = new global.pdfjsLib.TextLayer({ textContentSource: await page.getTextContent(), container: text, viewport });
      await textLayer.render();
      if (!near.has(section)) return;
      section.dataset.width = shownWidth;
      section.replaceChildren(canvas, text); // l'ancien dessin reste visible jusque-là
      layers.set(section, textLayer.textDivs);
      paintFound();
    }
    const plan = (section) => {
      drawing = drawing.then(() => draw(section)).catch((error) => {
        if (reader.isConnected) console.warn('[PDF] page illisible', section.dataset.page, error);
      });
    };

    const { reader, frame, paintFound } = global.TaskMDAReader.create(host, {
      content: pages,
      pages,
      readPage: async (index) => (await (await pdf.getPage(index + 1)).getTextContent()).items,
      nodesOf: (index) => layers.get(pages[index])?.map((span) => span.firstChild),
      applyZoom(zoom, shownFrame) {
        shownFrame.style.setProperty('--zoom', zoom);
        near.forEach(plan);
      },
      onClose() {
        watcher.disconnect();
        near.clear();
        void pdf.loadingTask.destroy();
      }
    });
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
    pages.forEach((section) => watcher.observe(section));
  }

  global.TaskMDAPdfReader = { open };
}(window));
