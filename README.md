# N5 Vocab Drill

A small PWA for drilling the JLPT N5 words I'm missing. It shows an English
meaning; you type the Japanese with a Japanese keyboard. Plain HTML, CSS and ES
modules: no dependencies, no build step, no account, no token. Works offline.

To install it on a phone, see [DEPLOY-TO-IPHONE.md](DEPLOY-TO-IPHONE.md).

## How it works

- A run goes through every meaning once, in random order. There is no spaced
  repetition.
- Kanji or kana both count (`傘` or `かさ`), and katakana and hiragana are
  interchangeable (`ミルク` = `みるく`). Leave out the `〜` in words like 〜枚.
- When several words share a meaning (*why* → どうして / なぜ), you have to give
  all of them.
- A wrong answer, **Show answer** or **Skip** counts as a miss, and the prompt
  comes back later in the run. Words you already found for it stay found.
- Don't know it? Press Enter with the field empty to show the answer.
- Progress is saved on the device, so you can close the app mid-run.
- At the end you can start a new run or drill only the ones you missed.

## Run it locally

```
python -m http.server 8000
```

Then open <http://localhost:8000>. Opening `index.html` directly won't work.

## Update the word list

Edit `n5_missing.csv` (`vocabulary,reading,meaning`; leave `reading` blank for
words that are all kana). Words with exactly the same meaning text become one
prompt. A changed list starts a fresh run.

To use another list, add the file, then change `CSV_PATH` in `config.js` and the
CSV entry in `SHELL` in `sw.js`.

## After any change: bump the cache

Raise the version in `sw.js` whenever you change a file, so installed phones
refresh their whole offline copy:

```js
const CACHE = `${PREFIX}v2`;
```
