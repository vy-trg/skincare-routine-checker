const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanOcrText, fixOcrArtifacts, progressText, progressPercent } = require('../public/scan-text');
const { parseIngredients } = require('./ingredients');

test('cleanOcrText: a wrapped paragraph is joined into one comma list; a name wrapped onto the next line is kept whole', () => {
  const raw = 'INGREDIENTS: Aqua, Glycerin, Niacinamide, Sodium\nHyaluronic Acid, Panthenol, Zinc\nOxide, Tocopherol';
  assert.equal(cleanOcrText(raw), 'Aqua, Glycerin, Niacinamide, Sodium Hyaluronic Acid, Panthenol, Zinc Oxide, Tocopherol');
  assert.deepEqual(parseIngredients(cleanOcrText(raw)).map((i) => i.name || i), parseIngredients('Aqua, Glycerin, Niacinamide, Sodium Hyaluronic Acid, Panthenol, Zinc Oxide, Tocopherol').map((i) => i.name || i));
});

test('cleanOcrText: lines that all end in a comma stay separate items, a hyphen at a line end joins the word, a soft hyphen goes', () => {
  assert.equal(cleanOcrText('Aqua,\nGlycerin,\nRetinol,\nPanthenol'), 'Aqua, Glycerin, Retinol, Panthenol');
  assert.equal(cleanOcrText('Aqua, Hyalu-\nronic Acid, Retin­ol'), 'Aqua, Hyaluronic Acid, Retinol');
  assert.equal(cleanOcrText('Aqua, 1,2-\nHexanediol'), 'Aqua, 1,2-Hexanediol');
});

test('cleanOcrText: one ingredient per line (no commas) keeps its line breaks, because line breaks are separators', () => {
  assert.equal(cleanOcrText('Aqua\nGlycerin\nNiacinamide\nPanthenol'), 'Aqua\nGlycerin\nNiacinamide\nPanthenol');
});

test('cleanOcrText: label words, odd commas, spaces and empty input', () => {
  assert.equal(cleanOcrText('Ingredients : Aqua， Glycerin ,  Retinol'), 'Aqua, Glycerin, Retinol');
  assert.equal(cleanOcrText('Ingrédients: Aqua, Glycerin'), 'Aqua, Glycerin');
  assert.equal(cleanOcrText('Full ingredients - Aqua, Retinol'), 'Aqua, Retinol');
  assert.equal(cleanOcrText('INGREDIENTS:\nAqua, Retinol,\nGlycerin'), 'Aqua, Retinol, Glycerin');
  for (const empty of ['', '   \n \n', null, undefined, 42, ['x']]) assert.equal(cleanOcrText(empty), '', String(empty));
  assert.equal(cleanOcrText('Ingredients:'), '');
});

test('cleanOcrText never changes the words themselves (only layout)', () => {
  const raw = 'Aqua, Glycerin,\nRetinyl Palmitate, Phenoxyethanol';
  const words = (t) => t.replace(/[\s,]+/g, ' ').trim();
  assert.equal(words(cleanOcrText(raw)), words(raw));
});

test('progress wording: loading the reader, the English data, reading with a percentage; never empty', () => {
  assert.equal(progressText({ status: 'loading tesseract core', progress: 0.3 }), 'Loading the reader (first time only)…');
  assert.equal(progressText({ status: 'loading language traineddata', progress: 0.5 }), 'Loading the English data… 50%');
  assert.equal(progressText({ status: 'recognizing text', progress: 0.426 }), 'Reading the label… 43%');
  assert.equal(progressText({ status: 'recognizing text', progress: 7 }), 'Reading the label… 100%');
  for (const odd of [undefined, null, {}, { status: 5 }]) assert.notEqual(progressText(odd), '');
  assert.equal(progressPercent({ status: 'recognizing text', progress: 0.5 }), 50);
  assert.equal(progressPercent({ status: 'loading tesseract core', progress: 0.5 }), null);
});

test('fixOcrArtifacts: a period between items becomes a comma (the real mistake from the sample label)', () => {
  assert.equal(fixOcrArtifacts('COCAMIDOPROPYL. HYDROXYSULTAINE, GLYCERIN'), 'COCAMIDOPROPYL, HYDROXYSULTAINE, GLYCERIN');
  assert.equal(fixOcrArtifacts('Aqua. Glycerin. Retinol'), 'Aqua, Glycerin, Retinol');
  assert.equal(fixOcrArtifacts('Aqua.   Glycerin'), 'Aqua, Glycerin');
});

test('fixOcrArtifacts: never touches numbers, a lowercase continuation, the final period or line breaks', () => {
  for (const same of ['Retinol 1.5% , Aqua', 'Retinol 0.3% Aqua', 'Aqua, 1,2-Hexanediol, Glycerin', 'Vitamin B3 (5.0%) Aqua', 'Aqua, Glycerin.', 'Aqua.\nGlycerin', 'Aqua, 2. Glycerin', 'Aqua, Glycerin. and more']) {
    assert.equal(fixOcrArtifacts(same), same, same);
  }
});

test('fixOcrArtifacts: strips stray quotes and symbols at the start of an item, keeps brackets and digits', () => {
  assert.equal(fixOcrArtifacts("AQUA, 'SODIUM BENZOATE, \u2018GLYCERIN, ^RETINOL, \"PANTHENOL"), 'AQUA, SODIUM BENZOATE, GLYCERIN, RETINOL, PANTHENOL');
  assert.equal(fixOcrArtifacts("'Aqua, Glycerin"), 'Aqua, Glycerin');
  assert.equal(fixOcrArtifacts('Aqua\n*Glycerin\n"Retinol'), 'Aqua\nGlycerin\nRetinol');
  assert.equal(fixOcrArtifacts('Aqua, (Vitamin C), [Mica], 1,2-Hexanediol, 3-O-Ethyl Ascorbic Acid'), 'Aqua, (Vitamin C), [Mica], 1,2-Hexanediol, 3-O-Ethyl Ascorbic Acid');
  assert.equal(fixOcrArtifacts("Sodium Lauroyl Sarcosinate, it's fine"), "Sodium Lauroyl Sarcosinate, it's fine", 'an apostrophe inside a word stays');
});

test('fixOcrArtifacts: the sample-label OCR output is repaired and keeps every word; bad input gives an empty string', () => {
  const ocr = "SARCOSINATE, COCAMIDOPROPYL. 'HYDROXYSULTAINE, GLYCERIN, EOP, CARBOMER, SALICYLIC ACID, 'SODIUM BENZOATE";
  const fixed = fixOcrArtifacts(ocr);
  assert.equal(fixed, 'SARCOSINATE, COCAMIDOPROPYL, HYDROXYSULTAINE, GLYCERIN, EOP, CARBOMER, SALICYLIC ACID, SODIUM BENZOATE');
  const words = (t) => t.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  assert.equal(words(fixed), words(ocr));
  for (const bad of [null, undefined, 5, {}]) assert.equal(fixOcrArtifacts(bad), '');
  assert.equal(fixOcrArtifacts(''), '');
});
