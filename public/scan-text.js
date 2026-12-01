// Scan a Label: the pure parts (tidying the text the OCR returns, wording for the progress). Works in the browser and
// in Node (tests: lib/scan-text.test.js). The OCR itself lives in scan.js.
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.ScanText = api;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  var SEPARATOR_END = /[,;•·]\s*$/;
  var LABEL_PREFIX = /^\s*(?:ingredients?|ingrédients?|inci|composition|full ingredients?)\s*[:\-–—]\s*/i;

  // Turns what the OCR read into a list the analyser understands. Only layout is touched, never the words:
  //  - a line that ends in a comma or semicolon is a finished item; a line that does not is a name wrapped onto the
  //    next line, so the two are joined with a space ("Hyaluronic" + "Acid" -> "Hyaluronic Acid");
  //  - a word split by a hyphen at the end of a line is joined back ("Hyalu-" + "ronic");
  //  - when the lines hold few commas (one ingredient per line), the line breaks are kept as separators;
  //  - a leading "Ingredients:" label is dropped, odd commas and bullets are made normal.
  function cleanOcrText(raw) {
    var text = typeof raw === 'string' ? raw : '';
    text = text
      .replace(/\r\n?/g, '\n')
      .replace(/­/g, '')
      .replace(/[，‚、]/g, ',')
      .replace(/[ \t ]+/g, ' ');
    var lines = text.split('\n').map(function (line) { return line.trim(); }).filter(function (line) { return line !== ''; });
    if (lines.length === 0) return '';
    lines[0] = lines[0].replace(LABEL_PREFIX, '');
    if (lines[0] === '') lines.shift();
    if (lines.length === 0) return '';

    var ending = lines.filter(function (line) { return SEPARATOR_END.test(line); }).length;
    var commas = (lines.join(' ').match(/[,;]/g) || []).length;
    var wrapped = ending / lines.length >= 0.3 || commas >= lines.length || lines.length === 1;
    if (!wrapped) return lines.join('\n');

    var out = '';
    lines.forEach(function (line, i) {
      if (i === 0) { out = line; return; }
      if (/[A-Za-z]-$/.test(out) && /^[a-z]/.test(line)) out = out.slice(0, -1) + line; // hyphenated word
      else if (/\d-$/.test(out)) out += line; // "1,2-" + "Hexanediol": the hyphen belongs to the name
      else out += ' ' + line;
    });
    return out.replace(/\s+,/g, ',').replace(/ {2,}/g, ' ').trim();
  }

  // Fixes the two mistakes OCR makes most on a label, after cleanOcrText:
  //  - a period between two items ("Cocamidopropyl. Hydroxysultaine") becomes a comma: only a LETTER, a period, spaces
  //    and a capital letter, so "1.5%", "0.3 %" and "1,2-Hexanediol" never match and the final period stays;
  //  - stray quotes or symbols at the start of an item ("'Sodium", "^Glycerin") are removed; brackets and digits stay.
  // Only punctuation changes, never a word.
  function fixOcrArtifacts(text) {
    if (typeof text !== 'string') return '';
    return text
      .replace(/(\p{L})\.[ \t]+(?=['"`\u2018\u2019\u201c\u201d\u00b4^*]*\p{Lu})/gu, '$1, ')
      .replace(/(^|[,;\n][ \t]*)[^\p{L}\p{N}\s,;()\[\]]+(?=[\p{L}\p{N}])/gu, '$1');
  }

  // A photo of a whole box also holds marketing and "how to use" text. When the text has an Ingredients heading
  // ("Ingredients", "Ingrédients", "INCI", "Composition"), only what follows it is kept, up to the next heading
  // ("How to use", "Directions", "Warnings", "Caution", "Storage", "Made in" ...). Returns { text, found }; with no
  // usable heading the text comes back unchanged and found is false.
  //  - "Key ingredients", "Active ingredients" (marketing) do not count as the heading;
  //  - a heading must start its line or end in a colon or dash;
  //  - a heading only counts when what follows looks like a list (two separators or three lines), so a sentence such
  //    as "Clean ingredients you can trust." is not taken for the list.
  var HEADING = /(?<!\b(?:key|active|hero|star|main|clean|natural)\s)\b(?:full\s+)?(?:ingredients?|ingr[ée]dients?|ingredientes|inci|composition)\b[ \t]*[:\-–—]?/gi;
  var NEXT_HEADING = /\b(?:how\s+to\s+use|directions?(?:\s+for\s+use)?|warnings?|caution|storage|store\s+(?:in|at|below|away)|made\s+in|manufactured|distributed\s+by|best\s+before|precautions?)\b/i;

  function findIngredientSection(raw) {
    var text = typeof raw === 'string' ? raw : '';
    var match;
    HEADING.lastIndex = 0;
    while ((match = HEADING.exec(text)) !== null) {
      // A heading starts its line or ends in a colon or dash; "ingredients that care" in a sentence is not one.
      var lineStart = text.lastIndexOf('\n', match.index - 1) + 1;
      var startsLine = text.slice(lineStart, match.index).trim() === '';
      if (!startsLine && !/[:\-–—]/.test(match[0])) continue;
      var rest = text.slice(match.index + match[0].length);
      var next = NEXT_HEADING.exec(rest);
      var section = (next ? rest.slice(0, next.index) : rest).trim();
      var separators = (section.match(/[,;•·]/g) || []).length;
      var lines = section.split('\n').filter(function (l) { return l.trim() !== ''; }).length;
      if (section.length >= 3 && (separators >= 2 || lines >= 3)) return { text: section, found: true };
    }
    return { text: text, found: false };
  }

  // The box the person dragged on the preview, as a rectangle of the photo itself.
  //   a, b: the two corners in preview pixels; view: { w, h } the preview size; image: { w, h } the photo size.
  // Corners may come in any order and may lie outside the preview (they are clamped). A box smaller than MIN_CROP
  // preview pixels on either side is a stray tap, not a box: null.
  var MIN_CROP = 24;
  function cropRect(a, b, view, image) {
    if (!a || !b || !view || !image || !(view.w > 0) || !(view.h > 0)) return null;
    var clamp = function (v, max) { return Math.max(0, Math.min(max, v)); };
    var x1 = clamp(Math.min(a.x, b.x), view.w);
    var x2 = clamp(Math.max(a.x, b.x), view.w);
    var y1 = clamp(Math.min(a.y, b.y), view.h);
    var y2 = clamp(Math.max(a.y, b.y), view.h);
    if (x2 - x1 < MIN_CROP || y2 - y1 < MIN_CROP) return null;
    var fx = image.w / view.w;
    var fy = image.h / view.h;
    var x = Math.round(x1 * fx);
    var y = Math.round(y1 * fy);
    return {
      x: x,
      y: y,
      w: Math.max(1, Math.min(image.w - x, Math.round((x2 - x1) * fx))),
      h: Math.max(1, Math.min(image.h - y, Math.round((y2 - y1) * fy))),
    };
  }

  // Words for a tesseract.js logger message ({ status, progress }); never returns an empty string.
  function progressText(message) {
    var status = message && typeof message.status === 'string' ? message.status : '';
    var pct = message && typeof message.progress === 'number' ? Math.round(Math.max(0, Math.min(1, message.progress)) * 100) : null;
    if (status === 'recognizing text') return 'Reading the label…' + (pct === null ? '' : ' ' + pct + '%');
    if (/language/i.test(status)) return 'Loading the English data…' + (pct === null || pct === 0 ? '' : ' ' + pct + '%');
    return 'Loading the reader (first time only)…';
  }

  // 0-100 for the progress bar, or null when the stage has no percentage.
  function progressPercent(message) {
    return message && message.status === 'recognizing text' && typeof message.progress === 'number'
      ? Math.round(Math.max(0, Math.min(1, message.progress)) * 100)
      : null;
  }

  return { cleanOcrText: cleanOcrText, fixOcrArtifacts: fixOcrArtifacts, findIngredientSection: findIngredientSection, cropRect: cropRect, progressText: progressText, progressPercent: progressPercent };
});
