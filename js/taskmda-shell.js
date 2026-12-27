/* TaskMDA Shell Domain Bundle (manual, no-build) */
/* Consolidates shell/header/chrome UI modules */

/* --- taskmda-shell-ui.js --- */
(function initTaskMdaShellUiModule(global) {
  // Module role: UI/domain boundary for TaskMdaShellUiModule.
  'use strict';

  function createModule(options) {
    // Injected dependencies: callbacks/state accessors provided by taskmda-team orchestrator.
    const opts = options || {};
    const SIDEBAR_COMPACT_STORAGE_KEY = 'taskmda_sidebar_compact';
    const SHEET_WIDTH_STORAGE_KEY = 'taskmda_sheet_width';
    const SHEET = { min: 420, list: 400, step: 40 }; // en pixels ; `list` : place laissée à la liste
    let sidebarTransitionTimer = null;
    let shellBound = false;

    function normalizeWorkflowSidebarGroup(rawGroup) {
      const group = String(rawGroup || '').trim().toLowerCase();
      if (group === 'structure' || group === 'processes' || group === 'pilotage' || group === 'referentiels' || group === 'supervision') {
        return group;
      }
      return 'structure';
    }

    /** Mémorise le groupe Workflow affiché, pour le retrouver à la prochaine ouverture. */
    function setActiveWorkflowSidebarGroup(rawGroup) {
      const group = normalizeWorkflowSidebarGroup(rawGroup);
      localStorage.setItem('taskmda_sidebar_workflow_group', group);
      return group;
    }

    const getGroupTabs = (group) => document.querySelector(`[data-nav-tabs="${group}"]`);

    /** Affiche le dernier onglet utilisé d'une entrée du menu, sinon le premier. */
    function openNavGroup(group) {
      const tabs = [...getGroupTabs(group).querySelectorAll('.section-tab:not(.hidden)')];
      const last = localStorage.getItem(`taskmda_nav_${group}`);
      (tabs.find((tab) => tab.id === last) || tabs[0])?.click();
    }

    /** Une entrée du menu dont tous les onglets sont masqués disparaît ; un onglet seul n'est pas affiché. */
    function refreshNavGroups() {
      document.querySelectorAll('#sidebar [data-nav-group]').forEach((link) => {
        const tabs = getGroupTabs(link.dataset.navGroup);
        const count = tabs.querySelectorAll('.section-tab:not(.hidden)').length;
        link.classList.toggle('hidden', count === 0);
        tabs.classList.toggle('hidden', count < 2 || !link.classList.contains('active'));
      });
    }

    function setActiveSidebarNav(navKey) {
      document.querySelectorAll('#sidebar a.nav-link, .section-tab').forEach((link) => {
        const active = link.id === `nav-${navKey}` || Boolean(getGroupTabs(link.dataset.navGroup)?.querySelector(`#nav-${navKey}`));
        link.classList.toggle('active', active);
        if (active) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
        if (active && link.matches('.section-tab')) localStorage.setItem(`taskmda_nav_${link.parentElement.dataset.navTabs}`, link.id);
      });
      refreshNavGroups();
      opts.applyWorkspaceWidthMode?.();
    }

    function openMobileSidebar() {
      document.getElementById('sidebar')?.classList.add('open');
      document.getElementById('mobile-overlay')?.classList.remove('hidden');
    }

    function closeMobileSidebar() {
      document.getElementById('sidebar')?.classList.remove('open');
      document.getElementById('mobile-overlay')?.classList.add('hidden');
    }

    function updateSidebarCollapseButton() {
      const main = document.getElementById('main-content');
      const btn = document.getElementById('btn-sidebar-collapse');
      const icon = document.getElementById('sidebar-collapse-icon');
      const label = document.getElementById('sidebar-collapse-label');
      if (!main || !btn || !icon || !label) return;
      const collapsed = main.classList.contains('sidebar-collapsed');
      icon.textContent = collapsed ? 'left_panel_open' : 'left_panel_close';
      label.textContent = collapsed ? 'Déplier' : 'Réduire';
      const action = collapsed ? 'Déplier' : 'Réduire';
      btn.setAttribute('aria-label', `${action} le menu`);
      btn.setAttribute('title', `${action} le menu`);

      document.querySelectorAll('#sidebar a.nav-link, #btn-create').forEach((link) => {
        if (collapsed) link.title = link.querySelector('.nav-link-label, .sidebar-btn-label').textContent;
        else link.removeAttribute('title');
      });
    }

    function applySidebarCollapsedState(collapsed, persist = true) {
      const main = document.getElementById('main-content');
      if (!main) return;
      const isMobile = global.matchMedia('(max-width: 1023px)').matches;
      const shouldCollapse = !isMobile && !!collapsed;
      main.classList.toggle('sidebar-collapsed', shouldCollapse);
      updateSidebarCollapseButton();
      if (persist) {
        if (shouldCollapse) {
          localStorage.setItem(SIDEBAR_COMPACT_STORAGE_KEY, '1');
        } else {
          localStorage.removeItem(SIDEBAR_COMPACT_STORAGE_KEY);
        }
      }
    }

    function initSidebarCollapsedState() {
      const saved = localStorage.getItem(SIDEBAR_COMPACT_STORAGE_KEY) === '1';
      applySidebarCollapsedState(saved, false);
    }

    function toggleSidebarCollapsed() {
      const main = document.getElementById('main-content');
      if (!main) return;
      const nextCollapsed = !main.classList.contains('sidebar-collapsed');
      main.classList.remove('sidebar-transitioning-collapse', 'sidebar-transitioning-expand');
      main.classList.add('sidebar-transitioning', nextCollapsed ? 'sidebar-transitioning-collapse' : 'sidebar-transitioning-expand');
      if (sidebarTransitionTimer) {
        clearTimeout(sidebarTransitionTimer);
      }
      sidebarTransitionTimer = setTimeout(() => {
        main.classList.remove('sidebar-transitioning', 'sidebar-transitioning-collapse', 'sidebar-transitioning-expand');
        sidebarTransitionTimer = null;
      }, 260);
      applySidebarCollapsedState(nextCollapsed, true);
    }

    // --- Largeur de la fiche de droite, la même pour toutes ------------------------------------------------------------

    const shell = () => document.getElementById('main-content');

    /** Sans largeur : celle d'origine, donnée par la feuille de style. */
    function setSheetWidth(width) {
      if (width) shell().style.setProperty('--sheet-width', `${width}px`);
      else shell().style.removeProperty('--sheet-width');
    }

    function initSheetWidth() {
      setSheetWidth(Number(localStorage.getItem(SHEET_WIDTH_STORAGE_KEY)) || 0);
    }

    function keepSheetWidth(width) {
      setSheetWidth(width);
      if (width) localStorage.setItem(SHEET_WIDTH_STORAGE_KEY, String(width));
      else localStorage.removeItem(SHEET_WIDTH_STORAGE_KEY);
    }

    /** Sous 1 240 px, la fiche passe devant la liste : seul le menu réduit garde sa place. */
    function clampSheetWidth(width) {
      const isOver = global.matchMedia('(max-width: 1240px)').matches;
      const max = global.innerWidth - (isOver ? 72 : document.querySelector('.content').getBoundingClientRect().left + SHEET.list);
      return Math.round(Math.max(SHEET.min, Math.min(max, width)));
    }

    function bindSheetResizer(sheet) {
      const handle = document.createElement('div');
      handle.className = 'sheet-resizer';
      handle.tabIndex = 0;
      Object.entries({ role: 'separator', 'aria-orientation': 'vertical', 'aria-label': 'Largeur de la fiche', 'aria-valuemin': SHEET.min }).forEach(([name, value]) => handle.setAttribute(name, value));
      const readWidth = () => clampSheetWidth(parseInt(getComputedStyle(shell()).getPropertyValue('--sheet-width'), 10));
      const describe = () => {
        handle.setAttribute('aria-valuemax', clampSheetWidth(Infinity));
        handle.setAttribute('aria-valuenow', readWidth());
      };
      let dragged = 0;
      handle.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        handle.setPointerCapture(event.pointerId);
        shell().classList.add('is-resizing');
      });
      handle.addEventListener('pointermove', ({ pointerId, clientX }) => {
        if (!handle.hasPointerCapture(pointerId)) return;
        dragged = clampSheetWidth(global.innerWidth - clientX);
        setSheetWidth(dragged);
      });
      handle.addEventListener('lostpointercapture', () => {
        shell().classList.remove('is-resizing');
        if (dragged) keepSheetWidth(dragged);
        dragged = 0;
      });
      handle.addEventListener('dblclick', () => keepSheetWidth(0));
      handle.addEventListener('focus', describe);
      handle.addEventListener('keydown', (event) => {
        const step = { ArrowLeft: SHEET.step, ArrowRight: -SHEET.step }[event.key];
        if (!step && event.key !== 'Enter') return;
        event.preventDefault();
        event.stopPropagation();
        keepSheetWidth(step ? clampSheetWidth(readWidth() + step) : 0);
        describe();
      });
      sheet.append(handle);
    }

    function bindShellNavigation() {
      if (shellBound) return;
      shellBound = true;
      initSheetWidth();
      document.querySelectorAll('.task-sheet').forEach(bindSheetResizer);

      document.getElementById('mobile-menu-btn')?.addEventListener('click', openMobileSidebar);
      document.getElementById('mobile-overlay')?.addEventListener('click', closeMobileSidebar);

      opts.updateTopbarHeightVar?.();
      global.requestAnimationFrame(() => opts.updateTopbarHeightVar?.());
      global.addEventListener('resize', () => {
        opts.updateTopbarHeightVar?.();
        // Le menu reste réduit tant qu'une fiche occupe la droite de l'écran.
        const sheetOpen = Boolean(document.querySelector('.task-sheet:not(.hidden)'));
        applySidebarCollapsedState(sheetOpen || localStorage.getItem(SIDEBAR_COMPACT_STORAGE_KEY) === '1', false);
      });
      opts.setProjectDocsUploadCollapsed?.(opts.getProjectDocsUploadCollapsed?.());

      document.getElementById('create-menu').addEventListener('click', ({ target }) => {
        const { create } = target.closest('button')?.dataset || {};
        if (create) opts.create[create]();
        closeMobileSidebar();
      });
      document.getElementById('sidebar').addEventListener('click', (e) => {
        const link = e.target.closest('[data-nav-group]');
        if (!link) return;
        e.preventDefault();
        openNavGroup(link.dataset.navGroup);
      });
      document.getElementById('nav-dashboard')?.addEventListener('click', (e) => {
        e.preventDefault();
        opts.showDashboard?.();
        closeMobileSidebar();
      });
      document.getElementById('nav-calendar')?.addEventListener('click', async (e) => {
        e.preventDefault();
        await opts.showGlobalWorkspace?.('calendar');
        closeMobileSidebar();
      });
      document.getElementById('nav-workflow')?.addEventListener('click', async (e) => {
        e.preventDefault();
        await opts.openWorkflowSidebarGroup?.(localStorage.getItem('taskmda_sidebar_workflow_group'));
      });
    }

    return {
      closeMobileSidebar,
      applySidebarCollapsedState,
      initSidebarCollapsedState,
      toggleSidebarCollapsed,
      setActiveSidebarNav,
      refreshNavGroups,
      setActiveWorkflowSidebarGroup,
      bindShellNavigation
    };
  }

  global.TaskMDAShellUI = {
    createModule
  };
}(window));

