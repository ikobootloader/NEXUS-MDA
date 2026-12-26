/**
 * Reprise du contenu d'un PDF, d'un e-mail ou d'un document Word dans un texte.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
 */

function getFeedDigestFileExtension(fileName) {
  const name = String(fileName || '').toLowerCase().trim();
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx + 1) : '';
}

function stripHtmlTagsForDigest(html) {
  const source = String(html || '');
  if (!source) return '';
  const tmp = coreUtils.parseHtmlInert(source);
  return String(tmp.textContent || tmp.innerText || '').trim();
}

function normalizeDigestText(value) {
  return String(value || '')
    .replace(/\r/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function extractPrintableStringsFromBinary(buffer, minLen = 6) {
  const bytes = new Uint8Array(buffer || new ArrayBuffer(0));
  const out = [];
  let chunk = '';
  for (let i = 0; i < bytes.length; i += 1) {
    const code = bytes[i];
    const printable = (code >= 32 && code <= 126) || code === 9 || code === 10 || code === 13;
    if (printable) {
      chunk += String.fromCharCode(code);
    } else {
      if (chunk.length >= minLen) out.push(chunk);
      chunk = '';
    }
  }
  if (chunk.length >= minLen) out.push(chunk);
  return normalizeDigestText(out.join('\n'));
}

function sanitizeBinaryDigestText(rawText) {
  const source = normalizeDigestText(rawText);
  if (!source) return '';
  const forbidden = [
    /\/FlateDecode/i,
    /^<<.*>>$/i,
    /\bobj\b/i,
    /\bendobj\b/i,
    /\bstream\b/i,
    /\bendstream\b/i,
    /^\s*xref\s*$/i,
    /^\s*trailer\s*$/i,
    /\/Length\s+\d+/i
  ];
  const cleanedLines = source
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line.length >= 12)
    .filter((line) => !forbidden.some((re) => re.test(line)));
  const merged = normalizeDigestText(cleanedLines.join('\n'));
  if (!merged) return '';
  const letters = (merged.match(/\p{L}/gu) || []).length;
  const ratio = letters / Math.max(merged.length, 1);
  if (ratio < 0.35) return '';
  return merged;
}

function byteArrayToLatin1String(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || new ArrayBuffer(0));
  const chunkSize = 0x8000;
  let out = '';
  for (let i = 0; i < arr.length; i += chunkSize) {
    const chunk = arr.subarray(i, i + chunkSize);
    out += String.fromCharCode(...chunk);
  }
  return out;
}

function latin1StringToBytes(value) {
  const source = String(value || '');
  const out = new Uint8Array(source.length);
  for (let i = 0; i < source.length; i += 1) {
    out[i] = source.charCodeAt(i) & 0xFF;
  }
  return out;
}

function decodeBytesWithCharset(bytes, charset) {
  const input = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const rawCharset = String(charset || '').trim().toLowerCase().replace(/^"+|"+$/g, '');
  const aliases = new Map([
    ['utf8', 'utf-8'],
    ['utf_8', 'utf-8'],
    ['us-ascii', 'windows-1252'],
    ['ascii', 'windows-1252'],
    ['latin1', 'iso-8859-1'],
    ['latin-1', 'iso-8859-1'],
    ['cp1252', 'windows-1252'],
    ['windows1252', 'windows-1252']
  ]);
  const normalized = aliases.get(rawCharset) || rawCharset || 'utf-8';
  const fallbacks = [normalized, 'utf-8', 'windows-1252', 'iso-8859-1'];
  for (const label of fallbacks) {
    try {
      const decoder = new TextDecoder(label, { fatal: false });
      return decoder.decode(input);
    } catch {
      continue;
    }
  }
  return byteArrayToLatin1String(input);
}

function decodeQuotedPrintableToBytes(value, isHeader = false) {
  let source = String(value || '');
  if (isHeader) source = source.replace(/_/g, ' ');
  source = source.replace(/=\r?\n/g, '');
  const out = [];
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '=' && i + 2 < source.length) {
      const hex = source.slice(i + 1, i + 3);
      if (/^[0-9A-Fa-f]{2}$/.test(hex)) {
        out.push(parseInt(hex, 16));
        i += 2;
        continue;
      }
    }
    out.push(source.charCodeAt(i) & 0xFF);
  }
  return new Uint8Array(out);
}

