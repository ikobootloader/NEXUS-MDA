(function initTaskMDAGlobalDocRefUtilsModule(global) {
  'use strict';

  function createModule() {
    function extractLinkedGlobalDocIdsFromHtml(html = '') {
      const source = String(html || '').trim();
      if (!source) return [];
      const wrapper = global.TaskMDACoreUtils.parseHtmlInert(source);
      const ids = new Set();
      wrapper.querySelectorAll('[data-doc-id]').forEach((node) => {
        const id = String(node.getAttribute('data-doc-id') || '').trim();
        if (id) ids.add(id);
      });
      return Array.from(ids);
    }

    function stripInlineAttachedDocumentBlocksFromHtml(html = '') {
      const source = String(html || '').trim();
      if (!source) return '';
      const wrapper = global.TaskMDACoreUtils.parseHtmlInert(source);
      wrapper.querySelectorAll('[data-doc-id]').forEach((node) => node.remove());
      wrapper.querySelectorAll('[data-open-doc-ref],[data-download-doc-ref]').forEach((node) => {
        const block = node.closest('p,div,li');
        if (block) block.remove();
      });
      wrapper.querySelectorAll('p,div,li').forEach((node) => {
        const txt = String(node.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
        if (!txt) return;
        if (txt.includes('aperçu') && txt.includes('télécharger') && txt.includes('📎'.toLowerCase())) {
          node.remove();
        }
      });
      return String(wrapper.innerHTML || '').trim();
    }

    return {
      extractLinkedGlobalDocIdsFromHtml,
      stripInlineAttachedDocumentBlocksFromHtml
    };
  }

  global.TaskMDAGlobalDocRefUtils = {
    createModule
  };
}(window));
