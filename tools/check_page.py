"""Check the site's page (index.html) against the site's rules (AGENTS.md).

- **Nothing off the page.** One Content-Security-Policy, exactly the site's
  (POLICY below), read as a browser reads it: directive names in any case,
  and a repeated directive is a problem, since a browser uses only the first.
  The referrer policy is "no-referrer". No address of another site anywhere
  in the page, in any case or scheme, nor a protocol-relative one, except a
  link (`<a href>`) to an address in tools/page-links.json, each listed with
  why the page links it. No other way to leave the page or reach another
  site: no fetch, beacon, socket, event stream, image made in script,
  dynamic import, storage, frame, object, form, peer connection, worker,
  refresh, opened window or change of location. The SVG namespace is a name,
  not a request; the one `<link>` is the empty icon, which stops the browser
  asking for one.
- **Anchors land.** Every link is to "#id", naming an element on the page,
  or to a listed address.
- **No numbers by default** (decision 0023). Every number a reader can
  meet must match an entry in tools/page-numbers.json, each with the kind
  of number it is and why it may appear: the page's text, the attributes
  read aloud or shown (aria-label, title, alt, placeholder, the description),
  the strings in CSS `content`, and the strings in its scripts. A script
  string with a letter and a space is words; any other script string with a
  digit must be a code value (a colour, a CSS value, a small number, a
  canvas or SVG name), or it is read as words too. An entry may hold only
  inside one element (`"in": "sup"`). A number that matches none fails the
  check, so a new figure needs a reasoned entry, and a reviewed change,
  before it can appear.

Limits, which review covers instead: it reads the page as text, so a number
the script computes and shows (a sum, say) is not seen; nor is a number
written out in words; and a code value below 100 in a script string passes.

    python3 tools/check_page.py [page]    # exit 1 and list each problem

tools/test_check_page.py runs it on the page and on pages broken on purpose.
"""
import html
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "index.html"
NUMBERS = ROOT / "tools" / "page-numbers.json"
LINKS = ROOT / "tools" / "page-links.json"

POLICY = {
    "default-src": ["'none'"],
    "script-src": ["'unsafe-inline'"],
    "style-src": ["'unsafe-inline'"],
    "img-src": ["data:"],
    "font-src": ["'self'"],
    "connect-src": ["'none'"],
    "base-uri": ["'none'"],
    "form-action": ["'none'"],
}
SVG_NS = "http://www.w3.org/2000/svg"
ICON = '<link rel="icon" href="data:,">'
# Ways to send, keep, or leave the page; matched in any case.
SENDERS = ("fetch(", "xmlhttprequest", "websocket", "eventsource", "sendbeacon",
           "import(", "new image", "navigator.", "localstorage", "sessionstorage",
           "indexeddb", "document.cookie", "postmessage", "@import", "window.open",
           "location.", "location=", "location =", "rtcpeerconnection", "rtcdatachannel",
           "worker(", "serviceworker", "<iframe", "<frame", "<object", "<embed", "<form",
           "<portal", "<base", "srcdoc", "ping=", 'http-equiv="refresh"', "http-equiv=refresh",
           "javascript:", "vbscript:")
# An address: a scheme and "//", or "//" alone where an address can begin.
ADDRESS = re.compile(r"(?i)(?:\b[a-z][a-z0-9+.\-]*:)?//[^\s\"'<>()\\`]+")
SHOWN_ATTRS = ("aria-label", "aria-valuetext", "title", "alt", "placeholder", "label")
NUMERAL = re.compile(r"\d(?:[\d,.]*\d)?")
CODE_VALUE = re.compile(
    r"#[0-9a-fA-F]{3,8}"                              # a colour
    r"|(?:rgba?|hsla?)\([\d.,\s%]*\)?"                 # a colour, or its start
    r"|-?\d{0,2}(?:\.\d+)?(?:px|em|rem|%|s|ms|deg)?"   # a small number or CSS value
    r"|2d|[xy][12]")                                  # a canvas context, SVG attributes


class Reader(HTMLParser):
    """The page as the browser builds it: each text node with the element
    it is in, the attributes read aloud or shown, the meta tags and links."""
    VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta",
            "source", "track", "wbr"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack, self.texts, self.attrs, self.metas, self.links = [], [], [], [], []
        self.ids = set()

    def handle_starttag(self, tag, attrs):
        a = {k.lower(): (v or "") for k, v in attrs}
        if "id" in a:
            self.ids.add(a["id"])
        if tag == "meta":
            self.metas.append(a)
            if a.get("name", "").lower() in ("description", "og:description", "twitter:description"):
                self.attrs.append((tag, a.get("content", "")))
        if tag == "a" and "href" in a:
            self.links.append(a["href"])
        for k in SHOWN_ATTRS:
            if a.get(k):
                self.attrs.append((tag, a[k]))
        if tag not in self.VOID:
            self.stack.append(tag)

    def handle_endtag(self, tag):
        if tag in self.stack:
            while self.stack and self.stack.pop() != tag:
                pass

    def handle_data(self, data):
        if self.stack and self.stack[-1] in ("script", "style"):
            return
        text = data.strip()
        if text:
            self.texts.append((self.stack[-1] if self.stack else "", text))


