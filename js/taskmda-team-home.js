/**
 * Accueil : ma journée, projets, échanges et actualités.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `taskmda-team.html`.
 */

/** Une tâche sans responsable revient à son auteur ; hors projet, elle est propre à ce poste. */
function isMyTask(task, state) {
  return isCurrentUserAssignedToTask(task, state)
    || (!getTaskAssigneeEntries(task, state).length && (!state || task.createdBy === currentUser.userId));
}

/** Rendez-vous et informations du jour, par heure ; sans heure pour une période commencée avant. */
async function listHomeAgenda() {
  const today = toYmd(new Date());
  return (await nexusApi.calendar.list())
    .filter((item) => !item.archivedAt && getCalendarItemStartDate(item) <= today && getCalendarItemEndDate(item) >= today)
    .map((item) => ({
      id: item.id,
      title: item.title || 'Information',
      time: getCalendarItemStartDate(item) === today ? getCalendarItemStartTime(item) : ''
    }))
    .sort((a, b) => a.time.localeCompare(b.time));
}

/** Dernier message reçu dans les trois conversations les plus récentes, et dernier post écrit du fil d'info. */
async function listHomeExchanges() {
  const [loaded, posts] = await Promise.all([messengerRuntime.loadConversations(homePeople), homePosts]);
  showUnreadCount(messengerRuntime.countUnread(loaded));
  const newestFirst = (a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0);
  const conversations = loaded.filter(({ lastReceived }) => lastReceived).sort((a, b) => b.lastReceived.at - a.lastReceived.at).slice(0, 3).map(({ id, kind, name, unread, lastReceived }) => ({
    channelId: id,
    name: kind === 'person' ? name : `${lastReceived.author}, ${name}`,
    text: lastReceived.text || 'Pièce jointe',
    avatar: renderParticipantsStack([{ userId: lastReceived.authorId, name: lastReceived.author }], 1),
    unread: unread > 0
  }));
  const [post] = posts.filter(isManualUserWrittenGlobalFeedPost).sort(newestFirst);
  const title = post && (post.title || stripMentionMarkupForDashboard(getProjectDescriptionPlainText(post.content)));
  return { conversations, post: post ? { postId: post.postId, title } : null };
}

/** Cinq projets : l'épinglé, puis les plus récents. */
async function listHomeProjects() {
  const [{ stateByProjectId }] = await Promise.all([nexusApi.tasks.list(), loadHomePinnedProjectId()]);
  const recent = [...stateByProjectId.values()]
    .filter(({ project }) => !getProjectArchiveDate(project))
    .sort((a, b) => Number(b.project.createdAt || 0) - Number(a.project.createdAt || 0));
  return orderProjectsWithPinnedFirst(recent, homePinnedProjectId).slice(0, 5).map((state) => {
    const { project } = state;
    const deadline = formatProjectDeadline(project);
    return {
      projectId: state.projectId,
      name: project.name,
      pinned: state.projectId === homePinnedProjectId,
      progress: getProjectProgressPercent(state, project.status),
      deadline: deadline === 'Non définie' ? '' : deadline,
      team: renderParticipantsStack((state.members || []).map((member) => ({ userId: member.userId, name: member.displayName })), 3)
    };
  });
}
let homePeople = [];

async function refreshHome() {
  if (!isHomeVisible()) return;
  try {
    homePeople = await getKnownUsersForGlobalGroups();
    homePosts = nexusApi.posts.list();
    await Promise.all([home.render(), renderDashboardQuickLinks(), renderDashboardNews(homePosts)]);
  } catch (error) {
    console.error('Error refreshing home:', error);
  }
}

let homeRefreshTimer = null;

/** Après une écriture : regroupe les changements rapprochés, puis met à jour l'accueil, la messagerie ou, ailleurs, les messages non lus du menu. */
function scheduleHomeRefresh() {
  clearTimeout(homeRefreshTimer);
  homeRefreshTimer = setTimeout(async () => {
    if (!window.TaskMDACrypto.isUnlocked() || !dbInstance) return;
    if (isHomeVisible()) await refreshHome();
    else if (isGlobalMessagesViewActive()) await renderGlobalMessages();
    else showUnreadCount(messengerRuntime.countUnread(await messengerRuntime.loadConversations()));
  }, 200);
}

