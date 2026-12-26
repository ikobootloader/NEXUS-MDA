(function initTaskMdaEmailGeneratorModule(global) {
  'use strict';

  function createModule(options) {
    const opts = options || {};
    const actions = opts.actions || {};
    const helpers = opts.helpers || {};
    let bound = false;
    let state = null;
    let savedEditorRange = null;
    let saveTimer = 0;

    const DEFAULT_TEMPLATE = {
      id: 'default',
      name: 'Modèle par défaut',
      to: '',
      cc: '',
      bcc: '',
      subject: 'Information {{app_name}} - {{date}}',
      bodyHtml: '<p>Bonjour,</p><p>Message à personnaliser.</p><p>Cordialement,<br>{{user_name}}</p>'
    };

    function normalizeState(raw) {
      const source = raw && typeof raw === 'object' ? raw : {};
      const templates = Array.isArray(source.templates) && source.templates.length
        ? source.templates
        : [DEFAULT_TEMPLATE];
      const selectedTemplateId = String(source.selectedTemplateId || templates[0]?.id || DEFAULT_TEMPLATE.id).trim();
      return {
        templates: templates.map((tpl, index) => ({
          id: String(tpl?.id || `tpl-${Date.now()}-${index}`),
          name: String(tpl?.name || `Modèle ${index + 1}`),
          to: String(tpl?.to || ''),
          cc: String(tpl?.cc || ''),
          bcc: String(tpl?.bcc || ''),
          subject: String(tpl?.subject || ''),
          bodyHtml: String(tpl?.bodyHtml || '<p></p>')
        })),
        selectedTemplateId
      };
    }

    async function loadState() {
      const raw = await actions.load?.();
      state = normalizeState(raw);
    }

    async function saveState() {
      clearTimeout(saveTimer);
      saveTimer = 0;
      await actions.save?.(state);
    }

    /** Pendant la saisie : l'aperçu suit, l'enregistrement attend une pause. */
    function onEdited() {
      renderPreview();
      renderTemplateSelect();
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        saveState().catch((error) => {
          console.error('Email template not saved:', error);
          helpers.showToast?.('Ce modèle n’a pas pu être enregistré');
        });
      }, 400);
    }

    /** Rien ne se perd si la page se ferme avant la pause. */
    function saveNow() {
      if (saveTimer) void saveState();
    }

    function getDom() {
      return {
        select: document.getElementById('email-generator-template-select'),
        name: document.getElementById('email-generator-template-name'),
        to: document.getElementById('email-generator-to'),
        cc: document.getElementById('email-generator-cc'),
        bcc: document.getElementById('email-generator-bcc'),
        subject: document.getElementById('email-generator-subject'),
        editor: document.getElementById('email-generator-editor'),
        preview: document.getElementById('email-generator-preview')
      };
    }

    function currentTemplate() {
      if (!state) return null;
      const current = state.templates.find((tpl) => tpl.id === state.selectedTemplateId);
      if (current) return current;
      state.selectedTemplateId = state.templates[0]?.id || DEFAULT_TEMPLATE.id;
      return state.templates[0] || null;
    }

    function computeVars() {
      const date = new Date();
      return {
        app_name: String(helpers.getAppName?.() || 'NEXUS MDA'),
        user_name: String(helpers.getUserName?.() || 'Utilisateur'),
        date: date.toLocaleDateString('fr-FR'),
        project_name: String(helpers.getProjectName?.() || ''),
        task_title: String(helpers.getTaskTitle?.() || ''),
        status: String(helpers.getStatus?.() || '')
      };
    }

    function applyVars(text, vars) {
      return String(text || '').replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (m, key) => {
        const value = vars[String(key || '').toLowerCase()];
        return value == null ? m : String(value);
      });
    }

    function templateToDom(tpl) {
      const dom = getDom();
      if (!dom.editor) return;
      dom.name.value = tpl?.name || '';
      dom.to.value = tpl?.to || '';
      dom.cc.value = tpl?.cc || '';
      dom.bcc.value = tpl?.bcc || '';
      dom.subject.value = tpl?.subject || '';
      dom.editor.innerHTML = tpl?.bodyHtml || '<p></p>';
      savedEditorRange = null;
      document.getElementById('email-generator-copies').open = !!(tpl?.cc || tpl?.bcc);
    }

    function domToTemplate() {
      const tpl = currentTemplate();
      if (!tpl) return;
      const dom = getDom();
      tpl.name = String(dom.name?.value || '').trim() || tpl.name;
      tpl.to = String(dom.to?.value || '').trim();
      tpl.cc = String(dom.cc?.value || '').trim();
      tpl.bcc = String(dom.bcc?.value || '').trim();
      tpl.subject = String(dom.subject?.value || '').trim();
      tpl.bodyHtml = String(dom.editor?.innerHTML || '').trim() || '<p></p>';
    }

    function renderTemplateSelect() {
      const dom = getDom();
      if (!dom.select) return;
      dom.select.innerHTML = state.templates
        .map((tpl) => `<option value="${helpers.escapeHtml?.(tpl.id) || tpl.id}">${helpers.escapeHtml?.(tpl.name) || tpl.name}</option>`)
        .join('');
      dom.select.value = state.selectedTemplateId;
      document.getElementById('btn-email-generator-delete-template').classList.toggle('hidden', state.templates.length < 2);
    }

    function renderPreview() {
      const dom = getDom();
      if (!dom.preview) return;
      domToTemplate();
      const tpl = currentTemplate();
      const vars = computeVars();
      const subject = applyVars(tpl?.subject || '', vars);
      const body = applyVars(tpl?.bodyHtml || '', vars);
      dom.preview.innerHTML = `<p><strong>Objet :</strong> ${helpers.escapeHtml?.(subject) || subject}</p>${body}`;
    }

    async function render() {
      if (!state) await loadState();
      const tpl = currentTemplate();
      renderTemplateSelect();
      templateToDom(tpl);
      renderPreview();
    }

    async function createTemplate() {
      if (!state) await loadState();
      const next = {
        id: `tpl-${Date.now()}`,
        name: `Modèle ${state.templates.length + 1}`,
        to: '',
        cc: '',
        bcc: '',
        subject: '',
        bodyHtml: '<p></p>'
      };
      state.templates.push(next);
      state.selectedTemplateId = next.id;
      await saveState();
      await render();
    }

    async function deleteTemplate() {
      const removed = currentTemplate();
      if (!removed || !await global.TaskMDAUI.askDelete(`Supprimer le modèle « ${removed.name} » ?`)) return;
      state.templates = state.templates.filter((tpl) => tpl !== removed);
      state.selectedTemplateId = state.templates[0]?.id || DEFAULT_TEMPLATE.id;
      await saveState();
      await render();
      helpers.showToast?.('Modèle supprimé');
    }

    /** Rend au message la place du curseur, perdue en cliquant sur un bouton. */
    function restoreEditorRange() {
      const editor = document.getElementById('email-generator-editor');
      const range = savedEditorRange;
      editor.focus();
      if (!range) return;
      const selection = global.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    }

    async function applyEditorCommand(cmd) {
      if (cmd === 'createLink') {
        const answer = await global.TaskMDAUI.ask({ title: 'Insérer un lien', fields: [{ name: 'url', label: 'Adresse du lien', placeholder: 'https://…', required: true }], confirmLabel: 'Insérer' });
        if (!answer) return;
        restoreEditorRange();
        document.execCommand('createLink', false, answer.url);
        return;
      }
      restoreEditorRange();
      document.execCommand(cmd, false, null);
    }

    function insertVariable(name) {
      restoreEditorRange();
      document.execCommand('insertText', false, `{{${name}}}`);
      onEdited();
    }

    /** Avec la mise en forme là où elle est acceptée, en texte simple ailleurs. */
    async function copyMessage() {
      domToTemplate();
      const html = applyVars(currentTemplate()?.bodyHtml || '', computeVars());
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([toPlainText(html)], { type: 'text/plain' })
      })]);
      helpers.showToast?.('Message copié');
    }

    function toPlainText(html) {
      const tmp = global.TaskMDACoreUtils.parseHtmlInert(html);
      tmp.querySelectorAll('br').forEach((node) => node.replaceWith('\n'));
      tmp.querySelectorAll('p,div,li').forEach((node) => {
        if (node && node.textContent && !/\n$/.test(node.textContent)) node.append('\n');
      });
      return String(tmp.textContent || tmp.innerText || '')
        .replace(/\u00a0/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }

    function openMailto() {
      domToTemplate();
      const tpl = currentTemplate();
      const vars = computeVars();
      const subject = applyVars(tpl?.subject || '', vars);
      const body = toPlainText(applyVars(tpl?.bodyHtml || '', vars));
      const enc = (value) => encodeURIComponent(String(value || ''));
      const pairs = [];
      if (tpl?.cc) pairs.push(`cc=${enc(applyVars(tpl.cc, vars).replace(/;/g, ','))}`);
      if (tpl?.bcc) pairs.push(`bcc=${enc(applyVars(tpl.bcc, vars).replace(/;/g, ','))}`);
      if (subject) pairs.push(`subject=${enc(subject)}`);
      if (body) pairs.push(`body=${enc(body)}`);
      const to = enc(applyVars(tpl?.to || '', vars).replace(/;/g, ','));
      const query = pairs.join('&');
      global.location.href = `mailto:${to}${query ? `?${query}` : ''}`;
    }

    function bindDom() {
      if (bound) return;
      bound = true;

      document.getElementById('email-generator-template-select')?.addEventListener('change', async (e) => {
        if (!state) await loadState();
        state.selectedTemplateId = String(e?.target?.value || '').trim();
        await saveState();
        await render();
      });
      document.getElementById('btn-email-generator-new-template')?.addEventListener('click', async () => {
        await createTemplate();
      });
      document.getElementById('btn-email-generator-delete-template')?.addEventListener('click', async () => {
        await deleteTemplate();
      });
      document.getElementById('email-generator-toolbar')?.addEventListener('mousedown', (e) => {
        e.preventDefault();
      });
      document.getElementById('email-generator-toolbar')?.addEventListener('click', async (e) => {
        const button = e?.target instanceof Element ? e.target.closest('[data-email-cmd]') : null;
        if (!button) return;
        const cmd = String(button.getAttribute('data-email-cmd') || '').trim();
        if (!cmd) return;
        await applyEditorCommand(cmd);
        onEdited();
      });
      const variables = document.getElementById('email-generator-variables');
      variables?.addEventListener('mousedown', (e) => e.preventDefault());
      variables?.addEventListener('click', (e) => {
        const name = e.target.closest('button')?.dataset.emailVariable;
        if (name) insertVariable(name);
      });
      global.addEventListener('pagehide', saveNow);
      ['email-generator-template-name', 'email-generator-to', 'email-generator-cc', 'email-generator-bcc', 'email-generator-subject']
        .forEach((id) => {
          document.getElementById(id)?.addEventListener('input', onEdited);
        });
      document.getElementById('email-generator-editor')?.addEventListener('input', onEdited);
      const persistEditorRange = () => {
        const editor = document.getElementById('email-generator-editor');
        const selection = global.getSelection?.();
        if (!editor || !selection || selection.rangeCount === 0) return;
        const range = selection.getRangeAt(0);
        if (!editor.contains(range.commonAncestorContainer)) return;
        savedEditorRange = range.cloneRange();
      };
      ['keyup', 'mouseup', 'focus', 'input'].forEach((type) => {
        document.getElementById('email-generator-editor')?.addEventListener(type, persistEditorRange);
      });
      document.getElementById('btn-email-generator-copy')?.addEventListener('click', () => {
        copyMessage().catch(() => helpers.showToast?.('Copie impossible sur ce navigateur'));
      });
      document.getElementById('btn-email-generator-open-mailto')?.addEventListener('click', () => {
        openMailto();
      });
    }

    return {
      bindDom,
      render
    };
  }

  global.TaskMDAEmailGenerator = {
    createModule
  };
}(window));
