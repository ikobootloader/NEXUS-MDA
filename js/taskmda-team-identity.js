/**
 * Personnes : utilisateur courant, annuaire, rôles de projet, administrateurs et identité visuelle.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
 */

/**
 * Tente de déduire un nom lisible depuis le chemin local (best effort),
 * utilisé uniquement comme valeur initiale d'accueil.
 */
function detectOsUsernameGuess() {
  try {
    const rawPath = decodeURIComponent(window.location.pathname || '');
    const normalized = rawPath.replace(/\\/g, '/');

    const windowsMatch = normalized.match(/\/Users\/([^/]+)/i);
    const unixMatch = normalized.match(/\/home\/([^/]+)/i);
    const picked = windowsMatch?.[1] || unixMatch?.[1] || '';
    if (!picked) return null;

    const clean = picked.replace(/[._-]+/g, ' ').trim();
    if (!clean) return null;

    return clean
      .split(' ')
      .filter(Boolean)
      .map(part => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  } catch {
    return null;
  }
}

/**
 * Initialise l'identité utilisateur locale:
 * - récupère/crée `userId`,
 * - hydrate/crée le profil minimal,
 * - alimente l'historique d'alias.
 */
async function initializeCurrentUser() {
  let userId = localStorage.getItem('userId');

  if (!userId) {
    userId = uuidv4();
    localStorage.setItem('userId', userId);
  }
  rememberUserId(userId);

  let user = await getDecrypted('users', userId, 'userId');

  if (!user) {
    const nameGuess = detectOsUsernameGuess();
    user = {
      userId,
      name: nameGuess || ('Utilisateur ' + Math.floor(Math.random() * 1000)),
      createdAt: Date.now()
    };
    await putEncrypted('users', user, 'userId');
  }

  rememberUserId(user.userId);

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

/**
 * Normalise un rôle projet vers le socle RBAC minimal.
 */
function normalizeProjectRoleBase(role) {
  return role === 'owner' || role === 'manager' || role === 'member' ? role : 'member';
}

/**
 * Normalise le catalogue de rôles projet:
 * - fusionne les rôles système par défaut,
 * - conserve les rôles custom,
 * - garantit un tri stable pour l'UI.
 */
function normalizeProjectRoleCatalog(rawCatalog = []) {
  const defaultsByKey = new Map(DEFAULT_PROJECT_ROLE_CATALOG.map(item => [item.roleKey, item]));
  const merged = new Map(DEFAULT_PROJECT_ROLE_CATALOG.map(item => [item.roleKey, { ...item }]));
  (Array.isArray(rawCatalog) ? rawCatalog : []).forEach((item) => {
    const inputKey = String(item?.roleKey || '').trim();
    const fallbackKey = defaultsByKey.has(inputKey) || inputKey.startsWith('custom:') ? inputKey : `custom:${normalizeCatalogKey(item?.label || '')}`;
    const roleKey = fallbackKey || `custom:${uuidv4()}`;
    const baseRole = normalizeProjectRoleBase(item?.baseRole || roleKey);
    const defaultEntry = defaultsByKey.get(roleKey);
    const label = String(item?.label || defaultEntry?.label || '').trim() || (defaultEntry?.label || 'Rôle');
    if (defaultEntry) {
      merged.set(roleKey, {
        roleKey,
        label,
        baseRole,
        isSystem: true
      });
      return;
    }
    merged.set(roleKey, {
      roleKey,
      label,
      baseRole,
      isSystem: false
    });
  });
  return Array.from(merged.values())
    .filter(item => item && item.roleKey && item.label)
    .sort((a, b) => {
      if (a.isSystem && !b.isSystem) return -1;
      if (!a.isSystem && b.isSystem) return 1;
      return String(a.label || '').localeCompare(String(b.label || ''), 'fr');
    });
}

/**
 * Retourne le catalogue de rôles effectif (branding + defaults).
 */
function getProjectRoleCatalog() {
  return normalizeProjectRoleCatalog(appBranding?.roleCatalog || []);
}

/**
 * Libellé UI du rôle RBAC de base.
 */
function getBaseProjectRoleLabel(baseRole) {
  const normalized = normalizeProjectRoleBase(baseRole);
  if (normalized === 'owner') return 'Propriétaire';
  if (normalized === 'manager') return 'Manager';
  return 'Membre';
}

/**
 * Résout les métadonnées complètes d'un rôle (label/base/system/custom).
 */
function getProjectRoleMeta(role) {
  const roleKey = String(role || '').trim();
  const catalog = getProjectRoleCatalog();
  const byKey = new Map(catalog.map(item => [String(item.roleKey || ''), item]));
  const exact = roleKey ? byKey.get(roleKey) : null;
  if (exact) {
    return {
      roleKey: exact.roleKey,
      label: exact.label,
      baseRole: normalizeProjectRoleBase(exact.baseRole),
      isSystem: Boolean(exact.isSystem)
    };
  }
  const baseRole = normalizeProjectRoleBase(roleKey);
  const base = byKey.get(baseRole) || DEFAULT_PROJECT_ROLE_CATALOG.find(item => item.roleKey === baseRole);
  return {
    roleKey: baseRole,
    label: base?.label || getBaseProjectRoleLabel(baseRole),
    baseRole,
    isSystem: true
  };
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

/**
 * Helper court pour obtenir le libellé d'un rôle.
 */
function getProjectRoleLabel(role) {
  return getProjectRoleMeta(role).label;
}

/**
 * Valide/nettoie une couleur CSS de branding.
 */
function normalizeChromeBackgroundColor(rawValue, fallback = DEFAULT_APP_BRANDING.chromeBgLight) {
  const value = String(rawValue || '').trim();
  if (!value) return fallback;
  const probe = document.createElement('span');
  probe.style.color = '';
  probe.style.color = value;
  return probe.style.color ? value : fallback;
}

/**
 * Convertit une couleur CSS (`#hex` ou `rgb[a]`) vers `#rrggbb`.
 */
function colorToHex(value, fallback = '#eceff8') {
  const input = String(value || '').trim();
  const hex = input.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const raw = hex[1];
    if (raw.length === 3) {
      return `#${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`.toLowerCase();
    }
    return `#${raw}`.toLowerCase();
  }
  const rgb = input.match(/^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})(?:[\s,\/]+[\d.]+)?\s*\)$/i);
  if (!rgb) return fallback;
  const clamp = (n) => Math.max(0, Math.min(255, Number(n) || 0));
  const toHex = (n) => clamp(n).toString(16).padStart(2, '0');
  return `#${toHex(rgb[1])}${toHex(rgb[2])}${toHex(rgb[3])}`;
}

