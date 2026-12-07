// Parsing the word list, grouping it by meaning, and normalising answers.

// Minimal RFC4180 parser: handles quoted fields, embedded commas/newlines, CRLF.
function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  let i = 0;

  if (text.charCodeAt(0) === 0xfeff) i = 1; // strip BOM

  while (i < text.length) {
    const ch = text[i];

    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
        quoted = false; i += 1; continue;
      }
      field += ch; i += 1; continue;
    }

    if (ch === '"') { quoted = true; i += 1; continue; }
    if (ch === ',') { row.push(field); field = ''; i += 1; continue; }
    if (ch === '\r') { i += 1; continue; }
    if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; i += 1; continue; }
    field += ch; i += 1;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }

  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

// `〜` marks a slot for a neighbouring word (〜枚, 〜さん). It is stripped from
// the expected answer and surfaced as a prompt hint instead.
const PLACEHOLDER = /^[〜～]/;

// Katakana is folded to hiragana for grading: ミルク = みるく.
function foldKatakana(str) {
  let out = '';
  for (const ch of str) {
    const c = ch.codePointAt(0);
    out += c >= 0x30a1 && c <= 0x30f6 ? String.fromCodePoint(c - 0x60) : ch;
  }
  return out;
}

export function normalizeAnswer(str) {
  return foldKatakana(
    str
      .normalize('NFKC')          // full-width latin/punctuation -> ascii
      .replace(/[〜～~]/g, '')     // NFKC turns ～ into ~
      .replace(/\s+/g, '')        // includes the full-width space
      .replace(/[。．.？?！!]+$/, '')
  );
}

// One group per meaning. Each group is one prompt; every word in it has to be
// given before the prompt is cleared.
export function buildGroups(csvText) {
  const rows = parseCSV(csvText);
  const header = (rows[0] || []).map((h) => h.trim().toLowerCase());
  const [iVocab, iRead, iMean] = ['vocabulary', 'reading', 'meaning']
    .map((name) => header.indexOf(name));

  if (iVocab < 0 || iRead < 0 || iMean < 0) {
    throw new Error(
      `CSV needs "vocabulary,reading,meaning" columns; found: ${header.join(', ')}`
    );
  }

  const groups = new Map();
  rows.slice(1).forEach((r) => {
    const vocabulary = (r[iVocab] || '').trim();
    const reading = (r[iRead] || '').trim();
    const meaning = (r[iMean] || '').trim();
    if (!vocabulary || !meaning) return;

    const key = meaning.toLowerCase().replace(/\s+/g, ' ');
    if (!groups.has(key)) groups.set(key, { key, meaning, words: [] });
    const { words } = groups.get(key);
    if (words.some((w) => w.vocabulary === vocabulary)) return; // duplicate row

    words.push({
      vocabulary,
      reading,
      hasPlaceholder: PLACEHOLDER.test(vocabulary),
      accepts: [vocabulary, reading].map(normalizeAnswer).filter(Boolean),
    });
  });

  if (!groups.size) throw new Error('The word list is empty.');
  return groups;
}

// Cheap content fingerprint, so a run started against an older version of the
// CSV is discarded rather than silently reused.
export function fingerprint(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${text.length}-${(h >>> 0).toString(36)}`;
}
