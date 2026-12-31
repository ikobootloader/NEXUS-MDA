/** Lecture des documents Word (.docx) dans le cadre commun (`taskmda-reader.js`). La bibliothèque `docxPreview` doit être chargée. */
(function (global) {
  'use strict';

  const MAX_WIDTH = 1100; // largeur confortable à lire en plein écran, comme pour un PDF
  const MARGIN = 16;

  // --- Images que la bibliothèque ne sait pas lire ----------------------------------------------------------------------

  const ANCHOR = 'nexus-ancre-'; // style posé sur le fragment d'une image flottante, pour la retrouver à l'écran
  const ALIGNMENTS = { left: 0, inside: 0, top: 0, center: 0.5, right: 1, outside: 1, bottom: 1 };
  const all = (node, name) => [...node.getElementsByTagNameNS('*', name)];
  const child = (node, name) => [...node?.children || []].find(({ localName }) => localName === name);
  const numbers = (node, ...names) => names.map((name) => Number(node?.getAttribute(name)) || 0);
  function add(parent, name, attributes = {}) {
    const node = parent.ownerDocument.createElementNS(parent.namespaceURI, name);
    Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value));
    return parent.appendChild(node);
  }

  /** Images et formes remplies d'une image d'un groupe, chacune ramenée à sa place dans le dessin : `[{ fill, box }]`. */
  function listPictures(node, toBox = (box) => box) {
    const properties = child(node, 'spPr') || child(node, 'grpSpPr');
    const frame = child(properties, 'xfrm');
    const [x, y] = numbers(child(frame, 'off'), 'x', 'y');
    const [width, height] = numbers(child(frame, 'ext'), 'cx', 'cy');
    const fill = child(node, 'blipFill') || child(properties, 'blipFill');
    if (fill) return [{ fill, box: toBox([x, y, width, height]), rotation: frame?.getAttribute('rot') || 0 }];
    if (!['graphicData', 'wgp', 'grpSp', 'wpc'].includes(node.localName)) return [];
    const [innerX, innerY] = numbers(child(frame, 'chOff'), 'x', 'y');
    const [innerWidth, innerHeight] = numbers(child(frame, 'chExt'), 'cx', 'cy');
    const [scaleX, scaleY] = [width / innerWidth || 1, height / innerHeight || 1];
    // Le premier groupe occupe tout le dessin : sa propre position ne compte pas.
    const [left, top] = node.localName === 'grpSp' ? [x, y] : [0, 0];
    const inGroup = ([a, b, c, d]) => toBox([left + (a - innerX) * scaleX, top + (b - innerY) * scaleY, c * scaleX, d * scaleY]);
    return [...node.children].flatMap((item) => listPictures(item, inGroup));
  }

  /** Remplace un groupe ou une forme par ses images, seule chose que la bibliothèque sache dessiner. */
  function flattenDrawing(drawing) {
    const holder = drawing.firstElementChild;
    const graphic = child(holder, 'graphic');
    const data = child(graphic, 'graphicData');
    if (!data || child(data, 'pic')) return false;
    if (child(data, 'wsp') && all(data, 'txbxContent').length) return false; // zone de texte : la version de secours de Word garde son texte
    const pictures = listPictures(data);
    pictures.forEach(({ fill, box: [x, y, cx, cy], rotation }) => {
      const picture = add(add(holder.insertBefore(graphic.cloneNode(false), graphic), 'graphicData'), 'pic');
      add(picture, 'blipFill').append(...fill.cloneNode(true).childNodes);
      const frame = add(add(picture, 'spPr'), 'xfrm', { rot: rotation });
      add(frame, 'off', { x, y });
      add(frame, 'ext', { cx, cy });
    });
    if (pictures.length) graphic.remove();
    return pictures.length > 0;
  }

  /** Position demandée par Word à l'horizontale (`H`) ou à la verticale (`V`), en pixels. */
  function readPosition(anchor, axis) {
    const position = child(anchor, `position${axis}`);
    return { from: position?.getAttribute('relativeFrom') || '', align: child(position, 'align')?.textContent.trim(), offset: (Number(child(position, 'posOffset')?.textContent) || 0) / 9525 };
  }

  /** Une image devant ou derrière le texte : mise dans un fragment à elle, dont le style porte son rang dans `anchors`. */
  function markAnchor(drawing, anchors) {
    const anchor = child(drawing, 'anchor');
    const run = drawing.parentNode;
    if (!child(anchor, 'wrapNone') || run.localName !== 'r') return false;
    const own = run.cloneNode(false);
    add(add(own, 'w:rPr'), 'w:rStyle').setAttributeNS(run.namespaceURI, 'w:val', ANCHOR + anchors.length);
    const [width, height] = numbers(child(anchor, 'extent'), 'cx', 'cy').map((size) => size / 9525);
    anchors.push({ h: readPosition(anchor, 'H'), v: readPosition(anchor, 'V'), width, height, behind: /^(1|true)$/.test(anchor.getAttribute('behindDoc')) });
    own.append(drawing);
    run.before(own);
    return true;
  }

  /** Document réécrit pour que ses images groupées, de forme et d'objets Office s'affichent ; `anchors` reçoit les images flottantes. */
  async function prepareImages(bytes, anchors) {
    const zip = await global.JSZip.loadAsync(bytes);
    let changed = false;
    for (const file of zip.file(/^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/)) {
      const xml = new DOMParser().parseFromString(await file.async('string'), 'application/xml');
      const results = [
        ...all(xml, 'object').map((object) => {
          const picture = xml.createElementNS(object.namespaceURI, 'w:pict');
          picture.append(...object.childNodes);
          object.replaceWith(picture);
          return true;
        }),
        ...all(xml, 'AlternateContent').map((choice) => {
          const drawing = child(child(choice, 'Choice'), 'drawing');
          if (!drawing || !flattenDrawing(drawing)) return false;
          choice.replaceWith(drawing);
          return true;
        }),
        ...all(xml, 'drawing').map((drawing) => [flattenDrawing(drawing), markAnchor(drawing, anchors)].includes(true))
      ];
      if (!results.includes(true)) continue;
      zip.file(file.name, new XMLSerializer().serializeToString(xml));
      changed = true;
    }
    return changed ? zip.generateAsync({ type: 'uint8array' }) : bytes;
  }

  /** Une image d'un format que le navigateur ne lit pas laisse un cadre qui le dit, au lieu d'un vide. */
  async function explainMissingImages(body) {
    await Promise.all([...body.querySelectorAll('img, image')].map(async (image) => {
      const source = image.getAttribute('src') || image.getAttribute('href') || '';
      if (source.startsWith('data:') && await image.decode().then(() => true, () => false)) return;
      const format = /^data:image\/(?:x-)?(\w+)/.exec(source)?.[1].toUpperCase();
      const notice = document.createElement('span');
      const shown = image.closest('svg') || image;
      notice.className = 'word-missing-image';
      notice.style.cssText = shown.style.cssText;
      notice.textContent = source.startsWith('data:') ? `Image ${format || ''} non affichable ici : à voir dans Word` : 'Image non enregistrée dans le document';
      notice.title = notice.textContent;
      shown.replaceWith(notice);
    }));
  }

  /** Images devant ou derrière le texte, à la place voulue dans la page. La bibliothèque les place toutes par rapport au paragraphe. */
  function placeAnchors(pages, anchors) {
    pages.forEach((page) => anchors.forEach(({ h, v, width, height, behind }, index) => {
      page.querySelectorAll(`.nexus-docx-preview_${ANCHOR}${index} > div`).forEach((holder) => {
        const sheet = page.getBoundingClientRect();
        const now = holder.getBoundingClientRect();
        const padding = getComputedStyle(page);
        const place = ({ from, align, offset }, start, end, size, before, after, current, natural) => {
          const onSheet = from === 'page';
          if (!onSheet && !/argin|column/.test(from) && !align) return current; // par rapport au paragraphe : déjà en place
          const from0 = start + (onSheet ? 0 : before);
          const room = end - start - (onSheet ? 0 : before + after) - size;
          return current + from0 + (align ? room * (ALIGNMENTS[align] || 0) : offset) - natural;
        };
        const { left, top } = holder.style;
        const px = (value) => parseFloat(value) * 96 / 72 || 0; // la bibliothèque écrit en points
        holder.style.left = `${place(h, sheet.left, sheet.right, width, parseFloat(padding.paddingLeft), parseFloat(padding.paddingRight), px(left), now.left)}px`;
        holder.style.top = `${place(v, sheet.top, sheet.bottom, height, parseFloat(padding.paddingTop), parseFloat(padding.paddingBottom), px(top), now.top)}px`;
        if (behind) holder.style.zIndex = -1;
      });
    }));
  }

  // --- Lecture ----------------------------------------------------------------------------------------------------------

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
    const anchors = [];
    await global.docx.renderAsync(await prepareImages(bytes, anchors), body, styles, { className: 'nexus-docx-preview', breakPages: true, ignoreLastRenderedPageBreak: false, renderAltChunks: false, useBase64URL: true });
    await explainMissingImages(body);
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
        if (!pageWidth) { // avant toute mise à l'échelle
          pageWidth = pages[0].getBoundingClientRect().width;
          placeAnchors(pages, anchors);
        }
        body.style.zoom = Math.min(frame.clientWidth - MARGIN, MAX_WIDTH) / pageWidth * zoom;
      }
    });
  }

  global.TaskMDAWordReader = { open };
}(window));
