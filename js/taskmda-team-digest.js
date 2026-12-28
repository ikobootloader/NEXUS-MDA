/**
 * Reprise du contenu d'un PDF, d'un e-mail ou d'un document Word dans un texte.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

const FEED_DIGEST_COMPACT_PDF_PAGES = 2;
const DIGEST_LABELS = { email: 'E-mail', pdf: 'PDF', office: 'Word' };
const SIGNATURE_START = /^(--(\s.*)?|(bien )?cordialement[,.\s]*|merci[,.\s]*|thanks[,.\s]*|best regards[,.\s]*|kind regards[,.\s]*|sent from my.*)$/i;

function normalizeDigestText(value) {
  return String(value || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/** Passages lisibles d'un fichier d'un format inconnu, ou d'un message Outlook. */
const extractPrintableText = (raw) => normalizeDigestText((raw.match(/[\x20-\x7e\t\n\r]{6,}/g) || []).join('\n'));

/** Vide si ces passages ne ressemblent pas à du texte. */
function keepReadableLines(text) {
  const isInternal = /\/FlateDecode|^<<.*>>$|\b(end)?(obj|stream)\b|^\s*(xref|trailer)\s*$|\/Length\s+\d+/i;
  const kept = normalizeDigestText(text.split(/\n+/).map((line) => line.trim()).filter((line) => line.length >= 12 && !isInternal.test(line)).join('\n'));
  return (kept.match(/\p{L}/gu) || []).length >= kept.length * 0.35 ? kept : '';
}

async function ensurePdfJsDigestReady() {
  try {
    await window.loadLibrary('pdf');
  } catch (error) {
    console.warn('PDF.js unavailable:', error);
    return false;
  }
  window.pdfjsLib.GlobalWorkerOptions.workerSrc ||= 'vendor/pdf.worker.min.js';
  return true;
}

async function readPdfDigest(file) {
  if (!await ensurePdfJsDigestReady()) return { kind: 'pdf', text: '', problem: 'lecteur de PDF indisponible' };
  const buffer = await file.arrayBuffer();
  const markdown = await feedDigestPdfRuntime.extractPdfMarkdown(new Uint8Array(buffer.slice(0)));
  const pdf = await window.pdfjsLib.getDocument({ data: buffer, isEvalSupported: false }).promise;
  const { info = {} } = await pdf.getMetadata().catch(() => ({}));
  const labels = { Title: 'Titre', Author: 'Auteur', Subject: 'Sujet', Creator: 'Créateur', Producer: 'Producteur', CreationDate: 'Création', ModDate: 'Modification', PDFFormatVersion: 'Version PDF' };
  const metadata = [`Pages : ${pdf.numPages}`, ...Object.entries(labels).filter(([key]) => info?.[key]).map(([key, label]) => `${label} : ${info[key]}`)].join('\n');
  const pages = [];
  // Sans Markdown, les pages sont reconstruites depuis la position des mots.
  for (let pageNo = 1; !markdown && pageNo <= pdf.numPages; pageNo += 1) {
    const page = await pdf.getPage(pageNo);
    const { items } = await page.getTextContent();
    const { text, html } = feedDigestPdfRuntime.buildPdfStructuredPage(items, { pageHeight: page.getViewport({ scale: 1 }).height });
    const links = await page.getAnnotations().then((notes) => [...new Set(notes.map(({ url }) => url).filter(Boolean))], () => []);
    if (text) pages.push({ text, html: `<h4>Page ${pageNo}</h4>${html}${links.length ? `<ul>${links.map((url) => `<li><a href="${escapeHtml(url)}">${escapeHtml(url)}</a></li>`).join('')}</ul>` : ''}` });
  }
  return { kind: 'pdf', markdown, metadata, pages, text: markdown || normalizeDigestText(pages.map(({ text }) => text).join('\n\n')) };
}

/** Message Outlook : son format n'est pas lu, on y cherche un e-mail ordinaire, sinon du texte. */
async function readOutlookDigest(file) {
  const { findMail, findHtml, readField, parseMail } = window.TaskMDAFeedDigestMime;
  const raw = new TextDecoder('windows-1252').decode(await file.arrayBuffer()).replace(/\0+/g, '');
  const mail = findMail(raw);
  const parsed = mail && await parseMail(mail);
  if (parsed?.text) return parsed;
  const html = findHtml(raw);
  return {
    title: readField(raw, 'Subject'), author: readField(raw, 'From'), recipients: readField(raw, 'To'), date: readField(raw, 'Date'),
    html, text: normalizeDigestText(coreUtils.htmlToText(html)) || extractPrintableText(raw)
  };
}

