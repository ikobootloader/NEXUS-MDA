(function initTaskMdaProjectMembersDomainModule(global) {
  'use strict';

  function createModule(options) {
    const opts = options || {};
    const state = opts.state || {};

    const stateAccessors = (global.TaskMDACoreUtils && typeof global.TaskMDACoreUtils.createStateAccessors === 'function')
      ? global.TaskMDACoreUtils.createStateAccessors(state)
      : null;
    const getCurrentProjectId = stateAccessors
      ? stateAccessors.getCurrentProjectId
      : () => (typeof state.getCurrentProjectId === 'function' ? state.getCurrentProjectId() : null);
    const getCurrentProjectState = stateAccessors
      ? stateAccessors.getCurrentProjectState
      : () => (typeof state.getCurrentProjectState === 'function' ? state.getCurrentProjectState() : null);
    const getCurrentUser = stateAccessors
      ? stateAccessors.getCurrentUser
      : () => (typeof state.getCurrentUser === 'function' ? state.getCurrentUser() : null);

    function getSelectedProjectGroupId() {
      return typeof state.getSelectedProjectGroupId === 'function' ? state.getSelectedProjectGroupId() : null;
    }

    function setSelectedProjectGroupId(value) {
      if (typeof state.setSelectedProjectGroupId === 'function') {
        state.setSelectedProjectGroupId(value || null);
      }
    }

    async function addProjectMember() {
      const state = getCurrentProjectState();
      if (!getCurrentProjectId() || !state) return;
      const input = document.getElementById('member-name-input');
      const roleInput = document.getElementById('member-role-input');
      const name = String(input?.value || '').trim();
      if (!name) {
        opts.showToast?.('Saisissez le nom du membre');
        input?.focus();
        return;
      }
      const added = await addMemberByName(state, name, String(roleInput?.value || 'member').trim() || 'member');
      if (!added) return;
      if (input) input.value = '';
      opts.showToast((await sendProjectInvitation(state, added.userId, added.displayName, added, 'Membre ajouté')).message);
      await opts.showProjectDetail?.(state.project.projectId);
    }

    /** Ajoute une personne au projet, sans l'inviter ; renvoie le membre, ou `null` si c'est refusé. */
    async function addMemberByName(state, name, roleKey = 'member', email = '') {
      const { projectId } = state.project;
      const users = await opts.getAllDecrypted?.('users', 'userId') || [];
      const directoryUsers = await opts.getAllDecrypted?.('directoryUsers', 'userId') || [];
      // Un collègue déjà connecté au dossier partagé passe avant une fiche locale de même nom, qui n'est pas forcément la sienne.
      const reachable = opts.invitations.findByName(name);
      if (reachable.length > 1) {
        opts.showToast?.(`Plusieurs collègues s’appellent « ${name} » : demandez-leur de préciser leur nom dans leur profil`);
        return null;
      }
      const isWanted = (entry) => (reachable.length
        ? entry?.userId === reachable[0].userId
        : opts.normalizeSearch?.(entry?.name || '') === opts.normalizeSearch?.(name));
      if (reachable.length && (state.members || []).some((m) => m.userId !== reachable[0].userId && opts.normalizeSearch(m.displayName) === opts.normalizeSearch(name))) {
        opts.showToast(`« ${name} » figure déjà dans le projet sous une ancienne fiche : retirez-la, puis ajoutez la personne de nouveau`);
        return null;
      }
      const known = users.find(isWanted);
      const source = known || reachable[0] || directoryUsers.find(isWanted) || { userId: opts.uuidv4(), name, email };
      const user = known || { userId: source.userId, name: source.name, email: source.email || '', createdAt: Date.now() };
      const added = await opts.members.add(projectId, { userId: user.userId, displayName: user.name }, roleKey);
      if (!added.ok) return null;
      if (!known) await opts.putEncrypted?.('users', user, 'userId');
      await opts.upsertDirectoryUser?.({
        userId: user.userId,
        name: user.name,
        email: user.email || '',
        source: 'member_add',
        lastSeenAt: Date.now()
      });
      opts.addNotification?.('Membre', `${user.name} a été ajouté au projet`, projectId);
      return added.member;
    }

    /** Transmet la clé d'un projet partagé à un membre ; `added` précède le message s'il vient d'être ajouté. */
    async function sendProjectInvitation({ project }, userId, name, member, added = '') {
      if (project.sharingMode !== 'shared') return { message: added };
      const result = await opts.invitations.send({
        projectId: project.projectId, projectName: project.name, userId, roleLabel: getMemberRoleLabel(member)
      });
      if (result === 'sent') return { isSent: true, message: `Invitation envoyée à ${name}` };
      const reason = {
        none: 'Pour envoyer des invitations, l’administrateur doit d’abord choisir un mot de passe d’équipe (Réglages › Dossier partagé)',
        locked: 'L’invitation partira quand vous aurez saisi le mot de passe d’équipe (Réglages › Dossier partagé)',
        unreachable: 'L’invitation partira dès sa première connexion au dossier partagé',
        cancelled: 'L’invitation n’a pas été envoyée'
      }[result] || 'L’invitation partira dès que le dossier partagé répondra';
      return { message: [added, reason].filter(Boolean).join('. ') };
    }

    /** Invite les membres qui ne l'ont pas encore été ; renvoie un message d'ensemble. */
    async function inviteNewMembers(state) {
      const { projectId } = state.project;
      const waiting = state.members.filter((member) => opts.canManageProjectMember(member, null, state)
        && !['sent', 'accepted', 'declined'].includes(opts.invitations.getStatus(projectId, member.userId)));
      const results = [];
      for (const member of waiting) {
        results.push(await sendProjectInvitation(state, member.userId, member.displayName || opts.fallbackDirectoryName(member.userId), member));
      }
      const sent = results.filter((result) => result.isSent);
      if (sent.length === 1 && results.length === 1) return sent[0].message;
      const refused = results.find((result) => !result.isSent);
      return [sent.length && `${sent.length} invitation${sent.length > 1 ? 's envoyées' : ' envoyée'}`, refused?.message].filter(Boolean).join('. ');
    }

    async function inviteProjectMember(userId) {
      const projectId = getCurrentProjectId();
      const member = (getCurrentProjectState()?.members || []).find((item) => item.userId === userId);
      if (!member || !opts.canManageProjectMember(member, null, getCurrentProjectState())) return;
      opts.showToast((await sendProjectInvitation(getCurrentProjectState(), userId, member.displayName || opts.fallbackDirectoryName(userId), member)).message);
      await opts.refreshMemberViews({ projectId });
    }

    async function setProjectMemberRole(userId, role) {
      const projectId = getCurrentProjectId();
      const changed = await opts.members.setRole(projectId, userId, role);
      if (changed.ok) opts.offerUndo(`Rôle modifié : ${getMemberRoleLabel(changed.member)}`, changed, opts.refreshMemberViews);
      await opts.refreshMemberViews({ projectId });
    }

    const plural = (count, one, many) => `${count} ${count > 1 ? many : one}`;
    let handoverDialog = null;

    /** Que faire des tâches en cours ? Renvoie les options du retrait, ou `null` si la personne renonce. */
    async function askHandover(name, count, userId) {
      const members = (await opts.getProjectMembersResolved(getCurrentProjectState())).filter((member) => member.userId !== userId);
      const { escapeHtml } = opts;
      handoverDialog ||= global.TaskMDAUI.createDialog('member-removal');
      handoverDialog.innerHTML = `
        <form method="dialog">
          <h3 id="member-removal-title" class="section-title text-xl font-extrabold">Retirer « ${escapeHtml(name)} »</h3>
          <div class="document-removal-reason">
            <label for="member-removal-handover" class="text-sm">${plural(count, 'tâche en cours lui est attribuée', 'tâches en cours lui sont attribuées')} dans ce projet. À qui les confier&nbsp;?</label>
            <select id="member-removal-handover" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">
              <option value="keep">Ne rien changer</option>
              <option value="none">Laisser sans responsable</option>
              <optgroup label="Membres du projet">${members.map((member) => `<option value="user:${escapeHtml(member.userId)}">${escapeHtml(member.displayNameResolved)}</option>`).join('')}</optgroup>
            </select>
          </div>
          <div class="task-export-actions">
            <button type="button" class="document-removal-btn" data-action-utility="excluded" data-close>Annuler</button>
            <button type="submit" value="remove" class="btn-primary px-4 py-2 rounded-lg text-white text-sm font-semibold">Retirer</button>
          </div>
        </form>`;
      handoverDialog.returnValue = '';
      handoverDialog.showModal();
      await new Promise((resolve) => handoverDialog.addEventListener('close', resolve, { once: true }));
      if (handoverDialog.returnValue !== 'remove') return null;
      const choice = handoverDialog.querySelector('select').value;
      if (choice === 'keep') return {};
      return { reassignTo: choice === 'none' ? null : choice.slice('user:'.length) };
    }

    /** Le retrait change la clé du projet : un poste qui n'est pas à jour ne lirait plus la suite. */
    async function confirmDespiteMissingUpdates(projectId, userId, name) {
      const late = await opts.listMembersMissingUpdate(projectId, userId);
      if (!late.length) return true;
      const names = new Intl.ListFormat('fr').format(late);
      return global.TaskMDAUI.askConfirm(
        `Retirer « ${name} » maintenant ?\n\n${names} ${late.length > 1 ? 'n’ont' : 'n’a'} pas encore ouvert la version à jour de l’application, `
        + `et ne ${late.length > 1 ? 'verront' : 'verra'} plus les nouveautés du projet avant de l’avoir fait.`,
        { confirmLabel: 'Retirer', cancelLabel: 'Attendre' }
      );
    }

    async function removeProjectMember(userId) {
      const projectId = getCurrentProjectId();
      const member = (getCurrentProjectState()?.members || []).find((item) => item.userId === userId);
      if (!member) return;
      const name = member.displayName || opts.fallbackDirectoryName(userId);
      if (!await confirmDespiteMissingUpdates(projectId, userId, name)) return;
      const tasks = await opts.members.listOpenTasks(projectId, userId);
      const options = tasks.length ? await askHandover(name, tasks.length, userId) : {};
      if (!options) return;
      const removed = await opts.members.removeLater(projectId, userId, options);
      if (!removed.ok) return;
      const commit = async () => {
        const done = await removed.commit();
        if (!done.ok) return;
        await opts.invitations.withdraw(projectId, userId);
        const tasksNotice = done.notReassigned ? `${plural(done.notReassigned, 'tâche', 'tâches')} de ${name} à réattribuer à la main`
          : done.reassigned && plural(done.reassigned, 'tâche réattribuée', 'tâches réattribuées');
        const notice = [tasksNotice, await opts.requestProjectKeyRenewal(projectId)].filter(Boolean).join('. ');
        if (notice) opts.showToast(notice);
        await opts.refreshMemberViews(removed);
        if (done.reassigned) await opts.refreshProjectTasks(projectId);
      };
      opts.offerUndo(`${name} : membre retiré`, { ...removed, commit }, opts.refreshMemberViews);
    }

    async function renderProjectMembers(state) {
      const container = document.getElementById('project-members-list');
      const addBtn = document.getElementById('btn-add-member');
      const nameInput = document.getElementById('member-name-input');
      const roleInput = document.getElementById('member-role-input');
      if (!container || !addBtn || !nameInput || !roleInput) return;

      const members = await opts.getProjectMembersResolved?.(state) || [];
      const canManage = opts.canManageProjectCollaboration?.(state);
      renderProjectRoleSelectors(state);

      addBtn.disabled = !canManage;
      addBtn.classList.toggle('opacity-50', !canManage);
      nameInput.disabled = !canManage;
      roleInput.disabled = !canManage;
      await renderMemberDirectoryAutocomplete(state);

      if (members.length === 0) {
        container.innerHTML = '<p class="text-sm text-slate-500">Aucun membre dans ce projet.</p>';
        return;
      }

      const assignableRoles = getAssignableProjectRolesForUser(state);
      const isShared = state?.project?.sharingMode === 'shared';
      const invitationLabels = { sent: 'Invitation envoyée', declined: 'Invitation déclinée', unreachable: 'Invitation à sa première connexion' };
      container.innerHTML = members.map((member) => {
        const displayName = opts.escapeHtml?.(member.displayNameResolved || opts.fallbackDirectoryName?.(member.userId) || member.userId)
          || (member.displayNameResolved || opts.fallbackDirectoryName?.(member.userId) || member.userId);
        const current = assignableRoles.find((item) => item.roleKey === (member.roleKey || member.role) && (item.isSystem || item.baseRole === member.role));
        // Habilitation supprimée, ou dont les droits ont changé depuis : affichée telle qu'attribuée.
        const outdated = current ? '' : `<option value="" selected disabled>${opts.escapeHtml(getMemberRoleLabel(member))}</option>`;
        const roleControl = assignableRoles.length > 1 && opts.canManageProjectMember(member, member.role, state)
          ? `<select onchange="setProjectMemberRole(${global.TaskMDACoreUtils.jsArg(member.userId)}, this.value)" aria-label="Rôle de ${displayName}" class="mt-1 px-2 py-1 border border-slate-300 rounded-lg text-xs">${outdated}${renderRoleOptions(assignableRoles, current?.roleKey)}</select>`
          : `<p class="text-xs text-slate-500">Rôle: ${opts.escapeHtml(getMemberRoleLabel(member))}</p>`;
        const invitation = isShared && opts.canManageProjectMember(member, null, state)
          ? opts.invitations.getStatus(state.project.projectId, member.userId)
          : null;
        const invitationState = invitationLabels[invitation]
          ? `<span class="member-invitation" data-status="${invitation}">${invitationLabels[invitation]}</span>`
          : '';
        const updateState = invitation && invitation !== 'unreachable' && !opts.invitations.isUpToDate(member.userId)
          ? '<span class="member-invitation">Application à mettre à jour</span>'
          : '';
        const inviteBtn = ['none', 'declined', 'withdrawn'].includes(invitation)
          ? `<button onclick="inviteProjectMember(${global.TaskMDACoreUtils.jsArg(member.userId)})" class="document-removal-btn" data-action-utility="excluded">Inviter</button>`
          : '';
        const removeBtn = opts.canManageProjectMember(member, null, state)
          ? `<button onclick="removeProjectMember(${global.TaskMDACoreUtils.jsArg(member.userId)})" class="task-action-btn task-action-btn-danger" data-action-kind="danger">Retirer</button>`
          : '';
        return `
          <div class="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 bg-slate-50">
            <div class="min-w-0">
              <p class="text-sm font-semibold text-slate-800 truncate">${displayName}</p>
              ${roleControl}
            </div>
            <div class="member-actions">${invitationState}${updateState}${inviteBtn}${removeBtn}</div>
          </div>
        `;
      }).join('');
    }

    async function renderMemberDirectoryAutocomplete(state) {
      const input = document.getElementById('member-name-input');
      const list = document.getElementById('member-name-options');
      if (!input || !list) return;
      const directoryUsers = await opts.getAllDecrypted?.('directoryUsers', 'userId');
      const existingMemberIds = new Set((state?.members || []).map((m) => m.userId));
      const names = Array.from(new Set(
        (directoryUsers || [])
          .filter((u) => u && u.userId && !existingMemberIds.has(u.userId))
          .map((u) => String(u.name || '').trim())
          .filter(Boolean)
      )).sort((a, b) => a.localeCompare(b, 'fr'));
      list.innerHTML = names.map((name) => `<option value="${opts.escapeHtml?.(name) || name}"></option>`).join('');
    }

    function getAssignableProjectRolesForUser(state = getCurrentProjectState()) {
      const myRole = opts.normalizeProjectRole?.(opts.getMyProjectRole?.(state));
      const catalog = opts.getProjectRoleCatalog?.() || [];
      if (myRole === 'owner') return catalog;
      if (myRole === 'manager') {
        return catalog.filter((item) => opts.normalizeProjectRoleBase?.(item?.baseRole) === 'member');
      }
      return [];
    }

    function renderRoleOptions(roles, selectedKey) {
      return roles.map((item) => {
        const label = item.isSystem ? item.label : `${item.label} (${opts.getBaseProjectRoleLabel(item.baseRole)})`;
        return `<option value="${opts.escapeHtml(item.roleKey)}"${item.roleKey === selectedKey ? ' selected' : ''}>${opts.escapeHtml(label)}</option>`;
      }).join('');
    }

    function getMemberRoleLabel(member) {
      if (!member.roleKey) return opts.getProjectRoleLabel(member.role);
      const label = opts.getProjectRoleCatalog().find((item) => item.roleKey === member.roleKey)?.label || member.roleLabel;
      return `${label} (${opts.getBaseProjectRoleLabel(member.role)})`;
    }

    function renderProjectRoleSelectors(state = getCurrentProjectState()) {
      const roleInputs = [
        document.getElementById('member-role-input'),
        document.getElementById('invite-role-input')
      ].filter(Boolean);
      if (roleInputs.length === 0) return;
      const options = getAssignableProjectRolesForUser(state);
      roleInputs.forEach((input) => {
        const previous = String(input.value || '').trim();
        input.innerHTML = renderRoleOptions(options);
        if (options.length === 0) {
          input.disabled = true;
          return;
        }
        input.disabled = false;
        const hasPrev = options.some((item) => item.roleKey === previous);
        input.value = hasPrev ? previous : options[0].roleKey;
      });
    }

    async function sendInvitationEmail(inviteId) {
      const projectId = getCurrentProjectId();
      const sent = await opts.invites.setStatus(projectId, inviteId, 'sent');
      if (!sent.ok) return;
      const { invite } = sent;
      const projectName = getCurrentProjectState()?.project?.name || 'Projet';
      const roleLabel = opts.getProjectRoleLabel?.(invite.role) || 'membre';
      const typeLabel = invite.inviteType === 'agent' ? 'agent' : 'utilisateur';
      const subject = `[NEXUS MDA] Invitation projet: ${projectName}`;
      const body = [
        `Bonjour ${invite.displayName || ''},`,
        '',
        `Vous êtes invité(e) en tant que ${typeLabel} (${roleLabel}) sur le projet "${projectName}".`,
        '',
        'Merci de confirmer votre disponibilité et votre prise en charge.',
        '',
        `Envoyé par: ${getCurrentUser()?.name || 'Équipe projet'}`,
        `Date: ${new Date().toLocaleDateString('fr-FR')}`
      ].join('\n');
      opts.openMailto?.({ to: [invite.email], subject, body });
      await opts.showProjectDetail?.(projectId);
    }

    /** Une invitation acceptée ajoute la personne au projet, comme un ajout direct. */
    async function updateInviteStatus(inviteId, status) {
      const projectId = getCurrentProjectId();
      const updated = await opts.invites.setStatus(projectId, inviteId, status);
      if (!updated.ok) return;
      const { displayName, email, role } = updated.invite;
      const state = await opts.getProjectState(projectId);
      const isMember = state.members.some((member) => opts.normalizeSearch(member.displayName) === opts.normalizeSearch(displayName));
      if (status === 'accepted' && !isMember) await addMemberByName(state, displayName, role, email);
      opts.showToast?.(`Invitation marquée: ${status}`);
      await opts.showProjectDetail?.(projectId);
    }

    async function addProjectInvite() {
      const projectId = getCurrentProjectId();
      const [nameInput, emailInput, typeInput, roleInput] = ['name', 'email', 'type', 'role'].map((field) => document.getElementById(`invite-${field}-input`));
      const created = await opts.invites.create(projectId, {
        displayName: nameInput.value, email: emailInput.value, inviteType: typeInput.value, role: roleInput.value || 'member'
      });
      if (!created.ok) return;
      nameInput.value = '';
      emailInput.value = '';
      opts.showToast?.('Invitation créée');
      opts.addNotification?.('Invitation', `${created.invite.displayName} invité(e)`, projectId);
      await opts.showProjectDetail?.(projectId);
    }

    function renderProjectInvitations(state) {
      const container = document.getElementById('project-invites-list');
      const btn = document.getElementById('btn-send-invite');
      if (!container || !btn) return;
      const canManage = opts.canManageProjectCollaboration?.(state);
      const myRole = opts.normalizeProjectRole?.(opts.getMyProjectRole?.(state));
      btn.disabled = !canManage;
      btn.classList.toggle('opacity-50', !canManage);

      const invites = state?.invites || [];
      if (invites.length === 0) {
        container.innerHTML = `
          <div class="empty-state-card">
            <p class="empty-state-title">Aucune invitation envoyée</p>
            <p class="empty-state-text">Invitez un utilisateur ou un agent pour activer la collaboration.</p>
            ${canManage ? '<button class="empty-state-cta" onclick="focusElementById(\'invite-email-input\')">Envoyer une invitation</button>' : ''}
          </div>
        `;
        return;
      }

      const statusClass = {
        pending: 'bg-amber-100 text-amber-700',
        sent: 'bg-blue-100 text-blue-700',
        accepted: 'bg-emerald-100 text-emerald-700',
        declined: 'bg-rose-100 text-rose-700'
      };

      container.innerHTML = invites
        .slice()
        .sort((a, b) => (b.invitedAt || 0) - (a.invitedAt || 0))
        .map((inv) => `
          <div class="rounded-lg border border-slate-200 bg-white p-3">
            <div class="flex items-start justify-between gap-2">
              <div>
                <p class="text-sm font-semibold text-slate-800">${opts.escapeHtml?.(inv.displayName || 'Invité') || (inv.displayName || 'Invité')}</p>
                <p class="text-xs text-slate-500">${opts.escapeHtml?.(inv.email || '') || (inv.email || '')} • ${(inv.inviteType === 'agent' ? 'Agent' : 'Utilisateur')} • ${opts.escapeHtml?.(opts.getProjectRoleLabel?.(inv.role || 'member') || 'member') || (opts.getProjectRoleLabel?.(inv.role || 'member') || 'member')}</p>
              </div>
              <span class="text-[10px] px-2 py-1 rounded-full font-semibold ${statusClass[inv.status] || statusClass.pending}">${opts.escapeHtml?.(inv.status || 'pending') || (inv.status || 'pending')}</span>
            </div>
            <div class="mt-2 flex flex-wrap gap-2 text-xs">
              ${canManage ? `<button onclick="sendInvitationEmail(${global.TaskMDACoreUtils.jsArg(inv.inviteId)})" class="task-action-btn task-action-btn-subtle" data-action-kind="notify">Email</button>` : ''}
              ${canManage && (myRole === 'owner' || opts.normalizeProjectRole?.(inv.role) === 'member') ? `<button onclick="updateInviteStatus(${global.TaskMDACoreUtils.jsArg(inv.inviteId)},'accepted')" class="task-action-btn" data-action-kind="success">Accepté</button>` : ''}
              ${canManage ? `<button onclick="updateInviteStatus(${global.TaskMDACoreUtils.jsArg(inv.inviteId)},'declined')" class="task-action-btn task-action-btn-danger" data-action-kind="danger">Refusé</button>` : ''}
            </div>
          </div>
        `).join('');
    }

    async function createProjectGroup() {
      const projectId = getCurrentProjectId();
      const [nameInput, descInput, membersSelect] = ['name', 'description', 'members'].map((field) => document.getElementById(`group-${field}-input`));
      const editedId = getSelectedProjectGroupId();
      const data = {
        name: nameInput.value, description: descInput.value, memberUserIds: Array.from(membersSelect.selectedOptions, (option) => option.value)
      };
      const saved = editedId ? await opts.groups.update(projectId, editedId, data) : await opts.groups.create(projectId, data);
      if (!saved.ok) return;
      await opts.refreshGlobalTaxonomyCache?.();
      nameInput.value = '';
      descInput.value = '';
      Array.from(membersSelect.options).forEach((option) => { option.selected = false; });
      setSelectedProjectGroupId(null);
      opts.showToast?.(editedId ? 'Groupe modifié' : 'Groupe créé');
      opts.addNotification?.('Groupe', `Groupe ${saved.group.name} ${editedId ? 'modifié' : 'créé'}`, projectId);
      await opts.showProjectDetail?.(projectId);
    }

    async function deleteProjectGroup(groupId) {
      const projectId = getCurrentProjectId();
      const groupName = opts.getGroupNameById?.(getCurrentProjectState(), groupId) || 'ce groupe';
      if (!await global.TaskMDAUI.askDelete(`Supprimer le groupe "${groupName}" ?`)) return;
      if (!(await opts.groups.remove(projectId, groupId)).ok) return;
      opts.showToast?.('Groupe supprimé');
      await opts.showProjectDetail?.(projectId);
    }

    async function renderProjectGroups(state) {
      const container = document.getElementById('project-groups-list');
      const createBtn = document.getElementById('btn-create-group');
      const membersSelect = document.getElementById('group-members-input');
      if (!container || !createBtn || !membersSelect) return;
      const canManage = opts.canManageProjectCollaboration?.(state);
      createBtn.disabled = !canManage;
      createBtn.classList.toggle('opacity-50', !canManage);
      membersSelect.disabled = !canManage;

      await opts.renderProjectGroupMemberSelect?.(state);
      const members = await opts.getProjectMembersResolved?.(state) || [];
      const byId = new Map(members.map((m) => [m.userId, m.displayNameResolved]));

      const groups = state?.groups || [];
      if (groups.length === 0) {
        container.innerHTML = `
          <div class="empty-state-card">
            <p class="empty-state-title">Aucun groupe configuré</p>
            <p class="empty-state-text">Créez des groupes et assignez des membres pour faciliter la répartition.</p>
            ${canManage ? '<button class="empty-state-cta" onclick="focusElementById(\'group-name-input\')">Créer un groupe</button>' : ''}
          </div>
        `;
        setSelectedProjectGroupId(null);
        createBtn.textContent = 'Créer groupe';
        const groupNameInput = document.getElementById('group-name-input');
        const groupDescriptionInput = document.getElementById('group-description-input');
        if (groupNameInput) groupNameInput.value = '';
        if (groupDescriptionInput) groupDescriptionInput.value = '';
        Array.from(membersSelect.options || []).forEach((opt) => { opt.selected = false; });
        return;
      }

      if (getSelectedProjectGroupId() && !groups.find((g) => g.groupId === getSelectedProjectGroupId())) {
        setSelectedProjectGroupId(null);
      }

      container.innerHTML = groups.map((group) => {
        const active = group.groupId === getSelectedProjectGroupId();
        const assignedCount = (state?.tasks || []).filter((t) => t.groupId === group.groupId).length;
        const linkedUserGroup = (state?.userGroups || []).find((ug) =>
          ug.groupId === group.groupId || opts.normalizeSearch?.(ug.name) === opts.normalizeSearch?.(group.name)
        );
        const memberNames = (linkedUserGroup?.memberUserIds || []).map((id) => byId.get(id) || opts.fallbackDirectoryName?.(id) || id);
        const groupName = opts.escapeHtml?.(group.name) || group.name;
        const groupDescription = opts.escapeHtml?.(group.description || 'Sans description') || (group.description || 'Sans description');
        const memberSummary = opts.escapeHtml?.(memberNames.join(', ') || 'Aucun membre') || (memberNames.join(', ') || 'Aucun membre');
        return `
          <div class="rounded-lg border ${active ? 'border-primary bg-blue-50' : 'border-slate-200 bg-white'} p-3">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <p class="text-sm font-semibold text-slate-800 truncate">${groupName}</p>
                <p class="text-xs text-slate-500 truncate">${groupDescription}</p>
                <p class="text-[11px] text-slate-500 mt-1">${assignedCount} tâche(s) • ${(linkedUserGroup?.memberUserIds || []).length} membre(s)</p>
                <p class="text-[11px] text-slate-500 truncate">${memberSummary}</p>
              </div>
              <div class="flex items-center gap-2 text-xs">
                <button onclick="selectProjectGroup(${global.TaskMDACoreUtils.jsArg(group.groupId)})" class="task-action-btn task-action-btn-subtle" data-action-kind="edit">Modifier</button>
                ${canManage ? `<button onclick="deleteProjectGroup(${global.TaskMDACoreUtils.jsArg(group.groupId)})" class="task-action-btn task-action-btn-danger" data-action-kind="danger">Supprimer</button>` : ''}
              </div>
            </div>
          </div>
        `;
      }).join('');

      const selectedGroup = getSelectedProjectGroupId()
        ? (groups.find((g) => g.groupId === getSelectedProjectGroupId()) || null)
        : null;
      const linkedSelectedUserGroup = selectedGroup
        ? (state?.userGroups || []).find((ug) =>
            ug.groupId === selectedGroup.groupId || opts.normalizeSearch?.(ug.name) === opts.normalizeSearch?.(selectedGroup.name)
          )
        : null;
      const selectedIds = new Set(linkedSelectedUserGroup?.memberUserIds || []);
      Array.from(membersSelect.options || []).forEach((opt) => {
        opt.selected = selectedIds.has(opt.value);
      });
      const groupNameInput = document.getElementById('group-name-input');
      const groupDescriptionInput = document.getElementById('group-description-input');
      if (selectedGroup) {
        if (groupNameInput) groupNameInput.value = selectedGroup.name || '';
        if (groupDescriptionInput) groupDescriptionInput.value = selectedGroup.description || '';
      }
      createBtn.textContent = selectedGroup ? 'Enregistrer modifications' : 'Créer groupe';
    }

    function selectProjectGroup(groupId) {
      setSelectedProjectGroupId(groupId || null);
      void renderProjectGroups(getCurrentProjectState());
      const membersSelect = document.getElementById('group-members-input');
      if (membersSelect) membersSelect.focus();
    }

    async function addProjectTheme() {
      const projectId = getCurrentProjectId();
      const input = document.getElementById('theme-name-input');
      const added = await opts.projects.addTheme(projectId, input.value);
      if (!added.ok) return;
      await opts.upsertGlobalTheme(added.theme);
      await opts.refreshGlobalTaxonomyCache();
      input.value = '';
      opts.showToast('Thématique ajoutée');
      await opts.showProjectDetail(projectId);
    }

    async function removeProjectTheme(theme) {
      const projectId = getCurrentProjectId();
      if (!(await opts.projects.removeTheme(projectId, theme)).ok) return;
      opts.showToast('Thématique retirée');
      await opts.showProjectDetail(projectId);
    }

    function renderProjectThemes(state) {
      const container = document.getElementById('project-themes-list');
      const btn = document.getElementById('btn-add-theme');
      if (!container || !btn) return;
      const canManage = opts.canManageProjectCollaboration?.(state);
      btn.disabled = !canManage;
      btn.classList.toggle('opacity-50', !canManage);
      const themes = state?.themes || [];
      if (themes.length === 0) {
        container.innerHTML = `
          <div class="empty-state-card">
            <p class="empty-state-title">Aucune thématique définie</p>
            <p class="empty-state-text">Ajoutez des thématiques pour faciliter la recherche transverse.</p>
            ${canManage ? '<button class="empty-state-cta" onclick="focusElementById(\'theme-name-input\')">Ajouter une thématique</button>' : ''}
          </div>
        `;
        return;
      }
      container.innerHTML = themes.map((theme) => `
        <span class="inline-flex items-center gap-2 text-xs px-2 py-1 rounded-full bg-slate-200 text-slate-700">
          ${opts.escapeHtml?.(theme) || theme}
          ${canManage ? `<button onclick="removeProjectTheme(decodeURIComponent(${global.TaskMDACoreUtils.jsArg(encodeURIComponent(theme))}))" class="text-slate-600 hover:text-rose-700">x</button>` : ''}
        </span>
      `).join('');
    }

    function renderProjectPermissionMatrix(state) {
      const tbody = document.getElementById('project-permissions-matrix');
      const roleRaw = opts.getMyProjectRole?.(state);
      const role = opts.normalizeProjectRole?.(roleRaw);
      const me = (state?.members || []).find((member) => member.userId === getCurrentUser()?.userId);
      const myRoleLabel = me?.role === roleRaw ? getMemberRoleLabel(me) : opts.getProjectRoleLabel?.(roleRaw);
      document.getElementById('project-permission-role').textContent = roleRaw ? `Votre rôle : ${myRoleLabel}` : 'Vous n’êtes pas membre du projet';

      const rows = [
        { action: 'Lire le projet (tâches, docs, discussion)', owner: true, manager: true, member: true },
        { action: 'Modifier les infos projet', owner: true, manager: true, member: false },
        { action: 'Supprimer le projet', owner: true, manager: false, member: false },
        { action: 'Créer une tâche', owner: true, manager: true, member: true },
        { action: 'Éditer/supprimer ses tâches', owner: true, manager: true, member: true },
        { action: 'Éditer/supprimer toutes les tâches', owner: true, manager: true, member: false },
        { action: 'Changer statut de toute tâche', owner: true, manager: true, member: false },
        { action: 'Envoyer un message', owner: true, manager: true, member: true },
        { action: 'Éditer/supprimer tous les messages', owner: true, manager: true, member: false },
        { action: 'Consulter le journal activité', owner: true, manager: true, member: false },
        { action: 'Invitations / Groupes sur-mesure (avec membres) / Thématiques', owner: true, manager: true, member: false },
        { action: 'Gérer les membres du projet*', owner: true, manager: true, member: false }
      ];

      const renderCell = (allowed, isCurrentCol) => {
        const base = 'py-2 px-2 border-b border-slate-100';
        const current = isCurrentCol ? ' bg-indigo-50' : '';
        if (allowed) {
          return `<td class="${base}${current}"><span class="inline-flex items-center text-emerald-700 font-semibold" title="Autorisé"><span class="material-symbols-outlined text-base">check_circle</span></span></td>`;
        }
        return `<td class="${base}${current}"><span class="inline-flex items-center text-slate-400 font-semibold" title="Non autorisé"><span class="material-symbols-outlined text-base">remove_circle</span></span></td>`;
      };

      tbody.innerHTML = rows.map((row) => `
        <tr>
          <td class="py-2 pr-3 border-b border-slate-100 text-slate-700">${opts.escapeHtml?.(row.action) || row.action}</td>
          ${renderCell(row.owner, role === 'owner')}
          ${renderCell(row.manager, role === 'manager')}
          ${renderCell(row.member, role === 'member')}
        </tr>
      `).join('');
    }

    function bindDom() {
      const bindEnterSubmit = (inputId, handler) => {
        const input = document.getElementById(inputId);
        if (!input || typeof handler !== 'function') return;
        input.addEventListener('keydown', async (e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          await handler();
        });
      };

      document.getElementById('btn-add-member')?.addEventListener('click', addProjectMember);
      bindEnterSubmit('member-name-input', addProjectMember);

      document.getElementById('btn-send-invite')?.addEventListener('click', addProjectInvite);
      bindEnterSubmit('invite-email-input', addProjectInvite);

      document.getElementById('btn-create-group')?.addEventListener('click', createProjectGroup);
      bindEnterSubmit('group-name-input', createProjectGroup);

      document.getElementById('btn-add-theme')?.addEventListener('click', addProjectTheme);
      bindEnterSubmit('theme-name-input', addProjectTheme);
    }

    return {
      addProjectMember,
      addMemberByName,
      inviteNewMembers,
      inviteProjectMember,
      setProjectMemberRole,
      removeProjectMember,
      renderProjectMembers,
      renderMemberDirectoryAutocomplete,
      getAssignableProjectRolesForUser,
      renderProjectRoleSelectors,
      sendInvitationEmail,
      updateInviteStatus,
      addProjectInvite,
      renderProjectInvitations,
      createProjectGroup,
      deleteProjectGroup,
      renderProjectGroups,
      selectProjectGroup,
      addProjectTheme,
      removeProjectTheme,
      renderProjectThemes,
      renderProjectPermissionMatrix,
      bindDom
    };
  }

  global.TaskMDAProjectMembersDomain = {
    createModule
  };
}(window));
