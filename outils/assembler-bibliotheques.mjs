/**
 * Assemble en fichiers classiques des bibliothèques publiées en modules, que Chrome refuse d'ouvrir sans serveur, ou livrées
 * avec des dépendances périmées.
 * Ne sert qu'à une mise à jour, sur un poste relié à Internet : l'application n'a besoin ni de npm ni de ce script.
 *
 *   mkdir temporaire && cd temporaire
 *   npm init -y
 *   npm pkg set overrides.jspdf=4.2.1 overrides.dompurify=3.5.2 overrides.html2canvas=1.0.0
 *   npm install esbuild@0.25.0 pdfjs-dist@6.5.438 html2pdf.js@0.14.0 mammoth@1.13.1
 *   npm audit
 *   node <NEXUS>/outils/assembler-bibliotheques.mjs
 *
 * Écrit dans `vendor/` ; reporter ensuite les empreintes et les versions dans `tests/securite.test.js` et le README.
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const work = process.cwd();
const vendor = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'vendor');
const { build } = createRequire(path.join(work, 'package.json'))('esbuild');
const versionOf = (name) => JSON.parse(fs.readFileSync(path.join(work, 'node_modules', name, 'package.json'), 'utf8')).version;
const PDFJS = 'pdfjs-dist/legacy/build';

const ENTRIES = {
  // Le moteur est dans le même fichier : ni tâche de fond, ni WebAssembly, que la politique de sécurité de la page interdit.
  'pdf.min.js': {
    banner: `PDF.js ${versionOf('pdfjs-dist')} (Apache 2.0), moteur compris, avec les décodeurs OpenJPEG (BSD 2 clauses) et JBIG2 (BSD 3 clauses). Licences : LICENSE-pdfjs.txt`,
    code: `import '${PDFJS}/pdf.worker.mjs';
      import * as pdfjs from '${PDFJS}/pdf.mjs';
      globalThis.pdfjsLib = { ...pdfjs, getDocument: (source) => pdfjs.getDocument({ ...source, useWasm: false, useWorkerFetch: false }) };`
  },
  'html2pdf.bundle.min.js': {
    banner: `html2pdf.js ${versionOf('html2pdf.js')} (MIT), avec jsPDF ${versionOf('jspdf')} (MIT), html2canvas ${versionOf('html2canvas')} (MIT) et DOMPurify ${versionOf('dompurify')} (Apache 2.0 ou MPL 2.0), sans canvg`,
    code: "import html2pdf from 'html2pdf.js/src/index.js'; globalThis.html2pdf = html2pdf;"
  },
  'mammoth.browser.min.js': {
    banner: `Mammoth ${versionOf('mammoth')} (BSD 2 clauses), avec JSZip ${versionOf('jszip')} (MIT), underscore ${versionOf('underscore')} (MIT) et xmldom ${versionOf('@xmldom/xmldom')} (MIT)`,
    code: "import mammoth from 'mammoth'; globalThis.mammoth = mammoth;"
  }
};

/** Chaque remplacement doit trouver son texte : sinon, la bibliothèque a changé et ce script est à revoir. */
function replaceOnce(text, former, next) {
  if (text.split(former).length !== 2) throw new Error(`Texte attendu une fois : ${former}`);
  return text.replace(former, () => next);
}

const adapt = {
  name: 'nexus',
  setup({ onLoad, onResolve }) {
    onResolve({ filter: /^canvg$/ }, () => ({ path: 'canvg', namespace: 'vide' }));
    onLoad({ filter: /.*/, namespace: 'vide' }, () => ({ contents: 'export default {};' }));
    // Les décodeurs d'images étaient chargés à la demande, comme modules.
    onLoad({ filter: /legacy[\\/]build[\\/]pdf\.worker\.mjs$/ }, async ({ path: file }) => {
      const text = replaceOnce(await fs.promises.readFile(file, 'utf8'), `await import(
    /*webpackIgnore: true*/
    /*@vite-ignore*/
    \`\${WasmImage.#wasmUrl}\${this._noWasmFilename}\`)`, '{ default: NEXUS_DECODERS[this._noWasmFilename] }');
      return {
        loader: 'js',
        contents: `import nexusJbig2 from '../../wasm/jbig2_nowasm_fallback.js'; import nexusOpenjpeg from '../../wasm/openjpeg_nowasm_fallback.js';
const NEXUS_DECODERS = { 'jbig2_nowasm_fallback.js': nexusJbig2, 'openjpeg_nowasm_fallback.js': nexusOpenjpeg };\n${text}`
      };
    });
  }
};

for (const [name, { banner, code }] of Object.entries(ENTRIES)) {
  await build({
    stdin: { contents: code, resolveDir: work }, bundle: true, minify: true, format: 'iife', target: 'chrome110', legalComments: 'eof',
    define: { 'import.meta.url': '""' }, plugins: [adapt], banner: { js: `/*! ${banner}. Assemblé par outils/assembler-bibliotheques.mjs. */` },
    outfile: path.join(vendor, name), logLevel: 'warning'
  });
}
const licences = path.join(work, 'node_modules/pdfjs-dist');
fs.writeFileSync(path.join(vendor, 'LICENSE-pdfjs.txt'), [path.join(licences, 'LICENSE'), ...['LICENSE_PDFJS_OPENJPEG', 'LICENSE_OPENJPEG', 'LICENSE_PDFJS_JBIG2', 'LICENSE_JBIG2'].map((name) => path.join(licences, 'wasm', name))]
  .map((file) => `=== ${path.basename(file)} ===\n\n${fs.readFileSync(file, 'utf8').trim()}\n`).join('\n'));
