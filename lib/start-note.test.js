const test = require('node:test');
const assert = require('node:assert/strict');
const actives = require('../data/actives.json');
const { startNoteOf, LABEL_LINE } = require('./start-note');
const { sourceName } = require('./sources');
const { analyzeRequest } = require('./analyze');
const { describeProduct } = require('./product-info');
const { knownActivesList } = require('./known-actives');

const withNote = actives.filter((a) => a.startNote !== undefined || a.startNoteSourceUrl !== undefined);

test('start notes exist only for benzoyl peroxide and azelaic acid (the pages that say so); retinoids have none', () => {
  assert.deepEqual(withNote.map((a) => a.id).sort(), ['azelaic-acid', 'benzoyl-peroxide']);
});

test('a start note has an https DermNet/AAD source, one sentence, says what the source describes, names the publisher, and gives no dose', () => {
  for (const a of withNote) {
    assert.match(a.startNoteSourceUrl, /^https:\/\/(dermnetnz\.org|www\.aad\.org)\//, a.id);
    assert.equal(a.startNoteSourceUrl, a.sourceUrl, a.id + ': the same page as the summary, which names the ingredient');
    assert.match(a.startNote, new RegExp('^For acne, ' + sourceName(a.startNoteSourceUrl) + ' describes '), a.id);
    assert.equal((a.startNote.match(/[.!?](\s|$)/g) || []).length, 1, a.id + ': one sentence');
    assert.doesNotMatch(a.startNote, /\d+\s?(%|mg|ml)|pea|should|must|we |you /i, a.id);
  }
});

test('startNoteOf: null without a note or without an https source; the label line is fixed', () => {
  assert.equal(startNoteOf({ id: 'x' }), null);
  assert.equal(startNoteOf({ startNote: 'x', startNoteSourceUrl: 'http://a' }), null);
  assert.equal(startNoteOf(null), null);
  const n = startNoteOf(actives.find((a) => a.id === 'benzoyl-peroxide'));
  assert.equal(n.labelLine, LABEL_LINE);
  assert.equal(LABEL_LINE, 'Follow the label for how much and how often to use it.');
  assert.equal(n.ownLink, false);
});

test('the note reaches the API, the Known Actives list and a product\'s What\'s Inside; other actives carry none', () => {
  const api = analyzeRequest({ text: 'Aqua, Benzoyl Peroxide, Retinol' });
  const bpo = api.body.actives.find((a) => a.id === 'benzoyl-peroxide');
  assert.match(bpo.startNote.text, /^For acne, DermNet describes starting every second night/);
  assert.equal(api.body.actives.find((a) => a.id === 'retinol').startNote, undefined);
  assert.equal(knownActivesList(actives).find((a) => a.id === 'azelaic-acid').startNote.text.startsWith('For acne, DermNet'), true);
  assert.equal(knownActivesList(actives).find((a) => a.id === 'retinol').startNote, null);
  const info = describeProduct('Aqua, Azelaic Acid', actives);
  assert.match(info.actives[0].startNote.text, /twice daily if tolerated/);
});
