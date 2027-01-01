"""tools/check_downloads.py: the downloads pass, and each break fails."""
import copy
import json
import shutil
import sys
import tempfile
import unittest
from unittest import mock
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_downloads  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = json.loads((ROOT / "downloads" / "MANIFEST.json").read_text(encoding="utf-8"))
PAGE = (ROOT / "index.html").read_text(encoding="utf-8")


class Passes(unittest.TestCase):
    def test_the_downloads_pass(self):
        self.assertEqual(check_downloads.problems(MANIFEST, PAGE), [])

    def test_every_entry_says_who_made_it(self):
        for e in MANIFEST["files"]:
            self.assertTrue(e.get("by", "").strip(), e["file"])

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
        page = PAGE.replace('download="A Mathematical Theory of Opposites, Revision 20.pdf"', 'download="A Mathematical Theory of Opposites, Revision 20.txt"', 1)
        self.assertNotEqual(page, PAGE)
        self.caught("not a plain name ending .pdf", page=page)
        page = PAGE.replace('download="A Mathematical Theory of Opposites, Revision 20.pdf"', 'download="../x.pdf"', 1)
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

    def test_who_made_it(self):
        m = copy.deepcopy(MANIFEST)
        del m["files"][1]["by"]
        self.caught("doesn't say who made it", manifest=m)
        for by in ("  ", "-", "\u200b", "\xa0", 5, None):
            m = copy.deepcopy(MANIFEST)
            m["files"][2]["by"] = by
            self.caught("doesn't say who made it", manifest=m)

    def test_a_file_kept_here_names_its_own_path(self):
        m = copy.deepcopy(MANIFEST)
        m["files"][0]["source"]["path"] = "codex/source/README.md"
        self.caught("must name its own path", manifest=m)
        m = copy.deepcopy(MANIFEST)
        m["files"][1]["source"] = {"repository": "this repository", "path": m["files"][1]["file"]}
        self.caught("downloads/ holds only copies from other repositories", manifest=m)

    NOT_FETCHED = "not fetched, its source is not a valid project source"

    def refused_offline(self, entry):
        """remote_problems() refuses the entry without touching the network."""
        with mock.patch.object(check_downloads.urllib.request, "urlopen",
                               side_effect=AssertionError("fetched")) as opened:
            found = check_downloads.remote_problems({"files": [entry]})
        self.assertEqual(opened.call_count, 0)
        self.assertEqual(found, [f"{entry['file']!r}: {self.NOT_FETCHED}"])

    def test_a_valid_source_is_fetched_from_its_own_url(self):
        # The other remote tests only mean something if a valid source is fetched.
        entry = copy.deepcopy(MANIFEST["files"][1])
        data = (ROOT / entry["file"]).read_bytes()
        reply = mock.MagicMock()
        reply.__enter__.return_value.read.return_value = data
        with mock.patch.object(check_downloads.urllib.request, "urlopen", return_value=reply) as opened:
            found = check_downloads.remote_problems({"files": [entry]})
        self.assertEqual(found, [])
        src = entry["source"]
        self.assertEqual(opened.call_args[0][0],
                         f"https://raw.githubusercontent.com/{src['repository']}/{src['commit']}/{src['path']}")

    def serving(self, replies):
        """A fake urlopen that answers each URL from `replies` (URL -> bytes)."""
        def opener(url, timeout=None):
            reply = mock.MagicMock()
            reply.__enter__.return_value.read.return_value = replies[url]
            return reply
        return mock.patch.object(check_downloads.urllib.request, "urlopen", side_effect=opener)

    @staticmethod
    def url_of(entry):
        src = entry["source"]
        return f"https://raw.githubusercontent.com/{src['repository']}/{src['commit']}/{src['path']}"

    def test_a_differing_source_is_reported(self):
        entry = copy.deepcopy(MANIFEST["files"][1])
        with self.serving({self.url_of(entry): b"different"}):
            found = check_downloads.remote_problems({"files": [entry]})
        self.assertEqual(found, [f"{entry['file']}: its source at {entry['source']['commit'][:12]} differs"])

    def test_a_failed_fetch_is_reported(self):
        entry = copy.deepcopy(MANIFEST["files"][1])
        with mock.patch.object(check_downloads.urllib.request, "urlopen",
                               side_effect=OSError("down")) as opened:
            found = check_downloads.remote_problems({"files": [entry]})
        self.assertEqual(opened.call_count, 1)
        self.assertEqual(found, [f"{entry['file']}: couldn't fetch its source (down)"])

    def test_the_whole_manifest_matches_its_sources(self):
        # Each copied file is fetched once, from its own pinned URL; the file kept in
        # this repository is skipped. The fake serves each entry's own local bytes.
        remote = [e for e in MANIFEST["files"] if e["source"]["repository"] != "this repository"]
        self.assertTrue(remote)
        replies = {self.url_of(e): (ROOT / e["file"]).read_bytes() for e in remote}
        with self.serving(replies) as opened:
            found = check_downloads.remote_problems(MANIFEST)
        self.assertEqual(found, [])
        self.assertEqual(opened.call_count, len(remote))
        self.assertEqual(sorted(c.args[0] for c in opened.call_args_list), sorted(replies))

    def test_a_branch_name_is_not_a_commit(self):
        for commit in ("main", "482ceaa", "HEAD", ""):
            m = copy.deepcopy(MANIFEST)
            m["files"][1]["source"]["commit"] = commit
            self.caught("its source needs a full commit", manifest=m)
            self.refused_offline(m["files"][1])

    def test_a_source_outside_the_project(self):
        for repo in ("someone/Open-Worlds", "jasonelias144-svg/Open-Worlds/extra", "jasonelias144-svg/",
                     "jasonelias144-svg/..", "jasonelias144-svg/.", "../Open-Worlds"):
            m = copy.deepcopy(MANIFEST)
            m["files"][1]["source"]["repository"] = repo
            self.caught("not one of the project's repositories", manifest=m)
            self.refused_offline(m["files"][1])

    def test_this_sites_own_repository_by_name(self):
        for repo in ("jasonelias144-svg/Open-Project-Site", "jasonelias144-svg/open-project-site"):
            m = copy.deepcopy(MANIFEST)
            m["files"][1]["source"]["repository"] = repo
            self.caught('is named "this repository"', manifest=m)
            self.refused_offline(m["files"][1])

    def test_a_bad_source_path(self):
        real = MANIFEST["files"][1]["source"]["path"]
        for path in ("../../../someone/other/main/x.txt", "/etc/passwd", "library/../x.txt",
                     "library/./x.txt", "library//x.txt", "library\\x.txt", "",
                     real + "#not-this-path", real + "?not-this-path", "library/a b.txt",
                     "library/%2e%2e/x.txt", real + "\n"):
            m = copy.deepcopy(MANIFEST)
            m["files"][1]["source"]["path"] = path
            found = check_downloads.problems(m, PAGE, root=self.dir)
            self.assertTrue(any("bad path" in p or "doesn't say where" in p for p in found), (path, found))
            self.refused_offline(m["files"][1])

    def test_a_bad_file_path(self):
        for f in ("downloads/./x.txt", "downloads//x.txt", "/downloads/x.txt", "downloads\\x.txt"):
            m = copy.deepcopy(MANIFEST)
            m["files"][1]["file"] = f
            self.caught("a bad file path", manifest=m)

    def test_a_repeated_attribute_counts_its_first_value(self):
        art = 'href="downloads/art-of-peace-and-the-strategist.txt"'
        self.assertEqual(PAGE.count(art), 1)
        # A second href after the listed one changes nothing: the first counts.
        page = PAGE.replace(art, art + ' href="downloads/other.txt"', 1)
        self.assertEqual(check_downloads.problems(MANIFEST, page, root=self.dir), [])
        # An unlisted first href is caught, though a listed one follows.
        page = PAGE.replace(art, 'href="downloads/other.txt" ' + art, 1)
        self.caught("a file the manifest doesn't list", page=page)
        # A first download name with the wrong extension is caught, though a right one follows.
        name = 'download="Art of Peace and the Strategist.txt"'
        self.assertEqual(PAGE.count(name), 1)
        page = PAGE.replace(name, 'download="Art of Peace.pdf" ' + name, 1)
        self.caught("not a plain name ending .txt", page=page)


if __name__ == "__main__":
    unittest.main()
