"use strict";

// Translation rules mirror morse.py. Code tables come from languages.js.

// ---------- Language tables ----------
const invert = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [v, k]));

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

const SAMPLES = {
  en: "Hello, world!", de: "Grüße aus Berlin", fr: "Bonjour à tous", es: "¡Hola, señor!",
  it: "Ciao, città", pl: "Dzień dobry", da: "Blåbærgrød", sv: "Hej på dig",
  is: "Góðan daginn", eo: "Saluton, ĉiuj", ru: "Привет, мир", uk: "Добрий день",
  el: "Καλημέρα", he: "שלום עולם", ar: "مرحبا بالعالم", fa: "سلام دنیا",
  ja: "こんにちは", ko: "안녕하세요",
};

const UNKNOWN = "?";
const isMark = (c) => /\p{M}/u.test(c);

// Accept the look-alike dot and dash characters people often paste.
const normalizeMorse = (s) => s.replace(/[·•∙⋅]/g, ".").replace(/[—–−_]/g, "-");

function looksLikeMorse(s) {
  const t = normalizeMorse(s).trim();
  return t.length > 0 && /[.-]/.test(t) && /^[.\-/\s]+$/.test(t);
}

// ---------- Korean: syllables are sent letter by letter ----------
const CHO = [..."ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"];
const JUNG = [..."ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"];
const JONG = ["", ..."ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ"];
const KO_SPLIT = {
  ㄲ: "ㄱㄱ", ㄸ: "ㄷㄷ", ㅃ: "ㅂㅂ", ㅆ: "ㅅㅅ", ㅉ: "ㅈㅈ",
  ㄳ: "ㄱㅅ", ㄵ: "ㄴㅈ", ㄶ: "ㄴㅎ", ㄺ: "ㄹㄱ", ㄻ: "ㄹㅁ", ㄼ: "ㄹㅂ",
  ㄽ: "ㄹㅅ", ㄾ: "ㄹㅌ", ㄿ: "ㄹㅍ", ㅀ: "ㄹㅎ", ㅄ: "ㅂㅅ",
  ㅒ: "ㅑㅣ", ㅖ: "ㅕㅣ", ㅘ: "ㅗㅏ", ㅙ: "ㅗㅐ", ㅚ: "ㅗㅣ",
  ㅝ: "ㅜㅓ", ㅞ: "ㅜㅔ", ㅟ: "ㅜㅣ", ㅢ: "ㅡㅣ",
};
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

function splitHangul(char) {
  const code = char.codePointAt(0) - 0xac00;
  const parts = code >= 0 && code < 11172
    ? [CHO[Math.floor(code / 588)], JUNG[Math.floor((code % 588) / 28)], JONG[code % 28]]
    : [char];
  return parts.flatMap((p) => [...(KO_SPLIT[p] ?? p)]);
}

function composeHangul(tokens) {
  const glyphs = [];
  const at = (k) => (k < tokens.length ? tokens[k].ch : null);
  let i = 0;
  while (i < tokens.length) {
    const { code, ch } = tokens[i];
    if (ch == null) { glyphs.push({ text: UNKNOWN, codes: [code], unknown: true }); i++; continue; }
    if (!KO_CONSONANTS.has(ch)) { glyphs.push({ text: ch, codes: [code] }); i++; continue; }
    let initial = ch;
    let k = i + 1;
    if (at(k) === ch && KO_DOUBLE_INITIAL[ch] && KO_VOWELS.has(at(k + 1))) {
      initial = KO_DOUBLE_INITIAL[ch];
      k++;
    }
    if (!KO_VOWELS.has(at(k))) { glyphs.push({ text: ch, codes: [code] }); i++; continue; }
    let vowel = at(k++);
    if (KO_VOWEL_JOIN[vowel + at(k)]) vowel = KO_VOWEL_JOIN[vowel + at(k++)];
    let final = "";
    if (KO_CONSONANTS.has(at(k)) && !KO_VOWELS.has(at(k + 1))) {
      final = at(k++);
      if (KO_FINAL_JOIN[final + at(k)] && !KO_VOWELS.has(at(k + 1))) final = KO_FINAL_JOIN[final + at(k++)];
    }
    const index = (CHO.indexOf(initial) * 21 + JUNG.indexOf(vowel)) * 28 + JONG.indexOf(final);
    glyphs.push({ text: String.fromCodePoint(0xac00 + index), codes: tokens.slice(i, k).map((t) => t.code) });
    i = k;
  }
  return glyphs;
}

// ---------- Encoding and decoding ----------
const toHiragana = (c) => (c >= "ァ" && c <= "ヶ" ? String.fromCodePoint(c.codePointAt(0) - 0x60) : c);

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
    if (lang.table[c]) { units.push(c); continue; }
    // Not in the table: try without accents (é -> E), or split off
    // Japanese voicing marks (が -> か + ゛).
    for (const d of prepare(c.normalize("NFD"), lang)) {
      if (lang.table[d]) units.push(d);
      else if (!isMark(d)) units.push(d);
    }
  }
  return units;
}

/** Text -> words of glyphs: { char, units: [{ unit, code|null }] } */
function encode(text, lang) {
  return text.normalize("NFC").split(/\s+/).filter(Boolean).map((word) =>
    [...word].map((char) => ({
      char,
      units: unitsFor(char, lang).map((unit) => ({ unit, code: lang.table[unit] ?? null })),
    }))
  );
}

