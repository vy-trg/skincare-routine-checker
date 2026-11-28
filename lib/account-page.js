// The words on the account page that depend on numbers. Pure.
const plural = (n, one, many) => (n === 1 ? one : many);

// "3 products · 2 in Morning · 1 in Evening"
function summaryLine(summary) {
  const s = summary && typeof summary === 'object' ? summary : {};
  const count = (value) => (Number.isInteger(value) && value > 0 ? value : 0);
  const products = count(s.products);
  return `${products} ${plural(products, 'product', 'products')} · ${count(s.am)} in Morning · ${count(s.pm)} in Evening`;
}

module.exports = { summaryLine };
