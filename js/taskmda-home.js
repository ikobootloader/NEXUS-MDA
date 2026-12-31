/** Accueil : résumé du jour, mes tâches, agenda, derniers échanges et projets récents. */
(function (global) {
  'use strict';

  const { icon } = global.TaskMDAWorkflowScreen;
  const plural = (count) => (count > 1 ? 's' : '');

  function createModule(opts) {
    const { escapeHtml } = opts;
    let turn = 0;

    const show = (id, html) => global.TaskMDAUI.patchHtml(document.getElementById(id), html);

    function summarize({ late, today }, agenda) {
      const now = new Date().toTimeString().slice(0, 5);
      const next = agenda.find(({ time }) => time >= now);
      const parts = [
        late.length && `${late.length} tâche${plural(late.length)} en retard`,
        today.length && `${today.length} à faire aujourd’hui`,
        next && `prochain rendez-vous à ${next.time}`
      ].filter(Boolean);
      const text = parts.length ? parts.join(', ') : 'Rien d’urgent aujourd’hui';
      return `${text[0].toUpperCase()}${text.slice(1)}.`;
    }

    const renderEvent = ({ id, time, title, kind, recurring }) => `<li>
      <button type="button" class="home-row" ${kind === 'task' ? `data-home-task="${escapeHtml(id)}"` : `data-home-event="${escapeHtml(id)}"`}><span class="home-time">${time || (kind === 'task' ? 'À faire' : 'Journée')}</span> <span class="home-row-title">${escapeHtml(title)}${kind === 'task' ? `<span class="home-row-text">${recurring ? 'Tâche récurrente' : 'Tâche'}</span>` : ''}</span></button>
    </li>`;

    const renderMessage = ({ channelId, name, text, avatar, unread }) => `<li>
      <button type="button" class="home-row${unread ? ' is-unread' : ''}" data-home-channel="${escapeHtml(channelId)}">${avatar} <span><span class="home-row-title">${escapeHtml(name)}</span> <span class="home-row-text">${escapeHtml(text)}</span></span></button>
    </li>`;

    const renderPost = ({ postId, title }) => `<li>
      <button type="button" class="home-row" data-home-post="${escapeHtml(postId)}"><span class="participant-chip home-post-icon">${icon('campaign')}</span> <span><span class="home-row-title">Fil d’info</span> <span class="home-row-text">${escapeHtml(title)}</span></span></button>
    </li>`;

    const renderProject = ({ projectId, name, pinned, progress, deadline, team }) => `<li>
      <button type="button" class="home-row home-project" data-home-project="${escapeHtml(projectId)}">
        ${icon(pinned ? 'push_pin' : 'folder')}
        <span class="home-row-title home-project-name">${escapeHtml(name)}</span>
        <span class="home-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}" aria-label="Avancement"><span style="width:${progress}%"></span></span>
        <span class="home-row-text">${escapeHtml(deadline)}</span>
        ${team}
      </button>
    </li>`;

    async function render() {
      const mine = ++turn;
      const [groups, agenda, exchanges, projects, proposals] = await Promise.all([opts.myDay.listGroups(), opts.listAgenda(), opts.listExchanges(), opts.listProjects(), opts.countProposals()]);
      if (mine !== turn) return; // un affichage plus récent est en cours
      document.getElementById('home-title').textContent = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
      document.getElementById('home-summary').textContent = summarize({ late: groups.get('late'), today: groups.get('today') }, agenda);
      const jump = document.getElementById('home-proposals-jump');
      jump.classList.toggle('hidden', !proposals);
      jump.textContent = `${proposals} proposition${plural(proposals)} à valider`;
      opts.myDay.render(groups);
      show('home-agenda-list', agenda.map(renderEvent).join('') || '<li class="home-empty">Rien de prévu aujourd’hui.</li>');
      const { conversations, post } = exchanges;
      show('home-exchanges-list', conversations.map(renderMessage).concat(post ? renderPost(post) : []).join('') || '<li class="home-empty">Aucun message reçu.</li>');
      show('home-projects-list', projects.map(renderProject).join('')
        || '<li><button type="button" class="btn-primary px-4 py-2 rounded-lg text-white text-sm font-semibold" data-home-new-project>Créer un premier projet</button></li>');
    }

    function bindDom() {
      document.getElementById('home').addEventListener('click', ({ target }) => {
        const { dataset } = target.closest('button') || {};
        if (!dataset) return;
        if (dataset.homeOpen) void opts.open(dataset.homeOpen);
        else if (dataset.homeEvent) void opts.openEvent(dataset.homeEvent);
        else if (dataset.homeTask) void opts.openTask(dataset.homeTask);
        else if (dataset.homeChannel) void opts.openChannel(dataset.homeChannel);
        else if (dataset.homePost) void opts.openPost(dataset.homePost);
        else if (dataset.homeProject) void opts.openProject(dataset.homeProject);
        else if ('homeNewProject' in dataset) document.getElementById('btn-create-project').click();
      });
    }

    return { render, bindDom };
  }

  global.TaskMDAHome = { createModule };
}(window));
