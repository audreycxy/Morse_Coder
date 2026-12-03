"use strict";

// Morse Coder website logic.
//
// How the page works:
//   1. languages.js (loaded just before this file) defines MORSE_DATA, the
//      code tables for every language.
//   2. On startup this file fills in the language menu and picks the
//      language you used last time (saved in the browser's localStorage).
//   3. Every time you type, change direction or change language, render()
//      re-translates the whole input and redraws the output box.
//   4. Pressing Play schedules every beep in advance with the Web Audio API,
//      plus timers that flash the lamp and highlight each letter in step.
//
// The translation rules here are a JavaScript copy of the ones in morse.py
// (see the comments there for the full explanation, especially for Korean).
// If you change how translation works, change both files.
//
// Sections, top to bottom: language tables, Korean helpers, encode/decode,
// page elements and state, rendering, audio playback, language picker and
// reference keys, copy button, event wiring, startup.

// ---------- Language tables ----------

// Flip an object round: { A: ".-" } -> { ".-": "A" }. Used to build decode tables.
const invert = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [v, k]));

// One entry per language, keyed by its code ("en", "ru", ...). Each gets:
//   table        character -> code (Latin A-Z if used + own letters + digits + punctuation)
//   decodeTable  code -> character
//   punctuation  the punctuation it uses (international, or Japanese's own)
//   fold         character swaps applied before encoding (may be empty)
const LANGUAGES = Object.fromEntries(
  MORSE_DATA.languages.map((l) => {
    const punctuation = !l.punctuation || l.punctuation === "international"
      ? MORSE_DATA.punctuation
      : l.punctuation;
    const table = {
      ...(l.latin ? MORSE_DATA.latin : {}),
      ...l.letters,
      ...MORSE_DATA.digits,
      ...punctuation,
    };
    return [l.id, { ...l, punctuation, table, decodeTable: invert(table), fold: l.fold || {} }];
  })
);

// Example message shown under the input box for each language.
const SAMPLES = {
  en: "Hello, world!", de: "Grüße aus Berlin", fr: "Bonjour à tous", es: "¡Hola, señor!",
  it: "Ciao, città", pl: "Dzień dobry", da: "Blåbærgrød", sv: "Hej på dig",
  is: "Góðan daginn", eo: "Saluton, ĉiuj", ru: "Привет, мир", uk: "Добрий день",
  el: "Καλημέρα", he: "שלום עולם", ar: "مرحبا بالعالم", fa: "سلام دنیا",
  ja: "こんにちは", ko: "안녕하세요",
};

const UNKNOWN = "?"; // shown in place of anything that can't be translated
const isMark = (c) => /\p{M}/u.test(c); // true for accent marks like the ´ in é

// Accept the look-alike dot and dash characters people often paste.
const normalizeMorse = (s) => s.replace(/[·•∙⋅]/g, ".").replace(/[—–−_]/g, "-");

// Auto mode uses this to pick a direction: only dots, dashes, slashes and
// spaces (with at least one dot or dash) means "this is Morse, decode it".
function looksLikeMorse(s) {
  const t = normalizeMorse(s).trim();
  return t.length > 0 && /[.-]/.test(t) && /^[.\-/\s]+$/.test(t);
}

// ---------- Korean: syllables are sent letter by letter ----------
// A syllable like 한 is made of letters ㅎ + ㅏ + ㄴ, and Korean Morse only has
// codes for the letters. Unicode numbers every syllable in order from 가
// (0xAC00), so: syllable = 0xAC00 + (initial * 21 + vowel) * 28 + final,
// using each letter's position in the three lists below.

