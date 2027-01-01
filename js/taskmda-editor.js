/**
 * Éditeurs de texte mis en forme (Quill) : barre d'outils, émojis, vidéos, tableaux (`taskmda-editor-tables.js`), liens internes, largeur des images.
 *
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

{
  const { Quill } = window;
  // Accessibilité clavier : Tab quitte l'éditeur au lieu d'insérer une tabulation. L'indentation des listes et des blocs
  // de code par Tab, gérée par d'autres raccourcis de Quill, est conservée.
  Quill.imports['modules/keyboard'].DEFAULTS.bindings.tab.handler = () => true;
  // Quill analysait ce HTML dans la page même : un gestionnaire (`onerror`…) s'y exécutait (CVE-2021-3163). Il est lu à part,
  // sans rien lancer, et n'entre dans la page qu'avec ces attributs. Le style reste : `readTable` y lit le gras et les lignes masquées.
  const SAFE_ATTRIBUTES = /^(style|class|href|src|alt|title|width|height|colspan|rowspan|data-[\w-]+)$/;
  const { prototype } = Quill.imports['modules/clipboard'];
  const { convert } = prototype;
  prototype.convert = function convertSafely(html) {
    if (typeof html !== 'string') return convert.call(this, html);
    const { body } = new DOMParser().parseFromString(html.replace(/>\r?\n +</g, '><'), 'text/html');
    body.querySelectorAll('script, style, iframe, object, embed, svg, math, template, link, meta, base').forEach((node) => node.remove());
    body.querySelectorAll('*').forEach((node) => [...node.attributes].forEach(({ name }) => {
      if (!SAFE_ATTRIBUTES.test(name)) node.removeAttribute(name);
    }));
    this.container.replaceChildren(...body.childNodes);
    return convert.call(this);
  };
  if (!Quill.imports['modules/imageResize']) Quill.register('modules/imageResize', window.ImageResize);
  // Liens internes vers une pièce jointe de tâche (`#task-attachment:<id>`) : le filtre de protocole de Quill les
  // remplacerait par `about:blank` lorsque l'application est ouverte en `file://`.
  const link = Quill.imports['formats/link'];
  const sanitizeLink = link.sanitize;
  link.sanitize = function sanitizeWithTaskAttachmentLinks(url) {
    return /^#task-attachment:[a-z0-9-]{1,80}$/i.test(String(url || '')) ? url : sanitizeLink.call(this, url);
  };
}

const EDITOR_TOOLBAR = [
  [{ header: [1, 2, 3, false] }],
  [{ size: ['small', false, 'large', 'huge'] }],
  ['bold', 'italic', 'underline', 'blockquote'],
  [{ list: 'ordered' }, { list: 'bullet' }],
  ['code', 'code-block'],
  [{ align: [] }],
  [{ background: [] }],
  ['link', 'image', 'video', 'table', 'emoji', 'digest', 'clean']
];

function normalizeProjectImageWidthPercent(value, fallback = 100) {
  const raw = Number.parseFloat(String(value ?? '').replace(',', '.').replace('%', '').trim());
  if (!Number.isFinite(raw)) return fallback;
  return Math.max(15, Math.min(100, Math.round(raw)));
}

function parseImageWidthPercentFromStyle(styleValue) {
  const match = String(styleValue || '').match(/width\s*:\s*([0-9.]+)\s*%/i);
  return match ? normalizeProjectImageWidthPercent(match[1], 100) : null;
}

/** Adresse du lecteur d'une vidéo YouTube, Vimeo, Dailymotion ou Loom ; vide pour toute autre adresse. */
function normalizeProjectVideoEmbedUrl(rawValue) {
  let url;
  try {
    url = new URL(String(rawValue || '').trim());
  } catch {
    return '';
  }
  if (!['https:', 'http:'].includes(url.protocol)) return '';
  const host = url.hostname.toLowerCase().replace(/^(www|m)\./, '');
  const [first, second, third] = url.pathname.split('/').filter(Boolean);
  const [player, id] = {
    'youtu.be': ['https://www.youtube.com/embed/', first],
    'youtube.com': ['https://www.youtube.com/embed/', first === 'watch' ? url.searchParams.get('v') : ['embed', 'shorts'].includes(first) && second],
    'vimeo.com': ['https://player.vimeo.com/video/', first],
    'player.vimeo.com': ['https://player.vimeo.com/video/', first === 'video' && second],
    'dai.ly': ['https://www.dailymotion.com/embed/video/', first],
    'dailymotion.com': ['https://www.dailymotion.com/embed/video/', first === 'video' ? second : second === 'video' && third],
    'loom.com': ['https://www.loom.com/embed/', ['share', 'embed'].includes(first) && second]
  }[host] || [];
  return id ? player + encodeURIComponent(id) : '';
}

