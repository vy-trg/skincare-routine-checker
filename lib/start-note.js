// "Start slowly" notes (G3): only where an opened DermNet/AAD page says so, worded as what the source describes
// ("For acne, DermNet describes ..."), never as our own advice and never with a dose.
const { sourceName } = require('./sources');

const LABEL_LINE = 'Follow the label for how much and how often to use it.';

// The note of one active, or null. The link is only given when it is a different page from the summary's source.
function startNoteOf(active) {
  if (!active || typeof active.startNote !== 'string' || !/^https:\/\//.test(active.startNoteSourceUrl || '')) return null;
  return {
    text: active.startNote,
    sourceUrl: active.startNoteSourceUrl,
    sourceName: sourceName(active.startNoteSourceUrl),
    ownLink: active.startNoteSourceUrl !== active.sourceUrl,
    labelLine: LABEL_LINE,
  };
}

module.exports = { startNoteOf, LABEL_LINE };
