/**
 * État partagé de l'écran : projet ouvert, rubrique affichée, réglages d'affichage mémorisés sur ce poste.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
 */

let currentProjectId = null;
let currentProjectState = null;
let currentProjectEvents = [];
let workspaceMode = 'dashboard'; // dashboard | project | global
let globalWorkspaceView = 'tasks'; // tasks | workflow | calendar | docs | notes | messages | feed | rgpd | settings
const isGlobalViewActive = (view) => workspaceMode === 'global' && globalWorkspaceView === view;
function isGlobalFeedViewActive() {
  return workspaceMode === 'global' && globalWorkspaceView === 'feed';
}
function isGlobalNotesViewActive() {
  return workspaceMode === 'global' && globalWorkspaceView === 'notes';
}
function isGlobalDocsViewActive() {
  return workspaceMode === 'global' && globalWorkspaceView === 'docs';
}
function isGlobalTasksViewActive() {
  return workspaceMode === 'global' && globalWorkspaceView === 'tasks';
}
function isProjectsListViewActive() {
  return workspaceMode === 'dashboard' || (workspaceMode === 'project' && !currentProjectId);
}
// Avancement réel : part des tâches terminées. Un projet terminé est à 100 %, un projet sans tâche à 0 %.
function getProjectProgressPercent(state, statusValue = 'en-cours') {
  if (statusValue === 'termine') return 100;
  const tasks = (state?.tasks || []).filter(task => !task.archivedAt);
  if (tasks.length === 0) return 0;
  return Math.round((tasks.filter(task => task.status === 'termine').length / tasks.length) * 100);
}
let workflowRuntime = null;
let activeProjectView = 'overview';
const PROJECT_TASK_VIEWS = ['kanban', 'list', 'cards', 'gantt', 'timeline'];
const GLOBAL_TASK_VIEWS = ['kanban', 'list', 'cards', 'calendar'];
const PROJECT_TASK_PRESENTATION_STORAGE_KEY = 'taskmda_project_task_presentation';
const PROJECT_NOTE_DRAFT_STORAGE_KEY = 'taskmda_project_note_draft_v1';
let editingMessageId = null;
let editingMessageDraft = '';
let projectMessageReplyTarget = null;
let projectReactionPickerMessageId = '';
let emojiPickerOpen = false;
let projectMessageFilesPanelOpen = false;
let messageFilters = { query: '', onlyMine: false };
let globalNotesInlineDocsMigrationDone = false;
let globalNotesViewMode = 'cards'; // cards | list
let globalDocsViewMode = 'list'; // list | cards
const NOTE_EDITOR = 'global-note-content-editor';
let watchesNoteEditor = false;
let globalSearchQuery = '';
let headerSearchResults = [];
let headerSearchActiveIndex = -1;
let notifications = [];
let notificationsOpen = false;
let notifiedCollaboratorEventIds = new Set();
let dueReminderInterval = null;
let backupReminderInterval = null;
let taskAutoArchiveInterval = null;
let taskAutoArchiveBusy = false;
let taskAutoArchiveLastRunAt = 0;
let dueReminderBusy = false;
let dueReminderMemory = {};
let browserNotifPermissionChecked = false;
let globalTasksViewMode = 'kanban'; // voir GLOBAL_TASK_VIEWS
let globalCalendarViewMode = 'grid'; // grid | week | year | list
let selectedProjectGroupId = null;
let globalThemeCatalog = [];
let globalGroupCatalog = [];
// Catalogue commun des groupes : unités Workflow (référence partagée) puis groupes métier locaux restants.
let groupCatalog = [];
let globalSoftwareVersionCatalog = [];
let globalGroupMemberRepairAttempted = false;
let knownUsersCache = new Map();
let projectsViewMode = localStorage.getItem('taskmda_projects_view') === 'list' ? 'list' : 'grid';
const GLOBAL_MESSAGE_BROADCAST_TARGET = '__all__';
const GLOBAL_MESSAGE_BROADCAST_USER_ID = '*';
const GLOBAL_MESSAGE_GROUP_TARGET_PREFIX = '__group__:';
const GLOBAL_MESSAGE_GROUP_CONVERSATION_PREFIX = 'group__';
const GLOBAL_MESSAGE_GROUP_SELECTION_PREFIX = 'group:';
const GLOBAL_MESSAGE_BROADCAST_LABEL = 'Canal général (tous les agents connus)';
const MESSAGE_REACTION_EMOJIS = ['👍', '❤️', '😂', '🎉', '😮', '😢'];
const PROFANITY_FILTER_MODE_STORAGE_KEY = 'taskmda_profanity_mode_v1';
const PROFANITY_FILTER_DEFAULT_MODE = 'convert';
const PROFANITY_FILTER_MODES = new Set(['off', 'remove', 'convert']);
const TASK_AUTO_ARCHIVE_SETTINGS_KEY = 'taskAutoArchiveSettings';
const VIA_ANNUAIRE_ROR_PREFILL_ONCE_KEY = 'taskmda_annuaire_ror_prefill_once_v1';
const TASK_AUTO_ARCHIVE_DEFAULT_MONTHS = 1;
const TASK_AUTO_ARCHIVE_MIN_MONTHS = 1;
const TASK_AUTO_ARCHIVE_MAX_MONTHS = 36;
const HARD_SYNC_GLOBAL_AUDIT_SETTINGS_KEY = 'identityHardSyncGlobalAudit';
const HARD_SYNC_GLOBAL_AUDIT_MAX_ENTRIES = 120;
const TASK_AUTO_ARCHIVE_THROTTLE_MS = 30 * 60 * 1000;
// Mots entiers, accents compris : « con » ne touche ni « conçu », ni « conséquence ».
const PROFANITY_RULES = [
  ['putain', 'zut'],
  ['merde', 'mince'],
  ['connard(?:e)?s?', 'personne malpolie'],
  ['connasse?s?', 'personne malpolie'],
  ['con(?:ne)?s?', 'personne'],
  ['encul(?:e|er|ee|ees|es|é|ée|ées|és)?', 'injure'],
  ['nique(?:r|e|es|z)?', 'abime'],
  ['p(?:e|é)d(?:e|é|eraste)?s?', 'insulte'],
  ['b[aâ]tard(?:e)?s?', 'personne malveillante'],
  ['salo(?:pe|p(?:e|es))s?', 'personne malveillante'],
  ['fdp', 'insulte'],
  ['fuck(?:ing|er|ed|s)?', 'darn'],
  ['shit(?:ty|s)?', 'mess'],
  ['bitch(?:es)?', 'person'],
  ['assholes?', 'person']
].map(([word, replacement]) => ({ regex: new RegExp(`(?<![\\p{L}\\p{N}_])(?:${word})(?![\\p{L}\\p{N}_])`, 'giu'), replacement }));
const GLOBAL_MESSAGE_HIDDEN_GROUPS_STORAGE_KEY = 'taskmda_global_hidden_group_channels_v1';
const GLOBAL_MESSAGE_HIDDEN_PEERS_STORAGE_KEY = 'taskmda_global_hidden_peer_conversations_v1';
const GLOBAL_FEED_DIGEST_VIEW_STORAGE_KEY = 'taskmda_global_feed_digest_view_v1';
const GLOBAL_NOTES_INLINE_DOCS_MIGRATION_KEY = 'taskmda_global_notes_inline_docs_migrated_v1';
let knownWorkflowChangeIds = new Set();
let globalFeedViewMode = 'all'; // all | manual | auto
let globalFeedMentionCatalogCache = null;
let globalFeedDigestViewMode = String(localStorage.getItem(GLOBAL_FEED_DIGEST_VIEW_STORAGE_KEY) || '').trim().toLowerCase() === 'full' ? 'full' : 'compact';
const GLOBAL_MESSAGE_READ_STORAGE_KEY = 'taskmda_global_message_reads_v1';
const TASK_COMPLETION_FX_MAX_EVENT_AGE_MS = 12000;
const TASK_COMPLETION_FX_QUEUE_TTL_MS = 16000;

