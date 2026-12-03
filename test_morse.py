"""Tests for morse.py.

Run them with:   python -m unittest -v

Each class groups related checks. A test passes if every assertEqual /
assertIn / assertRaises inside it holds. If you change the code tables in
web/languages.js, LanguageTableTests will catch duplicate codes or letters
that don't translate back to themselves.
"""

import io
import unittest
from contextlib import redirect_stdout, redirect_stderr

import morse


class TextToMorseTests(unittest.TestCase):
    """Text -> Morse in English."""

    def test_letters_and_words(self):
        self.assertEqual(morse.text_to_morse("SOS HELP"), "... --- ... / .... . .-.. .--.")

    def test_case_insensitive(self):
        self.assertEqual(morse.text_to_morse("Hello"), morse.text_to_morse("HELLO"))

    def test_numbers_and_punctuation(self):
        self.assertEqual(morse.text_to_morse("2 + 2 = 4!"), "..--- / .-.-. / ..--- / -...- / ....- -.-.--")

    def test_extra_whitespace_collapses(self):
        self.assertEqual(morse.text_to_morse("  HI   MOM  "), ".... .. / -- --- --")

    def test_unknown_character_flagged(self):
        self.assertEqual(morse.text_to_morse("HI#"), ".... .. ?")

    def test_unknown_character_strict(self):
        with self.assertRaises(morse.TranslationError) as ctx:
            morse.text_to_morse("A#B~", strict=True)
        self.assertEqual(ctx.exception.unknown, ["#", "~"])

    def test_empty(self):
        self.assertEqual(morse.text_to_morse(""), "")


class MorseToTextTests(unittest.TestCase):
    """Morse -> text in English."""

    def test_letters_and_words(self):
        self.assertEqual(morse.morse_to_text("... --- ... / .... . .-.. .--."), "SOS HELP")

    def test_tolerates_spacing_around_slash(self):
        self.assertEqual(morse.morse_to_text(".... ../-- --- --"), "HI MOM")

    def test_unknown_sequence_flagged(self):
        self.assertEqual(morse.morse_to_text(".... ........"), "H?")

    def test_unknown_sequence_strict(self):
        with self.assertRaises(morse.TranslationError):
            morse.morse_to_text("........", strict=True)


class RoundTripTests(unittest.TestCase):
    """Encoding then decoding should give back the original."""

    def test_every_supported_character(self):
        for char in morse.TEXT_TO_MORSE:
            with self.subTest(char=char):
                self.assertEqual(morse.morse_to_text(morse.text_to_morse(char)), char)

    def test_codes_are_unique(self):
        self.assertEqual(len(morse.TEXT_TO_MORSE), len(morse.MORSE_TO_TEXT))


class AutoDetectTests(unittest.TestCase):
    """translate() should pick the right direction on its own."""

    def test_detects_morse(self):
        self.assertEqual(morse.translate(".... .."), "HI")

    def test_detects_text(self):
        self.assertEqual(morse.translate("hi"), ".... ..")


class CliTests(unittest.TestCase):
    """The command-line tool, run in-process with its output captured."""

    def run_cli(self, *argv):
        """Run morse.main() with these arguments; return (exit code, stdout, stderr)."""
        out, err = io.StringIO(), io.StringIO()
        with redirect_stdout(out), redirect_stderr(err):
            code = morse.main(list(argv))
        return code, out.getvalue().strip(), err.getvalue().strip()

    def test_auto(self):
        self.assertEqual(self.run_cli("hello", "world")[1], ".... . .-.. .-.. --- / .-- --- .-. .-.. -..")

    def test_decode_flag(self):
        self.assertEqual(self.run_cli("-d", "...", "---", "...")[1], "SOS")

    def test_encode_flag_forces_text(self):
        # "..." would auto-detect as Morse; -e treats it as three periods.
        self.assertEqual(self.run_cli("-e", "...")[1], ".-.-.- .-.-.- .-.-.-")

    def test_strict_error(self):
        code, _, err = self.run_cli("--strict", "a#")
        self.assertEqual(code, 1)
        self.assertIn("'#'", err)


