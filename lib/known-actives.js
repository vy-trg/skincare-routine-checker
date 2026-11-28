// The Known Actives panel on the home page: what the page needs and nothing else (no summaries or source URLs),
// sorted A-Z by display name, ignoring case. The analysis results keep their own (priority) order.
function knownActivesList(actives) {
  return actives
    .map(({ id, name, category, inciAliases }) => ({ id, name, category, inciAliases }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

module.exports = { knownActivesList };
