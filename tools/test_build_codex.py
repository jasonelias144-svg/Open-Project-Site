"""Tests for the Living Codex excerpt pages (tools/build_codex.py).

The pages must carry the source text's words exactly, whole and in order
(checked against the source file itself, not through the builder's own
parsing); say who wrote it; name the record lines each page shows; carry
their own policy (pinned here, not read from the builder); pass the site's
page checks (tools/check_page.py) apart from its rule for numbers, since
the Codex pages' numbers are the book's own and the footer's record
identifier and line numbers; reach no other site; and every link on them
must land. codex/ holds nothing else, and no links.
"""
import hashlib
import html
import re
import sys
import unittest
from html.parser import HTMLParser
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_codex  # noqa: E402
import check_page  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
CODEX = ROOT / "codex"
PAGES = ["index.html", "part-59.html", "part-60.html"]
# The Codex pages' policy, as a literal: no scripts at all, inline styles,
# data: images, and nothing else.
POLICY_TEXT = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"
CODEX_POLICY = {"default-src": ["'none'"], "style-src": ["'unsafe-inline'"], "img-src": ["data:"],
                "base-uri": ["'none'"], "form-action": ["'none'"]}
# The Codex pages' numbers are the book's (Parts, sections, steps) and the
# footer's record identifier and line numbers, not project figures
# (decision 0023), so the number rule is switched off for them.
ANY_NUMBER = [{"pattern": r"\d(?:[\d,.]*\d)?"}]


class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.urls, self.ids, self.metas = [], set(), []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if "id" in a:
            self.ids.add(a["id"])
        if tag == "meta":
            self.metas.append(a)
        for k in check_page.URL_ATTRS:
            if k in a:
                self.urls.append((tag, k, a[k]))


class Units(HTMLParser):
    """The text of a Part page's body, in order, one unit per paragraph line
    (a <br> ends one), list item, table cell, heading or line of a <pre>:
    from the h1 to the pager, leaving out the credit line and the contents
    list (<details>)."""
    UNIT = {"p", "li", "th", "td", "h2", "h3", "pre"}

    def __init__(self):
        super().__init__()
        self.units, self.buf = [], None
        self.on = self.done = self.contents = False

    def reading(self):
        return self.on and not self.done and not self.contents

    def flush(self, pre=False):
        if self.buf is not None:
            parts = self.buf.split("\n") if pre else [self.buf]
            self.units.extend(u for u in (" ".join(x.split()) for x in parts) if u)
            self.buf = ""

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "nav" and a.get("class") == "pager":
            self.done = True
        if tag == "details":
            self.contents = True
        if not self.reading():
            return
        if tag in self.UNIT and "credit" not in (a.get("class") or "").split():
            self.buf = ""
        elif tag == "br":
            self.flush()

    def handle_endtag(self, tag):
        if tag == "h1":
            self.on = True
        elif tag == "details":
            self.contents = False
        elif self.reading() and tag in self.UNIT:
            self.flush(pre=(tag == "pre"))
            self.buf = None

    def handle_data(self, data):
        if self.reading() and self.buf is not None:
            self.buf += data


PART_LINE = re.compile(r"^PART [IVXLCDM]+ — \S")
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}


def source_parts():
    """Each Part of the source file as (first line, last line, its words in
    order), read straight from the file: a Part runs from its PART line to
    the next; blank lines and lone "⸻" lines show no words, and a leading
    "* " is a list's marker."""
    lines = build_codex.SOURCE.read_text(encoding="utf-8").split("\n")
    if lines and lines[-1] == "":
        lines.pop()
    starts = [i for i, l in enumerate(lines) if PART_LINE.match(l)]
    out = []
    for k, a in enumerate(starts):
        b = starts[k + 1] if k + 1 < len(starts) else len(lines)
        words = []
        for l in lines[a:b]:
            t = l.strip()
            if not t or t == "⸻":
                continue
            if t.startswith("* "):
                t = t[2:]
            words.extend(t.split())
        out.append((a, b - 1, words))
    return out


