import { CONFIG } from './config.js';
import { buildGroups, fingerprint, normalizeAnswer } from './vocab.js';

// Every app on the same github.io account shares one localStorage, so these
// keys must stay unique to this app.
const RUN_KEY = 'n5-drill-run';
const AUTO_KEY = 'n5-drill-auto-advance';

const ui = {};
[
  'status', 'quiz', 'done', 'menu', 'meaning', 'hint', 'answer', 'clear',
  'feedback', 'check', 'reveal', 'skip', 'stat-remaining', 'stat-correct',
  'stat-wrong', 'done-summary', 'done-list', 'done-restart', 'done-missed',
  'menu-btn', 'menu-close', 'menu-progress', 'menu-reset', 'menu-missed',
  'menu-auto',
].forEach((id) => { ui[id] = document.getElementById(id); });

let groups = new Map();   // key -> { key, meaning, words }
let listId = '';          // fingerprint of the CSV
let run = null;           // { listId, total, queue, cleared, missed, found }
let current = null;       // the group on screen
// What the main button does:
//   'answer'  check what was typed
//   'partial' right, but this meaning has more words: "Next answer"
//   'over'    this prompt is finished for now: "Next word"
let phase = 'answer';
let timer = 0;
let composing = false;
let spareInput = null;    // see freshInput()
let promptedAt = 0;       // when the field was last emptied for a new answer
let autoAdvance = CONFIG.AUTO_ADVANCE;

/* ---------- run ---------- */

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function saveRun() {
  try { localStorage.setItem(RUN_KEY, JSON.stringify(run)); } catch { /* unavailable */ }
}

function loadRun() {
  try {
    const saved = JSON.parse(localStorage.getItem(RUN_KEY) || 'null');
    return saved?.listId === listId ? saved : null;
  } catch {
    return null;
  }
}

function startRun(keys) {
  run = {
    listId, total: keys.length, queue: shuffle(keys), cleared: [], missed: [], found: {},
  };
  saveRun();
  nextQuestion();
}

const foundIn = (group) => run.found[group.key] || [];
const isFound = (group, word) => foundIn(group).includes(word.vocabulary);

// Send the current group (always the head of the queue) back into the deck, a
// few prompts away at least, so it is never the very next one unless it is the
// only one left.
function requeueCurrent() {
  run.queue.shift();
  const n = run.queue.length;
  const min = Math.min(4, n);
  run.queue.splice(min + Math.floor(Math.random() * (n - min + 1)), 0, current.key);
}

function missCurrent() {
  if (!run.missed.includes(current.key)) run.missed.push(current.key);
  requeueCurrent();
  saveRun();
}

/* ---------- quiz ---------- */

const label = ({ vocabulary, reading }) =>
  (reading && reading !== vocabulary ? `${vocabulary} (${reading})` : vocabulary);

function show(section) {
  [ui.status, ui.quiz, ui.done].forEach((s) => { s.hidden = s !== section; });
}

function setFeedback(kind, text) {
  ui.feedback.className = `feedback ${kind}`;
  ui.feedback.textContent = text;
}

function setPhase(next) {
  phase = next;
  ui.check.textContent = { answer: 'Check', partial: 'Next answer →', over: 'Next word →' }[next];
  ui.reveal.hidden = next !== 'answer';
  ui.skip.hidden = next !== 'answer';
}

function renderStats() {
  ui['stat-remaining'].textContent = run.queue.length;
  ui['stat-correct'].textContent = run.cleared.length;
  ui['stat-wrong'].textContent = run.missed.length;
}

function renderHint() {
  const bits = [];
  if (CONFIG.SHOW_AMBIGUITY_HINT) {
    const n = current.words.length;
    bits.push(`${n} answer${n === 1 ? '' : 's'}`);
    const found = foundIn(current);
    if (found.length) bits.push(`found: ${found.join('、')}`);
  }
  if (current.words.some((w) => w.hasPlaceholder)) bits.push('suffix word — type it without the 〜');
  ui.hint.textContent = bits.join(' · ');
}

// Swap the answer field for its identical twin and focus that. Blurring and
// refocusing a single field can leave it focused but cut off from the Japanese
// keyboard, so typing goes nowhere until you tap it. Moving focus straight to
// another field starts a clean keyboard session, keeps the keyboard open, and
// leaves any unconfirmed text behind.
function freshInput(value) {
  const old = ui.answer;
  ui.answer = spareInput;
  spareInput = old;
  composing = false;
  ui.answer.value = value;
  ui.answer.hidden = false;
  ui.answer.focus();
  old.hidden = true;
  old.value = '';
}

function promptAgain() {
  clearTimeout(timer);
  setFeedback('', '');
  setPhase('answer');
  freshInput('');
  promptedAt = Date.now();
}

function nextQuestion() {
  clearTimeout(timer);
  if (!run.queue.length) { finish(); return; }
  current = groups.get(run.queue[0]);
  show(ui.quiz);
  ui.meaning.textContent = current.meaning;
  renderHint();
  renderStats();
  promptAgain();
}

function advance() {
  if (phase === 'partial') promptAgain();
  else nextQuestion();
}

// Tapping a button with kana still underlined leaves the IME mid-composition.
// Carry the text over to a fresh field as plain, confirmed text.
function commitComposition() {
  if (composing) freshInput(ui.answer.value);
}