/* --- taskmda-shell-notifications.js --- */
(function initTaskMdaShellNotificationsModule(global) {
  // Module role: UI/domain boundary for TaskMdaShellNotificationsModule.
  'use strict';

  function createModule(options) {
    // Injected dependencies: callbacks/state accessors provided by taskmda-team orchestrator.
    const opts = options || {};
    let bound = false;

    function bindDom() {
      // DOM bindings are attached once; module remains idempotent across repeated init calls.
      if (bound) return;
      bound = true;

      document.getElementById('btn-notifications')?.addEventListener('click', (e) => {
        e.stopPropagation();
        opts.toggleNotificationsPanel?.();
      });
      document.getElementById('btn-notif-mark-read')?.addEventListener('click', () => {
        opts.markAllNotificationsRead?.();
      });
      document.getElementById('btn-notif-clear')?.addEventListener('click', () => {
        opts.clearNotifications?.();
      });
      document.addEventListener('click', (e) => {
        const panel = document.getElementById('notifications-panel');
        const btn = document.getElementById('btn-notifications');
        if (!panel || panel.classList.contains('hidden')) return;
        if (panel.contains(e.target) || btn?.contains(e.target)) return;
        opts.toggleNotificationsPanel?.(false);
      });
    }

    return {
      bindDom
    };
  }

  global.TaskMDAShellNotifications = {
    createModule
  };
}(window));