function decodeBase64ToBytes(value) {
  const source = String(value || '').replace(/[^A-Za-z0-9+/=]/g, '');
  if (!source) return new Uint8Array(0);
  try {
    const binary = atob(source);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i) & 0xFF;
    return out;
  } catch {
    return new Uint8Array(0);
  }
}

function decodeMimeEncodedWords(value) {
  const source = String(value || '');
  return source.replace(/=\?([^?]+)\?([bqBQ])\?([^?]*)\?=/g, (_m, charset, mode, payload) => {
    const transfer = String(mode || '').toLowerCase();
    const bytes = transfer === 'b'
      ? decodeBase64ToBytes(payload)
      : decodeQuotedPrintableToBytes(payload, true);
    return decodeBytesWithCharset(bytes, charset);
  });
}

function splitMimeHeaderAndBody(rawEntity) {
  const source = String(rawEntity || '');
  const m = source.match(/\r?\n\r?\n/);
  if (!m || m.index == null) {
    return { headerText: source, bodyText: '' };
  }
  const sepLen = m[0].length;
  return {
    headerText: source.slice(0, m.index),
    bodyText: source.slice(m.index + sepLen)
  };
}

function parseMimeHeaders(rawHeaderText) {
  const lines = String(rawHeaderText || '').split(/\r?\n/);
  const unfolded = [];
  let current = '';
  lines.forEach((line) => {
    if (/^\s/.test(line)) {
      current += ` ${line.trim()}`;
    } else {
      if (current) unfolded.push(current);
      current = line;
    }
  });
  if (current) unfolded.push(current);
  const headers = new Map();
  unfolded.forEach((line) => {
    const idx = line.indexOf(':');
    if (idx <= 0) return;
    const key = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();
    if (!key) return;
    if (headers.has(key)) {
      headers.set(key, `${headers.get(key)}, ${value}`);
    } else {
      headers.set(key, value);
    }
  });
  return headers;
}

function parseMimeHeaderValue(headerValue, fallbackMain = '') {
  const source = String(headerValue || fallbackMain || '').trim();
  const chunks = source.split(';').map((part) => part.trim()).filter(Boolean);
  const main = String(chunks.shift() || fallbackMain || '').toLowerCase();
  const params = {};
  chunks.forEach((part) => {
    const eq = part.indexOf('=');
    if (eq <= 0) return;
    const key = part.slice(0, eq).trim().toLowerCase();
    let val = part.slice(eq + 1).trim();
    val = val.replace(/^"(.*)"$/, '$1');
    params[key] = val;
  });
  return { main, params };
}

function parseMimeContentType(contentTypeValue) {
  const parsed = parseMimeHeaderValue(contentTypeValue, 'text/plain');
  return { mimeType: parsed.main || 'text/plain', params: parsed.params || {} };
}

function splitMimeMultipartBody(rawBody, boundary) {
  const marker = `--${String(boundary || '').trim()}`;
  if (!marker || marker === '--') return [];
  const source = String(rawBody || '').replace(/\r\n/g, '\n');
  const chunks = source.split(marker);
  if (chunks.length <= 1) return [];
  const parts = [];
  chunks.slice(1).forEach((chunk) => {
    if (chunk.startsWith('--')) return;
    const cleaned = chunk.replace(/^\n+/, '').replace(/\n+$/, '');
    if (cleaned.trim()) parts.push(cleaned);
  });
  return parts;
}

function decodeMimeBodyToText(bodyText, transferEncoding, charset) {
  const encoding = String(transferEncoding || '').trim().toLowerCase();
  let bytes = new Uint8Array(0);
  if (encoding === 'base64') {
    bytes = decodeBase64ToBytes(bodyText);
  } else if (encoding === 'quoted-printable') {
    bytes = decodeQuotedPrintableToBytes(bodyText, false);
  } else {
    bytes = latin1StringToBytes(bodyText);
  }
  return decodeBytesWithCharset(bytes, charset);
}

