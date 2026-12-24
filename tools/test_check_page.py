"""tools/check_page.py: the page passes, and each way of breaking a rule fails."""
import json
import unittest
from pathlib import Path

import check_page

ROOT = Path(__file__).resolve().parent.parent
PAGE = (ROOT / "index.html").read_text(encoding="utf-8")
ALLOWED = json.loads((ROOT / "tools" / "page-numbers.json").read_text(encoding="utf-8"))["allowed"]
LINKS = json.loads((ROOT / "tools" / "page-links.json").read_text(encoding="utf-8"))["links"]
POLICY = "default-src 'none'; script-src 'unsafe-inline'"
LINK = LINKS[0]["href"]


def broken(old, new, count=1):
    assert PAGE.count(old) >= 1, old
    return PAGE.replace(old, new, count)


class Page(unittest.TestCase):
    def test_the_page_passes(self):
        self.assertEqual(check_page.problems(PAGE, ALLOWED, LINKS), [])

    def test_every_entry_says_what_it_is_and_why(self):
        for e in ALLOWED:
            self.assertTrue(e.get("pattern") and e.get("kind") and e.get("why"), e)
        for e in LINKS:
            self.assertTrue(e.get("href", "").startswith("https://") and e.get("why"), e)

    def test_the_policy_is_the_sites(self):
        self.assertEqual(check_page.policy_problems(check_page.read(PAGE).metas), [])