/**
 * Normalise la configuration de branding applicatif persistée.
 */
function normalizeAppBrandingConfig(raw = {}) {
  const appName = String(raw?.appName || '').trim() || DEFAULT_APP_BRANDING.appName;
  const appSubtitle = String(raw?.appSubtitle || '').trim() || DEFAULT_APP_BRANDING.appSubtitle;
  const chromeBgLight = normalizeChromeBackgroundColor(
    raw?.chromeBgLight || raw?.chromeBg || DEFAULT_APP_BRANDING.chromeBgLight,
    DEFAULT_APP_BRANDING.chromeBgLight
  );
  const chromeBgDark = normalizeChromeBackgroundColor(
    raw?.chromeBgDark || DEFAULT_APP_BRANDING.chromeBgDark,
    DEFAULT_APP_BRANDING.chromeBgDark
  );
  const chromeMenuLight = normalizeChromeBackgroundColor(raw?.chromeMenuLight, '');
  const chromeMenuDark = normalizeChromeBackgroundColor(raw?.chromeMenuDark, '');
  const adminUserId = String(raw?.adminUserId || '').trim() || '';
  const superAdminName = String(raw?.superAdminName || '').trim() || DEFAULT_SUPER_ADMIN_DISPLAY_NAME;
  const superAdminUserId = String(raw?.superAdminUserId || '').trim();
  const updatedAt = Number(raw?.updatedAt || 0) || Date.now();
  const roleCatalog = normalizeProjectRoleCatalog(raw?.roleCatalog || []);
  const superAdmins = keepSuperAdminPeriods(raw?.superAdmins, superAdminUserId, updatedAt);
  return { appName, appSubtitle, chromeBgLight, chromeBgDark, chromeMenuLight, chromeMenuDark, adminUserId, superAdminName, superAdminUserId, superAdmins, roleCatalog, updatedAt };
}

