/**
 * Aperçu d'un fichier dans sa fiche : image, PDF, texte, page HTML, Word, PowerPoint et e-mail.
 * Le fichier peut venir de n'importe qui : rien de ce qu'il contient ne s'exécute, et rien n'est lu sur le web.
 *
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

let activePptxViewer = null;
let previewRequest = 0; // un aperçu lent ne remplace pas le suivant

/** Liens d'un contenu reçu : http, https et mailto seulement, toujours dans un autre onglet. */
function hardenPreviewLinks(root) {
  root.querySelectorAll('a[href]').forEach((link) => {
    const href = link.getAttribute('href').trim();
    if (href.startsWith('#')) return;
    const url = URL.canParse(href, location.href) && new URL(href, location.href);
    if (!['http:', 'https:', 'mailto:'].includes(url?.protocol)) {
      link.removeAttribute('href');
      return;
    }
    link.href = url.href;
    if (url.protocol === 'mailto:') return;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  });
}

/** L'adresse d'un cadre est écrite en clair sur le disque par Chrome : une adresse `data:` y mettrait tout le fichier. */
function addPreviewFrame(element, data, title, isSandboxed = false) {
  const frame = Object.assign(document.createElement('iframe'), { title, className: 'w-full rounded-lg border border-slate-200 bg-white' });
  if (isSandboxed) frame.setAttribute('sandbox', ''); // ni script, ni formulaire, ni fenêtre : une page jointe peut être un piège
  const type = data.slice('data:'.length, data.indexOf(',')).replace(/;base64$/i, ''); // avec l'encodage du texte, s'il est indiqué
  frame.src = URL.createObjectURL(new Blob([decodeDataUrlToBytes(data)], { type }));
  element.append(frame);
}

async function renderPdfPreview(element, { data, name }) {
  const bytes = decodeDataUrlToBytes(data);
  try {
    if (bytes.length && await ensurePdfJsDigestReady()) return await window.TaskMDAPdfReader.open(element, bytes);
  } catch (error) {
    console.warn('PDF preview failed:', error);
  }
  // Illisible ici : le navigateur essaie de l'afficher.
  const src = sanitizeUrlForDom(data, ['application/pdf']);
  if (!src) throw new Error('unreadable PDF');
  return addPreviewFrame(element, src, name);
}

async function renderWordPreview(element, { data }, isCurrent) {
  await loadLibrary('docxPreview');
  if (!isCurrent()) return;
  await window.TaskMDAWordReader.open(element, decodeDataUrlToBytes(data), isCurrent);
  hardenPreviewLinks(element);
}

async function renderPowerPointPreview(element, { data }, isCurrent) {
  await loadLibrary('pptx');
  if (!isCurrent()) return;
  const host = Object.assign(document.createElement('div'), { className: 'pptx-preview-host' });
  element.replaceChildren(host);
  const viewer = new window.PPTXjs.PptxViewer(host, {
    mode: 'list', scale: 'fit', keyboard: false, mediaProcess: false, externalMedia: false,
    limits: { maxUncompressedSize: 160 * 1024 * 1024, maxEntries: 10000 }
  });
  activePptxViewer = viewer;
  try {
    await viewer.load(decodeDataUrlToBytes(data));
    hardenPreviewLinks(host);
    if (!isCurrent()) viewer.destroy();
  } catch (error) {
    viewer.destroy();
    if (activePptxViewer === viewer) activePptxViewer = null;
    throw error;
  }
}