class Words(HTMLParser):
    """The words a Part page shows, in order, from its first kicker (the
    PART line) to the pager, leaving out the contents list and the credit
    line, which aren't the book's."""

    def __init__(self):
        super().__init__()
        self.words, self.stack = [], []
        self.on = self.done = False
        self.skip_at = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        cls = (a.get("class") or "").split()
        if tag == "nav" and "pager" in cls:
            self.done = True
        if tag == "p" and "kicker" in cls:
            self.on = True
        if tag in VOID:
            return
        self.stack.append(tag)
        if self.skip_at is None and (tag == "details" or "credit" in cls):
            self.skip_at = len(self.stack)

    def handle_endtag(self, tag):
        if tag in VOID or tag not in self.stack:
            return
        while self.stack:
            t = self.stack.pop()
            if self.skip_at is not None and len(self.stack) < self.skip_at:
                self.skip_at = None
            if t == tag:
                break

    def handle_data(self, data):
        if self.on and not self.done and self.skip_at is None:
            self.words.extend(data.split())


def page_words(text):
    w = Words()
    w.feed(text)
    return w.words


def read(path):
    p = Links()
    p.feed(path.read_text(encoding="utf-8"))
    return p


def expected_units(body):
    """The units a Part's body must show, in order, from the source alone:
    each line, a bullet without its '* ', a table row's cells, a separator
    (⸻) showing none."""
    out = []
    for b in build_codex.blocks(body):
        bullets = all(x.startswith("* ") for x in b)
        table = sum("\t" in x for x in b) >= 2
        for x in b:
            if x.strip() == "⸻" and len(b) == 1:
                continue
            if bullets:
                x = x[2:]
            cells = x.split("\t") if table else [x]
            out.extend(u for u in (" ".join(c.split()) for c in cells) if u)
    return out


def lands(path, value):
    """A link on a Codex page that is a plain relative path to a file of the
    site (and, with a fragment, to an element there)."""
    target, _, frag = value.partition("#")
    if target.startswith("/") or "\\" in target or ":" in target or "//" in target or "%" in target:
        return False
    dest = (path.parent / target).resolve() if target else path
    if not dest.is_file() or not dest.is_relative_to(ROOT):
        return False
    return not frag or dest.suffix != ".html" or frag in read(dest).ids