/** Notes hors projet que l'utilisateur a le droit de lire. */
async function getStandaloneNotes() {
  return (await nexusApi.notes.list({ projects: false })).notes;
}

async function getStandaloneDocuments() {
  return (await nexusApi.documents.list({ projects: false })).documents;
}
const taskCompletionFxQueue = new Map();
const VIA_ANNUAIRE_PUBLIC_API_ENDPOINT = 'https://data.opendatasoft.com/api/explore/v2.1/catalog/datasets/healthref-france-finess%40public/records';
const VIA_ANNUAIRE_PUBLIC_PAGE_SIZE = 100;
const VIA_ANNUAIRE_PUBLIC_MAX_SCAN = 2500;
const VIA_ANNUAIRE_ROR_FHIR_ENDPOINTS = ['https://gateway.api.esante.gouv.fr/fhir/v2'];
const VIA_ANNUAIRE_ROR_SETTINGS_KEY = 'viaAnnuaireRorSettings';
const CARTOGRAPHY_IMPORTS_SETTINGS_KEY = 'cartographyImports';
const CARTOGRAPHY_CONTACTS_SETTINGS_KEY = 'cartographyContacts';
const VIA_ANNUAIRE_FALLBACK_DEPARTEMENTS = [
  { id: '61', nom: 'Orne (61)', region: 'NORMANDIE' }
];
let currentProjectInlineCanEdit = false;
const projectInlineDebounceTimers = new Map();
const projectInlineFinalizeTimers = new Map();
const projectInlineLastSavedValues = new Map();
const chatEmojiPalette = [
  '\u{1F600}', '\u{1F604}', '\u{1F642}', '\u{1F609}', '\u{1F60A}', '\u{1F60D}', '\u{1F60E}', '\u{1F91D}',
  '\u{1F44D}', '\u{1F44F}', '\u{1F64C}', '\u{1F64F}', '\u{1F4A1}', '\u{2705}', '\u{26A0}\u{FE0F}', '\u{1F680}',
  '\u{1F4CC}', '\u{1F4C5}', '\u{1F4CE}', '\u{1F4DD}', '\u{1F4E3}', '\u{1F3AF}', '\u{1F525}', '\u{1F4AC}'
];
let projectEditorEmojiPickerOpen = false;
let projectEditorEmojiTarget = '';
let projectEditorEmojiAnchorId = '';
const projectDescriptionQuillEditors = new Map();
let activeProjectEditorImage = null;
let activeProjectEditorId = '';
let projectImageResizeDragState = null;
const extendedEmojiPalette = [
  ...chatEmojiPalette,
  '\u{1F972}', '\u{1F976}', '\u{1F92F}', '\u{1F913}', '\u{1F60C}', '\u{1F644}', '\u{1F914}', '\u{1F631}', '\u{1F92D}', '\u{1F92B}',
  '\u{1F47B}', '\u{1F916}', '\u{1F47E}', '\u{1F4A4}', '\u{1F9D1}\u{200D}\u{1F4BB}', '\u{1F9D1}\u{200D}\u{1F4BC}', '\u{1F468}\u{200D}\u{1F4BB}', '\u{1F469}\u{200D}\u{1F4BB}', '\u{1F52E}', '\u{1F3A8}',
  '\u{1F4B0}', '\u{1F4B3}', '\u{1F4B8}', '\u{1F3E2}', '\u{1F3DB}\u{FE0F}', '\u{1F3E5}', '\u{1F3EB}', '\u{1F3E6}', '\u{1F4E6}', '\u{1F69A}',
  '\u{1F9FE}', '\u{1F5C3}\u{FE0F}', '\u{1F5C4}\u{FE0F}', '\u{1F4DC}', '\u{1F4C3}', '\u{1F9FE}', '\u{1F4F0}', '\u{1F3F7}\u{FE0F}', '\u{1F4A2}', '\u{1F53D}'
];

