/** Rubriques Documents et Notes : hors projet et de tous les projets. S'ajoutent à `taskmda-lists.js`. */
(function (global) {
  'use strict';

  const { countOf, icon, describeDate } = global.TaskMDAProjectScreen;
  const { escapeHtml, formatFileSize } = global.TaskMDACoreUtils;
  const SHARING = [['me', 'Moi seulement'], ['team', 'Toute l’équipe']];
  const NO_THEME = 'none';
  const KINDS = {
    pdf: ['PDF', 'picture_as_pdf', /\.pdf$|^application\/pdf/],
    sheet: ['Tableur', 'table_chart', /\.(xlsx?|ods|csv)$|spreadsheet|ms-excel|text\/csv/],
    slides: ['Présentation', 'slideshow', /\.(pptx?|odp)$|presentation|powerpoint/],
    image: ['Image', 'image', /\.(png|jpe?g|gif|webp|svg)$|^image\//],
    text: ['Texte', 'article', /\.(docx?|odt|rtf|txt|md)$|word|opendocument\.text|^text\//],
    archive: ['Archive', 'folder_zip', /\.(zip|rar|7z)$|zip/],
    other: ['Autre', 'description', /^/]
  };
  /** Le nom du fichier l'emporte : son type annoncé est souvent vague. */
  function readKind({ name = '', type = '' }) {
    const tests = Object.entries(KINDS).filter(([kind]) => kind !== 'other');
    const found = [name, type].map((text) => tests.find(([, [, , pattern]]) => pattern.test(String(text).toLowerCase()))).find(Boolean);
    return found ? found[0] : 'other';
  }

  /** Des fichiers se déposent n'importe où dans `root`, tant que `canDrop(event)` l'accepte. */
  function bindFileDrop(root, addFiles, canDrop = () => true) {
    const holdsFiles = (event) => [...(event.dataTransfer?.types || [])].includes('Files') && canDrop(event);
    root.addEventListener('dragover', (event) => {
      if (!holdsFiles(event)) return;
      event.preventDefault();
      root.classList.add('is-drop');
    });
    root.addEventListener('dragleave', ({ relatedTarget }) => { if (!root.contains(relatedTarget)) root.classList.remove('is-drop'); });
    root.addEventListener('drop', (event) => {
      root.classList.remove('is-drop');
      if (!holdsFiles(event)) return;
      event.preventDefault();
      void addFiles([...event.dataTransfer.files]);
    });
  }

  // --- Section « Documents » d'une fiche, la même partout -----------------------------------------------------------------

  /** Où est un fichier lié, que NEXUS n'a pas copié ; vide pour les autres. */
  const describeLinkedFile = ({ storageMode, linked }) => (storageMode === 'linked-file' ? `Fichier lié, sur le poste de ${linked?.ownerName || 'la personne qui l’a ajouté'}` : '');

  /** Une ligne par document : `{ file, symbol, details, extra, open, remove }`. `open` et `remove` sont les attributs de leur bouton, `extra` du HTML ; `more`, d'autres lignes. */
  function fileRows(rows, more = '') {
    const lines = rows.map(({ file, symbol = 'attach_file', details = '', extra = '', open, remove }) => {
      const name = escapeHtml(file.name || 'Document');
      const linked = describeLinkedFile(file);
      const about = [file.size > 0 && formatFileSize(file.size), linked, details].filter(Boolean).join(' · ');
      return `<li>${icon(linked ? 'link' : symbol)}<div class="project-task-main"><span class="home-row-title">${name}</span>${about ? `<span class="project-task-details">${escapeHtml(about)}</span>` : ''}${extra}</div>
        ${open ? `<button type="button" class="home-link" ${open}>Ouvrir</button>` : ''}${remove ? `<button type="button" class="project-icon-btn" ${remove} aria-label="Retirer ${name}" title="Retirer">${icon('close')}</button>` : ''}</li>`;
    }).join('');
    return lines || more ? `<ul class="task-sheet-rows">${lines}${more}</ul>` : '';
  }

  /**
   * Façons d'ajouter un document à une fiche, chacune avec ce qu'elle fait. `link` et `pick` : attributs des boutons ;
   * `documents` : `[id, nom]` des documents du projet qui ne sont pas encore sur la fiche ; `isListed` : la copie est toujours dans la rubrique Documents.
   */
  function fileActions(inputId, { inputAttributes = '', link, pick = '', documents = [], isListed = true }) {
    const action = (button, hint, menu = '') => `<div class="file-action">${button}<p class="task-sheet-file-hint">${hint}</p>${menu}</div>`;
    const menuId = `${inputId}-documents`;
    const choices = documents.map(([id, name]) => `<button type="button" ${pick} data-value="${escapeHtml(id)}" popovertarget="${menuId}" popovertargetaction="hide">${icon('description')}${escapeHtml(name || 'Document')}</button>`).join('');
    return `<div class="file-actions">
      ${action(`<label class="home-link task-sheet-file">Joindre des fichiers<input type="file" id="${inputId}" class="sr-only" multiple ${inputAttributes}></label>`,
        `NEXUS en garde une copie, que peuvent ouvrir les personnes qui ont accès à cette fiche.${isListed ? ' Elle est aussi dans la rubrique Documents.' : ''} Vous pouvez aussi glisser-déposer des fichiers n’importe où dans cette fiche.`)}
      ${action(`<button type="button" class="home-link" ${link}>Lier un fichier de ce poste</button>`, 'Sans copie : NEXUS ouvre le fichier là où il est, dans sa dernière version. Vous seul pouvez l’ouvrir, sur ce poste.')}
      ${choices && action(`<button type="button" class="home-link file-documents-button" popovertarget="${menuId}">Lier un document du projet</button>`, 'Un document déjà rangé dans le projet, sans le copier.', `<div id="${menuId}" class="popup-menu file-documents" popover>${choices}</div>`)}
    </div>`;
  }

  /** Les mêmes ajouts, pour le menu d'une rubrique. */
  const addActions = (chooseFiles, linkFiles) => [
    ['upload_file', 'Joindre des fichiers', chooseFiles, false, 'NEXUS en garde une copie.'],
    ['link', 'Lier un fichier de ce poste', linkFiles, false, 'Sans copie : vous seul pouvez l’ouvrir, sur ce poste.']
  ];

  function createSections(tools, opts) {
    const { importanceBadge } = global.TaskMDACoreUtils;
    const uniqueBy = (items, read) => [...new Map(items.map(read).filter(([key]) => key))].sort((a, b) => tools.byName(a[1], b[1]));
    const byDate = (a, b, direction = 1) => (b.at - a.at) * direction;

    // --- Commun aux deux rubriques ------------------------------------------------------------------------------------

    const projectFilter = (section) => ['project', 'Projet', [['none', 'Hors projet'], ...uniqueBy(section.items, ({ projectId, projectName }) => [projectId, projectName])],
      ({ projectId }, value) => (projectId || 'none') === value];
    const themeFilter = (section) => ['theme', 'Thématique', [...tools.listThemes(section.items, ({ themes }) => themes), [NO_THEME, 'Sans thématique']],
      ({ themes }, value) => (value === NO_THEME ? !themes.length : themes.includes(value))];
    const sharingFilter = ['sharing', 'Pour qui', SHARING, ({ isPersonal }, value) => isPersonal === (value === 'me')];

    const GROUPS = {
      none: ['Aucun groupe', () => ''],
      project: ['Projet', ({ projectName }) => projectName || 'Hors projet'],
      theme: ['Thématique', ({ theme }) => theme || 'Sans thématique'],
      kind: ['Type', ({ kind }) => KINDS[kind][0]],
      person: ['Personne', ({ author }) => author]
    };

    function describeSection(key, modes) {
      const storageKey = `taskmda_${key}_group`;
      return {
        opensOnClick: true,
        groupKey: storageKey,
        groups: { list: 'none', cards: 'none', ...JSON.parse(localStorage.getItem(storageKey) || '{}') },
        groupModes: () => modes.map((mode) => [mode, GROUPS[mode][0]]),
        getView: () => opts.getView(key),
        setView: (view) => opts.setView(key, view),
        isAllowed: (view) => opts.isViewAllowed(key, view),
        idOf: ({ id }) => id,
        nameOf: ({ name }) => name,
        themeOf: ({ theme }) => theme,
        actions: {}
      };
    }

    function renderThemeSelect(section, item, name) {
      const known = tools.listThemes([themes, ...section.items.map(({ themes }) => themes), item.theme ? [item.theme] : []], (themes) => themes);
      return `<select class="project-status library-theme" data-theme data-focus="theme:${escapeHtml(item.id)}" aria-label="Thématique : ${name}" ${item.canEdit ? '' : 'disabled'}>${tools.optionsHtml([['', 'Sans thématique'], ...known], item.theme)}</select>`;
    }

    const details = (list) => `<p class="list-details">${list.filter(Boolean).map((text) => `<span>${text}</span>`).join('')}</p>`;
    const personal = ({ isPersonal }) => isPersonal && `${icon('lock')} Moi seulement`;
    const nameButton = (item, name) => `<button type="button" class="library-name" data-act="open" data-focus="open:${escapeHtml(item.id)}">${name}</button>`;
    const when = ({ at }) => escapeHtml(describeDate(new Date(at).toLocaleDateString('fr-FR'), at));

    /** Liste ou cartes, groupées ou non. */
    function renderItems(section, items, renderItem) {
      const isList = section.getView() === 'list';
      const read = GROUPS[section.groups[section.getView()]][1];
      const groups = [...new Set(items.map(read))].sort(tools.byName);
      return groups.map((title) => {
        const { html, more } = tools.renderLimited(section, items.filter((item) => read(item) === title), `group:${title}`, 24, (item) => renderItem(item, isList));
        const heading = title && `<div class="home-block-head"><h2>${escapeHtml(title)}</h2></div>`;
        return isList ? `<section class="panel home-block">${heading}${html}${more}</section>` : `<section class="library-group">${heading}<div class="library-cards">${html}</div>${more}</section>`;
      }).join('');
    }

    // --- Documents -----------------------------------------------------------------------------------------------------

    let themes = [];
    let removedCount = 0;

    const documents = {
      ...describeSection('docs', ['none', 'project', 'theme', 'kind', 'person']),
      key: 'docs', root: 'global-docs-section', content: 'global-docs-container', word: 'document', title: 'Documents', create: 'Ajouter un document', search: 'Rechercher un document',
      views: [['list', 'view_list', 'Liste'], ['cards', 'grid_view', 'Cartes']],
      viewId: (view) => `global-docs-view-${view}`,
      sharedKind: 'document',
      sort: 'recent',
      sorts: {
        recent: ['Plus récents', byDate],
        oldest: ['Plus anciens', (a, b) => byDate(a, b, -1)],
        name: ['Nom, A à Z', (a, b) => tools.byName(a.name, b.name)],
        size: ['Plus lourds', (a, b) => b.size - a.size]
      },
      texts: (item) => [item.name, item.theme, item.record.notes, item.projectName || 'Hors projet', KINDS[item.kind][0], item.author, ...item.tasks.map(({ title }) => title)],
      quickFilters: () => [
        ['mine', 'Mes documents', ({ isMine }) => isMine],
        ['alone', 'Hors projet', ({ projectId }) => !projectId]
      ],
      filters: () => [
        projectFilter(documents),
        ['kind', 'Type', Object.entries(KINDS).map(([key, [label]]) => [key, label]), ({ kind }, value) => kind === value],
        themeFilter(documents), sharingFilter
      ],
      summarize(items) {
        const size = items.reduce((total, item) => total + item.size, 0);
        return `${countOf(items.length, 'document')}${size ? `, ${formatFileSize(size)}` : ''}`;
      },
      emptyTitle: 'Votre premier document',
      emptyText: 'Déposez un fichier n’importe où sur cette page, ou choisissez-le. Il reste pour vous seul tant que vous ne le partagez pas.',
      emptyButton: 'Ajouter un document',
      createActions: () => addActions(() => document.getElementById('library-files').click(), async () => addFiles(await opts.pickLinkedFiles())),
      async load() {
        const found = await opts.loadDocuments();
        ({ themes, removedCount } = found);
        return found.documents.map((item) => ({ ...item, kind: readKind(item.record) }));
      },
      open: (item) => opts.openDocument(item.id),
      setTheme: (item, theme) => opts.setDocumentTheme(item, theme),
      remove: (item) => opts.removeDocument(item),
      render: (items) => renderItems(documents, items, renderDocument),
      itemActions: documentActions,
      pageActions: () => [['delete', 'Documents retirés', opts.openRemovedDocuments]],
      renderEnd: () => (removedCount ? tools.textButton(`Voir ${countOf(removedCount, 'document')} retiré${removedCount > 1 ? 's' : ''}`, 'data-act="removed"') : ''),
      choiceFields: () => [
        ['theme', 'Changer la thématique', tools.listThemes([themes, ...documents.items.map((item) => item.themes)], (list) => list), (item, theme) => opts.documentsApi.setTheme(item, theme)],
        ['project', 'Ranger dans un projet', opts.listEditableProjects(), (item, projectId) => opts.documentsApi.move(item, projectId)]
      ],
      exportLabel: 'Télécharger',
      exportChosen: (items) => opts.downloadDocuments(items),
      askChoiceRemoval: (count, items) => opts.askDocumentsRemoval(items),
      removedWord: 'retiré',
      api: { remove: (item, answer) => opts.documentsApi.remove(item, answer) },
      refresh: () => tools.render(documents),
      // Des fichiers se déposent n'importe où sur la page.
      bind(root) {
        root.insertAdjacentHTML('beforeend', '<input type="file" id="library-files" class="hidden" multiple aria-label="Choisir des documents">');
        const input = document.getElementById('library-files');
        input.addEventListener('change', (event) => {
          event.stopPropagation();
          const files = [...input.files];
          input.value = '';
          void addFiles(files);
        });
        bindFileDrop(root, addFiles);
      }
    };
    documents.actions.removed = () => { void opts.openRemovedDocuments(); };

    /** Les fichiers rejoignent le projet et la thématique que la liste montre. */
    async function addFiles(files) {
      if (!files.length) return;
      const { project, theme } = documents.choices;
      await opts.addDocuments(files, { projectId: project && project !== 'none' ? project : null, theme: theme && theme !== NO_THEME ? theme : '' });
    }

    function documentActions(item) {
      const { projectId, isAttachment, canEdit } = item;
      return [
        ['open_in_full', 'Ouvrir', () => opts.openDocument(item.id)],
        ['download', 'Télécharger', () => opts.downloadDocument(item)],
        ...(canEdit && item.isEditable ? [['edit', 'Modifier le contenu', () => opts.editDocument(item.id)]] : []),
        ['content_copy', 'Copier l’emplacement du fichier', () => opts.copyDocumentPath(item)],
        ...(isAttachment ? [['task_alt', 'Ouvrir la tâche', () => opts.openTask(item)]] : []),
        ...(isAttachment && !item.canRemove ? [] : [null, ['delete', projectId && !isAttachment ? 'Retirer…' : 'Supprimer', () => opts.removeDocument(item), true]])
      ];
    }

    function renderDocument(item, isList) {
      const name = escapeHtml(item.name);
      const [kindLabel, symbol] = KINDS[item.kind];
      const choose = documents.chosen && tools.chooseHtml(documents, item, name);
      const linked = describeLinkedFile(item.record);
      const tasks = item.tasks.length ? `${icon('task_alt')} ${escapeHtml(item.tasks.length > 1 ? `${item.tasks.length} tâches liées` : item.tasks[0].title)}` : '';
      const info = details([escapeHtml(item.projectName || 'Hors projet'), tasks, personal(item), escapeHtml(item.author), linked && `${icon('link')} ${escapeHtml(linked)}`]);
      const size = item.size ? formatFileSize(item.size) : '';
      const menu = tools.menuButtonHtml(documents, 'item-menu', item.id, name);
      const attributes = `class="library-item is-${isList ? 'row' : 'card'}${tools.chosenClass(documents, item)}" data-item="${escapeHtml(item.id)}"`;
      const picture = item.record.thumbnailDataUrl ? `<img src="${escapeHtml(item.record.thumbnailDataUrl)}" alt="" loading="lazy">` : icon(symbol);
      if (isList) {
        return `<article ${attributes}>${choose || `<span class="library-kind" title="${kindLabel}">${picture}</span>`}<div class="library-main">${nameButton(item, name)}${info}</div>
          ${renderThemeSelect(documents, item, name)}<span class="library-when">${when(item)}<br>${size}</span>${menu}</article>`;
      }
      return `<article ${attributes}><span class="library-picture" title="${kindLabel}">${picture}</span>
        <div class="library-head">${choose || ''}<div class="library-main">${nameButton(item, name)}${info}</div>${menu}</div>
        <div class="library-foot">${renderThemeSelect(documents, item, name)}<span class="library-when">${when(item)}${size && `, ${size}`}</span></div></article>`;
    }

    // --- Notes ---------------------------------------------------------------------------------------------------------

    const notes = {
      ...describeSection('notes', ['none', 'project', 'theme', 'person']),
      key: 'notes', root: 'global-notes-section', content: 'global-notes-list', word: 'note', suffix: 'e', title: 'Notes', create: 'Nouvelle note', search: 'Rechercher une note',
      views: [['cards', 'grid_view', 'Cartes'], ['list', 'view_list', 'Liste']],
      viewId: (view) => `global-notes-view-${view}`,
      sharedKind: 'note',
      sort: 'recent',
      sorts: {
        recent: ['Plus récentes', byDate],
        oldest: ['Plus anciennes', (a, b) => byDate(a, b, -1)],
        name: ['Titre, A à Z', (a, b) => tools.byName(a.name, b.name)]
      },
      isFirst: ({ isFavorite }) => isFavorite,
      canChoose: ({ canEdit }) => canEdit,
      texts: (item) => [item.name, item.text, item.theme, item.projectName, item.author, ...item.tags],
      quickFilters: () => [
        ['mine', 'Mes notes', ({ isMine }) => isMine],
        ['favorites', 'Favoris', ({ isFavorite }) => isFavorite],
        ['feed', 'Dans le fil d’info', ({ isPublished }) => isPublished]
      ],
      filters: () => [
        tools.importanceFilter, sharingFilter, projectFilter(notes), themeFilter(notes),
        ['tag', 'Étiquette', tools.listThemes(notes.items, ({ tags }) => tags), ({ tags }, value) => tags.includes(value)]
      ],
      summarize(items) {
        const favorites = items.filter(({ isFavorite }) => isFavorite).length;
        return `${countOf(items.length, 'note')}${favorites ? `, dont ${countOf(favorites, 'favorite')}` : ''}`;
      },
      emptyTitle: 'Votre première note',
      emptyText: 'Un compte rendu, une procédure, une idée. Ce que vous écrivez est enregistré au fur et à mesure.',
      emptyButton: 'Nouvelle note',
      async load() {
        const found = await opts.loadNotes();
        ({ themes } = found);
        return found.notes;
      },
      open: (item) => opts.openNote(item.target),
      startNew: () => opts.createNote(),
      setTheme: (item, theme) => opts.setNoteTheme(item, theme),
      remove: (item) => opts.removeNote(item.target),
      render: (items) => renderItems(notes, items, renderNote),
      itemActions: noteActions,
      pageActions: () => [['mail', 'Créer depuis un e-mail ou un fichier', opts.importNote]],
      choiceFields: () => [['theme', 'Changer la thématique', tools.listThemes([themes, ...notes.items.map((item) => item.themes)], (list) => list), (item, theme) => opts.notesApi.update(item.target, { theme }, { silent: true })]],
      exportLabel: 'Exporter',
      exportChosen: (items) => opts.exportNotes(items.map(({ record }) => record)),
      api: { remove: (item) => opts.notesApi.removeLater(item.target, { silent: true }) },
      refresh: () => tools.render(notes)
    };
    notes.actions.favorite = (section, button) => { void opts.toggleFavorite(findNote(button)); };
    notes.actions.calendar = (section, button) => { void opts.openNoteCalendar(findNote(button).target); };
    const findNote = (button) => notes.items.find(({ id }) => id === button.closest('[data-item]').dataset.item);

    function noteActions(item) {
      const { target, canEdit, projectId } = item;
      return [
        ['open_in_full', 'Ouvrir', () => opts.openNote(target)],
        ...(canEdit || !projectId ? [['star', item.isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris', () => opts.toggleFavorite(item)]] : []),
        [item.event ? 'event' : 'calendar_add_on', item.event ? 'Voir l’événement' : 'Ajouter au calendrier…', () => opts.openNoteCalendar(target)],
        ['how_to_vote', 'Créer une proposition…', () => opts.openNoteProposal(target)],
        ['ios_share', 'Exporter…', () => opts.exportNotes([item.record])],
        ...(projectId ? [['folder_open', 'Ouvrir le projet', () => opts.openProject(projectId)]] : []),
        ...(canEdit ? [null, ['delete', 'Supprimer', () => opts.removeNote(target), true]] : [])
      ];
    }

    function renderNote(item, isList) {
      const name = escapeHtml(item.name);
      const choose = notes.chosen && tools.chooseHtml(notes, item, name);
      const star = `<button type="button" class="project-icon-btn list-action library-star" data-act="favorite" data-focus="favorite:${escapeHtml(item.id)}" aria-pressed="${item.isFavorite}" ${item.canEdit || !item.projectId ? '' : 'disabled'} aria-label="Favori : ${name}" title="${item.isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}">${icon('star')}</button>`;
      const info = details([
        importanceBadge(item.importance),
        item.projectName && `${icon('folder')} ${escapeHtml(item.projectName)}`, personal(item), item.isPublished && `${icon('campaign')} Dans le fil d’info`,
        item.files && `${icon('attach_file')} ${countOf(item.files, 'fichier')}`, !item.isMine && escapeHtml(item.author), ...item.tags.map((tag) => `<span class="library-tag">${escapeHtml(tag)}</span>`)
      ]);
      const found = global.TaskMDAFeed.describeCalendar(item);
      const calendar = found ? `<div class="feed-links"><button type="button" class="feed-link" data-act="calendar" data-focus="calendar:${escapeHtml(item.id)}">${icon(found[0])}${escapeHtml(found[1])}</button></div>` : '';
      const menu = tools.menuButtonHtml(notes, 'item-menu', item.id, name);
      const theme = renderThemeSelect(notes, item, name);
      const attributes = `class="library-item is-${isList ? 'row' : 'card'}${tools.chosenClass(notes, item)}" id="global-note-${escapeHtml(item.id)}" data-item="${escapeHtml(item.id)}"`;
      if (isList) return `<article ${attributes}>${choose || star}<div class="library-main">${nameButton(item, name)}${info}${calendar}</div>${theme}<span class="library-when">${when(item)}</span>${menu}</article>`;
      return `<article ${attributes}><div class="library-head">${choose || ''}<div class="library-main">${nameButton(item, name)}</div>${star}${menu}</div>
        <p class="library-excerpt">${escapeHtml(item.text.slice(0, 320))}</p>${info}${calendar}<div class="library-foot">${theme}<span class="library-when">${when(item)}</span></div></article>`;
    }

    return [documents, notes];
  }

  global.TaskMDALibrary = { createSections, readKind, bindFileDrop, describeLinkedFile, fileRows, fileActions, addActions, KINDS };
}(window));
