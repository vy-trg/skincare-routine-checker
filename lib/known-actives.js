// The Known Actives panel on the home page, sorted A-Z by display name (ignoring case). Each item opens to show the
// same things as a result row (family, one sentence, source) plus the time of day when a source gives one.
// The analysis results keep their own (priority) order.
const { suggestTiming } = require('./timing');
const { sourceName } = require('./sources');

function knownActivesList(actives) {
  return actives
    .map((active) => {
      const { id, name, category, inciAliases, summary, sourceUrl } = active;
      const when = suggestTiming([active]);
      // Only a sourced time (a reason and a link); "No Set Time" is not shown here.
      const reason = when.reasons[0];
      return {
        id, name, category, inciAliases, summary, sourceUrl,
        sourceName: sourceName(sourceUrl),
        timing: reason && reason.reason && reason.sourceUrl ? { label: when.label, reason: reason.reason, sourceUrl: reason.sourceUrl, sourceName: reason.sourceName } : null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

module.exports = { knownActivesList };
