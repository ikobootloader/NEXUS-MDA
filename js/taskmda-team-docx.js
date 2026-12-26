/**
 * Fabrication d'un fichier Word (.docx) sans bibliothèque.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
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

// ========================================
// FONCTIONS UTILITAIRES EXPORT PDF/DOCX
// ========================================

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

/**
 * Convertit une chaîne base64 en Uint8Array
 * @param {string} base64 - Chaîne base64 à convertir
 * @returns {Uint8Array} Tableau d'octets
 */
function base64ToUint8Array(base64) {
  try {
    const cleaned = String(base64 || '').replace(/\s/g, '');
    // Limite 5MB (base64 ~1.37x binaire, donc ~6.7MB encodé)
    if (cleaned.length > 6700000) {
      console.warn('Image trop volumineuse (> 5MB), ignorée');
      return new Uint8Array(0);
    }
    const binaryString = atob(cleaned);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes;
  } catch (error) {
    console.error('Erreur décodage base64:', error);
    return new Uint8Array(0);
  }
}

/**
 * Extrait l'extension depuis une data URL
 * @param {string} dataUrl - URL de données (data:image/png;base64,...)
 * @returns {string} Extension (png, jpg, gif, etc.)
 */
function getMimeExtension(dataUrl) {
  const match = String(dataUrl || '').match(/data:image\/([^;]+);/);
  if (!match) return 'png';
  const type = match[1].toLowerCase();
  return type === 'jpeg' ? 'jpg' : type;
}

// ========================================
// EXPORT DOCX - TEMPLATES XML
// ========================================

/**
 * Génère le fichier [Content_Types].xml
 * @param {Array} images - Liste des images (métadonnées)
 * @returns {string} Contenu XML
 */
function generateContentTypesXml(images = []) {
  const imageExtensions = new Set();
  images.forEach(img => {
    const ext = (img.filename || '').split('.').pop().toLowerCase();
    if (ext) imageExtensions.add(ext);
  });

  let imageDefaults = '';
  imageExtensions.forEach(ext => {
    const mimeType = ext === 'png' ? 'image/png' :
                    ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' :
                    ext === 'gif' ? 'image/gif' : 'image/png';
    imageDefaults += `<Default Extension="${ext}" ContentType="${mimeType}"/>`;
  });

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${imageDefaults}
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;
}

/**
 * Génère le fichier _rels/.rels
 * @returns {string} Contenu XML
 */
function generateRootRelsXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;
}

/**
 * Génère le fichier word/document.xml
 * @param {object} noteData - {title, author, dateFormatted, tags}
 * @param {string} wordMLContent - Contenu WordML converti
 * @returns {string} Contenu XML
 */
function generateDocumentXml(noteData, wordMLContent) {
  const { title, author, dateFormatted, theme, tags } = noteData;
  const themeText = String(theme || '').trim();
  const tagsText = Array.isArray(tags) ? tags.map(t => '#' + t).join(' ') : '';

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
            xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
            xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
            xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
            xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:body>
    <w:p>
      <w:pPr><w:pStyle w:val="Title"/></w:pPr>
      <w:r><w:t>${escapeXml(title)}</w:t></w:r>
    </w:p>
    <w:p>
      <w:r>
        <w:rPr><w:sz w:val="20"/><w:color w:val="666666"/></w:rPr>
        <w:t>${escapeXml(author)} | ${escapeXml(dateFormatted)}</w:t>
      </w:r>
    </w:p>
    ${themeText ? `<w:p><w:r><w:rPr><w:sz w:val="20"/><w:color w:val="0f766e"/></w:rPr><w:t>Thématique: ${escapeXml(themeText)}</w:t></w:r></w:p>` : ''}
    ${tagsText ? `<w:p><w:r><w:rPr><w:sz w:val="18"/></w:rPr><w:t>${escapeXml(tagsText)}</w:t></w:r></w:p>` : ''}
    ${wordMLContent}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;
}

/**
 * Génère le fichier word/_rels/document.xml.rels
 * @param {Array} relationships - Liste des relations {id, type, target}
 * @returns {string} Contenu XML
 */
