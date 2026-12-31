/** Lecture des documents Word (.docx) dans le cadre commun (`taskmda-reader.js`). La bibliothèque `docxPreview` doit être chargée. */
(function (global) {
  'use strict';

  const MAX_WIDTH = 1100; // largeur confortable à lire en plein écran, comme pour un PDF
  const MARGIN = 16;

  /** Nœuds de texte d'une page, dans l'ordre de lecture. */
  function listTextNodes(page) {
    const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    return nodes;
  }
  /** Paragraphe d'un nœud : en changer vaut une fin de ligne. */
  const blockOf = (node) => node?.parentElement.closest('p, td, li');

  /** Affiche le document dans `host`, sauf si `isCurrent()` dit qu'un autre a été ouvert entre-temps. Rejette si le fichier est illisible. */
  async function open(host, bytes, isCurrent) {
    const styles = document.createElement('div');
    const body = document.createElement('div');
    await global.docx.renderAsync(bytes, body, styles, { className: 'nexus-docx-preview', breakPages: true, ignoreLastRenderedPageBreak: false, renderAltChunks: false, useBase64URL: true });
    if (!isCurrent()) return;
    const pages = [...body.querySelectorAll('.nexus-docx-preview-wrapper > section')];
    if (!pages.length) throw new Error('Document sans page');
    const nodes = []; // nœuds de texte de chaque page, relevés à la première recherche
    let pageWidth = 0;
    global.TaskMDAReader.create(host, {
      content: [styles, body],
      pages,
      readPage(index) {
        nodes[index] = listTextNodes(pages[index]);
        return nodes[index].map((node, rank, all) => ({ str: node.data, hasEOL: blockOf(node) !== blockOf(all[rank + 1]) }));
      },
      nodesOf: (index) => nodes[index],
      applyZoom(zoom, frame) {
        pageWidth ||= pages[0].getBoundingClientRect().width; // avant toute mise à l'échelle
        body.style.zoom = Math.min(frame.clientWidth - MARGIN, MAX_WIDTH) / pageWidth * zoom;
      }
    });
  }

  global.TaskMDAWordReader = { open };
}(window));
