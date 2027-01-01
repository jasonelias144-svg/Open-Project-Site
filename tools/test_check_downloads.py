"""tools/check_downloads.py: the downloads pass, and each break fails."""
import copy
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_downloads  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = json.loads((ROOT / "downloads" / "MANIFEST.json").read_text(encoding="utf-8"))
PAGE = (ROOT / "index.html").read_text(encoding="utf-8")


class Passes(unittest.TestCase):
    def test_the_downloads_pass(self):
        self.assertEqual(check_downloads.problems(MANIFEST, PAGE), [])

    def test_every_menu_download_is_listed(self):
        links = check_downloads.download_links(PAGE)
        self.assertEqual(sorted(h for h, _ in links), sorted(e["file"] for e in MANIFEST["files"]))


class Breaks(unittest.TestCase):
    def setUp(self):
        # A copy of the files the check reads, so breaks never touch the repository.
        self.dir = Path(tempfile.mkdtemp())
        for e in MANIFEST["files"]:
            dst = self.dir / e["file"]
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / e["file"], dst)
        for k in ("MANIFEST.json", "README.md"):
            shutil.copyfile(ROOT / "downloads" / k, self.dir / "downloads" / k)

    def tearDown(self):
        shutil.rmtree(self.dir)

    def caught(self, words, manifest=None, page=None):
        found = check_downloads.problems(manifest or MANIFEST, page if page is not None else PAGE, root=self.dir)
        self.assertTrue(any(words in p for p in found), f"{words!r} not in {found}")

    def test_the_copy_passes(self):
        self.assertEqual(check_downloads.problems(MANIFEST, PAGE, root=self.dir), [])

    def test_a_changed_byte(self):
        f = self.dir / "downloads" / "art-of-peace-and-the-strategist.txt"
        b = bytearray(f.read_bytes()); b[100] ^= 1; f.write_bytes(bytes(b))
        self.caught("differs from its manifest entry")

    def test_a_missing_file(self):
        (self.dir / "downloads" / "a-mathematical-theory-of-opposites-revision-20.md").unlink()
        self.caught("is missing")

    def test_a_stray_file_or_link(self):
        (self.dir / "downloads" / "extra.txt").write_text("x")
        self.caught("is in downloads/ but not in the manifest")
        (self.dir / "downloads" / "extra.txt").unlink()
        (self.dir / "downloads" / "sub").mkdir()
        (self.dir / "downloads" / "sub" / "README.md").write_text("x")
        self.caught("is not where the manifest and README belong")
        (self.dir / "downloads" / "linked").symlink_to(self.dir / "downloads" / "MANIFEST.json")
        self.caught("is a link")

    def test_an_unlisted_or_outside_download_link(self):
        page = PAGE.replace('</nav>', '<a href="downloads/other.txt" download="other.txt">x</a></nav>', 1)
        self.caught("a file the manifest doesn't list", page=page)
        page = PAGE.replace('</nav>', '<a href="https://example.org/x.pdf" download="x.pdf">x</a></nav>', 1)
        self.caught("a file the manifest doesn't list", page=page)

    def test_a_listed_file_not_offered(self):
        page = PAGE.replace(' download="Art of Peace and the Strategist.txt"', "", 1)
        self.assertNotEqual(page, PAGE)
        self.caught("is listed but no download link offers it", page=page)

    def test_a_download_name_without_its_extension(self):
        page = PAGE.replace('download="A Mathematical Theory of Opposites.pdf"', 'download="A Mathematical Theory of Opposites.txt"', 1)
        self.assertNotEqual(page, PAGE)
        self.caught("not a plain name ending .pdf", page=page)
        page = PAGE.replace('download="A Mathematical Theory of Opposites.pdf"', 'download="../x.pdf"', 1)
        self.caught("not a plain name ending .pdf", page=page)

    def test_a_bad_manifest_entry(self):
        m = copy.deepcopy(MANIFEST)
        m["files"][1]["source"]["commit"] = "main"
        self.caught("its source needs a full commit", manifest=m)
        m = copy.deepcopy(MANIFEST)
        m["files"][1]["file"] = "../index.html"
        self.caught("a bad file path", manifest=m)
        m = copy.deepcopy(MANIFEST)
        m["files"].append(copy.deepcopy(m["files"][1]))
        self.caught("is listed twice", manifest=m)
        self.caught("lists no files", manifest={"files": []})


if __name__ == "__main__":
    unittest.main()