/** Argument texte sûr d'un gestionnaire en ligne (voir `TaskMDACoreUtils.jsArg`). */
function jsArg(value) {
  return coreUtils.jsArg(value);
}

function getProfanityFilterMode() {
  const raw = String(localStorage.getItem(PROFANITY_FILTER_MODE_STORAGE_KEY) || '').trim().toLowerCase();
  return PROFANITY_FILTER_MODES.has(raw) ? raw : PROFANITY_FILTER_DEFAULT_MODE;
}

function applyProfanityAction(match, replacement, mode) {
  if (!match) return '';
  if (mode === 'remove') return '';
  return replacement;
}

function applyProfanityFilterToText(value, modeOverride = '', options = {}) {
  const mode = String(modeOverride || getProfanityFilterMode()).trim().toLowerCase();
  const preserveSpacing = options?.preserveSpacing === true;
  const text = String(value || '');
  let output = text;
  if (!output || mode === 'off') return output;
  PROFANITY_RULES.forEach((rule) => {
    output = output.replace(rule.regex, (match) => applyProfanityAction(match, rule.replacement, mode));
  });
  if (preserveSpacing) return output;
  // Un mot retiré laisse un vide ; le reste du texte garde ses espaces, dont celles avant « ? » et « ! ».
  if (mode === 'remove' && output !== text) output = output.replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+([,.])/g, '$1');
  return output.trim();
}

