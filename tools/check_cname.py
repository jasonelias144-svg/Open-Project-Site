r"""Check the site's CNAME file, if it has one (AGENTS.md, "Served files").

GitHub Pages reads a CNAME file at the root of the published branch as the
site's custom domain. It must hold exactly one domain: one line, a bare
hostname (no scheme, path, port, spaces or wildcard), lowercase, with at
least one dot. A missing file is fine: the site then has no custom domain.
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
HOST = re.compile(rf"{LABEL}(?:\.{LABEL})+")


def problems(cname_text, nojekyll_present):
    out = []
    if not nojekyll_present:
        out.append(".nojekyll is missing")
    if cname_text is None:
        return out
    lines = cname_text.split("\n")
    if lines and lines[-1] == "":
        lines = lines[:-1]
    if len(lines) != 1:
        out.append(f"CNAME must hold exactly one line, not {len(lines)}")
        return out
    host = lines[0]
    if host != host.strip() or "\r" in host:
        out.append("CNAME has spaces or a carriage return around the domain")
    elif len(host) > 253 or not HOST.fullmatch(host):
        out.append("CNAME must be one lowercase hostname, with no scheme, path, port or wildcard")
    return out


def main():
    cname = ROOT / "CNAME"
    text = cname.read_text(encoding="utf-8") if cname.exists() else None
    found = problems(text, (ROOT / ".nojekyll").exists())
    for p in found:
        print(p)
    print(f"checked CNAME and .nojekyll: {len(found)} problem(s)")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
