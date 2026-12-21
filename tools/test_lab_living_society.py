"""Checks for the Living Society lab page (lab/living-society/). CC0.

- Gemini's files are unchanged: each matches the SHA-256 in Gemini's manifest
  (gemini-0052), as PROVENANCE.md records.
- The page and its scripts make no requests: no fetch, XMLHttpRequest,
  WebSocket, sendBeacon, EventSource or dynamic import, and no external URL
  except the link to the source on GitHub.
- Text goes into the page with textContent: no innerHTML, outerHTML,
  insertAdjacentHTML or document.write in the page's own script.
- The layer starts only after the visitor turns it on, or on a later visit
  when it was left on.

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
URL = re.compile(r"https?://[^\s\"'<>)]+")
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


if __name__ == "__main__":
    unittest.main()
