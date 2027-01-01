/**
 * Fabrication d'un fichier Word (.docx) sans bibliothèque.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

const ZIP_EPOCH_DATE = new Date(1980, 0, 1, 0, 0, 0);

function toZipDosDateTime(ts) {
  const date = Number.isFinite(Number(ts)) && Number(ts) > 0 ? new Date(Number(ts)) : new Date();
  const safe = date.getFullYear() < 1980 ? ZIP_EPOCH_DATE : date;
  const year = Math.max(1980, safe.getFullYear());
  const month = safe.getMonth() + 1;
  const day = safe.getDate();
  const hours = safe.getHours();
  const minutes = safe.getMinutes();
  const seconds = Math.floor(safe.getSeconds() / 2);
  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

function buildCrc32Table() {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
}

const ZIP_CRC32_TABLE = buildCrc32Table();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = ZIP_CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function concatUint8Arrays(chunks) {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  chunks.forEach((chunk) => {
    out.set(chunk, offset);
    offset += chunk.length;
  });
  return out;
}

function toUint8(value) {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  return new TextEncoder().encode(String(value ?? ''));
}

function buildZipStoreArchive(files) {
  const localChunks = [];
  const centralChunks = [];
  let offset = 0;
  files.forEach((file) => {
    const name = String(file?.name || '').trim();
    if (!name) return;
    const nameBytes = new TextEncoder().encode(name);
    const dataBytes = toUint8(file.data);
    const crc = crc32(dataBytes);
    const { dosTime, dosDate } = toZipDosDateTime(file.mtime || Date.now());

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const localView = new DataView(localHeader.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0, true);
    localView.setUint16(8, 0, true);
    localView.setUint16(10, dosTime, true);
    localView.setUint16(12, dosDate, true);
    localView.setUint32(14, crc, true);
    localView.setUint32(18, dataBytes.length, true);
    localView.setUint32(22, dataBytes.length, true);
    localView.setUint16(26, nameBytes.length, true);
    localView.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);
    localChunks.push(localHeader, dataBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const centralView = new DataView(centralHeader.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0, true);
    centralView.setUint16(10, 0, true);
    centralView.setUint16(12, dosTime, true);
    centralView.setUint16(14, dosDate, true);
    centralView.setUint32(16, crc, true);
    centralView.setUint32(20, dataBytes.length, true);
    centralView.setUint32(24, dataBytes.length, true);
    centralView.setUint16(28, nameBytes.length, true);
    centralView.setUint16(30, 0, true);
    centralView.setUint16(32, 0, true);
    centralView.setUint16(34, 0, true);
    centralView.setUint16(36, 0, true);
    centralView.setUint32(38, 0, true);
    centralView.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);
    centralChunks.push(centralHeader);

    offset += localHeader.length + dataBytes.length;
  });

  const centralDirectory = concatUint8Arrays(centralChunks);
  const endHeader = new Uint8Array(22);
  const endView = new DataView(endHeader.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(4, 0, true);
  endView.setUint16(6, 0, true);
  endView.setUint16(8, centralChunks.length, true);
  endView.setUint16(10, centralChunks.length, true);
  endView.setUint32(12, centralDirectory.length, true);
  endView.setUint32(16, offset, true);
  endView.setUint16(20, 0, true);

  return concatUint8Arrays([...localChunks, centralDirectory, endHeader]);
}

/**
 * Échappe les caractères spéciaux XML
 * @param {string} text - Texte à échapper
 * @returns {string} Texte sécurisé pour XML
 */
function escapeXml(text) {
  const map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&apos;'
  };
  return String(text || '').replace(/[&<>"']/g, (c) => map[c]);
}

// ========================================
// EXPORT WORD
// ========================================

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const RELATION_TYPES = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const WORD_MAIN = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

// Mises en forme, dans l'ordre exigé par le format.
const DOCX_MARKS = [
  [['CODE'], '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>'], [['STRONG', 'B', 'TH'], '<w:b/>'], [['EM', 'I'], '<w:i/>'], [['S', 'STRIKE', 'DEL'], '<w:strike/>'], [['A'], '<w:color w:val="0563C1"/>'],
  [['ql-size-small'], '<w:sz w:val="19"/>'], [['ql-size-large'], '<w:sz w:val="30"/>'], [['ql-size-huge'], '<w:sz w:val="38"/>'], [['U', 'A'], '<w:u w:val="single"/>']
];
const DOCX_BLOCKS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'TABLE', 'HR', 'SECTION', 'ARTICLE', 'FIGURE', 'FIGCAPTION']);
const DOCX_IMAGE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif' };
const DOCX_ALIGNMENTS = { center: 'center', right: 'right', justify: 'both' };
const docxAlignment = (node) => {
  const value = DOCX_ALIGNMENTS[node.className?.match(/ql-align-(\w+)/)?.[1]];
  return value ? `<w:jc w:val="${value}"/>` : '';
};
const docxStyle = (name) => `<w:pStyle w:val="${name}"/>`;
const docxParagraph = (runs, style = '') => `<w:p>${style ? `<w:pPr>${style}</w:pPr>` : ''}${runs}</w:p>`;

