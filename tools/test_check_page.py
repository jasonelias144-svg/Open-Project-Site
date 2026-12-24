"""tools/check_page.py: the page passes, and each way of breaking a rule fails."""
import json
import unittest
from pathlib import Path

import check_page

ROOT = Path(__file__).resolve().parent.parent
PAGE = (ROOT / "index.html").read_text(encoding="utf-8")
ALLOWED = json.loads((ROOT / "tools" / "page-numbers.json").read_text(encoding="utf-8"))["allowed"]


def broken(old, new, count=1):
    assert PAGE.count(old) >= 1, old
    return PAGE.replace(old, new, count)


class Page(unittest.TestCase):
    def test_the_page_passes(self):
        self.assertEqual(check_page.problems(PAGE, ALLOWED), [])

    def test_every_entry_says_what_it_is_and_why(self):
        for e in ALLOWED:
            self.assertTrue(e.get("pattern") and e.get("kind") and e.get("why"), e)


class Breaks(unittest.TestCase):
    """Each break is caught, by the problem it names."""

    def caught(self, page, words):
        found = check_page.problems(page, ALLOWED)
        self.assertTrue(any(words in p for p in found), f"{words!r} not in {found}")

    def test_no_policy(self):
        self.caught(broken('<meta http-equiv="Content-Security-Policy"', '<meta name="x"'),
                    "no Content-Security-Policy")

    def test_a_policy_that_allows_connections(self):
        self.caught(broken("connect-src 'none'", "connect-src *"), "connect-src is not 'none'")

    def test_a_policy_that_names_a_site(self):
        self.caught(broken("font-src 'self'", "font-src https://fonts.example"), "font-src allows")

    def test_an_outside_address(self):
        self.caught(broken("</body>", '<a href="https://example.org/">x</a></body>'), "an address of another site")

    def test_a_protocol_relative_address(self):
        self.caught(broken("</body>", '<img src="//example.org/x.png"></body>'), "a protocol-relative address")

    def test_a_way_to_send(self):
        for sender in ('fetch("/x")', "navigator.sendBeacon('/x')", "new Image().src='/x'",
                       "localStorage.setItem('k','v')", "import('./x.js')"):
            self.caught(broken("</script>", sender + ";</script>"), "a way to send or keep")

    def test_a_link_to_nothing(self):
        self.caught(broken("</body>", '<a href="#no-such-place">x</a></body>'), "which no element is")

    def test_a_figure_in_the_words(self):
        self.caught(broken("seasons and hazards.", "seasons and hazards. 377 of 480 tests passed."),
                    "'377'")

    def test_a_figure_as_a_tile(self):
        self.caught(broken("</body>", '<div class="n">345</div></body>'), "'345'")

    def test_a_figure_the_script_shows(self):
        self.caught(broken('desc:"figures and haiku, a long world run',
                           'desc:"figures and haiku, a 72-hour world run'), "'72'")

    def test_a_rounded_parameter_count(self):
        self.caught(broken("414,720,579 parameters", "414M parameters"), "'414'")


if __name__ == "__main__":
    unittest.main()