function applyProfanityFilterToHtml(htmlInput, modeOverride = '') {
  const rawHtml = String(htmlInput || '');
  if (!rawHtml) return '';
  const mode = String(modeOverride || getProfanityFilterMode()).trim().toLowerCase();
  if (mode === 'off') return rawHtml;
  const doc = new DOMParser().parseFromString(`<div>${rawHtml}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const toPatch = [];
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const parentTag = String(node?.parentElement?.tagName || '').toLowerCase();
    if (parentTag === 'code' || parentTag === 'pre') continue;
    const before = String(node?.textContent || '');
    const after = applyProfanityFilterToText(before, mode, { preserveSpacing: true });
    if (after !== before) {
      toPatch.push({ node, text: after });
    }
  }
  toPatch.forEach((entry) => {
    entry.node.textContent = entry.text;
  });
  return root.innerHTML;
}

function setProfanityFilterMode(mode) {
  localStorage.setItem(PROFANITY_FILTER_MODE_STORAGE_KEY, mode);
}

function extractDataUrlMimeType(url) {
  const raw = String(url || '').trim();
  if (!raw.toLowerCase().startsWith('data:')) return '';
  const withoutPrefix = raw.slice(5);
  const sepIdx = withoutPrefix.search(/[;,]/);
  const mime = (sepIdx >= 0 ? withoutPrefix.slice(0, sepIdx) : withoutPrefix).trim().toLowerCase();
  return mime;
}

function isDangerousUrlScheme(url) {
  const lower = String(url || '').trim().toLowerCase();
  return lower.startsWith('javascript:') || lower.startsWith('vbscript:');
}

function sanitizeUrlForDom(url, options = {}) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  if (isDangerousUrlScheme(raw)) return '';
  const lower = raw.toLowerCase();
  const allowHttp = options.allowHttp !== false;
  const allowBlob = options.allowBlob !== false;
  const allowData = options.allowData !== false;
  const allowDataMimePrefixes = Array.isArray(options.allowDataMimePrefixes)
    ? options.allowDataMimePrefixes.map((v) => String(v || '').toLowerCase()).filter(Boolean)
    : [];

  if (lower.startsWith('https://') || lower.startsWith('http://')) {
    return allowHttp ? raw : '';
  }
  if (lower.startsWith('blob:')) {
    return allowBlob ? raw : '';
  }
  if (lower.startsWith('data:')) {
    if (!allowData) return '';
    const mime = extractDataUrlMimeType(raw);
    if (!mime) return '';
    if (allowDataMimePrefixes.length === 0) return raw;
    const ok = allowDataMimePrefixes.some((prefix) => mime.startsWith(prefix));
    return ok ? raw : '';
  }
  return '';
}

function sanitizeAvatarDataUrl(url) {
  return sanitizeUrlForDom(url, {
    allowHttp: true,
    allowBlob: true,
    allowData: true,
    allowDataMimePrefixes: ['image/']
  });
}

function safeAvatarInlineStyle(url, fallbackColor) {
  const safeUrl = sanitizeAvatarDataUrl(url);
  if (safeUrl) {
    const escapedUrl = safeUrl.replace(/'/g, '%27').replace(/"/g, '%22');
    return `background-image:url('${escapedUrl}'); background-size:cover; background-position:center; color:transparent;`;
  }
  return `background:${fallbackColor};`;
}

function sanitizeDownloadHref(url, mimeHint = '') {
  const hints = [String(mimeHint || '').toLowerCase()];
  return sanitizeUrlForDom(url, {
    allowHttp: true,
    allowBlob: true,
    allowData: true,
    allowDataMimePrefixes: [
      ...hints.filter(Boolean),
      'application/octet-stream',
      'application/pdf',
      'image/',
      'text/',
      'application/msword',
      'application/vnd',
      'application/rtf',
      'application/zip'
    ]
  });
}

const LOCK_SCOPE_TASK = 'task';
const LOCK_SCOPE_TASK_TEXT = 'task-description';
const LOCK_SCOPE_PROJECT = 'project';

function buildResourceLockKey(resourceType, resourceId) {
  return `${String(resourceType || '').trim()}:${String(resourceId || '').trim()}`;
}

function getCurrentUserLockDisplayName() {
  return String(currentUser?.name || fallbackDirectoryName(currentUser?.userId || '') || 'Utilisateur').trim();
}

function normalizeResourceLockRow(lock, now = Date.now()) {
  if (!lock || typeof lock !== 'object') return null;
  const resourceType = String(lock.resourceType || '').trim();
  const resourceId = String(lock.resourceId || '').trim();
  const ownerUserId = String(lock.ownerUserId || '').trim();
  const expiresAt = Number(lock.expiresAt || 0);
  if (!resourceType || !resourceId || !ownerUserId) return null;
  if (!Number.isFinite(expiresAt) || expiresAt <= now) return null;
  return {
    resourceType,
    resourceId,
    lockId: String(lock.lockId || '').trim(),
    ownerUserId,
    ownerName: String(lock.ownerName || '').trim(),
    scope: String(lock.scope || '').trim(),
    updatedAt: Number(lock.updatedAt || now) || now,
    expiresAt
  };
}

function getProjectResourceLock(state, resourceType, resourceId, options = {}) {
  const lockKey = buildResourceLockKey(resourceType, resourceId);
  const source = (state?.resourceLocks && typeof state.resourceLocks === 'object') ? state.resourceLocks : {};
  const normalized = normalizeResourceLockRow(source[lockKey], Number(options.now || Date.now()));
  return normalized;
}
