(function initTaskMDAFeedDigestEditorModule(global) {
  'use strict';

  function createModule(options = {}) {
    function appendDigestBlocksToRichEditor(editorId, fallbackInputId, digestBlocksHtml = []) {
      const blocks = Array.isArray(digestBlocksHtml) ? digestBlocksHtml.filter(Boolean) : [];
      if (!blocks.length) return false;
      const importedHtml = blocks.join('<p><br></p><hr><p><br></p>');
      const quill = options.getQuillEditor?.(editorId);
      const fallbackInput = document.getElementById(fallbackInputId);
      if (quill) {
        const currentHtml = String(quill.root.innerHTML || '').trim();
        const hasExistingDraft = !!currentHtml && currentHtml !== '<p><br></p>';
        const nextHtml = hasExistingDraft
          ? `${currentHtml}<p><br></p><hr><p><br></p>${importedHtml}`
          : importedHtml;
        quill.clipboard.dangerouslyPasteHTML(nextHtml || '<p><br></p>');
        const len = Math.max(0, quill.getLength() - 1);
        quill.setSelection(len, 0, 'user');
        quill.focus();
        if (fallbackInput) {
          fallbackInput.value = options.sanitizeProjectDescriptionHtml?.(String(quill.root.innerHTML || '')) || '';
        }
        return true;
      }
      if (fallbackInput) {
        const currentValue = String(fallbackInput.value || '').trim();
        const stripped = options.stripHtmlTagsForDigest?.(importedHtml) || '';
        fallbackInput.value = currentValue
          ? `${currentValue}\n\n--------------------\n\n${stripped}`
          : stripped;
        fallbackInput.focus();
        return true;
      }
      return false;
    }

    return {
      appendDigestBlocksToRichEditor
    };
  }

  global.TaskMDAFeedDigestEditor = {
    createModule
  };
}(window));
