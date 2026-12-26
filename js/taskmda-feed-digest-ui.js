(function initTaskMDAFeedDigestUiModule(global) {
  'use strict';

  function createModule(options = {}) {
    const storageKey = String(options.storageKey || '').trim();

    function normalizeGlobalFeedDigestView(value, fallback = 'compact') {
      const v = String(value || '').trim().toLowerCase();
      if (v === 'full' || v === 'complet') return 'full';
      if (v === 'compact') return 'compact';
      return fallback === 'full' ? 'full' : 'compact';
    }

    async function pickGlobalFeedDigestImportMode() {
      const isFull = await window.TaskMDAUI.askConfirm(
        'Quel digest pour cet import ?',
        { confirmLabel: 'Complet', cancelLabel: 'Compact' }
      );
      const normalized = isFull ? 'full' : 'compact';
      options.setViewMode?.(normalized);
      if (storageKey) localStorage.setItem(storageKey, normalized);
      return normalized;
    }

    return {
      normalizeGlobalFeedDigestView,
      pickGlobalFeedDigestImportMode
    };
  }

  global.TaskMDAFeedDigestUI = {
    createModule
  };
}(window));
