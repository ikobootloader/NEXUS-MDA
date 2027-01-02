/** Fonctions communes, sans dépendance : textes, dates, fichiers, HTML. */
(function (global) {
  'use strict';

  /** Écritures admises d'un statut de tâche ; toute autre vaut « à faire ». */
  const TASK_STATUSES = new Map(Object.entries({
    todo: 'todo|a-faire|afaire|a faire',
    'en-cours': 'en-cours|en cours|encours|in-progress|in progress',
    suspendu: 'en-attente|en attente|suspendu|suspendue|paused',
    termine: 'termine|done|completed|terminee|realise|realisee'
  }).flatMap(([status, names]) => names.split('|').map((name) => [name, status])));
  const PROJECT_PRIORITIES = { critique: 'Critique', haute: 'Haute', normale: 'Normale', basse: 'Basse' };
  const ARCHIVE_MONTHS = { min: 1, max: 36, fallback: 1 };
  // Lancés d'un double-clic, sans autre question : jamais joints, jamais téléchargés. D'après les pièces jointes qu'Outlook refuse, plus les images de disque.
  const PROGRAM_FILES = new Set(`
    exe msi msp mst msu msix msixbundle appx appxbundle appinstaller appcontent-ms application appref-ms bat cmd com scr pif gadget cpl msc dll sys ocx drv
    ps1 ps1xml ps2 ps2xml psc1 psc2 psd1 psdm1 psm1 vb vbs vbe vbp js mjs jse ws wsf wsc wsh sct hta htc py pyc pyo pyw pyz pyzw pl sh csh ksh jar jnlp
    reg inf ins isp job lnk url website scf shb shs library-ms search-ms searchconnector-ms settingcontent-ms theme themepack desktopthemepackfile rdp diagcab cab chm hlp grp
    app asp aspx asx bas bgi cdxml fxp hpj its mcf msh msh1 msh2 mshxml msh1xml msh2xml ops osd pcd plg prf prg printerexport pssc udl vsmacros vsw webpnp wsb xbap xnk
    iso img vhd vhdx xll ade adp mda mde accde mad maf mam maq mar mas mat mau mav maw mdt mdw mdz
  `.trim().split(/\s+/));
  // Documents qui peuvent contenir du code : une question avant de les télécharger.
  const WEB_PAGES = 'html htm shtml xhtml xht xml xsl mht mhtml svg'.split(' ');
  const SCRIPTED_FILES = new Set([...WEB_PAGES, ...'docm dotm xlsm xltm xlam xlsb xla slk iqy pptm potm ppam ppsm accdb mdb one'.split(' ')]);
  const IMPORTANCE_LEVELS = Object.freeze([['normal', 'Normale'], ['important', 'Importante'], ['urgent', 'Urgente']]);
  const IMPORTANCE_TAGS = { important: '<span class="flow-tag is-warning">Importante</span>', urgent: '<span class="flow-tag is-bad">Urgente</span>' };
  const AVATAR_COLORS = ['#006c4a', '#4f46e5', '#be185d', '#b45309', '#047857', '#7c3aed', '#b91c1c', '#2563eb'];
  const HTML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  const oneOf = (list, ...values) => values.find((value) => list.includes(value));
  const removeAccents = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const pad = (number) => String(number).padStart(2, '0');

  // --- Valeurs enregistrées ----------------------------------------------------------------------------------------------

  const normalizeSearch = (value) => removeAccents(value).toLowerCase();
  const normalizeCatalogKey = (value) => normalizeSearch(value).trim().replace(/\s+/g, '-');
  const normalizeTaskStatusValue = (status) => TASK_STATUSES.get(normalizeSearch(status).trim()) || 'todo';
  const normalizeSharingMode = (mode, fallback) => oneOf(['shared', 'private'], mode, fallback) || 'private';
  const normalizeProjectReadAccess = (access, fallback) => oneOf(['public', 'members', 'private'], access, fallback) || 'private';
  const sharingModeLabel = (mode) => (mode === 'shared' ? 'Visibilité collaborative' : 'Visibilité privée');
  const normalizeProjectPriority = (value) => oneOf(Object.keys(PROJECT_PRIORITIES), String(value || '').trim().toLowerCase()) || 'normale';
  const getProjectPriorityLabel = (value) => PROJECT_PRIORITIES[normalizeProjectPriority(value)];
  const normalizeImportance = (value) => oneOf(IMPORTANCE_LEVELS.map(([key]) => key), value) || 'normal';
  const importanceBadge = (value) => IMPORTANCE_TAGS[normalizeImportance(value)] || '';

  function normalizeTaskAutoArchiveMonths(value) {
    const months = Number.parseInt(value, 10);
    return Number.isFinite(months) ? Math.min(ARCHIVE_MONTHS.max, Math.max(ARCHIVE_MONTHS.min, months)) : ARCHIVE_MONTHS.fallback;
  }

  // --- Dates -------------------------------------------------------------------------------------------------------------

  const toYmd = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  function formatExportDateTag() {
    const now = new Date();
    return `${toYmd(now).replaceAll('-', '')}_${pad(now.getHours())}${pad(now.getMinutes())}`;
  }
  const isInvalid = (date) => Number.isNaN(date.getTime());

  function formatDate(value) {
    const date = new Date(value || NaN);
    return isInvalid(date) ? 'Non définie' : date.toLocaleDateString('fr-FR');
  }

  function formatDateTime(value) {
    const date = new Date(value || NaN);
    return isInvalid(date) ? '-' : date.toLocaleString('fr-FR');
  }

  /** Date d'un message, en toutes lettres ; telle quelle si elle est illisible. */
  function formatMailDate(value) {
    const date = new Date(value);
    return isInvalid(date) ? String(value || '') : date.toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
  }

  function normalizeCalendarYmd(value) {
    const raw = String(value || '').trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : '';
  }

  /** Jour à minuit, heure de ce poste ; `null` s'il n'existe pas (31 février). */
  function parseYmdLocalToDate(value) {
    const ymd = normalizeCalendarYmd(value);
    const [year, month, day] = ymd.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return ymd && toYmd(date) === ymd ? date : null;
  }

  function addDays(date, delta) {
    const next = new Date(date);
    next.setDate(next.getDate() + delta);
    return next;
  }

  // --- HTML --------------------------------------------------------------------------------------------------------------

  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => HTML_ENTITIES[char]);

  /**
   * Attributs d'un bouton qui lance une action de `PAGE_ACTIONS` (`taskmda-team-start.js`). La politique de sécurité de la
   * page interdit `onclick` et tout code écrit dans le HTML : un texte piégé ne peut donc rien exécuter.
   */
  const callAttrs = (action, ...args) => `data-call="${action}" data-args="${escapeHtml(JSON.stringify(args.map((arg) => String(arg ?? ''))))}"`;

  /**
   * Analyse du HTML non fiable dans un document inerte (sans contexte de navigation) :
   * contrairement à `document.createElement('div').innerHTML = html`, aucune image n'est chargée
   * et aucun gestionnaire (`onerror`...) ne s'exécute. Retourne un <div> conteneur, à lire seulement
   * (querySelector, textContent, innerHTML) : son contenu n'est pas assaini.
   */
  function parseHtmlInert(html) {
    const root = new DOMParser().parseFromString('', 'text/html').createElement('div');
    root.innerHTML = String(html ?? '');
    return root;
  }

  const TEXT_BLOCKS = new Set(['P', 'DIV', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TR', 'TABLE', 'UL', 'OL', 'BLOCKQUOTE', 'PRE', 'SECTION', 'ARTICLE']);
  /** Texte d'un contenu mis en forme : chaque paragraphe, titre, élément de liste ou rangée a sa ligne. */
  function htmlToText(html) {
    let text = '';
    const startLine = () => { if (text && !text.endsWith('\n')) text += '\n'; };
    const walk = (node, isCode) => {
      if (node.nodeType === Node.TEXT_NODE) text += isCode ? node.data : node.data.replace(/\s+/g, ' ');
      if (node.nodeName === 'BR') text += '\n';
      const isBlock = TEXT_BLOCKS.has(node.nodeName);
      if (isBlock) startLine();
      node.childNodes.forEach((child) => walk(child, isCode || node.nodeName === 'PRE'));
      if (isBlock) startLine();
      if (node.nodeName === 'TD' || node.nodeName === 'TH') text += ' ';
    };
    walk(parseHtmlInert(html), false);
    return text.replace(/\u00a0/g, ' ').replace(/ +\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  /** Chaque mot cherché se trouve dans l'un des textes. */
  function matchesQuery(fields, query) {
    if (!query) return true;
    const text = normalizeSearch(fields.filter((field) => field !== null && field !== undefined).join('\n'));
    return normalizeSearch(query).split(/\s+/).every((word) => text.includes(word));
  }

  // --- Fichiers ----------------------------------------------------------------------------------------------------------

  /** Sans les caractères qui cachent la vraie extension : sens de lecture inversé, caractères invisibles, point ou espace final. */
  const cleanFileName = (name) => String(name || '').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').replace(/[\s.]+$/, '') || 'fichier';

  /** `program` : exécutable ; `page` : page web ; `script` : autre document qui peut contenir du code ; vide sinon. */
  function describeFileRisk(name) {
    const extension = cleanFileName(name).toLowerCase().split('.').at(-1);
    return PROGRAM_FILES.has(extension) ? 'program' : WEB_PAGES.includes(extension) ? 'page' : SCRIPTED_FILES.has(extension) ? 'script' : '';
  }

  const sanitizeFilenameSegment = (value) => removeAccents(value).replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 80) || 'note';

  function formatFileSize(size) {
    if (!size) return '0 o';
    if (size < 1024) return `${size} o`;
    return size < 1024 * 1024 ? `${(size / 1024).toFixed(1)} Ko` : `${(size / (1024 * 1024)).toFixed(1)} Mo`;
  }

  const readAsDataUrl = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(`Impossible de lire le fichier « ${file.name || 'sans nom'} »`));
    reader.readAsDataURL(file);
  });

  /** `{ type, bytes }` d'une adresse `data:` ; `null` si elle est illisible. */
  function parseDataUrl(dataUrl) {
    const [, type, options, content] = /^data:([^;,]*)([^,]*),([^]*)$/i.exec(String(dataUrl || '').trim()) || [];
    if (content === undefined) return null;
    try {
      if (!options.toLowerCase().includes(';base64')) return { type: type.toLowerCase(), bytes: new TextEncoder().encode(decodeURIComponent(content)) };
      const binary = atob(content);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      return { type: type.toLowerCase(), bytes };
    } catch {
      return null;
    }
  }

  function escapeCsvValue(value) {
    const text = String(value ?? '');
    // Un texte commençant par = + - @ serait exécuté comme une formule par le tableur.
    const raw = /^[=+\-@\t\r]/.test(text) && !/^[+-]?[\d\s.,]+$/.test(text) ? `'${text}` : text;
    return /[;"\n\r]/.test(raw) ? `"${raw.replace(/"/g, '""')}"` : raw;
  }

  const toCsv = (rows, headers) => `\uFEFF${[headers, ...rows.map((row) => headers.map((name) => row[name]))].map((cells) => cells.map(escapeCsvValue).join(';')).join('\n')}`;

  // --- Personnes ---------------------------------------------------------------------------------------------------------

  function getInitials(name) {
    const parts = String(name || '').trim().split(' ').filter(Boolean);
    const ends = parts.length > 1 ? [parts[0], parts.at(-1)] : parts;
    return ends.map((part) => part.charAt(0)).join('').toUpperCase() || '?';
  }

  function stringToColor(text) {
    let hash = 0;
    for (const char of String(text || '').split('')) hash = char.charCodeAt(0) + ((hash << 5) - hash);
    return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
  }

  global.TaskMDACoreUtils = {
    IMPORTANCE_LEVELS, normalizeImportance, importanceBadge,
    normalizeSearch, normalizeCatalogKey, normalizeTaskStatusValue, normalizeTaskAutoArchiveMonths, normalizeSharingMode, normalizeProjectReadAccess,
    sharingModeLabel, normalizeProjectPriority, getProjectPriorityLabel,
    toYmd, formatExportDateTag, formatDate, formatDateTime, formatMailDate, normalizeCalendarYmd, parseYmdLocalToDate, addDays,
    escapeHtml, callAttrs, parseHtmlInert, htmlToText, matchesQuery,
    cleanFileName, describeFileRisk, sanitizeFilenameSegment, formatFileSize, readAsDataUrl, parseDataUrl, escapeCsvValue, toCsv,
    getInitials, stringToColor
  };
}(window));
