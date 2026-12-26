(function initTaskMdaAdminUiModule(global) {
  'use strict';

  function bindGlobalNavWithOptions(options, buttonId, view) {
    const opts = options || {};
    document.getElementById(buttonId)?.addEventListener('click', async (e) => {
      e.preventDefault();
      await opts.showGlobalWorkspace?.(view);
      opts.closeMobileSidebar?.();
    });
  }

  function bind(options) {
    const opts = options || {};
    if (global.__taskMdaAdminUiBound) return;
    global.__taskMdaAdminUiBound = true;

    function bindGlobalNav(buttonId, view) {
      bindGlobalNavWithOptions(opts, buttonId, view);
    }

    bindGlobalNav('nav-rgpd', 'rgpd');
    bindGlobalNav('nav-si', 'si');
    bindGlobalNav('nav-cartography', 'cartography');
    bindGlobalNav('nav-settings', 'settings');
  }

  global.TaskMDAAdminUI = {
    bind,
    bindGlobalNavWithOptions
  };
}(window));
