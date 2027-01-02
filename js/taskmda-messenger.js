/**
 * Messagerie : les conversations à gauche (toute l'équipe, groupes, personnes, projets), les messages à droite.
 * La rubrique s'ajoute à `taskmda-lists.js`, qui fournit l'en-tête, la recherche et les menus. Tout passe par NexusAPI.
 */
(function (global) {
  'use strict';

  const { countOf, icon } = global.TaskMDAProjectScreen;
  const { describeDay, describeMoment, formatTime } = global.TaskMDAFeed;
  const PROJECT_PREFIX = 'project:';
  const PAGE_SIZE = 60;
  const FOUND_SIZE = 20;
  const SAME_BLOCK_MS = 10 * 60 * 1000;
  const KIND_ICONS = { team: 'groups', group: 'group', project: 'folder' };
  const SKELETON = `<div class="messenger" id="messenger">
    <section class="panel messenger-side" aria-label="Conversations"><div class="messenger-list" data-zone="list"></div></section>
    <section class="panel messenger-talk" aria-label="Conversation">
      <p class="messenger-none">Choisissez une conversation, ou écrivez un nouveau message.</p>
      <header class="messenger-head" data-zone="head"></header>
      <div class="messenger-thread" data-zone="thread" tabindex="0" role="log" aria-label="Messages"></div>
      <div class="messenger-write">
        <div data-zone="context"></div>
        <div class="messenger-box">
          <button type="button" class="project-icon-btn" data-act="attach" aria-label="Joindre des fichiers" title="Joindre des fichiers">${icon('attach_file')}</button>
          <textarea id="messenger-text" rows="1"></textarea>
          <button type="button" class="project-icon-btn" data-act="emojis" popovertarget="messenger-emojis" aria-label="Ajouter un émoji" title="Ajouter un émoji">${icon('mood')}</button>
          <button type="button" class="btn-primary messenger-send" data-act="send" aria-label="Envoyer" title="Envoyer (Entrée)">${icon('send')}</button>
        </div>
        <input type="file" id="messenger-files" class="hidden" multiple aria-label="Fichiers à joindre">
      </div>
    </section>
    <div id="messenger-emojis" class="popup-menu messenger-emojis" popover></div></div>`;

  const byId = (id) => document.getElementById(id);
  const zone = (name) => byId('messenger').querySelector(`[data-zone="${name}"]`);

  function createModule(opts) {
    const { api, escapeHtml, isMe } = opts;
    let tools = null;
    let section = null;
    let currentId = opts.teamId;
    let isOpen = false; // sur un petit écran : la conversation remplace la liste
    let newSince = 0; // les messages reçus depuis cette date suivent le repère « Nouveaux messages »
    let shownLimit = PAGE_SIZE;
    let targetId = ''; // message mis en évidence
    let replyId = '';
    let editedId = '';
    let scrollTo = 'bottom'; // au prochain affichage : 'bottom', 'new' ou l'identifiant d'un message
    let isSending = false;
    const started = new Map(); // conversations ouvertes pendant la session, même sans message
    const joined = new Map(); // fichiers à envoyer, par conversation
    let drafts = {};
    let draftsOwner = '';
    let draftTimer = null;

    // --- Données -------------------------------------------------------------------------------------------------------

    /** Un message de projet et un message hors projet n'ont pas les mêmes champs. */
    function describeMessage(record, projectId = '', state = null) {
      const authorId = projectId ? record.author : record.fromUserId;
      const at = Number(projectId ? record.timestamp : record.createdAt) || 0;
      const raw = record.editedAt ? String(record.content || '').replace(/\s*\(modifi[eé]\)\s*$/i, '') : String(record.content || '');
      return {
        id: String(record.messageId), projectId, record, authorId,
        author: opts.getUserName(authorId, projectId ? record.authorName : record.fromName),
        // Un message écrit hors connexion peut arriver bien après sa date : « lu » et « vidé » se jugent à son arrivée ici.
        at, arrivedAt: record.receivedAt || at,
        isMine: isMe(authorId), raw, text: opts.toPlainText(raw),
        files: record.attachments || [], replyTo: record.replyTo?.messageId ? record.replyTo : null,
        reactions: Object.entries(opts.normalizeReactions(record.reactions)),
        isEdited: Boolean(record.editedAt), canManage: opts.canManage(record, state)
      };
    }

    const describePerson = (userId, name) => ({ id: opts.getDirectId(userId), kind: 'person', peerId: userId, memberIds: [userId], name: opts.getUserName(userId, name) });
    const describeGroup = (id, memberIds, record) => ({ id, kind: 'group', memberIds: memberIds.filter((userId) => !isMe(userId)), name: opts.getGroupName(memberIds, record) });

    function describeConversation(record) {
      const { conversationId: id } = record;
      if (id === opts.teamId) return { id };
      if (opts.isGroup(id)) return describeGroup(id, opts.getRecipients(record), record);
      const isSent = isMe(record.fromUserId);
      const peerId = isSent ? record.toUserId : record.fromUserId;
      return id && !isMe(peerId) ? { ...describePerson(peerId, isSent ? record.toName : record.fromName), id } : null;
    }

    /** Conversations visibles, avec leurs messages du plus ancien au plus récent. */
    async function loadConversations(knownPeople = null) {
      const [records, states, people] = await Promise.all([api.list(), opts.loadProjects(), knownPeople || opts.loadPeople()]);
      const found = new Map();
      const add = (conversation) => {
        if (!found.has(conversation.id)) found.set(conversation.id, { ...conversation, messages: [] });
        return found.get(conversation.id);
      };
      add({ id: opts.teamId, kind: 'team', memberIds: [], name: 'Toute l’équipe' });
      // Le message le plus récent donne son nom à un groupe.
      [...records].sort((a, b) => b.createdAt - a.createdAt).forEach((record) => {
        const conversation = describeConversation(record);
        if (conversation) add(conversation).messages.push(describeMessage(record));
      });
      started.forEach(add);
      people.filter(({ userId }) => !isMe(userId)).forEach(({ userId, name, choice }) => { add(describePerson(userId, name)).name = choice; });
      states.forEach((state) => {
        const { projectId, name } = state.project;
        const id = `${PROJECT_PREFIX}${projectId}`;
        const messages = opts.applyPending(projectId, state.messages || []).map((record) => describeMessage(record, projectId, state)).filter(({ arrivedAt }) => arrivedAt > opts.getCleared(id));
        if (!messages.length && state.project.sharingMode === 'private') return;
        add({
          id, kind: 'project', projectId, state, name: name || 'Projet',
          memberIds: state.members.map(({ userId }) => userId).filter((userId) => !isMe(userId)), canSend: opts.canSendToProject(state)
        }).messages = messages;
      });
      return [...found.values()].filter((conversation) => !opts.isHidden(conversation)).map(finish);
    }

    function finish(conversation) {
      conversation.messages.sort((a, b) => a.at - b.at);
      const received = conversation.messages.filter(({ isMine }) => !isMine);
      const lastRead = opts.getLastRead(conversation.id);
      return Object.assign(conversation, {
        last: conversation.messages.at(-1), lastReceived: received.at(-1), at: conversation.messages.at(-1)?.at || 0,
        arrivedAt: conversation.messages.reduce((latest, { arrivedAt }) => Math.max(latest, arrivedAt), 0),
        lastRead, unread: received.filter(({ arrivedAt }) => arrivedAt > lastRead).length
      });
    }

    const findConversation = (id) => section.items.find((conversation) => conversation.id === id);
    const getCurrent = () => findConversation(currentId);
    const findMessage = (id) => getCurrent()?.messages.find((message) => message.id === id);
    const targetOf = ({ id, projectId }) => ({ messageId: id, ...(projectId ? { projectId } : {}) });
    const isNarrow = () => document.querySelector('.content').clientWidth <= 700; // liste ou conversation, pas les deux ; même seuil que la feuille de style

    /** La conversation affichée est lue ; un repère garde la place des nouveaux messages. */
    function markShownRead() {
      const conversation = getCurrent();
      if (conversation?.unread && (isOpen || !isNarrow())) {
        newSince ||= conversation.lastRead || 1;
        markRead(conversation);
      }
      opts.showUnread(countUnread(section.items));
    }

    function markRead(conversation) {
      opts.setLastRead(conversation.id, conversation.arrivedAt);
      Object.assign(conversation, { lastRead: conversation.arrivedAt, unread: 0 });
    }

    const countUnread = (conversations) => conversations.reduce((count, { unread }) => count + unread, 0);

    // --- Brouillons : un par conversation, chiffrés sur ce poste --------------------------------------------------------

    async function loadDrafts() {
      if (draftsOwner === opts.getUserId()) return;
      drafts = await opts.readDrafts();
      draftsOwner = opts.getUserId();
    }

    function setDraft(id, text) {
      if (text.trim()) drafts[id] = text;
      else delete drafts[id];
      clearTimeout(draftTimer);
      draftTimer = setTimeout(() => void opts.saveDrafts(drafts), 400);
    }

    // --- Affichage -----------------------------------------------------------------------------------------------------

    const describeShort = (time) => (describeDay(time) === 'Aujourd’hui' ? formatTime(time) : describeDay(time, { day: 'numeric', month: 'short' }));
    const describeText = ({ text, files }) => text || (files.length > 1 ? countOf(files.length, 'fichier') : files[0]?.name || 'Image');
    const button = (act, value, symbol, label, className = 'project-icon-btn') => `<button type="button" class="${className}" data-act="${act}" data-value="${escapeHtml(value)}" data-focus="${act}:${escapeHtml(value)}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${icon(symbol)}</button>`;
    const menuButton = (act, value, symbol, label, menu = 'messages-menu') => button(act, value, symbol, label).replace('<button', `<button popovertarget="${menu}"`);

    const renderPerson = (userId, name) => `<span class="messenger-avatar">${opts.renderPeople([{ userId, name }], 1)}</span>`;
    const renderAvatar = ({ kind, peerId, name }) => (kind === 'person' ? renderPerson(peerId, name) : `<span class="messenger-avatar is-place" aria-hidden="true">${icon(KIND_ICONS[kind])}</span>`);

    function renderPreview(conversation) {
      const { id, kind, last } = conversation;
      if (drafts[id] && id !== currentId) return `<b class="messenger-draft">Brouillon :</b> ${escapeHtml(drafts[id])}`;
      if (!last) return kind === 'project' ? 'Discussion du projet' : 'Aucun message';
      const who = last.isMine ? 'Vous : ' : kind === 'person' ? '' : `${last.author.split(' ')[0]} : `;
      return escapeHtml(`${who}${describeText(last)}`);
    }

    function renderConversation(conversation) {
      const { id, name, unread, at } = conversation;
      return `<button type="button" class="messenger-row${unread ? ' is-unread' : ''}" id="messenger-row-${escapeHtml(id)}" data-act="conversation" data-value="${escapeHtml(id)}" data-focus="conversation:${escapeHtml(id)}"${id === currentId ? ' aria-current="true"' : ''}>
        ${renderAvatar(conversation)}<span class="messenger-row-text"><strong>${escapeHtml(name)}</strong><span>${renderPreview(conversation)}</span></span>
        <span class="messenger-row-end">${at ? describeShort(at) : ''}${unread ? `<b class="messenger-badge" aria-label="${unread > 1 ? `${unread} messages non lus` : '1 message non lu'}">${unread > 99 ? '99+' : unread}</b>` : ''}</span></button>`;
    }

    function renderFound(query) {
      if (!query) return '';
      const found = section.items.flatMap((conversation) => conversation.messages.filter((message) => opts.matchesQuery([message.text, ...message.files.map(({ name }) => name)], query)).map((message) => ({ conversation, message })))
        .sort((a, b) => b.message.at - a.message.at);
      const rows = found.slice(0, FOUND_SIZE).map(({ conversation, message }) => `<button type="button" class="messenger-found" id="messenger-found-${escapeHtml(message.id)}" data-act="found" data-value="${escapeHtml(message.id)}" data-conversation="${escapeHtml(conversation.id)}">
        <b>${escapeHtml(message.author)}, ${describeShort(message.at).toLowerCase()}</b><span>${escapeHtml(`${conversation.name} : ${describeText(message)}`)}</span></button>`).join('');
      const rest = found.length > FOUND_SIZE ? `<p id="messenger-found-rest">Les ${FOUND_SIZE} plus récents sur ${found.length}. Précisez votre recherche pour voir les autres.</p>` : '';
      return `<h3 id="messenger-found-title">Messages</h3>${rows || '<p id="messenger-found-none">Aucun message ne correspond.</p>'}${rest}`;
    }

    /** Sans recherche, seules les conversations commencées sont proposées. */
    function renderList(conversations) {
      const query = tools.readQuery(section);
      const shown = conversations.filter(({ id, kind, last }) => query || last || drafts[id] || kind === 'team' || id === currentId || started.has(id) || (kind === 'project' && section.quick.has('projects')));
      return `${shown.map(renderConversation).join('') || '<p id="messenger-none">Aucune conversation ne correspond.</p>'}${renderFound(query)}`;
    }

    function describeConversationMembers({ kind, memberIds }) {
      if (kind === 'team') return 'Toutes les personnes connues';
      if (kind === 'person') return 'Message privé';
      if (kind === 'project') return `Discussion du projet, ${countOf(memberIds.length + 1, 'membre')}`;
      return `Vous, ${memberIds.map((userId) => opts.getUserName(userId, '')).join(', ')}`;
    }

    function renderHead(conversation) {
      return `${button('back', '', 'arrow_back', 'Revenir aux conversations', 'project-icon-btn messenger-back')}${renderAvatar(conversation)}
        <div><h3>${escapeHtml(conversation.name)}</h3><p>${escapeHtml(describeConversationMembers(conversation))}</p></div>
        ${conversation.kind === 'project' ? tools.textButton('Ouvrir le projet', 'data-act="project"') : ''}${menuButton('conversation-menu', conversation.id, 'more_horiz', 'Actions sur la conversation')}`;
    }

    function renderReply({ replyTo }, conversation) {
      if (!replyTo) return '';
      const label = escapeHtml(`${replyTo.authorName || 'Message'} : ${replyTo.excerpt || ''}`);
      if (conversation.messages.some(({ id }) => id === String(replyTo.messageId))) return `<button type="button" class="messenger-quote" data-act="jump" data-value="${escapeHtml(replyTo.messageId)}">${label}</button>`;
      return `<span class="messenger-quote">${opts.getCleared(conversation.id) ? label : 'Message supprimé'}</span>`;
    }

    function renderEditor({ id, raw }) {
      return `<textarea id="messenger-edit" rows="2" aria-label="Modifier le message">${escapeHtml(raw)}</textarea>
        <span class="messenger-edit-end"><button type="button" class="btn-primary project-main-btn" data-act="edit-save" data-value="${escapeHtml(id)}">Enregistrer</button>${tools.textButton('Annuler', 'data-act="edit-end"')}</span>`;
    }

    function renderReactions({ id, reactions }) {
      if (!reactions.length) return '';
      return `<div class="messenger-reactions">${reactions.map(([emoji, userIds]) => `<button type="button" data-act="react" data-value="${escapeHtml(id)}" data-emoji="${escapeHtml(emoji)}" data-focus="react:${escapeHtml(id + emoji)}" aria-pressed="${userIds.some(isMe)}" title="${escapeHtml(userIds.map((userId) => opts.getUserName(userId, '')).join(', '))}">${escapeHtml(emoji)} ${userIds.length}</button>`).join('')}</div>`;
    }

    function renderMessage(message, conversation, isNext) {
      const id = escapeHtml(message.id);
      const isEdited = message.id === editedId;
      const about = `de ${message.author}, ${formatTime(message.at)}`;
      message.html ??= opts.renderText(message.record);
      const content = isEdited ? renderEditor(message)
        : `${renderReply(message, conversation)}<div class="markdown-content">${message.html}</div>${opts.renderFiles(message.files)}`;
      return `<article class="messenger-message${message.isMine ? ' is-mine' : ''}${isNext ? '' : ' is-first'}${message.id === targetId ? ' is-target' : ''}" id="messenger-message-${id}">
        ${isNext ? '<span></span>' : renderPerson(message.authorId, message.author)}
        <div>${isNext ? '' : `<p class="messenger-author"><strong>${escapeHtml(message.isMine ? 'Vous' : message.author)}</strong> <time title="${describeMoment(message.at)}">${formatTime(message.at)}</time></p>`}
          <div class="messenger-bubble">${content}</div>${message.isEdited ? '<p class="messenger-edited">Modifié</p>' : ''}${renderReactions(message)}</div>
        ${isEdited ? '' : `<div class="messenger-tools">${conversation.canSend === false ? '' : `${button('reply', message.id, 'reply', `Répondre au message ${about}`)}${menuButton('reactions', message.id, 'add_reaction', `Réagir au message ${about}`, 'messenger-emojis')}`}${menuButton('message-menu', message.id, 'more_horiz', `Actions sur le message ${about}`)}</div>`}</article>`;
    }

    function renderThread(conversation) {
      const { messages } = conversation;
      if (!messages.length) return '<p class="messenger-empty">Aucun message. Écrivez le premier.</p>';
      const hidden = Math.max(0, messages.length - shownLimit);
      let day = '';
      let previous = null;
      let isNewShown = false;
      const blocks = messages.slice(hidden).map((message) => {
        const label = describeDay(message.at);
        let marks = '';
        if (label !== day) {
          day = label;
          previous = null;
          marks = `<p class="messenger-mark" id="messenger-day-${opts.toYmd(new Date(message.at))}">${label}</p>`;
        }
        if (newSince && !isNewShown && !message.isMine && message.arrivedAt > newSince) {
          isNewShown = true;
          previous = null;
          marks += '<p class="messenger-mark is-new" id="messenger-new">Nouveaux messages</p>';
        }
        const isNext = previous?.authorId === message.authorId && message.at - previous.at < SAME_BLOCK_MS;
        previous = message;
        return marks + renderMessage(message, conversation, isNext);
      }).join('');
      return `${hidden ? `<p class="messenger-more" id="messenger-more">${tools.textButton(`Voir les messages précédents (${hidden})`, 'data-act="earlier"')}</p>` : ''}${blocks}`;
    }

    function renderContext() {
      const reply = replyId && findMessage(replyId);
      const files = joined.get(currentId) || [];
      const issue = opts.getSharingIssue();
      return `${issue ? `<p class="task-sheet-empty" id="messenger-issue" role="status">${escapeHtml(issue)}</p>` : ''}${reply ? `<div class="messenger-quote" id="messenger-reply"><span>Réponse à ${escapeHtml(`${reply.author} : ${describeText(reply)}`)}</span>${button('reply-end', '', 'close', 'Ne plus répondre à ce message')}</div>` : ''}
        ${files.length ? `<ul class="messenger-joined" id="messenger-joined">${files.map(({ name }, index) => `<li>${icon('attach_file')}${escapeHtml(name)}${button('detach', String(index), 'close', `Retirer ${name}`)}</li>`).join('')}</ul>` : ''}`;
    }

    function patchZone(name, html) {
      const node = zone(name);
      const focused = node.contains(document.activeElement) ? document.activeElement.dataset.focus : '';
      global.TaskMDAUI.patchHtml(node, html);
      if (focused && !node.contains(document.activeElement)) node.querySelector(`[data-focus="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
    }

    /** Remplit l'écran ; ce qui s'écrit et la place dans les messages ne bougent pas. */
    function drawTalk() {
      const conversation = getCurrent();
      const root = byId('messenger');
      root.classList.toggle('is-open', isOpen && Boolean(conversation));
      root.querySelector('.messenger-talk').classList.toggle('is-none', !conversation);
      if (!conversation) return;
      const thread = zone('thread');
      const isAtBottom = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 40;
      patchZone('head', renderHead(conversation));
      patchZone('thread', renderThread(conversation));
      patchZone('context', renderContext());
      root.querySelector('.messenger-write').classList.toggle('hidden', conversation.canSend === false);
      const field = byId('messenger-text');
      if (field.dataset.conversation !== conversation.id) {
        field.dataset.conversation = conversation.id;
        field.value = drafts[conversation.id] || '';
      }
      const label = `Écrire à ${conversation.name}`;
      field.placeholder = label;
      field.setAttribute('aria-label', label);
      const target = scrollTo === 'new' ? byId('messenger-new') : scrollTo && scrollTo !== 'bottom' && byId(`messenger-message-${scrollTo}`);
      if (target) target.scrollIntoView({ block: 'center' });
      else if (scrollTo || isAtBottom) thread.scrollTop = thread.scrollHeight;
      scrollTo = '';
    }

    let listed = [];
    function drawAll() {
      patchZone('list', renderList(listed));
      drawTalk();
    }

    const redraw = () => tools.draw(section);
    const refresh = (result = {}) => opts.refresh(result);
    const focusText = () => byId('messenger-text').focus({ preventScroll: true });

    // --- Actions -------------------------------------------------------------------------------------------------------

    function select(id) {
      currentId = id;
      isOpen = true;
      newSince = 0;
      shownLimit = PAGE_SIZE;
      targetId = '';
      replyId = '';
      editedId = '';
    }

    /** Se place au message demandé, au premier non lu, ou à la fin. */
    function arrive(messageId) {
      scrollTo = newSince ? 'new' : 'bottom';
      if (messageId) reveal(messageId);
      redraw();
      if (!messageId) focusText();
    }

    function show(id, messageId = '') {
      select(id);
      markShownRead();
      arrive(messageId);
    }

    /** Un message ancien n'est pas toujours affiché. */
    function reveal(messageId) {
      const { messages } = getCurrent() || { messages: [] };
      const index = messages.findIndex(({ id }) => id === messageId);
      if (index >= 0) shownLimit = Math.max(shownLimit, messages.length - index + 10);
      targetId = messageId;
      scrollTo = messageId;
    }

    /** Ouvre une conversation depuis un autre écran ; `channel` : une personne, un groupe, un projet ou toute l'équipe. */
    async function open(channel, messageId = '') {
      const id = opts.toConversationId(channel);
      if (opts.isGroup(id)) started.set(id, describeGroup(id, opts.parseGroup(id)));
      else if (id !== opts.teamId && !id.startsWith(PROJECT_PREFIX)) started.set(id, describePerson(opts.getPeerId(id)));
      if (started.has(id)) opts.setHidden(started.get(id), false);
      select(id);
      await opts.showMessages();
      arrive(messageId);
    }

    async function send() {
      const conversation = getCurrent();
      const field = byId('messenger-text');
      const files = joined.get(currentId) || [];
      if (isSending || !conversation || !(field.value.trim() || files.length)) return;
      isSending = true;
      const text = field.value.trim();
      const reply = replyId && findMessage(replyId);
      // Le champ se libère tout de suite, pour le message suivant ; un échec y remet ce qui n'est pas parti.
      field.value = '';
      setDraft(conversation.id, '');
      joined.delete(conversation.id);
      let isSent = false;
      try {
        const attachments = files.length ? await opts.storeFiles(files, conversation.projectId) : [];
        const content = opts.filterText(text);
        if (!content && !attachments.length) return;
        const { projectId } = conversation;
        const sent = await api.send({
          content, contentHtml: '', attachments, ...(projectId ? {} : opts.getRecipientFields(conversation)),
          replyTo: reply ? { messageId: reply.id, authorName: reply.author, excerpt: opts.getExcerpt(reply.record) } : null
        }, projectId ? { projectId } : {});
        isSent = sent.ok;
        if (!isSent) return;
        if (currentId === conversation.id) {
          replyId = '';
          newSince = 0;
          targetId = '';
          scrollTo = 'bottom';
        }
        await refresh(sent);
      } catch (error) {
        opts.notify(`Message non envoyé : ${error.message}`);
      } finally {
        isSending = false;
        if (!isSent) {
          const typed = [text, drafts[conversation.id]].filter(Boolean).join('\n');
          setDraft(conversation.id, typed);
          if (field.dataset.conversation === conversation.id) field.value = typed;
          joined.set(conversation.id, [...files, ...(joined.get(conversation.id) || [])]);
          drawTalk();
        }
      }
    }

    function join(files) {
      if (!files.length || !getCurrent()) return;
      joined.set(currentId, [...(joined.get(currentId) || []), ...files]);
      patchZone('context', renderContext());
      focusText();
    }

    async function react(message, emoji) {
      const reacted = await api.react(targetOf(message), emoji);
      if (reacted.ok) await refresh(reacted);
    }

    async function saveEdit() {
      const message = findMessage(editedId);
      const text = opts.filterText(byId('messenger-edit').value.trim());
      if (text !== message.raw) {
        const saved = await api.update(targetOf(message), text);
        if (!saved.ok) return;
        editedId = '';
        opts.offerUndo('Message modifié', saved, refresh);
        await refresh(saved);
      } else endEdit();
      focusText();
    }

    function endEdit() {
      editedId = '';
      replyId = '';
      drawTalk();
    }

    async function remove(message) {
      const removed = await api.removeLater(targetOf(message));
      if (!removed.ok) return;
      if (replyId === message.id) replyId = '';
      opts.offerUndo('Message supprimé', removed, refresh);
      await refresh(removed);
    }

    function startReply(message) {
      replyId = message.id;
      editedId = '';
      drawTalk();
      focusText();
    }

    function startEdit(message) {
      editedId = message.id;
      replyId = '';
      drawTalk();
      const field = byId('messenger-edit');
      field.focus({ preventScroll: true });
      field.setSelectionRange(field.value.length, field.value.length);
    }

    /** Un geste propre à la personne, sans effet pour ses collègues ; il s'annule. */
    async function changeForMe(message, change, restore, commit = null) {
      change();
      opts.offerUndo(message, { undo: async () => { restore(); return { ok: true }; }, commit }, refresh);
      await refresh();
    }

    function markUnread({ id, lastReceived, lastRead }) {
      if (!lastReceived) {
        opts.notify('Aucun message reçu dans cette conversation');
        return undefined;
      }
      if (currentId === id) currentId = ''; // affichée, elle serait lue aussitôt
      return changeForMe('Conversation non lue', () => opts.setLastRead(id, lastReceived.arrivedAt - 1), () => opts.setLastRead(id, lastRead));
    }

    function hide(conversation) {
      const { id, arrivedAt, lastRead } = conversation;
      const wasStarted = started.get(id);
      if (currentId === id) currentId = opts.teamId;
      return changeForMe('Conversation masquée. Elle revient au prochain message.', () => {
        started.delete(id);
        opts.setHidden(conversation, true);
        opts.setLastRead(id, arrivedAt);
      }, () => {
        if (wasStarted) started.set(id, wasStarted);
        opts.setHidden(conversation, false);
        opts.setLastRead(id, lastRead);
      });
    }

    async function clear({ id, kind, name, arrivedAt, messages }) {
      if (!messages.length) {
        opts.notify('Cette conversation est déjà vide');
        return;
      }
      const own = messages.filter(({ canManage }) => canManage);
      const label = own.length === messages.length ? 'Les supprimer aussi pour tous' : `Supprimer aussi, pour tous, ${opts.isAdmin() ? 'ceux que je peux supprimer' : 'ceux que j’ai écrits'} (${own.length})`;
      const answer = await global.TaskMDAUI.ask({
        title: 'Vider la conversation', confirmLabel: 'Vider',
        text: `${countOf(messages.length, 'message')} de « ${name} ». ${kind === 'project' ? 'Ils disparaissent de votre Messagerie ; la discussion du projet les garde.' : 'Ils disparaissent de votre vue ; vos collègues les gardent.'}`,
        fields: own.length ? [{ name: 'own', label, type: 'checkbox' }] : []
      });
      if (!answer) return;
      const before = opts.getCleared(id);
      await changeForMe('Conversation vidée pour vous', () => opts.setCleared(id, arrivedAt), () => opts.setCleared(id, before), answer.own ? async () => {
        for (const message of own) await api.remove(targetOf(message));
      } : null);
    }

    function markAllRead() {
      const unread = section.items.filter((conversation) => conversation.unread).map(({ id, arrivedAt, lastRead }) => ({ id, arrivedAt, lastRead }));
      if (!unread.length) {
        opts.notify('Tout est déjà lu');
        return undefined;
      }
      const setAll = (field) => () => unread.forEach((item) => opts.setLastRead(item.id, item[field]));
      if (unread.some(({ id }) => id === currentId)) newSince = 0;
      return changeForMe('Tout est lu', setAll('arrivedAt'), setAll('lastRead'));
    }

    function showHidden() {
      const { count, restore } = opts.unhideAll();
      if (!count) {
        opts.notify('Aucune conversation masquée');
        return undefined;
      }
      return changeForMe(`${countOf(count, 'conversation')} affichée${count > 1 ? 's' : ''} à nouveau`, () => {}, restore);
    }

    async function createTask({ raw, projectId }) {
      const title = raw.split('\n')[0].slice(0, 120);
      await opts.composeTask({ title, description: raw === title ? '' : raw }, projectId);
    }

    const conversationActions = (conversation) => [
      ['mark_chat_unread', 'Marquer comme non lue', () => markUnread(conversation)],
      ...(['group', 'person'].includes(conversation.kind) ? [['visibility_off', 'Masquer la conversation', () => hide(conversation)]] : []),
      null,
      ['delete_sweep', 'Vider la conversation…', () => clear(conversation), true]
    ];

    const messageActions = (message) => [
      ...(getCurrent().canSend === false ? [] : [['reply', 'Répondre', () => startReply(message)]]),
      ...(message.raw ? [['content_copy', 'Copier le texte', () => opts.copyText(message.raw)], ['add_task', 'Créer une tâche', () => createTask(message)]] : []),
      ...(message.canManage ? [null, ['edit', 'Modifier', () => startEdit(message)], ['delete', 'Supprimer', () => remove(message), true]] : [])
    ];

    // --- Nouveau message -----------------------------------------------------------------------------------------------

    let dialog = null;

    async function compose() {
      const [people, groups] = await Promise.all([opts.loadPeople(), opts.loadGroups()]);
      const option = (name, value, label, detail, avatar) => `<label data-name="${escapeHtml(opts.normalizeSearch(`${label} ${detail}`))}"><input type="checkbox" class="project-check" name="${name}" value="${escapeHtml(value)}">${avatar}<span>${escapeHtml(label)}${detail ? ` <small>${escapeHtml(detail)}</small>` : ''}</span></label>`;
      const others = people.filter(({ userId }) => !isMe(userId));
      dialog ||= global.TaskMDAUI.createDialog('new-message', (event) => {
        if (event.target.closest('[data-all]')) dialog.querySelectorAll('[name="person"]').forEach((box) => { box.checked = true; });
      });
      dialog.innerHTML = `<form method="dialog"><h3 id="new-message-title" class="text-lg font-extrabold">Nouveau message</h3>
        <input type="search" class="project-input is-search" placeholder="Rechercher une personne ou un groupe" aria-label="Rechercher une personne ou un groupe" autofocus>
        <div class="messenger-people">${others.length ? `<h4>Personnes</h4>${others.map(({ userId, name, choice }) => option('person', userId, choice, '', renderPerson(userId, name))).join('')}` : '<p>Personne d’autre n’est encore connu sur ce poste.</p>'}
          ${groups.length ? `<h4>Groupes</h4>${groups.map(({ key, name, detail }) => option('group', key, name, detail, `<span class="messenger-avatar is-place" aria-hidden="true">${icon('group')}</span>`)).join('')}` : ''}</div>
        <p class="question-text">Plusieurs personnes se retrouvent dans une même conversation. Pour écrire à tout le monde, choisissez « Toute l’équipe » dans la liste.</p>
        <p class="question-error" role="alert"></p>
        <div class="task-export-actions">${others.length > 1 ? tools.textButton('Choisir toutes les personnes', 'data-all') : ''}
          <button type="button" class="document-removal-btn" data-close>Annuler</button>
          <button type="submit" value="ok" class="btn-primary px-4 py-2 rounded-lg text-white text-sm font-semibold">Écrire</button></div></form>`;
      const readChosen = (name) => [...dialog.querySelectorAll(`[name="${name}"]:checked`)].map(({ value }) => value);
      const search = dialog.querySelector('[type="search"]');
      search.addEventListener('input', () => {
        const query = opts.normalizeSearch(search.value);
        dialog.querySelectorAll('[data-name]').forEach((row) => row.classList.toggle('hidden', !row.dataset.name.includes(query)));
      });
      const readMembers = () => [...new Set([...readChosen('person'), ...groups.filter(({ key }) => readChosen('group').includes(key)).flatMap(({ memberIds }) => memberIds)])].filter((userId) => !isMe(userId));
      let members = [];
      dialog.querySelector('form').addEventListener('submit', (event) => {
        members = readMembers();
        if (members.length) return;
        event.preventDefault();
        dialog.querySelector('.question-error').textContent = readChosen('group').length ? 'Ce groupe ne contient personne d’autre que vous.' : 'Choisissez au moins une personne ou un groupe.';
      });
      dialog.returnValue = '';
      dialog.addEventListener('close', () => {
        if (dialog.returnValue === 'ok') void open(members.length > 1 ? opts.getGroupId(members) : members[0]);
      }, { once: true });
      dialog.showModal();
    }

    // --- Rubrique ------------------------------------------------------------------------------------------------------

    /** Émojis à insérer dans le texte, ou à poser sur un message. */
    function fillEmojis(anchor, emojis, messageId = '') {
      document.querySelectorAll('[style*="--messenger-emojis"]').forEach((node) => node.style.removeProperty('anchor-name'));
      anchor.style.setProperty('anchor-name', '--messenger-emojis');
      byId('messenger-emojis').innerHTML = emojis.map((emoji) => `<button type="button" data-act="${messageId ? 'react' : 'emoji'}" data-value="${escapeHtml(messageId)}" data-emoji="${emoji}" popovertarget="messenger-emojis" popovertargetaction="hide" aria-label="Émoji ${emoji}">${emoji}</button>`).join('');
    }

    function insertText(text) {
      const field = byId('messenger-text');
      field.setRangeText(text, field.selectionStart, field.selectionEnd, 'end');
      setDraft(currentId, field.value);
      focusText();
    }

    const onMessage = (action) => (_, { dataset }) => { void action(findMessage(dataset.value), dataset); };

    const ACTIONS = {
      conversation: (_, { dataset }) => show(dataset.value),
      found: (_, { dataset }) => show(dataset.conversation, dataset.value),
      jump: (_, { dataset }) => { reveal(dataset.value); drawTalk(); },
      back: () => {
        isOpen = false;
        redraw();
        zone('list').querySelector('[aria-current]')?.focus();
      },
      project: () => { void opts.openProject(getCurrent().projectId); },
      earlier: () => {
        const thread = zone('thread');
        const fromBottom = thread.scrollHeight - thread.scrollTop;
        shownLimit += PAGE_SIZE;
        drawTalk();
        thread.scrollTop = thread.scrollHeight - fromBottom;
        thread.focus({ preventScroll: true });
      },
      'conversation-menu': (_, node) => tools.fillMenu(section, node, conversationActions(getCurrent())),
      'message-menu': (_, node) => tools.fillMenu(section, node, messageActions(findMessage(node.dataset.value))),
      reactions: (_, node) => fillEmojis(node, opts.reactionEmojis, node.dataset.value),
      emojis: (_, node) => fillEmojis(node, opts.emojis),
      emoji: (_, { dataset }) => insertText(dataset.emoji),
      react: onMessage((message, { emoji }) => react(message, emoji)),
      reply: onMessage(startReply),
      'reply-end': () => { endEdit(); focusText(); },
      'edit-save': () => { void saveEdit(); },
      'edit-end': () => { endEdit(); focusText(); },
      attach: () => byId('messenger-files').click(),
      detach: (_, { dataset }) => {
        joined.set(currentId, joined.get(currentId).filter((file, index) => index !== Number(dataset.value)));
        patchZone('context', renderContext());
        focusText();
      },
      send: () => { void send().then(focusText); }
    };

    function bind(root) {
      root.addEventListener('input', ({ target }) => {
        if (target.id === 'messenger-text') setDraft(currentId, target.value);
      });
      root.addEventListener('change', ({ target }) => {
        if (target.id !== 'messenger-files') return;
        join([...target.files]);
        target.value = '';
      });
      root.addEventListener('keydown', (event) => {
        const { target, key } = event;
        const isEditor = target.id === 'messenger-edit';
        if (key === 'Enter' && !event.shiftKey && !event.isComposing && (isEditor || target.id === 'messenger-text')) {
          event.preventDefault();
          void (isEditor ? saveEdit() : send());
        } else if (key === 'Escape' && (editedId || replyId) && !root.querySelector(':popover-open')) {
          event.stopPropagation();
          endEdit();
          focusText();
        }
      });
      root.addEventListener('paste', (event) => {
        const files = [...(event.clipboardData?.files || [])];
        if (!files.length || !talkOf(event)) return;
        event.preventDefault();
        join(files);
      });
      root.addEventListener('click', ({ target: node }) => {
        const image = node.closest('.messenger-bubble .markdown-content img');
        if (image) opts.openImage(image.src, image.alt);
      });
      const mark = (event, isOver) => root.querySelector('.messenger-talk')?.classList.toggle('is-drop', isOver && Boolean(talkOf(event)));
      root.addEventListener('dragover', (event) => {
        if (![...(event.dataTransfer?.types || [])].includes('Files')) return;
        if (talkOf(event)) event.preventDefault();
        mark(event, true);
      });
      root.addEventListener('dragleave', (event) => { if (!root.contains(event.relatedTarget)) mark(event, false); });
      root.addEventListener('drop', (event) => {
        const files = [...(event.dataTransfer?.files || [])];
        mark(event, false);
        if (!files.length || !talkOf(event)) return;
        event.preventDefault();
        join(files);
      });
    }

    /** Conversation où l'on peut écrire, sous la souris ou le clavier. */
    const talkOf = (event) => (getCurrent()?.canSend === false ? null : event.target.closest('.messenger-talk:not(.is-none)'));

    function createSection(sharedTools) {
      tools = sharedTools;
      section = {
        key: 'messages', root: 'global-messages-section', content: 'global-messages-content', word: 'conversation', suffix: 'e', title: 'Messagerie', create: 'Nouveau message', search: 'Rechercher une personne, un message',
        views: [],
        getView: () => '',
        sort: 'recent',
        sorts: { recent: ['Plus récentes', (a, b) => b.at - a.at || tools.byName(a.name, b.name)] },
        showsSort: () => false,
        idOf: ({ id }) => id,
        nameOf: ({ name }) => name,
        isFirst: ({ kind, last }) => kind === 'team' && !last,
        texts: ({ name, memberIds }) => [name, ...memberIds.map((userId) => opts.getUserName(userId, ''))],
        quickFilters: () => [
          ['unread', 'Non lues', ({ id, unread }) => unread > 0 || id === currentId],
          ['projects', 'Projets', ({ kind }) => kind === 'project']
        ],
        filters: () => [],
        summarize(items) {
          const count = countUnread(items);
          return count ? `${count} message${count > 1 ? 's' : ''} non lu${count > 1 ? 's' : ''}` : 'Tout est lu';
        },
        drawsEmpty: () => true,
        async load() {
          const [conversations] = await Promise.all([loadConversations(), loadDrafts()]);
          return conversations;
        },
        onLoaded: markShownRead,
        render(conversations) {
          listed = conversations;
          return SKELETON;
        },
        onRendered: drawAll,
        startNew: () => { void compose(); },
        pageActions: () => [['done_all', 'Tout marquer comme lu', markAllRead], ['visibility', 'Revoir les conversations masquées', showHidden]],
        actions: ACTIONS,
        bind
      };
      return section;
    }

    return { createSection, open, compose, loadConversations, countUnread };
  }

  global.TaskMDAMessenger = { createModule, PROJECT_PREFIX };
}(window));
