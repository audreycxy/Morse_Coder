# How Morse_Coder Works

This guide walks through how the code fits together, from the code tables to the beeps. The source files have comments too, so you can follow along in them.

## The files

```
Morse_Coder/
├── morse.py          Command-line tool and Python translator
├── test_morse.py     Automated tests for morse.py
└── web/
    ├── index.html    Website structure (what's on the page)
    ├── style.css     Website looks (colours, layout, dark mode, phones)
    ├── script.js     Website behaviour (translating, sound, menus)
    └── languages.js  Morse code tables for all 18 languages  ← shared by both
```

There are two front ends, a command-line tool and a website, and both read the same code tables:

```
                    web/languages.js
                   (the code tables)
                    /              \
          read as JSON            loaded with <script>
                  /                  \
            morse.py               web/script.js
         (Python, terminal)       (JavaScript, browser)
```

The translation *rules* exist twice: once in Python (`morse.py`) and once in JavaScript (`script.js`). That's because the website runs entirely in the browser, which can't run Python. The two copies follow the same steps in the same order, so if you change how translation works in one, change the other to match.

## 1. The code tables (`web/languages.js`)

This file holds one big object, `MORSE_DATA`, with four parts:

| Part | What it holds |
| ---- | ------------- |
| `latin` | A–Z, shared by every language that uses the Latin alphabet |
| `digits` | 0–9, shared by every language |
| `punctuation` | International punctuation (`.` `,` `?` …), used by most languages |
| `languages` | A list with one entry per language |

Each language entry says:

```js
{
  "id": "de",                 // short code, used by  python morse.py -l de
  "name": "German",           // shown in the menu
  "native": "Deutsch",        // the language's own name, also shown
  "latin": true,              // also use A–Z?
  "letters": { "Ä": ".-.-", "Ö": "---.", "Ü": "..--" },  // its own letters
  "punctuation": "international",  // or its own table (Japanese has one)
  "fold": { ... },            // optional: characters to swap before encoding
  "script": "japanese",       // optional: "japanese" or "korean" special handling
  "dir": "rtl"                // optional: right-to-left (Hebrew, Arabic, Persian)
}
```

When the app starts, it builds a full **encode table** for each language by stacking the pieces:

```
German table =  A–Z  +  Ä Ö Ü  +  0–9  +  international punctuation
Russian table =        А–Я     +  0–9  +  international punctuation
```

It then flips that table to get a **decode table** (code → character). This is why one code can mean different things: in the German decode table `.-.-` is Ä, but in the Russian one it's Я.

> **Why is it a `.js` file and not `.json`?** A browser can't read a separate `.json` file when you open `index.html` by double-clicking it (security rules block it). A `.js` file loaded with a `<script>` tag always works. Python cuts out the JSON part after `const MORSE_DATA =` and reads that.

## 2. Encoding: text → Morse

Take `"Hi there"` in English:

1. **Split into words** on spaces: `["Hi", "there"]`.
2. **Take each character** and turn it into one or more **units**, the things that actually have codes.
   - Upper-case it: `i` → `I` (the tables only list capitals).
   - Apply the language's `fold` swaps, if any.
   - If the result is in the table, that's the unit. **This is the usual case.**
   - If not, try splitting off accents and marks (see "Special cases" below).
   - If it still isn't in the table, keep it anyway. It shows up as `?`.
3. **Look up each unit's code**: `H` → `....`, `I` → `..`.
4. **Join**: codes with one space, words with ` / `.

```
"Hi there"  →  .... .. / - .... . .-. .
```

In code: `encode_words()` / `text_to_morse()` in `morse.py`, and `encode()` in `script.js`.

### Special cases

| Situation | Example | What happens |
| --------- | ------- | ------------ |
| Accent the language doesn't have | Spanish `á` | Unicode splits it into `a` + an accent mark. `A` has a code; the accent is dropped. |
| Character that becomes two | German `ß` | Upper-casing gives `SS`, so it's sent as two letters. |
| Language-specific swaps (`fold`) | Hebrew `ם`, Arabic `٣` | Swapped for the regular letter `מ` / digit `3` before lookup. |
| Japanese voiced kana | `が` | Split into `か` + `゛` (two codes), like Japanese operators do. Katakana (`カ`) is turned into hiragana (`か`) first. |
| Korean syllables | `한` | Split into its letters `ㅎ` `ㅏ` `ㄴ` (three codes). |

The splitting uses Unicode's "NFD" normalisation, which breaks a character into its base letter plus separate marks: `é` → `e` + `´`, `が` → `か` + `゛`.

## 3. Decoding: Morse → text

Take `.... .. / - .... . .-. .`:

1. **Tidy up**: look-alike characters people paste (`·`, `—`) become `.` and `-`.
2. **Split into words** on `/`, and each word into codes on spaces.
3. **Look up each code** in the language's decode table. A code that isn't there becomes `?`.
4. **Join** the characters, with a space between words: `HI THERE`.

Decoding always gives capitals (Morse has no lower case) and the standard letter forms (Hebrew `ם` comes back as `מ`).

### Japanese and Korean

In these two languages several codes can make **one** character, so decoding has an extra step:

