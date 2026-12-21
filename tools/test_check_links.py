"""Reader links must distinguish math, named destinations and PDF pages."""
import os
import tempfile
from unittest import TestCase, main
from unittest.mock import patch

import check_links as check


class Links(TestCase):
    def test_math_keeps_real_link(self):
        self.assertEqual(check.links(r"$y(t)=\mathcal F[mx](t)$ [map](m.md)"), ["m.md"])
        self.assertEqual(check.links(r"\(y=F[mx](t)\) [map](m.md)"), ["m.md"])
        self.assertEqual(check.links("[read](t)"), ["t"])

    def test_named_and_heading(self):
        body = '# Reader map\n<a name="book"></a>\n<a id="act1"></a>'
        anchors = {"a.md": check.destinations(body)}
        for name in ("reader-map", "book", "act1"):
            self.assertTrue(check.has_anchor("a.md", name, anchors))
        self.assertFalse(check.has_anchor("a.md", "other", anchors))

    def test_pdf_numbers(self):
        with patch.object(check, "pdf_count", return_value=2):
            self.assertTrue(check.has_anchor("a.pdf", "page=2", {}))
            for value in ("0", "3", "-1", "x", "1&other"):
                self.assertFalse(check.has_anchor("a.pdf", "page=" + value, {}))
            self.assertFalse(check.has_anchor("a.md", "page=1", {}))


class Files(TestCase):
    def test_installed_packages_are_skipped(self):
        here = os.getcwd()
        with tempfile.TemporaryDirectory() as root:
            for path in ("README.md", "docs/a.md", "tools/web-test/node_modules/pkg/README.md", ".github/x.md"):
                os.makedirs(os.path.join(root, os.path.dirname(path)), exist_ok=True)
                open(os.path.join(root, path), "w").close()
            os.chdir(root)
            try:
                files = check.markdown_files()
            finally:
                os.chdir(here)
        self.assertEqual(files, [".github/x.md", "README.md", os.path.join("docs", "a.md")])


if __name__ == "__main__":
    main()
