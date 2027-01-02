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
    if old == "</script>":
        # Code goes into the page's main script, the last one; the first </script> closes the palette schedule's data block.
        head, tail = PAGE.rsplit(old, 1)
        assert "var drifting=" not in head[head.rindex("<script"):], "the last script is the main script"
        return head + new + tail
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
        self.caught(broken("</body>", '<a href="/\\example.org/">x</a></body>'), "starting with a backslash")
        self.caught(broken("</body>", '<img src="\\\\host/x.png"></body>'), "starting with a backslash")

    def test_a_listed_address_loaded_not_linked(self):
        self.caught(broken("</body>", f'<img src="{LINK}"></body>'), "used other than as a link")

    def test_a_link_to_an_unlisted_page(self):
        self.caught(broken("</body>", '<a href="other.html">x</a></body>'), "<a href> to somewhere not an anchor or a listed link")

    def test_a_way_to_send_or_leave(self):
        for sender in ('fetch("/x")', "navigator.sendBeacon('/x')", "new Image().src='/x'",
                       "localStorage.setItem('k','v')", "import('./x.js')", "window.open('/x')",
                       "location.href='/x'", "location='/x'", "new RTCPeerConnection()", "new Worker('w.js')"):
            self.caught(broken("</script>", sender + ";</script>"), "a way to send, keep or leave")
        self.caught(broken('<meta name="referrer"', '<meta http-equiv="refresh" content="0;url=/x"><meta name="referrer"'),
                    "a meta http-equiv other than the policy: refresh")
        self.caught(broken("</body>", '<object data="/x"></object></body>'), "<object")

    def test_the_first_attribute_value_counts(self):
        # A browser keeps an attribute's first value, so a second can't hide it.
        self.caught(broken("</body>", '<a href="https:&#47;&#47;example.invalid/" href="#now">x</a></body>'), "example.invalid")
        self.caught(broken('<meta http-equiv="Content-Security-Policy" content="',
                           '<meta http-equiv="Content-Security-Policy" content="default-src * \'unsafe-inline\'" content="'), "default-src is *")

    def test_the_policy_in_the_body(self):
        page = PAGE.replace('<meta http-equiv="Content-Security-Policy"', '<meta name="x"', 1)
        policy = check_page.read(PAGE).metas
        csp = next(m for m in policy if m.get("http-equiv") == "Content-Security-Policy")["content"]
        page = page.replace("</body>", f'<meta http-equiv="Content-Security-Policy" content="{csp}"></body>')
        self.caught(page, "not in the head")

    def test_addresses_in_any_attribute_as_decoded(self):
        for markup in ('<area href="\\\\example.invalid/">', '<svg><a xlink:href="https:&#47;&#47;example.invalid/">x</a></svg>',
                       '<img src="https&#58;&#47;&#47;example.invalid/x.png">', '<img src="\\/host/x.png">',
                       '<video poster="//example.invalid/x.png"></video>', '<img srcset="a.png 1x, //example.invalid/b.png 2x">'):
            found = check_page.problems(broken("</body>", markup + "</body>"), ALLOWED, LINKS)
            self.assertTrue(any("not an anchor or a listed link" in p for p in found), (markup, found))

    def test_escaped_addresses_in_scripts_and_styles(self):
        self.caught(broken("</script>", 'var u="https:\\/\\/example.invalid/p.png";</script>'), "an address of another site")
        self.caught(broken("</script>", 'var u="https:\\x2f\\x2fexample.invalid/";</script>'), "an address of another site")
        self.caught(broken("</style>", 'b{background:url("https:\\2f\\2f example.invalid/x.png")}</style>'), "an address of another site")

    def test_navigation_by_script(self):
        self.caught(broken("</script>", "open('/x');</script>"), "open()")
        self.caught(broken("</script>", "window['location']='/x';</script>"), "open()")

    def test_anchors_however_quoted(self):
        self.caught(broken("</body>", "<a href=#nowhere>x</a></body>"), "which no element is")
        self.caught(broken("</body>", "<a href='#nowhere'>x</a></body>"), "which no element is")

    def test_the_head_ends_where_a_browser_ends_it(self):
        # An element or text before the policy ends the head, so a browser
        # puts the policy in the body and ignores it.
        csp = next(m for m in check_page.read(PAGE).metas if m.get("http-equiv") == "Content-Security-Policy")["content"]
        bare = PAGE.replace('<meta http-equiv="Content-Security-Policy"', '<meta name="x"', 1)
        for before in ("<div></div>", "x", "<svg></svg>"):
            page = bare.replace('<meta name="referrer"', before + f'<meta http-equiv="Content-Security-Policy" content="{csp}"><meta name="referrer"', 1)
            self.caught(page, "not in the head")
        page = bare.replace('<meta name="referrer"', f'<noscript><meta http-equiv="Content-Security-Policy" content="{csp}"></noscript><meta name="referrer"', 1)
        self.caught(page, "not in the head")
        self.caught(broken('<meta name="referrer" content="no-referrer">', '<noscript><meta name="referrer" content="no-referrer"></noscript>'), "no-referrer")

    def test_the_policy_split_as_a_browser_splits_it(self):
        self.caught(broken("default-src 'none'", "default-src&#160;'none'"), "not a directive name a browser reads")

    def test_any_refresh(self):
        for markup in ("<meta http-equiv='refresh' content='1;url=/x'>", '<meta http-equiv = "refresh" content="1">',
                       '<meta http-equiv="&#114;efresh" content="1">'):
            self.caught(broken('<meta name="referrer"', markup + '<meta name="referrer"'), "other than the policy: refresh")

    def test_inline_handlers_and_svg_animation(self):
        self.caught(broken("</body>", '<a href="#now" onclick="this.href=&quot;http:&#47;&#47;example.invalid/&quot;">x</a></body>'), "an inline handler")
        self.caught(broken("</body>", '<svg><a href="#now"><set attributeName="href" to="http:&#47;&#47;example.invalid/"/>x</a></svg></body>'), "an SVG animation element")

    def test_scripts_and_styles_as_the_parser_ends_them(self):
        self.caught(broken("</body>", '<script>document.title="345";</script ></body>'), "'345'")
        self.caught(broken("</body>", '<script>var r=/"/; document.title="Records 345";</script></body>'), "'345'")

    def test_every_string_in_css(self):
        for css in ('.x::after{content:"" "345"}', '.x::after{content:open-quote "345"}', '.x::after{CONTENT:"345"}',
                    '.x::after{content:/**/"345"}', ':root{--n:"345 tests"}'):
            self.caught(broken("</style>", css + "</style>"), "'345'")
        self.caught(broken("</body>", '<span style="--n:\'480 tests\'">x</span></body>'), "'480'")

    def test_escapes_in_style_attributes_and_continuations(self):
        self.caught(broken("</body>", '<span style="background:url(\'http:\\2f\\2f example.invalid/x.png\')">x</span></body>'), "an address of another site")
        self.caught(broken("</style>", 'b{background:url("http:\\2f\t\\2f example.invalid/x.png")}</style>'), "an address of another site")
        self.caught(broken("</script>", 'var u="http:/\\\n/example.invalid/";</script>'), "an address of another site")

    def test_more_shown_numbers(self):
        for markup in ('<input value="345 tests">', '<span aria-valuenow="345">x</span>', '<span aria-roledescription="345 bricks">x</span>'):
            self.caught(broken("</body>", markup + "</body>"), "'345'")
        self.caught(broken('<meta name="referrer"', '<meta property="og:title" content="377 of 480"><meta name="referrer"'), "'377'")

    def test_anchors_to_hidden_ids_do_not_land(self):
        self.caught(broken("</body>", '<template><p id="ghost"></p></template><a href="#ghost">x</a></body>'), "which no element is")
        self.caught(broken("</body>", '<noscript><p id="ghost2"></p></noscript><a href="#ghost2">x</a></body>'), "which no element is")

    def test_comment_forms_read_differently(self):
        self.caught(broken("</body>", '<!--> <a href="http:&#47;&#47;example.invalid/">x</a> --></body>'), "comment form")

    def test_another_link_element(self):
        self.caught(broken("</head>", '<link rel="dns-prefetch" href="/x"></head>'), "a <link> other than the empty icon")

    def test_a_link_to_nothing(self):
        self.caught(broken("</body>", '<a href="#no-such-place">x</a></body>'), "which no element is")

    def test_a_date_shown_by_a_script(self):
        # The palette schedule's dates are allowed in its data block only, not in a script that shows one.
        self.caught(broken("slider.value=rest; apply(rest);", 'slider.value=rest; apply(rest); label.textContent="2026-12-24";'), "'2026-12-24'")

    def test_a_date_in_a_script_with_the_schedules_id(self):
        # Only the JSON data block counts as the schedule: a script with its id, run as code, is a script.
        self.caught(broken("</head>", '<script id="palette-schedule">label.textContent="2026-12-24";</script></head>'), "'2026-12-24'")

    def test_a_date_in_an_element_named_like_the_scope(self):
        self.caught(broken("</body>", "<p>Updated <palette-schedule>2026-12-24</palette-schedule></p></body>"), "'2026-12-24'")

    def test_script_cases_reach_the_main_script(self):
        self.caught(broken("</script>", 'var d="2026-12-24";</script>'), "'2026-12-24'")

    def test_a_date_in_another_data_block(self):
        self.caught(broken("</head>", '<script type="application/json" id="other">{"d": "2026-12-24"}</script></head>'), "'2026-12-24'")

    # No numbers by default.
    def test_a_figure_in_the_words(self):
        self.caught(broken("seasons and hazards.", "seasons and hazards. 377 of 480 tests passed."),
                    "'377'")

    def test_a_figure_as_a_tile(self):
        self.caught(broken("</body>", '<div class="n">345</div></body>'), "'345'")

    def test_a_lone_year_not_on_the_page(self):
        self.caught(broken("</body>", '<div class="n">1999</div><div class="l">Records</div></body>'), "'1999'")

    def test_list_numbering_and_other_shown_attributes(self):
        self.caught(broken("</body>", '<ol start="345"><li>x</li></ol></body>'), "'345'")
        self.caught(broken("</body>", '<ol><li value="37">x</li></ol></body>'), "'37'")
        self.caught(broken("</body>", '<span aria-description="480 tests">x</span></body>'), "'480'")
        self.caught(broken('<meta name="referrer"', '<meta property="og:description" content="377 of 480 passed"><meta name="referrer"'), "'377'")

    def test_the_parameter_count_is_pinned_to_neuromod(self):
        self.caught(broken("seasons and hazards.", "seasons and hazards. Mycelia has 414,720,579 parameters."), "'414,720,579'")

    def test_a_one_digit_tile(self):
        self.caught(broken("</body>", "<p><b>9</b> conversations</p></body>"), "'9'")
        self.caught(broken("</body>", '<div class="n">7</div></body>'), "'7'")

    def test_a_footnote_marker_passes_only_as_a_footnote(self):
        self.assertEqual(check_page.problems(broken("</body>", "<p>text<sup>8</sup></p></body>"), ALLOWED, LINKS), [])

    def test_a_figure_in_an_attribute(self):
        self.caught(broken("</body>", '<span aria-label="345 bricks built">x</span></body>'), "'345'")
        self.caught(broken("</body>", '<span title="Brick 480">x</span></body>'), "'480'")
        self.caught(broken('content="The Open Project, at the midpoint', 'content="The Open Project, with 37 bricks, at the midpoint'), "'37'")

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


    # The fourth review's breaks, each passing the check before it was fixed.
    def test_more_ways_the_head_ends(self):
        csp = next(m for m in check_page.read(PAGE).metas if m.get("http-equiv") == "Content-Security-Policy")["content"]
        bare = PAGE.replace('<meta http-equiv="Content-Security-Policy"', '<meta name="x"', 1)
        for before in ("&nbsp;", "\u2003", "\x0b", "</br>", "</body>", "</html>"):
            page = bare.replace('<meta name="referrer"', before + f'<meta http-equiv="Content-Security-Policy" content="{csp}"><meta name="referrer"', 1)
            self.caught(page, "not in the head")

    def test_a_string_in_css_after_an_escaped_quote(self):
        self.caught(broken("</style>", '#a::before{content:"x\\""} #b::after{content:" 345 tests"}</style>'), "'345'")
        self.caught(broken("</style>", '#a::before{content:"/*"} #b::after{content:"345 tests"} /* end */</style>'), "'345'")

    def test_a_special_scheme_without_slashes(self):
        self.caught(broken("</style>", "b{background:url(https:example.invalid/x.png)}</style>"), "without //")
        self.caught(broken("</style>", 'b{background:url("https:\\5c host/x.png")}</style>'), "without //")
        self.caught(broken("</script>", "a.href='http:example.invalid/';</script>"), "without //")

    def test_an_address_in_any_attribute_decoded(self):
        self.caught(broken("</body>", '<svg><rect fill="url(https:&#47;&#47;example.invalid/x.svg#g)"/></svg></body>'), "an address of another site in an attribute")

    def test_more_ways_to_send_or_leave(self):
        for code in ("location  ='/x'", "location\t='/x'", "location['href']='/x'", "loc\\u0061tion.href='/x'",
                     "\\u006cocalStorage.setItem('k','v')", "self.open('/x')", "fetch ('/x')"):
            found = check_page.problems(broken("</script>", code + ";</script>"), ALLOWED, LINKS)
            self.assertTrue(any("a way to send, keep or leave" in p for p in found), (code, found))
        self.caught(broken("</style>", "@\\69mport url(x.css);</style>"), "@import")

    def test_every_aria_attribute_but_id_references(self):
        for attr in ("aria-placeholder", "aria-braillelabel", "aria-rowindextext", "aria-setsize", "aria-level", "aria-rowcount"):
            self.caught(broken("</body>", f'<span {attr}="345 bricks">x</span></body>'), "'345'")
        self.assertEqual([p for p in check_page.problems(broken("</body>", '<span aria-labelledby="a345">x</span></body>'), ALLOWED, LINKS) if "345" in p], [])

    def test_metas_by_name_property_or_itemprop(self):
        self.caught(broken('<meta name="referrer"', '<meta name="x" property="og:description" content="345 bricks"><meta name="referrer"'), "'345'")
        self.caught(broken('<meta name="referrer"', '<meta itemprop="description" content="345 bricks"><meta name="referrer"'), "'345'")

    def test_a_cdata_section(self):
        self.caught(broken("</body>", '<![CDATA[ <a href="https://example.invalid/">x</a> ]]></body>'), "read differently")

    def test_the_svg_namespace_only_as_a_quoted_string(self):
        self.caught(broken("</style>", "b{background:url(http://www.w3.org/2000/svg)}</style>"), "an address of another site")


    # The fifth review's.
    def test_strings_inside_a_template(self):
        self.caught(broken("</script>", 'el.textContent = `${ok ? "all 480 tests passed" : "some failed"}`;</script>'), "'480'")
        self.caught(broken("</script>", 'x = `${1 ? "345 bricks" : ""}`;</script>'), "'345'")

    def test_more_location_forms(self):
        for code in ('location += "#now"', 'location?.assign("#now")'):
            self.caught(broken("</script>", code + ";</script>"), "a way to send, keep or leave")

    def test_speculation_rules(self):
        self.caught(broken("</body>", '<script type="speculationrules">{"prefetch":[{"source":"list","urls":["/x"]}]}</script></body>'), "speculationrules")

    def test_a_template_inside_a_template(self):
        # A template inside a ${...} part is read as a template, at any depth.
        self.caught(broken("</script>", "var t = `${ok ? `all 480 tests passed` : 'some failed'}`;</script>"), "'480'")
        self.caught(broken("</script>", "var t = `${a ? `${b ? `480 of them` : ''}` : ''}`;</script>"), "'480'")
        self.caught(broken("</script>", "var t = `${{a: `480 here`}.a}`;</script>"), "'480'")
        self.assertEqual(check_page.strings("`a ${x ? `b ${'c'}` : \"d\"} e`"), ["a   e", "b  ", "c", "d"])

    def test_a_regular_expression_inside_a_template_part(self):
        # A quote or a slash in a regular expression inside ${...} doesn't
        # end the template early, and the template's own text is read.
        for rx in ("/'/g", '/"/g', "/\\//g", "/[`]/g", "/}/g"):
            self.caught(broken("</script>", f"var t = `${{s.replace({rx}, '-')}}: 377 of 480 tests passed`;</script>"), "'480'")
        self.assertEqual(check_page.strings("`${a / 2} b ${c.match(/'/)} d`"), ["  b   d"])

    def test_a_division_after_a_postfix_increment(self):
        # A / after ++ or -- is a division, inside a template's ${...} part
        # and outside one, so the string after it is still read.
        for code in ("var t = `${i++ / 2} of 480 tests`;", 'var t = i++ / 2 + " of 480 tests";',
                     "var t = `${i-- / 2} of 480 tests`;", 'var t = i-- / 2 + " of 480 tests";'):
            self.caught(broken("</script>", code + "</script>"), "'480'")
        # And a regular expression after a plain + or - is still one.
        self.assertEqual(check_page.strings("x = a + /'/.source + 'b c'"), ["b c"])

    def test_a_comment_opener_in_a_script(self):
        self.caught(broken("</script>", "var x = 1; <!-- y\n</script>"), "<!-- in a script")

    def test_ways_to_send_where_they_can_run(self):
        # In a tag, an attribute that is not words, a script or a style.
        for page in (broken("</body>", '<a href="javascript:void 0">x</a></body>'),
                     broken("</body>", '<iframe title="x"></iframe></body>'),
                     broken("</body>", '<img alt="" ping="/x"></body>'),
                     broken("</body>", '<script type="speculationrules">{}</script></body>'),
                     broken("</body>", '<meta name="description" http-equiv="refresh" content="0;url=javascript:x"></body>'),
                     broken("</body>", '<div style="background: url(javascript:x)"></div></body>')):
            self.caught(page, "a way to send, keep or leave")

    def test_honest_edits_the_check_allows(self):
        # An inline SVG's namespace, a single-quoted one in a script, and prose
        # with a colon are not addresses of other sites.
        for page in (broken("</body>", '<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true"></svg></body>'),
                     broken("</script>", "var n='http://www.w3.org/2000/svg';</script>"),
                     broken("seasons and hazards.", "seasons and hazards. File: the record.")):
            self.assertEqual(check_page.problems(page, ALLOWED, LINKS), [])
        # Prose may name what the page must not do, in its text and in the
        # attributes shown as words.
        for words in ("Plain HTML, CSS and JavaScript: nothing else.", "Each record has a location.",
                      "Each worker (human or AI) signs.", "Nothing to import (or fetch (later)).",
                      "Ask the navigator.", "No form, no iframe, no websocket."):
            self.assertEqual(check_page.problems(broken("seasons and hazards.", "seasons and hazards. " + words),
                                                 ALLOWED, LINKS), [], words)
            self.assertEqual(check_page.problems(broken("</body>", f'<span title="{words}"></span></body>'),
                                                 ALLOWED, LINKS), [], words)
        # Words a script or style shows, and an input's value, are still matched.
        for page in (broken("</script>", 'var w = "Each record has a location.";</script>'),
                     broken("</style>", '.x::after{content:"Each record has a location."}</style>'),
                     broken("</body>", '<input type="submit" value="JavaScript: nothing else"></body>')):
            self.caught(page, "a way to send, keep or leave")


if __name__ == "__main__":
    unittest.main()