async function insertEditorVideo(quill) {
  const { index } = quill.getSelection(true);
  const answer = await window.TaskMDAUI.ask({
    title: 'Insérer une vidéo',
    text: 'YouTube, Vimeo, Dailymotion ou Loom',
    fields: [{ name: 'url', label: 'Adresse de la vidéo', placeholder: 'https://www.youtube.com/watch?v=…', required: true }],
    confirmLabel: 'Insérer'
  });
  if (!answer) return;
  const address = normalizeProjectVideoEmbedUrl(answer.url);
  if (!address) {
    showToast('URL vidéo non reconnue (YouTube/Vimeo/Dailymotion/Loom uniquement)');
    return;
  }
  quill.insertEmbed(index, 'video', address, 'user');
  quill.insertText(index + 1, '\n', 'user');
  quill.setSelection(index + 2, 0, 'user');
}

function ensureProjectDescriptionQuillEditor(editorId) {
  if (projectDescriptionQuillEditors.has(editorId)) return projectDescriptionQuillEditors.get(editorId);
  const host = document.getElementById(editorId);
  const quill = new window.Quill(host, {
    theme: 'snow',
    modules: {
      toolbar: {
        container: EDITOR_TOOLBAR,
        handlers: {
          emoji() { toggleEditorEmojis(this.quill, this.container.querySelector('.ql-emoji')); },
          video() { void insertEditorVideo(this.quill); },
          table() { void window.TaskMDAEditorTables.insertTable(this.quill); },
          digest() { void importFilesIntoEditor(editorId); }
        }
      },
      history: { delay: 600, maxStack: 100, userOnly: true },
      clipboard: { matchers: [['table', window.TaskMDAEditorTables.readTable]] },
      imageResize: { modules: ['Resize', 'DisplaySize', 'Toolbar'] }
    }
  });
  const decorate = (name, label, html) => {
    const button = host.parentElement.querySelector(`.ql-${name}`);
    button.title = label;
    button.setAttribute('aria-label', label);
    button.innerHTML = html;
    return button;
  };
  decorate('emoji', 'Insérer un emoji', '🙂');
  decorate('table', 'Tableau', '<span class="material-symbols-outlined" aria-hidden="true">table</span>');
  decorate('digest', 'Digérer document', '<span class="material-symbols-outlined" aria-hidden="true">description</span>').classList.add('ql-digest-icon');
  window.TaskMDAEditorTables.bind(quill, quill.getModule('toolbar').container);
  projectDescriptionQuillEditors.set(editorId, quill);
  return quill;
}

function initProjectDescriptionEditors() {
  ['project-description-editor', 'task-description-editor', FEED_EDITOR, NOTE_EDITOR, 'workflow-procedure-editor'].forEach(ensureProjectDescriptionQuillEditor);
  document.addEventListener('click', ({ target }) => {
    if (!emojiTarget) return;
    const sign = target.closest('#project-editor-emoji-panel [data-emoji]')?.dataset.emoji;
    if (sign) {
      const { index } = emojiTarget.quill.getSelection(true);
      emojiTarget.quill.insertText(index, sign, 'user');
      emojiTarget.quill.setSelection(index + sign.length, 0, 'user');
    }
    if (sign || !emojiTarget.button.contains(target)) toggleEditorEmojis();
  });
}

let emojiTarget = null; // { quill, button } : éditeur qui recevra l'émoji choisi

/** Ouvre le choix d'un émoji sous le bouton ; sans éditeur, ou une seconde fois, le ferme. */
function toggleEditorEmojis(quill, button) {
  let panel = document.getElementById('project-editor-emoji-panel');
  if (!panel) {
    panel = Object.assign(document.createElement('div'), { id: 'project-editor-emoji-panel', className: 'emoji-picker-panel project-editor-emoji-panel', innerHTML: renderEmojiButtons() });
    panel.setAttribute('aria-label', 'Sélecteur d’émojis');
    document.body.appendChild(panel);
  }
  emojiTarget = quill && !emojiTarget ? { quill, button } : null;
  panel.classList.toggle('hidden', !emojiTarget);
  if (!emojiTarget) return;
  const { left, bottom } = button.getBoundingClientRect();
  Object.assign(panel.style, { position: 'fixed', left: `${Math.max(12, Math.min(window.innerWidth - 320, left))}px`, top: `${Math.min(window.innerHeight - 220, bottom + 8)}px` });
}
