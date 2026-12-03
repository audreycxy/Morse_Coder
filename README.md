# Morse_Coder

Morse_Coder is an app that translates between plain text and Morse code in 18 languages.

Want to know how the code works? See [HOW_IT_WORKS.md](HOW_IT_WORKS.md).

## Website

The `web/` folder holds a website version. It runs entirely in the browser, with nothing to install. Open `web/index.html` directly, or serve it:

```powershell
python -m http.server 8000 --directory web
```

Then visit http://localhost:8000. The site:

- Translates live as you type, in either direction (auto-detected, or pick one).
- Has a language picker with 18 languages (see [Languages](#languages)). Your choice is remembered next time.
- Plays the Morse code as beeps, with a flashing signal lamp and each letter highlighted as it plays. Speed and pitch are adjustable.
- Has a clickable reference chart: click a character to hear it and add it to your message.
- Works on phones and follows your system's light or dark mode.

Shortcuts: <kbd>Ctrl</kbd> + <kbd>Enter</kbd> plays or stops, and <kbd>Esc</kbd> stops.

## Command Line

### Requirements

Python 3.9 or newer. There are no other dependencies.

### Usage

Pass a message and Morse_Coder works out which way to translate it:

```powershell
python morse.py "Hello World"
# .... . .-.. .-.. --- / .-- --- .-. .-.. -..

python morse.py "... --- ... / .... . .-.. .--."
# SOS HELP
```

Run it with no message for interactive mode. Type a line and press Enter to translate it. Press Enter on an empty line to quit.

```powershell
python morse.py
```

You can also pipe text in. Each line is translated on its own:

```powershell
Get-Content message.txt | python morse.py
```

Use `-l` to pick a language. The same code means different letters in different languages:

```powershell
python morse.py -l ru "Привет мир"
# .--. .-. .. .-- . - / -- .. .-.

python morse.py -l de ".-.-"
# Ä

python morse.py -l ko ".--- . ..-. .-.. .... .-.."
# 한국
```

### Options

| Option           | What it does                                                                 |
| ---------------- | ---------------------------------------------------------------------------- |
| `-e`, `--encode` | Always translate text → Morse (e.g. so `...` is read as three periods)        |
| `-d`, `--decode` | Always translate Morse → text                                                 |
| `-l`, `--language CODE` | Use a language other than English, e.g. `-l ja` (codes listed below)   |
| `--list-languages` | Show all language codes                                                     |
| `--strict`       | Exit with an error if anything can't be translated, instead of printing `?`   |
| `-h`, `--help`   | Show help                                                                     |

### Using it from Python

```python
from morse import text_to_morse, morse_to_text

text_to_morse("Hi")     # '.... ..'
morse_to_text(".... ..")  # 'HI'
text_to_morse("Καλημέρα", language="el")  # '-.- .- .-.. .... -- . .-. .-'
```

### Running the Tests

```powershell
python -m unittest -v
```

## Features

- **Text → Morse:** Type a message and get its Morse code equivalent.
- **Morse → Text:** Paste Morse code and decode it back into readable text.
- **18 languages:** Pick a language to use its own Morse alphabet.
- **Case-insensitive input:** `Hello` and `HELLO` translate the same way.
- **Auto-detect:** Input made only of dots, dashes, slashes and spaces is decoded. Anything else is encoded.
- **Clear handling of unknown characters:** Characters with no Morse equivalent show up as `?` instead of being silently dropped. Use `--strict` to make them an error instead.

## Languages

| Code | Language | What's different from English |
| ---- | -------- | ----------------------------- |
| `en` | English (International) | — |
| `de` | German | Adds Ä Ö Ü. ß is sent as SS. |
| `fr` | French | Adds À Ç É È. Other accents are sent without them. |
| `es` | Spanish | Adds Ñ. Accented vowels are sent without accents. |
| `it` | Italian | Adds À É È |
| `pl` | Polish | Adds Ą Ć Ę Ł Ń Ó Ś Ź Ż |
| `da` | Danish / Norwegian | Adds Æ Ø Å |
| `sv` | Swedish / Finnish | Adds Ä Ö Å |
| `is` | Icelandic | Adds Æ Ö Ð Þ |
| `eo` | Esperanto | Adds Ĉ Ĝ Ĥ Ĵ Ŝ Ŭ |
| `ru` | Russian | Cyrillic alphabet. Ё is sent as Е. |
| `uk` | Ukrainian | Cyrillic, with Є І Ї. Ґ has no code. |
| `el` | Greek | Greek alphabet. Accents are dropped. |
| `he` | Hebrew | Hebrew alphabet. Final letter forms (ם ן ך ף ץ) are sent as the regular letter. |
| `ar` | Arabic | Arabic alphabet. Arabic-Indic digits are accepted. |
| `fa` | Persian | Persian alphabet, which differs from Arabic. |
| `ja` | Japanese (Wabun) | Kana. Katakana is accepted. Voiced kana like が are sent as か + ゛. Small kana like っ are sent full size. Kanji can't be sent. |
| `ko` | Korean | Hangul syllables are sent letter by letter (한 → ㅎ ㅏ ㄴ) and rebuilt when decoding. |

All languages share the same numbers. Most share the international punctuation, but Japanese has its own.

Decoding always gives the standard form. For example, Morse for Hebrew שלום comes back as שלומ, and Japanese っ comes back as つ. Korean decoding has to guess where syllables break, and like real Korean Morse it can occasionally guess wrong (for example 아까 can come back as 악가).

The tables are in [web/languages.js](web/languages.js), which both the website and `morse.py` read. They come from Wikipedia's "Morse code" and "Morse code for non-Latin alphabets" articles.

## Morse Code Format

The app uses these conventions in every language:

| Element              | Representation         | Example                  |
| -------------------- | ---------------------- | ------------------------ |
| Dot (short signal)   | `.`                    | `E` → `.`                |
| Dash (long signal)   | `-`                    | `T` → `-`                |
| Between letters      | single space ` `       | `HI` → `.... ..`         |
| Between words        | slash ` / `            | `HI MOM` → `.... .. / -- --- --` |

### Example

```
Text:  SOS HELP
Morse: ... --- ... / .... . .-.. .--.
```

## Supported Characters (English / International)

### Letters

| Char | Code   | Char | Code   | Char | Code   |
| ---- | ------ | ---- | ------ | ---- | ------ |
| A    | `.-`   | J    | `.---` | S    | `...`  |
| B    | `-...` | K    | `-.-`  | T    | `-`    |
| C    | `-.-.` | L    | `.-..` | U    | `..-`  |
| D    | `-..`  | M    | `--`   | V    | `...-` |
| E    | `.`    | N    | `-.`   | W    | `.--`  |
| F    | `..-.` | O    | `---`  | X    | `-..-` |
| G    | `--.`  | P    | `.--.` | Y    | `-.--` |
| H    | `....` | Q    | `--.-` | Z    | `--..` |
| I    | `..`   | R    | `.-.`  |      |        |

### Numbers

| Char | Code    | Char | Code    |
| ---- | ------- | ---- | ------- |
| 0    | `-----` | 5    | `.....` |
| 1    | `.----` | 6    | `-....` |
| 2    | `..---` | 7    | `--...` |
| 3    | `...--` | 8    | `---..` |
| 4    | `....-` | 9    | `----.` |

### Punctuation

| Char | Code      | Char | Code      |
| ---- | --------- | ---- | --------- |
| `.`  | `.-.-.-`  | `!`  | `-.-.--`  |
| `,`  | `--..--`  | `/`  | `-..-.`   |
| `?`  | `..--..`  | `(`  | `-.--.`   |
| `'`  | `.----.`  | `)`  | `-.--.-`  |
| `:`  | `---...`  | `&`  | `.-...`   |
| `;`  | `-.-.-.`  | `=`  | `-...-`   |
| `+`  | `.-.-.`   | `-`  | `-....-`  |
| `"`  | `.-..-.`  | `@`  | `.--.-.`  |

## Possible Future Features

- Decode Morse from audio input (microphone)
- Tap out Morse with a key or button and have it decoded
- Audio playback in the command-line version

## License

No license has been chosen yet.