function generateDocumentRelsXml(relationships = []) {
  const relsXml = relationships.map(rel =>
    `<Relationship Id="${rel.id}" Type="${rel.type}" Target="${rel.target}"/>`
  ).join('\n  ');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  ${relsXml}
</Relationships>`;
}

/**
 * Génère le fichier word/styles.xml
 * @returns {string} Contenu XML
 */
function generateStylesXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:qFormat/>
    <w:pPr><w:spacing w:after="160"/></w:pPr>
    <w:rPr><w:sz w:val="22"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Title">
    <w:name w:val="Title"/>
    <w:basedOn w:val="Normal"/>
    <w:qFormat/>
    <w:pPr><w:spacing w:before="240" w:after="120"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="32"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="Heading 1"/>
    <w:basedOn w:val="Normal"/>
    <w:qFormat/>
    <w:pPr><w:spacing w:before="240" w:after="120"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="28"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="Heading 2"/>
    <w:basedOn w:val="Normal"/>
    <w:qFormat/>
    <w:pPr><w:spacing w:before="200" w:after="100"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="24"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading3">
    <w:name w:val="Heading 3"/>
    <w:basedOn w:val="Normal"/>
    <w:qFormat/>
    <w:pPr><w:spacing w:before="160" w:after="80"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="22"/></w:rPr>
  </w:style>
</w:styles>`;
}

// ========================================
// EXPORT DOCX - CONVERTISSEUR HTML→WORDML
// ========================================

/**
 * Extrait les images d'un contenu HTML
 * @param {string} htmlContent - Contenu HTML
 * @returns {Array} Liste des images {index, rId, filename, mimeType, base64, width, height}
 */
function extractImagesFromHtml(htmlContent) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${htmlContent}</div>`, 'text/html');
  const images = [];

  doc.querySelectorAll('img').forEach((img, index) => {
    const src = img.getAttribute('src');
    if (!src) return;

    if (src.startsWith('data:')) {
      const match = src.match(/^data:([^;]+);base64,(.+)$/);
      if (match) {
        const mimeType = match[1];
        const base64Data = match[2];
        const extension = getMimeExtension(src);

        images.push({
          index,
          rId: `rId${index + 5}`,
          filename: `image${index + 1}.${extension}`,
          mimeType,
          base64: base64Data,
          width: img.width || 400,
          height: img.height || 300,
          element: img
        });

        // Marquer l'élément pour la conversion
        img.setAttribute('data-docx-rid', `rId${index + 5}`);
      }
    }
  });

  return images;
}

/**
 * Génère le WordML pour une image
 * @param {object} image - Métadonnées image
 * @returns {string} WordML de l'image
 */
function generateImageWordML(image) {
  // Redimensionner proportionnellement si trop grand
  const maxWidthPx = 600;
  const maxHeightPx = 800;

  let width = image.width;
  let height = image.height;

  if (width > maxWidthPx) {
    height = Math.round(height * maxWidthPx / width);
    width = maxWidthPx;
  }
  if (height > maxHeightPx) {
    width = Math.round(width * maxHeightPx / height);
    height = maxHeightPx;
  }

  // Conversion en EMU (914400 EMU = 1 pouce, 96 DPI)
  const widthEmu = Math.round(width * 9525);
  const heightEmu = Math.round(height * 9525);

  return `
<w:p>
  <w:r>
    <w:drawing>
      <wp:inline>
        <wp:extent cx="${widthEmu}" cy="${heightEmu}"/>
        <wp:docPr id="${image.index + 1}" name="${escapeXml(image.filename)}"/>
        <a:graphic>
          <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
            <pic:pic>
              <pic:nvPicPr>
                <pic:cNvPr id="${image.index + 1}" name="${escapeXml(image.filename)}"/>
                <pic:cNvPicPr/>
              </pic:nvPicPr>
              <pic:blipFill>
                <a:blip r:embed="${image.rId}"/>
                <a:stretch><a:fillRect/></a:stretch>
              </pic:blipFill>
              <pic:spPr>
                <a:xfrm>
                  <a:off x="0" y="0"/>
                  <a:ext cx="${widthEmu}" cy="${heightEmu}"/>
                </a:xfrm>
                <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
              </pic:spPr>
            </pic:pic>
          </a:graphicData>
        </a:graphic>
      </wp:inline>
    </w:drawing>
  </w:r>
