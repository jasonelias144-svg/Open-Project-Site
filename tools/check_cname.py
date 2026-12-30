r"""Check the site's CNAME file, if it has one (AGENTS.md, "Served files").

GitHub Pages reads a file named exactly CNAME (all capitals) at the root of
the published branch as the site's custom domain. It must hold exactly one
domain: one line, a bare hostname (no scheme, path, port, spaces, carriage
return or wildcard), lowercase ASCII (punycode for other scripts), at least
two labels, the last one with a letter in it (so not an IP address). A
missing file is fine: the site then has no custom domain. A root file whose
name is CNAME in other capitals is refused, since GitHub would ignore it.
The check never names a domain itself.

Also checks that `.nojekyll` is present, so GitHub serves the files as they
are instead of building the Markdown files into pages.

Run: python3 -I tools/check_cname.py   (exit 0 when there is nothing wrong)
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LABEL = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
TOP = r"(?=[a-z0-9-]*[a-z])[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
HOST = re.compile(rf"(?:{LABEL}\.)+{TOP}")


def problems(cname_text, nojekyll_present, misnamed=()):
    """cname_text: the CNAME file's text exactly as stored (no newline
    translation), or None when there is no CNAME file."""
    out = []
    if not nojekyll_present:
        out.append(".nojekyll is missing")
    for name in misnamed:
        out.append(f"{name!r} must be named CNAME, in capitals, or GitHub ignores it")
    if cname_text is None:
        return out
    lines = cname_text.split("\n")
    if lines and lines[-1] == "":
        lines = lines[:-1]
    if len(lines) != 1:
        out.append(f"CNAME must hold exactly one line, not {len(lines)}")
        return out
    host = lines[0]
    if host != host.strip() or "\r" in host or "\ufeff" in host:
        out.append("CNAME has spaces, a carriage return or a byte-order mark around the domain")
    elif len(host) > 253 or not HOST.fullmatch(host):
        out.append("CNAME must be one lowercase hostname, with no scheme, path, port or wildcard, and not an IP address")
    return out


def check(root):
    cname = root / "CNAME"
    text, out = None, []
    if cname.exists() and not cname.is_file():
        out.append("CNAME must be a file")
    elif cname.is_file():
        try:
            text = cname.read_bytes().decode("utf-8")
        except UnicodeDecodeError:
            out.append("CNAME is not UTF-8 text")
    misnamed = sorted(p.name for p in root.iterdir()
                      if p.name.lower() == "cname" and p.name != "CNAME")
    return problems(text, (root / ".nojekyll").is_file(), misnamed) + out


def main():
    found = check(ROOT)
    for p in found:
        print(p)
    print(f"checked CNAME and .nojekyll: {len(found)} problem(s)")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
