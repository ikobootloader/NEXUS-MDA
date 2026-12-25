/**
 * Retirer un document de projet : de sa seule vue, ou pour tous les membres avec une raison.
 * Un document retiré pour tous va dans la corbeille du projet ; rien n'est effacé sans demande explicite.
 */
(function initDocumentTrashModule(global) {
  'use strict';

  const REASONS = ['Remplacé par une autre version', 'Obsolète', 'Erreur de dépôt'];
  // Ces boutons gardent leur libellé : des icônes seules ne diraient pas pour qui l'action vaut.
  const TEXT_BUTTON = 'class="document-removal-btn" data-action-utility="excluded"';
  const escapeHtml = (value) => global.TaskMDACoreUtils.escapeHtml(value);
  const formatDate = (value) => new Date(value).toLocaleDateString('fr-FR');

  /**
   * - `getApi()` : domaine `documents` de NexusAPI ; `getProjectState(projectId)` ; `canManage(document, state)` ;
   * - `offerUndo(message, result, refresh)` et `refresh({ projectId })` ;
   * - `preview(document)`, `download(document)`, `onTrashed(document, projectId)` et `notify(message)`.
   */
  function createModule({ getApi, getProjectState, canManage, offerUndo, refresh, preview, download, onTrashed, notify }) {
    // ------------------------------------------------------------------ Retirer

    let removalDialog = null;

    /** Renvoie `{ forAll, reason }`, ou `null` si la personne renonce. `note` précise ce que le choix ne concerne pas. */
    function askChoice(title, note = '') {
      removalDialog ||= global.TaskMDAUI.createDialog('document-removal', (event) => {
        const reason = event.target.closest('[data-reason]');
        if (reason) removalDialog.querySelector('#document-removal-reason').value = reason.dataset.reason;
      });
      removalDialog.innerHTML = `
        <form method="dialog">
          <h3 id="document-removal-title" class="section-title text-xl font-extrabold">${escapeHtml(title)}</h3>
          ${note && `<p class="question-text">${escapeHtml(note)}</p>`}
          <fieldset>
            <legend class="sr-only">Pour qui ?</legend>
            <label class="task-export-option"><input type="radio" name="scope" value="me" checked>
              <span><strong>Retirer de ma vue</strong><small>Vos collègues continuent de le voir. Vous pourrez le réafficher.</small></span></label>
            <label class="task-export-option"><input type="radio" name="scope" value="all">
              <span><strong>Retirer pour tous</strong><small>Les membres du projet sont prévenus. Le document reste consultable dans la corbeille et peut être restauré.</small></span></label>
          </fieldset>
          <div class="document-removal-reason">
            <label for="document-removal-reason" class="text-sm font-semibold">Raison (facultative)</label>
            <div class="document-removal-choices">${REASONS.map((reason) => `<button type="button" ${TEXT_BUTTON} data-reason="${reason}">${reason}</button>`).join('')}</div>
            <input id="document-removal-reason" type="text" maxlength="300" placeholder="Expliquez aux membres du projet" class="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">
          </div>
          <div class="task-export-actions">
            <button type="button" ${TEXT_BUTTON} data-close>Annuler</button>
            <button type="submit" value="remove" class="btn-primary px-4 py-2 rounded-lg text-white text-sm font-semibold">Retirer</button>
          </div>
        </form>`;
      removalDialog.returnValue = '';
      removalDialog.showModal();
      return new Promise((resolve) => {
        removalDialog.addEventListener('close', () => {
          const forAll = removalDialog.querySelector('[name="scope"]:checked').value === 'all';
          const reason = removalDialog.querySelector('#document-removal-reason').value;
          resolve(removalDialog.returnValue === 'remove' ? { forAll, reason } : null);
        }, { once: true });
      });
    }

    /** Retire de sa vue, ou pour tous à l'appel de `commit()`. */
    async function apply(doc, target, { forAll, reason }, options = {}) {
      if (!forAll) return getApi().hide(target, options);
      const removed = await getApi().trash(target, reason, options);
      if (!removed.ok) return removed;
      return {
        ...removed,
        async commit() {
          const done = await removed.commit();
          if (!done.ok) return;
          onTrashed(doc, target.projectId);
          await refresh(target);
        }
      };
    }

    /**
     * Une seule question pour plusieurs documents de projet ; aucune si rien n'est à choisir.
     * `others` : documents hors projet du même lot, supprimés dans tous les cas.
     */
    async function askMany(targets, others) {
      const found = await Promise.all(targets.map(async (target) => [await getApi().get(target), await getProjectState(target.projectId)]));
      const hasChoice = found.some(([doc, state]) => doc && state?.project.sharingMode === 'shared' && canManage(doc, state));
      if (!hasChoice) return { forAll: false, reason: '' };
      const note = others ? `${others > 1 ? `Les ${others} documents` : 'Le document'} hors projet ${others > 1 ? 'seront supprimés' : 'sera supprimé'}.` : '';
      return askChoice(targets.length > 1 ? `Retirer ${targets.length} documents de projet` : `Retirer « ${found[0][0].name} »`, note);
    }

    /** Un document du lot, selon la réponse donnée. Dans un projet privé, il n'y a personne d'autre : il va à la corbeille. */
    async function removeOne(target, choice) {
      const [doc, state] = await Promise.all([getApi().get(target), getProjectState(target.projectId)]);
      if (!doc || !state) return { ok: false };
      const isAlone = state.project.sharingMode !== 'shared' && canManage(doc, state);
      return apply(doc, target, isAlone ? { ...choice, forAll: true } : choice, { silent: true });
    }

    /**
     * `options.system` : retrait pour tous déjà autorisé par l'appelant. `onUndone` : écran supplémentaire à remettre à jour.
     * Sans choix à faire (projet privé, ou document d'un collègue), l'action est immédiate. Dans tous les cas, elle est annulable.
     */
    async function remove(target, options, onUndone) {
      const [doc, state] = await Promise.all([getApi().get(target), getProjectState(target.projectId)]);
      if (!doc || !state) {
        notify('Document introuvable');
        return false;
      }
      let choice = { forAll: false };
      if (options.system || canManage(doc, state)) {
        choice = state.project.sharingMode === 'shared' ? await askChoice(`Retirer « ${doc.name} »`) : { forAll: true };
      }
      if (!choice) return false;
      const removed = await apply(doc, target, choice, options);
      if (!removed.ok) return false;
      offerUndo(choice.forAll ? 'Document mis à la corbeille' : 'Document retiré de votre vue', removed, async (undone) => {
        await refresh(undone);
        await onUndone();
      });
      return true;
    }

    // ------------------------------------------------- Corbeille et documents masqués

    let listDialog = null;
    let listProjectId = null;
    let shown = [];

    const button = (action, index, label) => `<button type="button" ${TEXT_BUTTON} data-trash-action="${action}" data-index="${index}">${label}</button>`;

    async function loadSetAside(projectId) {
      const { removed, hidden } = await getApi().listSetAside();
      const inScope = (doc) => !projectId || doc.sourceProjectId === projectId;
      return { removed: removed.filter(inScope), hidden: hidden.filter(inScope) };
    }

    async function renderList(message = '') {
      const { removed, hidden } = await loadSetAside(listProjectId);
      shown = [...removed, ...hidden];
      const row = (doc, index) => {
        const details = doc.removedAt
          ? `Retiré par ${doc.removedByName || 'un membre'} le ${formatDate(doc.removedAt)}${doc.removalReason ? `\u00a0: ${doc.removalReason}` : ''}`
          : 'Masqué pour vous seul';
        return `<li class="document-set-aside">
          <strong>${escapeHtml(doc.name)}</strong>
          <small>${listProjectId ? '' : `${escapeHtml(doc.sourceProjectName)} • `}${escapeHtml(details)}</small>
          <div class="document-removal-choices">
            ${button('preview', index, 'Aperçu')}${button('download', index, 'Télécharger')}
            ${doc.removedAt ? '' : button('show', index, 'Réafficher')}
            ${doc.canRestore ? button('restore', index, 'Restaurer') : ''}
            ${doc.canErase ? button('erase', index, 'Effacer définitivement') : ''}
          </div>
        </li>`;
      };
      const section = (title, docs, offset) => (docs.length ? `<h4 class="font-bold mt-4">${title}</h4><ul>${docs.map((doc, i) => row(doc, offset + i)).join('')}</ul>` : '');
      listDialog.innerHTML = `
        <h3 id="document-trash-title" class="section-title text-xl font-extrabold">Documents retirés</h3>
        <p class="document-trash-status" role="status">${escapeHtml(message)}</p>
        ${shown.length ? '' : '<p class="mt-4">Aucun document retiré.</p>'}
        ${section('Corbeille', removed, 0)}${section('Retirés de ma vue', hidden, removed.length)}
        <div class="task-export-actions"><button type="button" ${TEXT_BUTTON} data-close>Fermer</button></div>`;
    }

    async function runListAction(event) {
      const source = event.target.closest('[data-trash-action]');
      if (!source) return;
      const doc = shown[Number(source.dataset.index)];
      const target = { projectId: doc.sourceProjectId, docId: doc.docId };
      const action = source.dataset.trashAction;
      if (action === 'preview') {
        listDialog.close(); // l'aperçu s'ouvrirait derrière
        preview(doc);
        return;
      }
      if (action === 'download') {
        download(doc);
        return;
      }
      if (action === 'erase' && !await global.TaskMDAUI.askDelete(`Effacer définitivement « ${doc.name} » ?\n\nIl disparaîtra pour tous les membres, avec son fichier du dossier partagé. Cette action est irréversible.`, 'Effacer')) return;
      const done = await getApi()[action](target, { silent: true });
      let message = done.message;
      if (done.ok) {
        message = action === 'restore' ? 'Document restauré pour tous' : 'Document réaffiché';
        if (action === 'erase') message = done.fileKept ? 'Document effacé ; son fichier est conservé car il sert encore ailleurs' : 'Document effacé définitivement';
        await refresh(target);
      }
      await renderList(message);
    }

    /** Liste des documents retirés, de tous les projets ou d'un seul. */
    async function open(projectId = null) {
      listDialog ||= global.TaskMDAUI.createDialog('document-trash', (event) => { void runListAction(event); });
      listProjectId = projectId;
      await global.TaskMDAUI.settleUndo(); // un retrait encore annulable doit déjà figurer dans la liste
      await renderList();
      if (!listDialog.open) listDialog.showModal();
    }

    /** Affiche le bouton d'accès avec le nombre de documents retirés ; il disparaît s'il n'y en a pas. */
    async function updateButton(id, projectId = null) {
      const { removed, hidden } = await loadSetAside(projectId);
      const count = removed.length + hidden.length;
      const element = document.getElementById(id);
      element.classList.toggle('hidden', !count);
      element.textContent = `Documents retirés (${count})`;
    }

    /** Nombre de documents retirés, tous projets confondus. */
    async function count() {
      const { removed, hidden } = await loadSetAside(null);
      return removed.length + hidden.length;
    }

    return { remove, askMany, removeOne, open, count, updateButton };
  }

  global.TaskMDADocumentTrash = { createModule };
}(window));
