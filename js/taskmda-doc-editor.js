/** Contenu d'un document modifié dans sa fiche : texte, tableur, règles CSS en tableau, ou nouveau fichier pour Word. */
(function (global) {
  'use strict';

  const BOM = '\uFEFF';
  const LINE_MARKS = { h1: '# ', h2: '## ', h3: '### ', ul: '- ', quote: '> ' };
  const MARKS = {
    bold: ['**', '**', 'texte'], italic: ['*', '*', 'texte'], link: ['[', '](https://)', 'texte du lien'], code: ['`', '`', 'code'],
    codeblock: ['```\n', '\n```', 'code'], image: ['![', '](https://)', 'description de l’image']
  };
  const TOOLS = [
    ['h1', 'Titre 1', 'H1'], ['h2', 'Titre 2', 'H2'], ['h3', 'Titre 3', 'H3'], ['bold', 'Gras', '', 'format_bold'], ['italic', 'Italique', '', 'format_italic'],
    ['link', 'Lien', '', 'link'], ['ul', 'Liste', '', 'format_list_bulleted'], ['quote', 'Citation', '', 'format_quote'], ['code', 'Code', '', 'code'],
    ['codeblock', 'Bloc de code', '', 'data_object'], ['image', 'Image', '', 'image']
  ];
  const SHORTCUTS = { b: 'bold', i: 'italic', k: 'link' };
  const DAY = 86400000;
  const EXCEL_EPOCH = 25569; // jours entre l'origine d'Excel et le 1er janvier 1970

  const two = (number) => String(number).padStart(2, '0');

  /** Un fichier qui n'est pas en UTF-8 vient d'un ancien Windows : il sera réécrit en UTF-8, avec la marque qu'attend Excel. */
  function decode(bytes) {
    try {
      return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    } catch {
      return BOM + new TextDecoder('windows-1252').decode(bytes);
    }
  }

  // --- Cellules --------------------------------------------------------------------------------------------------------

  const isDate = (cell) => cell?.t === 'n' && global.XLSX.SSF.is_date(cell.z || '');
  const isPercent = (cell) => cell?.t === 'n' && String(cell.z || '').includes('%');

  function showCell(cell) {
    if (!cell) return '';
    if (cell.t === 'z') return cell.f ? `=${cell.f}` : ''; // vide, ou formule à recalculer
    if (cell.t === 'b') return cell.v ? 'VRAI' : 'FAUX';
    if (cell.t === 'e') return cell.w || '';
    if (cell.t !== 'n') return String(cell.v ?? '');
    if (isDate(cell)) {
      const { y, m, d, H, M } = global.XLSX.SSF.parse_date_code(cell.v);
      const hour = `${two(H)}:${two(M)}`;
      if (cell.v < 1) return hour;
      return `${two(d)}/${two(m)}/${y}${H || M ? ` ${hour}` : ''}`;
    }
    const number = isPercent(cell) ? Number((cell.v * 100).toPrecision(12)) : cell.v;
    return `${String(number).replace('.', ',')}${isPercent(cell) ? ' %' : ''}`;
  }

  /** Une cellule garde sa nature : date, pourcentage, nombre. Ce qui était du texte le reste. */
  function parseCell(text, before) {
    if (before?.t === 's') return text;
    const date = isDate(before) && text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?: (\d{1,2}):(\d{2}))?$/);
    if (date) return Date.UTC(date[3], date[2] - 1, date[1], date[4] || 0, date[5] || 0) / DAY + EXCEL_EPOCH;
    const number = text.replace(/[\s\u00a0\u202f]/g, '').match(/^(-?(?:0|[1-9]\d*)(?:[.,]\d+)?)(%?)$/);
    if (!number || isDate(before)) return text;
    const value = Number(number[1].replace(',', '.'));
    if (number[2] && !isPercent(before)) return text;
    return isPercent(before) ? value / 100 : value;
  }

  // --- Règles CSS en tableau -------------------------------------------------------------------------------------------

  function parseCss(css) {
    return [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].flatMap(([, selector, block]) => block.split(';').filter((line) => line.includes(':')).map((line) => {
      const at = line.indexOf(':');
      return { selector: selector.trim().replace(/\s+/g, ' '), property: line.slice(0, at).trim(), value: line.slice(at + 1).trim() };
    }));
  }

  function buildCss(rows) {
    const rules = new Map();
    rows.filter((row) => row.selector.trim() && row.property.trim() && row.value.trim()).forEach(({ selector, property, value }) => {
      rules.set(selector.trim(), [...(rules.get(selector.trim()) || []), `  ${property.trim()}: ${value.trim()};`]);
    });
    return [...rules].map(([selector, lines]) => `${selector} {\n${lines.join('\n')}\n}`).join('\n\n');
  }

  /** Commentaires, règles imbriquées ou sélecteurs répétés se perdraient dans un tableau : ces fichiers se modifient en texte. */
  function fitsCssTable(css) {
    const strip = (text) => text.replace(/\s+/g, '').replace(/;\}/g, '}');
    return strip(buildCss(parseCss(css))) === strip(css);
  }

  // --- Éditeur ---------------------------------------------------------------------------------------------------------

  /**
   * - `escapeHtml(text)`, `readBytes(dataUrl)`, `encodeText(text, type)` et `encodeBytes(bytes, type)` : adresses de données ;
   * - `getMode(doc)` : `text`, `spreadsheet-css`, `spreadsheet-xlsx`, `word-replace` ou `none` ; `isMarkdown(doc)`.
   */
  function createModule(opts) {
    const { escapeHtml } = opts;
    const button = (action, label, text, symbol) => `<button type="button" class="project-editor-btn${symbol ? '' : ' project-editor-btn-text'}" data-content-action="${action}" title="${label}" aria-label="${label}">${symbol ? `<span class="material-symbols-outlined" aria-hidden="true">${symbol}</span>` : text}</button>`;
    const linkButton = (action, label) => `<button type="button" class="home-link" data-content-action="${action}">${label}</button>`;
    const bindActions = (host, run) => host.addEventListener('click', ({ target }) => {
      const source = target.closest('[data-content-action]');
      if (source) run(source.dataset.contentAction);
    });
    const toContent = (dataUrl) => ({ dataUrl, size: opts.readBytes(dataUrl).byteLength });

    function openText(host, doc, source, onChange) {
      const isMarkdown = opts.isMarkdown(doc);
      host.innerHTML = `${isMarkdown ? `<div class="project-editor-toolbar" role="toolbar" aria-label="Mise en forme">${TOOLS.map((tool) => button(...tool)).join('')}</div>` : ''}
        <textarea class="project-input doc-content-text" rows="18" spellcheck="${/\.(css|html?|js|json|xml)$/i.test(doc.name) ? 'false' : 'true'}" aria-label="Contenu du document"></textarea>`;
      const field = host.querySelector('textarea');
      const eol = source.includes('\r\n') ? '\r\n' : '\n';
      field.value = source.replace(BOM, '');

      function replace(start, end, text, selected) {
        field.setRangeText(text, start, end);
        field.setSelectionRange(...selected);
        field.focus();
        onChange();
      }
      function mark(action) {
        const { selectionStart: start, selectionEnd: end, value } = field;
        if (LINE_MARKS[action]) {
          const from = value.lastIndexOf('\n', start - 1) + 1;
          const to = value.indexOf('\n', end) < 0 ? value.length : value.indexOf('\n', end);
          const prefix = LINE_MARKS[action];
          const lines = value.slice(from, to).split('\n').map((line, index, all) => (line.startsWith(prefix) || (!line.trim() && all.length > 1) ? line : prefix + line)).join('\n');
          replace(from, to, lines, [from + lines.length, from + lines.length]);
          return;
        }
        const [before, after, fallback] = MARKS[action];
        const text = value.slice(start, end) || fallback;
        replace(start, end, before + text + after, [start + before.length, start + before.length + text.length]);
      }
      field.addEventListener('input', onChange);
      if (isMarkdown) {
        bindActions(host, mark);
        field.addEventListener('keydown', (event) => {
          const action = (event.ctrlKey || event.metaKey) && !event.altKey && SHORTCUTS[event.key.toLowerCase()];
          if (!action) return;
          event.preventDefault();
          event.stopPropagation();
          mark(action);
        });
      }
      field.setSelectionRange(0, 0);
      field.focus();
      return { read: () => toContent(opts.encodeText((source.startsWith(BOM) ? BOM : '') + field.value.replace(/\n/g, eol), doc.type || 'text/plain;charset=utf-8')), close() {} };
    }

    /** La bibliothèque « grid » est déjà chargée. */
    const createGrid = (host, columns, data, onEdit) => {
      const grid = new global.Tabulator(host, { layout: 'fitDataFill', height: '420px', columns, data });
      grid.on('cellEdited', onEdit);
      // Échap annule la saisie de la cellule, sans fermer la fiche.
      host.addEventListener('keydown', (event) => { if (event.key === 'Escape' && event.target.matches('input')) event.stopPropagation(); });
      return grid;
    };

    function openCss(host, doc, source, onChange) {
      host.innerHTML = `<div class="item-sheet-tools">${linkButton('row', 'Ajouter une ligne')}</div><div class="doc-editor-tabulator-wrap"></div>`;
      const columns = [['selector', 'Sélecteur'], ['property', 'Propriété'], ['value', 'Valeur']].map(([field, title]) => ({ field, title, editor: 'input', headerSort: false, minWidth: 150 }));
      const grid = createGrid(host.lastElementChild, columns, parseCss(source), onChange);
      bindActions(host, () => void grid.addRow({ selector: '', property: '', value: '' }));
      return { read: () => toContent(opts.encodeText(buildCss(grid.getData()), doc.type || 'text/css;charset=utf-8')), close: () => grid.destroy() };
    }

    function openSheet(host, doc, bytes, onChange) {
      const { XLSX } = global;
      const isCsv = /\.csv$/i.test(doc.name) || (doc.type === 'text/csv' && !/\.xlsx$/i.test(doc.name));
      const text = isCsv ? decode(bytes) : '';
      const firstLine = text.split('\n')[0];
      const FS = [';', '\t', ','].reduce((best, mark) => (firstLine.split(mark).length > firstLine.split(best).length ? mark : best));
      const book = isCsv ? XLSX.read(text.replace(BOM, ''), { type: 'string', raw: true, FS }) : XLSX.read(bytes, { type: 'array', cellNF: true, sheetStubs: true });
      let sheet = null;
      let grid = null;
      let [rows, columns] = [0, 0];

      host.innerHTML = `<div class="item-sheet-tools">
        ${book.SheetNames.length > 1 ? `<select class="project-input" aria-label="Feuille">${book.SheetNames.map((name) => `<option>${escapeHtml(name)}</option>`).join('')}</select>` : ''}
        ${linkButton('row', 'Ajouter une ligne')}${linkButton('column', 'Ajouter une colonne')}</div><div class="doc-editor-tabulator-wrap"></div>
        ${isCsv ? '' : '<p class="task-sheet-empty">Couleurs, polices et graphiques du fichier ne sont pas gardés à l’enregistrement. Après une modification, les formules se recalculent à l’ouverture dans Excel.</p>'}`;

      const toColumn = (index) => ({ title: XLSX.utils.encode_col(index), field: `c${index}`, editor: 'input', headerSort: false, minWidth: 90 });
      function show(name) {
        grid?.destroy();
        sheet = book.Sheets[name];
        const { e: end } = XLSX.utils.decode_range(sheet['!ref'] || 'A1');
        rows = Math.max(20, end.r + 1);
        columns = Math.max(8, end.c + 1);
        const data = Array.from({ length: rows }, (_, r) => Object.fromEntries([['row', r + 1], ...Array.from({ length: columns }, (__, c) => [`c${c}`, showCell(sheet[XLSX.utils.encode_cell({ r, c })])])]));
        const number = { title: '#', field: 'row', width: 54, hozAlign: 'center', headerSort: false, cssClass: 'doc-sheet-row-number' };
        grid = createGrid(host.querySelector('.doc-editor-tabulator-wrap'), [number, ...Array.from({ length: columns }, (_, index) => toColumn(index))], data, (cell) => {
          writeCell(cell.getData().row - 1, Number(cell.getField().slice(1)), String(cell.getValue() ?? ''));
          onChange();
        });
      }
      /** Seule la cellule modifiée est réécrite : les formules et les autres feuilles restent intactes. */
      function writeCell(r, c, value) {
        const ref = XLSX.utils.encode_cell({ r, c });
        const before = sheet[ref];
        const content = isCsv ? value : parseCell(value, before);
        XLSX.utils.sheet_add_aoa(sheet, [[content]], { origin: { r, c } });
        if (value === '') delete sheet[ref];
        else if (typeof content === 'number' && before?.z) sheet[ref].z = before.z;
        forgetResults();
      }
      /** Les résultats gardés des formules ne valent plus : ils s'effacent, dans toutes les feuilles. */
      function forgetResults() {
        Object.values(book.Sheets).forEach((other) => Object.entries(other).forEach(([ref, cell]) => {
          if (!cell.f || cell.t === 'z') return;
          other[ref] = { t: 'z', f: cell.f, z: cell.z };
          if (other !== sheet) return;
          const { r, c } = XLSX.utils.decode_cell(ref);
          grid.getRows()[r].update({ [`c${c}`]: showCell(other[ref]) });
        }));
      }
      host.querySelector('select')?.addEventListener('change', ({ target }) => show(target.value));
      bindActions(host, (action) => {
        if (action === 'column') {
          void grid.addColumn(toColumn(columns));
          columns += 1;
        } else {
          rows += 1;
          void grid.addRow({ row: rows });
        }
      });
      show(book.SheetNames[0]);
      return {
        read() {
          if (isCsv) return toContent(opts.encodeText((text.startsWith(BOM) ? BOM : '') + XLSX.utils.sheet_to_csv(sheet, { FS, RS: text.includes('\r\n') ? '\r\n' : '\n' }), doc.type || 'text/csv;charset=utf-8'));
          const written = XLSX.write(book, { bookType: 'xlsx', type: 'array' });
          return toContent(opts.encodeBytes(new Uint8Array(written), doc.type || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'));
        },
        close: () => grid.destroy()
      };
    }

    function openWord(host, onChange) {
      host.innerHTML = `<p>Modifiez ce document dans Word, puis choisissez ici sa nouvelle version.</p>
        <label class="home-link task-sheet-file">Choisir le nouveau fichier<input type="file" class="sr-only" accept=".doc,.docx,.odt,.rtf"></label><p class="task-sheet-empty" role="status">Aucun fichier choisi</p>`;
      const field = host.querySelector('input');
      field.addEventListener('change', (event) => {
        event.stopPropagation();
        host.lastElementChild.textContent = field.files[0]?.name || 'Aucun fichier choisi';
        if (field.files[0]) onChange();
      });
      field.focus();
      return {
        read() {
          const [file] = field.files;
          return file && { file, name: file.name, type: file.type || 'application/octet-stream', size: file.size };
        },
        close() {}
      };
    }

    /**
     * Affiche l'éditeur dans `host` ; `onChange` signale chaque changement. Renvoie une promesse de `{ read(), close() }`, rejetée si le fichier est illisible.
     * `read()` rend `{ dataUrl, size }`, ou le fichier choisi `{ file, name, type, size }`.
     */
    async function open(host, doc, onChange) {
      const mode = opts.getMode(doc);
      if (mode === 'word-replace') return openWord(host, onChange);
      const bytes = opts.readBytes(doc.data);
      if (!bytes.length && doc.size) throw new Error('Contenu introuvable');
      if (mode === 'spreadsheet-xlsx') {
        await Promise.all([global.loadLibrary('excel'), global.loadLibrary('grid')]);
        return openSheet(host, doc, bytes, onChange);
      }
      const source = decode(bytes);
      if (mode !== 'spreadsheet-css' || !fitsCssTable(source)) return openText(host, doc, source, onChange);
      await global.loadLibrary('grid');
      return openCss(host, doc, source, onChange);
    }

    return { open };
  }

  global.TaskMDADocEditor = { createModule, decode: (bytes) => decode(bytes).replace(BOM, '') };
}(window));