function isHomeVisible() {
  return !document.getElementById('home').classList.contains('hidden');
}

function getDashboardNewsTypeMeta(post) {
  if (post?.isAuto && post?.autoKind === 'project-created') return { label: 'Projet', icon: 'folder' };
  if (post?.isAuto && post?.autoKind === 'task-created') return { label: 'Tâche', icon: 'assignment_add' };
  if ((post?.mentions || []).length > 0) return { label: 'Mention', icon: 'alternate_email' };
  if ((post?.refs || []).length > 0) return { label: 'Référence', icon: 'link' };
  return { label: 'Information', icon: 'campaign' };
}

function isAutoGlobalFeedPost(post) {
  return Boolean(post?.isAuto || post?.sourceEventId);
}

function isManualUserWrittenGlobalFeedPost(post) {
  if (!post || post.deletedAt) return false;
  if (isAutoGlobalFeedPost(post)) return false;
  const content = stripMentionMarkupForDashboard(getProjectDescriptionPlainText(post.content || ''));
  const title = String(post.title || '').trim();
  return content.length > 0 || title.length > 0;
}

function getDashboardMajorNewsItems(posts, limit = 4) {
  const source = Array.isArray(posts) ? posts : [];
  return source
    .filter((post) => post && !post.deletedAt)
    .filter((post) => {
      const content = String(post.content || '').trim();
      return Boolean(post.isAuto)
        || (Array.isArray(post.mentions) && post.mentions.length > 0)
        || (Array.isArray(post.refs) && post.refs.length > 0)
        || content.length >= 45;
    })
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
    .slice(0, Math.max(1, limit));
}

