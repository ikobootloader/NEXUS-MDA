/**
 * Accueil, « Actualités majeures » : ce qui reste à lire du Fil d'info, le plus important pour soi d'abord, avec la raison.
 * À raison égale, les informations internes, et celles qui portent une consigne, passent devant les externes.
 * Une actualité lue laisse sa place à la suivante. Elle revient quand sa date approche, ou quand elle est corrigée.
 */
(function (global) {
  'use strict';

  const { countOf, icon, daysBetween } = global.TaskMDAProjectScreen;
  const { describeMoment, describeSource } = global.TaskMDAFeed;
  const { importanceBadge } = global.TaskMDACoreUtils;
  const DAY = 86400000;
  const MAX_AGE = 30; // jours ; au-delà, une information non lue n'est plus une actualité
  const KEEP_SEEN = 60; // jours ; plus longtemps que la plus longue attente ci-dessus
  const NEXT = 3;
  const RULE_NOTICE = 7; // jours avant l'entrée en vigueur
  const LINK_ICONS = { project: 'folder', task: 'task_alt', 'calendar-info': 'event', evolution: 'published_with_changes', proposal: 'how_to_vote' };

  /**
   * `opts` : `loadPosts()`, `describe(posts)` ; `loadDates(refs)`, dates des évolutions et événements liés ; `loadMine()`, mes tâches et projets ;
   * `readSeen()`, `saveSeen(seen)`, moment de lecture par information ; `openPost(id)`, `openReference(type, id)`, `offerUndo(message, result, refresh)`.
   */
  function createModule(opts) {
    const { escapeHtml } = opts;
    const root = () => document.getElementById('dashboard-news');
    const jump = () => document.getElementById('home-news-jump');
    let turn = 0;
    let unread = [];
    let showsAll = false;
    let writes = Promise.resolve();

    // --- Choix ---------------------------------------------------------------------------------------------------------

    const inDays = (days) => (days === 0 ? 'aujourd’hui' : days === 1 ? 'demain' : `dans ${days} jours`);
    const daysTo = (ymd) => daysBetween(new Date(), new Date(`${ymd}T00:00`));

    /** Date liée : `isOver`, l'événement est passé ; `label` et `since`, il est temps d'en reparler, depuis tel moment. */
    function readDate({ type, start, end, isDue }) {
      const days = daysTo(start);
      const since = (before) => new Date(`${start}T00:00`).getTime() - before * DAY;
      if (type === 'evolution') return days >= 0 && days <= RULE_NOTICE ? { label: `${isDue ? 'À rendre' : 'En vigueur'} ${inDays(days)}`, since: since(days ? RULE_NOTICE : 0) } : null;
      if (daysTo(end) < 0) return { isOver: true };
      return days <= 1 ? { label: `C’est ${inDays(Math.max(days, 0))}`, since: since(1) } : null;
    }

    /** Pourquoi cette information est à lire, ou rien ; `rank` : le plus grand passe devant. */
    function findReason(item, seenAt, dates, mine) {
      const linked = item.links.map(({ id }) => dates.get(id)).filter(Boolean).map(readDate).filter(Boolean);
      const date = linked.find(({ label }) => label);
      if (date && seenAt < date.since) return { rank: 4, label: date.label, symbol: 'event_upcoming', tone: 'date' };
      if (seenAt) return Number(item.record.editedAt) > seenAt ? { rank: 2, label: 'Corrigée depuis votre lecture', symbol: 'edit' } : null;
      if (Date.now() - item.at > MAX_AGE * DAY || linked.some(({ isOver }) => isOver)) return null;
      if (item.isForMe) return { rank: 3, label: 'Vous mentionne', symbol: 'alternate_email' };
      if (item.isForMyUnits) return { rank: 3, label: 'Pour votre unité', symbol: 'groups' };
      const own = item.links.find(({ type, id }) => mine.has(`${type}:${id}`));
      if (own) return { rank: 2, label: own.type === 'task' ? 'Votre tâche' : 'Votre projet', symbol: LINK_ICONS[own.type] };
      return { rank: 0, label: 'Nouvelle', symbol: 'campaign' };
    }

    async function load() {
      const posts = (await opts.loadPosts()).filter(({ deletedAt }) => !deletedAt).sort((a, b) => b.createdAt - a.createdAt);
      const isDated = ({ refs }) => (refs || []).some(({ type }) => type === 'evolution' || type === 'calendar-info');
      const recent = posts.filter((post, index) => index < 3 || Date.now() - post.createdAt <= MAX_AGE * DAY || isDated(post));
      const items = await opts.describe(recent);
      const links = items.flatMap((item) => item.links);
      const [seen, dates, mine] = await Promise.all([opts.readSeen(), opts.loadDates(links), links.length ? opts.loadMine() : new Set()]);
      items.forEach((item) => { item.reason = findReason(item, seen[item.id] || 0, dates, mine); });
      return items;
    }

    // --- Affichage -----------------------------------------------------------------------------------------------------

    const nameOf = ({ title, text }) => title || (text.length > 70 ? `${text.slice(0, 70)}…` : text) || 'Information';
    const renderReason = ({ reason }) => `<span class="news-reason${reason.tone ? ` is-${reason.tone}` : ''}">${icon(reason.symbol)}${escapeHtml(reason.label)}</span>`;
    const renderOrigin = ({ author, at, source }) => `<span class="home-row-text">${escapeHtml(`${source ? `${describeSource(source)} · ` : ''}${describeMoment(at)}, ${author}`)}</span>`;

    /** Texte sans son image ni ses lignes faites d'un seul lien, présentés à part. */
    function splitContent({ html }) {
      const content = opts.parseHtml(html);
      const image = content.querySelector('img')?.getAttribute('src') || '';
      content.querySelectorAll('img').forEach((node) => node.remove());
      const sites = [...content.querySelectorAll('p > a[href^="https://"]:only-child, p > a[href^="http://"]:only-child')].filter((link) => link.parentElement.textContent.trim() === link.textContent.trim());
      const links = sites.map((link) => [link.href, link.textContent.trim()]);
      sites.forEach((link) => link.parentElement.remove());
      return { image, links, html: content.textContent.trim() ? content.innerHTML : '' };
    }

    function renderLead(item) {
      const id = escapeHtml(item.id);
      const { image, links, html } = splitContent(item);
      const chips = links.map(([url, label]) => `<a class="feed-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" data-news-site>${icon('open_in_new')}${escapeHtml(label)}</a>`)
        .concat(item.links.map((ref) => `<button type="button" class="feed-link" data-news-ref="${escapeHtml(JSON.stringify([ref.type, ref.id]))}">${icon(LINK_ICONS[ref.type])}${escapeHtml(ref.label || 'Ouvrir')}</button>`)).join('');
      return `<article class="news-lead" id="news-${id}" data-news="${id}"><span class="news-tags">${renderReason(item)}${importanceBadge(item.importance)}</span>
        <h3><button type="button" class="news-title" data-news-open>${escapeHtml(nameOf(item))}</button></h3>
        ${image ? `<img class="news-image" src="${escapeHtml(image)}" alt="" loading="lazy">` : ''}
        ${html && item.title ? `<div class="feed-item-body markdown-content${opts.isShort() ? ' is-short' : ''}">${html}</div>` : ''}
        ${chips ? `<div class="feed-links">${chips}</div>` : ''}
        <div class="news-foot">${renderOrigin(item)}<button type="button" class="project-chip" data-news-seen>${icon('check')}Marquer comme lue</button></div></article>`;
    }

    function renderRow(item) {
      const id = escapeHtml(item.id);
      const name = escapeHtml(nameOf(item));
      return `<li id="news-${id}" data-news="${id}"><button type="button" class="home-row" data-news-open><span>${item.reason?.rank ? renderReason(item) : ''}<span class="news-line"><span class="home-row-title">${name}</span>${importanceBadge(item.importance)}</span>${renderOrigin(item)}</span></button>
        ${item.reason ? `<button type="button" class="project-icon-btn" data-news-seen aria-label="Marquer comme lue : ${name}" title="Marquer comme lue">${icon('check')}</button>` : ''}</li>`;
    }

    function renderBoard(items) {
      if (!unread.length) return `<p class="news-calm">${icon('check_circle')}Vous avez tout lu. Les dernières :</p><ul class="news-next">${items.slice(0, 3).map(renderRow).join('')}</ul>`;
      const [lead, ...others] = unread;
      const next = showsAll ? others : others.slice(0, NEXT);
      const hidden = others.length - next.length;
      return `<div class="news-board">${renderLead(lead)}${next.length ? `<div><ul class="news-next">${next.map(renderRow).join('')}</ul>${hidden
        ? `<button type="button" class="home-link" data-news-more>${hidden > 1 ? `Voir les ${hidden} autres` : 'Voir la dernière'}</button>` : ''}</div>` : ''}</div>`;
    }

    async function render() {
      turn += 1;
      const mine = turn;
      const items = await load();
      if (mine !== turn) return; // un affichage plus récent est en cours
      unread = items.filter(({ reason }) => reason).sort((a, b) => b.reason.rank - a.reason.rank || a.isBackground - b.isBackground || b.at - a.at);
      root().classList.toggle('hidden', !items.length);
      root().querySelector('[data-news-all]').classList.toggle('hidden', unread.length < 2);
      jump().classList.toggle('hidden', !unread.length);
      jump().textContent = `${countOf(unread.length, 'actualité')} à lire`;
      global.TaskMDAUI.patchHtml(document.getElementById('dashboard-news-list'), items.length ? renderBoard(items) : '');
    }

    // --- Lecture -------------------------------------------------------------------------------------------------------

    /** Enregistre des moments de lecture, l'un après l'autre ; 0 : pas lue. Rend les valeurs d'avant. */
    function writeSeen(changes) {
      const writing = writes.then(async () => {
        const seen = await opts.readSeen();
        const before = Object.fromEntries(Object.keys(changes).map((id) => [id, seen[id] || 0]));
        const limit = Date.now() - KEEP_SEEN * DAY;
        await opts.saveSeen(Object.fromEntries(Object.entries({ ...seen, ...changes }).filter(([, time]) => time > limit)));
        return before;
      });
      writes = writing.catch(() => {});
      return writing;
    }

    async function markSeen(ids) {
      const now = Date.now();
      const before = await writeSeen(Object.fromEntries(ids.map((id) => [id, now])));
      if (opts.isVisible()) await render();
      return { ok: true, undo: async () => { await writeSeen(before); return { ok: true }; } };
    }

    async function dismiss(ids) {
      const result = await markSeen(ids);
      opts.offerUndo(ids.length > 1 ? `${countOf(ids.length, 'actualité')} lues` : 'Actualité lue', result, render);
      root().querySelector('[data-news-seen], [data-news-open]')?.focus({ preventScroll: true });
    }

    function onClick({ target }) {
      const button = target.closest('button, a');
      if (!button) return;
      const { dataset } = button;
      const id = button.closest('[data-news]')?.dataset.news;
      if ('newsOpen' in dataset) void opts.openPost(id);
      else if ('newsSeen' in dataset) void dismiss([id]);
      else if ('newsSite' in dataset) void markSeen([id]);
      else if ('newsAll' in dataset) void dismiss(unread.map((item) => item.id));
      else if ('newsRef' in dataset) void opts.openReference(...JSON.parse(dataset.newsRef));
      else if ('newsMore' in dataset) {
        showsAll = true;
        void render();
      }
    }

    function bindDom() {
      root().addEventListener('click', onClick);
      jump().addEventListener('click', () => {
        root().scrollIntoView({ block: 'start', behavior: 'smooth' });
        root().querySelector('.news-title')?.focus({ preventScroll: true });
      });
    }

    return { render, markSeen, bindDom };
  }

  global.TaskMDANews = { createModule };
}(window));
