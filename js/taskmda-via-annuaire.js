(function initTaskMdaViaAnnuaireUiModule(global) {
  'use strict';

  function createModule(options) {
    const opts = options || {};
    const initialState = opts.initialState || {};
    const internalState = {
      liveSearchState: initialState.liveSearchState && typeof initialState.liveSearchState === 'object'
        ? initialState.liveSearchState
        : {},
      runtimeCache: initialState.runtimeCache && typeof initialState.runtimeCache === 'object'
        ? initialState.runtimeCache
        : {},
      rorUnavailable: !!initialState.rorUnavailable,
      rorUnavailableReason: String(initialState.rorUnavailableReason || ''),
      rorProbeDone: !!initialState.rorProbeDone,
      rorSettingsLoaded: !!initialState.rorSettingsLoaded,
      rorSettingsCache: initialState.rorSettingsCache && typeof initialState.rorSettingsCache === 'object'
        ? initialState.rorSettingsCache
        : {},
      rorEmailCache: initialState.rorEmailCache instanceof Map ? initialState.rorEmailCache : new Map(),
      rorOrganizationCache: initialState.rorOrganizationCache instanceof Map ? initialState.rorOrganizationCache : new Map(),
      banSearchState: initialState.banSearchState && typeof initialState.banSearchState === 'object'
        ? initialState.banSearchState
        : {},
      annuaireSubtab: String(initialState.annuaireSubtab || 'esms') === 'addresses' ? 'addresses' : 'esms'
    };
    // Lignes déjà lues du dernier département : chercher un autre mot ne rappelle pas la source.
    let departmentRows = { code: '', rows: [], isPartial: false };
    let liveTurn = 0;
    let banTurn = 0;
    /** N'écrase pas ce que la personne est en train de saisir. */
    const fill = (input, value) => { if (document.activeElement !== input) input.value = value; };
    const whenTypingStops = (action) => {
      let timer = 0;
      return () => {
        clearTimeout(timer);
        timer = setTimeout(action, 400);
      };
    };
    const state = {
      getLiveSearchState: opts.state?.getLiveSearchState || (() => internalState.liveSearchState),
      setLiveSearchState: opts.state?.setLiveSearchState || ((value) => {
        if (value && typeof value === 'object') internalState.liveSearchState = value;
      }),
      getRuntimeCache: opts.state?.getRuntimeCache || (() => internalState.runtimeCache),
      setRuntimeCache: opts.state?.setRuntimeCache || ((value) => {
        if (value && typeof value === 'object') internalState.runtimeCache = value;
      }),
      getRorUnavailable: opts.state?.getRorUnavailable || (() => internalState.rorUnavailable),
      setRorUnavailable: opts.state?.setRorUnavailable || ((value) => {
        internalState.rorUnavailable = !!value;
      }),
      getRorUnavailableReason: opts.state?.getRorUnavailableReason || (() => internalState.rorUnavailableReason),
      setRorUnavailableReason: opts.state?.setRorUnavailableReason || ((value) => {
        internalState.rorUnavailableReason = String(value || '');
      }),
      getRorProbeDone: opts.state?.getRorProbeDone || (() => internalState.rorProbeDone),
      setRorProbeDone: opts.state?.setRorProbeDone || ((value) => {
        internalState.rorProbeDone = !!value;
      }),
      getRorSettingsLoaded: opts.state?.getRorSettingsLoaded || (() => internalState.rorSettingsLoaded),
      setRorSettingsLoaded: opts.state?.setRorSettingsLoaded || ((value) => {
        internalState.rorSettingsLoaded = !!value;
      }),
      getRorSettingsCache: opts.state?.getRorSettingsCache || (() => internalState.rorSettingsCache),
      setRorSettingsCache: opts.state?.setRorSettingsCache || ((value) => {
        internalState.rorSettingsCache = value && typeof value === 'object' ? value : {};
      }),
      getRorEmailCache: opts.state?.getRorEmailCache || (() => internalState.rorEmailCache),
      clearRorEmailCache: opts.state?.clearRorEmailCache || (() => {
        internalState.rorEmailCache.clear();
      }),
      getRorOrganizationCache: opts.state?.getRorOrganizationCache || (() => internalState.rorOrganizationCache),
      clearRorOrganizationCache: opts.state?.clearRorOrganizationCache || (() => {
        internalState.rorOrganizationCache.clear();
      }),
      getBanSearchState: opts.state?.getBanSearchState || (() => internalState.banSearchState),
      setBanSearchState: opts.state?.setBanSearchState || ((value) => {
        if (value && typeof value === 'object') internalState.banSearchState = value;
      }),
      getAnnuaireSubtab: opts.state?.getAnnuaireSubtab || (() => internalState.annuaireSubtab),
      setAnnuaireSubtab: opts.state?.setAnnuaireSubtab || ((value) => {
        internalState.annuaireSubtab = String(value || '') === 'addresses' ? 'addresses' : 'esms';
      })
    };
    const actions = opts.actions || {};
    const helpers = opts.helpers || {};

    function getViaAnnuaireLiveDepartments() {
      const runtimeCache = state.getRuntimeCache?.() || {};
      const runtime = Array.isArray(runtimeCache?.departements)
        ? runtimeCache.departements.filter((item) => actions.normalizeViaAnnuaireDepartmentCode?.(item?.id))
        : [];
      if (runtime.length > 0) return runtime;
      return actions.getViaAnnuaireFallbackDepartments?.() || [];
    }

    function readViaAnnuaireLiveSearchInputs() {
      const domainInput = document.getElementById('via-annuaire-live-domain');
      const departmentInput = document.getElementById('via-annuaire-live-departement');
      const keywordInput = document.getElementById('via-annuaire-live-keyword');
      const sortInput = document.getElementById('via-annuaire-live-sort');
      return {
        domain: actions.normalizeViaAnnuaireLiveDomain?.(domainInput?.value),
        departmentCode: actions.normalizeViaAnnuaireDepartmentCode?.(departmentInput?.value),
        keyword: String(keywordInput?.value || '').trim(),
        sortKey: actions.normalizeViaAnnuaireLiveSortKey?.(sortInput?.value)
      };
    }

    function readViaAnnuaireBanSearchInputs() {
      const queryInput = document.getElementById('via-annuaire-ban-query');
      const postcodeInput = document.getElementById('via-annuaire-ban-postcode');
      const cityInput = document.getElementById('via-annuaire-ban-city');
      const typeInput = document.getElementById('via-annuaire-ban-type');
      return {
        query: String(queryInput?.value || '').trim(),
        postcode: String(postcodeInput?.value || '').trim(),
        city: String(cityInput?.value || '').trim(),
        type: String(typeInput?.value || '').trim()
      };
    }

    function renderViaAnnuaireBanSearchPanel() {
      const queryInput = document.getElementById('via-annuaire-ban-query');
      const postcodeInput = document.getElementById('via-annuaire-ban-postcode');
      const cityInput = document.getElementById('via-annuaire-ban-city');
      const typeInput = document.getElementById('via-annuaire-ban-type');
      const meta = document.getElementById('via-annuaire-ban-meta');
      const results = document.getElementById('via-annuaire-ban-results');
      if (!queryInput || !postcodeInput || !cityInput || !typeInput || !meta || !results) return;

      const currentState = state.getBanSearchState?.() || {};
      fill(queryInput, String(currentState.query || ''));
      fill(postcodeInput, String(currentState.postcode || ''));
      fill(cityInput, String(currentState.city || ''));
      fill(typeInput, String(currentState.type || ''));

      const rows = Array.isArray(currentState.results) ? currentState.results : [];
      if (currentState.loading) meta.textContent = 'Recherche…';
      else if (currentState.lastError) meta.textContent = `La recherche n’a pas abouti : ${currentState.lastError}`;
      else if (String(currentState.query || '').length < 3) meta.textContent = '';
      else meta.textContent = rows.length ? `${rows.length} adresse${rows.length > 1 ? 's' : ''}` : 'Aucune adresse ne correspond.';

      results.innerHTML = rows.map((row) => {
        const line1 = helpers.escapeHtml?.(String(row.label || '').trim()) || '';
        const line2Raw = [row.postcode, row.city, row.context].filter(Boolean).join(' - ');
        const line2 = helpers.escapeHtml?.(line2Raw) || '';
        const typeLabel = helpers.escapeHtml?.(String(row.type || 'adresse')) || 'adresse';
        const score = Number.isFinite(Number(row.score)) ? Number(row.score).toFixed(2) : '-';
        const encodedAddress = encodeURIComponent(String(row.label || '').trim());
        return `
          <article class="p-3 border-b border-slate-100 last:border-b-0">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <p class="text-sm font-semibold text-slate-800 break-words">${line1}</p>
                <p class="text-xs text-slate-500 mt-0.5 break-words">${line2}</p>
                <p class="text-[11px] text-slate-400 mt-1">Type: ${typeLabel} • Score: ${helpers.escapeHtml?.(score) || score}</p>
              </div>
              <button type="button" class="task-action-btn task-action-btn-subtle px-2 py-1 text-xs font-semibold via-annuaire-ban-copy-btn" data-ban-address="${helpers.escapeHtml?.(encodedAddress) || encodedAddress}" data-action-kind="default" data-action-label="Copier" aria-label="Copier adresse BAN">
                <span class="material-symbols-outlined taskmda-action-icon" aria-hidden="true">content_copy</span>
              </button>
            </div>
          </article>
        `;
      }).join('');

      results.querySelectorAll('.via-annuaire-ban-copy-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const encoded = String(btn.getAttribute('data-ban-address') || '').trim();
          const address = decodeURIComponent(encoded);
          if (!address) return;
          try {
            await navigator.clipboard.writeText(address);
            helpers.showToast?.('Adresse copiée');
          } catch {
            helpers.showToast?.('Copie impossible sur ce navigateur');
          }
        });
      });
    }

    async function runViaAnnuaireBanSearch() {
      const turn = ++banTurn;
      const input = readViaAnnuaireBanSearchInputs();
      const isTooShort = input.query.length < 3; // refusé par la source
      state.setBanSearchState?.({
        ...state.getBanSearchState?.(),
        ...input,
        loading: !isTooShort,
        lastError: '',
        ...(isTooShort ? { results: [], total: 0 } : {})
      });
      renderViaAnnuaireBanSearchPanel();
      if (isTooShort) return;
      try {
        const params = new URLSearchParams();
        params.set('q', input.query);
        params.set('limit', '15');
        params.set('autocomplete', '1');
        if (input.postcode) params.set('postcode', input.postcode);
        if (input.city) params.set('city', input.city);
        if (input.type) params.set('type', input.type);
        const url = `https://data.geopf.fr/geocodage/search?${params.toString()}`;
        const payload = await actions.fetchJsonWithTimeout?.(url, { method: 'GET' }, 15000);
        if (turn !== banTurn) return; // une recherche plus récente est en cours
        const features = Array.isArray(payload?.features) ? payload.features : [];
        const rows = features.map((feature) => {
          const props = feature?.properties || {};
          const geometry = feature?.geometry || {};
          const coordinates = Array.isArray(geometry?.coordinates) ? geometry.coordinates : [];
          return {
            id: String(props.id || ''),
            label: String(props.label || ''),
            city: String(props.city || ''),
            postcode: String(props.postcode || ''),
            context: String(props.context || ''),
            type: String(props.type || ''),
            score: Number(props.score || 0),
            lon: Number(coordinates[0] || 0),
            lat: Number(coordinates[1] || 0)
          };
        }).filter((row) => row.label);
        state.setBanSearchState?.({
          ...state.getBanSearchState?.(),
          loading: false,
          results: rows,
          total: rows.length,
          lastError: ''
        });
        renderViaAnnuaireBanSearchPanel();
      } catch (error) {
        if (turn !== banTurn) return;
        const errorMessage = String(error?.message || 'erreur');
        state.setBanSearchState?.({
          ...state.getBanSearchState?.(),
          loading: false,
          results: [],
          total: 0,
          lastError: errorMessage
        });
        renderViaAnnuaireBanSearchPanel();
      }
    }

    function renderAnnuaireSubtabs() {
      const esmsBtn = document.getElementById('btn-annuaire-subtab-esms');
      const addressesBtn = document.getElementById('btn-annuaire-subtab-addresses');
      const esmsPanel = document.getElementById('annuaire-subpanel-esms');
      const addressesPanel = document.getElementById('annuaire-subpanel-addresses');
      if (!esmsBtn || !addressesBtn || !esmsPanel || !addressesPanel) return;
      const active = state.getAnnuaireSubtab?.() || 'esms';
      const showAddresses = active === 'addresses';
      esmsPanel.classList.toggle('hidden', showAddresses);
      addressesPanel.classList.toggle('hidden', !showAddresses);
      esmsBtn.setAttribute('aria-pressed', String(!showAddresses));
      addressesBtn.setAttribute('aria-pressed', String(showAddresses));
    }

    async function renderViaAnnuaireSettingsPanel() {
      const endpointInput = document.getElementById('via-annuaire-ror-endpoint-input');
      const apiKeyInput = document.getElementById('via-annuaire-ror-apikey-input');
      document.getElementById('via-annuaire-access').classList.toggle('hidden', !actions.isAppAdmin?.());
      renderAnnuaireSubtabs();
      renderViaAnnuaireLiveSearchPanel({ keepSelection: true });
      renderViaAnnuaireBanSearchPanel();
      await ensureViaAnnuaireRorSettingsLoaded();
      await syncViaAnnuaireDepartmentsFromApi({ silent: true });
      let endpoint = getViaAnnuaireRorFhirEndpoint();
      const prefillOnceKey = String(actions.getViaAnnuaireRorPrefillOnceKey?.() || '');
      if (!endpoint && prefillOnceKey && !localStorage.getItem(prefillOnceKey)) {
        endpoint = String(actions.getDefaultViaAnnuaireRorEndpoint?.() || '');
        if (endpoint) localStorage.setItem(prefillOnceKey, '1');
      }
      fill(endpointInput, endpoint);
      fill(apiKeyInput, String((state.getRorSettingsCache?.() || {})?.apiKey || ''));
      renderViaAnnuaireLiveSearchPanel({ keepSelection: true });
    }

    async function syncViaAnnuaireDepartmentsFromApi(options = {}) {
      const force = !!options.force;
      const silent = !!options.silent;
      const runtimeCache = state.getRuntimeCache?.() || {};
      const hasCache = Array.isArray(runtimeCache?.departements) && runtimeCache.departements.length > 0;
      if (hasCache && !force) {
        return runtimeCache.departements;
      }
      try {
        const payload = await actions.fetchViaAnnuairePublicApiRecords?.({
          limit: 120,
          offset: 0,
          orderBy: 'dep_code',
          select: 'dep_code,dep_name',
          where: 'dep_code is not null',
          groupBy: 'dep_code,dep_name'
        }, 20000);
        const deps = Array.isArray(payload?.results)
          ? payload.results.map((row) => ({
              id: actions.normalizeViaAnnuaireDepartmentCode?.(row?.dep_code),
              nom: String(row?.dep_name || row?.dep_code || '').trim(),
              region: ''
            })).filter((row) => row.id && row.nom)
          : [];
        if (deps.length > 0) {
          const uniqueById = new Map();
          deps.forEach((dep) => {
            if (!uniqueById.has(dep.id)) uniqueById.set(dep.id, dep);
          });
          state.setRuntimeCache?.({
            ...runtimeCache,
            departements: [...uniqueById.values()]
          });
          return (state.getRuntimeCache?.() || {}).departements || [];
        }
        throw new Error('Aucun département retourné');
      } catch (error) {
        if (!silent) {
          helpers.showToast?.(`Lecture départements impossible: ${String(error?.message || 'erreur')}`);
        }
        const fallback = actions.getViaAnnuaireFallbackDepartments?.() || [];
        state.setRuntimeCache?.({
          ...runtimeCache,
          departements: fallback
        });
        return (state.getRuntimeCache?.() || {}).departements || [];
      }
    }

    function renderViaAnnuaireLiveSearchPanel(options = {}) {
      const domainInput = document.getElementById('via-annuaire-live-domain');
      const departmentInput = document.getElementById('via-annuaire-live-departement');
      const keywordInput = document.getElementById('via-annuaire-live-keyword');
      const sortInput = document.getElementById('via-annuaire-live-sort');
      const prevBtn = document.getElementById('btn-via-annuaire-live-prev');
      const nextBtn = document.getElementById('btn-via-annuaire-live-next');
      const meta = document.getElementById('via-annuaire-live-meta');
      const results = document.getElementById('via-annuaire-live-results');
      if (!domainInput || !departmentInput || !keywordInput || !sortInput || !prevBtn || !nextBtn || !meta || !results) return;

      const currentState = state.getLiveSearchState?.() || {};
      const isRorUnavailable = !!state.getRorUnavailable?.();
      const rorUnavailableReason = String(state.getRorUnavailableReason?.() || '');
      const status = document.getElementById('via-annuaire-status');
      if (status) {
        status.textContent = !hasViaAnnuaireRorCredentials()
          ? 'Pas encore réglés.'
          : (isRorUnavailable ? `Indisponibles pour le moment${rorUnavailableReason ? ` : ${rorUnavailableReason}` : ''}.` : '');
      }
      const departments = getViaAnnuaireLiveDepartments();
      const previousDepartment = actions.normalizeViaAnnuaireDepartmentCode?.(options.keepSelection
        ? currentState.departmentCode
        : (departmentInput.value || currentState.departmentCode));
      const departmentOptions = departments
        .slice()
        .sort((a, b) => String(a?.id || '').localeCompare(String(b?.id || ''), 'fr'))
        .map((dep) => {
          const id = actions.normalizeViaAnnuaireDepartmentCode?.(dep?.id);
          const label = String(dep?.nom || dep?.id || '').trim() || id;
          return `<option value="${helpers.escapeHtml?.(id)}">${helpers.escapeHtml?.(label)}</option>`;
        });
      departmentInput.innerHTML = `<option value="">Choisir un département</option>${departmentOptions.join('')}`;
      if (previousDepartment && departments.some((dep) => actions.normalizeViaAnnuaireDepartmentCode?.(dep?.id) === previousDepartment)) {
        departmentInput.value = previousDepartment;
      } else if (departments.some((dep) => actions.normalizeViaAnnuaireDepartmentCode?.(dep?.id) === '61')) {
        departmentInput.value = '61';
      }

      domainInput.value = actions.normalizeViaAnnuaireLiveDomain?.(currentState.domain);
      fill(keywordInput, String(currentState.keyword || ''));
      sortInput.value = actions.normalizeViaAnnuaireLiveSortKey?.(currentState.sortKey);

      const sortedRows = actions.sortViaAnnuaireLiveResults?.(currentState.results, currentState.sortKey) || [];
      const auditCounts = { ok: 0, close: 0, incomplete: 0, different: 0, pending: 0 };
      if (currentState.auditMode) {
        sortedRows.forEach((row) => {
          const statusKey = String(currentState.auditByRef?.[row?.ref]?.status || '').trim();
          if (statusKey === 'ok') auditCounts.ok += 1;
          else if (statusKey === 'close') auditCounts.close += 1;
          else if (statusKey === 'incomplete') auditCounts.incomplete += 1;
          else if (statusKey === 'different') auditCounts.different += 1;
          else auditCounts.pending += 1;
        });
      }
      const hasResults = sortedRows.length > 0;
      const total = Math.max(0, Number(currentState.total || 0));
      const pageSize = Math.max(1, Number(currentState.pageSize || 12));
      const pageIndex = Math.max(0, Number(currentState.pageIndex || 0));
      const start = total === 0 ? 0 : (pageIndex * pageSize) + 1;
      const end = total === 0 ? 0 : Math.min(total, (pageIndex + 1) * pageSize);
      const canPrev = pageIndex > 0 && !currentState.loading;
      const canNext = end < total && !currentState.loading;
      prevBtn.disabled = !canPrev;
      nextBtn.disabled = !canNext;
      document.getElementById('via-annuaire-live-audit').checked = !!currentState.auditMode;

      if (currentState.loading) {
        meta.textContent = 'Recherche…';
      } else if (currentState.lastError) {
        meta.textContent = `La recherche n’a pas abouti : ${currentState.lastError}`;
      } else if (total > 0) {
        const audited = currentState.auditMode
          ? Object.keys(currentState.auditByRef || {}).length
          : 0;
        meta.textContent = currentState.auditMode
          ? `${currentState.lastQueryLabel || 'Résultats'} • ${start}-${end} / ${total} • audit ${audited} ligne(s) • OK ${auditCounts.ok} • Proche ${auditCounts.close} • Incomplet ${auditCounts.incomplete}${auditCounts.pending ? ` • En attente ${auditCounts.pending}` : ''}`
          : `${currentState.lastQueryLabel || 'Résultats'} • ${start}-${end} / ${total}`;
      } else {
        meta.textContent = currentState.lastQueryLabel ? 'Aucun établissement ne correspond.' : 'Choisissez un département, ou tapez un mot.';
      }

      if (!hasResults) {
        results.innerHTML = '';
        return;
      }

      results.innerHTML = sortedRows.map((item) => {
        const audit = currentState.auditMode ? currentState.auditByRef?.[item.ref] : null;
        const auditMeta = actions.getViaAnnuaireAuditBadgeMeta?.(audit?.status) || { label: '', className: '' };
        const auditBreakdown = actions.computeViaAnnuaireAuditBreakdown?.(audit) || { ok: 0, close: 0, incomplete: 0, different: 0 };
        const isAuditOpen = currentState.auditMode && String(currentState.openAuditRef || '') === String(item.ref || '');
        const encodedRef = encodeURIComponent(String(item.ref || ''));
        const name = String(item?.name || '').trim() || 'Établissement sans nom';
        const subtitleParts = [item?.city, item?.department].filter(Boolean).join(' • ');
        const address = String(item?.address || '').trim();
        const tags = [item?.mode, item?.category].filter(Boolean).join(' • ');
        const details = [item?.finess ? `FINESS ${item.finess}` : '', item?.idStructure ? `ID ${item.idStructure}` : ''].filter(Boolean).join(' • ');
        const ficheUrl = actions.buildViaAnnuairePublicFicheUrl?.(item, currentState.domain) || '';
        const ficheActionHtml = ficheUrl
          ? `<a class="inline-flex items-center gap-1 mt-1.5 text-[11px] font-semibold text-blue-700 hover:underline" href="${helpers.escapeHtml?.(ficheUrl)}" target="_blank" rel="noopener noreferrer"><span class="material-symbols-outlined text-[12px]">open_in_new</span>Fiche ViaTrajectoire</a>`
          : '';
        return `
          <div class="p-3 border-b border-slate-100 last:border-b-0 hover:bg-slate-50">
            <div class="w-full text-left">
              <p class="text-sm font-semibold text-slate-800">${helpers.escapeHtml?.(name)}</p>
              ${subtitleParts ? `<p class="text-xs text-slate-600 mt-0.5">${helpers.escapeHtml?.(subtitleParts)}</p>` : ''}
              ${address ? `<p class="text-xs text-slate-500 mt-0.5">${helpers.escapeHtml?.(address)}</p>` : ''}
              ${item?.phone ? `<p class="text-xs text-slate-500 mt-0.5"><span class="font-semibold text-slate-600">Téléphone:</span> ${helpers.escapeHtml?.(item.phone)}</p>` : ''}
              ${item?.email ? `<p class="text-xs text-slate-500 mt-0.5"><span class="font-semibold text-slate-600">Email:</span> ${helpers.escapeHtml?.(item.email)}</p>` : ''}
              ${currentState.auditMode ? `
                <div class="mt-1.5 flex items-center gap-2 flex-wrap">
                  <button type="button" class="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold via-annuaire-audit-toggle-btn ${auditMeta.className}" data-audit-ref="${helpers.escapeHtml?.(encodedRef)}">
                    <span class="material-symbols-outlined text-[13px]">rule</span>
                    ${audit ? `
                      <span class="inline-flex items-center gap-1">
                        <span>OK ${auditBreakdown.ok}</span>
                        <span>•</span>
                        <span>Proche ${auditBreakdown.close}</span>
                        <span>•</span>
                        <span>Incomplet ${auditBreakdown.incomplete}</span>
                        ${auditBreakdown.different ? `<span>• Différent ${auditBreakdown.different}</span>` : ''}
                      </span>
                    ` : helpers.escapeHtml?.(auditMeta.label)}
                  </button>
                  ${audit?.summary ? `<span class="text-[11px] text-slate-500">${helpers.escapeHtml?.(audit.summary)}</span>` : ''}
                </div>
              ` : ''}
              ${tags ? `<p class="text-[11px] text-slate-500 mt-1">${helpers.escapeHtml?.(tags)}</p>` : ''}
              ${details ? `<p class="text-[11px] text-slate-400 mt-1">${helpers.escapeHtml?.(details)}</p>` : ''}
            </div>
            ${ficheActionHtml}
            ${isAuditOpen ? `
              <div class="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <p class="text-[11px] font-semibold text-slate-700 mb-1">Détail audit FINESS vs API FHIR</p>
                ${audit?.recommendedAddress ? `
                  <div class="mb-2 p-2 rounded border border-cyan-200 bg-cyan-50 text-[11px] text-cyan-900">
                    <p class="font-semibold mb-1">Adresse enrichie recommandée</p>
                    <p>${helpers.escapeHtml?.(audit.recommendedAddress)}</p>
                    <button type="button" class="mt-1.5 inline-flex items-center gap-1 px-2 py-1 rounded border border-cyan-300 bg-white text-cyan-800 font-semibold via-annuaire-audit-apply-address-btn" data-audit-ref="${helpers.escapeHtml?.(encodedRef)}">
                      <span class="material-symbols-outlined text-[13px]">auto_fix_high</span>
                      Utiliser l'adresse enrichie
                    </button>
                  </div>
                ` : ''}
                ${Array.isArray(audit?.fields) && audit.fields.length > 0
                  ? `<div class="space-y-1.5">${audit.fields.map((field) => {
                      const fieldMeta = actions.getViaAnnuaireAuditBadgeMeta?.(field?.status) || { label: '', className: '' };
                      return `
                        <div class="text-[11px] text-slate-700 border border-slate-200 rounded p-1.5 bg-white">
                          <div class="flex items-center justify-between gap-2">
                            <span class="font-semibold">${helpers.escapeHtml?.(field?.label || 'Champ')}</span>
                            <span class="px-1.5 py-0.5 rounded border ${fieldMeta.className}">${helpers.escapeHtml?.(fieldMeta.label)}</span>
                          </div>
                          <div class="mt-1 text-slate-500">FINESS: ${helpers.escapeHtml?.(field?.local || '—')}</div>
                          <div class="text-slate-500">FHIR: ${helpers.escapeHtml?.(field?.remote || '—')}</div>
                          ${field?.note ? `<div class="text-slate-400">${helpers.escapeHtml?.(field.note)}</div>` : ''}
                        </div>
                      `;
                    }).join('')}</div>`
                  : '<p class="text-[11px] text-slate-500">Aucun détail disponible.</p>'}
              </div>
            ` : ''}
          </div>
        `;
      }).join('');
      results.querySelectorAll('.via-annuaire-audit-toggle-btn').forEach((btn) => {
        btn.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          const refEncoded = String(btn.getAttribute('data-audit-ref') || '');
          toggleViaAnnuaireAuditDetails(refEncoded);
        });
      });
      results.querySelectorAll('.via-annuaire-audit-apply-address-btn').forEach((btn) => {
        btn.addEventListener('click', async (event) => {
          event.preventDefault();
          event.stopPropagation();
          const refEncoded = String(btn.getAttribute('data-audit-ref') || '');
          await applyViaAnnuaireAuditRecommendedAddress(refEncoded);
        });
      });
    }

    function mapViaAnnuaireLiveResultItem(item) {
      const obj = item && typeof item === 'object' ? item : {};
      const name = String(
        obj.rs
        || obj.rslongue
        || obj.nom
        || ''
      ).trim();
      const city = String(
        obj.com_name
        || obj.commune
        || obj.ville
        || ''
      ).trim();
      const department = String(
        obj.dep_name
        || obj.dep_code
        || ''
      ).trim();
      const address = String(
        obj.adresse
        || obj.address
        || ''
      ).trim();
      const mode = String(obj.libmft || '').trim();
      const category = String(obj.libcategetab || '').trim();
      const speciality = String(obj.libsph || '').trim();
      const finess = String(obj.nofinesset || obj.nofinessej || '').trim();
      const idStructure = String(obj.siret || '').trim();
      const phone = String(obj.telephone || '').trim();
      return {
        name,
        city,
        department,
        departmentCode: actions.normalizeViaAnnuaireDepartmentCode?.(obj.dep_code),
        address,
        mode,
        category,
        speciality,
        finess,
        idStructure,
        phone,
        email: '',
        ref: actions.buildViaAnnuaireLiveResultRef?.({ name, city, finess, idStructure })
      };
    }

    function filterViaAnnuaireRecordsBySearchInput(items, input) {
      const domain = actions.normalizeViaAnnuaireLiveDomain?.(input.domain);
      const keyword = actions.normalizeViaAnnuaireTextForMatch?.(input.keyword);
      return (Array.isArray(items) ? items : []).filter((item) => {
        if (!actions.isViaAnnuaireDomainMatch?.(item, domain)) return false;
        if (!keyword) return true;
        const haystack = actions.normalizeViaAnnuaireTextForMatch?.([
          item?.name,
          item?.city,
          item?.address,
          item?.category,
          item?.mode,
          item?.speciality,
          item?.finess
        ].filter(Boolean).join(' '));
        return String(haystack || '').includes(keyword);
      });
    }

    function escapeOdsWhereValue(value) {
      return String(value || '').replace(/"/g, '\\"');
    }

    function extractViaAnnuaireFinessKeyword(keyword) {
      const normalized = String(keyword || '').replace(/\D/g, '');
      if (!normalized) return '';
      return normalized.length >= 7 ? normalized : '';
    }

    function dedupeViaAnnuaireRows(rows) {
      const items = Array.isArray(rows) ? rows : [];
      const seen = new Set();
      const unique = [];
      for (const row of items) {
        if (!row || typeof row !== 'object') continue;
        const key = [
          String(row.finess || '').trim(),
          String(row.idStructure || '').trim(),
          String(row.name || '').trim(),
          String(row.city || '').trim()
        ].join('|');
        if (seen.has(key)) continue;
        seen.add(key);
        unique.push(row);
      }
      return unique;
    }

    async function fetchViaAnnuaireRowsByFinessKeyword(finessKeyword) {
      const token = String(finessKeyword || '').trim();
      if (!token) return [];
      const select = 'nofinesset,nofinessej,rs,rslongue,address,telephone,dep_code,dep_name,com_name,libmft,libcategetab,categetab,libsph,siret';
      const requests = [
        actions.fetchViaAnnuairePublicApiRecords?.({
          limit: 50,
          offset: 0,
          orderBy: 'rs',
          select,
          where: `nofinesset like "${escapeOdsWhereValue(token)}%"`
        }, 25000),
        actions.fetchViaAnnuairePublicApiRecords?.({
          limit: 50,
          offset: 0,
          orderBy: 'rs',
          select,
          where: `nofinessej like "${escapeOdsWhereValue(token)}%"`
        }, 25000)
      ];
      const settled = await Promise.allSettled(requests);
      const raw = [];
      settled.forEach((entry) => {
        if (entry.status !== 'fulfilled') return;
        const batch = Array.isArray(entry.value?.results) ? entry.value.results : [];
        raw.push(...batch);
      });
      return raw.map(mapViaAnnuaireLiveResultItem).filter((item) => item?.name);
    }

    async function runViaAnnuaireLiveSearch(options = {}) {
      const currentState = state.getLiveSearchState?.() || {};
      const fromUi = options.fromUi !== false;
      const requestedPageIndex = Number.isFinite(Number(options.pageIndex))
        ? Math.max(0, Number(options.pageIndex))
        : Math.max(0, Number(currentState.pageIndex || 0));
      const input = fromUi ? readViaAnnuaireLiveSearchInputs() : {
        domain: actions.normalizeViaAnnuaireLiveDomain?.(currentState.domain),
        departmentCode: actions.normalizeViaAnnuaireDepartmentCode?.(currentState.departmentCode),
        keyword: String(currentState.keyword || '').trim(),
        sortKey: actions.normalizeViaAnnuaireLiveSortKey?.(currentState.sortKey)
      };
      if (!input.departmentCode) return null;
      const turn = ++liveTurn;
      if (!fromUi && Array.isArray(currentState.allResults) && currentState.allResults.length > 0) {
        const sortedAll = actions.sortViaAnnuaireLiveResults?.(currentState.allResults, input.sortKey) || [];
        const pageSize = Math.max(1, Number(currentState.pageSize || 12));
        const total = sortedAll.length;
        const maxPageIndex = total > 0 ? Math.max(0, Math.ceil(total / pageSize) - 1) : 0;
        const safePageIndex = Math.min(requestedPageIndex, maxPageIndex);
        const startIndex = safePageIndex * pageSize;
        const paged = sortedAll.slice(startIndex, startIndex + pageSize);
        state.setLiveSearchState?.({
          ...currentState,
          sortKey: input.sortKey,
          pageIndex: safePageIndex,
          allResults: sortedAll,
          results: paged,
          total,
          selectedResultRef: String(paged[0]?.ref || '')
        });
        renderViaAnnuaireLiveSearchPanel({ keepSelection: true });
        void enrichViaAnnuaireRowsWithRorEmail(paged);
        void runViaAnnuaireAuditForRows(paged);
        return paged;
      }

      const runtimeCache = state.getRuntimeCache?.() || {};
      if (!Array.isArray(runtimeCache?.departements) || runtimeCache.departements.length === 0) {
        await syncViaAnnuaireDepartmentsFromApi({ silent: true });
        if (turn !== liveTurn) return null; // une recherche plus récente est en cours
      }

      const nextState = {
        ...currentState,
        domain: input.domain,
        departmentCode: input.departmentCode,
        keyword: input.keyword,
        sortKey: input.sortKey,
        pageIndex: requestedPageIndex,
        allResults: [],
        results: [],
        auditByRef: {},
        openAuditRef: '',
        total: 0,
        loading: true,
        lastError: '',
        selectedResultRef: fromUi ? '' : String(currentState.selectedResultRef || '')
      };
      state.setLiveSearchState?.(nextState);
      renderViaAnnuaireLiveSearchPanel({ keepSelection: true });
      try {
        const pageSizeFetch = Number(state.getPublicPageSize?.() || 100);
        const maxScan = Number(state.getPublicMaxScan?.() || 400);
        const scanTarget = Math.max(pageSizeFetch, maxScan);
        let offset = 0;
        let scannedCount = 0;
        const rawRows = [];
        while (departmentRows.code !== input.departmentCode && offset < scanTarget) {
          const payload = await actions.fetchViaAnnuairePublicApiRecords?.({
            limit: pageSizeFetch,
            offset,
            orderBy: 'rs',
            select: 'nofinesset,nofinessej,rs,rslongue,address,telephone,dep_code,dep_name,com_name,libmft,libcategetab,categetab,libsph,siret',
            where: `dep_code = "${escapeOdsWhereValue(input.departmentCode)}"`
          }, 25000);
          if (turn !== liveTurn) return null;
          const batch = Array.isArray(payload?.results) ? payload.results : [];
          rawRows.push(...batch);
          scannedCount += batch.length;
          if (batch.length < pageSizeFetch) break;
          if (scannedCount >= scanTarget) break;
          offset += pageSizeFetch;
        }
        if (departmentRows.code !== input.departmentCode) {
          const rows = rawRows.map(mapViaAnnuaireLiveResultItem).filter((item) => item.name);
          departmentRows = { code: input.departmentCode, rows, isPartial: scannedCount >= scanTarget };
        }
        const filtered = filterViaAnnuaireRecordsBySearchInput(departmentRows.rows, input);
        const finessKeyword = extractViaAnnuaireFinessKeyword(input.keyword);
        let merged = filtered;
        if (finessKeyword) {
          const finessRows = await fetchViaAnnuaireRowsByFinessKeyword(finessKeyword);
          if (turn !== liveTurn) return null;
          merged = dedupeViaAnnuaireRows([...(filtered || []), ...(finessRows || [])]);
        }
        const sortedAll = actions.sortViaAnnuaireLiveResults?.(merged, input.sortKey) || [];
        const pageSize = Math.max(1, Number(nextState.pageSize || 12));
        const total = sortedAll.length;
        const maxPageIndex = total > 0 ? Math.max(0, Math.ceil(total / pageSize) - 1) : 0;
        const safePageIndex = Math.min(requestedPageIndex, maxPageIndex);
        const startIndex = safePageIndex * pageSize;
        const paged = sortedAll.slice(startIndex, startIndex + pageSize);
        const selectedRef = paged.some((item) => String(item?.ref || '') === String(nextState.selectedResultRef || ''))
          ? String(nextState.selectedResultRef || '')
          : String(paged[0]?.ref || '');
        const departmentLabel = getViaAnnuaireLiveDepartments().find((dep) => (
          actions.normalizeViaAnnuaireDepartmentCode?.(dep?.id) === input.departmentCode
        ))?.nom || input.departmentCode;
        const scanNotice = departmentRows.isPartial ? ` (échantillon ${scanTarget})` : '';
        const finalState = {
          ...nextState,
          loading: false,
          pageIndex: safePageIndex,
          results: paged,
          allResults: sortedAll,
          total,
          selectedResultRef: selectedRef,
          lastQueryLabel: `${input.domain} • ${departmentLabel}${input.keyword ? ` • ${input.keyword}` : ''}${scanNotice}`
        };
        state.setLiveSearchState?.(finalState);
        renderViaAnnuaireLiveSearchPanel({ keepSelection: true });
        void enrichViaAnnuaireRowsWithRorEmail(paged);
        void runViaAnnuaireAuditForRows(paged);
        return paged;
      } catch (error) {
        if (turn !== liveTurn) return null;
        const errorMessage = String(error?.message || 'erreur');
        state.setLiveSearchState?.({
          ...nextState,
          loading: false,
          allResults: [],
          results: [],
          total: 0,
          lastError: errorMessage
        });
        renderViaAnnuaireLiveSearchPanel({ keepSelection: true });
        return null;
      }
    }

    function buildViaAnnuaireRorLookupUrls(finess) {
      const endpoint = getViaAnnuaireRorFhirEndpoint();
      return actions.buildViaAnnuaireRorLookupUrlsFromEndpoint?.(finess, endpoint) || [];
    }

    async function ensureViaAnnuaireRorSettingsLoaded() {
      if (state.getRorSettingsLoaded?.()) return state.getRorSettingsCache?.() || {};
      try {
        const row = await actions.loadViaAnnuaireRorSettingsRow?.();
        const normalized = actions.normalizeViaAnnuaireRorSettings?.(row?.value);
        state.setRorSettingsCache?.(normalized);
      } catch (_) {
        const fallbackEndpoint = String(actions.getDefaultViaAnnuaireRorEndpoint?.() || '');
        state.setRorSettingsCache?.(actions.normalizeViaAnnuaireRorSettings?.({
          endpoint: fallbackEndpoint,
          apiKey: ''
        }));
      }
      state.setRorSettingsLoaded?.(true);
      return state.getRorSettingsCache?.() || {};
    }

    async function saveViaAnnuaireRorSettings(nextValue) {
      const normalized = actions.normalizeViaAnnuaireRorSettings?.(nextValue);
      await actions.saveViaAnnuaireRorSettingsRow?.({
        key: actions.getViaAnnuaireRorSettingsKey?.(),
        value: normalized,
        updatedAt: Date.now()
      });
      state.setRorSettingsCache?.(normalized);
      state.setRorSettingsLoaded?.(true);
      state.setRorUnavailable?.(false);
      state.setRorUnavailableReason?.('');
      state.setRorProbeDone?.(false);
      state.clearRorEmailCache?.();
      state.clearRorOrganizationCache?.();
      return normalized;
    }

    function getViaAnnuaireRorFhirEndpoint() {
      const cache = state.getRorSettingsCache?.() || {};
      return actions.normalizeViaAnnuaireRorEndpoint?.(cache?.endpoint);
    }

    function hasViaAnnuaireRorCredentials() {
      const endpoint = getViaAnnuaireRorFhirEndpoint();
      return !!endpoint;
    }

    async function testViaAnnuaireRorEndpointReachability(endpoint, apiKey = '') {
      const target = actions.normalizeViaAnnuaireRorEndpoint?.(endpoint);
      if (!target) throw new Error('Endpoint Annuaire Santé vide');
      const token = String(apiKey || '').trim();
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const response = await fetch(`${target}/metadata`, {
          method: 'GET',
          headers: {
            Accept: 'application/fhir+json, application/json;q=0.9',
            ...(token ? { 'ESANTE-API-KEY': token } : {})
          },
          signal: controller.signal
        });
        if (response.ok) return { ok: true, authRequired: false, status: response.status };
        if (response.status === 401 || response.status === 403) {
          return { ok: true, authRequired: true, status: response.status };
        }
        throw new Error(`HTTP ${response.status}`);
      } catch (error) {
        const message = String(error?.message || 'erreur');
        if (/failed to fetch|network|cors|load failed|name_not_resolved|dns/i.test(message)) {
          throw new Error(`Accès réseau/CORS/DNS refusé (${message})`);
        }
        throw error;
      } finally {
        clearTimeout(timeout);
      }
    }

    async function fetchViaAnnuaireRorEmailByFiness(finess) {
      const normalizedFiness = String(finess || '').trim();
      if (!normalizedFiness) return '';
      await ensureViaAnnuaireRorSettingsLoaded();
      const emailCache = state.getRorEmailCache?.();
      if (emailCache?.has(normalizedFiness)) {
        return String(emailCache.get(normalizedFiness) || '');
      }
      const orgCache = state.getRorOrganizationCache?.();
      const orgFromCache = orgCache?.get(normalizedFiness);
      if (orgFromCache && typeof orgFromCache === 'object') {
        const cachedEmail = actions.extractViaAnnuaireRorTelecomValue?.(orgFromCache, 'email') || '';
        emailCache?.set(normalizedFiness, cachedEmail);
        return cachedEmail;
      }
      if (state.getRorUnavailable?.() || !hasViaAnnuaireRorCredentials()) return '';
      const urls = buildViaAnnuaireRorLookupUrls(normalizedFiness);
      if (!urls.length) return '';
      const apiKey = String((state.getRorSettingsCache?.() || {})?.apiKey || '').trim();
      const errors = [];
      for (const url of urls) {
        try {
          const payload = await actions.fetchJsonWithTimeout?.(url, {
            method: 'GET',
            headers: {
              Accept: 'application/fhir+json, application/json;q=0.9',
              ...(apiKey ? { 'ESANTE-API-KEY': apiKey } : {})
            }
          }, 12000);
          const org = actions.extractViaAnnuaireRorOrganizationFromPayload?.(payload);
          if (org) orgCache?.set(normalizedFiness, org);
          const email = org
            ? (actions.extractViaAnnuaireRorTelecomValue?.(org, 'email') || '')
            : (actions.extractViaAnnuaireRorEmailFromPayload?.(payload) || '');
          if (email) {
            emailCache?.set(normalizedFiness, email);
            return email;
          }
        } catch (error) {
          const message = String(error?.message || 'erreur');
          errors.push(message);
          if (/HTTP\s*400/i.test(message)) {
            state.setRorUnavailable?.(true);
            state.setRorUnavailableReason?.('Requête FHIR refusée (400). Vérifiez endpoint/format attendu.');
            break;
          }
          if (/HTTP\s*(401|403)/i.test(message)) {
            state.setRorUnavailable?.(true);
            state.setRorUnavailableReason?.('Accès refusé (401/403) par l’endpoint Annuaire Santé');
            break;
          }
        }
      }
      const hasFetchError = errors.some((message) => /failed to fetch|network|cors|load failed/i.test(message));
      if (hasFetchError) {
        state.setRorUnavailable?.(true);
        if (!state.getRorUnavailableReason?.()) {
          state.setRorUnavailableReason?.('Accès réseau/CORS impossible');
        }
      }
      emailCache?.set(normalizedFiness, '');
      return '';
    }

    async function fetchViaAnnuaireRorOrganizationByFiness(finess) {
      const normalizedFiness = String(finess || '').trim();
      if (!normalizedFiness) return null;
      await ensureViaAnnuaireRorSettingsLoaded();
      const orgCache = state.getRorOrganizationCache?.();
      if (orgCache?.has(normalizedFiness)) {
        return orgCache.get(normalizedFiness) || null;
      }
      if (state.getRorUnavailable?.() || !hasViaAnnuaireRorCredentials()) return null;
      const urls = buildViaAnnuaireRorLookupUrls(normalizedFiness);
      if (!urls.length) return null;
      const apiKey = String((state.getRorSettingsCache?.() || {})?.apiKey || '').trim();
      const emailCache = state.getRorEmailCache?.();
      for (const url of urls) {
        try {
          const payload = await actions.fetchJsonWithTimeout?.(url, {
            method: 'GET',
            headers: {
              Accept: 'application/fhir+json, application/json;q=0.9',
              ...(apiKey ? { 'ESANTE-API-KEY': apiKey } : {})
            }
          }, 12000);
          const org = actions.extractViaAnnuaireRorOrganizationFromPayload?.(payload);
          if (org) {
            orgCache?.set(normalizedFiness, org);
            emailCache?.set(normalizedFiness, actions.extractViaAnnuaireRorTelecomValue?.(org, 'email') || '');
            return org;
          }
        } catch (error) {
          const message = String(error?.message || 'erreur');
          if (/HTTP\s*400/i.test(message)) {
            state.setRorUnavailable?.(true);
            state.setRorUnavailableReason?.('Requête FHIR refusée (400). Vérifiez endpoint/format attendu.');
            break;
          }
          if (/HTTP\s*(401|403)/i.test(message)) {
            state.setRorUnavailable?.(true);
            state.setRorUnavailableReason?.('Accès refusé (401/403) par l’endpoint Annuaire Santé');
            break;
          }
        }
      }
      orgCache?.set(normalizedFiness, null);
      return null;
    }

    async function ensureViaAnnuaireRorEnrichmentReady() {
      await ensureViaAnnuaireRorSettingsLoaded();
      if (!hasViaAnnuaireRorCredentials()) return false;
      if (state.getRorUnavailable?.()) return false;
      if (state.getRorProbeDone?.()) return true;
      state.setRorProbeDone?.(true);
      const endpoint = getViaAnnuaireRorFhirEndpoint();
      const apiKey = String((state.getRorSettingsCache?.() || {})?.apiKey || '').trim();
      try {
        const probe = await testViaAnnuaireRorEndpointReachability(endpoint, apiKey);
        if (probe?.authRequired && !apiKey) {
          state.setRorUnavailable?.(true);
          state.setRorUnavailableReason?.('Authentification requise (clé API manquante)');
          return false;
        }
        state.setRorUnavailable?.(false);
        state.setRorUnavailableReason?.('');
        return true;
      } catch (error) {
        const message = String(error?.message || 'erreur');
        state.setRorUnavailable?.(true);
        state.setRorUnavailableReason?.(
          /HTTP\s*(401|403)/i.test(message)
            ? 'Accès refusé (401/403) par l’endpoint Annuaire Santé'
            : `Probe endpoint échoué (${message})`
        );
        return false;
      }
    }

    function buildViaAnnuaireAuditField(label, localValue, remoteValue, normalizer = actions.normalizeViaAnnuaireComparableText, options = {}) {
      const left = String(localValue || '').trim();
      const right = String(remoteValue || '').trim();
      const leftNorm = normalizer(left);
      const rightNorm = normalizer(right);
      const leftMissing = !leftNorm;
      const rightMissing = !rightNorm;
      if (leftMissing && rightMissing) {
        return { label, status: 'incomplete', local: left, remote: right, note: 'Absent des deux côtés' };
      }
      if (leftMissing || rightMissing) {
        return { label, status: 'incomplete', local: left, remote: right, note: leftMissing ? 'Manquant FINESS' : 'Manquant API FHIR' };
      }
      if (leftNorm === rightNorm) {
        return { label, status: 'ok', local: left, remote: right, note: 'Conforme' };
      }
      const leftTokens = actions.tokenizeViaAnnuaireComparableText?.(left) || [];
      const rightTokens = actions.tokenizeViaAnnuaireComparableText?.(right) || [];
      const tokenOverlap = actions.computeViaAnnuaireTokenOverlap?.(leftTokens, rightTokens) || 0;
      const dice = actions.computeViaAnnuaireDiceSimilarity?.(left, right) || 0;
      const contains = leftNorm.includes(rightNorm) || rightNorm.includes(leftNorm);
      const closeThreshold = Number(options.closeThreshold || 0);
      const tokenThreshold = Number(options.tokenThreshold || 0);
      const allowContains = options.allowContains !== false;
      const isClose = (allowContains && contains)
        || (closeThreshold > 0 && dice >= closeThreshold)
        || (tokenThreshold > 0 && tokenOverlap >= tokenThreshold);
      if (isClose) {
        return {
          label,
          status: 'close',
          local: left,
          remote: right,
          note: `Proximité détectée (similarité ${(dice * 100).toFixed(0)}%, overlap ${(tokenOverlap * 100).toFixed(0)}%)`
        };
      }
      return { label, status: 'different', local: left, remote: right, note: 'Valeur différente' };
    }

    function computeViaAnnuaireAuditFromRows(localRow, organization) {
      const org = organization && typeof organization === 'object' ? organization : null;
      if (!localRow || !org) {
        return {
          status: 'incomplete',
          summary: 'Données API FHIR indisponibles pour cet établissement.',
          fields: []
        };
      }
      const remoteName = String(org.name || '').trim();
      const remoteCity = String((Array.isArray(org.address) ? org.address.find(Boolean)?.city : '') || '').trim();
      const remoteAddress = actions.extractViaAnnuaireRorOrganizationAddress?.(org) || '';
      const remotePhone = actions.extractViaAnnuaireRorTelecomValue?.(org, 'phone') || '';
      const remoteEmail = actions.extractViaAnnuaireRorTelecomValue?.(org, 'email') || '';
      const fields = [
        buildViaAnnuaireAuditField('Nom', localRow.name, remoteName, actions.normalizeViaAnnuaireComparableText, { closeThreshold: 0.9, tokenThreshold: 0.8, allowContains: true }),
        buildViaAnnuaireAuditField('Ville', localRow.city, remoteCity, actions.normalizeViaAnnuaireComparableText, { closeThreshold: 0.84, tokenThreshold: 0.75, allowContains: true }),
        buildViaAnnuaireAuditField('Adresse', localRow.address, remoteAddress, actions.normalizeViaAnnuaireComparableText, { closeThreshold: 0.72, tokenThreshold: 0.58, allowContains: true }),
        buildViaAnnuaireAuditField('Téléphone', localRow.phone, remotePhone, actions.normalizeViaAnnuaireComparablePhone),
        buildViaAnnuaireAuditField('Email', localRow.email, remoteEmail, actions.normalizeViaAnnuaireComparableEmail)
      ];
      const recommendedAddress = actions.buildViaAnnuaireRecommendedAddress?.(localRow.address, remoteAddress) || '';
      const hasDiff = fields.some((f) => f.status === 'different');
      const hasIncomplete = fields.some((f) => f.status === 'incomplete');
      const hasClose = fields.some((f) => f.status === 'close');
      const status = hasDiff ? 'different' : (hasIncomplete ? 'incomplete' : (hasClose ? 'close' : 'ok'));
      return {
        status,
        summary: status === 'ok'
          ? 'FINESS et API FHIR cohérents sur les champs comparés.'
          : (status === 'close'
            ? 'Écarts mineurs détectés (proximité sémantique), pas de divergence forte.'
            : (status === 'different'
              ? 'Divergences détectées entre FINESS et API FHIR.'
              : 'Comparaison partielle (données manquantes sur au moins un champ).')),
        fields,
        recommendedAddress
      };
    }

    async function runViaAnnuaireAuditForRows(rows = []) {
      const items = Array.isArray(rows) ? rows : [];
      if (!items.length) return;
      const currentState = state.getLiveSearchState?.() || {};
      if (!currentState.auditMode) return;
      if (!hasViaAnnuaireRorCredentials() || state.getRorUnavailable?.()) return;
      if (currentState.auditLoading) return;
      state.setLiveSearchState?.({
        ...currentState,
        auditLoading: true
      });
      renderViaAnnuaireLiveSearchPanel({ keepSelection: true });
      try {
        const ready = await ensureViaAnnuaireRorEnrichmentReady();
        if (!ready) return;
        const latestState = state.getLiveSearchState?.() || {};
        const auditByRef = { ...(latestState.auditByRef || {}) };
        let changed = false;
        for (const row of items) {
          if (!row || !row.ref) continue;
          if (auditByRef[row.ref]?.status) continue;
          const finess = String(row.finess || '').trim();
          if (!finess) {
            auditByRef[row.ref] = {
              status: 'incomplete',
              summary: 'FINESS absent: audit impossible.',
              fields: []
            };
            changed = true;
            continue;
          }
          const org = await fetchViaAnnuaireRorOrganizationByFiness(finess);
          auditByRef[row.ref] = computeViaAnnuaireAuditFromRows(row, org);
          changed = true;
        }
        if (changed) {
          const current = state.getLiveSearchState?.() || {};
          state.setLiveSearchState?.({
            ...current,
            auditByRef
          });
        }
      } finally {
        const current = state.getLiveSearchState?.() || {};
        state.setLiveSearchState?.({
          ...current,
          auditLoading: false
        });
        renderViaAnnuaireLiveSearchPanel({ keepSelection: true });
      }
    }

    function toggleViaAnnuaireAuditDetails(refEncoded) {
      const ref = decodeURIComponent(String(refEncoded || ''));
      if (!ref) return;
      const currentState = state.getLiveSearchState?.() || {};
      const current = String(currentState.openAuditRef || '');
      state.setLiveSearchState?.({
        ...currentState,
        openAuditRef: current === ref ? '' : ref
      });
      renderViaAnnuaireLiveSearchPanel({ keepSelection: true });
    }

    async function applyViaAnnuaireAuditRecommendedAddress(refEncoded) {
      const ref = decodeURIComponent(String(refEncoded || ''));
      if (!ref) return;
      const currentState = state.getLiveSearchState?.() || {};
      const audit = currentState?.auditByRef?.[ref];
      const recommendedAddress = String(audit?.recommendedAddress || '').trim();
      if (!recommendedAddress) return;
      const updateRowAddress = (row) => {
        if (!row || String(row.ref || '') !== ref) return row;
        return {
          ...row,
          address: recommendedAddress
        };
      };
      const nextAll = Array.isArray(currentState.allResults)
        ? currentState.allResults.map(updateRowAddress)
        : [];
      const nextResults = Array.isArray(currentState.results)
        ? currentState.results.map(updateRowAddress)
        : [];
      const nextAudit = { ...(currentState.auditByRef || {}) };
      const row = nextResults.find((item) => String(item?.ref || '') === ref)
        || nextAll.find((item) => String(item?.ref || '') === ref);
      if (row) {
        const finess = String(row.finess || '').trim();
        const org = finess ? await fetchViaAnnuaireRorOrganizationByFiness(finess) : null;
        nextAudit[ref] = computeViaAnnuaireAuditFromRows(row, org);
      }
      state.setLiveSearchState?.({
        ...currentState,
        allResults: nextAll,
        results: nextResults,
        auditByRef: nextAudit
      });
      renderViaAnnuaireLiveSearchPanel({ keepSelection: true });
      helpers.showToast?.('Adresse enrichie appliquée pour cette ligne');
    }

    async function enrichViaAnnuaireRowsWithRorEmail(rows = []) {
      const items = Array.isArray(rows) ? rows : [];
      if (!items.length || state.getRorUnavailable?.()) return;
      const ready = await ensureViaAnnuaireRorEnrichmentReady();
      if (!ready) {
        renderViaAnnuaireLiveSearchPanel({ keepSelection: true });
        return;
      }
      let changed = false;
      for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        if (String(item.email || '').trim()) continue;
        const finess = String(item.finess || '').trim();
        if (!finess) continue;
        const email = await fetchViaAnnuaireRorEmailByFiness(finess);
        if (email && String(item.email || '').trim() !== email) {
          item.email = email;
          changed = true;
        }
      }
      if (changed) {
        renderViaAnnuaireLiveSearchPanel({ keepSelection: true });
      }
    }

    function bindViaAnnuaireEventHandlers() {
      ['via-annuaire-ror-endpoint-input', 'via-annuaire-ror-apikey-input'].forEach((id) => {
        document.getElementById(id)?.addEventListener('change', async () => {
          if (!actions.isAppAdmin?.()) return;
          const endpoint = actions.normalizeViaAnnuaireRorEndpoint?.(document.getElementById('via-annuaire-ror-endpoint-input').value);
          const apiKey = document.getElementById('via-annuaire-ror-apikey-input').value.trim();
          await saveViaAnnuaireRorSettings({ endpoint, apiKey });
          renderViaAnnuaireLiveSearchPanel({ keepSelection: true });
          helpers.showToast?.('Accès enregistré');
        });
      });

      document.getElementById('btn-via-annuaire-ror-test')?.addEventListener('click', async () => {
        const endpointInput = document.getElementById('via-annuaire-ror-endpoint-input');
        const apiKeyInput = document.getElementById('via-annuaire-ror-apikey-input');
        const endpoint = actions.normalizeViaAnnuaireRorEndpoint?.(endpointInput?.value || '');
        const apiKey = String(apiKeyInput?.value || '').trim();
        if (!endpoint) {
          helpers.showToast?.('Indiquez l’adresse du service');
          return;
        }
        try {
          actions.showLoading?.(true);
          const result = await testViaAnnuaireRorEndpointReachability(endpoint, apiKey);
          if (result.authRequired) {
            helpers.showToast?.('Le service répond, mais il demande une clé d’accès valable');
          } else {
            helpers.showToast?.('Le service répond');
          }
        } catch (error) {
          helpers.showToast?.(`Le service ne répond pas : ${String(error?.message || 'erreur')}`);
        } finally {
          actions.showLoading?.(false);
        }
      });

      document.getElementById('btn-via-annuaire-live-prev')?.addEventListener('click', async () => {
        const currentState = state.getLiveSearchState?.() || {};
        const nextPage = Math.max(0, Number(currentState.pageIndex || 0) - 1);
        await runViaAnnuaireLiveSearch({ fromUi: false, pageIndex: nextPage });
      });

      document.getElementById('btn-via-annuaire-live-next')?.addEventListener('click', async () => {
        const currentState = state.getLiveSearchState?.() || {};
        const nextPage = Math.max(0, Number(currentState.pageIndex || 0) + 1);
        await runViaAnnuaireLiveSearch({ fromUi: false, pageIndex: nextPage });
      });

      document.getElementById('via-annuaire-live-audit')?.addEventListener('change', (event) => {
        const currentState = state.getLiveSearchState?.() || {};
        const nextMode = event.target.checked;
        state.setLiveSearchState?.({
          ...currentState,
          auditMode: nextMode,
          openAuditRef: '',
          auditByRef: nextMode ? (currentState.auditByRef || {}) : {}
        });
        renderViaAnnuaireLiveSearchPanel({ keepSelection: true });
        if (nextMode) {
          const refreshed = state.getLiveSearchState?.() || {};
          void runViaAnnuaireAuditForRows(refreshed.results || []);
        }
      });

      const searchLive = () => runViaAnnuaireLiveSearch({ fromUi: true, pageIndex: 0 });
      ['via-annuaire-live-domain', 'via-annuaire-live-departement'].forEach((id) => {
        document.getElementById(id)?.addEventListener('change', searchLive);
      });

      document.getElementById('via-annuaire-live-sort')?.addEventListener('change', () => {
        const input = readViaAnnuaireLiveSearchInputs();
        const currentState = state.getLiveSearchState?.() || {};
        const sortedAll = actions.sortViaAnnuaireLiveResults?.(currentState.allResults, input.sortKey) || [];
        const pageSize = Math.max(1, Number(currentState.pageSize || 12));
        const total = sortedAll.length;
        const paged = sortedAll.slice(0, pageSize);
        state.setLiveSearchState?.({
          ...currentState,
          sortKey: input.sortKey,
          allResults: sortedAll,
          pageIndex: 0,
          total,
          results: paged,
          selectedResultRef: String(paged[0]?.ref || '')
        });
        renderViaAnnuaireLiveSearchPanel({ keepSelection: true });
        void enrichViaAnnuaireRowsWithRorEmail(paged);
        void runViaAnnuaireAuditForRows(paged);
      });

      document.getElementById('via-annuaire-live-keyword')?.addEventListener('input', whenTypingStops(searchLive));

      const searchAddress = whenTypingStops(runViaAnnuaireBanSearch);
      ['via-annuaire-ban-query', 'via-annuaire-ban-postcode', 'via-annuaire-ban-city', 'via-annuaire-ban-type'].forEach((id) => {
        document.getElementById(id)?.addEventListener('input', searchAddress);
      });

      document.getElementById('btn-annuaire-subtab-esms')?.addEventListener('click', () => {
        state.setAnnuaireSubtab?.('esms');
        renderAnnuaireSubtabs();
      });
      document.getElementById('btn-annuaire-subtab-addresses')?.addEventListener('click', () => {
        state.setAnnuaireSubtab?.('addresses');
        renderAnnuaireSubtabs();
      });
    }

    return {
      readViaAnnuaireLiveSearchInputs,
      readViaAnnuaireBanSearchInputs,
      renderAnnuaireSubtabs,
      renderViaAnnuaireSettingsPanel,
      syncViaAnnuaireDepartmentsFromApi,
      renderViaAnnuaireLiveSearchPanel,
      renderViaAnnuaireBanSearchPanel,
      mapViaAnnuaireLiveResultItem,
      filterViaAnnuaireRecordsBySearchInput,
      runViaAnnuaireLiveSearch,
      runViaAnnuaireBanSearch,
      buildViaAnnuaireRorLookupUrls,
      ensureViaAnnuaireRorSettingsLoaded,
      saveViaAnnuaireRorSettings,
      getViaAnnuaireRorFhirEndpoint,
      hasViaAnnuaireRorCredentials,
      testViaAnnuaireRorEndpointReachability,
      fetchViaAnnuaireRorEmailByFiness,
      fetchViaAnnuaireRorOrganizationByFiness,
      ensureViaAnnuaireRorEnrichmentReady,
      buildViaAnnuaireAuditField,
      computeViaAnnuaireAuditFromRows,
      runViaAnnuaireAuditForRows,
      toggleViaAnnuaireAuditDetails,
      applyViaAnnuaireAuditRecommendedAddress,
      enrichViaAnnuaireRowsWithRorEmail,
      bindViaAnnuaireEventHandlers
    };
  }

  global.TaskMDAViaAnnuaireUI = {
    createModule
  };
}(window));