function stripMentionMarkupForDashboard(value) {
  const text = String(value || '');
  return text
    .replace(/@\[(.*?)\]/g, (_, name) => String(name || '').trim())
    .replace(/@([a-z0-9][a-z0-9._-]{1,63})/gi, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function countLikelyMojibakeMarkers(value) {
  const text = String(value || '');
  const matches = text.match(/Ã.|Â.|â./g);
  return Array.isArray(matches) ? matches.length : 0;
}

function repairLikelyMojibakeText(value) {
  const raw = String(value || '');
  if (!raw) return '';
  if (countLikelyMojibakeMarkers(raw) === 0) return raw;
  try {
    const bytes = new Uint8Array(raw.length);
    for (let index = 0; index < raw.length; index += 1) {
      bytes[index] = raw.charCodeAt(index) & 0xff;
    }
    const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    if (!decoded || decoded.includes('\uFFFD')) return raw;
    const rawNoise = countLikelyMojibakeMarkers(raw);
    const fixedNoise = countLikelyMojibakeMarkers(decoded);
    return fixedNoise < rawNoise ? decoded : raw;
  } catch (_) {
    return raw;
  }
}

function shouldRenderDashboardHeroFullContent(plainText, htmlContent, hasImage = false) {
  const plain = String(plainText || '').trim();
  const html = String(htmlContent || '').trim();
  if (!plain) return false;
  const lineCount = plain.split(/\r?\n/).filter((line) => String(line || '').trim()).length;
  const plainLength = plain.length;
  const htmlLength = html.length;
  const baseMaxChars = 520;
  // Seuil court: on affiche tout le contenu riche de la Une sans troncature.
  // Si une image est présente, on reste un peu plus strict pour éviter une carte trop lourde.
  const maxPlain = hasImage ? Math.max(80, Math.round(baseMaxChars * 0.5)) : baseMaxChars;
  const maxLines = hasImage ? 7 : 12;
  const maxHtml = hasImage ? 2200 : 4200;
  return plainLength <= maxPlain && lineCount <= maxLines && htmlLength <= maxHtml;
}

function extractFirstImageSrcFromHtml(html) {
  if (!html) return null;
  try {
    const div = coreUtils.parseHtmlInert(html);
    const img = div.querySelector('img');
    return img ? img.src : null;
  } catch (e) {
    return null;
  }
}

function buildDashboardHeroBannerHtml(sourceHtml, preferredTitle = '', fallbackText = '') {
  const preferred = String(preferredTitle || '').trim();
  if (preferred) {
    return `<div class="dashboard-news-hero-rich-stack"><h2>${escapeHtml(preferred)}</h2></div>`;
  }
  const fallback = `<p>${escapeHtml(String(fallbackText || '').trim() || 'Mise à jour')}</p>`;
  try {
    const root = coreUtils.parseHtmlInert(sourceHtml || '');
    root.querySelectorAll('img,video,iframe,table,pre,code,.feed-digest-block,.feed-attachment-chip').forEach((el) => el.remove());
    const allowedInline = new Set(['strong', 'b', 'em', 'i', 'u', 's', 'span', 'br', 'a']);
    const firstHeading = root.querySelector('h1, h2, h3');
    if (!firstHeading) return fallback;

    const clone = coreUtils.parseHtmlInert(firstHeading.innerHTML || '');
    clone.querySelectorAll('*').forEach((el) => {
      const tag = String(el.tagName || '').toLowerCase();
      if (!allowedInline.has(tag)) {
        el.replaceWith(document.createTextNode(String(el.textContent || '')));
        return;
      }
      if (tag === 'a') {
        const href = String(el.getAttribute('href') || '').trim();
        if (!/^https?:\/\//i.test(href) && !/^mailto:/i.test(href) && href !== '#') {
          el.removeAttribute('href');
        } else {
          el.setAttribute('target', '_blank');
          el.setAttribute('rel', 'noopener noreferrer');
        }
      }
      Array.from(el.attributes || []).forEach((attr) => {
        if (attr.name !== 'href' && attr.name !== 'target' && attr.name !== 'rel') {
          el.removeAttribute(attr.name);
        }
      });
    });
    const cleanHtml = String(clone.innerHTML || '').trim();
    if (!cleanHtml) return fallback;
    const tag = String(firstHeading.tagName || 'h2').toLowerCase();
    return `<div class="dashboard-news-hero-rich-stack"><${tag}>${cleanHtml}</${tag}></div>`;
  } catch (_) {
    return fallback;
  }
}

function buildDashboardSubtitleHtml(sourceHtml, fallbackText = '') {
  const fallbackLines = String(fallbackText || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const fallback = fallbackLines.length
    ? `<p>${fallbackLines.map((line) => escapeHtml(line)).join('<br>')}</p>`
    : '';
  try {
    const root = coreUtils.parseHtmlInert(sourceHtml || '');
    root.querySelectorAll('img,video,iframe,table,pre,code,.feed-digest-block,.feed-attachment-chip').forEach((el) => el.remove());
    const firstHeading = root.querySelector('h1, h2, h3');
    if (firstHeading) firstHeading.remove();
    const allowedInline = new Set(['strong', 'b', 'em', 'i', 'u', 's', 'span', 'br', 'a']);
    const blockSelector = 'p, blockquote, ul, ol, li';
    const blocks = Array.from(root.querySelectorAll(blockSelector));
    const picked = [];
    let budget = 0;
    const maxBlocks = 6;
    const maxChars = 1500;
    for (let i = 0; i < blocks.length; i += 1) {
      if (picked.length >= maxBlocks || budget >= maxChars) break;
      const block = blocks[i];
      const text = String(block.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text) continue;
      const clone = coreUtils.parseHtmlInert(block.innerHTML || '');
      clone.querySelectorAll('*').forEach((el) => {
        const tag = String(el.tagName || '').toLowerCase();
        if (!allowedInline.has(tag)) {
          el.replaceWith(document.createTextNode(String(el.textContent || '')));
          return;
        }
        if (tag === 'a') {
          const href = String(el.getAttribute('href') || '').trim();
          if (!/^https?:\/\//i.test(href) && !/^mailto:/i.test(href) && href !== '#') {
            el.removeAttribute('href');
          } else {
            el.setAttribute('target', '_blank');
            el.setAttribute('rel', 'noopener noreferrer');
          }
        }
        Array.from(el.attributes || []).forEach((attr) => {
          if (attr.name !== 'href' && attr.name !== 'target' && attr.name !== 'rel') {
            el.removeAttribute(attr.name);
          }
        });
      });
      const cleanHtml = String(clone.innerHTML || '').trim();
      if (!cleanHtml) continue;
      const tag = String(block.tagName || 'p').toLowerCase();
      picked.push(`<${tag}>${cleanHtml}</${tag}>`);
      budget += text.length;
    }
    if (!picked.length) return fallback;
    return `<div class="dashboard-news-sub-rich-stack">${picked.join('')}</div>`;
  } catch (_) {
    return fallback;
  }
}

const FEED_SUMMARY_MAX_WORDS = 300;

function computeGlobalFeedPostAutoSummary(post) {
  const text = getProjectDescriptionPlainText(post?.content || '').replace(/\s+/g, ' ').trim();
  const words = text.split(' ');
  return words.length <= FEED_SUMMARY_MAX_WORDS ? text : `${words.slice(0, FEED_SUMMARY_MAX_WORDS).join(' ')}...`;
}

async function renderDashboardNews(visiblePosts = null) {
  const panel = document.getElementById('dashboard-news');
  const list = document.getElementById('dashboard-news-list');
  if (!panel || !list) return;

  const posts = await (visiblePosts || nexusApi.posts.list());
  const majorItems = getDashboardMajorNewsItems(posts, 8);
  const latestManualPost = (Array.isArray(posts) ? posts : [])
    .filter((post) => isManualUserWrittenGlobalFeedPost(post))
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))[0] || null;
  const showHero = Boolean(latestManualPost);
  const items = showHero
    ? [latestManualPost, ...majorItems.filter((post) => String(post?.postId || '') !== String(latestManualPost?.postId || ''))].slice(0, 4)
    : majorItems.filter((post) => isAutoGlobalFeedPost(post)).slice(0, 4);
  let mentionCatalog = globalFeedMentionCatalogCache;
  if (!mentionCatalog) {
    mentionCatalog = await buildGlobalMentionCatalog();
    globalFeedMentionCatalogCache = mentionCatalog;
  }
  if (!items.length) {
    panel.classList.add('hidden');
    return;
  }

  list.innerHTML = items.map((post, index) => {
    const isHero = showHero && index === 0;
    const postId = String(post.postId || '').trim();
    const rawRefs = Array.isArray(post.refs) ? post.refs : [];
    const calendarInfoRefTitle = (() => {
      const ref = rawRefs.find((item) => String(item?.type || '').trim() === 'calendar-info');
      if (!ref) return '';
      const label = repairLikelyMojibakeText(String(ref.label || '').trim());
      // Format attendu: "Titre info • période"; on conserve la partie titre.
      return String(label.split('•')[0] || '').trim();
    })();
    const directRefs = (() => {
      const seen = new Set();
      return rawRefs
        .filter((ref) => {
          const type = String(ref?.type || '').trim();
          return type === 'project' || type === 'task';
        })
        .map((ref) => {
          const type = String(ref?.type || '').trim();
          const id = String(ref?.id || '').trim();
          const label = String(ref?.label || '').trim() || (type === 'project' ? 'Projet' : 'Tâche');
          return { type, id, label };
        })
        .filter((ref) => ref.id)
        .filter((ref) => {
          const key = `${ref.type}:${ref.id}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .slice(0, 3);
    })();
    const richContentHtml = renderGlobalFeedContentHtml(post.content || '', mentionCatalog);
    const plainText = getProjectDescriptionPlainText(post.content || '');
    const content = stripMentionMarkupForDashboard(repairLikelyMojibakeText(plainText));
    let [headlineRaw, ...subtitleRaws] = content.split('\n');
    const headline = stripMentionMarkupForDashboard(repairLikelyMojibakeText(headlineRaw || '')) || 'Mise à jour';
    const normalizeDashboardNewsCardTitle = (value) => String(value || '')
      .replace(/^\s*(nouveau\s+projet\s+cr[ée]é\s*:\s*)/i, '')
      .replace(/^\s*(nouvelle\s+t[âa]che\s+cr[ée]ée\s*:\s*)/i, '')
      // Défensif: si "Projet:" est collé au titre, forcer le retour ligne attendu.
      .replace(/\s*Projet\s*:\s*/i, '\nProjet: ')
      .trim();
    const postTitle = normalizeDashboardNewsCardTitle(repairLikelyMojibakeText(String(post?.title || '').trim()));
    const cardTitle = postTitle
      || normalizeDashboardNewsCardTitle(calendarInfoRefTitle)
      || normalizeDashboardNewsCardTitle(headline)
      || 'Mise à jour';
    
    let subtitleSrc = subtitleRaws.join('\n').trim();
    if (!subtitleSrc) {
      subtitleSrc = (post.refs || []).map((ref) => ref?.label).filter(Boolean).slice(0, 2).join(' • ');
    }
    const summaryForDashboard = isFeedSummaryAutoEnabled()
      ? stripMentionMarkupForDashboard(computeGlobalFeedPostAutoSummary(post))
      : '';
    const subtitle = summaryForDashboard || stripMentionMarkupForDashboard(subtitleSrc);
    const subtitleHtml = buildDashboardSubtitleHtml(post.content || '', subtitle);
    const subtitleVisible = String(getProjectDescriptionPlainText(subtitleHtml) || '').trim();
    
    const imgSrc = extractFirstImageSrcFromHtml(post.content);
    const useFullHeroContent = isHero && shouldRenderDashboardHeroFullContent(plainText, richContentHtml, !!imgSrc);
    let imgHtml = '';
    if (imgSrc) {
      // Si limage est un base64 très long, il fonctionnera comme nimporte quelle URL
      imgHtml = `<img src="${escapeHtml(imgSrc)}" class="dashboard-news-image" alt="" loading="lazy">`;
    } else if (isHero && !useFullHeroContent) {
      // Visuel par défaut pour la Une quand il n'y a pas d'image
      const heroBannerHtml = buildDashboardHeroBannerHtml(post.content || '', postTitle, headline || 'Mise à jour');
      imgHtml = `
            <div class="dashboard-news-hero-default">
              <div class="dashboard-news-hero-title dashboard-news-hero-title-rich">${heroBannerHtml}</div>
            </div>
          `;
    }

    const typeMeta = getDashboardNewsTypeMeta(post);
    const ts = Number(post.createdAt || Date.now());
    const timeText = new Date(ts).toLocaleString('fr-FR', {
      day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'
    });
    
    const heroClass = isHero ? 'dashboard-news-item-hero' : '';
    const hasDefaultHero = isHero && !imgSrc && !useFullHeroContent;  // Visuel par défaut utilisé
    const refsHtml = directRefs.length > 0
      ? `<div class="dashboard-news-refs">${directRefs.map((ref) => `
              <button
                type="button"
                class="dashboard-news-ref-btn"
                data-dashboard-news-ref-type="${escapeHtml(ref.type)}"
                data-dashboard-news-ref-id="${escapeHtml(ref.id)}"
                title="Ouvrir ${escapeHtml(ref.label)}"
              >${escapeHtml(ref.label)}</button>
            `).join('')}</div>`
      : '';

    const clickableClass = postId ? ' dashboard-news-item-clickable' : '';
    const interactiveAttrs = postId
      ? ` role="button" tabindex="0" data-dashboard-news-post-id="${escapeHtml(postId)}" aria-label="Ouvrir cette information dans le fil"`
      : '';

    return `
          <article class="dashboard-news-item ${heroClass}${clickableClass}"${interactiveAttrs}>
            <div class="dashboard-news-item-top">
              <span class="dashboard-news-type">
                <span class="material-symbols-outlined">${escapeHtml(typeMeta.icon)}</span>
                ${escapeHtml(typeMeta.label)}
              </span>
            </div>
            ${imgHtml}
            <div class="dashboard-news-item-main">
              ${useFullHeroContent
            ? `<div class="dashboard-news-text">${escapeHtml(cardTitle)}</div>
                   <div class="dashboard-news-rich feed-item-body">${richContentHtml}</div>`
            : `${!hasDefaultHero ? `<div class="dashboard-news-text">${escapeHtml(cardTitle)}</div>` : ''}
                   ${subtitleVisible ? `<div class="dashboard-news-sub dashboard-news-sub-rich">${subtitleHtml}</div>` : ''}`
          }
              ${refsHtml}
            </div>
            <time class="dashboard-news-time">${escapeHtml(timeText)}</time>
          </article>
        `;
  }).join('');
  panel.classList.remove('hidden');
}

const PROJECT_PRIORITY_LABELS = {
  critique: 'Critique',
  haute: 'Haute',
  normale: 'Normale',
  basse: 'Basse'
};
function getProjectPriorityLabel(value) {
  return coreGetProjectPriorityLabel(value, PROJECT_PRIORITY_LABELS);
}

function getProjectDeadlineSortTimestamp(project = {}) {
  const normalized = normalizeTaskOrProjectDeadline(project, project?.deadlineAt || '');
  const dueKey = normalizeCalendarYmd(normalized.dueDate || normalized.date || '');
  if (!dueKey) return Number.POSITIVE_INFINITY;
  const dueDate = parseYmdLocalToDate(dueKey);
  return dueDate ? dueDate.getTime() : Number.POSITIVE_INFINITY;
}

// Projet épinglé en tête de l'accueil (personnel: store `appSettings`, inclus dans l'export JSON).
const HOME_PINNED_PROJECT_SETTING_KEY = 'homePinnedProject';
let homePinnedProjectId = '';

async function loadHomePinnedProjectId() {
  const row = await getDecrypted('appSettings', HOME_PINNED_PROJECT_SETTING_KEY, 'key');
  homePinnedProjectId = String(row?.projectId || '').trim();
  return homePinnedProjectId;
}

function orderProjectsWithPinnedFirst(projects, pinnedProjectId) {
  const list = Array.isArray(projects) ? projects : [];
  const index = pinnedProjectId ? list.findIndex((project) => project?.projectId === pinnedProjectId) : -1;
  if (index <= 0) return list;
  return [list[index], ...list.slice(0, index), ...list.slice(index + 1)];
}

function updateProjectPinHeaderButton(projectId) {
  const btn = document.getElementById('btn-pin-project');
  if (!btn) return;
  const isPinned = !!projectId && projectId === homePinnedProjectId;
  const label = isPinned ? "Désépingler de l'accueil" : "Épingler en tête de l'accueil";
  btn.setAttribute('aria-pressed', isPinned ? 'true' : 'false');
  btn.setAttribute('aria-label', label);
  btn.title = label;
}

async function toggleHomePinnedProject(projectId) {
  const id = String(projectId || '').trim();
  if (!id) return;
  await loadHomePinnedProjectId();
  const next = homePinnedProjectId === id ? '' : id;
  await putEncrypted('appSettings', { key: HOME_PINNED_PROJECT_SETTING_KEY, projectId: next, updatedAt: Date.now() }, 'key');
  homePinnedProjectId = next;
  showToast(next ? "Projet épinglé en tête de l'accueil" : "Projet désépinglé de l'accueil");
  if (currentProjectId) updateProjectPinHeaderButton(currentProjectId);
  if (isProjectsListViewActive()) await renderProjects();
}

async function renderProjects() {
  if (isHomeVisible() || !window.TaskMDACrypto.isUnlocked()) return; // l'accueil a son propre affichage : refreshHome()
  await listsRuntime.render('projects');
}
