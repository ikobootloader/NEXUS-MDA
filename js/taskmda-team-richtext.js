/**
 * Textes mis en forme : Markdown, nettoyage du HTML, éditeurs de description.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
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

function looksLikeHtml(value) {
  return /<\/?[a-z][\s\S]*>/i.test(String(value || ''));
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

function sanitizeProjectDescriptionHtml(htmlInput, options = {}) {
  const parser = new DOMParser();
  const allowRichTextInlineStyles = options?.allowRichTextInlineStyles === true;
  const html = String(htmlInput || '').trim();
  const normalized = html
    ? (looksLikeHtml(html) ? html : plainTextToRichHtml(html))
    : '';
  const doc = parser.parseFromString(`<div>${normalized}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';

  root.querySelectorAll('.project-editor-image-overlay').forEach((el) => el.remove());
  root.querySelectorAll('.project-editor-image-overlay-panel').forEach((el) => el.remove());
  root.querySelectorAll('.project-editor-image-overlay-btn').forEach((el) => el.remove());
  root.querySelectorAll('.project-editor-image-resize-handle').forEach((el) => el.remove());
  root.querySelectorAll('.material-symbols-outlined').forEach((el) => {
    const text = String(el.textContent || '').trim().toLowerCase();
    if (text === 'photo_size_select_large' || text === 'open_with') {
      el.remove();
    }
  });
  root.querySelectorAll('p,div,span').forEach((el) => {
    const text = String(el.textContent || '').trim().toLowerCase();
    if (text !== 'photo_size_select_large') return;
    const parent = el.parentElement;
    const next = el.nextElementSibling;
    el.remove();
    if (next && /^\s*\d{1,3}%\s*$/.test(String(next.textContent || '').trim())) {
      next.remove();
    }
    if (parent && ['p', 'div', 'span'].includes(parent.tagName.toLowerCase()) && !String(parent.textContent || '').trim()) {
      parent.remove();
    }
  });

  const allowedTags = new Set(['p', 'br', 'strong', 'em', 'u', 's', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'code', 'pre', 'a', 'img', 'figure', 'figcaption', 'span', 'div', 'iframe', 'details', 'summary', 'section', 'article', 'hr', 'table', 'thead', 'tbody', 'tr', 'th', 'td']);
  const allowedImageClasses = new Set(['desc-img-align-left', 'desc-img-align-center', 'desc-img-align-right']);
  const allowedDigestClassTokens = new Set([
    'feed-digest-block',
    'feed-digest-panels',
    'feed-digest-panel-compact',
    'feed-digest-panel-full',
    'feed-digest-mail-html',
    'feed-digest-pdf-pages',
    'feed-digest-pdf-page',
    'feed-digest-compact-note'
  ]);

  function sanitizeDigestClassList(value) {
    return String(value || '')
      .split(/\s+/)
      .map((token) => token.trim())
      .filter(Boolean)
      .filter((token) => token.startsWith('feed-digest-') || allowedDigestClassTokens.has(token))
      .filter((token) => /^[a-z0-9_-]{1,80}$/i.test(token))
      .join(' ');
  }

  function copyDigestSafeAttributes(sourceEl, targetEl) {
    if (!(sourceEl instanceof Element) || !(targetEl instanceof Element)) return;
    const cls = sanitizeDigestClassList(sourceEl.getAttribute('class'));
    if (cls) targetEl.setAttribute('class', cls);
    const id = String(sourceEl.getAttribute('id') || '').trim();
    if (/^feed-digest-[a-z0-9:_-]{1,120}$/i.test(id)) {
      targetEl.setAttribute('id', id);
    }
    const feedDigestView = String(sourceEl.getAttribute('data-feed-digest-view') || '').trim().toLowerCase();
    if (feedDigestView === 'compact' || feedDigestView === 'full') {
      targetEl.setAttribute('data-feed-digest-view', feedDigestView);
    }
    const kind = String(sourceEl.getAttribute('data-feed-digest-kind') || '').trim().toLowerCase();
    if (kind && /^[a-z0-9_-]{1,40}$/.test(kind)) {
      targetEl.setAttribute('data-feed-digest-kind', kind);
    }
  }

  function sanitizeRichTextClassList(value) {
    return String(value || '')
      .split(/\s+/)
      .map((token) => token.trim())
      .filter(Boolean)
      .filter((token) => /^ql-(align-(center|right|justify)|direction-rtl|indent-[1-9]|size-(small|large|huge)|font-[a-z0-9_-]{1,32})$/i.test(token))
      .join(' ');
  }

  function isSafeColor(value) {
    const raw = String(value || '').trim();
    if (!raw) return false;
    if (/^#([0-9a-f]{3,8})$/i.test(raw)) return true;
    if (/^rgba?\(\s*(\d{1,3}\s*,\s*){2,3}[\d.\s]+\)$/i.test(raw)) return true;
    if (/^hsla?\(\s*[\d.\s]+,\s*[\d.\s%]+,\s*[\d.\s%]+(?:,\s*[\d.\s]+)?\)$/i.test(raw)) return true;
    return /^[a-z]{3,24}$/i.test(raw);
  }

  function sanitizeRichTextInlineStyle(value) {
    if (!allowRichTextInlineStyles) return '';
    const allowedEntries = [];
    String(value || '')
      .split(';')
      .map((row) => row.trim())
      .filter(Boolean)
      .forEach((row) => {
        const idx = row.indexOf(':');
        if (idx <= 0) return;
        const prop = row.slice(0, idx).trim().toLowerCase();
        const val = row.slice(idx + 1).trim();
        if (!val) return;
        if (prop === 'text-align' && /^(left|center|right|justify)$/i.test(val)) {
          allowedEntries.push(`text-align:${val.toLowerCase()}`);
          return;
        }
        if (prop === 'font-weight' && /^(normal|bold|[1-9]00)$/i.test(val)) {
          allowedEntries.push(`font-weight:${val.toLowerCase()}`);
          return;
        }
        if (prop === 'font-style' && /^(normal|italic)$/i.test(val)) {
          allowedEntries.push(`font-style:${val.toLowerCase()}`);
          return;
        }
        if (prop === 'text-decoration' && /^(none|underline|line-through|underline line-through|line-through underline)$/i.test(val.toLowerCase())) {
          allowedEntries.push(`text-decoration:${val.toLowerCase()}`);
          return;
        }
        if ((prop === 'color' || prop === 'background-color') && isSafeColor(val)) {
          allowedEntries.push(`${prop}:${val}`);
          return;
        }
        if (prop === 'font-size' && /^([0-9]{1,3}(\.[0-9]{1,2})?)(px|em|rem|%)$/i.test(val)) {
          allowedEntries.push(`font-size:${val.toLowerCase()}`);
        }
      });
    return allowedEntries.join(';');
  }

  function safeHref(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    const lower = raw.toLowerCase();
    if (raw === '#') return raw;
    if (/^#[a-z0-9][a-z0-9:_-]{0,120}$/i.test(raw)) return raw;
    if (lower.startsWith('http://') || lower.startsWith('https://') || lower.startsWith('mailto:')) return raw;
    return '';
  }

  function safeImageSrc(value) {
    const raw = String(value || '').trim();
    return raw.toLowerCase().startsWith('data:image/') ? raw : '';
  }

  /** Charger une image distante dirait à son serveur qui ouvre ce texte, et quand : un lien la remplace, sauf pour un mouchard. */
  function replaceRemoteImage(node) {
    const src = String(node.getAttribute('src') || '').trim();
    const isTiny = ['width', 'height'].some((name) => node.hasAttribute(name) && parseInt(node.getAttribute(name), 10) <= 3);
    if (!/^https?:\/\//i.test(src) || isTiny) return null;
    const link = doc.createElement('a');
    link.setAttribute('href', src);
    link.setAttribute('target', '_blank');
    link.setAttribute('rel', 'noopener noreferrer');
    link.textContent = `Image distante : ${String(node.getAttribute('alt') || '').trim().slice(0, 180) || src.split('/')[2]}`;
    return link;
  }

  function safeVideoEmbedSrc(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    let url;
    try {
      url = new URL(raw);
    } catch {
      return '';
    }
    const protocol = String(url.protocol || '').toLowerCase();
    if (protocol !== 'https:' && protocol !== 'http:') return '';
    const hostname = String(url.hostname || '').toLowerCase().replace(/^www\./, '');
    const pathname = String(url.pathname || '');
    if (hostname === 'youtube.com' || hostname === 'm.youtube.com') {
      if (pathname.startsWith('/embed/')) return raw;
      return '';
    }
    if (hostname === 'youtube-nocookie.com' && pathname.startsWith('/embed/')) return raw;
    if (hostname === 'player.vimeo.com' && pathname.startsWith('/video/')) return raw;
    if (hostname === 'dailymotion.com' && pathname.startsWith('/embed/video/')) return raw;
    if (hostname === 'loom.com' && pathname.startsWith('/embed/')) return raw;
    return '';
  }

  function safeImageWidthPercent(node) {
    if (!(node instanceof Element)) return 100;
    const dataWidth = node.getAttribute('data-desc-image-width');
    if (dataWidth) return normalizeProjectImageWidthPercent(dataWidth, 100);
    const styleWidth = parseImageWidthPercentFromStyle(node.getAttribute('style'));
    if (styleWidth) return styleWidth;
    const widthAttr = node.getAttribute('width');
    if (widthAttr) return normalizeProjectImageWidthPercent(widthAttr, 100);
    return 100;
  }

  function sanitizeNode(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      return doc.createTextNode(node.textContent || '');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return null;
    }
    const tag = node.tagName.toLowerCase();
    if (!allowedTags.has(tag)) {
      const fragment = doc.createDocumentFragment();
      Array.from(node.childNodes || []).forEach((child) => {
        const sanitizedChild = sanitizeNode(child);
        if (sanitizedChild) fragment.appendChild(sanitizedChild);
      });
      return fragment;
    }

    const out = doc.createElement(tag);
    if (tag === 'a') {
      const href = safeHref(node.getAttribute('href'));
      if (href) {
        out.setAttribute('href', href);
        if (!href.startsWith('#')) {
          out.setAttribute('target', '_blank');
          out.setAttribute('rel', 'noopener noreferrer');
        }
      }
      const openDocRef = String(node.getAttribute('data-open-doc-ref') || '').trim();
      if (openDocRef) out.setAttribute('data-open-doc-ref', openDocRef);
      const downloadDocRef = String(node.getAttribute('data-download-doc-ref') || '').trim();
      if (downloadDocRef) out.setAttribute('data-download-doc-ref', downloadDocRef);
      const docId = String(node.getAttribute('data-doc-id') || '').trim();
      if (docId) out.setAttribute('data-doc-id', docId);
      const cls = String(node.getAttribute('class') || '').split(/\s+/).filter(Boolean);
      if (cls.includes('workspace-action-inline')) {
        out.setAttribute('class', 'workspace-action-inline');
      }
    } else if (tag === 'img') {
      const src = safeImageSrc(node.getAttribute('src'));
      if (!src) return replaceRemoteImage(node);
      out.setAttribute('src', src);
      out.setAttribute('alt', String(node.getAttribute('alt') || '').slice(0, 180));
      const currentId = String(node.getAttribute('data-desc-image-id') || '').trim();
      out.setAttribute('data-desc-image-id', currentId || uuidv4());
      const widthPercent = safeImageWidthPercent(node);
      out.setAttribute('data-desc-image-width', String(widthPercent));
      out.setAttribute('style', `width:${widthPercent}%;max-width:100%;height:auto`);
      const cls = String(node.getAttribute('class') || '').split(/\s+/).find(c => allowedImageClasses.has(c));
      out.setAttribute('class', cls || 'desc-img-align-center');
      return out;
    } else if (tag === 'iframe') {
      const src = safeVideoEmbedSrc(node.getAttribute('src'));
      if (!src) return null;
      out.setAttribute('src', src);
      out.setAttribute('class', 'desc-video-embed');
      out.setAttribute('frameborder', '0');
      out.setAttribute('allowfullscreen', 'true');
      out.setAttribute('loading', 'lazy');
      out.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      out.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share');
      return out;
    } else if (tag === 'details') {
      copyDigestSafeAttributes(node, out);
      if (node.hasAttribute('open')) out.setAttribute('open', '');
    } else if (tag === 'summary' || tag === 'section' || tag === 'article' || tag === 'div' || tag === 'span' || tag === 'p') {
      copyDigestSafeAttributes(node, out);
    }
    if (allowRichTextInlineStyles && ['p', 'div', 'span', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote'].includes(tag)) {
      const safeClassList = sanitizeRichTextClassList(node.getAttribute('class'));
      if (safeClassList) out.setAttribute('class', safeClassList);
      const safeStyle = sanitizeRichTextInlineStyle(node.getAttribute('style'));
      if (safeStyle) out.setAttribute('style', safeStyle);
    }

    Array.from(node.childNodes || []).forEach((child) => {
      const sanitizedChild = sanitizeNode(child);
      if (sanitizedChild) out.appendChild(sanitizedChild);
    });
    return out;
  }

  const sanitized = doc.createElement('div');
  Array.from(root.childNodes || []).forEach((child) => {
    const clean = sanitizeNode(child);
    if (clean) sanitized.appendChild(clean);
  });
  return applyProfanityFilterToHtml(sanitized.innerHTML.trim());
}

