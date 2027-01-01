"""Check that every relative link and #anchor in the handbook's Markdown resolves.

Usage: python3 tools/check_links.py   (from the repository root; exits 1 on problems)
"""
import glob
import hashlib
from functools import lru_cache
import os
import re
import sys

FENCE = re.compile(r"```.*?```", re.S)
HEADING = re.compile(r"^#{1,6} (.+)$", re.M)
LINK = re.compile(r"\]\(([^)\s]+)\)")


def slug(heading):
    """GitHub's anchor for a heading: lower case, punctuation dropped, spaces to hyphens."""
    return re.sub(r"[^\w\- ]", "", heading.strip().lower()).replace(" ", "-")


def text(path):
    with open(path, encoding="utf-8") as handle:
        return FENCE.sub("", handle.read())


NAMED = re.compile(r"""<a\s+(?:name|id)=["']([^"']+)["']""", re.I)
INLINE_MATH = re.compile(r"\\\([^\n]*?\\\)|(?<![\w\\])\$(?=\S)[^$\n]*?(?<=\S)\$(?!\w)")
# Pages counted with pdfinfo. Bind the count to the exact reader edition.
BOOK_PAGES = {"3e5e16f5940a1e92170330934db7e40b75555bc6de6840a436ab14de507b657d": 1123}


def destinations(body):
    return {slug(h) for h in HEADING.findall(body)} | set(NAMED.findall(body))


def links(body):
    # Function application in TeX can look like a Markdown link.
    return LINK.findall(INLINE_MATH.sub("", body))


@lru_cache(maxsize=32)
def pdf_count(path):
    digest = hashlib.sha256()
    with open(path, "rb") as stream:
        for block in iter(lambda: stream.read(1 << 20), b""):
            digest.update(block)
    return BOOK_PAGES.get(digest.hexdigest(), 0)


def has_anchor(target, anchor, anchors):
    if target.lower().endswith(".pdf") and re.fullmatch(r"page=[1-9][0-9]{0,6}", anchor):
        return int(anchor[5:]) <= pdf_count(target)
    return anchor in anchors.get(target, set())


def markdown_files():
    """Every Markdown file under the current folder, except installed packages
    and the downloads' copies of other repositories' files."""
    found = glob.glob("**/*.md", recursive=True) + glob.glob(".github/**/*.md", recursive=True)
    # node_modules holds other people's packages (a repository's test tools), not our documentation.
    # A Markdown file in downloads/ is a byte-for-byte copy of another repository's file
    # (downloads/MANIFEST.json); its links are relative to that repository, and
    # tools/check_downloads.py checks it. downloads/README.md is ours and is checked.
    def ours(f):
        parts = f.split(os.sep)
        if "node_modules" in parts:
            return False
        return not (parts[0] == "downloads" and parts[-1] != "README.md")
    return sorted({f for f in found if ours(f)})


def main():
    files = markdown_files()
    anchors = {os.path.normpath(f): destinations(text(f)) for f in files}
    problems = []
    for f in files:
        for url in links(text(f)):
            if url.startswith(("http://", "https://", "mailto:")):
                continue
            path, _, anchor = url.partition("#")
            target = os.path.normpath(os.path.join(os.path.dirname(f), path)) if path else os.path.normpath(f)
            if not os.path.exists(target):
                problems.append(f"{f}: missing target {url}")
            elif anchor and not has_anchor(target, anchor, anchors):
                problems.append(f"{f}: missing destination #{anchor} in {target}")
    for problem in problems:
        print(problem)
    print(f"checked {len(files)} files, {len(problems)} problems")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