function parseMimeEntity(rawEntity, defaultCharset = 'utf-8') {
  const { headerText, bodyText } = splitMimeHeaderAndBody(rawEntity);
  const headers = parseMimeHeaders(headerText);
  const contentType = parseMimeContentType(headers.get('content-type') || 'text/plain; charset=utf-8');
  const transferEncoding = headers.get('content-transfer-encoding') || '';
  const disposition = parseMimeHeaderValue(headers.get('content-disposition') || '', '');
  const charset = String(contentType.params.charset || defaultCharset || 'utf-8');

  if (contentType.mimeType.startsWith('multipart/')) {
    const boundary = contentType.params.boundary || '';
    const parts = splitMimeMultipartBody(bodyText, boundary);
    const aggregate = { plainParts: [], htmlParts: [], attachments: [] };
    parts.forEach((partRaw) => {
      const nested = parseMimeEntity(partRaw, charset);
      if (nested.plainParts.length) aggregate.plainParts.push(...nested.plainParts);
      if (nested.htmlParts.length) aggregate.htmlParts.push(...nested.htmlParts);
      if (nested.attachments.length) aggregate.attachments.push(...nested.attachments);
    });
    return aggregate;
  }

  const decoded = decodeMimeBodyToText(bodyText, transferEncoding, charset);
  if (contentType.mimeType.includes('text/html')) {
    return { plainParts: [], htmlParts: [decoded], attachments: [] };
  }
  if (contentType.mimeType.includes('text/plain')) {
    return { plainParts: [decoded], htmlParts: [], attachments: [] };
  }
  const fileName = String(
    disposition.params.filename
    || contentType.params.name
    || ''
  ).trim();
  return {
    plainParts: [],
    htmlParts: [],
    attachments: [{
      mimeType: contentType.mimeType || 'application/octet-stream',
      fileName,
      disposition: disposition.main || '',
      transferEncoding: String(transferEncoding || '').trim().toLowerCase(),
      payloadChars: String(bodyText || '').length
    }]
  };
}

function stringifyMimeHeaders(headers) {
  const rows = [];
  headers.forEach((value, key) => {
    rows.push(`${key}: ${decodeMimeEncodedWords(String(value || ''))}`);
  });
  return rows.join('\n').trim();
}

function extractRfc822CandidateFromMsgRaw(raw) {
  return feedDigestMimeRuntime?.extractRfc822CandidateFromMsgRaw?.(raw) || '';
}

function extractHtmlFragmentFromMsgRaw(raw) {
  return feedDigestMimeRuntime?.extractHtmlFragmentFromMsgRaw?.(raw) || '';
}

function extractMsgHeaderField(raw, fieldName) {
  return feedDigestMimeRuntime?.extractMsgHeaderField?.(raw, fieldName) || '';
}

function buildPdfStructuredPage(pageItems, options = {}) {
  return feedDigestPdfRuntime?.buildPdfStructuredPage?.(pageItems, options) || { text: '', html: '' };
}

async function extractPdfPageLinks(page) {
  try {
    const annotations = await page.getAnnotations({ intent: 'display' });
    return (annotations || [])
      .map((ann) => String(ann?.url || ann?.unsafeUrl || ann?.dest || '').trim())
      .filter(Boolean)
      .filter((value, index, arr) => arr.indexOf(value) === index);
  } catch {
    return [];
  }
}

function renderPdfPageLinksHtml(links = [], pageNo = 1, anchorPrefix = 'feed-digest-pdf') {
  return feedDigestPdfRuntime?.renderPdfPageLinksHtml?.(links, pageNo, anchorPrefix) || '';
}

function linkifyPdfMarkersToPageLinksSection(html, links = [], pageNo = 1, anchorPrefix = 'feed-digest-pdf') {
  return feedDigestPdfRuntime?.linkifyPdfMarkersToPageLinksSection?.(html, links, pageNo, anchorPrefix) || String(html || '');
}

async function extractPdfMarkdown(buffer) {
  return await feedDigestPdfRuntime?.extractPdfMarkdown?.(buffer) || '';
}

function renderDigestDetailsList(details = []) {
  return feedDigestPdfRuntime?.renderDigestDetailsList?.(details) || '';
}

function trimDigestTextForCompact(text, maxChars = 2600, maxLines = 28) {
  return feedDigestPdfRuntime?.trimDigestTextForCompact?.(text, maxChars, maxLines) || { text: '', truncated: false };
}

function renderDigestMarkdownHtml(markdownText) {
  return feedDigestPdfRuntime?.renderDigestMarkdownHtml?.(markdownText) || '';
}

function buildDigestContentHtml(digest, file, displayMode = 'compact') {
  return feedDigestContentRuntime?.buildDigestContentHtml?.(digest, file, displayMode) || '';
}

