"""Morse_Coder: translate between plain text and Morse code in many languages.

Conventions:
    - Letters are separated by a single space.
    - Words are separated by " / ".

The code tables live in web/languages.js, which the website also uses.
Run `python morse.py --help` for command-line usage.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path

DATA_FILE = Path(__file__).resolve().parent / "web" / "languages.js"
DEFAULT_LANGUAGE = "en"
UNKNOWN = "?"  # Placeholder shown in place of characters that can't be translated
_MORSE_CHARS = set(".-/ \t\r\n")


# ---------------------------------------------------------------------------
# Language tables
# ---------------------------------------------------------------------------

@dataclass
class Language:
    id: str
    name: str
    native: str
    encode_table: dict[str, str]
    fold: dict[str, str] = field(default_factory=dict)
    script: str | None = None
    rtl: bool = False

    @property
    def decode_table(self) -> dict[str, str]:
        return {code: char for char, code in self.encode_table.items()}


def _load_languages() -> dict[str, Language]:
    text = DATA_FILE.read_text(encoding="utf-8")
    match = re.search(r"^const MORSE_DATA = (\{.*\});\s*$", text, re.S | re.M)
    if not match:
        raise RuntimeError(f"Could not find MORSE_DATA in {DATA_FILE}")
    data = json.loads(match.group(1))

    languages = {}
    for entry in data["languages"]:
        table: dict[str, str] = {}
        if entry["latin"]:
            table.update(data["latin"])
        table.update(entry["letters"])
        table.update(data["digits"])
        punctuation = entry.get("punctuation", "international")
        table.update(data["punctuation"] if punctuation == "international" else punctuation)
        languages[entry["id"]] = Language(
            id=entry["id"],
            name=entry["name"],
            native=entry["native"],
            encode_table=table,
            fold=entry.get("fold", {}),
            script=entry.get("script"),
            rtl=entry.get("dir") == "rtl",
        )
    return languages


LANGUAGES: dict[str, Language] = _load_languages()

# International (English) tables, kept for convenience.
TEXT_TO_MORSE: dict[str, str] = LANGUAGES[DEFAULT_LANGUAGE].encode_table
MORSE_TO_TEXT: dict[str, str] = LANGUAGES[DEFAULT_LANGUAGE].decode_table


def get_language(language: str | Language) -> Language:
    if isinstance(language, Language):
        return language
    try:
        return LANGUAGES[language]
    except KeyError:
        known = ", ".join(LANGUAGES)
        raise ValueError(f"Unknown language {language!r}. Choose one of: {known}") from None


# ---------------------------------------------------------------------------
# Korean: Hangul syllables are sent letter by letter (jamo)
# ---------------------------------------------------------------------------

_CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"
_JUNG = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"
_JONG = ["", "ㄱ", "ㄲ", "ㄳ", "ㄴ", "ㄵ", "ㄶ", "ㄷ", "ㄹ", "ㄺ", "ㄻ", "ㄼ", "ㄽ", "ㄾ",
         "ㄿ", "ㅀ", "ㅁ", "ㅂ", "ㅄ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"]
# Double and compound letters are sent as their parts.
_KO_SPLIT = {
    "ㄲ": "ㄱㄱ", "ㄸ": "ㄷㄷ", "ㅃ": "ㅂㅂ", "ㅆ": "ㅅㅅ", "ㅉ": "ㅈㅈ",
    "ㄳ": "ㄱㅅ", "ㄵ": "ㄴㅈ", "ㄶ": "ㄴㅎ", "ㄺ": "ㄹㄱ", "ㄻ": "ㄹㅁ", "ㄼ": "ㄹㅂ",
    "ㄽ": "ㄹㅅ", "ㄾ": "ㄹㅌ", "ㄿ": "ㄹㅍ", "ㅀ": "ㄹㅎ", "ㅄ": "ㅂㅅ",
    "ㅒ": "ㅑㅣ", "ㅖ": "ㅕㅣ", "ㅘ": "ㅗㅏ", "ㅙ": "ㅗㅐ", "ㅚ": "ㅗㅣ",
    "ㅝ": "ㅜㅓ", "ㅞ": "ㅜㅔ", "ㅟ": "ㅜㅣ", "ㅢ": "ㅡㅣ",
}
_KO_DOUBLE_INITIAL = {"ㄱ": "ㄲ", "ㄷ": "ㄸ", "ㅂ": "ㅃ", "ㅅ": "ㅆ", "ㅈ": "ㅉ"}
_KO_VOWEL_JOIN = {
    ("ㅑ", "ㅣ"): "ㅒ", ("ㅕ", "ㅣ"): "ㅖ", ("ㅗ", "ㅏ"): "ㅘ", ("ㅗ", "ㅐ"): "ㅙ",
    ("ㅗ", "ㅣ"): "ㅚ", ("ㅜ", "ㅓ"): "ㅝ", ("ㅜ", "ㅔ"): "ㅞ", ("ㅜ", "ㅣ"): "ㅟ",
    ("ㅡ", "ㅣ"): "ㅢ",
}
_KO_FINAL_JOIN = {
    ("ㄱ", "ㄱ"): "ㄲ", ("ㄱ", "ㅅ"): "ㄳ", ("ㄴ", "ㅈ"): "ㄵ", ("ㄴ", "ㅎ"): "ㄶ",
    ("ㄹ", "ㄱ"): "ㄺ", ("ㄹ", "ㅁ"): "ㄻ", ("ㄹ", "ㅂ"): "ㄼ", ("ㄹ", "ㅅ"): "ㄽ",
    ("ㄹ", "ㅌ"): "ㄾ", ("ㄹ", "ㅍ"): "ㄿ", ("ㄹ", "ㅎ"): "ㅀ", ("ㅂ", "ㅅ"): "ㅄ",
    ("ㅅ", "ㅅ"): "ㅆ",
}
_KO_CONSONANTS = set("ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ")
_KO_VOWELS = set("ㅏㅑㅓㅕㅗㅛㅜㅠㅡㅣㅐㅔ")


def _split_hangul(char: str) -> list[str]:
    """한 -> ['ㅎ', 'ㅏ', 'ㄴ']; double letters become two letters."""
    jamo: list[str] = []
    code = ord(char) - 0xAC00
    if 0 <= code < 11172:
        parts = [_CHO[code // 588], _JUNG[(code % 588) // 28], _JONG[code % 28]]
    else:
        parts = [char]
    for part in parts:
        jamo.extend(_KO_SPLIT.get(part, part))
    return jamo


def _compose_hangul(tokens: list[tuple[str, str | None]]) -> list[tuple[str, list[str], bool]]:
    """Rebuild syllables from a word of (code, jamo) pairs."""
    glyphs: list[tuple[str, list[str], bool]] = []
    at = lambda k: tokens[k][1] if k < len(tokens) else None  # noqa: E731
    i = 0
    while i < len(tokens):
        code, ch = tokens[i]
        if ch is None:
            glyphs.append((UNKNOWN, [code], True))
            i += 1
            continue
        if ch not in _KO_CONSONANTS:
            glyphs.append((ch, [code], False))
            i += 1
            continue
        initial, k = ch, i + 1
        if at(k) == ch and ch in _KO_DOUBLE_INITIAL and at(k + 1) in _KO_VOWELS:
            initial, k = _KO_DOUBLE_INITIAL[ch], k + 1
        if at(k) not in _KO_VOWELS:
            glyphs.append((ch, [code], False))
            i += 1
            continue
        vowel, k = at(k), k + 1
        if (vowel, at(k)) in _KO_VOWEL_JOIN:
            vowel, k = _KO_VOWEL_JOIN[(vowel, at(k))], k + 1
        final = ""
        if at(k) in _KO_CONSONANTS and at(k + 1) not in _KO_VOWELS:
            final, k = at(k), k + 1
            if (final, at(k)) in _KO_FINAL_JOIN and at(k + 1) not in _KO_VOWELS:
                final, k = _KO_FINAL_JOIN[(final, at(k))], k + 1
        index = (_CHO.index(initial) * 21 + _JUNG.index(vowel)) * 28 + _JONG.index(final)
        glyphs.append((chr(0xAC00 + index), [c for c, _ in tokens[i:k]], False))
        i = k
    return glyphs


# ---------------------------------------------------------------------------
# Encoding and decoding
# ---------------------------------------------------------------------------

def _to_hiragana(c: str) -> str:
    return chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c


def _prepare(s: str, lang: Language) -> str:
    out = []
    for c in s.upper():
        if lang.script == "japanese":
            c = _to_hiragana(c)
        out.append(lang.fold.get(c, c))
    return "".join(out)


def _units(char: str, lang: Language) -> list[str]:
    """Split one input character into the table entries it is sent as.

    Anything that can't be sent is returned as-is (and later shown as "?").
    """
    if lang.script == "korean" and ("가" <= char <= "힣" or char in _KO_SPLIT):
        return _split_hangul(char)
    units: list[str] = []
    table = lang.encode_table
    for c in _prepare(char, lang):
        if c in table:
            units.append(c)
            continue
        # Not in the table: try without accents (é -> E), or split off
        # Japanese voicing marks (が -> か + ゛).
        for d in _prepare(unicodedata.normalize("NFD", c), lang):
            if d in table:
                units.append(d)
            elif not unicodedata.category(d).startswith("M"):
                units.append(d)
    return units


def encode_words(text: str, language: str | Language = DEFAULT_LANGUAGE):
    """Text -> list of words; each word is a list of (char, [(unit, code or None)])."""
    lang = get_language(language)
    words = []
    for word in unicodedata.normalize("NFC", text).split():
        words.append([
            (char, [(u, lang.encode_table.get(u)) for u in _units(char, lang)])
            for char in word
        ])
    return words


def decode_words(morse: str, language: str | Language = DEFAULT_LANGUAGE):
    """Morse -> list of words; each word is a list of (text, [codes], unknown)."""
    lang = get_language(language)
    table = lang.decode_table
    words = []
    for word in _normalize_morse(morse).strip().split("/"):
        codes = word.split()
        if not codes:
            continue
        tokens = [(code, table.get(code)) for code in codes]
        if lang.script == "korean":
            words.append(_compose_hangul(tokens))
            continue
        glyphs: list[list] = []
        for code, ch in tokens:
            if ch is None:
                glyphs.append([UNKNOWN, [code], True])
                continue
            if lang.script == "japanese" and ch in "゛゜" and glyphs and not glyphs[-1][2]:
                mark = "゙" if ch == "゛" else "゚"
                merged = unicodedata.normalize("NFC", glyphs[-1][0] + mark)
                if len(merged) == 1:  # e.g. か + ゛ -> が
                    glyphs[-1][0] = merged
                    glyphs[-1][1].append(code)
                    continue
            glyphs.append([ch, [code], False])
        words.append([tuple(g) for g in glyphs])
    return words


class TranslationError(ValueError):
    """Raised in strict mode when input contains characters that can't be translated."""

    def __init__(self, message: str, unknown: list[str]):
        super().__init__(message)
        self.unknown = unknown


