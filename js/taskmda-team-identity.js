/**
 * Personnes : utilisateur courant, annuaire, rôles de projet, administrateurs et identité visuelle.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

/** Nom proposé au premier lancement, d'après le dossier de l'ordinateur : `/Users/paul.martin/` → « Paul Martin ». */
function guessUserName() {
  const [, folder = ''] = /\/(?:Users|home)\/([^/]+)/i.exec(decodeURIComponent(window.location.pathname).replace(/\\/g, '/')) || [];
  return folder.split(/[._\s-]+/).filter(Boolean).map((part) => part[0].toUpperCase() + part.slice(1)).join(' ');
}

/** Personne qui se sert de ce poste ; créée au premier lancement. */
async function initializeCurrentUser() {
  const userId = localStorage.getItem('userId') || uuidv4();
  localStorage.setItem('userId', userId);
  rememberUserId(userId);
  const known = await getDecrypted('users', userId, 'userId');
  if (known) return known;
  const user = { userId, name: guessUserName() || `Utilisateur ${Math.floor(Math.random() * 1000)}`, createdAt: Date.now() };
  await putEncrypted('users', user, 'userId');
  return user;
}

const DEFAULT_APP_BRANDING = Object.freeze({
  appName: 'NEXUS MDA',
  appSubtitle: 'Espace collaboratif MDA',
  chromeBgLight: 'rgb(236 239 248)',
  chromeBgDark: 'rgb(15 21 37)',
  // Vide : le menu de gauche prend la couleur du bandeau.
  chromeMenuLight: '',
  chromeMenuDark: ''
});

const DEFAULT_PROJECT_ROLE_CATALOG = Object.freeze([
  { roleKey: 'owner', label: 'Propriétaire', baseRole: 'owner', isSystem: true },
  { roleKey: 'manager', label: 'Manager', baseRole: 'manager', isSystem: true },
  { roleKey: 'member', label: 'Membre', baseRole: 'member', isSystem: true }
]);

const BASE_ROLE_LABELS = Object.fromEntries(DEFAULT_PROJECT_ROLE_CATALOG.map(({ roleKey, label }) => [roleKey, label]));

/** Droits d'un rôle : propriétaire, manager ou membre ; un rôle inconnu n'a que ceux d'un membre. */
const normalizeProjectRoleBase = (role) => (Object.hasOwn(BASE_ROLE_LABELS, role) ? role : 'member');
const getBaseProjectRoleLabel = (role) => BASE_ROLE_LABELS[normalizeProjectRoleBase(role)];

/** Rôles de l'application, renommés au besoin, puis habilitations personnalisées par ordre alphabétique. */
function normalizeProjectRoleCatalog(rawCatalog) {
  const catalog = new Map(DEFAULT_PROJECT_ROLE_CATALOG.map((item) => [item.roleKey, item]));
  (Array.isArray(rawCatalog) ? rawCatalog : []).forEach((item) => {
    const key = String(item?.roleKey || '').trim();
    const isSystem = Object.hasOwn(BASE_ROLE_LABELS, key);
    const roleKey = isSystem || key.startsWith('custom:') ? key : `custom:${normalizeCatalogKey(item?.label || '')}`;
    const label = String(item?.label || '').trim() || (isSystem ? BASE_ROLE_LABELS[key] : 'Rôle');
    catalog.set(roleKey, { roleKey, label, baseRole: normalizeProjectRoleBase(item?.baseRole || roleKey), isSystem });
  });
  return [...catalog.values()].sort((a, b) => b.isSystem - a.isSystem || a.label.localeCompare(b.label, 'fr'));
}

const getProjectRoleCatalog = () => normalizeProjectRoleCatalog(appBranding?.roleCatalog);

/** Rôle du catalogue ; à défaut, celui dont il a les droits. */
function getProjectRoleMeta(role) {
  const catalog = getProjectRoleCatalog();
  return catalog.find(({ roleKey }) => roleKey === role) || catalog.find(({ roleKey }) => roleKey === normalizeProjectRoleBase(role));
}

