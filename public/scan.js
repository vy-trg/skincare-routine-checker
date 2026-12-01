// Scan a Label: reads the ingredient list from a photo, in the browser. The photo is never sent anywhere. The OCR
// files (tesseract.js, its WebAssembly core, the English data) are served from /vendor/tesseract/ and are only
// fetched when the person has chosen a photo and pressed Read This Part or Use Whole Photo. Before reading, the person
// can drag a box around the ingredient list (mouse or touch); the crop is made on a canvas. The text goes into the box
// for the person to check; nothing is analysed automatically. Without JavaScript or WebAssembly the block stays hidden.
(function () {
  var T = window.ScanText;
  var block = document.getElementById('scan');
  var button = document.getElementById('scan-button');
  var file = document.getElementById('scan-file');
  var status = document.getElementById('scan-status');
  var bar = document.getElementById('scan-progress');
  var box = document.getElementById('ingredients');
  var cropPanel = document.getElementById('scan-crop');
  var cropCanvas = document.getElementById('scan-crop-canvas');
  var cropRead = document.getElementById('scan-crop-read');
  var cropAll = document.getElementById('scan-crop-all');
  if (!T || !block || !button || !file || !status || !bar || !box || !cropPanel || !cropCanvas || !cropRead || !cropAll) return;
  if (typeof WebAssembly !== 'object' || !window.Worker) return;
  block.hidden = false;

  var BASE = '/vendor/tesseract/';
  var SOURCE_EDGE = 3000; // longest side kept from the photo, so a small crop still has enough pixels
  var OCR_EDGE = 2000; // longest side sent to the OCR: big enough for small print, small enough to be quick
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

  // A canvas no bigger than `edge` on its longest side (the same canvas when it already fits).
  function scaled(source, edge) {
    var scale = Math.min(1, edge / Math.max(source.width, source.height));
    if (scale === 1) return source;
    var canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  // The photo drawn onto a canvas, upright (phone photos carry a rotation flag).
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
      var canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.getContext('2d').drawImage(image, 0, 0);
      if (image.close) image.close();
      return scaled(canvas, SOURCE_EDGE);
    });
  }

  // ---- The crop step: the photo with a box the person drags ----
  var source = null; // the whole photo (canvas)
  var view = { w: 0, h: 0 }; // size of the preview in CSS pixels
  var a = null;
  var b = null;
  var dragging = false;
  var rect = null; // the chosen box in photo pixels, or null

  function draw() {
    var ctx = cropCanvas.getContext('2d');
    ctx.drawImage(source, 0, 0, view.w, view.h);
    if (!a || !b) return;
    var x = Math.min(a.x, b.x);
    var y = Math.min(a.y, b.y);
    var w = Math.abs(a.x - b.x);
    var h = Math.abs(a.y - b.y);
    ctx.fillStyle = 'rgba(21, 21, 21, 0.5)'; // dim everything, then draw the chosen part back at full brightness
    ctx.fillRect(0, 0, view.w, view.h);
    if (w > 0 && h > 0) {
      var fx = source.width / view.w;
      var fy = source.height / view.h;
      ctx.drawImage(source, x * fx, y * fy, w * fx, h * fy, x, y, w, h);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffffff';
      ctx.strokeRect(x, y, w, h);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#151515';
      ctx.strokeRect(x, y, w, h);
    }
  }

  function point(event) {
    var r = cropCanvas.getBoundingClientRect();
    return { x: ((event.clientX - r.left) * view.w) / r.width, y: ((event.clientY - r.top) * view.h) / r.height };
  }

  function showCrop(photo) {
    source = photo;
    a = null;
    b = null;
    rect = null;
    cropRead.disabled = true;
    cropPanel.hidden = false;
    view.w = Math.max(160, Math.round(cropPanel.clientWidth || 320));
    view.h = Math.max(1, Math.round((view.w * photo.height) / photo.width));
    cropCanvas.width = view.w;
    cropCanvas.height = view.h;
    cropCanvas.style.height = view.h + 'px';
    draw();
    say('Drag a box around the ingredient list, then press Read This Part. Or use the whole photo.');
    cropPanel.scrollIntoView({ block: 'nearest' });
  }

  function hideCrop() {
    cropPanel.hidden = true;
    source = null;
  }

  cropCanvas.addEventListener('pointerdown', function (event) {
    if (!source) return;
    event.preventDefault();
    cropCanvas.setPointerCapture(event.pointerId);
    dragging = true;
    a = point(event);
    b = a;
    rect = null;
    cropRead.disabled = true;
    draw();
  });
  cropCanvas.addEventListener('pointermove', function (event) {
    if (!dragging) return;
    b = point(event);
    draw();
  });
  function endDrag(event) {
    if (!dragging) return;
    dragging = false;
    if (event.type === 'pointerup') b = point(event);
    rect = T.cropRect(a, b, view, { w: source.width, h: source.height });
    cropRead.disabled = rect === null;
    if (rect === null) {
      a = null;
      b = null;
      say('That box is too small. Drag a bigger box around the ingredient list, or use the whole photo.');
    } else {
      say('Press Read This Part to read only the boxed area, or drag again to change it.');
    }
    draw();
  }
  cropCanvas.addEventListener('pointerup', endDrag);
  cropCanvas.addEventListener('pointercancel', endDrag);

  cropRead.addEventListener('click', function () {
    if (!source || !rect || busy) return;
    var part = document.createElement('canvas');
    part.width = rect.w;
    part.height = rect.h;
    part.getContext('2d').drawImage(source, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
    hideCrop();
    scan(scaled(part, OCR_EDGE), true);
  });
  cropAll.addEventListener('click', function () {
    if (!source || busy) return;
    var whole = scaled(source, OCR_EDGE);
    hideCrop();
    scan(whole, false);
  });

  // ---- Reading ----
  function progress(message) {
    say(T.progressText(message));
    var pct = T.progressPercent(message);
    if (pct === null) bar.removeAttribute('value');
    else bar.value = pct;
  }

  async function scan(canvas, cropped) {
    var started = performance.now();
    var worker = null;
    busy = true;
    button.setAttribute('aria-disabled', 'true');
    bar.hidden = false;
    bar.removeAttribute('value');
    say('Loading the reader (first time only)…');
    try {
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
      var raw = result && result.data && result.data.text;
      var section = T.findIngredientSection(raw);
      var text = T.fixOcrArtifacts(T.cleanOcrText(section.text));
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
      var note = section.found
        ? 'We found an Ingredients section and used only that part. '
        : cropped ? '' : 'Tip: crop the photo to the ingredient list for better results. ';
      say('Scanned in ' + seconds + ' seconds. ' + note + 'Check the text against the label and fix any mistakes, then press Analyse Ingredients.');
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
    }
  }

  button.addEventListener('click', function () {
    if (!busy) file.click();
  });
  file.addEventListener('change', async function () {
    var photo = file.files && file.files[0];
    if (!photo || busy) return;
    say('Opening the photo…');
    try {
      showCrop(await toCanvas(photo));
    } catch (err) {
      say('Could not open the photo. Try another one, or paste the text.');
    } finally {
      file.value = '';
    }
  });
})();
