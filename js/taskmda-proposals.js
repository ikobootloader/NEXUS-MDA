/**
 * Propositions : ce que décident les avis reçus, ce que montre la rubrique (ajoutée à `taskmda-lists.js`), sa fiche
 * (`taskmda-side-sheet.js`) et ses annonces. Chaque avis est un enregistrement à part, écrit par la personne qui le donne :
 * deux avis donnés en même temps ne s'écrasent pas. Tout passe par `NexusAPI.proposals`.
 */
(function (global) {
  'use strict';

  const { countOf, icon } = global.TaskMDAProjectScreen;
  const { IMPORTANCE_LEVELS, normalizeImportance, importanceBadge } = global.TaskMDACoreUtils;
  const TYPES = [['business', 'Métier'], ['functional', 'Fonctionnel'], ['other', 'Autre']];
  const RULES = [['all', 'Tous doivent être d’accord'], ['one', 'Un seul accord suffit']];
  const STATUSES = [['pending', 'En validation', ' is-warning'], ['question', 'À préciser', ' is-warning'], ['accepted', 'Acceptée', ' is-good'], ['refused', 'Refusée', ' is-bad']];
  const ANSWERS = [['yes', 'D’accord', '', ' is-good'], ['question', 'Précision', 'help', ' is-warning'], ['no', 'Refuser', 'close', ' is-bad']];
  const GIVEN = { yes: 'D’accord', question: 'Précision demandée', no: 'Refusé' };
  /** Ce que les validateurs ont lu : le modifier demande de nouveaux avis. */
  const TEXT_FIELDS = ['title', 'type', 'content', 'docIds', 'validators', 'rule'];
  const DOCS_PLACE = { rubric: 'proposal', theme: 'Propositions' };

  const labelOf = (list, value) => (list.find(([key]) => key === value) || list.at(-1))[1];
  const isOpen = ({ status }) => status === 'pending' || status === 'question';

  /**
   * Où en est une proposition. Un avis vaut pour le texte lu (`textAt`) et pour les validateurs `voices` au nom desquels il est donné ;
   * le premier avis d'un groupe l'engage. `voices` : `[{ key, label, answer, former }]`, `former` étant un avis sur un texte précédent.
   */
  function readState({ validators, rule, textAt }, answers) {
    const sorted = [...answers].sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
    const voices = validators.map((validator) => {
      const given = sorted.filter((answer) => answer.voices.includes(validator.key));
      const answer = given.find((item) => item.textAt === textAt) || null;
      return { ...validator, answer, former: answer ? null : given.at(-1) || null };
    });
    const timesOf = (value) => voices.filter(({ answer }) => answer?.value === value).map(({ answer }) => answer.updatedAt);
    const [yes, no] = [timesOf('yes'), timesOf('no')];
    const status = yes.length >= (rule === 'one' ? 1 : voices.length) ? 'accepted'
      : no.length >= (rule === 'one' ? voices.length : 1) ? 'refused'
        : timesOf('question').length ? 'question' : 'pending';
    // Le dernier avis décide quand il faut toutes les réponses, le premier sinon.
    const isLastOne = (status === 'accepted') === (rule !== 'one');
    const decidedAt = isOpen({ status }) ? 0 : (isLastOne ? Math.max : Math.min)(...(status === 'accepted' ? yes : no));
    return { voices, status, decidedAt };
  }

  /** Validateurs au nom desquels une personne peut répondre, ou changer son avis. Personne ne valide sa propre proposition. */
  function listMyVoices({ voices, status, archivedAt, createdBy }, myKeys, isMe) {
    if (archivedAt || status === 'accepted' || isMe(createdBy)) return [];
    return voices.filter(({ key, answer }) => myKeys.has(key) && (answer ? isMe(answer.createdBy) : isOpen({ status })));
  }

  /** Proposition ou avis reçu d'un collègue : sans rien qui puisse gêner l'affichage. */
  function clean(kind, record) {
    const listOf = (value) => (Array.isArray(value) ? value : []);
    if (kind === 'answer') return { ...record, voices: listOf(record.voices).map(String), reason: String(record.reason || '') };
    return { ...record, title: String(record.title || ''), content: String(record.content || ''), importance: normalizeImportance(record.importance), docIds: listOf(record.docIds).map(String), refs: listOf(record.refs), validators: listOf(record.validators).filter((item) => item?.key && item.label) };
  }

  /**
   * - `api` : `NexusAPI.proposals` ; `tasksApi`, `postsApi` ; `sheet` : fiche commune ; `offerUndo(message, result, refresh)`, `notify` ;
   * - `loadVoters()` : `[{ key, label, count }]`, agents, comptes et unités de Workflow, `count` étant le nombre de comptes autres que le mien ;
   * - `loadMyKeys()` : mes clés parmi elles ; `isMe(userId)`, `canManage(proposal)`, `getUserName(userId, name)` ;
   * - `listDocuments()`, `openDocument(id)`, `shareDocument(id)`, `formatFileSize` ; `composeProject(project, onCreated)`, `openReference(type, id)` ;
   * - `isShareable()` : une proposition peut partir vers l'équipe ;
   * - `announce(title, body, details)` : notification, une seule fois par `details.dedupeKey`.
   */
  function createModule(opts) {
    const { api, sheet, escapeHtml } = opts;
    let tools = null;
    let section = null;
    let voters = [];
    let documents = new Map();

    const refresh = () => Promise.all([sheet.refresh(), opts.isShown() ? tools.render(section) : null]);
    const offer = async (message, result) => {
      if (result?.ok) opts.offerUndo(message, result, refresh);
      await refresh();
      return result;
    };
    const today = () => opts.toYmd(new Date());
    const formatDay = (value) => new Date(value).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }).replace(/^1 /, '1er ');
    const authorOf = ({ createdBy, createdByName }) => (opts.isMe(createdBy) ? 'Vous' : opts.getUserName(createdBy, createdByName));
    const tag = (list, value) => { const [, label, tone] = list.find(([key]) => key === value); return `<span class="flow-tag${tone}">${label}</span>`; };

    async function load() {
      const [proposals, myKeys] = await Promise.all([api.list(), opts.loadMyKeys()]);
      return proposals.map((proposal) => {
        const mine = listMyVoices(proposal, myKeys, opts.isMe);
        return { ...proposal, mine, isAwaited: mine.some(({ answer }) => !answer), isMine: opts.isMe(proposal.createdBy) };
      });
    }

    /** « 1 accord sur 3 », ou qui a refusé. */
    function describeProgress({ voices, rule, status }) {
      const refusal = status === 'refused' && voices.find(({ answer }) => answer?.value === 'no');
      if (refusal) return `Refus : ${refusal.label}`;
      const agreed = voices.filter(({ answer }) => answer?.value === 'yes');
      if (rule === 'one') return agreed.length ? `Accord : ${agreed[0].label}` : 'Un accord attendu';
      return `${countOf(agreed.length, 'accord')} sur ${voices.length}`;
    }

    // --- Gestes, dans la liste comme dans la fiche ----------------------------------------------------------------------

    const canRewrite = (proposal) => opts.canManage(proposal) && proposal.status !== 'accepted' && !proposal.archivedAt;

    async function loadDocuments() {
      documents = new Map((await opts.listDocuments()).map((doc) => [doc.id, doc]));
    }

    async function compose(values = {}) {
      [voters] = await Promise.all([opts.loadVoters(), loadDocuments()]);
      await sheet.compose('proposal', values);
    }

    /** Modifier ouvre un brouillon : les validateurs ne reçoivent que le texte terminé. */
    const rewrite = ({ id, title, type, content, importance, validators, rule, dueDate, docIds }) => compose({ id, title, type, content, importance: normalizeImportance(importance), validators, rule, dueDate, docIds });

    async function remove(proposal) {
      const shown = sheet.getShown();
      const removed = await api.removeLater(proposal.id);
      if (removed.ok && shown?.id === proposal.id) await sheet.close();
      return offer('Proposition supprimée', removed);
    }

    const setArchived = async (proposal, archivedAt, message) => offer(message, await api.update(proposal.id, { archivedAt }));

    const actionsOf = (proposal) => (opts.canManage(proposal) ? [
      ...(canRewrite(proposal) ? [['edit', 'Modifier', () => rewrite(proposal)]] : []),
      proposal.archivedAt ? ['unarchive', 'Désarchiver', () => setArchived(proposal, null, 'Proposition désarchivée')]
        : ['archive', isOpen(proposal) ? 'Retirer' : 'Archiver', () => setArchived(proposal, Date.now(), isOpen(proposal) ? 'Proposition retirée' : 'Proposition archivée')],
      null, ['delete', 'Supprimer', () => remove(proposal), true]
    ] : []);

    async function answer(proposal, value) {
      const field = document.getElementById('side-reason');
      const reason = field.value.trim();
      if (value !== 'yes' && !reason) {
        opts.notify(value === 'no' ? 'Dites pourquoi vous refusez' : 'Écrivez la précision attendue');
        field.focus();
        return;
      }
      await offer('Avis envoyé', await api.answer(proposal.id, { value, reason }));
    }

    // --- Suites d'une proposition acceptée --------------------------------------------------------------------------------

    const link = ({ id, refs }, ref) => api.update(id, { refs: [...refs, ref] });

    /** Crée l'élément, garde son lien ; « Annuler » défait les deux. */
    async function follow(proposal, message, created, ref, undoCreation) {
      if (!created.ok) return;
      const linked = await link(proposal, ref);
      await offer(message, { ok: true, undo: async () => { await linked.undo?.(); return undoCreation(); } });
    }

    const FOLLOW_UPS = {
      async task(proposal) {
        const { title, content } = proposal;
        const created = await opts.tasksApi.create({ title, description: content, sharingMode: 'private' });
        await follow(proposal, 'Tâche créée, hors projet', created, { type: 'task', id: created.ref, label: title }, () => opts.tasksApi.remove(created.ref));
      },
      project: (proposal) => opts.composeProject({ name: proposal.title, description: opts.toHtml(proposal.content) }, async (projectId, label) => {
        await link(proposal, { type: 'project', id: projectId, label });
      }),
      async post(proposal) {
        const { id, title, content } = proposal;
        const created = await opts.postsApi.create({ title: `Proposition acceptée : ${title}`, content: opts.toHtml(content), importance: normalizeImportance(proposal.importance), refs: [{ type: 'proposal', id, label: 'Voir la proposition' }] });
        await follow(proposal, 'Annoncée dans le Fil d’info', created, { type: 'post', id: created.post?.postId, label: 'Information du Fil d’info' }, () => created.undo());
      }
    };
    const FOLLOW_UP_NAMES = [['task', 'Créer une tâche', 'task_alt'], ['project', 'Créer un projet', 'folder'], ['post', 'Annoncer dans le Fil d’info', 'campaign']];

    // --- Rubrique ---------------------------------------------------------------------------------------------------------

    const rankOf = (item) => (item.isAwaited ? 0 : item.isMine && item.status === 'question' ? 1 : isOpen(item) ? 2 : 3);

    function createSection(sharedTools) {
      tools = sharedTools;
      section = {
        key: 'proposals', root: 'global-proposals-section', content: 'proposals-list', word: 'proposition', suffix: 'e', title: 'Propositions', create: 'Nouvelle proposition', search: 'Rechercher une proposition',
        views: [], viewId: () => '', getView: () => '', setView() {},
        sort: 'todo',
        sorts: {
          todo: ['À traiter d’abord', (a, b) => rankOf(a) - rankOf(b) || (b.decidedAt || b.textAt) - (a.decidedAt || a.textAt)],
          recent: ['Plus récentes', (a, b) => b.createdAt - a.createdAt],
          name: ['Nom', (a, b) => tools.byName(a.title, b.title)]
        },
        idOf: ({ id }) => id,
        nameOf: ({ title }) => title,
        texts: (item) => [item.title, item.content, authorOf(item), labelOf(TYPES, item.type), ...item.voices.flatMap(({ label, answer }) => [label, answer?.reason])],
        quickFilters: () => [
          ['todo', `À valider par moi (${section.items.filter(({ isAwaited }) => isAwaited).length})`, ({ isAwaited }) => isAwaited],
          ['mine', 'Mes propositions', ({ isMine }) => isMine],
          ['open', 'En cours', isOpen, 'decided'],
          ['decided', 'Décidées', (item) => !isOpen(item), 'open']
        ],
        filters: () => [
          ['type', 'Type', TYPES, ({ type }, value) => type === value],
          ['status', 'Statut', STATUSES, ({ status }, value) => status === value]
        ],
        summarize: (items) => `${countOf(items.filter(isOpen).length, 'proposition')} en cours`,
        emptyTitle: 'Une idée à faire valider ?',
        emptyText: 'Une façon de travailler, une évolution d’un logiciel : écrivez-la, choisissez qui la valide, et suivez les réponses ici.',
        emptyButton: 'Nouvelle proposition',
        sharedKind: 'proposal',
        load,
        isArchived: ({ archivedAt }) => Boolean(archivedAt),
        describeArchive: (item) => `${isOpen(item) ? 'Retirée avant décision' : labelOf(STATUSES, item.status)}, ${authorOf(item)}`,
        canRestore: opts.canManage,
        restore: (item) => setArchived(item, null, 'Proposition désarchivée'),
        canDelete: opts.canManage,
        remove,
        render: renderList,
        open: ({ id }) => sheet.open('proposal', id),
        startNew: () => compose(),
        itemActions: (item) => [['open_in_full', 'Ouvrir', () => sheet.open('proposal', item.id)], ...actionsOf(item)],
        pageActions: () => [['help', 'Aide', opts.openHelp]]
      };
      return section;
    }

    function renderList(items) {
      const { html, more } = tools.renderLimited(section, items, 'proposals', 50, renderRow);
      return `<section class="panel home-block"><div class="register-row is-titles"><span>Proposition</span><span>Statut</span><span class="is-wide">Avis</span><span class="is-wide">Réponse avant</span><span class="is-wide">Envoyée</span><span></span></div>${html}</section>${more}`;
    }

    function renderRow(item) {
      const [id, name] = [escapeHtml(item.id), escapeHtml(item.title)];
      const isLate = isOpen(item) && item.dueDate && item.dueDate < today();
      return `<article class="register-row" data-item="${id}"><div class="project-task-main"><button type="button" class="project-task-title" data-act="open" data-focus="open:${id}">${name}</button>
        <p class="list-details"><span>${labelOf(TYPES, item.type)}</span>${importanceBadge(item.importance)}<span>${escapeHtml(authorOf(item))}</span>${item.isAwaited ? `<strong>${icon('how_to_vote')} Votre avis est attendu</strong>` : ''}</p></div>
        ${tag(STATUSES, item.status)}<span class="is-wide">${escapeHtml(describeProgress(item))}</span><span class="is-wide${isLate ? ' is-late' : ''}">${item.dueDate ? formatDay(`${item.dueDate}T00:00`) : ''}</span>
        <span class="is-wide">${new Date(item.textAt).toLocaleDateString('fr-FR')}</span>${tools.menuButtonHtml(section, 'item-menu', item.id, name)}</article>`;
    }

    // --- Fiche : lire et répondre -----------------------------------------------------------------------------------------

    const paragraph = (text) => `<p class="side-note">${escapeHtml(text)}</p>`;
    const isPerson = ({ key }) => key.startsWith('user:') || key.startsWith('agent:');

    function renderVoice(voice) {
      const { label, answer: given, former } = voice;
      const shown = given || former;
      const who = shown && [!isPerson(voice) && authorOf(shown), `le ${formatDay(shown.updatedAt)}`].filter(Boolean).join(', ');
      const details = [former && `Avant la modification : ${GIVEN[former.value].toLowerCase()}`, who].filter(Boolean).join(', ');
      return `<li>${icon(isPerson(voice) ? 'person' : 'groups')}<div class="project-task-main">${escapeHtml(label)}${details ? `<p class="list-details">${escapeHtml(details)}</p>` : ''}${shown?.reason ? paragraph(shown.reason) : ''}</div>
        ${given ? `<span class="flow-tag${ANSWERS.find(([key]) => key === given.value)[3]}">${GIVEN[given.value]}</span>` : '<span class="flow-tag">En attente</span>'}</li>`;
    }

    function renderAnswer({ mine }, ui) {
      if (!mine.length) return '';
      const given = mine.find((voice) => voice.answer)?.answer;
      const units = mine.filter((voice) => !isPerson(voice)).map(({ label }) => label);
      const form = `${units.length ? `<p class="task-sheet-empty">Votre réponse engage ${escapeHtml(units.join(', '))}.</p>` : ''}
        ${ui.field('reason', 'Motif, demandé pour une précision ou un refus', `<textarea class="project-input" id="side-reason" rows="2">${escapeHtml(given?.reason || '')}</textarea>`)}
        <div class="project-tools">${ANSWERS.map(([value, label, name]) => `<button type="button" class="${value === 'yes' ? 'btn-primary project-main-btn' : 'project-chip'}" data-act="answer" data-value="${value}">${value === 'yes' ? label : `${icon(name)}<span>${label}</span>`}</button>`).join('')}</div>`;
      return given ? `<section class="home-block">${ui.folded('change', 'Changer d’avis', `<div class="side-fields">${form}</div>`)}</section>` : ui.block('Votre avis', form);
    }

    function renderFollowUps(proposal, ui) {
      const { refs, status } = proposal;
      if (status !== 'accepted' || !(refs.length || opts.canManage(proposal))) return '';
      const iconOf = (type) => FOLLOW_UP_NAMES.find(([key]) => key === type)?.[2] || 'link';
      const rows = refs.map((ref, index) => `<li>${icon(iconOf(ref.type))}<div class="project-task-main">${ui.textButton(escapeHtml(ref.label), `data-act="open-ref" data-index="${index}"`)}</div></li>`).join('');
      const buttons = opts.canManage(proposal) && !proposal.archivedAt ? `<div class="sheet-additions">${FOLLOW_UP_NAMES.map(([type, label, name]) => `<button type="button" class="project-chip" data-act="follow" data-value="${type}">${icon(name)}<span>${label}</span></button>`).join('')}</div>` : '';
      return ui.block('Suite donnée', `${rows ? `<ul class="side-rows">${rows}</ul>` : ''}${buttons}`);
    }

    function renderReading(proposal, ui) {
      const files = proposal.docIds.map((id) => documents.get(id)).filter(Boolean).map(({ id, name, size }) => `<li>${icon('description')}<div class="project-task-main">${ui.textButton(escapeHtml(name || 'Document'), `data-act="open-file" data-value="${escapeHtml(id)}"`)}<p class="list-details">${escapeHtml(opts.formatFileSize(size))}</p></div></li>`).join('');
      const details = [labelOf(TYPES, proposal.type), authorOf(proposal), `le ${formatDay(proposal.textAt)}`, proposal.dueDate && isOpen(proposal) && `réponse souhaitée avant le ${formatDay(`${proposal.dueDate}T00:00`)}`].filter(Boolean).join(', ');
      const advice = proposal.isMine && ['question', 'refused'].includes(proposal.status) && !proposal.archivedAt ? '<p class="task-sheet-empty">Modifiez la proposition pour répondre : chacun redonnera son avis.</p>' : '';
      return `${ui.block('', `<div class="project-tools">${tag(STATUSES, proposal.status)}${importanceBadge(proposal.importance)}${canRewrite(proposal) ? `<div class="project-tools-end">${ui.textButton('Modifier', 'data-act="rewrite"')}</div>` : ''}</div><p class="list-details">${escapeHtml(details)}</p>${proposal.content ? paragraph(proposal.content) : ''}${files ? `<ul class="side-rows">${files}</ul>` : ''}`)}
        ${renderAnswer(proposal, ui)}
        ${ui.block('Validation', `<p class="task-sheet-empty">${labelOf(RULES, proposal.rule)}</p><ul class="side-rows">${proposal.voices.map(renderVoice).join('')}</ul>${advice}`)}
        ${renderFollowUps(proposal, ui)}`;
    }

    // --- Fiche : écrire ---------------------------------------------------------------------------------------------------

    function renderWriting(draft, ui) {
      const pills = draft.validators.map(({ key, label }) => `<li><span>${escapeHtml(label)}</span><button type="button" data-act="drop-validator" data-value="${escapeHtml(key)}" aria-label="Retirer ${escapeHtml(label)}">${icon('close')}</button></li>`).join('');
      const free = voters.filter(({ key }) => !draft.validators.some((item) => item.key === key)).map(({ label }) => label);
      const kept = draft.docIds.map((id) => documents.get(id)).filter(Boolean).map(({ id, name, sharingMode, sourceProjectId }) => `<li>${icon('description')}<div class="project-task-main">${escapeHtml(name || 'Document')}${sharingMode === 'shared' || sourceProjectId ? '' : `<p class="list-details">Visible par vous seul : les validateurs ne le verront pas. ${ui.textButton('Partager avec l’équipe', `data-act="share-file" data-value="${escapeHtml(id)}"`)}</p>`}</div>${ui.iconButton('close', 'Retirer', `data-act="drop-file" data-value="${escapeHtml(id)}"`)}</li>`).join('');
      const waiting = opts.isShareable() ? '' : '<p class="task-sheet-empty" role="status">Vos collègues la recevront quand ce poste sera relié à un dossier partagé protégé par un mot de passe d’équipe.</p>';
      return `${ui.block('', `${waiting}${draft.id ? '<p class="task-sheet-empty">Les avis déjà donnés seront redemandés si le texte, les documents ou les validateurs changent.</p>' : ''}${ui.choice('type', 'Type', TYPES)}${ui.choice('importance', 'Importance', IMPORTANCE_LEVELS)}${ui.area('content', 'Ce que vous proposez', 'Le problème, la solution, ce que cela change')}`)}
        ${ui.block('Qui valide', `${pills ? `<ul class="sheet-pills">${pills}</ul>` : ''}<input class="project-input" id="side-validators" data-input="validator" list="side-validators-list" placeholder="Un agent, une personne, un groupe, un service ou une communauté" aria-label="Ajouter un validateur" autocomplete="off">${ui.datalist('validators', free)}
          <p class="task-sheet-empty">Un agent répond en son nom ; la première personne qui répond au nom d’un groupe, d’un service ou d’une communauté engage l’unité.</p><div class="side-pair">${ui.choice('rule', 'Décision', RULES)}${ui.text('dueDate', 'Réponse souhaitée avant', { type: 'date' })}</div>`)}
        ${ui.block('Documents', `${kept ? `<ul class="side-rows">${kept}</ul>` : ''}${ui.chosenFiles(draft.files)}${ui.fileZone}`)}`;
    }

    function addValidator(draft, field) {
      const label = field.value.trim();
      field.value = '';
      if (!label) return;
      const found = voters.find((item) => opts.simplify(item.label) === opts.simplify(label));
      if (!found) opts.notify('Choisissez dans la liste');
      else if (!found.count) opts.notify(`Personne d’autre que vous ne peut répondre pour « ${found.label} » : reliez d’abord ses agents à leur compte, dans Workflow`);
      else if (!draft.validators.some(({ key }) => key === found.key)) draft.validators = [...draft.validators, { key: found.key, label: found.label }];
      void sheet.refresh();
    }

    async function save({ files, id, ...values }) {
      const write = (docIds) => (id ? api.update(id, { ...values, docIds }) : api.create({ ...values, docIds }));
      const result = files.length ? await sheet.saveWithFiles(files, DOCS_PLACE, (ids) => write([...values.docIds, ...ids])) : await write(values.docIds);
      if (opts.isShown()) void tools.render(section);
      return result;
    }

    sheet.addTypes({
      proposal: {
        label: 'Proposition', newLabel: 'Nouvelle proposition', placeholder: 'Ce que vous proposez, en quelques mots', nameKey: 'title', createLabel: 'Envoyer', createdMessage: 'Proposition envoyée',
        footText: 'Un titre et un validateur suffisent.',
        canEdit: ({ status }) => !status, // une proposition envoyée se modifie par un brouillon
        nameOf: ({ title }) => title,
        blank: () => ({ title: '', type: 'business', content: '', importance: 'normal', validators: [], rule: 'all', dueDate: '', docIds: [], files: [] }),
        check: ({ title, validators }) => (!title ? ['name', 'Donnez un titre'] : !validators.length ? ['validators', 'Choisissez qui valide'] : null),
        async load(id) {
          const [items] = await Promise.all([load(), loadDocuments()]);
          return items.find((item) => item.id === id);
        },
        render: (record, ui) => (ui.isNew() ? renderWriting : renderReading)(record, ui),
        menu: actionsOf,
        create: save,
        actions: {
          rewrite: (proposal) => void rewrite(proposal),
          answer: (proposal, { dataset }) => void answer(proposal, dataset.value),
          follow: (proposal, { dataset }) => void FOLLOW_UPS[dataset.value](proposal),
          'open-ref': ({ refs }, { dataset }) => void opts.openReference(refs[Number(dataset.index)]),
          'open-file': (_, { dataset }) => void opts.openDocument(dataset.value),
          'drop-validator'(draft, { dataset }) {
            draft.validators = draft.validators.filter(({ key }) => key !== dataset.value);
            void sheet.refresh();
          },
          async 'share-file'(draft, { dataset }) {
            const shared = await opts.shareDocument(dataset.value);
            const reload = async () => { await loadDocuments(); await sheet.refresh(); };
            if (shared.ok) opts.offerUndo('Document partagé avec l’équipe', shared, reload);
            await reload();
          },
          'drop-file'(draft, { dataset }) {
            draft.docIds = draft.docIds.filter((id) => id !== dataset.value);
            void sheet.refresh();
          }
        },
        inputs: { validator: addValidator }
      }
    });

    /** Prévient d'une proposition à valider et, son auteur, d'une décision ou d'une précision demandée. `received` : `[{ kind, record }]`. */
    async function announce(received) {
      const items = await load();
      received.forEach(({ kind, record }) => {
        const item = items.find(({ id }) => id === (kind === 'answer' ? record.proposalId : record.id));
        if (!item || item.archivedAt) return;
        const tell = (title, body, key) => opts.announce(title, body, {
          targetView: 'proposals', targetType: 'proposal', targetId: item.id, linkLabel: 'Ouvrir la proposition',
          actorUserId: record.createdBy, actorName: authorOf(record), dedupeKey: `proposal:${item.id}:${item.textAt}:${key}`
        });
        if (kind === 'proposal' && item.isAwaited) tell('Proposition à valider', `${authorOf(item)} propose « ${item.title} ».`, 'ask');
        if (kind !== 'answer' || !item.isMine || record.textAt !== item.textAt) return;
        if (record.value === 'question') tell('Précision demandée', `« ${item.title} » : ${record.reason}`, `question:${record.updatedAt}`);
        else if (!isOpen(item)) tell(`Proposition ${labelOf(STATUSES, item.status).toLowerCase()}`, `« ${item.title} »${record.value === 'no' ? ` : ${record.reason}` : ''}`, item.status);
      });
    }

    return {
      createSection, compose, announce,
      open: (id) => sheet.open('proposal', id),
      countAwaited: async () => ((await api.list()).some((item) => isOpen(item) && !item.archivedAt) ? (await load()).filter(({ isAwaited }) => isAwaited).length : 0)
    };
  }

  global.TaskMDAProposals = { createModule, readState, listMyVoices, clean, TEXT_FIELDS };
}(window));