// Initial consonants, vowels, and final consonants ("" = no final).
const CHO =[..."ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"];
const JUNG = [..."ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"];
const JONG = ["", ..."ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ"];
// Double and compound letters have no code of their own; they are sent as parts.
const KO_SPLIT = {
  ㄲ: "ㄱㄱ", ㄸ: "ㄷㄷ", ㅃ: "ㅂㅂ", ㅆ: "ㅅㅅ", ㅉ: "ㅈㅈ",
  ㄳ: "ㄱㅅ", ㄵ: "ㄴㅈ", ㄶ: "ㄴㅎ", ㄺ: "ㄹㄱ", ㄻ: "ㄹㅁ", ㄼ: "ㄹㅂ",
  ㄽ: "ㄹㅅ", ㄾ: "ㄹㅌ", ㄿ: "ㄹㅍ", ㅀ: "ㄹㅎ", ㅄ: "ㅂㅅ",
  ㅒ: "ㅑㅣ", ㅖ: "ㅕㅣ", ㅘ: "ㅗㅏ", ㅙ: "ㅗㅐ", ㅚ: "ㅗㅣ",
  ㅝ: "ㅜㅓ", ㅞ: "ㅜㅔ", ㅟ: "ㅜㅣ", ㅢ: "ㅡㅣ",
};
// The reverse direction, for decoding: which pairs of letters join back up.
const KO_DOUBLE_INITIAL = { ㄱ: "ㄲ", ㄷ: "ㄸ", ㅂ: "ㅃ", ㅅ: "ㅆ", ㅈ: "ㅉ" };
const KO_VOWEL_JOIN = {
  ㅑㅣ: "ㅒ", ㅕㅣ: "ㅖ", ㅗㅏ: "ㅘ", ㅗㅐ: "ㅙ", ㅗㅣ: "ㅚ",
  ㅜㅓ: "ㅝ", ㅜㅔ: "ㅞ", ㅜㅣ: "ㅟ", ㅡㅣ: "ㅢ",
};
const KO_FINAL_JOIN = {
  ㄱㄱ: "ㄲ", ㄱㅅ: "ㄳ", ㄴㅈ: "ㄵ", ㄴㅎ: "ㄶ", ㄹㄱ: "ㄺ", ㄹㅁ: "ㄻ", ㄹㅂ: "ㄼ",
  ㄹㅅ: "ㄽ", ㄹㅌ: "ㄾ", ㄹㅍ: "ㄿ", ㄹㅎ: "ㅀ", ㅂㅅ: "ㅄ", ㅅㅅ: "ㅆ",
};
const KO_CONSONANTS = new Set("ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ");
const KO_VOWELS = new Set("ㅏㅑㅓㅕㅗㅛㅜㅠㅡㅣㅐㅔ");

// 한 -> ["ㅎ", "ㅏ", "ㄴ"], 까 -> ["ㄱ", "ㄱ", "ㅏ"]
function splitHangul(char) {
  const code = char.codePointAt(0) - 0xac00; // position among the 11,172 syllables
  const parts = code >= 0 && code < 11172
    ? [CHO[Math.floor(code / 588)], JUNG[Math.floor((code % 588) / 28)], JONG[code % 28]]
    : [char];
  return parts.flatMap((p) => [...(KO_SPLIT[p] ?? p)]);
}

// Rebuild syllables from decoded letters: ㅎ ㅏ ㄴ ㄱ ㅜ ㄱ -> 한국.
// Goes left to right building the longest syllable it can. A consonant only
// becomes a final if the next letter is NOT a vowel (otherwise it starts the
// next syllable). Returns glyphs: { text, codes it came from, unknown? }.
function composeHangul(tokens) {
  const glyphs = [];
  const at = (k) => (k < tokens.length ? tokens[k].ch : null); // letter at k, or null past the end
  let i = 0;
  while (i < tokens.length) {
    const { code, ch } = tokens[i];
    // Not a Korean letter, or a vowel on its own: keep it as it is.
    if (ch == null) { glyphs.push({ text: UNKNOWN, codes: [code], unknown: true }); i++; continue; }
    if (!KO_CONSONANTS.has(ch)) { glyphs.push({ text: ch, codes: [code] }); i++; continue; }

    // Initial consonant (two identical ones before a vowel make a double: ㄱㄱㅏ -> 까).
    let initial = ch;
    let k = i + 1;
    if (at(k) === ch && KO_DOUBLE_INITIAL[ch] && KO_VOWELS.has(at(k + 1))) {
      initial = KO_DOUBLE_INITIAL[ch];
      k++;
    }
    if (!KO_VOWELS.has(at(k))) { glyphs.push({ text: ch, codes: [code] }); i++; continue; }

    // Vowel, maybe joined with a second one (ㅗ + ㅏ -> ㅘ).
    let vowel = at(k++);
    if (KO_VOWEL_JOIN[vowel + at(k)]) vowel = KO_VOWEL_JOIN[vowel + at(k++)];

    // Optional final consonant(s).
    let final = "";
    if (KO_CONSONANTS.has(at(k)) && !KO_VOWELS.has(at(k + 1))) {
      final = at(k++);
      if (KO_FINAL_JOIN[final + at(k)] && !KO_VOWELS.has(at(k + 1))) final = KO_FINAL_JOIN[final + at(k++)];
    }

    // Combine the three parts into one syllable character.
    const index = (CHO.indexOf(initial) * 21 + JUNG.indexOf(vowel)) * 28 + JONG.indexOf(final);
    glyphs.push({ text: String.fromCodePoint(0xac00 + index), codes: tokens.slice(i, k).map((t) => t.code) });
    i = k;
  }
  return glyphs;
}

