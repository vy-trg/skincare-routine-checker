// Self-hosted OCR files for "Scan a Label" (tesseract.js, its WebAssembly core and the English data), served from
// node_modules. Nothing is committed and nothing comes from a CDN. Only the files listed here are served, never
// node_modules itself. The browser loads them only when the person presses Scan a Label.
const path = require('node:path');

const dir = (name, ...more) => path.join(path.dirname(require.resolve(`${name}/package.json`)), ...more);
const tesseract = (file) => dir('tesseract.js', 'dist', file);
const core = (file) => dir('tesseract.js-core', file);

// English data: the "best_int" model of @tesseract.js-data/eng (the smallest it ships; it has no "fast" folder).
const LANG_FILE = dir('@tesseract.js-data/eng', '4.0.0_best_int', 'eng.traineddata.gz');

// URL -> file on disk. The core files are the LSTM builds (the data is LSTM-only); tesseract.js picks the one the
// browser can run (plain, SIMD, relaxed SIMD).
const VENDOR_FILES = {
  '/vendor/tesseract/tesseract.min.js': tesseract('tesseract.min.js'),
  '/vendor/tesseract/worker.min.js': tesseract('worker.min.js'),
  '/vendor/tesseract/core/tesseract-core-lstm.wasm.js': core('tesseract-core-lstm.wasm.js'),
  '/vendor/tesseract/core/tesseract-core-simd-lstm.wasm.js': core('tesseract-core-simd-lstm.wasm.js'),
  '/vendor/tesseract/core/tesseract-core-relaxedsimd-lstm.wasm.js': core('tesseract-core-relaxedsimd-lstm.wasm.js'),
  '/vendor/tesseract/lang/eng.traineddata.gz': LANG_FILE,
};

// An Express handler: serves a listed file (7 days of caching: the files change only when package-lock.json does).
function vendorHandler(req, res, next) {
  const file = Object.prototype.hasOwnProperty.call(VENDOR_FILES, req.path) ? VENDOR_FILES[req.path] : null;
  if (!file || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
  res.set('Cache-Control', 'public, max-age=604800');
  res.sendFile(file, { dotfiles: 'deny' });
}

module.exports = { VENDOR_FILES, vendorHandler };