class Pages(unittest.TestCase):
    def test_the_pages_match_the_source(self):
        self.assertEqual(build_codex.main(["--check"]), 0)

    def test_the_source_is_the_published_text(self):
        raw = build_codex.SOURCE.read_bytes()
        self.assertEqual(hashlib.sha256(raw).hexdigest(), build_codex.SOURCE_SHA256)

    def test_codex_holds_only_the_pages_and_their_source(self):
        files = sorted(p.relative_to(CODEX).as_posix() for p in CODEX.rglob("*") if p.is_file())
        self.assertEqual(files, sorted(PAGES + ["source/README.md", "source/the-living-codex-parts-lix-lx.txt"]))
        parts = build_codex.parse(build_codex.SOURCE.read_text(encoding="utf-8"))
        self.assertEqual([(p["roman"], p["ptitle"]) for p in parts], [("LIX", "IDENTITY"), ("LX", "COMMUNION")])

    def test_each_part_shows_the_source_words_in_order(self):
        # Independent of the builder: the source file's own lines, and the
        # page's words.
        parts = source_parts()
        self.assertEqual(len(parts), 2)
        for (first, last, words), name in zip(parts, ["part-59.html", "part-60.html"]):
            got = page_words((CODEX / name).read_text(encoding="utf-8"))
            self.assertEqual(len(got), len(words), name)
            self.assertEqual(got, words, name)

    def test_each_separator_is_a_rule(self):
        # Every lone "⸻" line after a Part's Chapter title is a rule (<hr>)
        # on its page; the ones between the PART and Chapter lines aren't.
        lines = build_codex.SOURCE.read_text(encoding="utf-8").split("\n")
        for (first, last, _), name in zip(source_parts(), ["part-59.html", "part-60.html"]):
            part = lines[first:last + 1]
            chapter = next(i for i, l in enumerate(part) if re.fullmatch(r"Chapter \d+", l.strip()))
            title = next(i for i in range(chapter + 1, len(part)) if part[i].strip())
            rules = sum(1 for l in part[title + 1:] if l.strip() == "⸻")
            page = (CODEX / name).read_text(encoding="utf-8")
            self.assertGreater(rules, 0, name)
            self.assertEqual(page.count("<hr>"), rules, name)

    def test_each_page_names_its_record_lines(self):
        # Record line numbers from where each Part starts in the source file.
        parts = source_parts()
        rng = lambda a, b: f"{build_codex.FIRST_LINE + a:,} to {build_codex.FIRST_LINE + b:,}"
        for (first, last, _), name, roman in zip(parts, ["part-59.html", "part-60.html"], ["LIX", "LX"]):
            self.assertIn(f"Part {roman}: record {build_codex.RECORD}, lines {rng(first, last)}.",
                          (CODEX / name).read_text(encoding="utf-8"), name)
        whole = rng(parts[0][0], parts[-1][1])
        self.assertEqual(whole, "97,828 to 102,533")
        self.assertIn(f"Parts LIX and LX: record {build_codex.RECORD}, lines {whole}; the subtitle: line 3.",
                      (CODEX / "index.html").read_text(encoding="utf-8"))
        readme = " ".join((CODEX / "source" / "README.md").read_text(encoding="utf-8").split())
        self.assertIn(whole, readme)

    def test_each_part_shows_its_whole_text_in_order(self):
        # Block by block, as the builder lays it out (the test above checks
        # the words against the source file itself).
        parts = build_codex.parse(build_codex.SOURCE.read_text(encoding="utf-8"))
        for p in parts:
            u = Units()
            u.feed((CODEX / build_codex.part_file(p["n"])).read_text(encoding="utf-8"))
            self.assertEqual(u.units, expected_units(p["body"]), f"Part {p['roman']}")

    def test_every_page_says_who_wrote_it(self):
        self.assertTrue(build_codex.CREDIT and "ChatGPT" in build_codex.CREDIT)
        # The founder's wording: ChatGPT wrote it, from DeepSeek's small original, and he produced it.
        self.assertTrue(build_codex.CREDIT.startswith("Written by ChatGPT") and "DeepSeek" in build_codex.CREDIT
                        and build_codex.CREDIT.endswith("Produced by Jason Skophammer."))
        credit = html.escape(build_codex.CREDIT, quote=True)
        for name in PAGES:
            page = (CODEX / name).read_text(encoding="utf-8")
            # At the top (under the subtitle, or under a Part's heading) and
            # in the footer.
            self.assertIn(f'<p class="credit">{credit}</p>', page, name)
            self.assertIn(f"<footer><p>{credit} ", page, name)
            if name == "index.html":
                subtitle = html.escape(build_codex.SUBTITLE, quote=True)
                self.assertIn(f'<p><i>{subtitle}</i></p><p class="credit">{credit}</p>', page, name)
            else:
                self.assertIn(f'</h1>\n<p class="credit">{credit}</p>', page, name)

    def test_the_provenance_is_written_down(self):
        readme = (CODEX / "source" / "README.md").read_text(encoding="utf-8")
        raw = build_codex.SOURCE.read_bytes()
        newlines = raw.count(b"\n")
        for fact in (build_codex.RECORD, build_codex.SOURCE_SHA256, f'"{build_codex.SUBTITLE}"',
                     f"{len(raw):,} bytes", f"{newlines:,}", build_codex.CREDIT):
            self.assertIn(fact, " ".join(readme.split()), fact)

    def test_the_policy_and_no_referrer(self):
        self.assertEqual(build_codex.POLICY, POLICY_TEXT)
        for name in PAGES:
            text = (CODEX / name).read_text(encoding="utf-8")
            metas = read(CODEX / name).metas
            csp = [m for m in metas if m.get("http-equiv", "").lower() == "content-security-policy"]
            self.assertEqual([m["content"] for m in csp], [POLICY_TEXT], name)
            self.assertEqual([m.get("content") for m in metas if m.get("name", "").lower() == "referrer"],
                             ["no-referrer"], name)
            self.assertNotIn("<script", text.lower(), name)

    def test_the_site_page_checks_pass(self):
        # check_page.py's checks, with the Codex policy and no number rule.
        # Its only complaint may be about the relative links it doesn't list,
        # and each of those must land (lands()).
        for name in PAGES:
            path = CODEX / name
            ok = {f"<a href> to somewhere not an anchor or a listed link: {v}"
                  for tag, attr, v in read(path).urls if tag == "a" and attr == "href" and lands(path, v)}
            found = [x for x in check_page.problems(path.read_text(encoding="utf-8"), ANY_NUMBER, policy=CODEX_POLICY)
                     if x not in ok]
            self.assertEqual(found, [], name)

    def test_no_other_site_and_every_link_lands(self):
        for name in PAGES:
            path = CODEX / name
            text = path.read_text(encoding="utf-8")
            self.assertNotRegex(text, r"(?i)\b(?:https?|wss?|ftp|file):|//[a-z0-9]", name)
            for tag, attr, value in read(path).urls:
                if tag == "link" and value == "data:,":
                    continue
                self.assertEqual((tag, attr), ("a", "href"), f"{name}: <{tag} {attr}>")
                self.assertTrue(lands(path, value), f"{name}: {value}")