// ---------- Encoding and decoding ----------
// One input character can become several codes ("units"):
//   é in Spanish -> E (accent dropped)    が -> か + ゛    한 -> ㅎ ㅏ ㄴ
// so encoding keeps track of which units came from which character. That
// lets the output show a tooltip like "が → ゛" on each code.

// Katakana -> hiragana (カ -> か): the two Unicode blocks are 0x60 apart.
const toHiragana = (c) => (c >= "ァ" && c <= "ヶ" ? String.fromCodePoint(c.codePointAt(0) - 0x60) : c);

// Upper-case and apply the language's swaps (e.g. Hebrew ם -> מ, Arabic ٣ -> 3).
function prepare(s, lang) {
  return [...s.toUpperCase()]
    .map((c) => {
      if (lang.script === "japanese") c = toHiragana(c);
      return lang.fold[c] ?? c;
    })
    .join("");
}

/** One input character -> the table entries it is sent as (unknowns kept as-is). */
function unitsFor(char, lang) {
  if (lang.script === "korean" && ((char >= "가" && char <= "힣") || KO_SPLIT[char])) {
    return splitHangul(char);
  }
  const units = [];
  for (const c of prepare(char, lang)) {
    if (lang.table[c]) { units.push(c); continue; } // the usual case
    // Not in the table. "NFD" splits a character into base letter + marks
    // (é -> e + ´, が -> か + ゛). Keep parts that have codes, drop leftover
    // accent marks, and keep anything else so it shows up as "?".
    for (const d of prepare(c.normalize("NFD"), lang)) {
      if (lang.table[d]) units.push(d);
      else if (!isMark(d)) units.push(d);
    }
  }
  return units;
}

/**
 * Text -> words of glyphs: { char, units: [{ unit, code|null }] }
 * e.g. "Hi" -> [[{ char: "H", units: [{ unit: "H", code: "...." }] }, { char: "i", ... }]]
 */
function encode(text, lang) {
  // "NFC" joins a letter with a separately typed accent (e + ´ -> é) first.
  return text.normalize("NFC").split(/\s+/).filter(Boolean).map((word) =>
    [...word].map((char) => ({
      char,
      units: unitsFor(char, lang).map((unit) => ({ unit, code: lang.table[unit] ?? null })),
    }))
  );
}

/**
 * Morse -> words of glyphs: { text, codes: [...], unknown }
 * Usually one code makes one character, but in Japanese and Korean several
 * codes can make one (か + ゛ -> が), so each glyph lists all its codes.
 */
