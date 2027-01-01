r"""Check the site's downloads against their manifest.

The menu offers some of the project's outputs as files to download (an
<a download> link). Each such file is a byte-for-byte copy of a file in
one of the project's public repositories, at a pinned commit, or a file
kept in this repository; downloads/MANIFEST.json lists each with where it
comes from, its size and its SHA-256. This check fails:

- if a listed file is missing, or its size or SHA-256 differs from its
  entry;
- if a download link on the homepage points at a file not listed, at
  another site, or names its download without the file's own extension;
- if a listed file isn't offered by any download link;
- if downloads/ holds anything but the listed files, MANIFEST.json and
  README.md, or holds a link (symlink);
- if an entry's "by" has no letters (what it says is checked in
  review), or a file kept in
  this repository names a path other than its own, or sits in
  downloads/, or a source is outside the project's repositories (this
  site's own repository is named "this repository"), or a file's or a
  source's path isn't a plain relative path (letters, digits, ".", "_",
  "-" and "/" only, with no empty, "." or ".." segment);
- if the manifest is malformed.

A link's attributes are read as a browser reads them: when one is
repeated, the first value counts.

    python3 -I tools/check_downloads.py            check the files offline
    python3 -I tools/check_downloads.py --remote   also fetch each source at
                                                   its pinned commit and compare

--remote needs the network; CI runs the offline check.
"""
import hashlib
import json
import re
import sys
import urllib.parse
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "downloads" / "MANIFEST.json"
PAGE = ROOT / "index.html"
KEPT = {"MANIFEST.json", "README.md"}
PROJECT_REPO = re.compile(r"jasonelias144-svg/(?!\.\.?$)[A-Za-z0-9._-]+")  # the project's own repositories
THIS_REPO = "jasonelias144-svg/Open-Project-Site"  # named "this repository" in the manifest
HEX64 = re.compile(r"[0-9a-f]{64}")
COMMIT = re.compile(r"[0-9a-f]{40}")


class Downloads(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []

    def handle_starttag(self, tag, attrs):
        a = {}
        for k, v in attrs:
            a.setdefault(k, v)  # the first of a repeated attribute counts, as in a browser
        if tag == "a" and "download" in a:
            self.links.append((a.get("href") or "", a.get("download") or ""))


def download_links(text):
    p = Downloads()
    p.feed(text)
    return p.links


PLAIN_PATH = re.compile(r"[A-Za-z0-9._/-]+")  # no spaces, "#", "?", "%" or anything else a URL reads


def bad_path(p):
    """A path that isn't a plain relative path: empty, absolute, with a character
    outside letters, digits, "." "_" "-" and "/", or with an empty, "." or ".."
    segment."""
    return (not isinstance(p, str) or not PLAIN_PATH.fullmatch(p) or p.startswith("/")
            or any(seg in ("", ".", "..") for seg in p.split("/")))


def problems(manifest, page_text, root=ROOT):
    out = []
    files = manifest.get("files")
    if not isinstance(files, list) or not files:
        return ["the manifest lists no files"]
    listed = {}
    for e in files:
        f = e.get("file", "")
        if bad_path(f):
            out.append(f"a manifest entry with a bad file path: {f!r}")
            continue
        if f in listed:
            out.append(f"{f} is listed twice")
        listed[f] = e
        if not HEX64.fullmatch(str(e.get("sha256", ""))) or not isinstance(e.get("bytes"), int):
            out.append(f"{f}: its entry needs a sha256 and a size in bytes")
        if not isinstance(e.get("by"), str) or not any(c.isalpha() for c in e["by"]):  # words, at least; review checks what they say
            out.append(f"{f}: its entry doesn't say who made it (\"by\")")
        src = e.get("source") or {}
        repo = src.get("repository")
        if not repo or not src.get("path"):
            out.append(f"{f}: its entry doesn't say where it comes from")
        elif bad_path(src["path"]):
            out.append(f"{f}: its source has a bad path: {src['path']!r}")
        elif isinstance(repo, str) and repo.lower() == THIS_REPO.lower():
            out.append(f"{f}: a file from this site's own repository is named \"this repository\", not {repo!r}")
        elif repo == "this repository":
            if src["path"] != f:
                out.append(f"{f}: a file kept in this repository must name its own path as its source")
            if f.startswith("downloads/"):
                out.append(f"{f}: downloads/ holds only copies from other repositories")
        elif not isinstance(repo, str) or not PROJECT_REPO.fullmatch(repo):
            out.append(f"{f}: its source {repo!r} is not one of the project's repositories")
        elif not COMMIT.fullmatch(str(src.get("commit", ""))):
            out.append(f"{f}: its source needs a full commit")
        path = root / f
        if path.is_symlink() or not path.is_file():
            out.append(f"{f} is missing, or not a plain file")
            continue
        data = path.read_bytes()
        if len(data) != e.get("bytes") or hashlib.sha256(data).hexdigest() != e.get("sha256"):
            out.append(f"{f} differs from its manifest entry")
    offered = set()
    for href, name in download_links(page_text):
        target = href.split("#")[0]
        if target not in listed:
            out.append(f"a download link to a file the manifest doesn't list: {href!r}")
            continue
        offered.add(target)
        ext = Path(target).suffix
        if not name.strip() or not name.endswith(ext) or "/" in name or "\\" in name:
            out.append(f"the download link to {target} names its file {name!r}, not a plain name ending {ext}")
    for f in listed:
        if f not in offered:
            out.append(f"{f} is listed but no download link offers it")
    folder = root / "downloads"
    for p in sorted(folder.rglob("*")):
        rel = p.relative_to(root).as_posix()
        if p.is_symlink():
            out.append(f"{rel} is a link; nothing in downloads/ may be one")
        elif p.is_file() and rel not in listed and p.name not in KEPT:
            out.append(f"{rel} is in downloads/ but not in the manifest")
        elif p.is_file() and p.name in KEPT and p.parent != folder:
            out.append(f"{rel} is not where the manifest and README belong")
    return out


def remote_problems(manifest):
    out = []
    for e in manifest.get("files", []):
        src = e.get("source") or {}
        repo, path = src.get("repository"), src.get("path")
        if repo == "this repository":
            continue
        if (not isinstance(repo, str) or not PROJECT_REPO.fullmatch(repo) or repo.lower() == THIS_REPO.lower()
                or bad_path(path) or not COMMIT.fullmatch(str(src.get("commit", "")))):
            out.append(f"{e.get('file')!r}: not fetched, its source is not a valid project source")
            continue
        url = f"https://raw.githubusercontent.com/{repo}/{src['commit']}/{urllib.parse.quote(path, safe='/')}"
        try:
            with urllib.request.urlopen(url, timeout=120) as r:
                data = r.read()
        except Exception as x:  # network errors are reported, not hidden
            out.append(f"{e['file']}: couldn't fetch its source ({x})")
            continue
        if hashlib.sha256(data).hexdigest() != e.get("sha256"):
            out.append(f"{e['file']}: its source at {src['commit'][:12]} differs")
    return out


def main(argv):
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    found = problems(manifest, PAGE.read_text(encoding="utf-8"))
    if "--remote" in argv:
        found += remote_problems(manifest)
    for p in found:
        print(p)
    n = len(manifest.get("files", []))
    print(f"checked {n} downloads: {len(found)} problem(s)")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