/**
 * Rôle à enregistrer pour un membre : droits (`role`), figés à l'attribution, et habilitation personnalisée éventuelle.
 * `null` si le rôle n'est pas au catalogue.
 */
function resolveProjectRole(roleKey) {
  const item = getProjectRoleCatalog().find((entry) => entry.roleKey === roleKey);
  if (!item) return null;
  return { role: item.baseRole, roleKey: item.isSystem ? null : item.roleKey, roleLabel: item.isSystem ? null : item.label };
}

/** Rôle porté par un événement ; les anciens peuvent contenir la clé d'une habilitation à la place des droits. */
function readMemberRole({ role, roleKey, roleLabel }) {
  if (roleKey) return { role: normalizeProjectRole(role), roleKey, roleLabel };
  return resolveProjectRole(role) || { role: 'member', roleKey: null, roleLabel: null };
}

const getProjectRoleLabel = (role) => getProjectRoleMeta(role).label;

/** Couleur CSS valable, ou `fallback`. */
function normalizeChromeBackgroundColor(rawValue, fallback) {
  const value = String(rawValue || '').trim();
  return value && CSS.supports('color', value) ? value : fallback;
}

/** `#abc`, `#aabbcc` ou `rgb(…)` vers `#aabbcc`, seul format des champs de couleur. */
function colorToHex(value, fallback = '#eceff8') {
  const input = String(value || '').trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(input)) return input;
  if (/^#[0-9a-f]{3}$/.test(input)) return input.replace(/[0-9a-f]/g, '$&$&');
  const rgb = /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})(?:[\s,/]+[\d.]+)?\s*\)$/.exec(input);
  return rgb ? `#${rgb.slice(1).map((part) => Math.min(255, Number(part)).toString(16).padStart(2, '0')).join('')}` : fallback;
}

/** Nom, couleurs et rôles de l'application, tels qu'enregistrés par l'administrateur, et complétés. */
function normalizeAppBrandingConfig(raw) {
  const text = (field, fallback = '') => String(raw?.[field] || '').trim() || fallback;
  const color = (field, value = raw?.[field]) => normalizeChromeBackgroundColor(value, DEFAULT_APP_BRANDING[field]);
  const superAdminUserId = text('superAdminUserId');
  const updatedAt = Number(raw?.updatedAt) || Date.now();
  return {
    appName: text('appName', DEFAULT_APP_BRANDING.appName),
    appSubtitle: text('appSubtitle', DEFAULT_APP_BRANDING.appSubtitle),
    chromeBgLight: color('chromeBgLight', raw?.chromeBgLight || raw?.chromeBg),
    chromeBgDark: color('chromeBgDark'),
    chromeMenuLight: color('chromeMenuLight'),
    chromeMenuDark: color('chromeMenuDark'),
    adminUserId: text('adminUserId'),
    admins: keepManagerPeriods(raw?.admins, text('adminUserId'), updatedAt),
    superAdminName: text('superAdminName', DEFAULT_SUPER_ADMIN_DISPLAY_NAME),
    superAdminUserId,
    superAdmins: keepManagerPeriods(raw?.superAdmins, superAdminUserId, updatedAt),
    roleCatalog: normalizeProjectRoleCatalog(raw?.roleCatalog),
    updatedAt
  };
}

/** Administrateurs ou super-administrateurs successifs (`{ userId, from, to }`) : ce que chacun a fait en son temps reste valable après lui. */
function keepManagerPeriods(periods, userId, time) {
  if (!Array.isArray(periods)) return userId ? [{ userId, from: 0 }] : [];
  const last = periods.at(-1);
  if ((last && !last.to ? last.userId : '') === userId) return periods;
  return [...periods.map((item) => (item.to ? item : { ...item, to: time })), ...(userId ? [{ userId, from: time }] : [])];
}

/**
 * Charge la configuration de branding depuis `appSettings`.
 */