function decode(morse, lang) {
  return normalizeMorse(morse).trim().split("/") // "/" separates words
    .map((word) => word.trim().split(/\s+/).filter(Boolean)) // spaces separate letters
    .filter((codes) => codes.length)
    .map((codes) => {
      // Look up each code; null means it isn't a letter in this language.
      const tokens = codes.map((code) => ({ code, ch: lang.decodeTable[code] ?? null }));
      if (lang.script === "korean") return composeHangul(tokens);
      const glyphs = [];
      for (const { code, ch } of tokens) {
        if (ch == null) { glyphs.push({ text: UNKNOWN, codes: [code], unknown: true }); continue; }
        // Japanese: a voicing mark joins the kana before it, if Unicode has
        // a combined character for that pair.
        const prev = glyphs[glyphs.length - 1];
        if (lang.script === "japanese" && (ch === "゛" || ch === "゜") && prev && !prev.unknown) {
          const merged = (prev.text + (ch === "゛" ? "゙" : "゚")).normalize("NFC");
          if ([...merged].length === 1) { prev.text = merged; prev.codes.push(code); continue; }
        }
        glyphs.push({ text: ch, codes: [code] });
      }
      return glyphs;
    });
}

// ---------- Page elements and state ----------
const $ = (id) => document.getElementById(id); // shorthand for finding an element by id
const input = $("input");
const output = $("output");
const inputLabel = $("input-label");
const outputLabel = $("output-label");
const detected = $("detected");
const warning = $("warning");
const playBtn = $("play");
const playLabel = $("play-label");
const lamp = $("lamp");
const wpm = $("wpm");
const pitch = $("pitch");
const copyBtn = $("copy");
const languageSelect = $("language");
const modeButtons = document.querySelectorAll(".segmented button");

// What the page currently shows. render() updates the last two.
let mode = "auto";       // "auto", "encode" (text -> Morse) or "decode" (Morse -> text)
let lang = LANGUAGES.en; // the selected language
let plainOutput = "";    // the translation as plain text, for Copy and Swap
let playSequence = [];   // what Play will sound: [[{ code, el }]], one inner array per word,
                         // where el is the element to highlight while that code plays

// The direction actually in use: the chosen one, or the auto-detected one.
const direction = () =>
  mode !== "auto" ? mode : looksLikeMorse(input.value) ? "decode" : "encode";

// Create an element, e.g. el("span", "sym", ".-") -> <span class="sym">.-</span>.
// Text is set with textContent, so typed input can never inject HTML.
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

// ---------- Rendering ----------
// Re-translate the input and redraw everything that depends on it. Runs on
// every keystroke; messages are short, so redoing it all is instant.
function render() {
  stop(); // the old output is about to be replaced, so stop any playback
  const dir = direction();
  const value = input.value;
  const isDecode = dir === "decode";
  const rtl = lang.dir === "rtl";

  // Labels, placeholder, fonts and text direction for the current mode.
  inputLabel.textContent = isDecode ? "Morse" : `Text · ${lang.native}`;
  outputLabel.textContent = isDecode ? `Text · ${lang.native}` : "Morse";
  input.placeholder = isDecode
    ? "Enter dots and dashes, e.g. ... --- ..."
    : `Type a message in ${lang.name}…`;
  input.classList.toggle("is-morse", isDecode);
  output.classList.toggle("is-morse", !isDecode);
  input.dir = isDecode ? "ltr" : "auto";
  output.dir = isDecode ? (rtl ? "rtl" : "auto") : "ltr";
  detected.textContent = mode === "auto" && value.trim()
    ? `Detected ${isDecode ? "Morse code" : "plain text"}`
    : "";

  // Rebuild the output from scratch. Each letter gets its own <span> so it
  // can be highlighted during playback and show a tooltip.
  output.replaceChildren();
  playSequence = [];
  const unknown = []; // things that couldn't be translated, for the warning line

  if (isDecode) {
    // Morse -> text: one span per output character ("ch").
    const words = decode(value, lang);
    words.forEach((word, wi) => {
      if (wi > 0) output.append(" ");
      const playWord = [];
      for (const glyph of word) {
        const span = el("span", "ch", glyph.text);
        span.title = glyph.codes.join(" ");
        if (glyph.unknown) {
          span.classList.add("unk");
          span.title = `“${glyph.codes[0]}” isn't a letter in ${lang.name} Morse`;
          unknown.push(glyph.codes[0]);
        } else {
          // Every code that made this character highlights the same span.
          glyph.codes.forEach((code) => playWord.push({ code, el: span }));
        }
        output.append(span);
      }
      if (playWord.length) playSequence.push(playWord);
    });
    plainOutput = words.map((w) => w.map((g) => g.text).join("")).join(" ");
    if (!words.length) output.append(el("span", "placeholder", "Translation appears here"));
  } else {
    // Text -> Morse: one span per code ("sym"), with " / " between words.
    const words = encode(value, lang);
    const codes = [];
    words.forEach((word, wi) => {
      if (wi > 0) output.append(el("span", "sep", " / "));
      const playWord = [];
      const wordCodes = [];
      for (const glyph of word) {
        for (const { unit, code } of glyph.units) {
          if (wordCodes.length) output.append(" ");
          const span = el("span", "sym", code ?? UNKNOWN);
          span.title = glyph.char === unit ? glyph.char : `${glyph.char} → ${unit}`;
          if (code) {
            playWord.push({ code, el: span });
          } else {
            span.classList.add("unk");
            span.title = `No ${lang.name} Morse code for “${unit}”`;
            unknown.push(unit);
          }
          wordCodes.push(code ?? UNKNOWN);
          output.append(span);
        }
      }
      codes.push(wordCodes.join(" "));
      if (playWord.length) playSequence.push(playWord);
    });
    plainOutput = codes.join(" / ");
    if (!words.length) output.append(el("span", "placeholder", "Translation appears here"));
  }

  // Red warning line listing anything untranslatable (each item once).
  const unique = [...new Set(unknown)];
  warning.hidden = unique.length === 0;
  if (unique.length) {
    warning.textContent = isDecode
      ? `Not a letter in ${lang.name} Morse: ${unique.join("  ")} (shown as ?)`
      : `No ${lang.name} Morse code for: ${unique.join(" ")} (shown as ?)`;
  }

  playBtn.disabled = playSequence.length === 0;
}

