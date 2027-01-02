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
  const pass = crypto.randomUUID(); // tiré au hasard à chaque ouverture : un contenu piégé ne peut pas le connaître

  /** Charge un script du dossier de l'application. */
  global.loadScript = (path) => new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = path;
    script.nonce = pass;
    script.onload = resolve;
    script.onerror = () => {
      script.remove();
      reject(new Error(`Composant introuvable : ${path}`));
    };
    document.head.append(script);
  });

  /**
   * Pour une page ouverte sans serveur, `script-src 'self'` admet tout fichier du poste ou du réseau. Une fois les scripts de la page lancés,
   * cette seconde règle s'ajoute à la première : seul `loadScript` peut encore en charger, y compris dans un cadre.
   */
  global.closeScripts = () => {
    const rule = Object.assign(document.createElement('meta'), { httpEquiv: 'Content-Security-Policy', content: `script-src 'nonce-${pass}'; worker-src 'self' blob:` });
    document.head.append(rule);
    rule.remove(); // la règle reste, le jeton n'est plus lisible dans la page
  };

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