/* --- taskmda-header-search.js --- */
(function initTaskMdaHeaderSearchModule(global) {
  // Module role: UI/domain boundary for TaskMdaHeaderSearchModule.
  'use strict';

  function createModule(options) {
    // Injected dependencies: callbacks/state accessors provided by taskmda-team orchestrator.
    const opts = options || {};
    let bound = false;
    let debounceTimer = null;
    let requestToken = 0;

    function clearDebounce() {
      if (!debounceTimer) return;
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }

    function bindDom() {
      // DOM bindings are attached once; module remains idempotent across repeated init calls.
      if (bound) return;
      bound = true;

      const searchInput = document.getElementById('search-input');
      const resultsPanel = document.getElementById('header-search-results');
      if (!searchInput || !resultsPanel) return;

      searchInput.addEventListener('input', async (e) => {
        const query = String(e?.target?.value || '').trim();
        opts.setGlobalSearchQuery?.(query);
        await opts.onSearchContextChanged?.(query);

        clearDebounce();
        const token = ++requestToken;
        if (!query || query.length < 2) {
          opts.setResults?.([]);
          opts.hideResults?.();
          return;
        }
        debounceTimer = setTimeout(async () => {
          const results = await opts.buildResults?.(query);
          if (token !== requestToken) return;
          const safeResults = Array.isArray(results) ? results : [];
          opts.setResults?.(safeResults);
          opts.setActiveIndex?.(safeResults.length > 0 ? 0 : -1);
          opts.renderResults?.();
        }, 170);
      });

      searchInput.addEventListener('focus', () => {
        const query = String(searchInput.value || '').trim();
        if (query.length >= 2 && (opts.getResults?.().length || 0) > 0) {
          opts.renderResults?.();
        }
      });

      searchInput.addEventListener('keydown', async (e) => {
        if (e.key === 'Escape') {
          opts.hideResults?.();
          return;
        }
        const results = opts.getResults?.() || [];
        if (!results.length) return;
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          const current = Number(opts.getActiveIndex?.() || 0);
          opts.setActiveIndex?.(Math.min(results.length - 1, current + 1));
          opts.renderResults?.();
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          const current = Number(opts.getActiveIndex?.() || 0);
          opts.setActiveIndex?.(Math.max(0, current - 1));
          opts.renderResults?.();
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          const current = Number(opts.getActiveIndex?.() || 0);
          const idx = current >= 0 ? current : 0;
          const item = results[idx];
          if (item) await opts.executeResult?.(item);
        }
      });

      resultsPanel.addEventListener('click', async (e) => {
        const row = e.target?.closest?.('[data-search-result-index]');
        if (!row) return;
        const idx = Number(row.dataset.searchResultIndex);
        const results = opts.getResults?.() || [];
        if (!Number.isFinite(idx) || idx < 0 || idx >= results.length) return;
        await opts.executeResult?.(results[idx]);
      });

      document.addEventListener('click', (e) => {
        const wrap = document.getElementById('header-search-wrap');
        if (!wrap) return;
        if (wrap.contains(e.target)) return;
        opts.hideResults?.();
      });
    }

    return {
      bindDom
    };
  }

  global.TaskMDAHeaderSearch = {
    createModule
  };
}(window));