- **Japanese**: when a voicing mark (`゛` or `゜`) follows a kana, the two are merged if Unicode has a combined character: `か` + `゛` → `が`.
- **Korean**: the letters are glued back into syllables by `_compose_hangul()` / `composeHangul()`. It reads left to right and builds the longest syllable it can: consonant + vowel + optional final consonant. A consonant is only used as a final if the next letter *isn't* a vowel; otherwise it starts the next syllable.

  ```
  ㅎ ㅏ ㄴ ㄱ ㅜ ㄱ   →   한 국
  ```

  Like real Korean Morse this is sometimes ambiguous, because `ㄱ ㄱ` could be a double consonant `ㄲ` or two separate letters.

  Turning three letters into one syllable uses a formula, because Unicode stores all 11,172 Korean syllables in a fixed order starting at `가`:

  ```
  syllable = 가 + (initial × 21 + vowel) × 28 + final
  ```

## 4. Auto-detect

In Auto mode (website) or with no `-e`/`-d` flag (command line), the app checks the input. If it contains **only** dots, dashes, slashes and spaces (and at least one dot or dash), it's Morse, so it decodes. Anything else is text, so it encodes. See `looks_like_morse()` / `looksLikeMorse()`.

## 5. The website (`web/script.js`)

### On page load

1. `languages.js` runs and defines `MORSE_DATA`.
2. `script.js` builds the per-language tables (`LANGUAGES`).
3. It removes the "translator isn't running" notice. If you ever see that notice, the scripts didn't run.
4. It fills the language menu and restores the language you used last time. The browser's `localStorage` remembers it.
5. `setLanguage()` builds the "Try:" buttons and the reference chart, then calls `render()`.

### Every time something changes

Typing, changing direction or changing language all call **`render()`**, which:

1. Works out the direction (chosen, or auto-detected).
2. Updates the box labels, placeholder text, fonts and text direction (right-to-left for Hebrew, Arabic and Persian).
3. Translates the whole input and redraws the output box. **Each letter gets its own `<span>`**, so it can be highlighted while it plays and show a tooltip.
4. Builds `playSequence`, the list of codes Play will sound, each linked to the span to highlight.
5. Shows a red warning if anything couldn't be translated.

Redoing everything on each keystroke sounds wasteful, but messages are short, so it takes well under a millisecond.

### Playing the sound

Morse timing is counted in **units**, where one unit is the length of a dot:

| Part | Length |
| ---- | ------ |
| Dot | 1 unit |
| Dash | 3 units |
| Gap inside a letter | 1 unit |
| Gap between letters | 3 units |
| Gap between words | 7 units |

At *W* words per minute, a unit lasts `1.2 / W` seconds. This is the standard "PARIS" timing: the word PARIS is exactly 50 units long.

The sound uses the browser's Web Audio API:

```
oscillator (a steady tone at the chosen pitch)  →  gain (a volume switch)  →  speakers
```

When you press Play, `play()` walks through every dot and dash and **schedules** the volume switching on and off at exact times on the audio clock, all in advance. That keeps the rhythm precise even if the page is busy. Each beep fades in and out over 5 milliseconds so it doesn't click.

The lamp and the letter highlighting use ordinary timers set for the same moments. They don't need to be as exact, because eyes are less sensitive to timing than ears.

`stop()` cancels everything: timers, scheduled volume changes and the tone. It's called before any new playback and whenever the output is redrawn.

## 6. The command line (`morse.py`)

`main()` reads the options, then gets the message from one of three places:

1. **Words after the command**: `python morse.py hello`
2. **Piped input**, one line at a time: `Get-Content f.txt | python morse.py`
3. **Otherwise, an interactive prompt** that keeps asking until you enter a blank line

One quirk: Morse code like `-.-` starts with a dash, which normally means "this is an option". `_separate_flags()` sorts the real options (`-l`, `-e`, …) from the message before the arguments are parsed, so `python morse.py -.- ---` works.

On Windows, the output is switched to UTF-8 so Cyrillic, Greek, Japanese and other scripts print correctly.

## 7. The tests (`test_morse.py`)

Run them with:

```powershell
python -m unittest -v
```

They check:

- English encoding and decoding, including spacing and unknown characters
- **Every language's table**: no two letters share a code (that would make decoding ambiguous), and every letter translates back to itself
- Real words in every language, both directions (e.g. `Привет мир`, `がっこう`, `안녕하세요`)
- The command-line options, including Morse that starts with a dash

The tests only cover `morse.py`. The website uses the same tables and steps, but its JavaScript has no automated tests. Check it by hand in a browser after changing `script.js`.

## Common changes

**Add a language:** add an entry to the `languages` list in `web/languages.js`, and a sample sentence to `SAMPLES` in `web/script.js`. Then run the tests, which will flag duplicate codes or letters that don't translate back. It appears in the menu and in `--list-languages` automatically.

**Fix a code:** edit it in `web/languages.js`. Both the website and the command line pick up the change.

**Change colours or fonts:** edit the variables at the top of `web/style.css`. Dark-mode colours are in the `prefers-color-scheme: dark` block just below.

**After changing any website file:** bump the `?v=2` number in the three links in `web/index.html` (e.g. to `?v=3`), so browsers load the new version instead of an old saved copy.