/** Couleur de surlignage d'un passage, écrite comme Word l'attend : `['FFFF00']`, ou rien. */
function readDocxHighlight(node) {
  const color = node.style?.backgroundColor;
  if (!color) return [];
  const pen = document.createElement('canvas').getContext('2d');
  pen.fillStyle = color; // un nom de couleur ou rgb() devient #rrggbb
  return pen.fillStyle.startsWith('#') ? [pen.fillStyle.slice(1).toUpperCase()] : [];
}

function docxRun(content, tags = []) {
  const highlight = tags.findLast((tag) => /^[0-9A-F]{6}$/.test(tag));
  const marks = DOCX_MARKS.filter(([names]) => names.some((name) => tags.includes(name))).map(([, mark]) => mark).join('')
    + (highlight ? `<w:shd w:val="clear" w:color="auto" w:fill="${highlight}"/>` : '');
  return `<w:r>${marks ? `<w:rPr>${marks}</w:rPr>` : ''}${content}</w:r>`;
}

/** Image du texte, à sa taille, sans dépasser la page. Un format que Word ne lit pas est converti en PNG. */
async function readDocxImage(element, index) {
  const image = new Image();
  image.src = element.getAttribute('src');
  await image.decode();
  let [, type] = image.src.match(/^data:([^;,]+)/);
  let source = image.src;
  if (!DOCX_IMAGE_TYPES[type]) {
    type = 'image/png';
    const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth || 400, height: image.naturalHeight || 300 });
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    source = canvas.toDataURL(type);
  }
  const [width, height] = [image.naturalWidth || 400, image.naturalHeight || 300];
  const scale = Math.min(1, 600 / width, 800 / height, (parseInt(element.getAttribute('width') || element.style.width, 10) || Infinity) / width);
  const bytes = Uint8Array.from(atob(source.slice(source.indexOf(',') + 1)), (char) => char.charCodeAt(0));
  return { index, name: `image${index}.${DOCX_IMAGE_TYPES[type]}`, bytes, width: Math.round(width * scale * 9525), height: Math.round(height * scale * 9525) };
}

function docxDrawing({ index, name, width, height }) {
  const size = `cx="${width}" cy="${height}"`;
  return `<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent ${size}/><wp:docPr id="${index}" name="${name}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>
<pic:nvPicPr><pic:cNvPr id="${index}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="image${index}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${size}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing>`;
}

