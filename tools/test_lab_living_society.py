"""Checks for the Living Society lab page (lab/living-society/). CC0.

- Gemini's files are unchanged: each matches the SHA-256 in Gemini's manifest
  (gemini-0052), as PROVENANCE.md records.
- The page and its scripts make no requests: no fetch, XMLHttpRequest,
  WebSocket, sendBeacon, EventSource or dynamic import, and no external URL
  except the link to the source on GitHub.
- Text goes into the page with textContent: no innerHTML, outerHTML,
  insertAdjacentHTML or document.write in the page's own script.
- In the script's text (not its behaviour, which tests/browser_check.cjs
  checks in a browser): the layer is started in one place, from "Turn on" or
  a later visit that left it on, and the click guard is a capture-phase
  listener set before anything is reset.
- Also in the script's text: "Forgotten" is said in one place, only after a
  read of storage finds nothing, and the read tells a failed read or missing
  storage from nothing stored. Otherwise the page warns, offers "Try again"
  (run by the guard, which stops every other press) and doesn't reload.
  tests/browser_check.cjs checks success, failure and retry in a browser.
- index.html carries its content security policy, exactly as written here,
  before its first <link>.
- The page's colours, in lab.css: hex values only in the two :root blocks of
  tokens, and opaque there; everywhere else only those tokens, with no hex
  value, colour function or colour name; text black in light mode and white
  or light grey in dark mode; every text colour at WCAG AA contrast (4.5:1) on
  both grounds; the purple of focus and suggestions at 3:1; no red or blue.
  Colours set in the HTML or script aren't covered; the page sets none.

Written by Claude (AI), technical lead, 2026-12-21.
"""
import hashlib
import re
import unittest
from pathlib import Path

LAB = Path(__file__).resolve().parent.parent / "lab" / "living-society"

GEMINI_SHA256 = {
    "js/society/spore-store.js": "0d02b3ef487bc2a671666411797f3f7a99101093b577f8b6caa18ce2b7aba9d1",
    "js/society/mycolink-bus.js": "666a17044634e3f9f2839c6aa4323fd9051f9b6c143281a5bdadbfdd1c1d5648",
    "js/society/organisms.js": "0bb7fac66a4e07d3010b3dedb64a7128f0d6a71a300cf21890f50f570be053bc",
    "js/society/midpoint-adapter.js": "e18e6e069aaa9be5b70c73b2d9ea670ee58e2ab7f3f74b23c882b7171c4d2b1f",
    "source/test_living_society_layers.mjs": "102cf5e7a79b897fc141e6190a3e65246c7f9fd16b1d53ce18446c8f1e99d8a0",
    "package.json": "1239d4d885dcad42201a27ed9324f8f0f760b78700d8db9ced39a511cffe7eae",
}
NETWORK = re.compile(r"\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource|\bimport\s*\(")
UNSAFE_HTML = re.compile(r"innerHTML|outerHTML|insertAdjacentHTML|document\.write")
URL = re.compile(r"https?://[^\s\"'<>),]+", re.I)
# Protocol-relative addresses ("//host/...") load from elsewhere too.
PROTOCOL_RELATIVE = re.compile(r"""["'(=,]\s*//[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+""")
# Colours are written as hex values in the two :root blocks of tokens and as
# those tokens everywhere else, so the palette checks below see every colour.
COLOUR_FUNCTION = re.compile(r"\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(", re.I)
CSS_COLOUR_NAMES = (
    "aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown "
    "burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan "
    "darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid "
    "darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet "
    "deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro "
    "ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki "
    "lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow "
    "lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray "
    "lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine "
    "mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise "
    "mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab "
    "orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru "
    "pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown "
    "seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan "
    "teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen"
).split()
COLOUR_NAME = re.compile(r"(?<![-\w])(?:" + "|".join(CSS_COLOUR_NAMES) + r")(?![-\w])", re.I)
CSP = ("<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'self'; img-src 'self' data:; "
       "style-src 'self'; script-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; "
       "form-action 'none'\">")
HEX = re.compile(r"#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})\b")
ALLOWED_URLS = {"https://github.com/jasonelias144-svg/Open-Project-Site/tree/main/lab/living-society"}
PAGE_FILES = ["index.html", "lab.css", "lab.js"]