def read(text):
    r = Reader()
    r.feed(text)
    r.close()
    return r


def scripts(text):
    return re.findall(r"<script[^>]*>(.*?)</script>", text, flags=re.S | re.I)


def strings(code):
    """Every string literal in a script, double, single or template
    quoted, with a template's ${...} parts left out."""
    code = re.sub(r"/\*.*?\*/", " ", code, flags=re.S)
    out = []
    for m in re.finditer(r'"((?:[^"\\\n]|\\.)*)"|\'((?:[^\'\\\n]|\\.)*)\'|`((?:[^`\\]|\\.)*)`', code):
        s = next((g for g in m.groups() if g is not None), "")
        out.append(re.sub(r"\$\{[^}]*\}", " ", s))
    return out


def words_shown(text):
    """Each piece of words a reader can meet, as (element, words): the text
    in each element, the attributes read aloud or shown, CSS `content`, and
    the words its scripts show, each without any markup inside it."""
    r = read(text)
    shown = list(r.texts) + [(tag, html.unescape(v).strip()) for tag, v in r.attrs]
    styles = re.findall(r"<style[^>]*>(.*?)</style>", text, flags=re.S | re.I) + re.findall(r'style="([^"]*)"', text)
    for css in styles:
        for m in re.finditer(r"content\s*:\s*(\"[^\"]*\"|'[^']*')", css):
            shown.append(("css", m.group(1)[1:-1]))
    for code in scripts(text):
        for s in strings(code):
            if re.search(r"[A-Za-z]", s) and " " in s:
                shown.append(("script", html.unescape(re.sub(r"<[^>]+>", " ", s)).strip()))
            elif re.search(r"\d", s) and s != SVG_NS and not CODE_VALUE.fullmatch(s.strip()):
                shown.append(("script", s.strip()))
    return [(t, w) for t, w in shown if w]


def policy_problems(metas):
    out = []
    csp = [m for m in metas if m.get("http-equiv", "").lower() == "content-security-policy"]
    if not csp:
        return ["no Content-Security-Policy"]
    if len(csp) > 1:
        out.append(f"CSP: {len(csp)} policies; the page must have one")
    rules = {}
    for part in csp[0].get("content", "").split(";"):
        tokens = part.split()
        if not tokens:
            continue
        name = tokens[0].lower()
        if name in rules:
            out.append(f"CSP: {name} appears twice; a browser uses only the first")
            continue
        rules[name] = [t.lower() if t.startswith("'") else t for t in tokens[1:]]
    for name, sources in POLICY.items():
        if name not in rules:
            out.append(f"CSP: no {name}")
        elif rules[name] != sources:
            out.append(f"CSP: {name} is {' '.join(rules[name]) or 'empty'}, not {' '.join(sources)}")
    for name in rules:
        if name not in POLICY:
            out.append(f"CSP: {name} is not in the site's policy")
    refs = [m.get("content", "").lower() for m in metas if m.get("name", "").lower() == "referrer"]
    if refs != ["no-referrer"]:
        out.append('no referrer policy of "no-referrer"')
    return out


def problems(text, allowed, links=()):
    r = read(text)
    out = policy_problems(r.metas)
    listed = {e["href"] for e in links}
    rest = text.replace(SVG_NS, "")
    for addr in sorted(set(ADDRESS.findall(rest))):
        if addr not in listed:
            out.append(f"an address of another site: {addr}")
        elif not (rest.count(addr) == rest.count(f'href="{addr}"') == r.links.count(addr)):
            out.append(f"a listed address used other than as a link: {addr}")
    for href in r.links:
        if not href.startswith("#") and href not in listed:
            out.append(f"a link to somewhere not listed in page-links.json: {href}")
    if re.search(r"(?i)[\"'=(]\s*/\\", rest):
        out.append("an address starting /\\, which a browser reads as another site")
    if len(re.findall(r"(?i)<link\b", rest)) != rest.count(ICON):
        out.append("a <link> other than the empty icon")
    low = rest.lower()
    for sender in SENDERS:
        if sender in low:
            out.append(f"a way to send, keep or leave: {sender}")
    for target in re.findall(r'href="#([^"]*)"', text):
        if target and target not in r.ids:
            out.append(f"a link to #{target}, which no element is")
    patterns = [(re.compile(e["pattern"]), e.get("in")) for e in allowed]
    for tag, words in words_shown(text):
        # Each number must lie inside a match of some entry's pattern.
        spans = [m.span() for p, inside in patterns if inside in (None, tag) for m in p.finditer(words)]
        for m in NUMERAL.finditer(words):
            a, b = m.span()
            if not any(x <= a and b <= y for x, y in spans):
                out.append(f"a number with no entry in page-numbers.json: {m.group(0)!r} in {words[:90]!r}")
    return out


def main(argv):
    page = Path(argv[1]) if len(argv) > 1 else PAGE
    allowed = json.loads(NUMBERS.read_text(encoding="utf-8"))["allowed"]
    links = json.loads(LINKS.read_text(encoding="utf-8"))["links"]
    found = problems(page.read_text(encoding="utf-8"), allowed, links)
    for p in found:
        print(p)
    print(f"checked {page.name}: {len(found)} problem(s)")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