async function getAppBrandingConfig() {
  const row = await getDecrypted('appSettings', 'branding', 'key');
  return row ? normalizeAppBrandingConfig(row) : null;
}

/** Enregistre la configuration et l'applique ; elle part aussi dans le dossier partagé, sauf `sync: false`. */
async function saveAppBrandingConfig(config, { sync = true } = {}) {
  appBranding = normalizeAppBrandingConfig(config);
  await putEncrypted('appSettings', { key: 'branding', ...appBranding }, 'key');
  applyAppBrandingToHeader();
  if (sync && sharedFolderHandle) {
    await adminFile.write(appBranding).catch((error) => console.warn('App branding shared config write failed, retried at next connection:', error));
  }
  return appBranding;
}

function applyAppBrandingToHeader() {
  const brand = normalizeAppBrandingConfig(appBranding);
  document.getElementById('app-header-name').textContent = brand.appName;
  document.getElementById('app-header-subtitle').textContent = brand.appSubtitle;
  Object.entries({
    'bg-light': brand.chromeBgLight, 'bg-dark': brand.chromeBgDark,
    'menu-bg-light': brand.chromeMenuLight || brand.chromeBgLight, 'menu-bg-dark': brand.chromeMenuDark || brand.chromeBgDark
  }).forEach(([name, color]) => document.documentElement.style.setProperty(`--app-chrome-${name}`, color));
  document.title = `${brand.appName} | Privée et Collaborative`;
}

const DEFAULT_SUPER_ADMIN_DISPLAY_NAME = 'Frédérick MURAT';

function normalizePersonName(value) {
  return normalizeSearch(value || '').replace(/\s+/g, ' ').trim();
}

/**
 * Super-administrateur : le compte désigné (`appBranding.superAdminUserId`), indépendamment de `adminUserId`.
 * Plus de reconnaissance par nom affiché : un utilisateur qui se renomme n'obtient aucun droit.
 */
function isSuperAdmin(user = currentUser) {
  const superAdminUserId = String(appBranding?.superAdminUserId || '').trim();
  return !!superAdminUserId && String(user?.userId || '').trim() === superAdminUserId;
}

/**
 * Migration unique depuis la reconnaissance par nom : le compte qui porte le nom de super-admin configuré
 * (`superAdminName`, par défaut `DEFAULT_SUPER_ADMIN_DISPLAY_NAME`) ET qui est l'Admin application est désigné
 * super-admin. Dans tous les autres cas, l'Admin application le désigne dans Réglages › Personnes et droits.
 */
async function bindLegacySuperAdminIfEligible() {
  const userId = String(currentUser?.userId || '').trim();
  if (!userId || String(appBranding?.superAdminUserId || '').trim()) return;
  if (String(appBranding?.adminUserId || '').trim() !== userId) return;
  const expectedName = normalizePersonName(String(appBranding?.superAdminName || '').trim() || DEFAULT_SUPER_ADMIN_DISPLAY_NAME);
  if (normalizePersonName(currentUser?.name) !== expectedName) return;
  await saveAppBrandingConfig({ ...appBranding, superAdminUserId: userId, updatedAt: Date.now() });
}

/**
 * Vérifie si un utilisateur possède le rôle admin applicatif global.
 */
function isAppAdmin(userId = currentUser?.userId) {
  if (!userId) return false;
  if (String(userId) === String(currentUser?.userId || '') && isSuperAdmin()) return true;
  return String(appBranding?.adminUserId || '') === String(userId);
}

/**
 * Retourne l'identifiant utilisateur courant persistant.
 */
function getCurrentUserId() {
  return localStorage.getItem('userId');
}

/**
 * Retourne l'identifiant client (poste/navigateur) persistant.
 */
function getCurrentClientId() {
  let clientId = localStorage.getItem('clientId');
  if (!clientId) {
    clientId = uuidv4();
    localStorage.setItem('clientId', clientId);
  }
  return clientId;
}