async function parseEmlDigest(raw, options = {}) {
  return await feedDigestMimeRuntime?.parseEmlDigest?.(raw, options) || {
    title: '',
    author: '',
    recipients: '',
    date: '',
    text: '',
    sourceHtml: '',
    headersDump: '',
    attachments: []
  };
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

async function extractFeedDigestFromFile(file) {
  const name = String(file?.name || 'document');
  const ext = getFeedDigestFileExtension(name);
  const type = String(file?.type || '').toLowerCase();

  if (ext === 'eml' || type === 'message/rfc822') {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const raw = byteArrayToLatin1String(bytes);
    const parsed = await parseEmlDigest(raw, { rawBytes: bytes });
    return {
      kind: 'email',
      title: parsed.title || name,
      sourceAuthor: parsed.author || '',
      sourceRecipients: parsed.recipients || '',
      sourceDate: parsed.date || '',
      text: parsed.text,
      sourceHtml: parsed.sourceHtml || '',
      headersDump: parsed.headersDump || '',
      attachments: Array.isArray(parsed.attachments) ? parsed.attachments : []
    };
  }

  if (ext === 'msg' || type.includes('vnd.ms-outlook')) {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const raw = byteArrayToLatin1String(bytes);
    const mimeCandidate = extractRfc822CandidateFromMsgRaw(raw);
    if (mimeCandidate) {
      const parsed = await parseEmlDigest(mimeCandidate);
      if (parsed && (parsed.text || parsed.sourceHtml)) {
        return {
          kind: 'email',
          title: parsed.title || name,
          sourceAuthor: parsed.author || '',
          sourceRecipients: parsed.recipients || '',
          sourceDate: parsed.date || '',
          text: parsed.text,
          sourceHtml: parsed.sourceHtml || '',
          headersDump: parsed.headersDump || '',
          attachments: Array.isArray(parsed.attachments) ? parsed.attachments : []
        };
      }
    }

    const htmlFragment = extractHtmlFragmentFromMsgRaw(raw);
    const printable = extractPrintableStringsFromBinary(buffer);
    const htmlText = normalizeDigestText(stripHtmlTagsForDigest(htmlFragment));
    const printableText = normalizeDigestText(printable);
    const text = htmlText || printableText;
    return {
      kind: 'email',
      title: extractMsgHeaderField(raw, 'Subject') || name,
      sourceAuthor: extractMsgHeaderField(raw, 'From'),
      sourceRecipients: extractMsgHeaderField(raw, 'To'),
      sourceDate: extractMsgHeaderField(raw, 'Date'),
      text,
      sourceHtml: htmlFragment || '',
      headersDump: '',
      attachments: [],
      degraded: true,
      unavailableReason: 'MSG parse heuristique (sans parser natif)'
    };
  }

  if (ext === 'html' || ext === 'htm' || type === 'text/html') {
    const html = await file.text();
    return {
      kind: 'html',
      title: name,
      text: normalizeDigestText(stripHtmlTagsForDigest(html))
    };
  }

  if (type.startsWith('text/') || ['txt', 'md', 'rtf'].includes(ext)) {
    const raw = await file.text();
    const text = ext === 'rtf'
      ? normalizeDigestText(raw.replace(/\\par[d]?/gi, '\n').replace(/\\'[0-9a-fA-F]{2}/g, '').replace(/[{}\\]/g, ' '))
      : normalizeDigestText(raw);
    return { kind: ext === 'md' ? 'markdown' : 'text', title: name, text };
  }

  if ((type.includes('pdf') || ext === 'pdf') && await ensurePdfJsDigestReady()) {
    const buffer = await file.arrayBuffer();
    const markdown = await extractPdfMarkdown(new Uint8Array(buffer));
    const pdf = await globalThis.pdfjsLib.getDocument({ data: buffer, isEvalSupported: false }).promise;
    const anchorPrefix = `feed-digest-pdf-${Math.random().toString(36).slice(2, 9)}`;
    const pages = [];
    const pagesHtml = [];
    const pagesPreviewHtml = [];
    for (let pageNo = 1; pageNo <= pdf.numPages; pageNo += 1) {
      const page = await pdf.getPage(pageNo);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const structured = buildPdfStructuredPage(content.items || [], { pageHeight: Number(viewport?.height || 0) });
      const links = await extractPdfPageLinks(page);
      const cleanPageText = structured.text.trim();
      if (cleanPageText) {
        pages.push(cleanPageText);
        const linkedPageHtml = linkifyPdfMarkersToPageLinksSection(
          structured.html || `<p>${escapeHtml(cleanPageText)}</p>`,
          links,
          pageNo,
          anchorPrefix
        );
        const pageHtml = `<article class="feed-digest-pdf-page"><h4>Page ${pageNo}</h4>${linkedPageHtml}${renderPdfPageLinksHtml(links, pageNo, anchorPrefix)}</article>`;
        pagesHtml.push(pageHtml);
        if (pagesPreviewHtml.length < FEED_DIGEST_COMPACT_PDF_PAGES) pagesPreviewHtml.push(pageHtml);
      }
    }
    let metadata = null;
    try {
      metadata = await pdf.getMetadata();
    } catch {
      metadata = null;
    }
    const info = metadata?.info || {};
    const metadataLines = [
      `Pages: ${Number(pdf.numPages || 0)}`,
      info?.Title ? `Titre: ${info.Title}` : '',
      info?.Author ? `Auteur: ${info.Author}` : '',
      info?.Subject ? `Sujet: ${info.Subject}` : '',
      info?.Creator ? `Créateur: ${info.Creator}` : '',
      info?.Producer ? `Producteur: ${info.Producer}` : '',
      info?.CreationDate ? `Création: ${info.CreationDate}` : '',
      info?.ModDate ? `Modification: ${info.ModDate}` : '',
      info?.PDFFormatVersion ? `Version PDF: ${info.PDFFormatVersion}` : ''
    ].filter(Boolean);
    return {
      kind: 'pdf',
      title: name,
      text: markdown || normalizeDigestText(pages.join('\n\n')),
      markdownSource: markdown || '',
      pagesHtml: pagesHtml.join(''),
      pagesPreviewHtml: pagesPreviewHtml.join(''),
      metadataLines
    };
  }

  if (type.includes('pdf') || ext === 'pdf') {
    return {
      kind: 'pdf',
      title: name,
      text: '',
      degraded: true,
      unavailableReason: 'PDF.js indisponible'
    };
  }

  if ((ext === 'docx' || ext === 'doc' || ext === 'odt') && await window.loadLibrary('word').then(() => true, () => false)) {
    const buffer = await file.arrayBuffer();
    const res = await globalThis.mammoth.extractRawText({ arrayBuffer: buffer });
    return { kind: 'office', title: name, text: normalizeDigestText(res?.value || '') };
  }

  if (ext === 'docx' || ext === 'doc' || ext === 'odt') {
    return {
      kind: 'office',
      title: name,
      text: '',
      degraded: true,
      unavailableReason: 'Mammoth indisponible'
    };
  }

  const buffer = await file.arrayBuffer();
  const fallbackText = sanitizeBinaryDigestText(extractPrintableStringsFromBinary(buffer));
  return {
    kind: ext || 'binary',
    title: name,
    text: fallbackText,
    degraded: true
  };
}

const FEED_DIGEST_COMPACT_TEXT_MAX_CHARS = 3200;
const FEED_DIGEST_COMPACT_TEXT_MAX_LINES = 34;
const FEED_DIGEST_COMPACT_PDF_PAGES = 2;

function normalizeGlobalFeedDigestView(value, fallback = 'compact') {
  return feedDigestUiRuntime?.normalizeGlobalFeedDigestView?.(value, fallback)
    || (String(fallback || '').trim().toLowerCase() === 'full' ? 'full' : 'compact');
}

async function pickGlobalFeedDigestImportMode() {
  const picked = await feedDigestUiRuntime?.pickGlobalFeedDigestImportMode?.();
  if (picked === 'full' || picked === 'compact') return picked;
  const normalized = 'compact';
  globalFeedDigestViewMode = normalized;
  localStorage.setItem(GLOBAL_FEED_DIGEST_VIEW_STORAGE_KEY, normalized);
  return normalized;
}

function appendDigestBlocksToRichEditor(editorId, fallbackInputId, digestBlocksHtml = []) {
  return feedDigestEditorRuntime?.appendDigestBlocksToRichEditor?.(editorId, fallbackInputId, digestBlocksHtml) || false;
}

async function requestDigestImportForEditor(editorId, fallbackInputId = '', options = {}) {
  return await editorInteropRuntime?.requestDigestImportForEditor?.(editorId, fallbackInputId, options) || false;
}

function extractLinkedGlobalDocIdsFromHtml(html = '') {
  return globalDocRefUtilsRuntime?.extractLinkedGlobalDocIdsFromHtml?.(html) || [];
}

function stripInlineAttachedDocumentBlocksFromHtml(html = '') {
  return globalDocRefUtilsRuntime?.stripInlineAttachedDocumentBlocksFromHtml?.(html) || '';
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