function check() {
  commitComposition();
  if (phase !== 'answer') { advance(); return; }

  const typed = normalizeAnswer(ui.answer.value);
  ui.answer.focus();
  if (!typed) return;

  const matches = current.words.filter((w) => w.accepts.includes(typed));
  const word = matches.find((w) => !isFound(current, w));

  if (word) {
    run.found[current.key] = [...foundIn(current), word.vocabulary];
    const cleared = current.words.every((w) => isFound(current, w));
    if (cleared) {
      run.queue.shift();
      run.cleared.push(current.key);
    }
    saveRun();
    setFeedback('ok', `正解 — ${label(word)}`);
    setPhase(cleared ? 'over' : 'partial');
    if (autoAdvance) timer = setTimeout(advance, CONFIG.AUTO_ADVANCE_DELAY);
  } else if (matches.length) {
    setFeedback('warn', "Already found — there's another one");
    ui.answer.select();
  } else {
    missCurrent();
    setFeedback('bad', '不正解 — this one comes back later.');
    setPhase('over');
    ui.reveal.hidden = false; // still allowed to look
  }
  renderHint();
  renderStats();
}

function reveal() {
  commitComposition();
  if (phase === 'answer') missCurrent();
  const left = current.words.filter((w) => !isFound(current, w));
  setFeedback('bad', `${left.map(label).join('、')} — comes back later.`);
  setPhase('over');
  renderStats();
  ui.answer.focus();
}

function skip() {
  commitComposition();
  missCurrent();
  nextQuestion();
}

function finish() {
  show(ui.done);
  ui.answer.blur();
  const missed = run.missed.map((key) => groups.get(key));
  ui['done-summary'].textContent =
    `${run.total - missed.length} of ${run.total} right first time.` +
    (missed.length ? ` Missed ${missed.length}:` : '');
  ui['done-missed'].hidden = !missed.length;

  ui['done-list'].replaceChildren(...missed.map((g) => {
    const li = document.createElement('li');
    li.append(
      Object.assign(document.createElement('span'), { className: 'mn', textContent: g.meaning }),
      Object.assign(document.createElement('span'), {
        className: 'jp', textContent: g.words.map(label).join('、'),
      })
    );
    return li;
  }));
  window.scrollTo(0, 0);
}

/* ---------- menu and input ---------- */

function renderAuto() {
  ui['menu-auto'].textContent = `Auto-advance: ${autoAdvance ? 'on' : 'off'}`;
  ui['menu-auto'].setAttribute('aria-pressed', String(autoAdvance));
}

// Both of these throw away an unfinished run, so a stray tap must not do it.
function replaceRun(keys) {
  const started = run.cleared.length || run.missed.length || Object.keys(run.found).length;
  if (run.queue.length && started
      && !window.confirm(`This ends the current run, with ${run.queue.length} still left. Continue?`)) return;
  ui.menu.hidden = true;
  startRun(keys);
}

const startOver = () => replaceRun([...groups.keys()]);
const drillMissed = () => replaceRun([...run.missed]);

// Enter on an empty field means "I don't know it": show the answer and count a
// miss. Ignored just after a prompt appears, so a double press of Enter (or one
// that lands right after an auto-advance) can't give up on a word unseen.
function enter() {
  if (phase !== 'answer' || ui.answer.value.trim()) check();
  else if (Date.now() - promptedAt > 400) reveal();
}

function wire() {
  spareInput = ui.answer.cloneNode();
  spareInput.removeAttribute('id');
  spareInput.hidden = true;
  ui.answer.after(spareInput);

  [ui.answer, spareInput].forEach((input) => {
    input.addEventListener('compositionstart', () => { composing = true; });
    input.addEventListener('compositionend', () => { if (input === ui.answer) composing = false; });

    // The Enter that confirms a kana -> kanji conversion must not submit. Safari
    // ends the composition before that keydown, so isComposing is already false
    // there and keyCode 229 is the only sign.
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      if (!e.repeat) enter();
    });
  });

  // Don't let the buttons take focus, or the keyboard closes.
  [ui.check, ui.reveal, ui.skip, ui.clear].forEach((b) => {
    b.addEventListener('mousedown', (e) => e.preventDefault());
  });
  ui.check.addEventListener('click', check);
  ui.reveal.addEventListener('click', reveal);
  ui.skip.addEventListener('click', skip);
  ui.clear.addEventListener('click', () => {
    commitComposition();
    ui.answer.value = '';
    ui.answer.focus();
  });

  ui['done-restart'].addEventListener('click', startOver);
  ui['done-missed'].addEventListener('click', drillMissed);

  ui['menu-btn'].addEventListener('click', () => {
    ui['menu-progress'].textContent = `${run.cleared.length} of ${run.total} cleared in this run`;
    ui['menu-missed'].disabled = !run.missed.length;
    renderAuto();
    ui.answer.blur();
    ui.menu.hidden = false;
  });
  ui['menu-close'].addEventListener('click', () => { ui.menu.hidden = true; });
  ui.menu.addEventListener('click', (e) => { if (e.target === ui.menu) ui.menu.hidden = true; });
  ui['menu-reset'].addEventListener('click', startOver);
  ui['menu-missed'].addEventListener('click', drillMissed);
  ui['menu-auto'].addEventListener('click', () => {
    autoAdvance = !autoAdvance;
    try { localStorage.setItem(AUTO_KEY, autoAdvance ? '1' : '0'); } catch { /* unavailable */ }
    renderAuto();
  });
}

/* ---------- boot ---------- */

async function boot() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline is optional */ });
  }

  try {
    const saved = localStorage.getItem(AUTO_KEY);
    if (saved !== null) autoAdvance = saved === '1';
  } catch { /* unavailable */ }

  try {
    const res = await fetch(CONFIG.CSV_PATH, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    groups = buildGroups(text);
    listId = fingerprint(text);
  } catch (err) {
    ui.status.textContent = `Could not load the word list: ${err.message}`;
    return;
  }

  wire();
  run = loadRun();
  if (run) nextQuestion();
  else startRun([...groups.keys()]);
}

boot();
