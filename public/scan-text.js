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

  return { cleanOcrText: cleanOcrText, fixOcrArtifacts: fixOcrArtifacts, progressText: progressText, progressPercent: progressPercent };
});
