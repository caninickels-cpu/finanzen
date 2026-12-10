// Kopiert die Texterkennung (tesseract.js) nach public/ocr, damit sie ohne fremdes CDN von der eigenen Seite lädt.
import { cpSync, mkdirSync } from 'node:fs';
const ziel = 'public/ocr';
mkdirSync(ziel, { recursive: true });
cpSync('node_modules/tesseract.js/dist/worker.min.js', `${ziel}/worker.min.js`);
for (const v of ['', '-simd', '-relaxedsimd']) cpSync(`node_modules/tesseract.js-core/tesseract-core${v}-lstm.wasm.js`, `${ziel}/tesseract-core${v}-lstm.wasm.js`);
cpSync('node_modules/@tesseract.js-data/deu/4.0.0_best_int/deu.traineddata.gz', `${ziel}/deu.traineddata.gz`);
console.log('Texterkennung nach public/ocr kopiert');