class LanguageTableTests(unittest.TestCase):
    """Sanity checks on every language's code table."""

    def test_every_language_has_unique_codes(self):
        for lang in morse.LANGUAGES.values():
            with self.subTest(language=lang.id):
                codes = list(lang.encode_table.values())
                self.assertEqual(len(codes), len(set(codes)))
                for code in codes:
                    self.assertRegex(code, r"^[.-]+$")

    def test_every_character_round_trips(self):
        for lang in morse.LANGUAGES.values():
            for char in lang.encode_table:
                if char in "゛゜":
                    continue  # voicing marks join the kana before them
                with self.subTest(language=lang.id, char=char):
                    encoded = morse.text_to_morse(char, language=lang)
                    self.assertEqual(morse.morse_to_text(encoded, language=lang), char)

    def test_unknown_language(self):
        with self.assertRaises(ValueError):
            morse.text_to_morse("hi", language="xx")


class LanguageTranslationTests(unittest.TestCase):
    """Real words in each language, both directions."""

    def check(self, language, text, code, decoded=None):
        """Assert text encodes to code, and code decodes to `decoded` (or text)."""
        self.assertEqual(morse.text_to_morse(text, language=language), code)
        self.assertEqual(morse.morse_to_text(code, language=language), decoded or text)

    def test_same_code_means_different_letters(self):
        self.assertEqual(morse.morse_to_text(".-.-", language="de"), "Ä")
        self.assertEqual(morse.morse_to_text(".-.-", language="ru"), "Я")
        self.assertEqual(morse.morse_to_text(".-.-", language="en"), "?")

    def test_german(self):
        self.check("de", "Grüße", "--. .-. ..-- ... ... .", "GRÜSSE")

    def test_spanish_accents_fall_back(self):
        self.check("es", "Año más", ".- --.-- --- / -- .- ...", "AÑO MAS")

    def test_polish(self):
        self.check("pl", "Łódź", ".-..- ---. -.. --..-.", "ŁÓDŹ")

    def test_russian(self):
        self.check("ru", "Привет мир", ".--. .-. .. .-- . - / -- .. .-.", "ПРИВЕТ МИР")

    def test_russian_yo_sent_as_ye(self):
        self.assertEqual(morse.text_to_morse("ё", language="ru"), ".")

    def test_ukrainian(self):
        self.check("uk", "Київ", "-.- -.-- .---. .--", "КИЇВ")

    def test_greek_accents_and_final_sigma(self):
        self.check("el", "Καλημέρα", "-.- .- .-.. .... -- . .-. .-", "ΚΑΛΗΜΕΡΑ")
        self.assertEqual(morse.text_to_morse("ς", language="el"), "...")

    def test_hebrew_final_forms(self):
        self.check("he", "שלום", "... .-.. . --", "שלומ")

    def test_arabic(self):
        self.check("ar", "سلام", "... .-.. .- --")

    def test_arabic_indic_digits(self):
        self.assertEqual(morse.text_to_morse("١٢", language="ar"), ".---- ..---")

    def test_persian(self):
        self.check("fa", "سلام", "... .-.. .- --")

    def test_japanese_voicing_and_katakana(self):
        self.check("ja", "がっこう", ".-.. .. .--. ---- ..-", "がつこう")
        self.assertEqual(morse.text_to_morse("パ", language="ja"), "-... ..--.")
        self.assertEqual(morse.morse_to_text("-... ..--.", language="ja"), "ぱ")

    def test_korean_syllables(self):
        self.check("ko", "한국", ".--- . ..-. .-.. .... .-..")
        self.check("ko", "안녕하세요", "-.- . ..-. ..-. ... -.- .--- . --. -.-- -.- -.")
        self.check("ko", "학교", ".--- . .-.. .-.. -.")

    def test_korean_double_initial(self):
        self.check("ko", "까", ".-.. .-.. .")

    def test_strict_names_language(self):
        with self.assertRaises(morse.TranslationError) as ctx:
            morse.text_to_morse("Q", strict=True, language="ru")
        self.assertIn("Russian", str(ctx.exception))


class LanguageCliTests(CliTests):
    """Command-line language options (reuses run_cli from CliTests)."""

    def test_language_flag(self):
        self.assertEqual(self.run_cli("-l", "ru", ".-.-")[1], "Я")
        self.assertEqual(self.run_cli("--language=de", ".-.-")[1], "Ä")

    def test_list_languages(self):
        code, out, _ = self.run_cli("--list-languages")
        self.assertEqual(code, 0)
        self.assertIn("Japanese", out)


if __name__ == "__main__":
    unittest.main()
