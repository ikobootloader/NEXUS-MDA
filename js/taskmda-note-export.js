/** Exporter une ou plusieurs notes, ou une information du fil : page web, PDF, Word ou texte. Plusieurs notes sont réunies dans une archive ZIP. */
(function (global) {
  'use strict';

  const FORMATS = [['html', 'Page web'], ['pdf', 'PDF'], ['docx', 'Word'], ['txt', 'Texte']];
  const TYPES = {
    html: 'text/html;charset=utf-8',
    txt: 'text/plain;charset=utf-8',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  };
  const NOTE_LABELS = { file: 'note', title: 'Note', ask: 'Exporter la note', done: 'Note exportée', empty: 'Cette note est vide.' };
  const STYLE = `body{font-family:'Segoe UI',Arial,sans-serif;margin:0 auto;padding:24px;max-width:800px;color:#1e293b;background:#fff}
h1{margin:0 0 8px;font-size:24px}.meta{color:#64748b;font-size:12px;margin-bottom:12px}
.chip{display:inline-block;font-size:11px;border:1px solid #cbd5e1;border-radius:999px;padding:3px 8px;background:#f8fafc;color:#334155;margin:0 6px 4px 0}
.chip-theme{background:#ecfdf5;border-color:#a7f3d0;color:#047857}article{margin-top:20px;line-height:1.6}article img{max-width:100%;height:auto}
article p{margin:0 0 8px}article h1{font-size:21px}article h2{font-size:18px}article h3{font-size:16px}article ul{list-style:disc}article ol{list-style:decimal}
article ul,article ol{margin:0 0 8px;padding-left:24px}
article table{margin:0 0 8px;border-collapse:collapse}article :is(td,th){padding:5px 8px;border:1px solid #cbd5e1;text-align:left;vertical-align:top}article{print-color-adjust:exact}article th{background:#f1f5f9}article .ql-align-center{text-align:center}article .ql-align-right{text-align:right}article .ql-align-justify{text-align:justify}article .ql-size-small{font-size:.85em}article .ql-size-large{font-size:1.35em}article .ql-size-huge{font-size:1.75em}article :is(td,th) p{margin:0}@media print{body{padding:0}}`;

  /**
   * - `readHtml(note)` : contenu mis en forme et sûr ; `getAuthorName(note)` ;
   * - `labels` : mots employés quand il ne s'agit pas d'une note ;
   * - `toFileName(title)`, `getDateTag()`, `download(contenu, nom, type)`, `print(html)`, `buildZip(fichiers)` et `buildDocx(note, html)`.
   */
  function createModule({ escapeHtml, notify, readHtml, getAuthorName, toFileName, getDateTag, download, print, buildZip, buildDocx, labels = NOTE_LABELS }) {
    const readTime = (note) => Number(note.updatedAt || note.createdAt || Date.now());

    function describe(note) {
      return {
        title: note.title || labels.title,
        author: getAuthorName(note),
        dateFormatted: new Date(readTime(note)).toLocaleString('fr-FR'),
        theme: note.theme || '',
        tags: note.tags || []
      };
    }

    function renderBody(note) {
      const { title, dateFormatted, theme, tags } = describe(note);
      const chips = `${theme ? `<span class="chip chip-theme">${escapeHtml(theme)}</span>` : ''}${tags.map((tag) => `<span class="chip">#${escapeHtml(tag)}</span>`).join('')}`;
      return `<h1>${escapeHtml(title)}</h1><p class="meta">${escapeHtml(dateFormatted)}</p>${chips ? `<div>${chips}</div>` : ''}<article>${readHtml(note) || `<p>${labels.empty}</p>`}</article>`;
    }

    const renderPage = (note) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${escapeHtml(note.title || labels.title)}</title><style>${STYLE}</style></head><body>${renderBody(note)}</body></html>`;

    function renderText(note) {
      const { title, author, dateFormatted, theme, tags } = describe(note);
      return `${title}\nAuteur : ${author}\nMise à jour : ${dateFormatted}\n${theme ? `Thématique : ${theme}\n` : ''}${tags.length ? `Étiquettes : ${tags.join(', ')}\n` : ''}\n${global.TaskMDACoreUtils.htmlToText(readHtml(note))}\n`;
    }

    async function buildPdf(note) {
      const page = document.createElement('div');
      page.innerHTML = `<style>${STYLE.replace('body{', '.note-page{')}</style><div class="note-page">${renderBody(note)}</div>`;
      await global.loadLibrary('pdfExport');
      const blob = await global.html2pdf().set({
        margin: [10, 10, 10, 10],
        pagebreak: { mode: ['css', 'legacy'], avoid: ['h1', 'h2', 'h3', 'p', 'li', 'tr', 'img'] },
        image: { type: 'jpeg', quality: 0.92 },
        html2canvas: { scale: 1.5, useCORS: true, logging: false },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
      }).from(page).outputPdf('blob');
      return new Uint8Array(await blob.arrayBuffer());
    }

    const BUILDERS = { html: renderPage, txt: renderText, pdf: buildPdf, docx: (note) => buildDocx(describe(note), readHtml(note)) };

    /** Une seule note en PDF passe par l'impression : le texte y reste net et sélectionnable. */
    function printNote(note) {
      print(renderPage(note));
      notify('Dans la fenêtre d’impression, choisissez « Enregistrer en PDF »');
    }

    async function exportOne(note, format) {
      if (format === 'pdf') {
        printNote(note);
        return;
      }
      download(await BUILDERS[format](note), `${labels.file}_${toFileName(note.title || labels.title)}_${getDateTag()}.${format}`, TYPES[format]);
      notify(labels.done);
    }

    async function exportMany(notes, format) {
      notify('Préparation des notes');
      const files = [];
      for (const [index, note] of notes.entries()) {
        const data = await BUILDERS[format](note);
        files.push({ name: `${String(index + 1).padStart(2, '0')}_${toFileName(note.title || 'Note')}.${format}`, data, mtime: readTime(note) });
      }
      download(buildZip(files), `notes_${format}_${getDateTag()}.zip`, 'application/zip');
      notify(`${notes.length} notes exportées`);
    }

    /** Demande le format, puis exporte. */
    async function open(notes) {
      const answer = await global.TaskMDAUI.ask({
        title: notes.length > 1 ? `Exporter ${notes.length} notes` : labels.ask,
        confirmLabel: 'Exporter',
        fields: [{ name: 'format', label: 'Format', type: 'select', value: 'html', options: FORMATS.map(([value, label]) => ({ value, label })) }]
      });
      if (!answer) return;
      const { format } = answer;
      try {
        await (notes.length > 1 ? exportMany(notes, format) : exportOne(notes[0], format));
      } catch (error) {
        console.error('[Notes] export impossible', error);
        notify('Export impossible');
      }
    }

    return { open };
  }

  global.TaskMDANoteExport = { createModule };
}(window));