/** Morse -> words of glyphs: { text, codes: [...], unknown } */
function decode(morse, lang) {
  return normalizeMorse(morse).trim().split("/")
    .map((word) => word.trim().split(/\s+/).filter(Boolean))
    .filter((codes) => codes.length)
    .map((codes) => {
      const tokens = codes.map((code) => ({ code, ch: lang.decodeTable[code] ?? null }));
      if (lang.script === "korean") return composeHangul(tokens);
      const glyphs = [];
      for (const { code, ch } of tokens) {
        if (ch == null) { glyphs.push({ text: UNKNOWN, codes: [code], unknown: true }); continue; }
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

// ---------- Elements ----------
const $ = (id) => document.getElementById(id);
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

let mode = "auto";
let lang = LANGUAGES.en;
let plainOutput = "";
let playSequence = []; // [[{ code, el }]] - one inner array per word

const direction = () =>
  mode !== "auto" ? mode : looksLikeMorse(input.value) ? "decode" : "encode";

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

// ---------- Rendering ----------
function render() {
  stop();
  const dir = direction();
  const value = input.value;
  const isDecode = dir === "decode";
  const rtl = lang.dir === "rtl";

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

  output.replaceChildren();
  playSequence = [];
  const unknown = [];

  if (isDecode) {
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
          glyph.codes.forEach((code) => playWord.push({ code, el: span }));
        }
        output.append(span);
      }
      if (playWord.length) playSequence.push(playWord);
    });
    plainOutput = words.map((w) => w.map((g) => g.text).join("")).join(" ");
    if (!words.length) output.append(el("span", "placeholder", "Translation appears here"));
  } else {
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

  const unique = [...new Set(unknown)];
  warning.hidden = unique.length === 0;
  if (unique.length) {
    warning.textContent = isDecode
      ? `Not a letter in ${lang.name} Morse: ${unique.join("  ")} (shown as ?)`
      : `No ${lang.name} Morse code for: ${unique.join(" ")} (shown as ?)`;
  }

  playBtn.disabled = playSequence.length === 0;
}

function setMode(next) {
  mode = next;
  modeButtons.forEach((b) => b.setAttribute("aria-checked", String(b.dataset.mode === mode)));
  render();
}

function setLanguage(id) {
  lang = LANGUAGES[id] ?? LANGUAGES.en;
  languageSelect.value = lang.id;
  document.documentElement.dataset.script = lang.script ?? (lang.latin ? "latin" : "other");
  try { localStorage.setItem("morse-language", lang.id); } catch { /* storage unavailable */ }
  buildExamples();
  buildKeys();
  render();
}

// ---------- Audio playback ----------
let audioCtx = null;
let current = null; // { osc, gain, timers, highlighted, button }

function play(sequence, { button = playBtn } = {}) {
  stop();
  if (!sequence.length) return;
  audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
  audioCtx.resume();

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
  const at = (time, fn) =>
    timers.push(setTimeout(fn, Math.max(0, (time - ctx.currentTime) * 1000)));
  const highlight = (node) => {
    if (state.highlighted !== node) state.highlighted?.classList.remove("active");
    node?.classList.add("active");
    state.highlighted = node;
  };

  let t = ctx.currentTime + 0.08;
  sequence.forEach((word, wi) => {
    if (wi > 0) t += 4 * unit; // word gap = 7 units (3 already added after the letter)
    word.forEach((letter, li) => {
      if (li > 0) t += 2 * unit; // letter gap = 3 units (1 already added)
      at(t, () => highlight(letter.el));
      for (const symbol of letter.code) {
        const d = (symbol === "." ? 1 : 3) * unit;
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
  osc.stop(t + 0.1);
  at(t, stop);
  current = state;
  if (button === playBtn) {
    playBtn.classList.add("playing");
    playLabel.textContent = "Stop";
  }
}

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

const isPlayingMessage = () => current?.button === playBtn;

// ---------- Language picker, examples and reference keys ----------
function buildLanguagePicker() {
  languageSelect.replaceChildren();
  for (const l of Object.values(LANGUAGES)) {
    const option = el("option", null, l.name.includes(l.native) ? l.name : `${l.name} · ${l.native}`);
    option.value = l.id;
    languageSelect.append(option);
  }
}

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
      key.setAttribute("aria-label", `${char}: ${code.replace(/\./g, "dot ").replace(/-/g, "dash ")}`);
      key.append(el("span", "k-char", char), el("span", "k-code", code));
      key.addEventListener("click", () => insertFromKey(char, code, key));
      keys.append(key);
    }
    container.append(el("h3", null, title), keys);
  }
}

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

// ---------- Wiring ----------
input.addEventListener("input", render);
modeButtons.forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
languageSelect.addEventListener("change", () => setLanguage(languageSelect.value));

$("clear").addEventListener("click", () => {
  input.value = "";
  render();
  input.focus();
});

$("swap").addEventListener("click", () => {
  if (!plainOutput) return;
  input.value = plainOutput;
  if (mode !== "auto") setMode(mode === "encode" ? "decode" : "encode");
  else render();
  input.focus();
});

copyBtn.addEventListener("click", copyOutput);
playBtn.addEventListener("click", () => (isPlayingMessage() ? stop() : play(playSequence)));

wpm.addEventListener("input", () => ($("wpm-value").textContent = `${wpm.value} WPM`));
pitch.addEventListener("input", () => ($("pitch-value").textContent = `${pitch.value} Hz`));

document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    isPlayingMessage() ? stop() : play(playSequence);
  } else if (e.key === "Escape") {
    stop();
  }
});

$("no-script").remove();
buildLanguagePicker();
let saved = null;
try { saved = localStorage.getItem("morse-language"); } catch { /* storage unavailable */ }
setLanguage(saved);
