/* TaskMDA Global Domain Bundle (manual, no-build) */
/* Consolidates taskmda-global-* modules */

/* --- taskmda-message-reactions-outside-ui.js --- */
(function initTaskMdaMessageReactionsOutsideUiModule(global) {
  // Module role: UI/domain boundary for TaskMdaMessageReactionsOutsideUiModule.
  'use strict';

  function createModule(options) {
    // Injected dependencies: callbacks/state accessors provided by taskmda-team orchestrator.
    // Close the project reaction picker on outside click.
    const opts = options || {};
    let bound = false;

    function bindDom() {
      // DOM bindings are attached once; module remains idempotent across repeated init calls.
      if (bound) return;
      bound = true;

      document.addEventListener('click', (event) => {
        const target = event.target;
        const clickedReactionUi = !!target?.closest?.('.discussion-reaction-picker, .discussion-react-trigger-btn');
        if (clickedReactionUi) return;
        if (!opts.getProjectReactionPickerMessageId?.()) return;
        opts.setProjectReactionPickerMessageId?.('');
        const state = opts.getCurrentProjectState?.();
        if (state) opts.renderMessages?.(state.messages || []);
      });
    }

    return {
      bindDom
    };
  }

  global.TaskMDAMessageReactionsOutsideUI = {
    createModule
  };
}(window));

/* --- taskmda-doc-ref-actions-ui.js --- */
(function initTaskMdaDocRefActionsUiModule(global) {
  // Module role: UI/domain boundary for TaskMdaDocRefActionsUiModule.
  'use strict';

  function createModule(options) {
    // Injected dependencies: callbacks/state accessors provided by taskmda-team orchestrator.
    // Delegated document reference actions:
    // handles [data-open-doc-ref] and [data-download-doc-ref] clicks.
    const opts = options || {};
    let bound = false;

    function bindDom() {
      // DOM bindings are attached once; module remains idempotent across repeated init calls.
      if (bound) return;
      bound = true;

      document.addEventListener('click', (event) => {
        const target = event?.target instanceof Element ? event.target.closest('[data-open-doc-ref]') : null;
        if (!(target instanceof HTMLElement)) return;
        event.preventDefault();
        event.stopPropagation();
        const ref = String(target.getAttribute('data-open-doc-ref') || '').trim();
        if (!ref) return;
        opts.openDocumentPreviewByRef?.(ref);
      });

      document.addEventListener('click', (event) => {
        const target = event?.target instanceof Element ? event.target.closest('[data-download-doc-ref]') : null;
        if (!(target instanceof HTMLElement)) return;
        event.preventDefault();
        event.stopPropagation();
        const ref = String(target.getAttribute('data-download-doc-ref') || '').trim();
        if (!ref) return;
        opts.downloadDocumentByRef?.(ref);
      });
    }

    return {
      bindDom
    };
  }

  global.TaskMDADocRefActionsUI = {
    createModule
  };
}(window));