def text_to_morse(text: str, strict: bool = False, language: str | Language = DEFAULT_LANGUAGE) -> str:
    """Encode plain text as Morse code.

    Unknown characters become `UNKNOWN` (or raise TranslationError if strict).
    """
    lang = get_language(language)
    encoded_words: list[str] = []
    unknown: list[str] = []
    for word in encode_words(text, lang):
        codes = []
        for _char, units in word:
            for unit, code in units:
                if code is None:
                    unknown.append(unit)
                codes.append(code or UNKNOWN)
        encoded_words.append(" ".join(codes))
    if strict and unknown:
        raise TranslationError(_unknown_message(f"Can't encode in {lang.name}", unknown), unknown)
    return " / ".join(encoded_words)


def morse_to_text(morse: str, strict: bool = False, language: str | Language = DEFAULT_LANGUAGE) -> str:
    """Decode Morse code into plain text.

    Letters are split on whitespace and words on "/". Unknown code groups
    become `UNKNOWN` (or raise TranslationError if strict).
    """
    lang = get_language(language)
    words = decode_words(morse, lang)
    unknown = [codes[0] for word in words for _text, codes, bad in word if bad]
    if strict and unknown:
        raise TranslationError(_unknown_message(f"Unrecognized Morse in {lang.name}", unknown), unknown)
    return " ".join("".join(text for text, _codes, _bad in word) for word in words)