/** Nom affiché tant que l'annuaire ne connaît pas la personne. */
function fallbackDirectoryName(userId) {
  const id = String(userId || '').trim();
  return id ? `Utilisateur ${id.slice(0, 8)}` : 'Utilisateur';
}

/** Retient des personnes dans l'annuaire de ce poste ; seuls un nom ou une adresse nouveaux s'enregistrent. */
async function rememberPeople(people) {
  const ids = [...new Set(people.map(({ userId }) => String(userId || '').trim()).filter(Boolean))];
  const known = new Map(await Promise.all(ids.map(async (id) => [id, await getDecrypted('directoryUsers', id, 'userId')])));
  const latest = new Map(known);
  for (const { userId, name, email } of people) {
    const id = String(userId || '').trim();
    if (!id) continue;
    const before = latest.get(id);
    latest.set(id, { userId: id, name: String(name || '').trim() || before?.name || fallbackDirectoryName(id), email: String(email || '').trim() || before?.email || '' });
  }
  for (const person of latest.values()) {
    const before = known.get(person.userId);
    if (before?.name !== person.name || before.email !== person.email) await putEncrypted('directoryUsers', person, 'userId');
  }
}

/** Annuaire complété depuis les comptes de ce poste, les membres et les auteurs de messages des projets. */
async function refreshDirectoryFromKnownSources() {
  const [users, states] = await Promise.all([getAllDecrypted('users', 'userId'), getAllDecrypted('localState', 'projectId')]);
  await rememberPeople([...users, ...states.flatMap(({ members = [], messages = [] }) => [
    ...members.map(({ userId, displayName }) => ({ userId, name: displayName })), ...messages.map(({ author, authorName }) => ({ userId: author, name: authorName }))
  ])]);
}

/** Personnes connues, gardées en mémoire pour l'affichage : un compte de ce poste l'emporte sur l'annuaire. */
async function refreshKnownUsersCache() {
  const [users, directoryUsers] = await Promise.all([getAllDecrypted('users', 'userId'), getAllDecrypted('directoryUsers', 'userId')]);
  const people = new Map();
  [...directoryUsers, ...users, currentUser].filter((user) => user?.userId).forEach(({ userId, name, avatarDataUrl }) => {
    const known = people.get(userId);
    people.set(userId, { userId, name: String(name || '').trim() || known?.name || '', avatarDataUrl: String(avatarDataUrl || '').trim() || known?.avatarDataUrl || '' });
  });
  knownUsersCache = people;
}

/** Nom et photo d'une personne ; `fallbackName` si l'annuaire ne la connaît pas. */
function resolveKnownUserIdentity(userId, fallbackName = '') {
  const id = String(userId || '').trim();
  const known = knownUsersCache.get(id);
  return { userId: id, name: String(known?.name || fallbackName || fallbackDirectoryName(id)).trim(), avatarDataUrl: known?.avatarDataUrl || '' };
}

/** Initiales ou photos, une par personne ; au-delà de `maxVisible`, le nombre des autres. */
function renderParticipantsStack(participants, maxVisible = 3) {
  const people = new Map((participants || []).filter((item) => item?.userId || item?.name)
    .map(({ userId, name }) => [userId || `name:${normalizeSearch(name)}`, resolveKnownUserIdentity(userId, name)]));
  if (!people.size) return '';
  const shown = [...people.values()];
  const chip = ({ userId, name, avatarDataUrl }) => `<span class="participant-chip" style="${safeAvatarInlineStyle(avatarDataUrl, stringToColor(userId || name))}" aria-label="${escapeHtml(name)}">${escapeHtml(getInitials(name))}</span>`;
  return `<div class="participants-stack" title="${escapeHtml(shown.map(({ name }) => name).join(', '))}">${shown.slice(0, maxVisible).map(chip).join('')}${shown.length > maxVisible ? `<span class="participant-chip participant-chip-more">+${shown.length - maxVisible}</span>` : ''}</div>`;
}
