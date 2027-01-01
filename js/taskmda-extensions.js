/**
 * Extensions : des rubriques rangées à part, chacune dans `extensions/<identifiant>/`, chargées une fois la session ouverte.
 * - `extensions/liste.js` décrit celles fournies avec NEXUS ;
 * - `extensions/ajouts.js`, écrit par NEXUS, décrit celles ajoutées depuis les Réglages. Il n'existe pas sans ajout.
 * Le code vient toujours du dossier de l'application : rien n'est chargé depuis la base, le dossier partagé ou Internet.
 * Guide d'écriture : `extensions/LISEZMOI.md`.
 */
(function (global) {
  'use strict';

  const API_VERSION = 1;
  const OFF_KEY = 'taskmda_extensions_off';
  const ADDED_FILE = 'ajouts.js';
  const MAX_FILES = 300;
  const MAX_BYTES = 50e6;
  const MENUS = ['documents', 'exchanges', 'organisation'];
  const ID = /^[a-z][a-z0-9-]{1,39}$/;
  /** Chemin dans le dossier de l'extension : ni remontée (`..`), ni fichier caché, ni programme. */
  const FILE = /^(?:[\w-][\w.-]*\/)*(?:[\w-][\w.-]*\.(?:js|css|json|md|txt|svg|png|jpg|webp|woff2)|LICENSE)$/;

  const known = new Map(); // identifiant -> { manifest, isAdded, parts, problem }

  /** Description contrôlée d'une extension ; une erreur dit ce qui ne va pas. */
  function readManifest(source) {
    const { id, api, icon = 'extension', menu = 'organisation', scripts, styles = [] } = source || {};
    const text = (key, max) => String(source[key] || '').trim().slice(0, max);
    const isFileList = (list, ending) => Array.isArray(list) && list.every((file) => typeof file === 'string' && FILE.test(file) && file.endsWith(ending));
    if (!ID.test(id)) throw new Error('Son identifiant (`id`) doit être en minuscules, sans espace ni accent.');
    if (!(Number.isInteger(api) && api >= 1)) throw new Error('Elle n’indique pas la version de NexusAPI attendue (`api`).');
    if (api > API_VERSION) throw new Error('Elle demande une version plus récente de NEXUS.');
    if (!text('name', 40) || !text('version', 20)) throw new Error('Son nom ou sa version manque (`name`, `version`).');
    if (!MENUS.includes(menu)) throw new Error(`Sa place dans le menu (\`menu\`) doit être ${MENUS.join(', ')}.`);
    if (!/^[a-z0-9_]{1,40}$/.test(icon)) throw new Error('Son icône (`icon`) n’est pas valable.');
    if (!isFileList(scripts, '.js') || !scripts.length || !isFileList(styles, '.css')) throw new Error('Ses fichiers (`scripts`, `styles`) sont mal décrits.');
    return { id, name: text('name', 40), version: text('version', 20), author: text('author', 80), description: text('description', 300), api, icon, menu, scripts, styles, ...(source.startsOff === true && { startsOff: true }) };
  }

  function declare(sources, isAdded = false) {
    sources.forEach((source) => {
      try {
        const manifest = readManifest(source);
        // Une extension ajoutée ne remplace jamais une extension fournie.
        if (!known.has(manifest.id)) known.set(manifest.id, { manifest, isAdded, parts: null, problem: '' });
      } catch (error) {
        console.error('Extension ignored:', source?.id, error);
      }
    });
  }

  /** Choix de ce poste : `id` pour une extension coupée, `on:id` pour une extension activée alors qu'elle est coupée au départ (`startsOff`). */
  const readOff = () => {
    try { return new Set(JSON.parse(localStorage.getItem(OFF_KEY)) || []); } catch { return new Set(); }
  };

  /**
   * - `isTaken(id)` : ce nom est celui d'une rubrique de NEXUS ;
   * - `createHost(manifest)` : ce que NEXUS met à disposition de l'extension ;
   * - `connect(manifest, parts)`, `disconnect(id)` : l'ajouter au menu, l'en retirer ; `refreshMenu()` ;
   * - `ui` : `askConfirm`, `tell` ; `notify`.
   */
  function createModule(opts) {
    const setups = new Map(); // identifiant -> fonction donnée à `register`
    const loading = new Map(); // fichier -> chargement en cours ou fait
    const connected = new Set();
    let addedRead = null;

    const pathOf = ({ id, version }, file) => `extensions/${id}/${file}?v=${encodeURIComponent(version)}`;
    const isOn = ({ id, startsOff }) => (startsOff ? readOff().has(`on:${id}`) : !readOff().has(id));

    /** Scripts de l'extension, l'un après l'autre, une seule fois chacun. */
    async function loadFiles(manifest, files) {
      for (const file of files) {
        const path = pathOf(manifest, file);
        if (!loading.has(path)) loading.set(path, global.loadScript(path).catch((error) => { loading.delete(path); throw error; }));
        await loading.get(path);
      }
    }

    function addStyles(manifest) {
      manifest.styles.map((file) => pathOf(manifest, file)).filter((path) => !document.querySelector(`link[href="${path}"]`)).forEach((href) => {
        document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href }));
      });
    }

    /** Une extension en panne n'empêche ni NEXUS ni les autres de s'ouvrir : le motif s'affiche dans les Réglages. */
    async function start(entry) {
      const { manifest } = entry;
      const { id } = manifest;
      if (connected.has(id)) return;
      try {
        if (!entry.parts) {
          if (opts.isTaken(id)) throw new Error('Son identifiant est celui d’une rubrique de NEXUS.');
          addStyles(manifest);
          await loadFiles(manifest, manifest.scripts);
          if (!setups.has(id)) throw new Error('Son code n’appelle pas NexusAPI.extensions.register.');
          entry.parts = await setups.get(id)(opts.createHost(manifest));
        }
        opts.connect(manifest, entry.parts);
        connected.add(id);
        entry.problem = '';
      } catch (error) {
        console.error(`Extension "${id}" not started:`, error);
        entry.problem = error.message;
        opts.notify(`L’extension « ${manifest.name} » n’a pas pu démarrer. Voir Réglages › Extensions.`);
      }
    }

    async function startAll() {
      // Absent tant que rien n'a été ajouté.
      addedRead ||= global.loadScript(`extensions/${ADDED_FILE}`).catch(() => null);
      await addedRead;
      for (const entry of known.values()) if (isOn(entry.manifest)) await start(entry);
    }

    function stop(id) {
      if (connected.delete(id)) opts.disconnect(id);
    }

    /** Vaut pour ce poste ; les données de l'extension sont gardées. */
    async function setOn(id, wanted) {
      const off = readOff();
      const { startsOff } = known.get(id).manifest;
      off[wanted === !!startsOff ? 'add' : 'delete'](startsOff ? `on:${id}` : id);
      localStorage.setItem(OFF_KEY, JSON.stringify([...off]));
      if (wanted) await start(known.get(id));
      else stop(id);
      await opts.refreshMenu();
    }

    // --- Ajout et retrait ------------------------------------------------------------------------------------------------

    const appFolderName = () => decodeURIComponent(location.pathname).split('/').at(-2);

    /** Contenu contrôlé d'une archive : `{ manifest, files }`, `files` : chemin -> octets. */
    async function readPackage(file) {
      if (file.size > MAX_BYTES) throw new Error('Ce fichier est trop gros.');
      await global.loadLibrary('zip');
      const zip = await global.JSZip.loadAsync(file).catch(() => { throw new Error('Ce fichier n’est pas une archive .zip lisible.'); });
      const entries = Object.values(zip.files).filter(({ dir, name }) => !dir && !name.startsWith('__MACOSX/'));
      // Le dossier a pu être compressé lui-même, ou seulement son contenu.
      const root = entries.map(({ name }) => name).filter((name) => /^(?:[^/]+\/)?extension\.json$/.test(name)).sort((a, b) => a.length - b.length)[0]?.slice(0, -'extension.json'.length);
      if (root === undefined) throw new Error('Ce n’est pas une extension : le fichier extension.json manque.');
      if (entries.length > MAX_FILES) throw new Error(`Elle contient plus de ${MAX_FILES} fichiers.`);
      const files = new Map();
      let size = 0;
      for (const entry of entries) {
        const path = entry.name.startsWith(root) ? entry.name.slice(root.length) : '';
        if (!FILE.test(path)) throw new Error(`Elle contient un fichier refusé : ${entry.unsafeOriginalName || entry.name}`);
        const bytes = await entry.async('uint8array');
        size += bytes.length;
        if (size > MAX_BYTES) throw new Error('Elle est trop grosse.');
        files.set(path, bytes);
      }
      let source;
      try { source = JSON.parse(new TextDecoder().decode(files.get('extension.json'))); } catch { throw new Error('Son fichier extension.json est illisible.'); }
      const manifest = readManifest(source);
      const missing = [...manifest.scripts, ...manifest.styles].find((path) => !files.has(path));
      if (missing) throw new Error(`Il lui manque un fichier : ${missing}`);
      return { manifest, files };
    }

    /** Dossier `extensions` de l'application ouverte, choisi par la personne ; `null` si elle renonce. */
    async function pickExtensionsFolder() {
      if (!global.showDirectoryPicker) throw new Error('Il faut Chrome ou Edge pour écrire dans le dossier de NEXUS.');
      let folder;
      try {
        folder = await global.showDirectoryPicker({ id: 'nexus-application', mode: 'readwrite' });
      } catch (error) {
        if (error.name === 'AbortError') return null;
        throw error;
      }
      const isApp = folder.name === appFolderName() && await folder.getFileHandle('index.html').then(() => true, () => false);
      if (!isApp) throw new Error(`« ${folder.name} » n’est pas le dossier de cette application. Choisissez « ${appFolderName()} ».`);
      return folder.getDirectoryHandle('extensions', { create: true });
    }

    async function writeFile(folder, path, content) {
      const parts = path.split('/');
      const name = parts.pop();
      let place = folder;
      for (const part of parts) place = await place.getDirectoryHandle(part, { create: true });
      const stream = await (await place.getFileHandle(name, { create: true })).createWritable();
      await stream.write(content);
      await stream.close();
    }

    const writeAdded = (folder, manifests) => writeFile(folder, ADDED_FILE,
      `// Extensions ajoutées depuis Réglages › Extensions. Écrit par NEXUS : ne pas modifier.\nTaskMDAExtensions.declare(${JSON.stringify(manifests, null, 2)}, true);\n`);
    const listAdded = (except) => [...known.values()].filter(({ isAdded, manifest }) => isAdded && manifest.id !== except).map(({ manifest }) => manifest);

    /** Une seule explication pour tout refus ; rien n'est changé sur ce poste. */
    async function explain(title, action) {
      try {
        await action();
      } catch (error) {
        console.error(`${title}:`, error);
        await opts.ui.tell(title, error instanceof DOMException ? 'NEXUS n’a pas pu écrire dans son dossier : il est peut-être en lecture seule.' : error.message);
      }
    }

    const install = (file) => explain('Extension non ajoutée', async () => {
      const { manifest, files } = await readPackage(file);
      const { id, name, version, author } = manifest;
      const former = known.get(id);
      if (former && !former.isAdded) throw new Error(`« ${former.manifest.name} » est fournie avec NEXUS : elle se met à jour avec lui.`);
      if (!former && opts.isTaken(id)) throw new Error('Son identifiant est celui d’une rubrique de NEXUS.');
      const accepted = await opts.ui.askConfirm([
        former ? `Remplacer « ${name} » ${former.manifest.version} par la version ${version} ?` : `Ajouter « ${name} », version ${version} ?`,
        `Auteur indiqué : ${author || 'aucun'}. NEXUS ne peut pas le vérifier.`,
        'Une extension peut lire et modifier toutes vos données, comme NEXUS lui-même. N’acceptez que si vous connaissez son auteur et savez d’où vient ce fichier.',
        `Choisissez ensuite le dossier de l’application, « ${appFolderName()} » : l’extension y est copiée.`
      ].join('\n\n'), { confirmLabel: former ? 'Remplacer' : 'Ajouter', danger: true });
      const folder = accepted && await pickExtensionsFolder();
      if (!folder) return;
      const own = await folder.getDirectoryHandle(id, { create: true });
      for (const [path, bytes] of files) await writeFile(own, path, bytes);
      await writeAdded(folder, [...listAdded(id), manifest]);
      if (former) {
        // Le code de l'ancienne version est déjà dans la page.
        former.manifest = manifest;
        opts.notify(`« ${name} » ${version} est en place. Rechargez NEXUS pour l’utiliser.`);
        return;
      }
      const entry = { manifest, isAdded: true, parts: null, problem: '' };
      known.set(id, entry);
      await setOn(id, true);
      if (!entry.problem) opts.notify(`« ${name} » est ajoutée`);
    });

    const remove = (id) => explain('Extension non retirée', async () => {
      const { name } = known.get(id).manifest;
      const accepted = await opts.ui.askConfirm(`Retirer « ${name} » ?\n\nSes fichiers sont effacés du dossier de NEXUS. Ce qu’elle a enregistré reste sur ce poste, et revient si vous l’ajoutez de nouveau.\n\nChoisissez ensuite le dossier de l’application, « ${appFolderName()} ».`, { confirmLabel: 'Retirer', danger: true });
      const folder = accepted && await pickExtensionsFolder();
      if (!folder) return;
      await writeAdded(folder, listAdded(id));
      await folder.removeEntry(id, { recursive: true }).catch((error) => { if (error.name !== 'NotFoundError') throw error; });
      stop(id);
      known.delete(id);
      await opts.refreshMenu();
      opts.notify(`« ${name} » est retirée`);
    });

    return {
      /** Appelé par le code d'une extension : `setup(nexus)` renvoie `{ section | draw, help }`. */
      register: (id, setup) => { setups.set(id, setup); },
      startAll, setOn, install, remove, loadFiles,
      list: () => [...known.values()].map(({ manifest, isAdded, problem }) => ({ ...manifest, isAdded, problem, isOn: isOn(manifest) })),
      listConnected: () => [...connected]
    };
  }

  global.TaskMDAExtensions = { createModule, declare, readManifest };
}(window));
