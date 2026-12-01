const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanOcrText, progressText, progressPercent } = require('../public/scan-text');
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