</w:p>`;
}

/**
 * Convertit du HTML en WordML (WordProcessingML)
 * @param {string} htmlContent - Contenu HTML Quill
 * @returns {object} {wordML, images, relationships}
 */
function convertHtmlToWordML(htmlContent) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${htmlContent}</div>`, 'text/html');
  const root = doc.body.firstElementChild;

  // Extraire les images
  const images = extractImagesFromHtml(htmlContent);
  const relationships = images.map(img => ({
    id: img.rId,
    type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
    target: `media/${img.filename}`
  }));

  const wordMLParagraphs = [];

  // Fonction récursive de conversion
  function processNode(node, context = {}) {
    if (!node) return [];

    const nodeName = node.nodeName ? node.nodeName.toLowerCase() : '';

    // Texte brut
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent || '';
      if (!text.trim()) return [];
      return [`<w:r>${context.format || ''}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`];
    }

    // Éléments inline avec formatage
    if (nodeName === 'strong' || nodeName === 'b') {
      const newFormat = (context.format || '') + '<w:rPr><w:b/></w:rPr>';
      return Array.from(node.childNodes).flatMap(child => processNode(child, { ...context, format: newFormat }));
    }

    if (nodeName === 'em' || nodeName === 'i') {
      const newFormat = (context.format || '') + '<w:rPr><w:i/></w:rPr>';
      return Array.from(node.childNodes).flatMap(child => processNode(child, { ...context, format: newFormat }));
    }

    if (nodeName === 'u') {
      const newFormat = (context.format || '') + '<w:rPr><w:u w:val="single"/></w:rPr>';
      return Array.from(node.childNodes).flatMap(child => processNode(child, { ...context, format: newFormat }));
    }

    if (nodeName === 's' || nodeName === 'strike') {
      const newFormat = (context.format || '') + '<w:rPr><w:strike/></w:rPr>';
      return Array.from(node.childNodes).flatMap(child => processNode(child, { ...context, format: newFormat }));
    }

    // Image
    if (nodeName === 'img') {
      const rId = node.getAttribute('data-docx-rid');
      if (rId) {
        const img = images.find(i => i.rId === rId);
        if (img) {
          return [generateImageWordML(img)];
        }
      }
      return [];
    }

    // Paragraphe
    if (nodeName === 'p') {
      const runs = Array.from(node.childNodes).flatMap(child => processNode(child, context));
      if (runs.length === 0) return ['<w:p><w:r><w:t> </w:t></w:r></w:p>'];
      return [`<w:p>${runs.join('')}</w:p>`];
    }

    // Titres
    if (nodeName === 'h1') {
      const runs = Array.from(node.childNodes).flatMap(child => processNode(child, context));
      return [`<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr>${runs.join('')}</w:p>`];
    }

    if (nodeName === 'h2') {
      const runs = Array.from(node.childNodes).flatMap(child => processNode(child, context));
      return [`<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr>${runs.join('')}</w:p>`];
    }

    if (nodeName === 'h3') {
      const runs = Array.from(node.childNodes).flatMap(child => processNode(child, context));
      return [`<w:p><w:pPr><w:pStyle w:val="Heading3"/></w:pPr>${runs.join('')}</w:p>`];
    }

    // Listes non ordonnées
    if (nodeName === 'ul') {
      return Array.from(node.children).flatMap((li) => {
        if (li.nodeName.toLowerCase() === 'li') {
          const runs = Array.from(li.childNodes).flatMap(child => processNode(child, context));
          return [`<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>${runs.join('')}</w:p>`];
        }
        return [];
      });
    }

    // Listes ordonnées
    if (nodeName === 'ol') {
      return Array.from(node.children).flatMap((li) => {
        if (li.nodeName.toLowerCase() === 'li') {
          const runs = Array.from(li.childNodes).flatMap(child => processNode(child, context));
          return [`<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr></w:pPr>${runs.join('')}</w:p>`];
        }
        return [];
      });
    }

    // Saut de ligne
    if (nodeName === 'br') {
      return ['<w:r><w:br/></w:r>'];
    }

    // Conteneur générique (div, span, etc.)
    return Array.from(node.childNodes).flatMap(child => processNode(child, context));
  }

  // Traiter tous les enfants du root
  Array.from(root.childNodes).forEach(node => {
    const paragraphs = processNode(node);
    wordMLParagraphs.push(...paragraphs);
  });

  // Si aucun contenu, ajouter un paragraphe vide
  if (wordMLParagraphs.length === 0) {
    wordMLParagraphs.push('<w:p><w:r><w:t>Cette note ne contient aucun contenu.</w:t></w:r></w:p>');
  }

  return {
    wordML: wordMLParagraphs.join('\n'),
    images,
    relationships
  };
}

/** Document Word complet ; `noteData` : `{ title, author, dateFormatted, theme, tags }`. */
function buildDocx(noteData, contentHtml) {
  const { wordML, images, relationships } = convertHtmlToWordML(contentHtml);
  const mtime = Date.now();
  return buildZipStoreArchive([
    { name: '[Content_Types].xml', data: generateContentTypesXml(images), mtime },
    { name: '_rels/.rels', data: generateRootRelsXml(), mtime },
    { name: 'word/document.xml', data: generateDocumentXml(noteData, wordML), mtime },
    { name: 'word/styles.xml', data: generateStylesXml(), mtime },
    ...(images.length ? [{ name: 'word/_rels/document.xml.rels', data: generateDocumentRelsXml(relationships), mtime }] : []),
    ...images.map((image) => ({ name: `word/media/${image.filename}`, data: base64ToUint8Array(image.base64), mtime }))
  ]);
}