class Breaks(unittest.TestCase):
    def test_a_changed_source_is_refused(self):
        saved = build_codex.SOURCE_SHA256
        try:
            build_codex.SOURCE_SHA256 = "0" * 64
            self.assertEqual(build_codex.main(["--check"]), 1)
        finally:
            build_codex.SOURCE_SHA256 = saved

    def test_no_credit_line_is_refused(self):
        saved = build_codex.CREDIT
        try:
            for empty in (None, "", "  "):
                build_codex.CREDIT = empty
                self.assertEqual(build_codex.main(["--check"]), 1)
        finally:
            build_codex.CREDIT = saved

    def test_a_stray_file_anywhere_under_codex_is_refused(self):
        for rel in ("extra.html", "extra.htm", "sub/extra.html", "source/extra.html", "x.svg"):
            stray = CODEX / rel
            made = not stray.parent.exists()
            try:
                stray.parent.mkdir(parents=True, exist_ok=True)
                stray.write_text("<script>fetch('x')</script>", encoding="utf-8")
                self.assertEqual(build_codex.main(["--check"]), 1, rel)
            finally:
                stray.unlink()
                if made:
                    stray.parent.rmdir()
        self.assertEqual(build_codex.main(["--check"]), 0)

    def test_a_page_is_checked_byte_for_byte(self):
        path = CODEX / "part-60.html"
        saved = path.read_bytes()
        try:
            for changed in (saved.replace(b"\n", b"\r\n"), saved.replace(b"\n", b"\r", 1)):
                path.write_bytes(changed)
                self.assertEqual(build_codex.main(["--check"]), 1)
        finally:
            path.write_bytes(saved)

    def test_the_word_check_sees_a_dropped_or_moved_paragraph(self):
        words = source_parts()[0][2]
        page = (CODEX / "part-59.html").read_text(encoding="utf-8")
        self.assertEqual(page_words(page), words)
        paras = re.findall(r"<p>[^<]*</p>", page)
        a, b = paras[10], paras[11]
        self.assertNotEqual(a, b)
        dropped = page.replace(a, "", 1)
        swapped = page.replace(a + "\n" + b, b + "\n" + a, 1)
        self.assertNotEqual(swapped, page)
        self.assertNotEqual(page_words(dropped), words)
        self.assertNotEqual(page_words(swapped), words)
        heading = re.search(r"<h2 [^>]*>[^<]*</h2>", page).group(0)
        self.assertNotEqual(page_words(page.replace(heading, "", 1)), words)

    def test_a_link_under_codex_is_refused(self):
        link = CODEX / "linked"
        try:
            link.symlink_to(ROOT / "tools", target_is_directory=True)
            self.assertEqual(build_codex.main(["--check"]), 1)
        finally:
            if link.is_symlink():
                link.unlink()
        self.assertEqual(build_codex.main(["--check"]), 0)

    def test_a_page_that_is_a_link_is_not_written_through(self):
        # Write mode refuses before writing anything, so the link's target
        # (here a scratch file) is left as it was.
        import tempfile
        page = CODEX / "part-60.html"
        saved = page.read_bytes()
        with tempfile.TemporaryDirectory() as d:
            target = Path(d) / "target.html"
            target.write_bytes(b"untouched")
            try:
                page.unlink()
                page.symlink_to(target)
                self.assertEqual(build_codex.main([]), 1)
                self.assertEqual(target.read_bytes(), b"untouched")
            finally:
                if page.is_symlink():
                    page.unlink()
                page.write_bytes(saved)
        self.assertEqual(build_codex.main(["--check"]), 0)

    def test_text_before_the_first_part_is_refused(self):
        with self.assertRaises(ValueError):
            build_codex.parse("A stray line\nPART LIX — IDENTITY\n\nChapter 59\n\nTitle\n")

    def test_roman_numerals(self):
        self.assertEqual([build_codex.roman_value(r) for r in ("LIX", "LX", "XLIV", "LXXIX")], [59, 60, 44, 79])


if __name__ == "__main__":
    unittest.main()