// Called by the Auto / Text → Morse / Morse → Text buttons.
function setMode(next) {
  mode = next;
  modeButtons.forEach((b) => b.setAttribute("aria-checked", String(b.dataset.mode === mode)));
  render();
}

// Called by the language menu (and once at startup). Falls back to English
// for an unknown id, e.g. nothing saved yet.
function setLanguage(id) {
  lang = LANGUAGES[id] ?? LANGUAGES.en;
  languageSelect.value = lang.id;
  // Lets style.css pick a font that suits the script (see data-script there).
  document.documentElement.dataset.script = lang.script ?? (lang.latin ? "latin" : "other");
  // Remember the choice for next visit. Wrapped in try because some browsers block storage.
  try { localStorage.setItem("morse-language", lang.id); } catch { /* storage unavailable */ }
  buildExamples();
  buildKeys();
  render();
}

// ---------- Audio playback ----------
// Morse timing is measured in "units" (the length of one dot):
//   dot = 1 unit, dash = 3, gap inside a letter = 1,
//   gap between letters = 3, gap between words = 7.
// At W words per minute, one unit is 1.2 / W seconds (the standard
// "PARIS" timing, since the word PARIS is exactly 50 units long).
//
// Sound: an oscillator makes a constant tone, and a gain (volume) node
// switches it on and off. All the on/off points are scheduled up front on
// the audio clock, which is far more accurate than timers. Timers are used
// only for the visuals (lamp and highlight), which don't need to be exact.

let audioCtx = null; // created on the first Play (browsers require a click first)
let current = null;  // the playback in progress: { osc, gain, timers, highlighted, button }

