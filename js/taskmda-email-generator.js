(function initTaskMdaEmailGeneratorModule(global) {
  'use strict';

  const FIELDS = ['to', 'cc', 'bcc', 'subject'];
  const toTemplate = (values) => ({ to: '', cc: '', bcc: '', subject: '', bodyHtml: '<p></p>', ...values });

  /** E-mails types. `load`, `save` : leur enregistrement ; `getAppName`, `getUserName` : valeurs des variables du même nom. */
  function createModule({ load, save, notify, escapeHtml, getAppName, getUserName }) {
    const byId = (id) => document.getElementById(`email-generator-${id}`);
    let isBound = false;
    let state = null;
    let savedEditorRange = null;
    let saveTimer = 0;

    async function loadState() {
      state = await load() || {};
      const templates = state.templates?.length ? state.templates : [{
        id: 'default', name: 'Modèle par défaut', subject: 'Information {{app_name}} - {{date}}',
        bodyHtml: '<p>Bonjour,</p><p>Message à personnaliser.</p><p>Cordialement,<br>{{user_name}}</p>'
      }];
      state.templates = templates.map((template) => toTemplate(template));
    }

    async function saveState() {
      clearTimeout(saveTimer);
      saveTimer = 0;
      await save(state);
    }

    /** Pendant la saisie : l'aperçu suit, l'enregistrement attend une pause. */
    function onEdited() {
      renderPreview();
      renderTemplateSelect();
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        saveState().catch((error) => {
          console.error('Email template not saved:', error);
          notify('Ce modèle n’a pas pu être enregistré');
        });
      }, 400);
    }

    const currentTemplate = () => state.templates.find(({ id }) => id === state.selectedTemplateId) || state.templates[0];

    function fillVariables(text, encode = String) {
      const values = { app_name: getAppName(), user_name: getUserName(), date: new Date().toLocaleDateString('fr-FR') };
      return text.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (written, name) => (Object.hasOwn(values, name.toLowerCase()) ? encode(values[name.toLowerCase()]) : written));
    }

    /** Corps du message : ce qui remplace une variable est du texte, pas du HTML. */
    const fillBody = () => fillVariables(currentTemplate().bodyHtml, escapeHtml);

    /** Reprend dans le modèle ce qui est écrit à l'écran. */
    function readForm() {
      const template = currentTemplate();
      template.name = byId('template-name').value.trim() || template.name;
      FIELDS.forEach((field) => { template[field] = byId(field).value.trim(); });
      template.bodyHtml = byId('editor').innerHTML.trim() || '<p></p>';
    }

    function renderTemplateSelect() {
      byId('template-select').innerHTML = state.templates.map(({ id, name }) => `<option value="${escapeHtml(id)}">${escapeHtml(name)}</option>`).join('');
      byId('template-select').value = currentTemplate().id;
      document.getElementById('btn-email-generator-delete-template').classList.toggle('hidden', state.templates.length < 2);
    }

    function renderPreview() {
      readForm();
      byId('preview').innerHTML = `<p><strong>Objet :</strong> ${escapeHtml(fillVariables(currentTemplate().subject))}</p>${fillBody()}`;
    }

    async function render() {
      if (!state) await loadState();
      const template = currentTemplate();
      renderTemplateSelect();
      byId('template-name').value = template.name;
      FIELDS.forEach((field) => { byId(field).value = template[field]; });
      byId('editor').innerHTML = template.bodyHtml;
      byId('copies').open = Boolean(template.cc || template.bcc);
      savedEditorRange = null;
      renderPreview();
    }

    async function choose(id) {
      state.selectedTemplateId = id;
      await saveState();
      await render();
    }

    async function createTemplate() {
      const id = `tpl-${Date.now()}`;
      state.templates.push(toTemplate({ id, name: `Modèle ${state.templates.length + 1}` }));
      await choose(id);
    }

    async function deleteTemplate() {
      const removed = currentTemplate();
      if (!await global.TaskMDAUI.askDelete(`Supprimer le modèle « ${removed.name} » ?`)) return;
      state.templates = state.templates.filter((template) => template !== removed);
      await choose(state.templates[0].id);
      notify('Modèle supprimé');
    }

    /** Rend au message la place du curseur, perdue en cliquant sur un bouton. */
    function restoreEditorRange() {
      byId('editor').focus();
      if (!savedEditorRange) return;
      const selection = global.getSelection();
      selection.removeAllRanges();
      selection.addRange(savedEditorRange);
    }

    async function applyEditorCommand(command) {
      const answer = command === 'createLink' && await global.TaskMDAUI.ask({ title: 'Insérer un lien', fields: [{ name: 'url', label: 'Adresse du lien', placeholder: 'https://…', required: true }], confirmLabel: 'Insérer' });
      if (command === 'createLink' && !answer) return;
      restoreEditorRange();
      document.execCommand(command, false, answer ? answer.url : null);
      onEdited();
    }

    /** Avec la mise en forme là où elle est acceptée, en texte simple ailleurs. */
    async function copyMessage() {
      readForm();
      const html = fillBody();
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([global.TaskMDACoreUtils.htmlToText(html)], { type: 'text/plain' })
      })]);
      notify('Message copié');
    }

    function openMailto() {
      readForm();
      const template = currentTemplate();
      const readPeople = (field) => fillVariables(template[field]).replace(/;/g, ',');
      const query = Object.entries({ cc: readPeople('cc'), bcc: readPeople('bcc'), subject: fillVariables(template.subject), body: global.TaskMDACoreUtils.htmlToText(fillBody()) })
        .filter(([, value]) => value).map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('&');
      global.location.href = `mailto:${encodeURIComponent(readPeople('to'))}${query && `?${query}`}`;
    }

    function bindDom() {
      if (isBound) return;
      isBound = true;
      const onClick = (id, action) => document.getElementById(id).addEventListener('click', action);
      byId('template-select').addEventListener('change', ({ target }) => choose(target.value));
      onClick('btn-email-generator-new-template', createTemplate);
      onClick('btn-email-generator-delete-template', deleteTemplate);
      onClick('btn-email-generator-copy', () => copyMessage().catch(() => notify('Copie impossible sur ce navigateur')));
      onClick('btn-email-generator-open-mailto', openMailto);
      // Un clic sur ces boutons ne retire pas le curseur du message.
      ['toolbar', 'variables'].forEach((id) => byId(id).addEventListener('mousedown', (event) => event.preventDefault()));
      byId('toolbar').addEventListener('click', ({ target }) => {
        const command = target.closest('[data-email-cmd]')?.dataset.emailCmd;
        if (command) void applyEditorCommand(command);
      });
      byId('variables').addEventListener('click', ({ target }) => {
        const name = target.closest('button')?.dataset.emailVariable;
        if (!name) return;
        restoreEditorRange();
        document.execCommand('insertText', false, `{{${name}}}`);
        onEdited();
      });
      ['template-name', ...FIELDS, 'editor'].forEach((id) => byId(id).addEventListener('input', onEdited));
      ['keyup', 'mouseup', 'focus', 'input'].forEach((type) => byId('editor').addEventListener(type, () => {
        const selection = global.getSelection();
        const range = selection.rangeCount && selection.getRangeAt(0);
        if (range && byId('editor').contains(range.commonAncestorContainer)) savedEditorRange = range.cloneRange();
      }));
      // Rien ne se perd si la page se ferme avant la pause.
      global.addEventListener('pagehide', () => { if (saveTimer) void saveState(); });
    }

    return { bindDom, render };
  }

  global.TaskMDAEmailGenerator = { createModule };
}(window));