/** Convertit un texte mis en forme ; renvoie `{ body, images, links, orderedLists }`. */
async function convertHtmlToWordML(html) {
  const root = coreUtils.parseHtmlInert(html);
  const images = new Map();
  for (const element of root.querySelectorAll('img[src^="data:image/"]')) {
    try {
      images.set(element, await readDocxImage(element, images.size + 1));
    } catch (error) {
      console.warn('Image illisible, absente du fichier Word', error);
    }
  }
  const links = [];
  let orderedLists = 0;

  function toRuns(node, tags) {
    if (node.nodeType === Node.TEXT_NODE) {
      const lines = tags.includes('PRE') ? node.data.replace(/\n$/, '').split('\n') : [node.data.replace(/[ \t\r\n]+/g, ' ')];
      return lines.map((line) => docxRun(`<w:t xml:space="preserve">${escapeXml(line)}</w:t>`, tags)).join(docxRun('<w:br/>'));
    }
    if (node.nodeName === 'BR') return docxRun('<w:br/>');
    if (images.has(node)) return docxRun(docxDrawing(images.get(node)));
    const runs = Array.from(node.childNodes, (child) => toRuns(child, [...tags, node.nodeName, ...node.classList, ...readDocxHighlight(node)])).join('');
    const address = node.nodeName === 'A' && node.getAttribute('href');
    return runs && /^(https?|mailto):/i.test(address) ? `<w:hyperlink r:id="lien${links.push(address)}">${runs}</w:hyperlink>` : runs;
  }

  /** Paragraphes d'un élément : ses textes à la suite en forment un, chaque bloc a le sien. */
  function toBlocks(parent, style = '', tags = [], level = 0) {
    const blocks = [];
    let runs = '';
    const flush = () => {
      if (runs) blocks.push(docxParagraph(runs, style));
      runs = '';
    };
    parent.childNodes.forEach((node) => {
      if (DOCX_BLOCKS.has(node.nodeName)) {
        flush();
        blocks.push(...toBlock(node, style, tags, level));
      } else if (runs || node.nodeType !== Node.TEXT_NODE || node.data.trim()) runs += toRuns(node, tags);
    });
    flush();
    return blocks;
  }

  function toBlock(node, style, tags, level) {
    const name = node.nodeName;
    if (name === 'TABLE') return toTable(node);
    if (name === 'UL' || name === 'OL') {
      if (name === 'OL') orderedLists += 1;
      const number = name === 'OL' ? orderedLists + 1 : 1;
      return Array.from(node.children).flatMap((item) => {
        const depth = level + Number(item.className?.match(/ql-indent-(\d)/)?.[1] || 0);
        return toBlocks(item, `<w:numPr><w:ilvl w:val="${Math.min(8, depth)}"/><w:numId w:val="${number}"/></w:numPr>${docxAlignment(item)}`, tags, depth + 1);
      });
    }
    if (name === 'PRE') return [docxParagraph(toRuns(node, tags), docxStyle('Code'))];
    if (!node.textContent.trim() && !node.querySelector('img')) return [docxParagraph('', style)]; // ligne vide
    const own = /^H[1-6]$/.test(name) ? docxStyle(`Heading${name[1]}`) : name === 'BLOCKQUOTE' ? docxStyle('Quote') : style;
    return toBlocks(node, own + docxAlignment(node), tags, level);
  }

  function toTable(table) {
    const grid = window.TaskMDAEditorTables.gridOf(table);
    const columns = Math.max(1, ...grid.map((cells) => cells.length));
    const width = Math.floor(9000 / columns);
    const borders = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="A0A0A0"/>`).join('');
    // Word répète, vide, une cellule fusionnée sur plusieurs lignes.
    const drawCell = (cell, isFirst) => `<w:tc><w:tcPr><w:tcW w:w="${width * cell.colSpan}" w:type="dxa"/>${cell.colSpan > 1 ? `<w:gridSpan w:val="${cell.colSpan}"/>` : ''}${
      cell.rowSpan > 1 ? `<w:vMerge${isFirst ? ' w:val="restart"' : ''}/>` : ''}</w:tcPr>${(isFirst && toBlocks(cell, '', [cell.nodeName]).join('')) || docxParagraph('')}</w:tc>`;
    return [`<w:tbl><w:tblPr><w:tblW w:w="${width * columns}" w:type="dxa"/><w:tblBorders>${borders}</w:tblBorders></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${width}"/>`.repeat(columns)}</w:tblGrid>${grid.map((cells, y) => `<w:tr>${[...new Set(cells)].filter(Boolean).map((cell) => drawCell(cell, cell.parentNode === table.rows[y])).join('')}</w:tr>`).join('')}</w:tbl>`, docxParagraph('')];
  }

  return { body: toBlocks(root).join('\n') || docxParagraph(docxRun('<w:t>Cette note ne contient aucun contenu.</w:t>')), images: [...images.values()], links, orderedLists };
}

