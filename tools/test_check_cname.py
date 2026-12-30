import unittest

from check_cname import problems


class CnameTests(unittest.TestCase):
    def test_no_cname_is_fine(self):
        self.assertEqual(problems(None, True), [])

    def test_nojekyll_required(self):
        self.assertEqual(problems(None, False), [".nojekyll is missing"])

    def test_one_host(self):
        self.assertEqual(problems("example.org\n", True), [])
        self.assertEqual(problems("www.example.org", True), [])

    def test_rejects(self):
        for bad in ["", "\n", "a.org\nb.org\n", "https://example.org", "example.org/x",
                    "Example.org", "example", "*.example.org", " example.org", "example.org:443",
                    "example.org\r\n", "-a.example.org"]:
            with self.subTest(bad=bad):
                self.assertTrue(problems(bad, True), bad)


if __name__ == "__main__":
    unittest.main()