// Play a sequence of words of { code, el }. `button` says who started it:
// the Play button, or a reference key (which plays its own single letter).
function play(sequence, { button = playBtn } = {}) {
  stop();
  if (!sequence.length) return;
  audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
  audioCtx.resume();

  // oscillator (tone) -> gain (volume switch) -> speakers
  const ctx = audioCtx;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = Number(pitch.value);
  gain.gain.value = 0;
  osc.connect(gain).connect(ctx.destination);

  const unit = 1.2 / Number(wpm.value); // seconds per dot (PARIS standard)
  const volume = 0.25;
  const ramp = 0.005; // softens each beep so it doesn't click
  const timers = [];
  const state = { osc, gain, timers, highlighted: null, button };
  // Run fn when the audio clock reaches `time` (in seconds).
  const at = (time, fn) =>
    timers.push(setTimeout(fn, Math.max(0, (time - ctx.currentTime) * 1000)));
  const highlight = (node) => {
    if (state.highlighted !== node) state.highlighted?.classList.remove("active");
    node?.classList.add("active");
    state.highlighted = node;
  };

  // Walk through every symbol, moving the time cursor `t` forward as we go.
  let t = ctx.currentTime + 0.08; // small delay so the first beep isn't cut off
  sequence.forEach((word, wi) => {
    if (wi > 0) t += 4 * unit; // word gap = 7 units (3 already added after the letter)
    word.forEach((letter, li) => {
      if (li > 0) t += 2 * unit; // letter gap = 3 units (1 already added)
      at(t, () => highlight(letter.el));
      for (const symbol of letter.code) {
        const d = (symbol === "." ? 1 : 3) * unit; // beep length
        // Volume: fade up quickly, hold, fade down quickly.
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(volume, t + ramp);
        gain.gain.setValueAtTime(volume, t + d - ramp);
        gain.gain.linearRampToValueAtTime(0, t + d);
        at(t, () => lamp.classList.add("on"));
        at(t + d, () => lamp.classList.remove("on"));
        t += d + unit; // gap between symbols = 1 unit
      }
    });
  });

  osc.start();
  osc.stop(t + 0.1); // the tone ends just after the last beep
  at(t, stop);       // tidy up the visuals at the end
  current = state;
  if (button === playBtn) {
    playBtn.classList.add("playing");
    playLabel.textContent = "Stop";
  }
}

// Stop playback now: cancel timers, silence the tone, reset the visuals.
// Safe to call when nothing is playing.
function stop() {
  if (!current) return;
  const { osc, gain, timers, highlighted } = current;
  timers.forEach(clearTimeout);
  const now = audioCtx.currentTime;
  gain.gain.cancelScheduledValues(now);
  gain.gain.setTargetAtTime(0, now, 0.005);
  try { osc.stop(now + 0.05); } catch { /* already stopped */ }
  highlighted?.classList.remove("active");
  lamp.classList.remove("on");
  playBtn.classList.remove("playing");
  playLabel.textContent = "Play";
  current = null;
}

// True while the whole message is playing (not just a reference key).
const isPlayingMessage = () => current?.button === playBtn;

// ---------- Language picker, examples and reference keys ----------

// Fill the language menu, e.g. "Russian · Русский".
function buildLanguagePicker() {
  languageSelect.replaceChildren();
  for (const l of Object.values(LANGUAGES)) {
    const option = el("option", null, l.name.includes(l.native) ? l.name : `${l.name} · ${l.native}`);
    option.value = l.id;
    languageSelect.append(option);
  }
}

// The "Try:" buttons under the input: SOS, a sample sentence in the current
// language, and that same sentence in Morse (shortened for the label).
function buildExamples() {
  const container = $("examples");
  container.replaceChildren(el("span", null, "Try:"));
  const sample = SAMPLES[lang.id] ?? "SOS";
  const sampleMorse = encode(sample, lang)
    .map((w) => w.flatMap((g) => g.units.map((u) => u.code ?? UNKNOWN)).join(" "))
    .join(" / ");
  const shortMorse = sampleMorse.length > 18 ? `${sampleMorse.slice(0, 16).trim()} …` : sampleMorse;
  for (const [label, value] of [["SOS", "SOS"], [sample, sample], [shortMorse, sampleMorse]]) {
    if (!lang.latin && value === "SOS") continue; // SOS only exists in Latin-letter Morse
    const chip = el("button", "chip", label);
    chip.type = "button";
    chip.title = value;
    chip.addEventListener("click", () => {
      input.value = value;
      if (mode !== "auto") setMode(looksLikeMorse(value) ? "decode" : "encode");
      else render();
    });
    container.append(chip);
  }
}