def _normalize_morse(s: str) -> str:
    """Accept the look-alike dot and dash characters people often paste."""
    return re.sub(r"[—–−_]", "-", re.sub(r"[·•∙⋅]", ".", s))


def looks_like_morse(text: str) -> bool:
    """Return True if the input is made only of dots, dashes, slashes and spaces."""
    stripped = _normalize_morse(text).strip()
    return bool(stripped) and bool(re.search(r"[.-]", stripped)) and set(stripped) <= _MORSE_CHARS


def translate(text: str, strict: bool = False, language: str | Language = DEFAULT_LANGUAGE) -> str:
    """Auto-detect the direction and translate."""
    if looks_like_morse(text):
        return morse_to_text(text, strict=strict, language=language)
    return text_to_morse(text, strict=strict, language=language)


def _unknown_message(prefix: str, unknown: list[str]) -> str:
    unique = list(dict.fromkeys(unknown))
    return f"{prefix}: " + ", ".join(repr(u) for u in unique)


# ---------------------------------------------------------------------------
# Command line
# ---------------------------------------------------------------------------

def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="morse.py",
        description="Translate between plain text and Morse code.",
    )
    direction = parser.add_mutually_exclusive_group()
    direction.add_argument("-e", "--encode", action="store_true", help="text -> Morse")
    direction.add_argument("-d", "--decode", action="store_true", help="Morse -> text")
    parser.add_argument(
        "-l", "--language", default=DEFAULT_LANGUAGE, metavar="CODE",
        help=f"language to use (default: {DEFAULT_LANGUAGE}); see --list-languages",
    )
    parser.add_argument("--list-languages", action="store_true", help="show supported languages")
    parser.add_argument(
        "--strict", action="store_true",
        help="fail on untranslatable input instead of printing '?'",
    )
    parser.add_argument(
        "message", nargs="*",
        help="message to translate (reads standard input if omitted)",
    )
    args = parser.parse_args(_separate_flags(sys.argv[1:] if argv is None else argv))

    if args.list_languages:
        for lang in LANGUAGES.values():
            print(f"{lang.id:4} {lang.name}")
        return 0
    if args.language not in LANGUAGES:
        parser.error(f"unknown language {args.language!r} (try --list-languages)")

    if args.message:
        inputs = [" ".join(args.message)]
    elif sys.stdin.isatty():
        return _interactive(args)
    else:
        inputs = sys.stdin.read().splitlines()

    try:
        for line in inputs:
            print(_run(line, args))
    except TranslationError as err:
        print(f"error: {err}", file=sys.stderr)
        return 1
    return 0


