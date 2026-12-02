// The name to show for a source link: the publisher when we know the site, otherwise the host name.
// Pure. Used by the API (accordion) and the routine page (warning cards), so both say the same thing.
const PUBLISHERS = {
  'aad.org': 'American Academy of Dermatology',
  'dermnetnz.org': 'DermNet',
  'pmc.ncbi.nlm.nih.gov': 'PubMed Central',
};

// "https://www.aad.org/x" -> "American Academy of Dermatology"; unknown host -> "example.org";
// anything that is not an http(s) URL -> null (the caller then shows no source name).
function sourceName(url) {
  let host;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  } catch (e) {
    return null;
  }
  if (host === '') return null;
  // An exact site or a subdomain of it ("www" was removed above). Never a look-alike such as "notaad.org".
  for (const [site, name] of Object.entries(PUBLISHERS)) {
    if (host === site || host.endsWith(`.${site}`)) return name;
  }
  return host;
}

// The titles of the pages we use, as published (each page was opened). Only needed to tell two sources from the same
// publisher apart. A page with no title here (its PMC page could not be opened for the title) is told apart by its
// PMC number instead; never a guessed title.
const TITLES = {
  'https://dermnetnz.org/topics/topical-retinoids': 'Topical retinoids',
  'https://dermnetnz.org/topics/salicylic-acid': 'Salicylic acid',
  'https://dermnetnz.org/topics/azelaic-acid': 'Azelaic acid',
  'https://dermnetnz.org/topics/bleaching-agents': 'Bleaching cream',
  'https://dermnetnz.org/topics/emollients-and-moisturisers': 'Emollients and moisturisers',
  'https://dermnetnz.org/topics/alpha-hydroxy-acid-facial-treatments': 'Alpha hydroxy acid facial treatments',
  'https://dermnetnz.org/topics/benzoyl-peroxide': 'Benzoyl peroxide',
  'https://dermnetnz.org/topics/tranexamic-acid': 'Tranexamic acid',
  'https://dermnetnz.org/topics/urea': 'Urea',
  'https://dermnetnz.org/topics/topical-sunscreen-agents': 'Sunscreens',
  'https://dermnetnz.org/topics/topical-vitamin-c': 'Topical vitamin C',
  'https://dermnetnz.org/topics/nicotinamide': 'Nicotinamide',
  'https://dermnetnz.org/topics/topical-treatment-for-acne': 'Topical treatment for acne',
  'https://dermnetnz.org/topics/cysteamine-cream': 'Cysteamine cream',
  'https://www.aad.org/public/everyday-care/skin-care-secrets/routine/safely-exfoliate-at-home': 'How to safely exfoliate at home',
  'https://pmc.ncbi.nlm.nih.gov/articles/PMC3047947/': 'Applications of hydroxy acids: classification, mechanisms, and photoactivity',
  'https://pmc.ncbi.nlm.nih.gov/articles/PMC12936227/': 'Evaluation of the Efficacy of a 2-MNG-Containing Serum on Improving Skin Tone and Hyperpigmentation',
  'https://pmc.ncbi.nlm.nih.gov/articles/PMC11762834/': 'Peptides: Emerging Candidates for the Prevention and Treatment of Skin Senescence: A Review',
  'https://pmc.ncbi.nlm.nih.gov/articles/PMC5796020/': 'Anti-Inflammatory and Skin Barrier Repair Effects of Topical Application of Some Plant Oils',
  'https://pmc.ncbi.nlm.nih.gov/articles/PMC7127360/': 'Therapeutic potentials of Houttuynia cordata Thunb. against inflammation and oxidative stress: A review',
  'https://pmc.ncbi.nlm.nih.gov/articles/PMC8703329/': 'Glycyrrhiza glabra (Licorice): A Comprehensive Review on Its Phytochemistry, Biological Activities, Clinical Evidence and Toxicology',
  'https://pmc.ncbi.nlm.nih.gov/articles/PMC12959213/': 'Centella asiatica phytochemical Madecassoside enhances skin wound healing and protects against UVB-induced keratinocyte damage',
};

function pageLabel(url) {
  if (TITLES[url]) return TITLES[url];
  const pmc = /\/articles\/(PMC\d+)/.exec(String(url));
  return pmc ? pmc[1] : null;
}

// The words for each source link when ONE thing shows several of them. The same page always gets the same words
// (the caller shows it once); two different pages from the same publisher are told apart by their page title:
// "DermNet (Topical retinoids)" and "DermNet (Adapalene)". Pages from different publishers keep the plain name.
// urls: a list of URLs (empty or missing ones give null). Returns a list of labels in the same order.
function labelSources(urls) {
  const list = Array.isArray(urls) ? urls : [];
  const distinct = [...new Set(list.filter((u) => typeof u === 'string' && sourceName(u) !== null))];
  const crowded = (url) => distinct.some((other) => other !== url && sourceName(other) === sourceName(url));
  return list.map((url) => {
    if (typeof url !== 'string' || sourceName(url) === null) return null;
    const label = pageLabel(url);
    return crowded(url) && label ? `${sourceName(url)} (${label})` : sourceName(url);
  });
}

module.exports = { PUBLISHERS, TITLES, sourceName, labelSources };
