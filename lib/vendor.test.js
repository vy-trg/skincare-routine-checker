// The OCR files for Scan a Label: served from node_modules by name only, before the session, never from a CDN.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const ejs = require('ejs');
const { VENDOR_FILES, vendorHandler } = require('./vendor');

const root = path.join(__dirname, '..');

test('vendor: every listed file exists, and only OCR files are listed (no package.json, no node_modules folder)', () => {
  for (const [url, file] of Object.entries(VENDOR_FILES)) {
    assert.ok(fs.existsSync(file), `${url} -> ${file} is missing: run npm ci`);
    assert.match(url, /^\/vendor\/tesseract\/(tesseract\.min\.js|worker\.min\.js|core\/tesseract-core(-simd|-relaxedsimd)?-lstm\.wasm\.js|lang\/eng\.traineddata\.gz)$/);
  }
  assert.equal(Object.keys(VENDOR_FILES).length, 6);
});

test('vendor: serves a listed file with caching, passes everything else on (404 for a file that is not listed)', async () => {
  const app = express();
  app.use(vendorHandler);
  app.use((req, res) => res.status(404).send('next'));
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const worker = await fetch(`${base}/vendor/tesseract/worker.min.js`);
    assert.equal(worker.status, 200);
    await worker.arrayBuffer();
    assert.match(worker.headers.get('content-type'), /javascript/);
    assert.match(worker.headers.get('cache-control'), /max-age=604800/);
    const lang = await fetch(`${base}/vendor/tesseract/lang/eng.traineddata.gz`);
    assert.equal(lang.status, 200);
    const langBytes = await lang.arrayBuffer();
    assert.equal(langBytes.byteLength, fs.statSync(VENDOR_FILES['/vendor/tesseract/lang/eng.traineddata.gz']).size);
    for (const bad of ['/vendor/tesseract/package.json', '/vendor/tesseract/../../package.json', '/vendor/tesseract/core/tesseract-core.wasm', '/vendor/', '/node_modules/tesseract.js/package.json']) {
      const r = await fetch(`${base}${bad}`); await r.text(); assert.equal(r.status, 404, bad);
    }
    const posted = await fetch(`${base}/vendor/tesseract/worker.min.js`, { method: 'POST' }); await posted.text(); assert.equal(posted.status, 404, 'GET and HEAD only');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('app.js mounts the OCR files before the session and the CSRF check (no cookie, no database)', () => {
  const source = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.ok(source.indexOf('app.use(vendorHandler);') !== -1);
  assert.ok(source.indexOf('app.use(vendorHandler);') < source.indexOf('session({'));
  assert.ok(source.indexOf('app.use(vendorHandler);') < source.indexOf('app.use(csrf.protection);'));
});

test('Scan a Label: hidden in the markup (it needs JavaScript), a file input and a button, scripts loaded after home.js; the OCR library is NOT in the page', async () => {
  const actives = require('../data/actives.json');
  const html = await ejs.renderFile(path.join(root, 'views', 'home.ejs'), { title: 'T', actives: require('./known-actives').knownActivesList(actives), categoryLabel: require('../public/analyse-helpers').categoryLabel, typeOptions: [], paoChoices: [], currentUser: null, csrfToken: () => 't' });
  assert.match(html, /<div class="scan" id="scan" hidden>/);
  assert.match(html, /<input type="file" id="scan-file" accept="image\/\*" hidden>/);
  assert.match(html, /<button type="button" id="scan-button"[^>]*>Scan a Label<\/button>/);
  assert.match(html, /never sent anywhere/);
  assert.ok(html.indexOf('/home.js') < html.indexOf('/scan-text.js') && html.indexOf('/scan-text.js') < html.indexOf('/scan.js'));
  assert.doesNotMatch(html, /tesseract/i, 'the library is only fetched when the button is pressed');
  // The crop step: hidden until a photo is chosen; Use Whole Photo is a real button (keyboard users skip the drag with it).
  assert.match(html, /<div class="scan__crop" id="scan-crop" hidden>/);
  assert.match(html, /<canvas id="scan-crop-canvas"[^>]*role="img"[^>]*aria-label="[^"]*Use Whole Photo/);
  assert.match(html, /<button type="button" id="scan-crop-read"[^>]*disabled>Read This Part<\/button>/);
  assert.match(html, /<button type="button" id="scan-crop-all"[^>]*>Use Whole Photo<\/button>/);
});

test('scan.js: loads the library only when a photo is chosen, from /vendor/tesseract/, sends nothing anywhere, uses no CDN', () => {
  const js = fs.readFileSync(path.join(root, 'public', 'scan.js'), 'utf8');
  assert.match(js, /var BASE = '\/vendor\/tesseract\/'/);
  assert.doesNotMatch(js, /https?:\/\/|jsdelivr|unpkg|cdnjs/i);
  assert.doesNotMatch(js, /\bfetch\(|XMLHttpRequest|sendBeacon|FormData/, 'the photo and the text never leave the browser');
  assert.ok(js.lastIndexOf('await loadLibrary()') > js.indexOf('async function scan'), 'loaded inside scan(), not at start-up');
  assert.equal((js.match(/loadLibrary\(\)/g) || []).length, 2, 'one definition, one call');
  assert.match(js, /window\.confirm\('Replace the text in the box/, 'typed text is never replaced silently');
  assert.ok(js.indexOf('showCrop(await toCanvas(photo))') !== -1 && !/file\.addEventListener\('change'[^]*?scan\(/.test(js.slice(js.indexOf("file.addEventListener('change'"))), 'choosing a photo only opens the crop step; reading starts from its buttons');
  assert.match(js, /touch-action|pointerdown/, 'touch and mouse share pointer events');
  assert.match(js, /We found an Ingredients section and used only that part\./);
  assert.match(js, /Tip: crop the photo to the ingredient list for better results\./);
  assert.doesNotMatch(js, /toDataURL|toBlob|createObjectURL\(.*\)\s*;?\s*\/\/ upload/, 'the crop stays on a canvas');
  assert.doesNotMatch(js, /analyse-form|\.submit\(|analyse-button/, 'nothing is analysed automatically');
});
