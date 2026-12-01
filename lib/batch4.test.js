// Batch 4: cysteamine, arbutin and glabridin (DermNet pages that were opened), squalane (a PMC lab study) and the
// ceramides source switched to an independent review that also names ceramide AP and EOP.
// Hydroquinone was left out on purpose: prescription-only in many countries and banned in EU cosmetics.
// Aliases are only the names the source uses; the rest stay unrecognised on purpose.
const test = require('node:test');
const assert = require('node:assert/strict');
const actives = require('../data/actives.json');
const { findActives } = require('./ingredients');

// Glycerin is a known active too, so labels here avoid it and the list is exactly the batch 4 hits.
const ids = (text) => findActives(text, actives).map((a) => a.id);

test('batch 4: each new active is found by the names its source uses', () => {
  assert.deepEqual(ids('Aqua, Cysteamine'), ['cysteamine']);
  assert.deepEqual(ids('Aqua, Cysteamine HCl'), ['cysteamine']);
  assert.deepEqual(ids('Aqua, Cysteamine Hydrochloride'), ['cysteamine']);
  assert.deepEqual(ids('Aqua, Arbutin'), ['arbutin']);
  assert.deepEqual(ids('Aqua, Glabridin'), ['glabridin']);
  assert.deepEqual(ids('Aqua, Squalane, Dimethicone'), ['squalane']);
});

test('batch 4: arbutin is not alpha-arbutin, and forms the sources do not name stay unrecognised', () => {
  assert.deepEqual(ids('Aqua, Alpha-Arbutin'), ['alpha-arbutin']);
  assert.deepEqual(ids('Aqua, Alpha-Arbutin, Arbutin').sort(), ['alpha-arbutin', 'arbutin']);
  for (const unnamed of ['Squalene', 'Hydrogenated Squalene', 'Glycyrrhiza Glabra Root Extract', 'Licorice Root Extract', 'Dipotassium Glycyrrhizate', 'Beta-Arbutin', 'Deoxyarbutin', 'Hydroquinone']) {
    assert.deepEqual(ids(`Aqua, ${unnamed}`), [], unnamed);
  }
});

test('batch 4: sources are the pages that were opened, and the wording stays with what they say', () => {
  const byId = Object.fromEntries(actives.map((a) => [a.id, a]));
  assert.equal(byId.cysteamine.sourceUrl, 'https://dermnetnz.org/topics/cysteamine-cream');
  assert.equal(byId.arbutin.sourceUrl, 'https://dermnetnz.org/topics/bleaching-agents');
  assert.equal(byId.glabridin.sourceUrl, 'https://dermnetnz.org/topics/bleaching-agents');
  assert.equal(byId.squalane.sourceUrl, 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12073650/');
  assert.match(byId.squalane.summary, /^A lab study on human skin cells/);
  assert.match(byId.squalane.summary, /it was tested in cells, not on people\.$/);
  for (const id of ['cysteamine', 'arbutin', 'glabridin', 'squalane']) {
    assert.doesNotMatch(byId[id].summary, /\b(safe|unsafe|effective for|treats|cures|heals|proven)\b/i, id);
    assert.equal(byId[id].timing, 'either', 'no time of day is given by these sources');
  }
});

test('cysteamine keeps the DermNet caution in full, attributed to DermNet', () => {
  const cys = actives.find((a) => a.id === 'cysteamine');
  assert.match(cys.summary, /^DermNet describes a 5% cysteamine cream as a skin-lightening agent used for hyperpigmentation such as melasma, and says it should not be used by people with a personal or family history of vitiligo\.$/);
});

test('ceramides: sourced from the independent Wertz and Fluhr review, which names NP, NS, EOS, AP and EOP', () => {
  const cer = actives.find((a) => a.id === 'ceramides');
  assert.equal(cer.sourceUrl, 'https://pmc.ncbi.nlm.nih.gov/articles/PMC13685726/');
  assert.deepEqual(cer.inciAliases, ['Ceramide NP', 'Ceramide NS', 'Ceramide EOS', 'Ceramide AP', 'Ceramide EOP']);
  for (const form of ['Ceramide NP', 'Ceramide AP', 'Ceramide EOP', 'Ceramide NS', 'Ceramide EOS']) assert.deepEqual(ids(`Aqua, ${form}`), ['ceramides'], form);
  // The three ceramides of a real cleanser label are one active; a list with only AP and EOP still finds it.
  assert.deepEqual(ids('Aqua, Ceramide AP, Ceramide EOP, Dimethicone'), ['ceramides']);
  assert.deepEqual(ids('Aqua, Ceramide NP, Ceramide AP, Ceramide EOP, Dimethicone'), ['ceramides'], 'three forms, one entry');
  assert.deepEqual(ids('Aqua, Ceramide 3, Phytosphingosine, Dimethicone'), [], 'other names the review does not give stay unmatched');
  assert.match(cer.summary, /ceramide NP, ceramide AP and ceramide EOP/);
  // The review's own caveat is kept, attributed to the review (the summary opens with "A review of atopic dermatitis says").
  assert.match(cer.summary, /^A review of atopic dermatitis says /);
  assert.match(cer.summary, /add-on to other treatment that supports the barrier but does not fully correct the barrier defect\.$/);
  assert.doesNotMatch(cer.summary, /\b(safe|unsafe|treats|cures|heals|proven)\b/i);
});