function getProjectDescriptionHtmlForStorage(editorId, fallbackInputId) {
  const editor = document.getElementById(editorId);
  const fallbackInput = document.getElementById(fallbackInputId);
  const quill = projectDescriptionQuillEditors.get(editorId);
  const raw = quill
    ? quill.root.innerHTML
    : (editor ? editor.innerHTML : (fallbackInput?.value || ''));
  const sanitized = sanitizeProjectDescriptionHtml(raw);
  if (fallbackInput) fallbackInput.value = sanitized;
  return sanitized;
}

function getProjectDescriptionPlainText(descriptionHtml = '') {
  const safeHtml = sanitizeProjectDescriptionHtml(descriptionHtml || '');
  if (!safeHtml) return '';
  const doc = new DOMParser().parseFromString(`<div>${safeHtml}</div>`, 'text/html');
  return String(doc.body.textContent || '')
    .replace(/\s+/g, ' ')
    .trim();
}

function setProjectDescriptionEditorContent(editorId, inputId, value) {
  const editor = document.getElementById(editorId);
  const hiddenInput = document.getElementById(inputId);
  const safeHtml = sanitizeProjectDescriptionHtml(value || '');
  const quill = projectDescriptionQuillEditors.get(editorId);
  if (quill) {
    quill.clipboard.dangerouslyPasteHTML(safeHtml || '<p><br></p>');
  }
  if (editor) {
    if (!quill) editor.innerHTML = safeHtml;
    if (activeProjectEditorId === editor.id) {
      clearProjectEditorImageSelection();
    }
  }
  if (hiddenInput) hiddenInput.value = safeHtml;
}

/** Change le texte d'un éditeur ouvert sans prendre le clavier ; le curseur reste devant le même texte. */
function replaceEditorText(editorId, inputId, html) {
  const quill = projectDescriptionQuillEditors.get(editorId);
  const active = document.activeElement;
  const range = quill?.hasFocus() ? quill.getSelection() : null;
  const before = range ? quill.getText() : '';
  setProjectDescriptionEditorContent(editorId, inputId, html);
  if (range) {
    const [after, following] = [quill.getText(), before.slice(range.index)];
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