/** Contenu d'un fichier : `{ kind, text }`, et selon le cas `title`, `html`, `markdown`, `pages`, `problem`… */
async function extractFeedDigestFromFile(file) {
  const type = file.type.toLowerCase();
  const extension = file.name.toLowerCase().match(/\.([^.]+)$/)?.[1] || '';
  if (extension === 'eml' || type === 'message/rfc822') {
    await window.loadLibrary('mail');
    return { kind: 'email', ...await window.TaskMDAFeedDigestMime.parseMail(await file.arrayBuffer()) };
  }
  if (extension === 'msg' || type.includes('vnd.ms-outlook')) {
    await window.loadLibrary('mail');
    return { kind: 'email', ...await readOutlookDigest(file) };
  }
  if (extension === 'pdf' || type.includes('pdf')) return readPdfDigest(file);
  if (extension === 'docx') {
    await window.loadLibrary('word');
    return { kind: 'office', text: normalizeDigestText((await window.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value) };
  }
  const raw = await file.text();
  if (['html', 'htm'].includes(extension) || type === 'text/html') return { kind: 'html', text: normalizeDigestText(coreUtils.htmlToText(raw)) };
  if (extension === 'rtf') return { kind: 'text', text: normalizeDigestText(raw.replace(/\\par[d]?/gi, '\n').replace(/\\'[0-9a-fA-F]{2}/g, '').replace(/[{}\\]/g, ' ')) };
  if (type.startsWith('text/') || ['txt', 'md'].includes(extension)) return { kind: 'text', markdown: extension === 'md' ? raw : '', text: normalizeDigestText(raw) };
  return { kind: 'text', text: keepReadableLines(extractPrintableText(raw)), problem: 'format inconnu, extraction partielle' };
}

const textToHtml = (text) => `<p>${escapeHtml(text).replace(/\n/g, '<br>')}</p>`;

/** Début d'un texte, pour la forme compacte. */
function shortenDigest(text, maxChars = 3200, maxLines = 34) {
  const start = text.split('\n').slice(0, maxLines).join('\n');
  return start.length > maxChars ? `${start.slice(0, maxChars)}...` : start;
}

function renderDigestMarkdownHtml(markdown) {
  return sanitizeProjectDescriptionHtml(window.marked.parse(markdown, { gfm: true, breaks: true, headerIds: false, mangle: false }));
}

/** Corps et signature : balisée dans un message mis en forme, sinon repérée dans les dernières lignes. */
function splitMail({ html, text }) {
  if (html) {
    const root = coreUtils.parseHtmlInert(html);
    const node = root.querySelector('.gmail_signature, .moz-signature, [data-smartmail="gmail_signature"], blockquote[type="cite"]');
    node?.remove();
    const body = sanitizeProjectDescriptionHtml(root.innerHTML);
    if (body) return [body, node ? sanitizeProjectDescriptionHtml(node.outerHTML) : ''];
  }
  const lines = text.split('\n');
  const start = lines.findIndex((line, index) => index >= lines.length - 14 && SIGNATURE_START.test(line.trim()));
  return (start < 0 ? [text, ''] : [lines.slice(0, start).join('\n'), lines.slice(start).join('\n')]).map((part) => (part.trim() ? textToHtml(part.trim()) : ''));
}

function renderMailDigest(mail, isFull) {
  const row = (label, value) => `<p><strong>${label} :</strong> ${escapeHtml(value || '-')}</p>`;
  const sentAt = new Date(mail.date);
  const date = Number.isNaN(sentAt.getTime()) ? mail.date : sentAt.toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
  const [body, signature] = splitMail(isFull ? mail : { text: mail.text });
  const shorten = (html, ...limits) => (isFull || !html ? html : textToHtml(shortenDigest(coreUtils.htmlToText(html), ...limits)));
  return `${row('Expéditeur', mail.author)}${row('Destinataires', mail.recipients)}${row('Objet', mail.title)}${date ? row('Date', date) : ''}
    <p><strong>Message :</strong></p>${shorten(body) || '<p>Aucun message détecté.</p>'}${signature ? `<p><strong>Signature :</strong></p>${shorten(signature, 420, 8)}` : ''}`;
}

function renderFileDigest({ text, markdown, metadata, pages = [], problem }, isFull) {
  const pick = isFull ? (value) => value : (value) => shortenDigest(value);
  let content = '<p>Aucun contenu exploitable détecté.</p>';
  if (markdown) content = renderDigestMarkdownHtml(pick(markdown));
  else if (pages.length) content = pages.slice(0, isFull ? undefined : FEED_DIGEST_COMPACT_PDF_PAGES).map(({ html }) => html).join('');
  else if (text) content = textToHtml(pick(text));
  return `${problem ? `<p>Attention : ${problem}.</p>` : ''}${metadata ? textToHtml(metadata) : ''}${content}`;
}

function buildDigestContentHtml(digest, file, isFull) {
  const content = digest.kind === 'email' ? renderMailDigest(digest, isFull) : renderFileDigest(digest, isFull);
  const isShortened = !isFull && shortenDigest(digest.text) !== digest.text;
  return applyProfanityFilterToHtml(`<h3>${escapeHtml(digest.title || file.name)}</h3>${content}${isShortened ? '<p><em>Texte raccourci : la reprise « Complet » le garde en entier.</em></p>' : ''}
    <p><strong>Source :</strong> ${DIGEST_LABELS[digest.kind] || 'Document'}, repris le ${new Date().toLocaleString('fr-FR')}</p>`);
}

function pickFiles(accept, multiple = true) {
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', multiple, accept });
    input.addEventListener('change', () => resolve([...input.files]));
    input.addEventListener('cancel', () => resolve([]));
    input.click();
  });
}

/** Ajoute à la fin d'un texte le contenu des fichiers choisis. */
async function importFilesIntoEditor(editorId) {
  const isFull = await window.TaskMDAUI.askConfirm('Quel digest pour cet import ?', { confirmLabel: 'Complet', cancelLabel: 'Compact' });
  const blocks = [];
  for (const file of await pickFiles('.eml,.msg,.txt,.md,.html,.htm,.pdf,.docx,.rtf')) {
    try {
      blocks.push(buildDigestContentHtml(await extractFeedDigestFromFile(file), file, isFull));
    } catch (error) {
      console.warn('Editor digest import failed:', error);
      showToast(`Digest impossible pour ${file.name}`);
    }
  }
  if (!blocks.length) return;
  const quill = projectDescriptionQuillEditors.get(editorId);
  if (!window.TaskMDAUI.isBlankText(quill.root.innerHTML)) blocks.unshift(quill.root.innerHTML);
  quill.clipboard.dangerouslyPasteHTML(blocks.join('<p><br></p><hr><p><br></p>'), 'user');
  quill.setSelection(quill.getLength() - 1, 0, 'user');
  showToast('Contenu ajouté à la fin du texte');
}

/** Documents cités dans un texte. */
function extractLinkedGlobalDocIdsFromHtml(html) {
  return [...new Set([...coreUtils.parseHtmlInert(html || '').querySelectorAll('[data-doc-id]')].map(({ dataset }) => dataset.docId.trim()).filter(Boolean))];
}

/** Texte sans les blocs « Aperçu, Télécharger » que les anciennes notes y inséraient pour chaque document. */
function stripInlineAttachedDocumentBlocksFromHtml(html) {
  const root = coreUtils.parseHtmlInert(html || '');
  root.querySelectorAll('[data-doc-id]').forEach((node) => node.remove());
  root.querySelectorAll('[data-open-doc-ref],[data-download-doc-ref]').forEach((node) => node.closest('p,div,li')?.remove());
  root.querySelectorAll('p,div,li').forEach((node) => {
    const text = node.textContent.toLowerCase();
    if (['aperçu', 'télécharger', '📎'].every((word) => text.includes(word))) node.remove();
  });
  return root.innerHTML.trim();
}

async function syncGlobalNoteLinkedDocuments(noteId = '', linkedDocIdsInput = []) {
  const nid = String(noteId || '').trim();
  if (!nid) return;
  const linkedDocIds = new Set(
    (Array.isArray(linkedDocIdsInput) ? linkedDocIdsInput : [])
      .map((id) => String(id || '').trim())
      .filter(Boolean)
  );
  for (const row of await getStandaloneDocuments()) {
    const docId = String(row?.id || '').trim();
    if (!docId) continue;
    const prevLinked = Array.isArray(row?.linkedNoteIds)
      ? row.linkedNoteIds.map((id) => String(id || '').trim()).filter(Boolean)
      : [];
    const prevSet = new Set(prevLinked);
    const shouldLink = linkedDocIds.has(docId);
    const hasLink = prevSet.has(nid);
    if (shouldLink === hasLink) continue;
    if (shouldLink) prevSet.add(nid);
    else prevSet.delete(nid);
    await nexusApi.documents.update(docId, { linkedNoteIds: Array.from(prevSet) }, { system: true });
  }
}
