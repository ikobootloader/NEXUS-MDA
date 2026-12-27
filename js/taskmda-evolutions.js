/**
 * Évolutions métier : ce qu'un texte, la CNSA ou un éditeur change dans le travail, et si le logiciel suit. Ce sont deux présentations
 * d'État du SI (`taskmda-si.js`) : « Évolutions métier » et, pour les personnes qui peuvent modifier, « À trier ».
 * Un seul magasin, `workflowEvolutions` ; `kind` : evolution, news (à trier), dismissed (sans effet) ou source (dernière visite d'un site).
 */
(function (global) {
  'use strict';

  const { countOf, icon } = global.TaskMDAProjectScreen;
  const STORE = 'workflowEvolutions';
  const NEWS_PREFIX = 'evolution-cnsa-';
  const ORIGINS = [['text', 'Texte réglementaire', 'gavel'], ['cnsa', 'CNSA', 'menu_book'], ['vendor', 'Choix de l’éditeur', 'code']];
  const DATE_KINDS = [['day', 'Jour où la règle s’applique'], ['month', 'Connue au mois près'], ['year', 'Connue à l’année près'], ['due', 'Date limite pour rendre quelque chose']];
  const GROUPS = [['waiting', 'En vigueur, pas encore dans le logiciel'], ['unknown', 'Dans le logiciel, sans texte connu'], ['coming', 'À venir'], ['done', 'En place']];
  const NEWS_PAGE = 'https://www.cnsa.fr/flux-json/article';
  const ABOUT_MDPH = /\b(?:MDPH|MDA|CDAPH)\b|maisons? départementales?/i;
  const SOURCES = [
    ['news', 'Actualités de la CNSA', 'https://www.cnsa.fr/actualites', 'À relever par copier-coller, depuis « À trier ».'],
    ['repository', 'Référentiels du SI commun MDPH', 'https://www.cnsa.fr/grands-chantiers/programme-si-commun-mdph/les-referentiels-du-systeme-dinformation-commun', 'La page ne signale pas ses changements : notez la version que vous y avez lue.', 'Dernière version lue'],
    ['journal', 'Journal officiel', 'https://www.legifrance.gouv.fr', 'Légifrance peut envoyer le sommaire par e-mail.']
  ];
  const REMINDER = 'Relever les nouveautés de la CNSA et du Journal officiel';
  const SAFE_URL = /^https?:\/\/[^\s"'<>]+$/i;

  const listOf = (value) => (Array.isArray(value) ? value : []);
  const originOf = ({ origin }) => ORIGINS.find(([key]) => key === origin) || ORIGINS[0];
  const daysBetween = (from, to) => Math.round((new Date(`${to}T12:00`) - new Date(`${from}T12:00`)) / 864e5);
  const describeLength = (days) => (days >= 60 ? `${Math.floor(days / 30.4)} mois` : countOf(days, 'jour'));

  /** Texte simple d'un morceau de HTML ; rien n'y est exécuté ni chargé. */
  const readText = (html) => new DOMParser().parseFromString(String(html || ''), 'text/html').body.textContent.replace(/\s+/g, ' ').trim();

  /**
   * Contenu copié depuis la page de données de la CNSA : actualités lues, et celles qui citent les MDPH ; `null` si c'est un autre texte.
   * Seules les adresses de cnsa.fr sont gardées.
   */
  function readNews(pasted, toYmd) {
    let list;
    try {
      list = JSON.parse(pasted.slice(pasted.indexOf('['), pasted.lastIndexOf(']') + 1));
    } catch {
      return null;
    }
    if (!Array.isArray(list) || !list.length || !list.every((item) => item?.title && item.link && item.guid)) return null;
    const news = list.map(({ title, description, link, guid, published_at: publishedAt }) => ({
      id: `${NEWS_PREFIX}${String(guid).replace(/[^\w-]/g, '').slice(0, 64)}`, title: readText(title), now: readText(description), link: String(link),
      publishedOn: Number.isNaN(Date.parse(publishedAt)) ? '' : toYmd(new Date(publishedAt))
    })).filter((item) => /^https:\/\/www\.cnsa\.fr\//.test(item.link) && SAFE_URL.test(item.link) && ABOUT_MDPH.test(`${item.title} ${item.now}`));
    return { count: list.length, news };
  }

  /**
   * `opts` : celles d'État du SI, et
   * - `getRows()` : logiciels et leurs versions ; `envOf`, `envLabel` ; `loadIfNeeded(find)`, `offer(message, saving)`, `refresh()` ;
   * - `postsApi` : `NexusAPI.posts` ; `openProcedure(id)`.
   */
  function createModule(opts) {
    const { api, sheet, escapeHtml, envOf } = opts;
    let tools = null;
    let section = null; // celle d'État du SI
    let evolutions = [];
    let news = [];
    let shown = []; // évolutions affichées, pour l'export
    let isEditing = false; // la fiche ouverte montre ses champs
    let dialog = null;

    const today = () => opts.toYmd(new Date());
    const canEdit = () => api.canEdit();
    const formatDay = (ymd) => opts.parseYmd(ymd).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }).replace(/^1 /, '1er ');
    const find = (id) => evolutions.find((item) => item.id === id);
    const listSoftware = () => opts.getRows().filter(({ record }) => record);
    const listProcedures = () => [...api.list('workflowProcedures')].sort((a, b) => tools.byName(a.title, b.title));

    // --- La règle, le logiciel, l'écart ---------------------------------------------------------------------------------

    /** Une version choisie en recette compte dès que le même numéro est en production. */
    function describe(record) {
      const software = listSoftware().find((row) => row.record.id === record.softwareId) || null;
      const version = software?.versions.find(({ softwareId }) => softwareId === record.versionId) || null;
      const live = version && software.versions.filter((entry) => envOf(entry) === 'production' && entry.version === version.version).sort((a, b) => a.date.localeCompare(b.date))[0];
      const isCovered = Boolean(live) && live.date <= today();
      const isDue = record.dateKind === 'due';
      const isStarted = Boolean(record.ruleDate) && record.ruleDate <= today();
      const isWaiting = Boolean(software) && isStarted && !isCovered && !isDue;
      const group = isWaiting ? 'waiting' : isStarted ? 'done' : !record.ruleDate && isCovered ? 'unknown' : 'coming';
      return { ...record, concerns: listOf(record.concerns), procedureIds: listOf(record.procedureIds), reviewedIds: listOf(record.reviewedIds), software, version, live, isCovered, isDue, isStarted, isWaiting, group };
    }

    function describeRule({ ruleDate, dateKind, isStarted, isDue, origin, group }) {
      if (!ruleDate) return group === 'unknown' || origin === 'vendor' ? ['Aucun texte connu', 'référence à demander', 'missing'] : ['À venir', 'date non connue'];
      if (isDue) return isStarted ? ['Échéance passée', `le ${formatDay(ruleDate)}`] : ['À rendre', `avant le ${formatDay(ruleDate)}`];
      const date = opts.parseYmd(ruleDate);
      const when = dateKind === 'year' ? `en ${date.getFullYear()}` : dateKind === 'month' ? `en ${date.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}` : `${isStarted ? 'depuis le' : 'le'} ${formatDay(ruleDate)}`;
      return [!isStarted ? 'À venir' : origin === 'cnsa' ? 'Publiée' : 'En vigueur', when];
    }

    function describeSoftware({ software, version, live, isCovered, isWaiting, instruction }) {
      if (!software) return ['Aucun logiciel concerné', ''];
      const tone = isWaiting ? 'missing' : isCovered ? 'good' : '';
      if (!version) return isWaiting ? ['Pas encore', instruction ? 'suivre la consigne' : 'aucune consigne', tone] : [software.name, 'version pas encore connue'];
      const name = `${software.name} ${version.version}`;
      if (!live) return [name, `en ${opts.envLabel(envOf(version)).toLowerCase()}`, tone];
      return [name, !live.date ? 'en place' : `${isCovered ? 'depuis le' : 'prévue le'} ${formatDay(live.date)}`, tone];
    }

    function describeGap({ ruleDate, live, isWaiting, isDue, isStarted }) {
      if (isWaiting) return describeLength(daysBetween(ruleDate, today()));
      if (isDue) return isStarted ? '' : `dans ${describeLength(daysBetween(today(), ruleDate))}`;
      if (!ruleDate || !live?.date) return '';
      return live.date <= ruleDate ? 'à temps' : describeLength(daysBetween(ruleDate, live.date));
    }

    function renderEnds(item) {
      const end = ([title, details, tone]) => `<div class="evolution-end${tone ? ` is-${tone}` : ''}"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(details)}</span></div>`;
      const gap = describeGap(item);
      return `${end(describeRule(item))}<div class="evolution-gap${item.isWaiting ? ' is-open' : ''}">${gap ? `<span>${gap}</span>` : ''}</div>${end(describeSoftware(item))}`;
    }

    const describeConcerns = ({ concerns }) => concerns.join(', ') || 'Personne n’est précisé';
    const renderDetails = (item) => `<p class="list-details"><span>${icon(originOf(item)[2])} ${originOf(item)[1]}</span><span>${icon('groups')} ${escapeHtml(describeConcerns(item))}</span></p>`;
    const groupItems = (items) => GROUPS.map(([key, title]) => [title, items.filter(({ group }) => group === key), key]).filter(([, list]) => list.length);

    // --- Enregistrement ---------------------------------------------------------------------------------------------------

    const sign = (values) => ({ ...values, updatedBy: opts.getMyId() });
    const change = (id, changes) => api.run((tx) => tx.put(STORE, sign({ ...tx.get(STORE, id), ...changes })));

    /** Plusieurs gestes enregistrés ensemble s'annulent ensemble. */
    const undoAll = (results) => async () => {
      let last = { ok: true };
      for (const { undo } of results) last = await undo();
      return last;
    };

    const publish = ({ id, title, now, instruction }) => opts.postsApi.create({
      title, content: `<p>${escapeHtml(now)}</p>${instruction ? `<p><strong>Consigne :</strong> ${escapeHtml(instruction)}</p>` : ''}`, refs: [{ type: 'evolution', id, label: 'Voir ce qui change' }]
    });

    async function create({ newsId, announce, ...values }) {
      const id = newsId || `evolution-${opts.uuid()}`;
      const record = { ...values, id, kind: 'evolution', createdAt: Date.now(), createdBy: opts.getMyId() };
      const result = await api.run((tx) => tx.put(STORE, sign(record)));
      const post = result.ok && announce ? await publish(record) : null;
      await opts.refresh();
      return post?.ok ? { ...result, id, undo: undoAll([post, result]) } : { ...result, id };
    }

    async function remove({ id }) {
      if (sheet.getShown()?.id === id) await sheet.close();
      // L'actualité d'origine reste connue, pour que le relevé suivant ne la ramène pas.
      return opts.offer('Évolution supprimée', id.startsWith(NEWS_PREFIX) ? change(id, { kind: 'dismissed' }) : api.run((tx) => tx.remove(STORE, id)));
    }

    // --- Export PDF ---------------------------------------------------------------------------------------------------------

    const PRINT_STYLE = 'thead{display:table-header-group}tr{break-inside:avoid}h2{margin:18px 0 6px;font-size:15px;break-after:avoid}p{margin:0}table{table-layout:fixed}td{overflow-wrap:anywhere}th{background:#f1f5f9}small{color:#64748b}.missing{background:#fff1e3}';
    const printCell = ([title, details, tone], label = '') => `<td${tone === 'missing' ? ' class="missing"' : ''}>${label ? `<small>${label}</small><br>` : ''}<strong>${escapeHtml(title)}</strong><br>${escapeHtml(details)}</td>`;

    function printList() {
      const line = (item) => `<tr><td><strong>${escapeHtml(item.title)}</strong><p>${escapeHtml(item.now)}</p><small>${escapeHtml(item.source || '')}</small></td><td>${escapeHtml(item.concerns.join(', ')) || '—'}</td>${printCell(describeRule(item))}${printCell(describeSoftware(item))}<td>${escapeHtml(item.instruction || '') || '—'}</td></tr>`;
      opts.print({
        title: 'Évolutions métier', isLandscape: true, style: PRINT_STYLE,
        body: `<p>${countOf(shown.length, 'évolution')}${shown.length < evolutions.length ? ` sur ${evolutions.length}, selon les filtres choisis` : ''}</p>${groupItems(shown).map(([title, list]) => `<h2>${title}</h2><table><thead><tr><th style="width:38%">Ce qui change</th><th>Qui est concerné</th><th>Règle</th><th>Logiciel</th><th style="width:22%">Consigne</th></tr></thead><tbody>${list.map(line).join('')}</tbody></table>`).join('')}`
      });
    }

    function printOne(item) {
      const part = (title, text) => (text ? `<h2>${title}</h2><p class="text">${escapeHtml(text)}</p>` : '');
      const procedures = listProcedures().filter(({ id }) => item.procedureIds.includes(id));
      opts.print({
        title: item.title,
        style: `${PRINT_STYLE}body{font-size:14px}h2{font-size:16px}.who{margin-bottom:14px}.text{white-space:pre-line}ul{margin:0;padding-left:18px}`,
        body: `<p class="who"><strong>${escapeHtml(describeConcerns(item))}</strong><br>${originOf(item)[1]}</p><table><tbody><tr>${printCell(describeRule(item), 'La règle')}${printCell(describeSoftware(item), 'Le logiciel')}</tr></tbody></table>
          ${part('Avant', item.before)}${part(item.before ? 'Maintenant' : 'Ce qui change', item.now)}${part('Consigne', item.instruction)}
          ${procedures.length ? `<h2>Procédures à réviser</h2><ul>${procedures.map(({ id, title }) => `<li>${escapeHtml(title)}${item.reviewedIds.includes(id) ? ' (révisée)' : ''}</li>`).join('')}</ul>` : ''}
          ${item.source || item.link ? `<h2>Source</h2><p>${escapeHtml(item.source || '')}</p><p><small>${escapeHtml(item.link || '')}</small></p>` : ''}`
      });
    }

    // --- Présentations ------------------------------------------------------------------------------------------------------

    const openSources = () => sheet.open('evolution-sources', 'all');
    const firstSentence = (text) => String(text || '').split(/(?<=[.!?])\s/)[0];

    function renderRow(item) {
      const [id, title] = [escapeHtml(item.id), escapeHtml(item.title)];
      return `<article class="evolution-row" data-item="${id}"><div class="project-task-main"><button type="button" class="project-task-title" data-act="open" data-focus="open:${id}" data-action-utility="excluded">${title}</button>
        <p class="evolution-change">${escapeHtml(firstSentence(item.now))}</p>${renderDetails(item)}</div>${renderEnds(item)}</article>`;
    }

    function renderEvolutions(items) {
      shown = items;
      const titles = '<div class="evolution-row is-titles"><span>Ce qui change</span><span>Règle</span><span></span><span>Logiciel</span></div>';
      return `<div class="project-tools"><div class="project-tools-end">${tools.textButton('Exporter en PDF', 'data-act="evolutions-pdf" data-focus="evolutions-pdf"')}</div></div>${groupItems(items).map(([title, list, key]) => {
        const { html, more } = tools.renderLimited(section, list, key, 30, renderRow);
        return `<section class="panel home-block evolution-group"><div class="home-block-head"><h2>${title}</h2><span class="task-sheet-empty">${list.length}</span></div>${titles}${html}${more}</section>`;
      }).join('')}`;
    }

    function renderNews(items) {
      const card = ({ id, title, now, publishedOn, link }) => `<li class="evolution-news" data-item="${escapeHtml(id)}"><div class="project-task-main"><p class="evolution-title">${escapeHtml(title)}</p><p>${escapeHtml(now)}</p>
        <p class="list-details"><span>CNSA${publishedOn ? `, ${formatDay(publishedOn)}` : ''}</span>${SAFE_URL.test(link) ? `<a class="home-link" href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">Lire sur cnsa.fr</a>` : ''}</p></div>
        <div class="project-tools"><button type="button" class="project-chip" data-act="convert" data-value="${escapeHtml(id)}" data-focus="convert:${escapeHtml(id)}" data-action-utility="excluded">En faire une évolution</button>${tools.textButton('Sans effet ici', `data-act="dismiss" data-value="${escapeHtml(id)}" data-focus="dismiss:${escapeHtml(id)}"`)}</div></li>`;
      return `<section class="panel home-block"><div class="home-block-head"><h2>Actualités de la CNSA</h2>${tools.textButton('Sources suivies', 'data-act="sources" data-focus="sources"')}</div>
        <p class="task-sheet-empty">${items.length ? 'Est-ce que cela change votre façon de travailler ? Si oui, faites-en une évolution.' : 'Rien à trier.'}</p>
        <button type="button" class="project-chip evolution-paste" data-act="paste" data-focus="paste" data-action-utility="excluded">${icon('content_paste')}<span>Relever les actualités</span></button>${items.length ? `<ul>${items.map(card).join('')}</ul>` : ''}</section>`;
    }

    /** La plus récente d'abord ; parmi celles à venir, la plus proche. */
    const compareDates = (a, b) => (a.group === 'coming' && b.group === 'coming' ? (a.ruleDate || '9999').localeCompare(b.ruleDate || '9999') : (b.ruleDate || '').localeCompare(a.ruleDate || ''));
    const showNews = (id) => news.find((item) => item.id === id);
    const startNew = () => sheet.compose('evolution');
    const filterBy = (label, key, list, read) => [key, label, list, (item, value) => read(item, value)];
    const listConcerns = (items) => [...new Set(items.flatMap(({ concerns }) => concerns))].sort(tools.byName);

    /** Ce qui distingue les deux présentations des autres d'État du SI. */
    const parts = {
      evolutions: {
        title: 'État du SI', word: 'évolution', suffix: 'e', create: 'Nouvelle évolution', search: 'Rechercher une évolution',
        sort: 'date',
        sorts: {
          date: ['Date de la règle', (a, b) => compareDates(a, b) || tools.byName(a.title, b.title)],
          name: ['Nom', (a, b) => tools.byName(a.title, b.title)]
        },
        showsSort: () => true,
        idOf: ({ id }) => id,
        nameOf: ({ title }) => title,
        texts: ({ title, before, now, instruction, source, concerns, software }) => [title, before, now, instruction, source, ...concerns, software?.name],
        quickFilters: () => [['waiting', `En attente du logiciel (${evolutions.filter(({ isWaiting }) => isWaiting).length})`, ({ isWaiting }) => isWaiting]],
        filters: () => [
          filterBy('Qui est concerné', 'concern', listConcerns(evolutions).map((name) => [name, name]), ({ concerns }, value) => concerns.includes(value)),
          filterBy('Origine', 'origin', ORIGINS, (item, value) => originOf(item)[0] === value)
        ],
        summarize: () => { const waiting = evolutions.filter(({ isWaiting }) => isWaiting).length; return `${countOf(evolutions.length, 'évolution')}${waiting ? `, dont ${waiting} en attente du logiciel` : ''}`; },
        emptyTitle: 'Ce qui change dans le travail',
        emptyText: 'Un décret, une exigence de la CNSA ou un choix de l’éditeur : dites ce qui change, pour qui, et si le logiciel suit.',
        emptyButton: 'Nouvelle évolution',
        drawsEmpty: () => false,
        isArchived: () => false,
        describeArchive: null,
        select: () => evolutions,
        render: (items) => renderEvolutions(items),
        open: ({ id }) => sheet.open('evolution', id),
        startNew,
        pageActions: () => [['picture_as_pdf', 'Exporter en PDF', printList], ...(canEdit() ? [['rss_feed', 'Sources suivies', openSources]] : []), null, ['help', 'Aide', opts.openHelp]]
      },
      triage: {
        title: 'Nouveautés', word: 'nouveauté', suffix: 'e', create: 'Nouvelle évolution', search: 'Rechercher une nouveauté',
        sort: 'date',
        sorts: { date: ['Date', (a, b) => (b.publishedOn || '').localeCompare(a.publishedOn || '') || tools.byName(a.title, b.title)] },
        showsSort: () => false,
        idOf: ({ id }) => id,
        nameOf: ({ title }) => title,
        texts: ({ title, now }) => [title, now],
        quickFilters: () => [],
        filters: () => [],
        summarize: (items) => `${countOf(items.length, 'nouveauté')} à trier`,
        emptyTitle: '', emptyText: '', emptyButton: '',
        drawsEmpty: () => true,
        // Une nouveauté sans effet est gardée, pour ne pas revenir au prochain relevé.
        isArchived: ({ kind }) => kind === 'dismissed',
        describeArchive: ({ publishedOn }) => `Sans effet ici${publishedOn ? `, publiée le ${formatDay(publishedOn)}` : ''}`,
        canRestore: canEdit,
        restore: ({ id }) => opts.offer('Nouveauté à trier de nouveau', change(id, { kind: 'news' })),
        canDelete: () => false,
        select: () => news,
        render: renderNews,
        open: ({ link }) => { if (SAFE_URL.test(link)) global.open(link, '_blank', 'noopener'); },
        startNew,
        pageActions: () => [['content_paste', 'Relever les actualités', openPaste], ['rss_feed', 'Sources suivies', openSources], null, ['help', 'Aide', opts.openHelp]]
      }
    };

    const actions = {
      'evolutions-pdf': () => printList(),
      sources: () => { void openSources(); },
      paste: () => openPaste(),
      dismiss: (_, { dataset }) => { void opts.offer('Classée sans effet', change(dataset.value, { kind: 'dismissed' })); },
      convert: (_, { dataset }) => {
        const { id, title, link } = showNews(dataset.value);
        void sheet.compose('evolution', { newsId: id, title, link, origin: 'cnsa', source: 'Actualité de la CNSA' });
      }
    };

    // --- Relever les actualités ---------------------------------------------------------------------------------------------

    const field = (name) => document.getElementById(`evolution-paste-${name}`);

    /** Actualités collées, sans celles déjà vues, sous quelque forme que ce soit. */
    function readPaste() {
      const read = readNews(field('text').value, opts.toYmd);
      const known = new Set(api.list(STORE).flatMap(({ id, link }) => [id, link]));
      return read && { ...read, fresh: read.news.filter(({ id, link }) => !known.has(id) && !known.has(link)) };
    }

    function checkPaste() {
      const read = readPaste();
      const { length } = read?.fresh || [];
      field('status').textContent = !field('text').value.trim() ? '' : !read ? 'Ce n’est pas la page de données de la CNSA. Reprenez à l’étape 1.'
        : `${countOf(read.count, 'actualité')} lue${read.count > 1 ? 's' : ''}, ${read.news.length} sur les MDPH, ${length ? `${countOf(length, 'nouvelle')} à trier` : `aucune nouvelle${read.news.length ? ' : tout est déjà dans NEXUS' : ''}`}.`;
      const submit = dialog.querySelector('[type="submit"]');
      submit.disabled = !read;
      submit.textContent = read && !length ? 'Terminer' : 'Ajouter';
    }

    function openPaste() {
      dialog ||= global.TaskMDAUI.createDialog('evolution-paste', null, { sticky: true });
      dialog.innerHTML = `<form method="dialog"><h3 id="evolution-paste-title" class="text-lg font-extrabold">Relever les actualités de la CNSA</h3>
        <p class="task-sheet-empty">Celles qui citent les MDPH arrivent dans État du SI, « À trier ». Celles déjà relevées ne reviennent pas.</p>
        <ol class="evolution-steps"><li><a class="home-link" href="${NEWS_PAGE}" target="_blank" rel="noopener noreferrer">Ouvrir la page de données de la CNSA</a><small>Elle s’affiche en texte brut, c’est normal.</small></li>
          <li>Tout sélectionner (Ctrl + A), puis copier (Ctrl + C)</li>
          <li><label for="evolution-paste-text">Coller ici (Ctrl + V)</label><textarea id="evolution-paste-text" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" rows="4"></textarea><p id="evolution-paste-status" role="status"></p></li></ol>
        <label class="task-export-option"><input type="checkbox" id="evolution-paste-feed" checked><span>Publier aussi dans le Fil d’info<small>À votre nom, pour toute l’équipe</small></span></label>
        <div class="task-export-actions"><button type="button" class="document-removal-btn" data-action-utility="excluded" data-close>Annuler</button>
          <button type="submit" class="btn-primary px-4 py-2 rounded-lg text-white text-sm font-semibold" data-action-utility="excluded" disabled>Ajouter</button></div></form>`;
      field('text').addEventListener('input', checkPaste);
      dialog.querySelector('form').addEventListener('submit', () => { void collect(readPaste().fresh, field('feed').checked); });
      dialog.showModal();
    }

    async function collect(fresh, toFeed) {
      const result = await api.run((tx) => {
        fresh.forEach((item) => tx.put(STORE, sign({ ...item, kind: 'news', origin: 'cnsa', createdAt: Date.now() })));
        tx.put(STORE, visitOf('news'));
      });
      const posts = [];
      if (result.ok && toFeed) {
        for (const { title, now, link } of fresh) {
          const post = await opts.postsApi.create({ title, content: `<p>${escapeHtml(now)}</p><p><a href="${escapeHtml(link)}">Lire sur cnsa.fr</a></p>` });
          if (post.ok) posts.push(post);
        }
      }
      await opts.offer(fresh.length ? `${countOf(fresh.length, 'nouveauté')} à trier${posts.length ? ', et dans le Fil d’info' : ''}` : 'Relevé noté, rien de nouveau', { ...result, undo: undoAll([...posts, result]) });
    }

    // --- Sources suivies -----------------------------------------------------------------------------------------------------

    const sourceId = (key) => `evolution-source-${key}`;
    const sourceOf = (key) => api.get(STORE, sourceId(key)) || { id: sourceId(key), kind: 'source', createdAt: Date.now() };
    const visitOf = (key) => sign({ ...sourceOf(key), visitedOn: today(), visitedByName: opts.getMyName() });

    function renderSources(_, ui) {
      return `${ui.block('', `<p>NEXUS ne va pas sur Internet à votre place : il garde les adresses utiles et la date de la dernière visite.</p><button type="button" class="project-chip" data-act="remind" data-action-utility="excluded">${icon('event_repeat')}<span>Me le rappeler chaque lundi</span></button>`)}
        ${SOURCES.map(([key, title, url, help, noteLabel]) => {
          const { visitedOn, visitedByName, note } = sourceOf(key);
          const input = noteLabel ? ui.field(`note-${key}`, noteLabel, `<input class="project-input" id="side-note-${key}" data-input="source-note" data-value="${key}" value="${escapeHtml(note || '')}" placeholder="Ex. : V2.3.2" autocomplete="off">`) : '';
          return ui.block(title, `<p class="task-sheet-empty">${help}</p>${input}<p class="list-details"><span>${visitedOn ? `Dernière visite : ${formatDay(visitedOn)}${visitedByName ? `, ${escapeHtml(visitedByName)}` : ''}` : 'Pas encore visitée'}</span></p>
            <div class="project-tools"><a class="project-chip" href="${url}" target="_blank" rel="noopener noreferrer">Ouvrir ${icon('open_in_new')}</a>${visitedOn === today() ? '' : ui.textButton('Noter comme vue', `data-act="visit" data-value="${key}"`)}</div>`);
        }).join('')}`;
    }

    async function remind() {
      const isKnown = (await opts.tasksApi.list()).tasks.some((task) => task.title === REMINDER && !task.archivedAt && task.status !== 'termine');
      if (isKnown) {
        opts.notify('Cette tâche existe déjà');
        return;
      }
      const monday = new Date();
      monday.setDate(monday.getDate() + (((8 - monday.getDay()) % 7) || 7));
      const dueDate = opts.toYmd(monday);
      const created = await opts.tasksApi.create({ title: REMINDER, dueDate, sharingMode: 'private', recurring: { enabled: true, frequency: 'weekly', interval: 1, weekdays: [1], endType: 'infinite', startDate: dueDate } });
      if (created.ok) await opts.offer('Tâche ajoutée, chaque lundi', { ok: true, undo: () => opts.tasksApi.remove(created.ref) });
    }

    // --- Fiche d'une évolution ----------------------------------------------------------------------------------------------

    const paragraph = (text) => `<p class="side-note">${escapeHtml(text)}</p>`;

    function renderSource({ source, link }) {
      if (SAFE_URL.test(link)) return `<p><a class="home-link" href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source || link)}</a></p>`;
      return source || link ? `<p>${escapeHtml([source, link].filter(Boolean).join(', '))}</p>` : '<p class="task-sheet-empty">Aucune référence</p>';
    }

    function renderProcedures(item, ui) {
      const all = listProcedures();
      const linked = all.filter(({ id }) => item.procedureIds.includes(id));
      const others = all.filter(({ id }) => !item.procedureIds.includes(id)).map(({ id, title }) => [id, title]);
      const isLocked = !canEdit();
      if (!linked.length && (isLocked || !others.length)) return '';
      const lines = linked.map(({ id, title }) => `<li><input type="checkbox" class="project-check" data-input="reviewed" data-value="${escapeHtml(id)}" id="side-procedure-${escapeHtml(id)}" aria-label="Révisée : ${escapeHtml(title)}"${item.reviewedIds.includes(id) ? ' checked' : ''}${isLocked ? ' disabled' : ''}>
        <div class="project-task-main"><button type="button" class="project-task-title" data-act="procedure" data-value="${escapeHtml(id)}" data-action-utility="excluded">${escapeHtml(title)}</button></div>${isLocked ? '' : ui.iconButton('close', 'Retirer', `data-act="unlink" data-value="${escapeHtml(id)}"`)}</li>`).join('');
      const add = !isLocked && others.length ? `<select class="project-input" id="side-procedure" data-input="procedure" aria-label="Ajouter une procédure">${tools.optionsHtml([['', 'Ajouter une procédure'], ...others], '')}</select>` : '';
      return ui.block('Procédures à réviser', `${lines ? `<ul class="side-rows">${lines}</ul>` : ''}${add}`);
    }

    function renderReading(item, ui) {
      const buttons = `<div class="project-tools">${canEdit() ? ui.textButton('Modifier', 'data-act="edit"') : ''}${ui.textButton('Exporter en PDF', 'data-act="pdf"')}</div>`;
      const change = item.before ? `<div><h3>Avant</h3>${paragraph(item.before)}</div><div class="is-now"><h3>Maintenant</h3>${paragraph(item.now)}</div>` : `<div class="is-now">${paragraph(item.now)}</div>`;
      const instruction = item.instruction || item.isWaiting ? ui.block(item.isWaiting ? 'En attendant le logiciel' : 'Consigne', item.instruction ? paragraph(item.instruction) : '<p class="task-sheet-empty">Aucune consigne : vos collègues ne savent pas quoi faire en attendant.</p>') : '';
      return `${ui.block('Règle et logiciel', `<div class="evolution-ends">${renderEnds(item)}</div>${renderDetails(item)}`, buttons)}${ui.block('Ce qui change', `<div class="evolution-texts">${change}</div>`)}${instruction}
        ${renderProcedures(item, ui)}${ui.block('Source', renderSource(item))}`;
    }

    function renderEditing(item, ui) {
      const suggestions = [...new Set([...api.list('workflowServices'), ...api.list('workflowGroups')].map(({ name }) => name).concat(listConcerns(evolutions)))].filter(Boolean).sort(tools.byName);
      const software = listSoftware().find(({ record }) => record.id === item.softwareId);
      const versions = software?.versions.map((entry) => [entry.softwareId, `${entry.version} (${opts.envLabel(envOf(entry)).toLowerCase()}${entry.date ? `, ${formatDay(entry.date)}` : ''})`]);
      return `${ui.block('Ce qui change', `${ui.area('before', 'Avant', 'Facultatif : comment on faisait')}${ui.area('now', 'Maintenant', 'Ce qu’il faut faire désormais')}`, ui.isNew() ? '' : ui.textButton('Terminer', 'data-act="edit"'))}
        ${ui.block('Qui est concerné', ui.words('concerns', 'Services, groupes ou métiers', suggestions))}
        ${ui.block('La règle', `${ui.choice('origin', 'Origine', ORIGINS)}<div class="side-pair">${ui.text('ruleDate', 'Date', { type: 'date' })}${ui.choice('dateKind', 'Cette date est', DATE_KINDS)}</div>${ui.text('source', 'Référence du texte', { hint: 'Ex. : décret n° …' })}${ui.text('link', 'Lien', { type: 'url', hint: 'https://' })}`)}
        ${ui.block('Le logiciel', `${ui.choice('softwareId', 'Logiciel à mettre à jour', [['', 'Aucun'], ...listSoftware().map(({ record }) => [record.id, record.name]).sort((a, b) => tools.byName(a[1], b[1]))])}${versions ? ui.choice('versionId', 'Version qui applique la règle', [['', 'Pas encore connue'], ...versions]) : ''}${ui.area('instruction', 'Consigne en attendant', 'Facultatif : que faire tant que le logiciel ne suit pas')}`)}
        ${ui.isNew() ? ui.block('', ui.toggle('announce', 'Annoncer dans le Fil d’info', 'Avec ce qui change et un lien vers cette fiche')) : ''}`;
    }

    sheet.addTypes({
      evolution: {
        label: 'Évolution métier', newLabel: 'Nouvelle évolution', placeholder: 'Ce qui change, en quelques mots', nameKey: 'title', canEdit, createdMessage: 'Évolution ajoutée',
        readOnlyText: 'Lecture seule. L’administrateur et les gestionnaires Workflow peuvent modifier.',
        footText: 'Le titre et « Maintenant » suffisent.',
        nameOf: ({ title }) => title,
        blank: () => ({ title: '', origin: 'text', before: '', now: '', concerns: [], ruleDate: '', dateKind: 'day', softwareId: '', versionId: '', instruction: '', procedureIds: [], reviewedIds: [], source: '', link: '', newsId: '', announce: true }),
        check: ({ title, now }) => (!title ? ['name', 'Donnez un titre'] : !now ? ['now', 'Écrivez ce qui change'] : null),
        load: (id) => opts.loadIfNeeded(() => find(id)),
        render: (item, ui) => (ui.isNew() || (isEditing && canEdit()) ? renderEditing : renderReading)(item, ui),
        onClose: () => { isEditing = false; },
        menu: (item) => (canEdit() ? [
          ['campaign', 'Annoncer dans le Fil d’info', async () => { const post = await publish(item); if (post.ok) await opts.offer('Évolution annoncée dans le Fil d’info', post); }],
          null, ['delete', 'Supprimer', () => remove(item), true]
        ] : []),
        async save(id, changes) {
          const result = await change(id, 'softwareId' in changes ? { ...changes, versionId: '' } : changes);
          await opts.refresh();
          return result;
        },
        create,
        actions: {
          edit: () => { isEditing = !isEditing; void sheet.refresh(); },
          pdf: (item) => printOne(item),
          procedure: (_, { dataset }) => void opts.openProcedure(dataset.value),
          unlink: ({ id, procedureIds, reviewedIds }, { dataset: { value } }) => void opts.offer('Procédure retirée', change(id, { procedureIds: procedureIds.filter((item) => item !== value), reviewedIds: reviewedIds.filter((item) => item !== value) }))
        },
        inputs: {
          procedure: ({ id, procedureIds }, { value }) => { if (value) void opts.offer('Procédure à réviser ajoutée', change(id, { procedureIds: [...procedureIds, value] })); },
          reviewed: ({ id, reviewedIds }, { checked, dataset: { value } }) => void opts.offer(checked ? 'Procédure révisée' : 'Procédure à réviser', change(id, { reviewedIds: checked ? [...reviewedIds, value] : reviewedIds.filter((item) => item !== value) }))
        }
      },
      'evolution-sources': {
        label: 'Réglage', nameOf: () => 'Sources suivies', canEdit,
        load: () => opts.loadIfNeeded(() => ({ id: 'all' })),
        render: renderSources,
        actions: {
          remind: () => void remind(),
          visit: (_, { dataset }) => void opts.offer('Visite notée', api.run((tx) => tx.put(STORE, visitOf(dataset.value))))
        },
        inputs: { 'source-note': (_, { value, dataset }) => void opts.offer('Version notée', api.run((tx) => tx.put(STORE, { ...visitOf(dataset.value), note: value.trim() }))) }
      }
    });

    return {
      parts, actions, openPaste,
      setTools(shared, shownIn) { tools = shared; section = shownIn; },
      /** À appeler après chaque lecture des logiciels et du Workflow. */
      update() {
        const records = api.list(STORE);
        evolutions = records.filter(({ kind }) => kind === 'evolution').map(describe);
        news = records.filter(({ kind }) => kind === 'news' || kind === 'dismissed');
      },
      countNews: () => news.filter(({ kind }) => kind === 'news').length,
      /** Pour le Fil d'info : actualités et évolutions connues, et date du dernier relevé. */
      readNews: () => ({ canCollect: canEdit(), visitedOn: sourceOf('news').visitedOn || '', records: api.list(STORE) }),
      /** Évolutions d'un logiciel, ou reprises par une version, pour leur fiche. */
      renderLinked(ui, test) {
        const linked = evolutions.filter(test);
        return linked.length ? ui.block('Évolutions métier', `<ul class="side-rows">${linked.map((item) => `<li>${icon(originOf(item)[2])}<div class="project-task-main">${ui.link('evolution', item.id, item.title)}${item.isWaiting ? '<p class="list-details"><span>En attente du logiciel</span></p>' : ''}</div></li>`).join('')}</ul>`) : '';
      }
    };
  }

  global.TaskMDAEvolutions = { createModule };
}(window));