async function renderEmailPreview(element, { data }, isCurrent) {
  await loadLibrary('mail');
  const mail = await window.TaskMDAFeedDigestMime.parseMail(decodeDataUrlToBytes(data), { includeAttachments: true });
  if (!isCurrent()) return;
  const { attachments = [] } = mail;
  const message = coreUtils.parseHtmlInert(mail.html);
  message.querySelectorAll('style,script,title,iframe,form,object,embed').forEach((node) => node.remove()); // leur contenu s'afficherait comme du texte
  const readCid = (id) => id.replace(/^<|>$/g, '').toLowerCase();
  message.querySelectorAll('img[src^="cid:"]').forEach((image) => {
    const cid = readCid(image.getAttribute('src').slice(4));
    const { content, mimeType } = attachments.find((file) => readCid(file.contentId) === cid && file.mimeType.toLowerCase().startsWith('image/')) || {};
    if (content) image.setAttribute('src', encodeBytesToDataUrl(content, mimeType));
    else image.removeAttribute('src');
  });
  const body = sanitizeRichTextHtmlPreserve(message.innerHTML) || (mail.text ? `<pre>${escapeHtml(mail.text)}</pre>` : '<p>Aucun message détecté.</p>');
  const rows = [['De', mail.author], ['À', mail.recipients], ['Date', mail.date && coreUtils.formatMailDate(mail.date)]].filter(([, value]) => value)
    .map(([label, value]) => `<div class="eml-header-row"><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join('');
  const files = attachments.map(({ filename, content }, index) => `<li><button type="button" class="eml-attachment" data-eml-attachment="${index}"><span class="material-symbols-outlined" aria-hidden="true">attach_file</span><span>${escapeHtml(filename)}</span><small>${formatFileSize(content?.byteLength || content?.length || 0)}</small></button></li>`).join('');
  element.innerHTML = `<article class="eml-reader"><header class="eml-header"><h2>${escapeHtml(mail.title || 'Message sans objet')}</h2><dl>${rows}</dl></header><div class="eml-body markdown-content">${body}</div>${files ? `<section class="eml-attachments"><h3>Pièces jointes (${attachments.length})</h3><ul>${files}</ul></section>` : ''}</article>`;
  hardenPreviewLinks(element);
  element.firstElementChild.addEventListener('click', ({ target }) => {
    const { content, filename, mimeType } = attachments[target.closest('[data-eml-attachment]')?.dataset.emlAttachment] || {};
    if (content) void downloadFile(new File([content], filename || 'piece-jointe', { type: mimeType }));
  });
}

/** Aperçus : reconnaître le fichier, l'afficher, et quoi dire en attendant ou en cas d'échec. */
const PREVIEWS = [
  {
    test: ({ type }) => type.startsWith('image/'),
    render: (element, { data, name }) => element.append(Object.assign(new Image(), { src: data, alt: name, className: 'max-w-full h-auto rounded-lg mx-auto' })),
    accepts: ['image/'], failure: 'Prévisualisation bloquée (source non sure).'
  },
  { test: ({ type, extension }) => type.includes('pdf') || extension === 'pdf', render: renderPdfPreview, failure: 'Prévisualisation PDF indisponible pour ce document.' },
  { test: ({ type }) => type.startsWith('text/html'), render: (element, { data, name }) => addPreviewFrame(element, data, name, true), accepts: ['text/'], failure: 'Prévisualisation bloquée (source non sure).' },
  {
    test: ({ type }) => type.startsWith('text/'),
    render: (element, { data }) => element.append(Object.assign(document.createElement('pre'), { className: 'item-sheet-preview-text', textContent: window.TaskMDADocEditor.decode(decodeDataUrlToBytes(data)) }))
  },
  { test: ({ extension }) => extension === 'docx', render: renderWordPreview, waiting: 'Chargement de l’aperçu Word…', failure: 'Aperçu Word indisponible. Téléchargez le document pour le consulter.' },
  { test: ({ extension }) => extension === 'pptx', render: renderPowerPointPreview, waiting: 'Chargement de l’aperçu PowerPoint…', failure: 'Aperçu PowerPoint indisponible. Téléchargez la présentation pour la consulter.' },
  { test: ({ type, extension }) => extension === 'eml' || type === 'message/rfc822', render: renderEmailPreview, waiting: 'Chargement du message…', failure: 'Lecture du message impossible. Téléchargez le fichier pour le consulter.' }
];

/** Affiche un fichier dans `element` : `{ data, type, name }`. */
async function renderFilePreview(element, { data, type, name }) {
  const request = ++previewRequest;
  const isCurrent = () => request === previewRequest;
  const tell = (text) => { element.innerHTML = text && `<p class="text-sm text-slate-500">${text}</p>`; };
  activePptxViewer?.destroy();
  activePptxViewer = null;
  const file = { data, name: name || 'document', type: (type || '').toLowerCase(), extension: (name || '').toLowerCase().split('.').at(-1) };
  const preview = PREVIEWS.find(({ test }) => test(file));
  if (!data || !preview) {
    tell(data ? 'Prévisualisation non disponible. Utilisez Télécharger.' : 'Aucun contenu disponible pour ce document.');
    return;
  }
  tell(preview.waiting || '');
  try {
    if (preview.accepts && !sanitizeUrlForDom(data, preview.accepts)) throw new Error('unexpected content');
    await preview.render(element, file, isCurrent);
  } catch (error) {
    console.warn('Preview failed:', error);
    if (isCurrent()) tell(preview.failure);
  }
}
