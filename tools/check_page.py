"""Check the site's page (index.html) against the site's rules (AGENTS.md).

- **Nothing off the page.** A Content-Security-Policy that the browser
  enforces: nothing by default, no connections, no sources named by
  address. And no address of another site anywhere in the page, nor a way
  to send one (fetch, a beacon, a socket, an event stream, an image made
  in script, a dynamic import). The SVG namespace is a name, not a request.
- **Anchors land.** Every link to "#id" names an element on the page.
- **No numbers by default** (decision 0023). Every number in the page's
  words, and in the words its script shows, must match an entry in
  tools/page-numbers.json, each with the kind of number it is and why it
  may appear. A number that matches none fails the check, so a new figure
  needs a reasoned entry, and a reviewed change, before it can appear.

    python3 tools/check_page.py [page]    # exit 1 and list each problem

tools/test_check_page.py runs it on the page and on pages broken on purpose.
"""
import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "index.html"
NUMBERS = ROOT / "tools" / "page-numbers.json"

SVG_NS = "http://www.w3.org/2000/svg"
SENDERS = ("fetch(", "XMLHttpRequest", "WebSocket", "EventSource", "sendBeacon",
           "import(", "new Image", "navigator.", "localStorage", "sessionStorage",
           "indexedDB", "document.cookie", "postMessage", "@import")
NUMERAL = re.compile(r"\d(?:[\d,.]*\d)?")


def scripts(text):
    return re.findall(r"<script[^>]*>(.*?)</script>", text, flags=re.S)


def words_shown(text):
    """The page's words: its markup without scripts, styles and tags, and
    the words its scripts show (string literals with a letter and a space),
    each without any markup inside it."""
    body = re.sub(r"<script.*?</script>|<style.*?</style>|<!--.*?-->", " ", text, flags=re.S)
    shown = [html.unescape(t).strip() for t in re.sub(r"<[^>]+>", "\n", body).split("\n")]
    for code in scripts(text):
        code = re.sub(r"/\*.*?\*/", " ", code, flags=re.S)
        for m in re.finditer(r'"((?:[^"\\\n]|\\.)*)"', code):
            s = m.group(1)
            if re.search(r"[A-Za-z]", s) and " " in s:
                shown.append(html.unescape(re.sub(r"<[^>]+>", " ", s)).strip())
    return [t for t in shown if t]


def problems(text, allowed):
    out = []
    m = re.search(r'<meta http-equiv="Content-Security-Policy" content="([^"]*)">', text)
    if not m:
        out.append("no Content-Security-Policy")
    else:
        rules = {r.split()[0]: r.split()[1:] for r in m.group(1).split(";") if r.strip()}
        if rules.get("default-src") != ["'none'"]:
            out.append("CSP: default-src is not 'none'")
        if rules.get("connect-src") != ["'none'"]:
            out.append("CSP: connect-src is not 'none'")
        for name, sources in rules.items():
            for source in sources:
                if re.match(r"^(https?:|//|\*|data:.*,)", source) and not (name == "img-src" and source == "data:"):
                    out.append(f"CSP: {name} allows {source}")
    rest = text.replace(SVG_NS, "")
    for bad in re.findall(r"(?:https?:|wss?:)//[^\s\"'<>)]*", rest):
        out.append(f"an address of another site: {bad}")
    for bad in re.findall(r"""(?:src|href|action|poster|srcset)\s*=\s*["']\s*//""", rest):
        out.append(f"a protocol-relative address: {bad}")
    for sender in SENDERS:
        if sender in rest:
            out.append(f"a way to send or keep: {sender}")
    ids = set(re.findall(r'\bid="([^"]+)"', text))
    for target in re.findall(r'href="#([^"]*)"', text):
        if target and target not in ids:
            out.append(f"a link to #{target}, which no element is")
    patterns = [re.compile(e["pattern"]) for e in allowed]
    for words in words_shown(text):
        # Each number must lie inside a match of some entry's pattern.
        spans = [m.span() for p in patterns for m in p.finditer(words)]
        for m in NUMERAL.finditer(words):
            a, b = m.span()
            if not any(x <= a and b <= y for x, y in spans):
                out.append(f"a number with no entry in page-numbers.json: {m.group(0)!r} in {words[:90]!r}")
    return out


def main(argv):
    page = Path(argv[1]) if len(argv) > 1 else PAGE
    allowed = json.loads(NUMBERS.read_text(encoding="utf-8"))["allowed"]
    found = problems(page.read_text(encoding="utf-8"), allowed)
    for p in found:
        print(p)
    print(f"checked {page.name}: {len(found)} problem(s)")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