// The clickable reference chart. Latin-alphabet languages show their extra
// letters first, then A-Z; other languages show their own alphabet. Every
// language then shows numbers and punctuation.
function buildKeys() {
  const container = $("ref-groups");
  container.replaceChildren();
  const groups = lang.latin
    ? [
        Object.keys(lang.letters).length && [`${lang.name} letters`, lang.letters],
        ["Letters", MORSE_DATA.latin],
      ]
    : [["Letters", lang.letters]];
  groups.push(["Numbers", MORSE_DATA.digits], ["Punctuation", lang.punctuation]);

  $("ref-title").textContent = `${lang.name} reference`;
  for (const group of groups.filter(Boolean)) {
    const [title, entries] = group;
    const keys = el("div", "keys");
    keys.dir = lang.dir === "rtl" && title === "Letters" ? "rtl" : "ltr";
    for (const [char, code] of Object.entries(entries)) {
      const key = el("button", "key");
      key.type = "button";
      // Screen readers say "A: dot dash" instead of reading ".-" literally.
      key.setAttribute("aria-label", `${char}: ${code.replace(/\./g, "dot ").replace(/-/g, "dash ")}`);
      key.append(el("span", "k-char", char), el("span", "k-code", code));
      key.addEventListener("click", () => insertFromKey(char, code, key));
      keys.append(key);
    }
    container.append(el("h3", null, title), keys);
  }
}

// Clicking a reference key: add it at the cursor, then play its sound. When
// you're writing Morse it adds the code (with a space before it if needed);
// when you're writing text it adds the character.
function insertFromKey(char, code, key) {
  let insert = char;
  if (direction() === "decode") {
    const before = input.value.slice(0, input.selectionStart);
    insert = (before && !/[\s/]$/.test(before) ? " " : "") + code;
  }
  input.setRangeText(insert, input.selectionStart, input.selectionEnd, "end");
  render();
  play([[{ code, el: key }]], { button: key });
}

// ---------- Copy ----------
async function copyOutput() {
  if (!plainOutput) return;
  try {
    await navigator.clipboard.writeText(plainOutput);
  } catch {
    // Older browsers, or pages opened as a file, may block the clipboard API.
    // Fall back to selecting text in a temporary box and copying that.
    const tmp = el("textarea");
    tmp.value = plainOutput;
    document.body.append(tmp);
    tmp.select();
    document.execCommand("copy");
    tmp.remove();
  }
  copyBtn.textContent = "Copied";
  setTimeout(() => (copyBtn.textContent = "Copy"), 1500);
}

// ---------- Wiring: connect buttons and inputs to the functions above ----------
input.addEventListener("input", render); // re-translate on every keystroke
modeButtons.forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
languageSelect.addEventListener("change", () => setLanguage(languageSelect.value));

$("clear").addEventListener("click", () => {
  input.value = "";
  render();
  input.focus();
});

// Swap: the translation becomes the new input, and the direction flips.
$("swap").addEventListener("click", () => {
  if (!plainOutput) return;
  input.value = plainOutput;
  if (mode !== "auto") setMode(mode === "encode" ? "decode" : "encode");
  else render();
  input.focus();
});

copyBtn.addEventListener("click", copyOutput);
playBtn.addEventListener("click", () => (isPlayingMessage() ? stop() : play(playSequence)));

// Keep the "18 WPM" / "600 Hz" labels next to the sliders up to date.
wpm.addEventListener("input", () => ($("wpm-value").textContent = `${wpm.value} WPM`));
pitch.addEventListener("input", () => ($("pitch-value").textContent = `${pitch.value} Hz`));

// Keyboard shortcuts: Ctrl+Enter (Cmd+Enter on Mac) plays or stops, Esc stops.
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    isPlayingMessage() ? stop() : play(playSequence);
  } else if (e.key === "Escape") {
    stop();
  }
});

// ---------- Startup ----------
// If this line runs, scripts are working, so remove the "not running" notice.
$("no-script").remove();
buildLanguagePicker();
// Restore the last language used (setLanguage also draws the page for the first time).
let saved = null;
try { saved = localStorage.getItem("morse-language"); } catch { /* storage unavailable */ }
setLanguage(saved);