/** Super-administrateurs successifs (`{ userId, from, to }`) : ce que chacun a fait en son temps reste valable après lui. */
function keepSuperAdminPeriods(periods, userId, time) {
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

/**
 * Sauvegarde le branding, applique l'effet UI local et synchronise
 * optionnellement la config vers l'espace partagé.
 */
async function saveAppBrandingConfig(config, options = {}) {
  const normalized = normalizeAppBrandingConfig(config);
  await putEncrypted('appSettings', {
    key: 'branding',
    ...normalized
  }, 'key');
  appBranding = normalized;
  applyAppBrandingToHeader();
  if (options.sync !== false && sharedFolderHandle) {
    await adminFile.write(normalized).catch((error) => console.warn('App branding shared config write failed, retried at next connection:', error));
  }
  return normalized;
}

/**
 * Applique le branding effectif au header + variables CSS + titre document.
 */
function applyAppBrandingToHeader() {
  const effective = normalizeAppBrandingConfig(appBranding || {});
  const titleEl = document.getElementById('app-header-name');
  const subtitleEl = document.getElementById('app-header-subtitle');
  if (titleEl) titleEl.textContent = effective.appName;
  if (subtitleEl) subtitleEl.textContent = effective.appSubtitle;
  document.documentElement.style.setProperty('--app-chrome-bg-light', effective.chromeBgLight);
  document.documentElement.style.setProperty('--app-chrome-bg-dark', effective.chromeBgDark);
  document.documentElement.style.setProperty('--app-chrome-menu-bg-light', effective.chromeMenuLight || effective.chromeBgLight);
  document.documentElement.style.setProperty('--app-chrome-menu-bg-dark', effective.chromeMenuDark || effective.chromeBgDark);
  document.title = `${effective.appName} | Privée et Collaborative`;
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
  appBranding = normalizeAppBrandingConfig({ ...(appBranding || {}), superAdminUserId: userId, updatedAt: Date.now() });
  await saveAppBrandingConfig(appBranding, { sync: !!sharedFolderHandle });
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

/**
 * Fallback lisible quand l'annuaire ne connaît pas encore l'identité.
 */
function fallbackDirectoryName(userId) {
  const raw = String(userId || '').trim();
  if (!raw) return 'Utilisateur';
  return `Utilisateur ${raw.slice(0, 8)}`;
}

/**
 * Upsert d'un utilisateur dans l'annuaire local consolidé.
 * Maintient `firstSeenAt/lastSeenAt` pour le tri et la fiabilité des suggestions.
 */
async function upsertDirectoryUser({ userId, name, email = '', source = 'unknown', lastSeenAt = Date.now() }) {
  const id = String(userId || '').trim();
  if (!id) return;
  const existing = await getDecrypted('directoryUsers', id, 'userId');
  const cleanName = String(name || '').trim();
  const mergedName = cleanName || existing?.name || fallbackDirectoryName(id);
  await putEncrypted('directoryUsers', {
    userId: id,
    name: mergedName,
    email: String(email || existing?.email || '').trim(),
    source: source || existing?.source || 'unknown',
    firstSeenAt: existing?.firstSeenAt || Date.now(),
    lastSeenAt: Math.max(Number(existing?.lastSeenAt || 0), Number(lastSeenAt || Date.now()))
  }, 'userId');
}

/**
 * Ingestion annuaire à partir d'un événement métier.
 * Permet de garder une vue identitaire fraîche sans job de fond coûteux.
 */
async function ingestDirectoryFromEvent(event) {
  if (!event) return;
  await upsertDirectoryUser({
    userId: event.author,
    name: event.payload?.authorName || '',
    source: 'event',
    lastSeenAt: event.timestamp || Date.now()
  });
  if (event.type === EventTypes.ADD_MEMBER && event.payload?.userId) {
    await upsertDirectoryUser({
      userId: event.payload.userId,
      name: event.payload.displayName || '',
      source: 'event_add_member',
      lastSeenAt: event.timestamp || Date.now()
    });
  }
}

/**
 * Rebuild progressif de l'annuaire local depuis les sources persistées
 * (users + états projet/messages/membres).
 */
async function refreshDirectoryFromKnownSources() {
  const users = await getAllDecrypted('users', 'userId');
  for (const user of users || []) {
    await upsertDirectoryUser({
      userId: user.userId,
      name: user.name,
      email: user.email,
      source: 'users_store',
      lastSeenAt: user.updatedAt || user.createdAt || Date.now()
    });
  }

  const states = await getAllDecrypted('localState', 'projectId');
  for (const state of states || []) {
    for (const member of state?.members || []) {
      await upsertDirectoryUser({
        userId: member.userId,
        name: member.displayName || '',
        source: 'project_member',
        lastSeenAt: member.joinedAt || Date.now()
      });
    }
    for (const msg of state?.messages || []) {
      await upsertDirectoryUser({
        userId: msg.author,
        name: msg.authorName || '',
        source: 'message',
        lastSeenAt: msg.timestamp || Date.now()
      });
    }
  }
}

/**
 * Reconstruit le cache mémoire des utilisateurs connus pour
 * résolution rapide des identités dans l'UI.
 */
async function refreshKnownUsersCache() {
  const [users, directoryUsers] = await Promise.all([
    getAllDecrypted('users', 'userId'),
    getAllDecrypted('directoryUsers', 'userId')
  ]);
  const map = new Map();
  (users || []).forEach(user => {
    if (!user?.userId) return;
    map.set(user.userId, {
      userId: user.userId,
      name: String(user.name || '').trim(),
      avatarDataUrl: String(user.avatarDataUrl || '').trim()
    });
  });
  (directoryUsers || []).forEach(user => {
    if (!user?.userId) return;
    const existing = map.get(user.userId) || {};
    map.set(user.userId, {
      userId: user.userId,
      name: existing.name || String(user.name || '').trim(),
      avatarDataUrl: existing.avatarDataUrl || ''
    });
  });
  if (currentUser?.userId) {
    const existing = map.get(currentUser.userId) || {};
    map.set(currentUser.userId, {
      userId: currentUser.userId,
      name: String(currentUser.name || existing.name || '').trim(),
      avatarDataUrl: String(currentUser.avatarDataUrl || existing.avatarDataUrl || '').trim()
    });
  }
  knownUsersCache = map;
}

/**
 * Résout une identité affichable à partir d'un userId avec fallback robuste.
 */
function resolveKnownUserIdentity(userId, fallbackName = '') {
  const id = String(userId || '').trim();
  const known = id ? knownUsersCache.get(id) : null;
  const name = String(known?.name || fallbackName || (id ? fallbackDirectoryName(id) : 'Utilisateur')).trim();
  return {
    userId: id,
    name,
    avatarDataUrl: String(known?.avatarDataUrl || '').trim()
  };
}

function renderParticipantsStack(participants, maxVisible = 3) {
  const normalized = [];
  const seen = new Set();
  (participants || []).forEach(item => {
    const uid = String(item?.userId || '').trim();
    const key = uid || `name:${normalizeSearch(item?.name || '')}`;
    if (!key || seen.has(key)) return;
    seen.add(key);
    normalized.push(resolveKnownUserIdentity(uid, String(item?.name || '').trim()));
  });
  if (normalized.length === 0) return '';
  const visible = normalized.slice(0, Math.max(1, maxVisible));
  const extra = Math.max(0, normalized.length - visible.length);
  return `
        <div class="participants-stack" title="${escapeHtml(normalized.map(p => p.name).join(', '))}">
          ${visible.map((p, idx) => {
        const style = safeAvatarInlineStyle(
          p.avatarDataUrl,
          stringToColor(p.userId || p.name || String(idx))
        );
        return `<span class="participant-chip" style="${style}" aria-label="${escapeHtml(p.name)}">${escapeHtml(getInitials(p.name))}</span>`;
      }).join('')}
          ${extra > 0 ? `<span class="participant-chip participant-chip-more">+${extra}</span>` : ''}
        </div>
      `;
}
