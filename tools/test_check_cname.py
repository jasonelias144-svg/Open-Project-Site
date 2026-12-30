import tempfile
import unittest
from pathlib import Path

from check_cname import check, problems


class CnameTests(unittest.TestCase):
    def test_no_cname_is_fine(self):
        self.assertEqual(problems(None, True), [])

    def test_nojekyll_required(self):
        self.assertEqual(problems(None, False), [".nojekyll is missing"])

    def test_one_host(self):
        for good in ["example.org\n", "www.example.org", "xn--bcher-kva.example", "example.xn--zckzah",
                     ("a" * 63 + ".") * 3 + "b" * 53 + ".example"]:  # the last one is 253 characters, the limit
            with self.subTest(good=good):
                self.assertEqual(problems(good, True), [])

    def test_rejects(self):
        for bad in ["", "\n", "a.example\nb.example\n", "https://example.org", "example.org/x",
                    "Example.org", "example", "*.example.org", " example.org", "example.org:443",
                    "example.org\r\n", "example.org\r", "\ufeffexample.org", "-a.example.org",
                    "192.168.1.1", "example.123", "a" * 64 + ".example",
                    ("a" * 63 + ".") * 3 + "b" * 54 + ".example"]:  # the last one is 254 characters
            with self.subTest(bad=bad):
                self.assertTrue(problems(bad, True), bad)


class CheckOnDiskTests(unittest.TestCase):
    """check() reads the files as GitHub would, with no newline translation."""

    def run_check(self, files):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            for name, data in files.items():
                (root / name).write_bytes(data)
            return check(root)

    def test_good(self):
        self.assertEqual(self.run_check({".nojekyll": b"", "CNAME": b"example.org\n"}), [])

    def test_no_cname(self):
        self.assertEqual(self.run_check({".nojekyll": b""}), [])

    def test_crlf_and_cr_are_caught(self):
        for data in [b"example.org\r\n", b"example.org\r"]:
            with self.subTest(data=data):
                self.assertTrue(self.run_check({".nojekyll": b"", "CNAME": data}))

    def test_not_utf8(self):
        self.assertEqual(self.run_check({".nojekyll": b"", "CNAME": b"\xffexample.org\n"}),
                         ["CNAME is not UTF-8 text"])

    def test_not_utf8_still_reports_the_rest(self):
        found = self.run_check({"CNAME": b"\xffexample.org\n"})
        self.assertIn("CNAME is not UTF-8 text", found)
        self.assertIn(".nojekyll is missing", found)

    def test_misnamed(self):
        found = self.run_check({".nojekyll": b"", "cname": b"example.org\n"})
        self.assertTrue(any("must be named CNAME" in p for p in found), found)

    def test_cname_directory(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            (root / ".nojekyll").write_bytes(b"")
            (root / "CNAME").mkdir()
            self.assertEqual(check(root), ["CNAME must be a file"])

    def test_missing_nojekyll(self):
        self.assertEqual(self.run_check({"CNAME": b"example.org\n"}), [".nojekyll is missing"])


if __name__ == "__main__":
    unittest.main()
