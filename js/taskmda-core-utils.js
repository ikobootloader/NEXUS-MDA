(function initTaskMdaCoreUtilsModule(global) {
  'use strict';

  const TASK_STATUS_ALIAS_MAP = Object.freeze({
    'todo': 'todo',
    'a-faire': 'todo',
    'afaire': 'todo',
    'a faire': 'todo',
    'en-cours': 'en-cours',
    'en cours': 'en-cours',
    'encours': 'en-cours',
    'in-progress': 'en-cours',
    'in progress': 'en-cours',
    'en-attente': 'suspendu',
    'en attente': 'suspendu',
    'suspendu': 'suspendu',
    'suspendue': 'suspendu',
    'paused': 'suspendu',
    'termine': 'termine',
    'done': 'termine',
    'completed': 'termine',
    'terminee': 'termine',
    'realise': 'termine',
    'realisee': 'termine'
  });
  // Lancés d'un double-clic, sans autre question : jamais joints, jamais téléchargés.
  const PROGRAM_FILES = new Set('exe msi msix appx bat cmd com scr pif ps1 psm1 vbs vbe js mjs jse wsf wsh hta cpl msc reg lnk url scf jar chm iso img vhd vhdx dll sys xll application appref-ms gadget inf library-ms settingcontent-ms website'.split(' '));
  // Documents qui peuvent contenir du code : une question avant de les télécharger.
  const SCRIPTED_FILES = new Set('docm dotm xlsm xltm xlam xlsb pptm potm ppam ppsm one html htm xhtml mht mhtml svg'.split(' '));
  /** Sans les caractères qui cachent la vraie extension : sens de lecture inversé, caractères invisibles, point ou espace final. */
  const cleanFileName = (name) => String(name || '').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').replace(/[\s.]+$/, '') || 'fichier';
  /** `program` : exécutable ; `script` : peut contenir du code ; vide sinon. */
  function describeFileRisk(name) {
    const extension = cleanFileName(name).toLowerCase().split('.').at(-1);
    return PROGRAM_FILES.has(extension) ? 'program' : SCRIPTED_FILES.has(extension) ? 'script' : '';
  }
  const IMPORTANCE_LEVELS = Object.freeze([['normal', 'Normale'], ['important', 'Importante'], ['urgent', 'Urgente']]);
  const normalizeImportance = (value) => IMPORTANCE_LEVELS.some(([key]) => key === value) ? value : 'normal';
  const IMPORTANCE_TAGS = Object.freeze({ important: '<span class="flow-tag is-warning">Importante</span>', urgent: '<span class="flow-tag is-bad">Urgente</span>' });
  const importanceBadge = (value) => IMPORTANCE_TAGS[value] || '';

  function normalizeTaskStatusValue(rawStatus) {
    const value = normalizeSearch(rawStatus).trim();
    if (!value) return 'todo';
    return TASK_STATUS_ALIAS_MAP[value] || 'todo';
  }

  function normalizeSearch(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  function normalizeCatalogKey(value) {
    return normalizeSearch(value).trim().replace(/\s+/g, '-');
  }

  function toYmd(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function normalizeTaskAutoArchiveMonths(value, defaults) {
    const parsed = Number.parseInt(String(value ?? ''), 10);
    const min = Number(defaults?.min ?? 1);
    const max = Number(defaults?.max ?? 36);
    const fallback = Number(defaults?.fallback ?? 6);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
  }

  function normalizeSharingMode(mode, fallback) {
    const safeFallback = fallback === 'shared' || fallback === 'private' ? fallback : 'private';
    return mode === 'shared' || mode === 'private' ? mode : safeFallback;
  }

  function normalizeProjectReadAccess(value, fallback) {
    const safeFallback = fallback === 'public' || fallback === 'members' || fallback === 'private'
      ? fallback
      : 'private';
    return value === 'public' || value === 'members' || value === 'private' ? value : safeFallback;
  }

  function sharingModeLabel(mode) {
    return normalizeSharingMode(mode, 'private') === 'shared'
      ? 'Visibilité collaborative'
      : 'Visibilité privée';
  }

  function normalizeProjectPriority(value) {
    const normalized = String(value || '').trim().toLowerCase();
    if (
      normalized === 'critique' ||
      normalized === 'haute' ||
      normalized === 'normale' ||
      normalized === 'basse'
    ) {
      return normalized;
    }
    return 'normale';
  }

  function getProjectPriorityLabel(value, labelsMap) {
    const labels = labelsMap && typeof labelsMap === 'object'
      ? labelsMap
      : { critique: 'Critique', haute: 'Haute', normale: 'Normale', basse: 'Basse' };
    const key = normalizeProjectPriority(value);
    return labels[key] || labels.normale || 'Normale';
  }

  function formatFileSize(size) {
    if (!size) return '0 o';
    if (size < 1024) return `${size} o`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} Ko`;
    return `${(size / (1024 * 1024)).toFixed(1)} Mo`;
  }

  function formatDate(dateValue) {
    if (!dateValue) return 'Non définie';
    const date = new Date(dateValue);
    if (Number.isNaN(date.getTime())) return 'Non définie';
    return date.toLocaleDateString('fr-FR');
  }

  function formatDateTime(dateValue, emptyLabel = '-') {
    if (!dateValue) return String(emptyLabel || '-');
    const date = new Date(dateValue);
    if (Number.isNaN(date.getTime())) return String(emptyLabel || '-');
    return date.toLocaleString('fr-FR');
  }

  /** Date d'un message, en toutes lettres ; telle quelle si elle est illisible. */
  function formatMailDate(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value || '') : date.toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
  }

  function normalizeCalendarYmd(rawValue) {
    const raw = String(rawValue || '').trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : '';
  }

  function parseYmdLocalToDate(dateKey) {
    const raw = String(dateKey || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
    const [y, m, d] = raw.split('-').map((v) => Number.parseInt(v, 10));
    const date = new Date(y, m - 1, d);
    if (Number.isNaN(date.getTime())) return null;
    if (date.getFullYear() !== y || date.getMonth() !== (m - 1) || date.getDate() !== d) return null;
    date.setHours(0, 0, 0, 0);
    return date;
  }

  function addDays(date, delta) {
    const d = new Date(date);
    d.setDate(d.getDate() + delta);
    return d;
  }

  function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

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

  function escapeCsvValue(value) {
    const text = String(value ?? '');
    // Un texte commençant par = + - @ serait exécuté comme une formule par le tableur.
    const raw = /^[=+\-@\t\r]/.test(text) && !/^[+-]?[\d\s.,]+$/.test(text) ? `'${text}` : text;
    if (/[;"\n\r]/.test(raw)) {
      return `"${raw.replace(/"/g, '""')}"`;
    }
    return raw;
  }

  function toCsv(rows, headers) {
    const safeRows = Array.isArray(rows) ? rows : [];
    const safeHeaders = Array.isArray(headers) ? headers : [];
    const head = safeHeaders.map(escapeCsvValue).join(';');
    const lines = safeRows.map((row) => safeHeaders.map((h) => escapeCsvValue(row?.[h])).join(';'));
    return '\uFEFF' + [head, ...lines].join('\n');
  }

  function formatExportDateTag(dateValue) {
    const d = dateValue instanceof Date ? dateValue : new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${yyyy}${mm}${dd}_${hh}${mi}`;
  }

  /** Chaque mot cherché se trouve dans l'un des textes. */
  function matchesQuery(fields, query) {
    if (!query) return true;
    const text = normalizeSearch(fields.filter((field) => field !== null && field !== undefined).join('\n'));
    return normalizeSearch(query).split(/\s+/).every((word) => text.includes(word));
  }

  function sanitizeFilenameSegment(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase()
      .slice(0, 80) || 'note';
  }

  function getInitials(name) {
    if (!name) return '?';
    const parts = String(name).trim().split(' ').filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }

  function stringToColor(str) {
    const source = String(str || '');
    const colors = ['#006c4a', '#4f46e5', '#be185d', '#b45309', '#047857', '#7c3aed', '#b91c1c', '#2563eb'];
    let hash = 0;
    for (let i = 0; i < source.length; i++) {
      hash = source.charCodeAt(i) + ((hash << 5) - hash);
    }
    return colors[Math.abs(hash) % colors.length];
  }

  // Fabrique d'accesseurs d'etat partages pour les modules domaine.
  function createStateAccessors(state) {
    const safeState = state && typeof state === 'object' ? state : {};
    const callAccessorOrNull = (name) => (
      typeof safeState[name] === 'function' ? safeState[name]() : null
    );
    return {
      getCurrentUser: () => callAccessorOrNull('getCurrentUser'),
      getCurrentProjectId: () => callAccessorOrNull('getCurrentProjectId'),
      getCurrentProjectState: () => callAccessorOrNull('getCurrentProjectState')
    };
  }

  global.TaskMDACoreUtils = {
    createStateAccessors,
    normalizeTaskStatusValue,
    IMPORTANCE_LEVELS,
    normalizeImportance,
    importanceBadge,
    normalizeSearch,
    normalizeCatalogKey,
    toYmd,
    normalizeTaskAutoArchiveMonths,
    normalizeSharingMode,
    normalizeProjectReadAccess,
    sharingModeLabel,
    normalizeProjectPriority,
    getProjectPriorityLabel,
    formatFileSize,
    formatDate,
    formatDateTime,
    formatMailDate,
    normalizeCalendarYmd,
    parseYmdLocalToDate,
    addDays,
    escapeHtml,
    callAttrs,
    describeFileRisk,
    cleanFileName,
    parseHtmlInert,
    htmlToText,
    escapeCsvValue,
    toCsv,
    formatExportDateTag,
    matchesQuery,
    sanitizeFilenameSegment,
    getInitials,
    stringToColor,
  };
}(window));


