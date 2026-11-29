// The words on the account page that depend on numbers. Pure.
const plural = (n, one, many) => (n === 1 ? one : many);

// "3 products saved · Morning routine: 2 steps · Evening routine: 1 step"
function summaryLine(summary) {
  const s = summary && typeof summary === 'object' ? summary : {};
  const count = (value) => (Number.isInteger(value) && value > 0 ? value : 0);
  const products = count(s.products);
  const am = count(s.am);
  const pm = count(s.pm);
  return `${products} ${plural(products, 'product', 'products')} saved · Morning routine: ${am} ${plural(am, 'step', 'steps')} · Evening routine: ${pm} ${plural(pm, 'step', 'steps')}`;
}

module.exports = { summaryLine };
