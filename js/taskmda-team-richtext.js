/**
 * Textes mis en forme : Markdown, nettoyage du HTML, éditeurs de description.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

function renderSafeMarkdown(text) {
  let html = escapeHtml(applyProfanityFilterToText(text || ''));
  html = html.replace(/^### (.*)$/gm, '<h4>$1</h4>');
  html = html.replace(/^## (.*)$/gm, '<h3>$1</h3>');
  html = html.replace(/^# (.*)$/gm, '<h2>$1</h2>');
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');
  html = html.replace(/`(.+?)`/g, '<code>$1</code>');
  html = html.replace(/\n/g, '<br>');
  return html;
}

function plainTextToRichHtml(text) {
  const normalized = String(text || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return '';
  return normalized
    .split(/\n{2,}/)
    .map(chunk => `<p>${escapeHtml(chunk).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

function sanitizeRichTextHtmlPreserve(htmlInput) {
  return sanitizeProjectDescriptionHtml(htmlInput, { allowRichTextInlineStyles: true });
}

const RICH_TAGS = new Set('p br strong em u s ul ol li h1 h2 h3 h4 h5 h6 blockquote code pre a img figure figcaption span div iframe details summary section article hr table thead tbody tr th td'.split(' '));
const STYLED_TAGS = new Set('p div span strong em u s a li h1 h2 h3 h4 h5 h6 blockquote'.split(' '));
const DIGEST_TAGS = new Set(['details', 'summary', 'section', 'article', 'div', 'span', 'p']);
const RICH_CLASS = /^ql-(align-(center|right|justify)|direction-rtl|indent-[1-9]|size-(small|large|huge)|font-[a-z0-9_-]{1,32})$/i;
/** Styles gardés dans une note ou une information : pour chacun, les valeurs admises. */
const RICH_STYLES = {
  'text-align': /^(left|center|right|justify)$/i,
  'font-weight': /^(normal|bold|[1-9]00)$/i,
  'font-style': /^(normal|italic)$/i,
  'text-decoration': /^(none|underline|line-through|underline line-through|line-through underline)$/i,
  'font-size': /^\d{1,3}(\.\d{1,2})?(px|em|rem|%)$/i
};
const SAFE_COLOR = /^(#[0-9a-f]{3,8}|rgba?\(\s*(\d{1,3}\s*,\s*){2,3}[\d.\s]+\)|hsla?\(\s*[\d.\s]+,\s*[\d.\s%]+,\s*[\d.\s%]+(?:,\s*[\d.\s]+)?\)|[a-z]{3,24})$/i;
const SAFE_LINK = /^(https?:\/\/|mailto:|#$|#[a-z0-9][a-z0-9:_-]{0,120}$)/i;
/** Lecteurs de vidéo admis dans un texte ; la politique de sécurité de la page (`frame-src`) a la même liste. */
const VIDEO_PATHS = { 'youtube.com': '/embed/', 'm.youtube.com': '/embed/', 'youtube-nocookie.com': '/embed/', 'player.vimeo.com': '/video/', 'dailymotion.com': '/embed/video/', 'loom.com': '/embed/' };

const readAttribute = (node, name) => (node.getAttribute(name) || '').trim();
const keepClasses = (node, test) => readAttribute(node, 'class').split(/\s+/).filter(test).join(' ');

function sanitizeVideoSrc(raw) {
  const url = URL.canParse(raw) && new URL(raw);
  const path = url && /^https?:$/.test(url.protocol) && VIDEO_PATHS[url.hostname.replace(/^www\./, '')];
  return path && url.pathname.startsWith(path) ? raw : '';
}

/** Surlignage choisi, et non fond de page : ni transparent, ni blanc ou presque, qui rendrait le texte illisible en mode sombre. */
function readHighlight(node) {
  const color = node.style.backgroundColor;
  if (!color || /^(white|transparent|inherit|initial|unset|revert)$/.test(color)) return '';
  const [red, green, blue, alpha = 1] = (color.match(/[\d.]+/g) || []).map(Number);
  const isBlank = alpha === 0 || (Math.min(red, green, blue) >= 200 && Math.max(red, green, blue) - Math.min(red, green, blue) < 24);
  return isBlank || !SAFE_COLOR.test(color) ? '' : `background-color:${color}`;
}

function sanitizeInlineStyle(style) {
  return style.split(';').map((rule) => {
    const [property, ...rest] = rule.split(':');
    const [name, value] = [property.trim().toLowerCase(), rest.join(':').trim()];
    if (name === 'color' || name === 'background-color') return SAFE_COLOR.test(value) ? `${name}:${value}` : '';
    return Object.hasOwn(RICH_STYLES, name) && RICH_STYLES[name].test(value) ? `${name}:${value.toLowerCase()}` : '';
  }).filter(Boolean).join(';');
}

function copyDigestAttributes(node, out) {
  const classes = keepClasses(node, (name) => /^feed-digest-[a-z0-9_-]{0,68}$/i.test(name));
  if (classes) out.className = classes;
  const id = readAttribute(node, 'id');
  if (/^feed-digest-[a-z0-9:_-]{1,120}$/i.test(id)) out.id = id;
  const view = readAttribute(node, 'data-feed-digest-view').toLowerCase();
  if (view === 'compact' || view === 'full') out.dataset.feedDigestView = view;
  const kind = readAttribute(node, 'data-feed-digest-kind').toLowerCase();
  if (/^[a-z0-9_-]{1,40}$/.test(kind)) out.dataset.feedDigestKind = kind;
}

/** Éléments recopiés avec les seuls attributs utiles ; une fonction renvoie `null` pour retirer l'élément. */
const RICH_ELEMENTS = {
  a(node, out) {
    const href = readAttribute(node, 'href');
    if (SAFE_LINK.test(href)) {
      out.setAttribute('href', href);
      if (!href.startsWith('#')) {
        out.target = '_blank';
        out.rel = 'noopener noreferrer';
      }
    }
    ['data-open-doc-ref', 'data-download-doc-ref', 'data-doc-id'].forEach((name) => {
      const value = readAttribute(node, name);
      if (value) out.setAttribute(name, value);
    });
    return out;
  },
  img(node, out) {
    const src = readAttribute(node, 'src');
    const alt = node.getAttribute('alt') || '';
    if (!/^data:image\//i.test(src)) {
      // Charger une image distante dirait à son serveur qui ouvre ce texte, et quand : un lien la remplace, sauf pour un mouchard.
      const isTiny = ['width', 'height'].some((name) => node.hasAttribute(name) && parseInt(node.getAttribute(name), 10) <= 3);
      if (!/^https?:\/\//i.test(src) || isTiny) return null;
      const link = out.ownerDocument.createElement('a');
      link.setAttribute('href', src);
      return Object.assign(link, { target: '_blank', rel: 'noopener noreferrer', textContent: `Image distante : ${alt.trim().slice(0, 180) || src.split('/')[2]}` });
    }
    const width = node.getAttribute('data-desc-image-width') || parseImageWidthPercentFromStyle(node.getAttribute('style')) || node.getAttribute('width');
    const percent = normalizeProjectImageWidthPercent(width);
    Object.entries({
      src, alt: alt.slice(0, 180), 'data-desc-image-id': readAttribute(node, 'data-desc-image-id') || uuidv4(), 'data-desc-image-width': percent,
      style: `width:${percent}%;max-width:100%;height:auto`, class: keepClasses(node, (name) => /^desc-img-align-(left|center|right)$/.test(name)).split(' ')[0] || 'desc-img-align-center'
    }).forEach(([name, value]) => out.setAttribute(name, value));
    return out;
  },
  iframe(node, out) {
    const src = sanitizeVideoSrc(readAttribute(node, 'src'));
    if (!src) return null;
    Object.entries({
      src, class: 'desc-video-embed', frameborder: '0', allowfullscreen: 'true', loading: 'lazy', referrerpolicy: 'strict-origin-when-cross-origin',
      allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share'
    }).forEach(([name, value]) => out.setAttribute(name, value));
    return out;
  }
};

/** Restes d'un ancien outil d'image, enregistrés avec le texte. */
function removeFormerImageTools(root) {
  root.querySelectorAll('.project-editor-image-overlay, .project-editor-image-overlay-panel, .project-editor-image-overlay-btn, .project-editor-image-resize-handle').forEach((node) => node.remove());
  const textOf = (node) => node.textContent.trim().toLowerCase();
  root.querySelectorAll('.material-symbols-outlined').forEach((node) => { if (['photo_size_select_large', 'open_with'].includes(textOf(node))) node.remove(); });
  root.querySelectorAll('p, div, span').forEach((node) => {
    if (textOf(node) !== 'photo_size_select_large') return;
    const { parentElement: parent, nextElementSibling: next } = node;
    node.remove();
    if (next && /^\d{1,3}%$/.test(textOf(next))) next.remove();
    if (parent?.matches('p, div, span') && !textOf(parent)) parent.remove();
  });
}

/**
 * Texte mis en forme, reconstruit élément par élément : n'y restent que les balises, attributs, styles et adresses admis ci-dessus.
 * `allowRichTextInlineStyles` : garde les styles de `RICH_STYLES`, et non le seul surlignage.
 */
function sanitizeProjectDescriptionHtml(htmlInput, { allowRichTextInlineStyles = false } = {}) {
  const html = String(htmlInput || '').trim();
  const doc = new DOMParser().parseFromString(`<div>${/<\/?[a-z][\s\S]*>/i.test(html) ? html : plainTextToRichHtml(html)}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';
  removeFormerImageTools(root);

  const copyChildren = (node, out) => {
    node.childNodes.forEach((child) => {
      const clean = copyNode(child);
      if (clean) out.append(clean);
    });
    return out;
  };
  function copyNode(node) {
    if (node.nodeType === Node.TEXT_NODE) return doc.createTextNode(node.data);
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    // Le gras et l'italique du navigateur, écrits dans une cellule de tableau.
    const name = node.tagName.toLowerCase();
    const tag = { b: 'strong', i: 'em' }[name] || name;
    if (!RICH_TAGS.has(tag)) return copyChildren(node, doc.createDocumentFragment());
    const out = doc.createElement(tag);
    if (tag === 'img' || tag === 'iframe') return RICH_ELEMENTS[tag](node, out);
    if (tag === 'a') RICH_ELEMENTS.a(node, out);
    if (node.colSpan > 1) out.colSpan = node.colSpan;
    if (node.rowSpan > 1) out.rowSpan = node.rowSpan;
    if (DIGEST_TAGS.has(tag)) copyDigestAttributes(node, out);
    if (tag === 'details' && node.hasAttribute('open')) out.setAttribute('open', '');
    if (STYLED_TAGS.has(tag)) {
      const classes = keepClasses(node, (token) => RICH_CLASS.test(token));
      if (classes) out.className = classes;
      const style = allowRichTextInlineStyles ? sanitizeInlineStyle(node.getAttribute('style') || '') : readHighlight(node);
      if (style) out.setAttribute('style', style);
    }
    return copyChildren(node, out);
  }
  return applyProfanityFilterToHtml(copyChildren(root, doc.createElement('div')).innerHTML.trim());
}

function getProjectDescriptionHtmlForStorage(editorId) {
  return sanitizeProjectDescriptionHtml(projectDescriptionQuillEditors.get(editorId).root.innerHTML);
}

function getProjectDescriptionPlainText(descriptionHtml = '') {
  const safeHtml = sanitizeProjectDescriptionHtml(descriptionHtml || '');
  if (!safeHtml) return '';
  return coreUtils.htmlToText(safeHtml).replace(/\s+/g, ' ');
}

function setProjectDescriptionEditorContent(editorId, value) {
  projectDescriptionQuillEditors.get(editorId).clipboard.dangerouslyPasteHTML(sanitizeProjectDescriptionHtml(value || '') || '<p><br></p>');
}

/** Change le texte d'un éditeur ouvert sans prendre le clavier ; le curseur reste devant le même texte. */
function replaceEditorText(editorId, html) {
  const quill = projectDescriptionQuillEditors.get(editorId);
  const active = document.activeElement;
  const range = quill.hasFocus() ? quill.getSelection() : null;
  const restoreCell = window.TaskMDAEditorTables.rememberCell(quill);
  // Une image ou un tableau compte pour un caractère, comme dans les positions de Quill.
  const readText = () => quill.getContents().map(({ insert }) => (typeof insert === 'string' ? insert : '\ufffc')).join('');
  const before = range ? readText() : '';
  setProjectDescriptionEditorContent(editorId, html);
  if (restoreCell()) return;
  if (range) {
    const [after, following] = [readText(), before.slice(range.index)];
    const isUnmoved = after.startsWith(before.slice(0, range.index)) || !after.endsWith(following);
    quill.setSelection(isUnmoved ? Math.min(range.index, after.length - 1) : after.length - following.length, 0);
  } else if (document.activeElement !== active) {
    document.activeElement.blur();
    active?.focus({ preventScroll: true });
  }
}

function focusElementById(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.focus();
  if (typeof el.select === 'function') {
    el.select();
  }
}

/** `tasks` et `library` désignent un onglet entier : une seule de ses vues activée suffit. */
function isProjectViewAllowed(view) {
  if (view === 'team') return true;
  if (view === 'tasks') return PROJECT_TASK_VIEWS.some((key) => isTabEnabled('project', key));
  if (view === 'library') return isTabEnabled('project', 'docs') || isTabEnabled('project', 'notes');
  if (view === 'activity' && !canReadProjectActivity(currentProjectState)) return false;
  return Boolean(VIEW_SECTION_META.project.tabs[view]) && isTabEnabled('project', view);
}

/**
 * Vue demandée si elle est permise, sinon la plus proche.
 * `tasks` : dernière présentation choisie, sinon celle que propose l'administrateur.
 */
function resolveProjectView(requested) {
  const defaultView = getDefaultTab('project');
  let candidates = [requested];
  if (requested === 'tasks' || PROJECT_TASK_VIEWS.includes(requested)) {
    candidates = [requested, localStorage.getItem(PROJECT_TASK_PRESENTATION_STORAGE_KEY), defaultView, ...PROJECT_TASK_VIEWS]
      .filter((view) => PROJECT_TASK_VIEWS.includes(view));
  }
  if (['docs', 'notes'].includes(requested)) candidates.push('library');
  return [...candidates, 'overview', ...PROJECT_TASK_VIEWS, 'library', 'chat', 'team'].find(isProjectViewAllowed);
}
