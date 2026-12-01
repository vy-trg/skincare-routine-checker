// Scan a Label: reads the ingredient list from a photo, in the browser. The photo is never sent anywhere. The OCR
// files (tesseract.js, its WebAssembly core, the English data) are served from /vendor/tesseract/ and are only
// fetched when the person presses the button. The text goes into the box for the person to check; nothing is analysed
// automatically. Without JavaScript or WebAssembly the whole block stays hidden.
(function () {
  var T = window.ScanText;
  var block = document.getElementById('scan');
  var button = document.getElementById('scan-button');
  var file = document.getElementById('scan-file');
  var status = document.getElementById('scan-status');
  var bar = document.getElementById('scan-progress');
  var box = document.getElementById('ingredients');
  if (!T || !block || !button || !file || !status || !bar || !box) return;
  if (typeof WebAssembly !== 'object' || !window.Worker) return;
  block.hidden = false;

  var BASE = '/vendor/tesseract/';
  var MAX_EDGE = 2000; // longest side sent to the OCR: big enough for small print, small enough to be quick
  var busy = false;

  function say(text) { status.textContent = text; }

  function loadLibrary() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = BASE + 'tesseract.min.js';
      script.onload = function () { resolve(window.Tesseract); };
      script.onerror = function () { reject(new Error('library')); };
      document.head.appendChild(script);
    });
  }

  // The photo drawn onto a canvas no bigger than MAX_EDGE, upright (phone photos carry a rotation flag).
  function toCanvas(blob) {
    var open = window.createImageBitmap
      ? window.createImageBitmap(blob, { imageOrientation: 'from-image' })
      : new Promise(function (resolve, reject) {
          var img = new Image();
          img.onload = function () { resolve(img); };
          img.onerror = function () { reject(new Error('image')); };
          img.src = URL.createObjectURL(blob);
        });
    return open.then(function (image) {
      var w = image.width;
      var h = image.height;
      var scale = Math.min(1, MAX_EDGE / Math.max(w, h));
      var canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      if (image.close) image.close();
      return canvas;
    });
  }

  function progress(message) {
    say(T.progressText(message));
    var pct = T.progressPercent(message);
    if (pct === null) bar.removeAttribute('value');
    else bar.value = pct;
  }

  async function scan(photo) {
    var started = performance.now();
    var worker = null;
    busy = true;
    button.setAttribute('aria-disabled', 'true');
    bar.hidden = false;
    bar.removeAttribute('value');
    say('Loading the reader (first time only)…');
    try {
      var canvas = await toCanvas(photo);
      var Tesseract = await loadLibrary();
      worker = await Tesseract.createWorker('eng', 1, {
        workerPath: BASE + 'worker.min.js',
        corePath: BASE + 'core',
        langPath: BASE + 'lang',
        gzip: true,
        logger: progress,
      });
      // One block of text: the default layout analysis loses the list when the photo has a background around the label.
      await worker.setParameters({ tessedit_pageseg_mode: '6' });
      var result = await worker.recognize(canvas);
      var text = T.fixOcrArtifacts(T.cleanOcrText(result && result.data && result.data.text));
      if (text === '') {
        say('No text found. Try a sharper, well-lit photo of the ingredient list, or paste the text.');
        return;
      }
      if (box.value.trim() !== '' && !window.confirm('Replace the text in the box with the scanned text?')) {
        say('Kept what was already in the box.');
        return;
      }
      box.value = text;
      box.dispatchEvent(new Event('input', { bubbles: true }));
      var seconds = Math.round((performance.now() - started) / 100) / 10;
      status.dataset.seconds = String(seconds);
      say('Scanned in ' + seconds + ' seconds. Check the text against the label and fix any mistakes, then press Analyse Ingredients.');
      box.focus();
      box.setSelectionRange(0, 0); // caret and view at the start, so the person reads the list from the top
      box.scrollTop = 0;
    } catch (err) {
      say('Could not read the photo. Try again, or paste the text.');
    } finally {
      if (worker) { try { await worker.terminate(); } catch (e) { /* nothing to free */ } }
      bar.hidden = true;
      button.removeAttribute('aria-disabled');
      busy = false;
      file.value = '';
    }
  }

  button.addEventListener('click', function () {
    if (!busy) file.click();
  });
  file.addEventListener('change', function () {
    if (file.files && file.files[0] && !busy) scan(file.files[0]);
  });
})();
