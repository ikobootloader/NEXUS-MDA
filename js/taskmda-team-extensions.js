/**
 * Extensions : ce que NEXUS leur donne, et leur place dans la page.
 * 
 * Script classique : ses fonctions sont globales. L'ordre de chargement est celui de `index.html`.
 */

/** Jusqu'en décembre 2026, la Cartographie faisait partie de NEXUS : ses données portent encore leur ancien nom. */
const FORMER_EXTENSION_ROWS = {
  'extension:cartography:imports': ['cartographyImports', 'items'],
  'extension:cartography:contacts': ['cartographyContacts', 'contacts']
};

async function readExtensionData(rowKey) {
  const row = await getDecrypted('appSettings', rowKey, 'key');
  if (row) return row.value;
  const [formerKey, field] = FORMER_EXTENSION_ROWS[rowKey] || [];
  return formerKey && (await getDecrypted('appSettings', formerKey, 'key'))?.[field];
}

async function saveExtensionData(rowKey, value) {
  await putEncrypted('appSettings', { key: rowKey, value, updatedAt: Date.now() }, 'key');
  if (FORMER_EXTENSION_ROWS[rowKey]) await deleteFromStore('appSettings', FORMER_EXTENSION_ROWS[rowKey][0]);
}

/** Ce que reçoit une extension. Décrit dans `extensions/LISEZMOI.md` : rien n'y est retiré ni changé sans nouvelle version d'`api`. */
function createExtensionHost(manifest) {
  const { id } = manifest;
  return Object.freeze({
    api: window.NexusAPI,
    sheet: sideSheet,
    escapeHtml,
    matchesQuery,
    notify: showToast,
    offerUndo,
    downloadFile: downloadBlobFile,
    openHelp: helpRuntime.open,
    open: () => showGlobalWorkspace(id),
    isShown: () => isGlobalViewActive(id),
    load: (...files) => extensionsRuntime.loadFiles(manifest, files),
    read: (key) => readExtensionData(`extension:${id}:${key}`),
    save: (key, value) => saveExtensionData(`extension:${id}:${key}`, value)
  });
}

function connectExtension({ id, name, icon, menu }, { section, draw, help }) {
  const rootId = `global-${id}-section`;
  if (!document.getElementById(rootId)) {
    const root = Object.assign(document.createElement('section'), { id: rootId, className: 'project-screen list-screen hidden' });
    root.setAttribute('aria-label', name);
    document.getElementById('global-settings-section').before(root);
    if (section) listsRuntime.plugSection((tools) => Object.assign(section(tools), { key: id, root: rootId, title: name }));
  }
  const link = Object.assign(document.createElement('a'), { href: '#', id: `nav-${id}`, className: 'section-tab' });
  link.innerHTML = `<span class="material-symbols-outlined" aria-hidden="true">${icon}</span><span class="nav-link-label">${escapeHtml(name)}</span>`;
  link.addEventListener('click', (event) => {
    event.preventDefault();
    void showGlobalWorkspace(id);
  });
  document.querySelector(`[data-nav-tabs="${menu}"]`).append(link);
  VIEW_SECTION_META.globalHub.tabs[id] = { label: name, buttonId: link.id };
  HUB_VIEWS[id] = section ? () => listsRuntime.render(id) : () => draw(document.getElementById(rootId));
  helpRuntime.setTopic(id, help && [name, help]);
}

function disconnectExtension(id) {
  document.getElementById(`nav-${id}`).remove();
  document.getElementById(`global-${id}-section`).classList.add('hidden');
  delete VIEW_SECTION_META.globalHub.tabs[id];
  delete HUB_VIEWS[id];
  helpRuntime.setTopic(id, null);
}

const extensionsRuntime = window.TaskMDAExtensions.createModule({
  isTaken: (id) => !!document.getElementById(`nav-${id}`),
  createHost: createExtensionHost,
  connect: connectExtension,
  disconnect: disconnectExtension,
  refreshMenu: () => loadViewOptions(),
  ui: window.TaskMDAUI,
  notify: (message) => showToast(message)
});