_FLAGS = {"-e", "--encode", "-d", "--decode", "--strict", "-h", "--help", "--list-languages"}
_VALUE_FLAGS = {"-l", "--language"}


def _separate_flags(argv: list[str]) -> list[str]:
    """Move everything that isn't a known flag after "--".

    Morse code like `-.-` or `---` starts with a dash, so argparse would
    otherwise mistake it for an option.
    """
    flags, message = [], []
    it = iter(argv)
    for arg in it:
        if arg in _FLAGS:
            flags.append(arg)
        elif arg in _VALUE_FLAGS:
            flags.extend([arg, next(it, "")])
        elif arg.startswith("--language="):
            flags.append(arg)
        elif arg != "--":
            message.append(arg)
    return flags + ["--"] + message


def _run(line: str, args: argparse.Namespace) -> str:
    if args.encode:
        return text_to_morse(line, strict=args.strict, language=args.language)
    if args.decode:
        return morse_to_text(line, strict=args.strict, language=args.language)
    return translate(line, strict=args.strict, language=args.language)


def _interactive(args: argparse.Namespace) -> int:
    print(f"Morse_Coder ({LANGUAGES[args.language].name}) - type text or Morse code. "
          "Press Enter on an empty line to quit.")
    while True:
        try:
            line = input("> ")
        except (EOFError, KeyboardInterrupt):
            print()
            return 0
        if not line.strip():
            return 0
        try:
            print(_run(line, args))
        except TranslationError as err:
            print(f"error: {err}")


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        # So Cyrillic, Greek, etc. read and print correctly on Windows.
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stdin.reconfigure(encoding="utf-8")
    sys.exit(main())
