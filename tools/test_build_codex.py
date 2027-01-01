"""Tests for the Living Codex excerpt pages (tools/build_codex.py).

The pages must match the source text exactly, carry the site's policy,
reach no other site, and every link on them must land.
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

ROOT = Path(__file__).resolve().parent.parent
CODEX = ROOT / "codex"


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
        for k in ("href", "src", "action", "srcset", "poster", "data"):
            if k in a:
                self.urls.append((tag, k, a[k]))


def read(path):
    p = Links()
    p.feed(path.read_text(encoding="utf-8"))
    return p


class Pages(unittest.TestCase):
    def test_the_pages_match_the_source(self):
        self.assertEqual(build_codex.main(["--check"]), 0)

    def test_the_source_is_the_published_text(self):
        raw = build_codex.SOURCE.read_bytes()
        self.assertEqual(hashlib.sha256(raw).hexdigest(), build_codex.SOURCE_SHA256)

    def test_only_the_published_parts(self):
        names = sorted(p.name for p in CODEX.glob("*.html"))
        self.assertEqual(names, ["index.html", "part-59.html", "part-60.html"])
        parts = build_codex.parse(build_codex.SOURCE.read_text(encoding="utf-8"))
        self.assertEqual([(p["roman"], p["ptitle"]) for p in parts], [("LIX", "IDENTITY"), ("LX", "COMMUNION")])

    def test_every_line_of_the_text_is_on_its_page(self):
        parts = build_codex.parse(build_codex.SOURCE.read_text(encoding="utf-8"))
        for p in parts:
            page = (CODEX / build_codex.part_file(p["n"])).read_text(encoding="utf-8")
            for line in p["body"]:
                t = line.rstrip("\r").strip()
                if not t or t == "⸻":
                    continue
                if t.startswith("* "):
                    t = t[2:]
                for cell in t.split("\t"):
                    cell = cell.strip()
                    if cell:
                        self.assertIn(html.escape(cell, quote=True), page, f"Part {p['roman']}: {cell[:60]!r}")

    def test_the_policy_and_no_referrer(self):
        for path in CODEX.glob("*.html"):
            metas = read(path).metas
            csp = [m for m in metas if m.get("http-equiv", "").lower() == "content-security-policy"]
            self.assertEqual([m["content"] for m in csp], [build_codex.POLICY], path.name)
            self.assertIn({"name": "referrer", "content": "no-referrer"}, metas, path.name)

    def test_no_other_site_and_every_link_lands(self):
        for path in CODEX.glob("*.html"):
            text = path.read_text(encoding="utf-8")
            self.assertNotRegex(text, r"(?i)\b(?:https?|wss?|ftp|file):|//[a-z0-9]", path.name)
            for tag, attr, value in read(path).urls:
                if tag == "link" and value == "data:,":
                    continue
                self.assertEqual((tag, attr), ("a", "href"), f"{path.name}: <{tag} {attr}>")
                target, _, frag = value.partition("#")
                self.assertFalse(target.startswith("/") or "\\" in target or ":" in target, f"{path.name}: {value}")
                dest = (path.parent / target).resolve() if target else path
                self.assertTrue(dest.is_file(), f"{path.name}: {value} doesn't land")
                self.assertTrue(dest.is_relative_to(ROOT), f"{path.name}: {value} leaves the site")
                if frag:
                    self.assertIn(frag, read(dest).ids, f"{path.name}: {value} names no element")


class Breaks(unittest.TestCase):
    def test_a_changed_source_is_refused(self):
        saved = build_codex.SOURCE_SHA256
        try:
            build_codex.SOURCE_SHA256 = "0" * 64
            self.assertEqual(build_codex.main(["--check"]), 1)
        finally:
            build_codex.SOURCE_SHA256 = saved

    def test_text_before_the_first_part_is_refused(self):
        with self.assertRaises(ValueError):
            build_codex.parse("A stray line\nPART LIX — IDENTITY\n\nChapter 59\n\nTitle\n")

    def test_roman_numerals(self):
        self.assertEqual([build_codex.roman_value(r) for r in ("LIX", "LX", "XLIV", "LXXIX")], [59, 60, 44, 79])


if __name__ == "__main__":
    unittest.main()