class Breaks(unittest.TestCase):
    """Each break is caught, by the problem it names."""

    def caught(self, page, words):
        found = check_page.problems(page, ALLOWED, LINKS)
        self.assertTrue(any(words in p for p in found), f"{words!r} not in {found}")

    # The policy, read as a browser reads it.
    def test_no_policy(self):
        self.caught(broken('<meta http-equiv="Content-Security-Policy"', '<meta name="x"'),
                    "no Content-Security-Policy")

    def test_a_policy_that_allows_connections(self):
        self.caught(broken("connect-src 'none'", "connect-src *"), "connect-src is *, not 'none'")

    def test_a_policy_that_names_a_site(self):
        self.caught(broken("font-src 'self'", "font-src https://fonts.example"), "font-src is")

    def test_a_site_named_without_a_scheme(self):
        self.caught(broken("img-src data:", "img-src data: evil.example"), "img-src is data: evil.example")
        self.caught(broken("script-src 'unsafe-inline'", "script-src 'unsafe-inline' evil.example"), "script-src is")

    def test_a_directive_the_site_does_not_use(self):
        self.caught(broken("form-action 'none'", "form-action 'none'; frame-src evil.example"),
                    "frame-src is not in the site's policy")

    def test_a_repeated_directive(self):
        # A browser uses the first: here "*", so the second "'none'" is no help.
        self.caught(broken("default-src 'none';", "default-src *; DEFAULT-SRC 'none';"), "appears twice")

    def test_a_missing_directive(self):
        self.caught(broken(" base-uri 'none';", ""), "CSP: no base-uri")

    def test_a_second_policy(self):
        self.caught(broken('<meta name="referrer"', f'<meta http-equiv="content-security-policy" content="{POLICY}"><meta name="referrer"'),
                    "2 policies")

    def test_no_referrer_policy(self):
        self.caught(broken('<meta name="referrer" content="no-referrer">', ""), "no-referrer")

    # Nothing off the page.
    def test_an_outside_address(self):
        self.caught(broken("</body>", '<a href="https://example.org/">x</a></body>'), "an address of another site")

    def test_an_outside_address_in_capitals_or_another_scheme(self):
        self.caught(broken("</body>", '<a href="HTTPS://example.org/">x</a></body>'), "an address of another site")
        self.caught(broken("</body>", '<a href="ftp://example.org/">x</a></body>'), "an address of another site")

    def test_a_protocol_relative_address(self):
        self.caught(broken("</body>", '<img src="//example.org/x.png"></body>'), "an address of another site: //example.org")
        self.caught(broken("</body>", "<img src=//example.org/x.png></body>"), "an address of another site: //example.org")
        self.caught(broken("</style>", "body{background:url(//example.org/x.png)}</style>"), "an address of another site")

    def test_a_backslash_address(self):
        self.caught(broken("</body>", '<a href="/\\example.org/">x</a></body>'), "starting /\\")

    def test_a_listed_address_loaded_not_linked(self):
        self.caught(broken("</body>", f'<img src="{LINK}"></body>'), "used other than as a link")

    def test_a_link_to_an_unlisted_page(self):
        self.caught(broken("</body>", '<a href="other.html">x</a></body>'), "not listed in page-links.json")

    def test_a_way_to_send_or_leave(self):
        for sender in ('fetch("/x")', "navigator.sendBeacon('/x')", "new Image().src='/x'",
                       "localStorage.setItem('k','v')", "import('./x.js')", "window.open('/x')",
                       "location.href='/x'", "location='/x'", "new RTCPeerConnection()", "new Worker('w.js')"):
            self.caught(broken("</script>", sender + ";</script>"), "a way to send, keep or leave")
        self.caught(broken('<meta name="referrer"', '<meta http-equiv="refresh" content="0;url=/x"><meta name="referrer"'),
                    'http-equiv="refresh"')
        self.caught(broken("</body>", '<object data="/x"></object></body>'), "<object")

    def test_another_link_element(self):
        self.caught(broken("</head>", '<link rel="dns-prefetch" href="/x"></head>'), "a <link> other than the empty icon")

    def test_a_link_to_nothing(self):
        self.caught(broken("</body>", '<a href="#no-such-place">x</a></body>'), "which no element is")

    # No numbers by default.
    def test_a_figure_in_the_words(self):
        self.caught(broken("seasons and hazards.", "seasons and hazards. 377 of 480 tests passed."),
                    "'377'")

    def test_a_figure_as_a_tile(self):
        self.caught(broken("</body>", '<div class="n">345</div></body>'), "'345'")

    def test_a_one_digit_tile(self):
        self.caught(broken("</body>", "<p><b>9</b> conversations</p></body>"), "'9'")
        self.caught(broken("</body>", '<div class="n">7</div></body>'), "'7'")

    def test_a_footnote_marker_passes_only_as_a_footnote(self):
        self.assertEqual(check_page.problems(broken("</body>", "<p>text<sup>8</sup></p></body>"), ALLOWED, LINKS), [])

    def test_a_figure_in_an_attribute(self):
        self.caught(broken("</body>", '<span aria-label="345 bricks built">x</span></body>'), "'345'")
        self.caught(broken("</body>", '<span title="Brick 480">x</span></body>'), "'480'")
        self.caught(broken('content="Homepage design study', 'content="Homepage design study with 37 bricks'), "'37'")

    def test_a_figure_the_script_shows(self):
        self.caught(broken('desc:"figures and haiku, a long world run',
                           'desc:"figures and haiku, a 72-hour world run'), "'72'")

    def test_a_figure_in_other_script_strings(self):
        self.caught(broken("</script>", "var a='377 of 480 passed';</script>"), "'377'")
        self.caught(broken("</script>", "var a=`${x} of 480 passed`;</script>"), "'480'")
        self.caught(broken("</script>", 'var a="414M";</script>'), "'414'")
        self.caught(broken("</script>", 'var a="345";</script>'), "'345'")

    def test_a_figure_in_css_content(self):
        self.caught(broken("</style>", '.x::after{content:"345 bricks"}</style>'), "'345'")

    def test_a_rounded_parameter_count(self):
        self.caught(broken("414,720,579 parameters", "414M parameters"), "'414'")

    def test_names_and_dates_are_pinned(self):
        self.caught(broken("seasons and hazards.", "seasons and hazards. Brick 480 of Brick 345 passed."), "'480'")
        self.caught(broken("seasons and hazards.", "seasons and hazards. 2000 tests passed."), "'2000'")
        self.caught(broken("seasons and hazards.", "seasons and hazards. Stage 015 is planned."), "'015'")
        self.caught(broken("seasons and hazards.", "seasons and hazards. See Fig. 7."), "'7'")


if __name__ == "__main__":
    unittest.main()