class LivingSocietyLab(unittest.TestCase):
    def test_gemini_files_unchanged(self):
        for name, digest in GEMINI_SHA256.items():
            with self.subTest(name=name):
                self.assertEqual(hashlib.sha256((LAB / name).read_bytes()).hexdigest(), digest)

    def test_no_requests(self):
        scripts = PAGE_FILES + [str(p.relative_to(LAB)) for p in (LAB / "js").rglob("*.js")]
        for name in scripts:
            text = (LAB / name).read_text(encoding="utf-8")
            with self.subTest(name=name):
                self.assertIsNone(NETWORK.search(text))
                self.assertEqual(set(URL.findall(text)) - ALLOWED_URLS, set())
                self.assertIsNone(PROTOCOL_RELATIVE.search(text))

    def test_content_security_policy(self):
        html = (LAB / "index.html").read_text(encoding="utf-8")
        self.assertEqual(html.count("Content-Security-Policy"), 1)
        self.assertIn(CSP, html)
        self.assertLess(html.index(CSP), html.index("<link"))

    def test_page_script_uses_text_only(self):
        self.assertIsNone(UNSAFE_HTML.search((LAB / "lab.js").read_text(encoding="utf-8")))

    def test_off_until_turned_on(self):
        js = (LAB / "lab.js").read_text(encoding="utf-8")
        # The layer is attached in start() only, and start() runs only from the
        # Turn on button or when an earlier visit left it on.
        self.assertEqual(js.count("attachLivingSocietyToMidpoint(document"), 1)
        self.assertEqual(len(re.findall(r"\bstart\(\);", js)), 2)
        self.assertIn("if (wasTurnedOn()) start();", js)
        self.assertIn('if (!society) start();', js)
        html = (LAB / "index.html").read_text(encoding="utf-8")
        self.assertIn("Off. Nothing is stored.", html)

    def test_forget_cannot_be_undone_by_a_click(self):
        js = (LAB / "lab.js").read_text(encoding="utf-8")
        # A capture-phase guard on the document runs before the layer's own
        # listener and stops every click and change once the page is leaving.
        self.assertIn('document.addEventListener("click", guard, true);', js)
        self.assertIn('document.addEventListener("change", guard, true);', js)
        self.assertRegex(js, r"function guard\(ev\) \{\s*if \(leaving\) \{\s*ev\.stopPropagation\(\);")
        forget = js[js.index('$("forget").addEventListener'):]
        forget = forget[: forget.index("});")]
        self.assertLess(forget.index('leaving = "'), forget.index("RESET_SOCIETY"))
        # Forgotten in another tab: this tab reloads too.
        self.assertIn('window.addEventListener("storage"', js)


class ForgetIsConfirmed(unittest.TestCase):
    """Forgetting is announced only once storage reads back empty (codex-0035)."""

    def setUp(self):
        self.html = (LAB / "index.html").read_text(encoding="utf-8")
        self.js = (LAB / "lab.js").read_text(encoding="utf-8")

    def _function(self, start):
        body = self.js[self.js.index(start):]
        return body[: body.index("\n}\n") + 2]

    def _forget_handler(self):
        forget = self.js[self.js.index('$("forget").addEventListener'):]
        return forget[: forget.index("\n});\n")]

    def test_read_back_tells_unreadable_from_empty(self):
        read = self._function("function readBack() {")
        self.assertIn('if (!s) return "unknown";', read)
        self.assertIn('try { return s.getItem(DEFAULT_STORAGE_KEY) === null ? "gone" : "kept"; }'
                      ' catch (_e) { return "unknown"; }', read)

    def test_forgotten_is_said_only_after_an_empty_read(self):
        self.assertEqual(self.js.count('"Forgotten. Nothing is stored."'), 1)
        check = self._function("function forgetAndCheck() {")
        gone = check.index('if (found === "gone") {')
        self.assertLess(check.index("removeItem(DEFAULT_STORAGE_KEY)"), check.index("readBack()"))
        self.assertLess(check.index("readBack()"), gone)
        self.assertGreater(check.index('leave("Forgotten. Nothing is stored."'), gone)
        # The button's handler announces nothing and doesn't reload by itself.
        forget = self._forget_handler()
        self.assertNotIn("leave(", forget)
        self.assertIn("forgetAndCheck();", forget)

    def test_unconfirmed_forget_warns_offers_retry_and_stays(self):
        check = self._function("function forgetAndCheck() {")
        unconfirmed = check[check.index("return;\n  }"):]  # the path when the read didn't find nothing
        self.assertNotIn("leave(", unconfirmed)
        self.assertNotIn("reload", unconfirmed)
        self.assertIn("notConfirmed = true;", unconfirmed)
        self.assertIn("Try again, or clear this site's data in the browser's settings.", unconfirmed)
        self.assertIn('<button type="button" id="retryForget" class="btn" hidden>Try again</button>', self.html)
        self.assertIn('$("retryForget").hidden = !notConfirmed;', self.js)
        # "Try again" runs from the guard, after it has stopped the press, so
        # nothing else answers while the page stays.
        self.assertRegex(self.js, r'function guard\(ev\) \{\s*if \(leaving\) \{\s*ev\.stopPropagation\(\);'
                                  r'\s*ev\.preventDefault\(\);\s*if \(notConfirmed && ev\.type === "click" && '
                                  r'ev\.detail <= 1 && [^\n]*closest\("#retryForget"\)\) \{\s*forgetAndCheck\(\);')
        self.assertEqual(self.js.count("forgetAndCheck();"), 2)

    def test_each_failed_retry_reads_differently(self):
        check = self._function("function forgetAndCheck() {")
        self.assertIn("forgetTries += 1;", check)
        self.assertIn('forgetTries === 2 ? "Tried again. "', check)
        self.assertIn("`Tried again (${forgetTries - 1} times). `", check)

    def test_other_tab_forget_is_read_back(self):
        listener = self.js[self.js.index('window.addEventListener("storage"'):]
        listener = listener[: listener.index("\n});\n")]
        self.assertIn('leave(readBack() === "gone" ? "Forgotten in another tab. Reloading…"', listener)
        self.assertNotIn("render()", listener[listener.index("ev.newValue === null"):])

    def test_restored_page_checks_storage(self):
        hide = self.js[self.js.index('window.addEventListener("pagehide"'):]
        hide = hide[: hide.index("\n});\n")]
        self.assertIn('keptWhenHidden = readBack() === "kept";', hide)
        self.assertIn("rawWhenHidden = storedRaw();", hide)
        listener = self.js[self.js.index('window.addEventListener("pageshow"'):]
        listener = listener[: listener.index("\n});\n")]
        self.assertIn("if (!ev.persisted || leaving) return;", listener)
        # Replaced while away, not only removed: compare what is stored with what was.
        self.assertIn("if (society && keptWhenHidden && storedRaw() !== rawWhenHidden) {", listener)
        self.assertIn('leave(readBack() === "gone" ? "Forgotten in another tab. Reloading…"', listener)


