/**
 * Fil d'info : ce que montre la rubrique, ajoutée à `taskmda-lists.js`, et ce que contient chaque information.
 * La lire, l'écrire et la corriger se font dans sa fiche, `taskmda-feed-sheet.js`. Tout passe par NexusAPI.
 */
(function (global) {
  'use strict';

  const { countOf, icon, capitalize, daysBetween } = global.TaskMDAProjectScreen;
  const { normalizeImportance, importanceBadge } = global.TaskMDACoreUtils;
  const PAGE_SIZE = 12;
  const LONG_TEXT = 280;
  const NOTE_REFS = ['global-note', 'project-note'];
  const LINKS = { project: ['folder', 'Projet'], task: ['task_alt', 'Tâche'], 'calendar-info': ['event', 'Événement'], evolution: ['published_with_changes', 'Évolution métier'], proposal: ['how_to_vote', 'Proposition'], triage: ['inbox', 'À trier'] };

  const RULE_SOURCES = { cnsa: 'CNSA', text: 'Texte réglementaire', vendor: 'Éditeur de logiciel' };

  const formatTime = (time) => new Date(time).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  /** « Aujourd’hui », « Hier », ou la date en toutes lettres. */
  function describeDay(time, format = { weekday: 'long', day: 'numeric', month: 'long' }) {
    const date = new Date(time);
    const age = daysBetween(date, new Date());
    if (age === 0) return 'Aujourd’hui';
    if (age === 1) return 'Hier';
    return capitalize(date.toLocaleDateString('fr-FR', date.getFullYear() === new Date().getFullYear() ? format : { ...format, year: 'numeric' }));
  }
  const describeMoment = (time) => `${describeDay(time, { day: 'numeric', month: 'long' })} à ${formatTime(time)}`;

  const describeDate = (ymd) => new Date(`${ymd}T12:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  /** Au calendrier : l'événement tiré d'une information ou d'une note, sinon la date à venir écrite dans son texte. `[icône, libellé]`, ou `null`. */
  function describeCalendar({ event, moment }) {
    if (event) return ['event', `Au calendrier : ${describeDate(event.startDate || event.date)}`];
    const isComing = moment && moment.end >= global.TaskMDACoreUtils.toYmd(new Date());
    return isComing ? ['calendar_add_on', `Ajouter au calendrier : ${describeDate(moment.start)}`] : null;
  }

  /** Événement à proposer, à la date lue (si non passée) ou à celle du jour. */
  function toEvent({ moment, title, text }) {
    const today = global.TaskMDACoreUtils.toYmd(new Date());
    const { start, end, from, to } = (moment && moment.end >= today ? moment : null) || { start: today, from: '', to: '' };
    return { title, date: start, startDate: start, endDate: end || start, startTime: from, endTime: to, notes: text.slice(0, 1000) };
  }

  const describeSource = (source) => `Externe · ${source}`;

  function createModule(opts) {
    const { api, escapeHtml } = opts;
    let tools = null;
    let isOpen = () => false; // la fiche affiche-t-elle ce brouillon ?
    const unfolded = new Set(); // textes longs affichés en entier
    let collected = { canCollect: false, visitedOn: '', records: [] }; // actualités de la CNSA relevées

    // --- Contenu d'une information -------------------------------------------------------------------------------------

    const findRef = (post, types) => (post.refs || []).find(({ type, id }) => types.includes(type) && id);
    const isHtml = (text) => /<[a-z][^>]*>/i.test(text);

    /** Ce que chaque information a besoin de connaître autour d'elle. */
    async function loadContext() {
      const [audience, catalog, documents, news, events] = await Promise.all([opts.loadAudience(), opts.loadMentions(), opts.listDocuments(), opts.readNews(), opts.listEvents()]);
      return { audience, catalog, documents, news, events };
    }

    /** Fichiers joints : ceux de ce poste s'ouvrent dans l'aperçu, les autres se téléchargent depuis le dossier partagé. */
    function listFiles(post, note, documents) {
      const noteId = note && (note.type === 'project-note' ? note.id.split(':')[1] : note.id);
      const ids = new Set([...(post.linkedDocIds || []), ...opts.readFileIds(post.content || '')]);
      const local = documents.filter((doc) => ids.has(doc.id) || (noteId && (doc.linkedNoteIds || []).includes(noteId)));
      const known = new Set(local.map(({ id }) => id));
      return [
        ...local.map((doc) => ({ id: doc.id, name: doc.name || 'Document', type: doc.type || '', size: Number(doc.size) || 0, storagePath: doc.storagePath || '', storageMode: doc.storageMode, linked: doc.linked, doc })),
        ...(post.files || []).filter(({ id, storagePath }) => !known.has(id) && storagePath)
      ];
    }

    /** Une information tirée d'une actualité relevée mène à son tri, ou à l'évolution qu'elle est devenue. */
    function findNewsLink({ content, refs }, { records, canCollect }) {
      const addresses = new Set(Array.from((content || '').matchAll(/href="([^"]+)"/g), ([, address]) => address.replace(/&amp;/g, '&')));
      const found = records.find(({ link }) => link && addresses.has(link));
      if (found?.kind === 'evolution' && !(refs || []).some(({ id }) => id === found.id)) return [{ type: 'evolution', id: found.id, label: 'Voir ce qui change' }];
      return found?.kind === 'news' && canCollect ? [{ type: 'triage', id: found.id, label: 'À trier' }] : [];
    }

    /**
     * D'où vient l'information : rien pour une interne, sinon le nom de sa source. Dit par son auteur, ou déduit de l'évolution
     * métier ou de l'actualité relevée qu'elle annonce. `isBackground` : externe, et sans consigne à appliquer.
     */
    function readOrigin({ content, refs, externalSource }, { records }) {
      const ruleId = findRef({ refs }, ['evolution'])?.id;
      const rule = ruleId && (records.find(({ id }) => id === ruleId) || {});
      const isKnownNews = () => Boolean(findNewsLink({ content, refs }, { records, canCollect: true }).length);
      const source = typeof externalSource === 'string' ? externalSource : rule ? RULE_SOURCES[rule.origin] || RULE_SOURCES.text : isKnownNews() ? RULE_SOURCES.cnsa : '';
      return { source, isBackground: Boolean(source) && !rule?.instruction };
    }

    /** Événement du calendrier tiré de l'information, ou relié à elle, parmi ceux que la personne voit. */
    const findEvent = ({ postId, refs }, events) => events.find(({ id, sourcePostId, archivedAt }) => !archivedAt && (sourcePostId === postId || (refs || []).some((ref) => ref.type === 'calendar-info' && ref.id === id)));

    /** Quand l'inscrire au calendrier : date de l'évolution qu'elle annonce, ou date écrite dans son texte. */
    function findMoment({ createdAt, refs }, text, { records }) {
      const ruleId = findRef({ refs }, ['evolution'])?.id;
      const rule = ruleId && records.find(({ id }) => id === ruleId);
      if (rule?.ruleDate && ['day', 'due'].includes(rule.dateKind)) return { start: rule.ruleDate, end: rule.ruleDate, from: '', to: '' };
      return global.TaskMDAQuickEntry.findMoment(text, new Date(Number(createdAt) || Date.now()), new Date());
    }

    function describePost(post, { audience, catalog, documents, news, events }) {
      const sourceNote = /^(global|project)-note:(.+)$/.exec(post.sourceEventId || '');
      const note = findRef(post, NOTE_REFS) || (sourceNote && { type: `${sourceNote[1]}-note`, id: sourceNote[2], label: '' });
      const isAuto = !note && Boolean(post.isAuto || post.sourceEventId);
      const raw = opts.stripFileBlocks(post.content || '');
      // Une note arrive en texte simple, son titre sur la première ligne.
      const body = note ? raw.replace(/^🗒️[^\n]*\n*/u, '') : raw;
      const html = opts.renderContent(isHtml(body) ? body : opts.toHtml(body), catalog);
      const units = post.audienceUnits || [];
      const links = Object.keys(LINKS).flatMap((type) => (post.refs || []).filter((ref) => ref.type === type && ref.id)).concat(findNewsLink(post, news));
      const [task, project] = [findRef(post, ['task']), findRef(post, ['project'])];
      const [title, text] = [post.title || note?.label || '', opts.toPlainText(html)];
      const event = isAuto ? null : findEvent(post, events);
      if (event && !links.some(({ id }) => id === event.id)) links.push({ type: 'calendar-info', id: event.id, label: describeCalendar({ event })[1] });
      return {
        id: post.postId, record: post, note, isAuto, html, links, units, project, task,
        title, text, event, importance: normalizeImportance(post.importance), moment: isAuto || event ? null : findMoment(post, `${title}. ${text}`, news),
        author: opts.getUserName(post.authorUserId, post.authorName), authorId: post.authorUserId, at: Number(post.createdAt) || 0,
        isMine: opts.isMe(post.authorUserId), canManage: opts.canManage(post), isEdited: Boolean(post.editedAt),
        isForMe: (post.mentions || []).some(opts.isMe), isForMyUnits: units.some(({ key }) => audience.memberKeys.has(key)),
        ...(isAuto || note ? { source: '', isBackground: false } : readOrigin(post, news)),
        relay: post.relay || null, files: isAuto ? [] : listFiles(post, note, documents)
      };
    }

    async function load() {
      const [posts, context] = await Promise.all([api.list(), loadContext(), sheet.loadDraft()]);
      collected = context.news;
      return posts.map((post) => describePost(post, context));
    }

    async function find(postId) {
      const [post, context] = await Promise.all([api.get(postId), loadContext()]);
      return post && describePost(post, context);
    }

    // --- Morceaux communs à la liste et à la fiche ---------------------------------------------------------------------

    const nameOf = ({ title, text }) => title || (text.length > 70 ? `${text.slice(0, 70)}…` : text) || 'Information';
    const describeAudience = ({ units }) => (units.length ? `pour ${units.map(({ label }) => label || 'une unité').join(', ')}` : 'pour toute l’équipe');
    const describeUnit = ({ key, type, label }) => `${label || 'Sans nom'} (${(opts.unitTypes[type || key.split(':')[0]] || 'Unité').toLowerCase()})`;
    const renderSource = ({ source }) => (source ? `<span class="feed-tag">${icon('public')}${escapeHtml(describeSource(source))}</span>` : '');
    const chip = (act, value, symbol, label) => `<button type="button" class="feed-link" data-act="${act}" data-value="${escapeHtml(value)}">${icon(symbol)}${escapeHtml(label)}</button>`;

    function renderRelay({ relay }) {
      if (!relay) return '';
      const from = relay.originAuthorName ? `, information de ${escapeHtml(relay.originAuthorName)}` : '';
      return `<p class="feed-relay">${icon('forward')}<span>Transmis par <strong>${escapeHtml(relay.byName || 'une personne de l’équipe')}</strong>${from}.${relay.comment ? ` « ${escapeHtml(relay.comment)} »` : ''}</span></p>`;
    }

    function renderLinks(item) {
      const { links, files } = item;
      const proposal = item.event ? null : describeCalendar(item); // un événement déjà créé est parmi les liens
      if (!links.length && !files.length && !proposal) return '';
      return `<div class="feed-links">${links.map((ref) => chip('reference', JSON.stringify([ref.type, ref.id]), LINKS[ref.type][0], ref.label || LINKS[ref.type][1])).join('')}
        ${files.map(({ id, name }) => chip('file', id, 'attach_file', name)).join('')}${proposal ? chip('add-event', item.id, ...proposal) : ''}</div>`;
    }

    /** Clic sur un lien ou un fichier, dans la liste comme dans la fiche. */
    const LINK_ACTIONS = {
      reference: (item, value) => opts.openReference(...JSON.parse(value)),
      file: (item, value) => opts.openFile(item.files.find(({ id }) => id === value)),
      'add-event': (item) => addToCalendar(item)
    };

    /** Ouvre un nouvel événement déjà rempli ; rien n'est inscrit avant « Créer ». Le texte d'une information réservée à des unités n'est pas recopié. */
    function addToCalendar(item) {
      const title = nameOf(item);
      return opts.composeEvent({ ...toEvent({ moment: item.moment, title, text: item.units.length ? '' : item.text }), sourcePostId: item.id, sourcePostTitle: title });
    }

    const openNote = ({ note }) => opts.openReference(note.type, note.id);

    async function remove(item) {
      const removed = await api.removeLater(item.id);
      if (!removed.ok) return false;
      opts.offerUndo('Information supprimée pour tous', removed, refresh);
      await refresh();
      return true;
    }

    /** Une nouvelle information, qui garde le nom de l'auteur ; les personnes mentionnées ne sont pas prévenues à nouveau. */
    async function relay(item) {
      const { directory } = await opts.loadAudience();
      if (!directory.units.length) {
        opts.notify('Aucune unité : renseignez d’abord Workflow, Organisation');
        return;
      }
      const units = [...directory.units].sort((a, b) => a.label.localeCompare(b.label, 'fr'));
      const chosen = (answer) => units.filter((unit, index) => answer[`unit-${index}`]);
      const answer = await global.TaskMDAUI.ask({
        title: `Transmettre « ${nameOf(item)} »`, text: 'Une nouvelle information est publiée. Elle garde le nom de son auteur.', confirmLabel: 'Transmettre',
        fields: [...units.map((unit, index) => ({ name: `unit-${index}`, label: describeUnit(unit), type: 'checkbox' })), { name: 'comment', label: 'Commentaire, facultatif', placeholder: 'À appliquer dès lundi' }],
        validate: (values) => (chosen(values).length ? '' : 'Choisissez au moins un destinataire.')
      });
      if (!answer) return;
      const { record } = item;
      const audienceUnits = chosen(answer).map(({ key, type, label }) => ({ key, type, label }));
      const created = await api.create({
        title: record.title || '', content: record.content || '', importance: item.importance, refs: record.refs || [], linkedDocIds: record.linkedDocIds || [], files: item.files.map(toDescriptor), audienceUnits, externalSource: item.source,
        relay: {
          originPostId: record.relay?.originPostId || item.id, originAuthorName: record.relay?.originAuthorName || item.author,
          originCreatedAt: record.relay?.originCreatedAt || item.at, byName: opts.getMyName(), comment: answer.comment.slice(0, 1000)
        }
      });
      if (!created.ok) return;
      opts.offerUndo(`Information transmise ${describeAudience({ units: audienceUnits })}`, created, refresh);
      await refresh();
    }

    const toDescriptor = ({ id, name, type, size, storagePath, storageMode, linked }) => ({ id, name, type, size, storagePath, storageMode, linked });

    function listActions(item) {
      return [
        ...(item.note ? [['sticky_note_2', 'Ouvrir la note', () => openNote(item)]] : []),
        ...(item.isAuto ? [] : [item.event ? ['event', 'Voir dans le calendrier', () => opts.openReference('calendar-info', item.event.id)] : ['calendar_add_on', 'Ajouter au calendrier…', () => { void addToCalendar(item); }]]),
        ['forward', 'Transmettre…', () => relay(item)],
        ['ios_share', 'Exporter…', () => opts.exportPost(item)],
        ...(item.canManage ? [null, ['edit', 'Modifier', () => sheet.edit(item)], ['delete', 'Supprimer', () => remove(item), true]] : [])
      ];
    }

    // --- Rubrique ------------------------------------------------------------------------------------------------------

    let section = null;
    const refresh = () => tools.render(section);

    function createSection(sharedTools) {
      tools = sharedTools;
      const unique = (pairs) => [...new Map(pairs)].sort((a, b) => tools.byName(a[1], b[1]));
      const refFilter = (type, label, key) => [key, label, unique(section.items.flatMap(({ links }) => links.filter((ref) => ref.type === type).map((ref) => [ref.id, ref.label || label]))),
        ({ links }, value) => links.some((ref) => ref.type === type && ref.id === value)];
      section = {
        key: 'feed', root: 'global-feed-section', content: 'global-feed-list', word: 'information', suffix: 'e', title: 'Fil d’info', create: 'Nouvelle information', search: 'Rechercher dans le fil',
        views: [['all', 'view_agenda', 'Tout'], ['manual', 'campaign', 'Publications'], ['auto', 'bolt', 'Activité']],
        viewId: (view) => `global-feed-view-${view}`,
        getView: opts.getView,
        setView: opts.setView,
        isAllowed: opts.isViewAllowed,
        sort: 'recent',
        sorts: {
          recent: ['Plus récentes', (a, b) => b.at - a.at],
          oldest: ['Plus anciennes', (a, b) => a.at - b.at]
        },
        idOf: ({ id }) => id,
        nameOf,
        texts: (item) => [item.title, item.text, item.author, ...item.links.map(({ label }) => label), ...item.files.map(({ name }) => name), ...item.units.map(({ label }) => label), item.source && describeSource(item.source)],
        quickFilters: () => [
          ['mention', 'Me mentionne', ({ isForMe }) => isForMe],
          ['units', 'Pour mon unité', ({ isForMyUnits }) => isForMyUnits],
          ['mine', 'Mes publications', ({ isMine, isAuto }) => isMine && !isAuto],
          ['internal', 'Internes', ({ source }) => !source, 'external'],
          ['external', 'Externes', ({ source }) => Boolean(source), 'internal']
        ],
        filters: () => [
          tools.importanceFilter,
          refFilter('project', 'Projet', 'project'),
          refFilter('task', 'Tâche liée', 'task'),
          ['person', 'Publiée par', unique(section.items.map(({ authorId, author }) => [authorId, author])), ({ authorId }, value) => authorId === value],
          ['unit', 'Destinataires', unique(section.items.flatMap(({ units }) => units.map((unit) => [unit.key, describeUnit(unit)]))), ({ units }, value) => units.some(({ key }) => key === value)]
        ],
        summarize(items) {
          const written = items.filter(({ isAuto }) => !isAuto);
          const today = written.filter(({ at }) => daysBetween(new Date(at), new Date()) === 0).length;
          return `${countOf(written.length, 'publication')}${today ? `, dont ${today} aujourd’hui` : ''}`;
        },
        emptyTitle: 'Informer l’équipe',
        emptyText: 'Une nouvelle, une consigne, un compte rendu : tout le monde le lit ici.',
        emptyButton: 'Nouvelle information',
        drawsEmpty: () => Boolean(sheet.getDraft()),
        load,
        render: renderFeed,
        open: (item) => sheet.open(item.id),
        startNew: () => sheet.compose(),
        itemActions: (item) => [['open_in_full', 'Ouvrir', () => sheet.open(item.id)], ...listActions(item)],
        pageActions: () => [['mail', 'Résumer un fichier ou un e-mail', () => sheet.composeFromFile()], ...(collected.canCollect ? [['content_paste', 'Relever les actualités de la CNSA', opts.collectNews]] : [])],
        actions: {
          unfold(_, button) {
            const id = button.closest('[data-item]').dataset.item;
            if (!unfolded.delete(id)) unfolded.add(id);
            return true;
          },
          reference: runLink,
          file: runLink,
          'add-event': runLink,
          'collect-news': () => { void opts.collectNews(); },
          triage: () => { void opts.openReference('triage'); },
          'draft-resume': () => { void sheet.compose(); },
          'draft-drop': () => { void sheet.dropDraft(); }
        }
      };
      return section;
    }

    function runLink(_, button) {
      const item = section.items.find(({ id }) => id === button.closest('[data-item]').dataset.item);
      void LINK_ACTIONS[button.dataset.act](item, button.dataset.value);
    }

    function renderPost(item) {
      const id = escapeHtml(item.id);
      const name = escapeHtml(nameOf(item));
      const isLong = item.text.length > LONG_TEXT || /<(img|iframe|table|pre)\b/i.test(item.html) || (item.html.match(/<(p|li|h\d|br)\b/gi) || []).length > 5;
      const isShort = isLong && !unfolded.has(item.id);
      return `<article class="panel home-block feed-post" id="global-feed-post-${id}" data-item="${id}">
        <div class="feed-post-head">${opts.renderPeople([{ userId: item.authorId, name: item.author }], 1)}
          <div><strong>${escapeHtml(item.author)}</strong><p>${escapeHtml(`${describeMoment(item.at)}, ${describeAudience(item)}${item.isEdited ? ', modifiée' : ''}`)}</p></div>
          ${importanceBadge(item.importance)}${renderSource(item)}${item.note ? `<span class="feed-tag">${icon('sticky_note_2')}Note</span>` : ''}${tools.menuButtonHtml(section, 'item-menu', item.id, name)}</div>
        ${renderRelay(item)}
        ${item.title ? `<button type="button" class="feed-post-title" data-act="open" data-focus="open:${id}">${escapeHtml(item.title)}</button>` : ''}
        ${item.html ? `<div class="feed-item-body markdown-content${isShort ? ' is-short' : ''}">${item.html}</div>` : ''}
        ${isLong ? tools.textButton(isShort ? 'Lire la suite' : 'Réduire', `data-act="unfold" data-focus="unfold:${id}" aria-expanded="${!isShort}"`) : ''}
        ${renderLinks(item)}</article>`;
    }

    /** Une ligne d'activité : qui a créé quoi. */
    function renderActivity(item) {
      const target = item.task || item.project;
      const [name, ...place] = String(target?.label || nameOf(item)).split(' • ');
      const gesture = item.task ? 'a créé la tâche' : item.project ? 'a créé le projet' : ':';
      const link = target ? `<button type="button" class="feed-activity-link" data-act="reference" data-value="${escapeHtml(JSON.stringify([target.type, target.id]))}" data-focus="reference:${escapeHtml(item.id)}">${escapeHtml(name)}</button>` : escapeHtml(name);
      return `<li id="global-feed-post-${escapeHtml(item.id)}" data-item="${escapeHtml(item.id)}">${icon(item.task ? 'task_alt' : 'folder')}
        <div>${escapeHtml(item.author)} ${gesture} ${link}${item.task && place.length ? `<p>${escapeHtml(place.join(' • '))}</p>` : ''}</div><time>${formatTime(item.at)}</time></li>`;
    }

    function renderActivities(items) {
      return `<details class="panel home-block feed-activity" id="feed-activity-${escapeHtml(items[0].id)}" ${items.length < 4 ? 'open' : ''}>
        <summary>${icon('bolt')}<span>${countOf(items.length, 'activité')}</span>${icon('expand_more')}</summary><ul>${items.map(renderActivity).join('')}</ul></details>`;
    }

    function renderDraft() {
      const draft = !isOpen() && sheet.getDraft();
      if (!draft) return '';
      const name = draft.title || opts.toPlainText(draft.html).slice(0, 60) || draft.files[0]?.name || 'Sans titre';
      return `<section class="panel home-block feed-draft">${icon('edit_note')}<p><strong>Brouillon</strong> ${escapeHtml(name)}</p>
        ${tools.textButton('Reprendre', 'data-act="draft-resume" data-focus="draft-resume"')}${tools.textButton('Supprimer', 'data-act="draft-drop"')}</section>`;
    }

    /** Pour qui peut trier : où en est le relevé des actualités de la CNSA. */
    function renderNewsBar() {
      if (!collected.canCollect) return '';
      const { visitedOn, records } = collected;
      const waiting = records.filter(({ kind }) => kind === 'news').length;
      const age = visitedOn && daysBetween(new Date(`${visitedOn}T00:00`), new Date());
      const when = !visitedOn ? 'pas encore relevées' : `relevées ${age === 0 ? 'aujourd’hui' : age === 1 ? 'hier' : `il y a ${age} jours`}`;
      return `<section class="panel home-block feed-news" id="feed-news">${icon('rss_feed')}<p><strong>Actualités de la CNSA</strong> ${when}</p>
        ${waiting ? tools.textButton(`${waiting} à trier`, 'data-act="triage" data-focus="triage"') : ''}${tools.textButton('Relever', 'data-act="collect-news" data-focus="collect-news"')}</section>`;
    }

    /** Publications en blocs, activité automatique en lignes, jour par jour. */
    function renderFeed(items) {
      const view = section.getView();
      const kept = view === 'all' ? items : items.filter(({ isAuto }) => isAuto === (view === 'auto'));
      const shown = [];
      const { more } = tools.renderLimited(section, kept, 'feed', PAGE_SIZE, (item) => { shown.push(item); return ''; });
      const blocks = [];
      let day = '';
      let activities = [];
      const flush = () => {
        if (activities.length) blocks.push(renderActivities(activities));
        activities = [];
      };
      shown.forEach((item) => {
        const label = describeDay(item.at);
        if (label !== day) {
          flush();
          blocks.push(`<h3 class="feed-day" id="feed-day-${opts.toYmd(new Date(item.at))}">${label}</h3>`);
          day = label;
        }
        if (item.isAuto) activities.push(item);
        else {
          flush();
          blocks.push(renderPost(item));
        }
      });
      flush();
      const empty = `<section class="panel home-block project-empty">Aucune information ne correspond.${tools.textButton('Tout afficher', view === 'all' ? 'data-act="clear"' : 'data-act="view" data-view="all"')}</section>`;
      return `<div class="feed">${view === 'auto' ? '' : renderNewsBar()}${renderDraft()}${blocks.join('') || (section.items.length ? empty : '')}${more}</div>`;
    }

    const sheet = global.TaskMDAFeedSheet.createModule({
      ...opts, find, listActions, renderSource, renderRelay, renderLinks, describeAudience, describeMoment, describeUnit, toDescriptor, linkActions: LINK_ACTIONS,
      refresh: () => refresh(), redraw: () => tools.draw(section)
    });
    isOpen = sheet.isWriting;

    return {
      sheet,
      createSection,
      /** `context` : `audience`, `catalog` et `documents` déjà connus de l'appelant. */
      describe: (posts, context) => posts.map((post) => describePost(post, context)),
      /** Ouvre le fil, puis l'information. */
      async openPost(postId) {
        await opts.showFeed();
        await sheet.open(postId);
      }
    };
  }

  global.TaskMDAFeed = { createModule, describeCalendar, describeDay, describeMoment, describeSource, formatTime, toEvent };
}(window));
