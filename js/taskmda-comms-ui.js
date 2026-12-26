(function initTaskMdaCommsUiModule(global) {
  'use strict';

  function bind(options) {
    const opts = options || {};
    if (global.__taskMdaCommsUiBound) return;
    global.__taskMdaCommsUiBound = true;

    function bindGlobalNav(buttonId, view) {
      if (global.TaskMDAAdminUI && typeof global.TaskMDAAdminUI.bindGlobalNavWithOptions === 'function') {
        global.TaskMDAAdminUI.bindGlobalNavWithOptions(opts, buttonId, view);
        return;
      }
      document.getElementById(buttonId)?.addEventListener('click', async (e) => {
        e.preventDefault();
        await opts.showGlobalWorkspace?.(view);
        opts.closeMobileSidebar?.();
      });
    }

    bindGlobalNav('nav-docs', 'docs');
    bindGlobalNav('nav-notes', 'notes');
    bindGlobalNav('nav-messages', 'messages');
    bindGlobalNav('nav-feed', 'feed');
  }

  global.TaskMDACommsUI = {
    bind
  };
}(window));
