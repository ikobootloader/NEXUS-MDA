/**
 * Tableaux dans les éditeurs de texte : collés depuis Excel, Word ou un message, ou insérés vides, puis modifiés sur place.
 * Pour Quill, un tableau est un seul bloc ; chacune de ses cellules se modifie comme un petit texte. Les cellules fusionnées
 * sont gardées ; couleurs, polices et largeurs ne le sont pas, comme dans le reste du texte.
 */
(function (global) {
  'use strict';

  const { Quill } = global;
  const BlockEmbed = Quill.imports['blots/block/embed'];
  const Delta = Quill.imports.delta;

  class Table extends BlockEmbed {
    static create(html) {
      const node = super.create();
      node.contentEditable = 'false';
      node.innerHTML = html;
      node.querySelectorAll('td, th').forEach((cell) => { cell.contentEditable = 'true'; });
      return node;
    }

    /** Rien pour un tableau collé : `readTable` décide de ce qu'il devient. */
    static value(node) {
      return node.contentEditable !== 'false' ? null : node.innerHTML.replace(/ contenteditable="true"/g, '');
    }
  }
  Table.blotName = 'table';
  Table.tagName = 'TABLE';
  Quill.register(Table);

  // --- Lignes et colonnes ---------------------------------------------------------------------------------------------

  /** Cellule présente à chaque place : `grille[ligne][colonne]`. Une cellule fusionnée y figure plusieurs fois. */
  function gridOf(table) {
    const rows = [...table.rows];
    const grid = rows.map(() => []);
    rows.forEach((row, y) => {
      let x = 0;
      [...row.cells].forEach((cell) => {
        while (grid[y][x]) x += 1;
        grid.slice(y, y + cell.rowSpan).forEach((line) => {
          for (let i = 0; i < cell.colSpan; i += 1) line[x + i] = cell;
        });
        x += cell.colSpan;
      });
    });
    return grid;
  }

  function createCell(name) {
    const cell = document.createElement(name);
    cell.contentEditable = 'true';
    return cell;
  }

  /** Première cellule écrite dans la ligne `y`, à partir de la colonne `x`. */
  const nextCell = (table, grid, y, x) => grid[y].slice(x).find((cell) => cell?.parentNode === table.rows[y]) || null;

  function insertRow(table, y) {
    const grid = gridOf(table);
    const row = document.createElement('tr');
    Array.from({ length: Math.max(...grid.map((line) => line.length)) }, (_, x) => {
      const above = grid[y - 1]?.[x];
      if (!above || above !== grid[y]?.[x]) row.append(createCell('td'));
      else if (above !== grid[y][x - 1]) above.rowSpan += 1; // fusion traversée : elle s'agrandit
    });
    table.tBodies[0].insertBefore(row, table.rows[y] || null);
  }

  function insertColumn(table, x) {
    const grid = gridOf(table);
    grid.forEach((line, y) => {
      const [left, right] = [line[x - 1], line[x]];
      if (!left || left !== right) table.rows[y].insertBefore(createCell((left || right)?.nodeName || 'td'), nextCell(table, grid, y, x));
      else if (grid[y - 1]?.[x] !== left) left.colSpan += 1;
    });
  }

  function deleteRow(table, y) {
    const grid = gridOf(table);
    new Set(grid[y]).forEach((cell) => {
      if (!cell || cell.rowSpan < 2) return;
      cell.rowSpan -= 1;
      if (cell.parentNode === table.rows[y] && grid[y + 1]) table.rows[y + 1].insertBefore(cell, nextCell(table, grid, y + 1, grid[y].indexOf(cell)));
    });
    table.rows[y].remove();
  }

  function deleteColumn(table, x) {
    new Set(gridOf(table).map((line) => line[x])).forEach((cell) => {
      if (cell?.colSpan > 1) cell.colSpan -= 1;
      else cell?.remove();
    });
  }

  // --- Collage --------------------------------------------------------------------------------------------------------

  const MARKS = [
    ['strong', 'fontWeight', (value) => value === 'bold' || Number(value) >= 600], ['em', 'fontStyle', (value) => value === 'italic'],
    ['u', 'textDecoration', (value) => value.includes('underline')], ['s', 'textDecoration', (value) => value.includes('line-through')]
  ];

  /** Excel et Word écrivent le gras en style : il devient une balise, que NEXUS garde. Les retours à la ligne du code collé sont retirés. */
  function markText(node, marks = []) {
    const own = MARKS.filter((mark) => (node.style?.[mark[1]] ? mark[2](node.style[mark[1]]) : marks.includes(mark)));
    [...node.childNodes].forEach((child) => {
      if (child.nodeType !== Node.TEXT_NODE) {
        markText(child, own);
        return;
      }
      child.data = child.data.replace(/[ \t\r\n]+/g, ' ');
      if (!child.data.trim()) return;
      own.filter(([tag]) => !child.parentElement.closest(tag)).forEach(([tag]) => {
        const mark = document.createElement(tag);
        child.replaceWith(mark);
        mark.append(child);
      });
    });
  }

  function readCell(cell) {
    const tag = cell.nodeName === 'TH' || cell.closest('thead') ? 'th' : 'td';
    markText(cell);
    if (tag === 'th') cell.querySelectorAll('strong, b').forEach((node) => node.replaceWith(...node.childNodes));
    cell.querySelectorAll('span, font').forEach((node) => node.replaceWith(...node.childNodes));
    const [only] = cell.children;
    if (cell.childElementCount === 1 && ['P', 'DIV'].includes(only.nodeName) && only.textContent.trim() === cell.textContent.trim()) only.replaceWith(...only.childNodes);
    const spans = ['colspan', 'rowspan'].filter((name) => cell.getAttribute(name) > 1).map((name) => ` ${name}="${cell.getAttribute(name)}"`).join('');
    return `<${tag}${spans}>${cell.textContent.trim() || cell.querySelector('img') ? cell.innerHTML.trim() : ''}</${tag}>`;
  }

  /** Un tableau qui en contient d'autres, ou d'une seule cellule, ne sert qu'à la mise en page d'un message : seul son contenu est repris. */
  function readTable(node, delta) {
    if (node.querySelector('table') || node.querySelectorAll('td, th').length < 2) return delta;
    const table = node.cloneNode(true);
    [...table.rows].filter((row) => row.style.display === 'none').forEach((row) => deleteRow(table, row.rowIndex));
    const rows = [...table.rows].map((row) => `<tr>${[...row.cells].map(readCell).join('')}</tr>`).join('');
    const html = sanitizeProjectDescriptionHtml(`<table><tbody>${rows}</tbody></table>`).replace(/^<table>|<\/table>$/g, '');
    const title = table.caption?.textContent.trim();
    return new Delta().insert(title ? `${title}\n` : '').insert({ table: html });
  }

  // --- Saisie ---------------------------------------------------------------------------------------------------------

  const cellOf = (node) => node?.closest?.('.ql-editor :is(td, th)');
  function activeCell(quill) {
    const cell = cellOf(document.activeElement);
    return cell && quill.root.contains(cell) ? cell : null;
  }

  /** Curseur dans la cellule, après `offset` caractères ; à la fin sans précision. */
  function focusCell(cell, offset = Infinity) {
    cell.focus();
    const texts = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    let rest = offset;
    while (texts.nextNode() && rest > texts.currentNode.length) rest -= texts.currentNode.length;
    const range = document.createRange();
    range.selectNodeContents(cell);
    if (offset <= cell.textContent.length && texts.currentNode !== cell) range.setEnd(texts.currentNode, rest);
    range.collapse(false);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    cell.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  /** Retient la cellule en cours de saisie ; la fonction renvoyée y remet le curseur, même si le tableau a été redessiné. */
  function rememberCell(quill) {
    const cell = activeCell(quill);
    if (!cell) return () => false;
    const listTables = () => [...quill.root.querySelectorAll('table')];
    const [table, row, column] = [listTables().indexOf(cell.closest('table')), cell.parentNode.rowIndex, cell.cellIndex];
    const { focusNode, focusOffset } = getSelection();
    const before = document.createRange();
    before.selectNodeContents(cell);
    if (cell.contains(focusNode)) before.setEnd(focusNode, focusOffset);
    const offset = before.toString().length;
    return () => {
      const found = listTables()[table]?.rows[row]?.cells[column];
      if (found) focusCell(found, offset);
      return Boolean(found);
    };
  }

  /** Place le curseur sur la ligne qui précède ou qui suit le tableau ; il en crée une s'il n'y en a pas. */
  function leaveTable(quill, table, isUp) {
    const blot = Quill.find(table);
    const index = quill.getIndex(blot);
    const beside = isUp ? blot.prev : blot.next;
    const needsLine = !beside || beside instanceof Table;
    if (needsLine) quill.insertText(isUp ? index : index + 1, '\n', 'user');
    quill.setSelection(isUp ? index - (needsLine ? 0 : 1) : index + 1, 0, 'user');
  }

  /** Haut ou Bas : cellule voisine dans la colonne quand le curseur est déjà sur la première ou la dernière ligne de la sienne. */
  function moveVertically(quill, cell, isUp) {
    const caret = getSelection().getRangeAt(0).getBoundingClientRect();
    const box = cell.getBoundingClientRect();
    if (caret.height && (isUp ? caret.top - box.top : box.bottom - caret.bottom) > caret.height) return false;
    const table = cell.closest('table');
    const grid = gridOf(table);
    const y = isUp ? cell.parentNode.rowIndex - 1 : cell.parentNode.rowIndex + cell.rowSpan;
    const next = grid[y]?.[grid[cell.parentNode.rowIndex].indexOf(cell)];
    if (next) focusCell(next);
    else leaveTable(quill, table, isUp);
    return true;
  }

  /** Tab : cellule suivante ; depuis la dernière, une ligne de plus, comme dans Word. */
  function moveToNext(cell, step) {
    const table = cell.closest('table');
    const place = [...table.querySelectorAll('td, th')].indexOf(cell) + step;
    if (place < 0) return;
    if (!table.querySelectorAll('td, th')[place]) insertRow(table, table.rows.length);
    focusCell(table.querySelectorAll('td, th')[place]);
  }

  function onKeydown(quill, event) {
    const { key, shiftKey } = event;
    const cell = cellOf(event.target);
    const letter = (event.ctrlKey || event.metaKey) && key.toLowerCase();
    let isDone = true;
    if (!cell) {
      // Effacer la ligne voisine n'efface pas tout le tableau : le curseur y entre.
      const range = ['Backspace', 'Delete'].includes(key) && quill.getSelection();
      if (!range || range.length) return;
      const [line, offset] = quill.getLine(range.index);
      const beside = key === 'Backspace' ? !offset && line?.prev : offset === line?.length() - 1 && line.next;
      if (!(beside instanceof Table)) return;
      const cells = beside.domNode.querySelectorAll('td, th');
      focusCell(cells[key === 'Backspace' ? cells.length - 1 : 0]);
    } else if (key === 'Tab') moveToNext(cell, shiftKey ? -1 : 1);
    else if (key === 'Enter' && !document.getSelection().anchorNode.parentElement.closest('li')) document.execCommand('insertLineBreak');
    else if ((key === 'ArrowUp' || key === 'ArrowDown') && !shiftKey) isDone = moveVertically(quill, cell, key === 'ArrowUp');
    else if (letter === 'z' || letter === 'y') {
      const restore = rememberCell(quill);
      quill.history[letter === 'y' || shiftKey ? 'redo' : 'undo']();
      restore();
    } else isDone = false;
    if (isDone) event.preventDefault();
  }

  /** Dans une cellule : le texte et sa mise en forme simple. D'un tableau, seul le texte est repris. */
  function onPaste(event) {
    const { types } = event.clipboardData;
    if (!cellOf(event.target)) return;
    event.stopPropagation(); // Quill collerait à côté du tableau
    if (!types.some((type) => type.startsWith('text/'))) return; // image : le navigateur la colle
    event.preventDefault();
    const html = event.clipboardData.getData('text/html');
    if (html && !/<table/i.test(html)) {
      const content = global.TaskMDACoreUtils.parseHtmlInert(html);
      content.querySelectorAll('style, script, title').forEach((node) => node.remove()); // feuille de style de Word
      document.execCommand('insertHTML', false, sanitizeProjectDescriptionHtml(content.innerHTML));
    }
    else document.execCommand('insertText', false, event.clipboardData.getData('text').trim());
  }

  // --- Barre d'outils -------------------------------------------------------------------------------------------------

  // Boutons de l'éditeur qui valent aussi dans une cellule ; les autres sont grisés.
  const COMMANDS = {
    'ql-bold': 'bold', 'ql-italic': 'italic', 'ql-underline': 'underline', 'ql-clean': 'removeFormat',
    'ql-list': ({ value }) => (value === 'ordered' ? 'insertOrderedList' : 'insertUnorderedList')
  };

  const isHeadRow = (row) => [...row.cells].every(({ nodeName }) => nodeName === 'TH');
  function toggleHeadRow({ rows: [row] }) {
    const name = isHeadRow(row) ? 'td' : 'th';
    [...row.cells].forEach((cell) => {
      const next = createCell(name);
      Object.assign(next, { colSpan: cell.colSpan, rowSpan: cell.rowSpan });
      next.append(...cell.childNodes);
      cell.replaceWith(next);
    });
  }

  const ACTIONS = [
    ['add_row_above', 'Ligne au-dessus', (table, y) => insertRow(table, y)],
    ['add_row_below', 'Ligne au-dessous', (table, y, x, cell) => insertRow(table, y + cell.rowSpan)],
    ['add_column_left', 'Colonne à gauche', (table, y, x) => insertColumn(table, x)],
    ['add_column_right', 'Colonne à droite', (table, y, x, cell) => insertColumn(table, x + cell.colSpan)],
    ['table_rows', 'Première ligne en titre', toggleHeadRow],
    ['delete', 'Supprimer la ligne', (table, y) => deleteRow(table, y), true],
    ['delete', 'Supprimer la colonne', (table, y, x) => deleteColumn(table, x), true],
    ['delete', 'Supprimer le tableau', (table) => table.replaceChildren(), true]
  ];

  let menu = null;
  let menuQuill = null;

  function runAction(index) {
    const cell = activeCell(menuQuill);
    menu.hidePopover();
    if (!cell) return;
    const table = cell.closest('table');
    const y = cell.parentNode.rowIndex;
    const x = gridOf(table)[y].indexOf(cell);
    const restore = rememberCell(menuQuill);
    menuQuill.history.cutoff();
    ACTIONS[index][2](table, y, x, cell);
    if (!table.querySelector('td, th')) {
      const place = menuQuill.getIndex(Quill.find(table));
      menuQuill.deleteText(place, 1, 'user');
      menuQuill.setSelection(place, 0, 'user');
    } else if (cell.isConnected) focusCell(cell);
    else if (!restore()) focusCell([...table.querySelectorAll('td, th')].at(-1));
  }

  function openMenu(quill, button) {
    if (!menu) {
      menu = Object.assign(document.createElement('div'), { id: 'editor-table-menu', className: 'popup-menu', popover: 'auto' });
      menu.innerHTML = ACTIONS.map(([icon, label, , isDanger], index) => `<button type="button" data-table-action="${index}"${isDanger ? ' class="is-danger"' : ''}><span class="material-symbols-outlined" aria-hidden="true">${icon}</span>${label}</button>`).join('');
      menu.addEventListener('mousedown', (event) => event.preventDefault()); // le curseur reste dans la cellule
      menu.addEventListener('click', ({ target }) => {
        const action = target.closest('[data-table-action]');
        if (action) runAction(Number(action.dataset.tableAction));
      });
      document.body.append(menu);
    }
    menuQuill = quill;
    menu.showPopover();
    const { left, bottom } = button.getBoundingClientRect();
    menu.style.inset = `${Math.max(8, Math.min(innerHeight - menu.offsetHeight - 8, bottom + 6))}px auto auto ${Math.max(8, Math.min(innerWidth - menu.offsetWidth - 8, left))}px`;
  }

  async function insertTable(quill) {
    const { index } = quill.getSelection(true);
    const answer = await global.TaskMDAUI.ask({
      title: 'Insérer un tableau',
      text: 'Un tableau copié depuis Excel, Word ou un message se colle aussi directement dans le texte.',
      fields: [
        { name: 'columns', label: 'Colonnes', type: 'number', value: 3, required: true }, { name: 'rows', label: 'Lignes', type: 'number', value: 3, required: true },
        { name: 'hasHead', label: 'Première ligne en titre', type: 'checkbox', value: true }
      ],
      validate: ({ columns, rows }) => (columns >= 1 && columns <= 20 && rows >= 1 && rows <= 200 ? '' : 'De 1 à 20 colonnes, et de 1 à 200 lignes.'),
      confirmLabel: 'Insérer'
    });
    if (!answer) return;
    const line = (tag) => `<tr>${`<${tag}></${tag}>`.repeat(Math.floor(answer.columns))}</tr>`;
    const rows = Array.from({ length: Math.floor(answer.rows) }, (_, y) => line(answer.hasHead && !y ? 'th' : 'td'));
    quill.insertEmbed(index, 'table', `<tbody>${rows.join('')}</tbody>`, 'user');
    focusCell([...quill.root.querySelectorAll('table')].find((table) => quill.getIndex(Quill.find(table)) >= index).querySelector('td, th'));
  }

  function bind(quill, toolbar) {
    const { root } = quill;
    root.addEventListener('keydown', (event) => onKeydown(quill, event), true);
    root.addEventListener('paste', onPaste, true);
    root.addEventListener('focusin', ({ target }) => toolbar.classList.toggle('is-in-table', Boolean(cellOf(target))));
    root.addEventListener('focusout', () => toolbar.classList.remove('is-in-table'));
    // Les poignées de taille des images ne connaissent que celles du texte.
    root.addEventListener('click', (event) => { if (event.target.nodeName === 'IMG' && cellOf(event.target)) event.stopPropagation(); }, true);
    toolbar.addEventListener('mousedown', (event) => { if (activeCell(quill)) event.preventDefault(); }, true);
    toolbar.addEventListener('click', (event) => {
      const button = event.target.closest('button');
      if (!button || !activeCell(quill)) return;
      event.stopPropagation();
      if (button.matches('.ql-table')) openMenu(quill, button);
      const command = COMMANDS[[...button.classList].find((name) => name in COMMANDS)];
      if (command) document.execCommand(typeof command === 'string' ? command : command(button));
    }, true);
  }

  global.TaskMDAEditorTables = { bind, gridOf, insertTable, readTable, rememberCell };
}(window));