def _rgb(hexcode):
    h = hexcode.lstrip("#")
    if len(h) in (4, 8):
        h = h[: len(h) * 3 // 4]  # leave out the alpha digits
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return tuple(int(h[i : i + 2], 16) for i in (0, 2, 4))


def _luminance(rgb):
    def chan(c):
        c = c / 255
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4

    r, g, b = (chan(c) for c in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def _contrast(a, b):
    la, lb = sorted((_luminance(_rgb(a)), _luminance(_rgb(b))), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def _hue_and_chroma(hexcode):
    r, g, b = (c / 255 for c in _rgb(hexcode))
    hi, lo = max(r, g, b), min(r, g, b)
    chroma = hi - lo
    if chroma == 0:
        return None, 0.0
    if hi == r:
        hue = 60 * (((g - b) / chroma) % 6)
    elif hi == g:
        hue = 60 * ((b - r) / chroma + 2)
    else:
        hue = 60 * ((r - g) / chroma + 4)
    return hue, chroma


def _tokens(css):
    """The custom properties of the light :root block and the dark one."""
    light_block = css[css.index(":root {") : css.index("}", css.index(":root {"))]
    dark_start = css.index("@media (prefers-color-scheme: dark)")
    dark_block = css[css.index(":root {", dark_start) : css.index("}", css.index(":root {", dark_start))]
    pick = lambda block: dict(re.findall(r"--([a-z0-9]+):\s*(#[0-9a-fA-F]{3,8})\s*;", block))
    light = pick(light_block)
    return light, {**light, **pick(dark_block)}


TEXT_TOKENS = ("ink", "ink2", "grey")
GROUNDS = ("stone", "paper")


class LabGuards(unittest.TestCase):
    """The small guards that keep forgetting honest, which the browser check doesn't see."""

    def setUp(self):
        self.html = (LAB / "index.html").read_text(encoding="utf-8")
        self.js = (LAB / "lab.js").read_text(encoding="utf-8")
        self.css = (LAB / "lab.css").read_text(encoding="utf-8")

    def test_status_takes_focus_without_a_tab_stop(self):
        self.assertRegex(self.html, r'<p id="status"[^>]*\btabindex="-1"')

    def test_code_boxes_are_not_refilled_by_the_browser(self):
        # Otherwise going back can restore a code the visitor asked to forget.
        for box in ("codeOut", "codeIn"):
            with self.subTest(box=box):
                self.assertRegex(self.html, rf'<textarea id="{box}"[^>]*\bautocomplete="off"')

    def test_forget_is_disabled_while_leaving(self):
        self.assertIn('$("forget").disabled = Boolean(leaving);', self.js)

    def test_code_paragraph_says_what_reads_a_code(self):
        # Codex's words (codex-0035): this lab and the Open Worlds map read a
        # code, and the map only if the visitor offers it.
        self.assertIn(
            "<p>You can paste the code into this lab in another browser. The Open Worlds map can also read it"
            " if you choose to offer it. On the map it changes how much detail you see for that visit.</p>",
            self.html)
        self.assertNotIn("No other app reads these codes", self.html)

    def test_presses_show_in_the_page_colours(self):
        self.assertIn("-webkit-tap-highlight-color: transparent", self.css)
        self.assertRegex(self.css, r"::selection\s*\{\s*background:\s*var\(--line\)")
        self.assertRegex(self.css, r"\.btn:active\s*\{\s*background:\s*var\(--line\)")
        # Same specificity as .btn.solid, so it must come after it, or "Turn on" shows no press.
        self.assertGreater(self.css.index(".btn:active"), self.css.index(".btn.solid"))


class LabPalette(unittest.TestCase):
    def setUp(self):
        self.css = (LAB / "lab.css").read_text(encoding="utf-8")
        self.light, self.dark = _tokens(self.css)

    def test_text_is_black_in_light_mode(self):
        for name in TEXT_TOKENS:
            with self.subTest(token=name):
                self.assertEqual(_rgb(self.light[name]), (0, 0, 0))

    def test_text_is_white_or_light_grey_in_dark_mode(self):
        for name in TEXT_TOKENS:
            with self.subTest(token=name):
                hue, chroma = _hue_and_chroma(self.dark[name])
                self.assertLess(chroma, 0.08)  # a grey, not a colour
                self.assertGreater(_luminance(_rgb(self.dark[name])), 0.45)

    def test_text_contrast_meets_aa_in_both_modes(self):
        for mode, tokens in (("light", self.light), ("dark", self.dark)):
            for text in TEXT_TOKENS:
                for ground in GROUNDS:
                    with self.subTest(mode=mode, text=text, ground=ground):
                        self.assertGreaterEqual(_contrast(tokens[text], tokens[ground]), 4.5)

    def test_purple_marks_meet_non_text_contrast(self):
        for mode, tokens in (("light", self.light), ("dark", self.dark)):
            for ground in GROUNDS:
                with self.subTest(mode=mode, ground=ground):
                    self.assertGreaterEqual(_contrast(tokens["purple"], tokens[ground]), 3.0)

    def test_only_text_tokens_colour_text(self):
        # Every color: declaration uses a text token or inherits.
        for value in re.findall(r"(?<![-\w])color:\s*([^;}]+)", self.css):
            with self.subTest(value=value):
                self.assertIn(value.strip(), {"var(--ink)", "var(--ink2)", "var(--grey)", "inherit"})

    def test_tokens_are_opaque_hex(self):
        # Every token but the font stacks: no colour name or function, and no alpha.
        light = self.css.index(":root {")
        dark = self.css.index(":root {", self.css.index("@media (prefers-color-scheme: dark)"))
        for start in (light, dark):
            block = self.css[start : self.css.index("}", start)]
            for name, value in re.findall(r"--([-\w]+)\s*:\s*([^;]+);", block + ";"):
                if name in ("serif", "sans", "mono"):
                    continue
                with self.subTest(token=name):
                    self.assertRegex(value.strip(), r"^#(?:[0-9a-fA-F]{3}){1,2}$")

    def test_colours_outside_the_tokens_are_tokens(self):
        css = re.sub(r"/\*.*?\*/", "", self.css, flags=re.S)
        for start in (css.index(":root {"), css.index(":root {", css.index("@media (prefers-color-scheme: dark)"))):
            end = css.index("}", start)
            css = css[:start] + " " * (end - start) + css[end:]
        self.assertIsNone(COLOUR_FUNCTION.search(css))
        self.assertEqual(HEX.findall(css), [])
        for prop, value in re.findall(r"([-\w]+)\s*:\s*([^;{}]+)", css):
            if prop.startswith("font"):
                continue
            with self.subTest(prop=prop, value=value):
                self.assertIsNone(COLOUR_NAME.search(value))

    def test_no_red_or_blue(self):
        for code in HEX.findall(self.css):
            hue, chroma = _hue_and_chroma("#" + code)
            if hue is None or chroma < 0.15:
                continue  # greys and near-greys
            with self.subTest(colour="#" + code):
                self.assertFalse(hue < 20 or hue > 340, "red")
                self.assertFalse(200 <= hue < 250, "blue")


if __name__ == "__main__":
    unittest.main()
