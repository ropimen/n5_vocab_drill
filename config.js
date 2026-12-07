// Tweakables. Everything you might reasonably want to change lives here.

export const CONFIG = {
  // The word list: a CSV with "vocabulary,reading,meaning" columns. If you
  // point this at another file, update SHELL in sw.js to match.
  CSV_PATH: './n5_missing.csv',

  // false: after a correct answer, wait for "Next word" so you can read it.
  // true: move on by itself. This is only the default; the ⋯ menu has a toggle
  // that is remembered on the device.
  AUTO_ADVANCE: false,

  // How long to pause before auto-advancing, in ms.
  AUTO_ADVANCE_DELAY: 800,

  // Show "2 answers · found: なぜ" under the prompt.
  SHOW_AMBIGUITY_HINT: true,
};