function getDocxStyles() {
  const style = (id, name, spacing, marks, base = '<w:basedOn w:val="Normal"/>') => `<w:style w:type="paragraph"${base ? '' : ' w:default="1"'} w:styleId="${id}"><w:name w:val="${name}"/>${base}<w:qFormat/><w:pPr>${spacing}</w:pPr><w:rPr>${marks}</w:rPr></w:style>`;
  const heading = (level, before, size) => style(`Heading${level}`, `heading ${level}`, `<w:keepNext/><w:spacing w:before="${before}" w:after="${before / 2}"/><w:outlineLvl w:val="${level - 1}"/>`, `<w:b/><w:sz w:val="${size}"/>`);
  return `${XML_HEAD}<w:styles xmlns:w="${WORD_MAIN}">${style('Normal', 'Normal', '<w:spacing w:after="160"/>', '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/>', '')}
${style('Title', 'Title', '<w:spacing w:before="240" w:after="120"/>', '<w:b/><w:sz w:val="32"/>')}${[[1, 240, 28], [2, 200, 24], [3, 160, 22], [4, 160, 22], [5, 120, 20], [6, 120, 20]].map((args) => heading(...args)).join('')}
${style('Quote', 'Quote', '<w:pBdr><w:left w:val="single" w:sz="12" w:space="8" w:color="A0A0A0"/></w:pBdr><w:ind w:left="360"/>', '<w:i/><w:color w:val="475569"/>')}${style('Code', 'Code', '<w:spacing w:after="160"/>', '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="20"/>')}</w:styles>`;
}

/** Une liste à puces commune ; chaque liste numérotée repart de 1. */
function getDocxNumbering(orderedLists) {
  const levels = (format, text) => Array.from({ length: 9 }, (_, level) => `<w:lvl w:ilvl="${level}"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${text(level)}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 + level * 360}" w:hanging="360"/></w:pPr></w:lvl>`).join('');
  const kinds = [levels('bullet', (level) => '•◦▪'[level % 3]), levels('decimal', (level) => `%${level + 1}.`)];
  return `${XML_HEAD}<w:numbering xmlns:w="${WORD_MAIN}">${kinds.map((kind, id) => `<w:abstractNum w:abstractNumId="${id}"><w:multiLevelType w:val="hybridMultilevel"/>${kind}</w:abstractNum>`).join('')}<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${
    Array.from({ length: orderedLists }, (_, index) => `<w:num w:numId="${index + 2}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join('')}</w:numbering>`;
}

/** Document Word complet ; `noteData` : `{ title, author, dateFormatted, theme, tags }`. */
async function buildDocx({ title, author, dateFormatted, theme, tags }, contentHtml) {
  const { body, images, links, orderedLists } = await convertHtmlToWordML(contentHtml);
  const line = (text, look) => (text ? docxParagraph(`<w:r><w:rPr>${look}</w:rPr><w:t>${escapeXml(text)}</w:t></w:r>`) : '');
  const part = (name) => `<Override PartName="/word/${name}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${name === 'document' ? 'document.main' : name}+xml"/>`;
  const relation = (id, type, target) => `<Relationship Id="${id}" Type="${RELATION_TYPES}/${type}" Target="${target}"/>`;
  const relations = (...items) => `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.join('')}</Relationships>`;
  const files = {
    '[Content_Types].xml': `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${
      Object.entries(DOCX_IMAGE_TYPES).map(([type, extension]) => `<Default Extension="${extension}" ContentType="${type}"/>`).join('')}${['document', 'styles', 'numbering'].map(part).join('')}</Types>`,
    '_rels/.rels': relations(relation('rId1', 'officeDocument', 'word/document.xml')),
    'word/document.xml': `${XML_HEAD}<w:document xmlns:w="${WORD_MAIN}" xmlns:r="${RELATION_TYPES}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${
      docxParagraph(docxRun(`<w:t>${escapeXml(title)}</w:t>`), docxStyle('Title'))}${line(`${author} | ${dateFormatted}`, '<w:color w:val="666666"/><w:sz w:val="20"/>')}${line(theme && `Thématique : ${theme}`, '<w:color w:val="0f766e"/><w:sz w:val="20"/>')}${line(tags.map((tag) => `#${tag}`).join(' '), '<w:sz w:val="18"/>')}
${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    'word/styles.xml': getDocxStyles(),
    'word/numbering.xml': getDocxNumbering(orderedLists),
    'word/_rels/document.xml.rels': relations(relation('styles', 'styles', 'styles.xml'), relation('numbering', 'numbering', 'numbering.xml'), ...images.map(({ index, name }) => relation(`image${index}`, 'image', `media/${name}`)),
      ...links.map((address, index) => relation(`lien${index + 1}`, 'hyperlink', `${escapeXml(address)}" TargetMode="External`))),
    ...Object.fromEntries(images.map(({ name, bytes }) => [`word/media/${name}`, bytes]))
  };
  return buildZipStoreArchive(Object.entries(files).map(([name, data]) => ({ name, data })));
}
