/**
 * Bibliothèques volumineuses de `vendor/`, chargées au premier besoin : l'application s'ouvre sans les attendre.
 * `window.loadLibrary(nom)` se résout quand la bibliothèque est utilisable ; après un échec, l'appel suivant réessaie.
 */
(function (global) {
  'use strict';

  const FILES = {
    excel: ['xlsx.full.min.js'],
    word: ['mammoth.browser.min.js'],
    docxPreview: ['jszip.min.js', 'docx-preview.min.js'],
    zip: ['jszip.min.js'],
    pptx: ['pptxjs.umd.js'],
    pdf: ['pdf.min.js', 'pdf2md.min.js'],
    mail: ['postal-mime.min.js'],
    pdfExport: ['html2pdf.bundle.min.js'],
    grid: ['tabulator.min.js']
  };
  const loading = new Map();

  /** Charge un script du dossier de l'application. */
  global.loadScript = (path) => new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = path;
    script.onload = resolve;
    script.onerror = () => {
      script.remove();
      reject(new Error(`Composant introuvable : ${path}`));
    };
    document.head.append(script);
  });

  global.loadLibrary = (name) => {
    if (!loading.has(name)) {
      // L'un après l'autre : chaque fichier peut dépendre du précédent.
      loading.set(name, FILES[name].reduce((previous, file) => previous.then(() => global.loadScript(`vendor/${file}`)), Promise.resolve()).catch((error) => {
        loading.delete(name);
        throw error;
      }));
    }
    return loading.get(name);
  };
}(window));
