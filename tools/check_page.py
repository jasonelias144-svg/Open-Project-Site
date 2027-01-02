r"""Check the site's page (index.html) against the site's rules (AGENTS.md).

A static check, run in CI: it guards against honest edits that would break
the rules, by reading the page with Python's HTML parser. The browser's
Content-Security-Policy is what refuses loads from other sites; this check
makes sure the policy is there and is the site's, and looks for the plain
ways a page could reach elsewhere or show a figure. What it checks:

- **The policy.** One Content-Security-Policy meta, exactly the site's
  (POLICY below), inside the head as a browser builds it (before the first
  element, text other than ASCII whitespace, or end tag of body, html or br
  that would end the head, and not inside noscript, template or svg), read as a browser reads it: an attribute's first value,
  directives split on ASCII whitespace only, directive names in any case,
  and a repeated directive refused, since a browser uses only the first.
  The referrer policy is "no-referrer", in the head the same way. No other
  http-equiv (so no refresh).
- **Nothing off the page.** Every address in the attributes listed in
  URL_ATTRS (href, xlink:href, src, srcset, action, poster, data and the
  rest, on any element, as the parser decodes it) is an anchor on the page,
  the empty icon, or, on `<a href>` only, an address in
  tools/page-links.json, each listed with why the page links it; no other
  attribute's value, decoded, holds an address of another site. No element
  has an inline handler (on...), and there are no SVG animation elements,
  which can set an address as the page runs. Elsewhere in the page, in its
  scripts and in its styles (as the parser finds them, style attributes
  included) once their escapes and line continuations are read, no address
  of another site appears, in any case or scheme, protocol-relative, with a
  scheme browsers treat as special but no // (https:host), or starting with
  a backslash. The SVG namespace is allowed only as a quoted string, as the
  page's scripts name it, or as the whole value of an attribute (xmlns). No
  way listed in SENDERS to send, keep or leave, in a start tag (its name
  and attribute names), in the value of an attribute not shown as words, or
  in the page's scripts and styles once read, with any space before a
  bracket closed up. The page's text and the attributes shown as words may
  name these ("JavaScript:", "a location."); words a script or style shows,
  and an input's value, may not. In scripts, no open() (alone or on
  self, top, parent, frames, globalThis or window), no location looked into
  (also with ?.) or assigned (also with += and the like), and no
  ["location"]; no speculation rules; the one `<link>` is the empty icon.
- **Anchors land.** Every link to "#id" names an element on the page
  (not one inside template or noscript).
- **No numbers by default** (decision 0023). Every number in the page's
  text, the attributes read aloud or shown (every aria- attribute except
  those that name other elements' ids, title, alt, placeholder, label, an
  input's value, list numbering set in start or value, and the description
  and title metas, named by name, property or itemprop), any string in its
  CSS (found before its escapes are read, so an escaped quote doesn't shift
  them), and the strings in its scripts must match an entry
  in tools/page-numbers.json, each with the kind of number it is and why it
  may appear. A script string with a letter and a space is words; any other
  script string with a digit must be a code value (a colour, a CSS value, a
  small number, a canvas or SVG name), or it is read as words too. An entry
  may hold only inside one element (`"in": "sup"`); the strings of the
  palette schedule's data block (`<script type="application/json"
  id="palette-schedule">`, palette/README.md) count as inside
  `(palette schedule)`, a name no element can have, not `script`. A
  number that matches
  none fails the check, so a new figure needs a reasoned entry, and a
  reviewed change, before it can appear.

Limits, which review covers instead:
- It reads the page as Python's HTML parser does. Markup written so that a
  browser builds the page differently from that parser is left to review
  (and, for loads, to the policy). It refuses the comment forms the two are
  known to read differently (`<!-->`, `<!--->`, `--!>`, and any `<![`), and
  `<!--` inside a script. Text such as `<p>` inside an SVG or MathML
  `title` or `textarea`, which a browser can read as markup where this
  parser reads text, is left to review.
- It reads text, not the page as it runs: a number the script computes or
  shows as a numeric literal, a number written as words, a number the
  browser makes (list numbering, CSS counters, `attr()`), digits split
  across elements (`<sup>3</sup><sup>4</sup>`), an attribute inside HTML
  built in a script string, and an address or name a script builds from
  parts are not seen; nor is a code value below 100 in a script string.
- Its reader of script strings takes a regular expression after `)` as a
  division, so a string after one can be misread. It reads the strings in a
  template's ${...} parts, templates and regular expressions inside them
  included.
- A script string shaped like a colour ("#345") is a code value, like a
  number below 100, and is not read as words.
- Numbers are checked against patterns, so an allowed kind (a stage number,
  say) can appear anywhere its pattern matches; where they may appear is
  review's to judge.
- These checks are meant to catch ordinary mistakes in the page. A page
  written to get round them is left to review.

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
           "<portal", "<base", "srcdoc", "ping=", "javascript:", "vbscript:", "speculationrules")
# Where a browser's head can hold elements; anything else ends it.
HEAD_TAGS = {"html", "head", "base", "link", "meta", "noframes", "script", "style", "template", "title"}
SVG_ANIMATION = {"set", "animate", "animatemotion", "animatetransform", "discard"}
# An address: a scheme and "//", or "//" alone where an address can begin.
ADDRESS = re.compile(r"(?i)(?:\b[a-z][a-z0-9+.\-]*:)?//[^\s\"'<>()\\`]+")
SHOWN_ATTRS = ("aria-label", "aria-valuetext", "aria-description", "aria-roledescription", "aria-valuenow",
               "aria-valuemin", "aria-valuemax", "title", "alt", "placeholder", "label")
SHOWN_METAS = ("description", "og:description", "twitter:description", "og:title", "twitter:title", "title")
# Attributes that hold an address, on any element.
URL_ATTRS = ("href", "xlink:href", "src", "srcset", "action", "formaction", "poster", "data",
             "background", "cite", "ping", "manifest", "icon", "longdesc", "lowsrc", "codebase",
             "archive", "imagesrcset", "itemtype", "profile")
IDREFS = ("aria-labelledby", "aria-describedby", "aria-controls", "aria-owns", "aria-activedescendant",
          "aria-details", "aria-errormessage", "aria-flowto")
NUMERAL = re.compile(r"\d(?:[\d,.]*\d)?")
# The scope of the palette schedule's data block in page-numbers.json: a name no element can have.
SCHEDULE_SCOPE = "(palette schedule)"
# Comment forms that browsers and Python's parser read differently.
ODD_COMMENTS = re.compile(r"<!--->|<!-->|--!>|<!\[")
CODE_VALUE = re.compile(
    r"#[0-9a-fA-F]{3,8}"                              # a colour
    r"|(?:rgba?|hsla?)\([\d.,\s%]*\)?"                 # a colour, or its start
    r"|-?\d{0,2}(?:\.\d+)?(?:px|em|rem|%|s|ms|deg)?"   # a small number or CSS value
    r"|2d|[xy][12]")                                  # a canvas context, SVG attributes


class Reader(HTMLParser):
    """The page as the parser builds it: each text node with the element it
    is in, the attributes read aloud or shown, every address an attribute
    holds, the meta tags, the scripts and styles, and where the head ends."""
    VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta",
            "source", "track", "wbr"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack, self.texts, self.attrs, self.metas, self.links = [], [], [], [], []
        self.urls = []  # (tag, attribute, value as the parser decodes it)
        self.values = []  # every attribute value, as the parser decodes it
        self.tags = []  # each start tag's name and attribute names, as "<tag name= name="
        self.code_values = []  # the values of attributes not shown as words
        self.handlers = []  # (tag, attribute) for every on... attribute
        self.animations = []
        self.scripts, self.styles = [], []  # their text, style attributes included
        self.script_kinds = []  # for each script text: "palette-schedule" for that data block, else "script"
        self._script_kind = "script"
        self.ids = set()
        self.head_open = True

    def _hidden(self):
        return any(t in self.stack for t in ("template", "noscript"))

    def handle_starttag(self, tag, attrs):
        if tag not in HEAD_TAGS:
            self.head_open = False
        a = {}
        for k, v in attrs:  # A browser keeps an attribute's first value.
            a.setdefault(k.lower(), v or "")
        self.values.extend(v for v in a.values())
        self.tags.append("<" + tag + "".join(f" {k}=" for k in a))
        shown_meta = tag == "meta" and "http-equiv" not in a and any(
            a.get(k, "").lower() in SHOWN_METAS for k in ("name", "property", "itemprop"))
        self.code_values.extend(
            v for k, v in a.items()
            if not (k in SHOWN_ATTRS or (k.startswith("aria-") and k not in IDREFS) or (shown_meta and k == "content")))
        if "id" in a and not self._hidden():
            self.ids.add(a["id"])
        if tag == "meta":
            a["(in head)"] = self.head_open and not any(t in self.stack for t in ("noscript", "template", "svg", "body"))
            self.metas.append(a)
            if any(a.get(k, "").lower() in SHOWN_METAS for k in ("name", "property", "itemprop")):
                self.attrs.append((tag, a.get("content", "")))
        if tag == "a" and "href" in a:
            self.links.append(a["href"])
        for k in URL_ATTRS:
            if k in a:
                self.urls.append((tag, k, a[k].strip()))
        for k in a:
            if k.startswith("on"):
                self.handlers.append((tag, k))
        if tag in SVG_ANIMATION:
            self.animations.append(tag)
        if "style" in a:
            self.styles.append(a["style"])
        for k in SHOWN_ATTRS + tuple(k for k in a if k.startswith("aria-") and k not in SHOWN_ATTRS and k not in IDREFS):
            if a.get(k):
                self.attrs.append((tag, a[k]))
        if (tag == "ol" and "start" in a) or (tag == "li" and "value" in a):
            self.attrs.append((tag, a.get("start", a.get("value", ""))))
        if tag in ("input", "button", "option", "data", "meter", "progress", "output") and a.get("value"):
            self.attrs.append((tag, a["value"]))
        if tag == "script":
            self._script_kind = (SCHEDULE_SCOPE if a.get("type", "").lower() == "application/json"
                                 and a.get("id") == "palette-schedule" else "script")
        if tag not in self.VOID:
            self.stack.append(tag)

    def handle_endtag(self, tag):
        if tag in ("body", "html", "br"):
            self.head_open = False
        if tag in self.stack:
            while self.stack and self.stack.pop() != tag:
                pass

    def handle_data(self, data):
        top = self.stack[-1] if self.stack else ""
        if top == "script":
            self.scripts.append(data)
            self.script_kinds.append(self._script_kind)
            return
        if top == "style":
            self.styles.append(data)
            return
        text = data.strip()
        if data.strip(" \t\n\f\r") and top not in ("title", "noframes"):
            self.head_open = False
        if text:
            self.texts.append((top, text))


def read(text):
    r = Reader()
    r.feed(text)
    r.close()
    return r


def scripts(text):
    return read(text).scripts


# What may come before a regular expression; after anything else a / is a
# division (after a postfix ++ or -- too).
REGEX_BEFORE = re.compile(r"(^|[(,=:\[!&|?{};*%<>~^]|(?<!\+)\+|(?<!-)-|\b(?:return|typeof|case|do|else|in|of|new|delete|void|throw))\s*$")


def _regex_end(code, i):
    """The index after the regular expression that starts with the / at i."""
    j, in_class = i + 1, False
    while j < len(code) and (in_class or code[j] != "/") and code[j] != "\n":
        if code[j] == "\\":
            j += 1
        elif code[j] == "[":
            in_class = True
        elif code[j] == "]":
            in_class = False
        j += 1
    j += 1
    while j < len(code) and code[j].isalpha():
        j += 1
    return j


def _quoted_end(code, i):
    """The index after the string that starts with the quote at i."""
    j = i + 1
    while j < len(code) and code[j] != code[i]:
        j += 2 if code[j] == "\\" else 1
    return j + 1


def _template(code, i):
    """The template that starts with the backtick at i: the index after it,
    its text with each ${...} part as a space, and the code of each part.
    A part runs to its matching brace; strings, templates, comments and
    regular expressions inside it are stepped over (a regular expression told
    from a division as in strings()), so a template inside a part is read
    too."""
    j, text, parts = i + 1, [], []
    while j < len(code) and code[j] != "`":
        if code[j] == "\\":
            text.append(code[j:j + 2])
            j += 2
        elif code.startswith("${", j):
            k, depth, before = j + 2, 1, "{"
            while k < len(code) and depth:
                if code[k] in "\"'":
                    k, before = _quoted_end(code, k), before + '"'
                    continue
                if code[k] == "`":
                    k, before = _template(code, k)[0], before + '"'
                    continue
                if code.startswith("//", k):
                    e = code.find("\n", k)
                    k = len(code) if e < 0 else e
                    continue
                if code.startswith("/*", k):
                    e = code.find("*/", k + 2)
                    k = len(code) if e < 0 else e + 2
                    continue
                if code[k] == "/" and REGEX_BEFORE.search(before[-12:]):
                    k, before = _regex_end(code, k), before + "r"
                    continue
                depth += {"{": 1, "}": -1}.get(code[k], 0)
                before = (before + code[k])[-12:]
                k += 1
            parts.append(code[j + 2: k - 1 if depth == 0 else k])
            text.append(" ")
            j = k
        else:
            text.append(code[j])
            j += 1
    return j + 1, "".join(text), parts


def strings(code):
    """Every string literal in a script, double, single or template
    quoted, with a template's ${...} parts read for strings of their own,
    templates inside them included; comments and regular
    expressions are stepped over (a regular expression is told from a
    division by what comes before it)."""
    out, i, prev = [], 0, ""
    while i < len(code):
        c, d = code[i], code[i + 1: i + 2]
        if c == "/" and d == "/":
            j = code.find("\n", i)
            i = len(code) if j < 0 else j
            continue
        if c == "/" and d == "*":
            j = code.find("*/", i + 2)
            i = len(code) if j < 0 else j + 2
            continue
        if c == "`":  # the template's text, then the strings in its ${...} parts
            j, body, parts = _template(code, i)
            out.append(body)
            for part in parts:
                out.extend(strings(part))
            i, prev = j, '"'
            continue
        if c in "\"'":
            j = _quoted_end(code, i)
            out.append(code[i + 1: j - 1])
            i, prev = j, '"'
            continue
        if c == "/" and REGEX_BEFORE.search(prev[-12:]):
            i, prev = _regex_end(code, i), prev + "r"
            continue
        prev = (prev + c)[-12:]
        i += 1
    return out


def words_shown(text):
    """Each piece of words a reader can meet, as (element, words): the text
    in each element, the attributes read aloud or shown, CSS `content`, and
    the words its scripts show, each without any markup inside it."""
    r = read(text)
    shown = list(r.texts) + [(tag, html.unescape(v).strip()) for tag, v in r.attrs]
    for css in r.styles:  # every string in the CSS, whatever property holds it
        for m in re.finditer(r"/\*.*?(?:\*/|$)|\"((?:[^\"\\\n]|\\.)*)\"?|'((?:[^'\\\n]|\\.)*)'?", unescaped_lines(css), flags=re.S):
            if m.group(1) is not None or m.group(2) is not None:
                shown.append(("css", unescaped(m.group(1) if m.group(1) is not None else m.group(2))))
    for code, kind in zip(r.scripts, r.script_kinds):
        for s in strings(code):
            if re.search(r"[A-Za-z]", s) and " " in s:
                shown.append((kind, html.unescape(re.sub(r"<[^>]+>", " ", s)).strip()))
            elif re.search(r"\d", s) and s != SVG_NS and not CODE_VALUE.fullmatch(s.strip()):
                shown.append((kind, s.strip()))
    return [(t, w) for t, w in shown if w]


def policy_problems(metas):
    out = []
    csp = [m for m in metas if m.get("http-equiv", "").lower() == "content-security-policy"]
    if not csp:
        return ["no Content-Security-Policy"]
    if len(csp) > 1:
        out.append(f"CSP: {len(csp)} policies; the page must have one")
    if not csp[0]["(in head)"]:
        out.append("CSP: the policy is not in the head, where a browser reads it")
    rules = {}
    for part in csp[0].get("content", "").split(";"):
        tokens = [t for t in re.split(r"[\t\n\f\r ]+", part) if t]  # a browser splits on ASCII whitespace only
        if not tokens:
            continue
        name = tokens[0].lower()
        if not re.fullmatch(r"[a-z0-9-]+", name):
            out.append(f"CSP: {name!r} is not a directive name a browser reads")
            continue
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
    refs = [m.get("content", "").lower() for m in metas if m.get("name", "").lower() == "referrer" and m["(in head)"]]
    if refs != ["no-referrer"]:
        out.append('no referrer policy of "no-referrer"')
    for m in metas:
        equiv = m.get("http-equiv", "").strip().lower()
        if equiv and equiv != "content-security-policy":
            out.append(f"a meta http-equiv other than the policy: {equiv}")
    return out


def unescaped_lines(text):
    return re.sub(r"\\(?:\r\n|[\n\r\f])", "", text)


def unescaped(text):
    """A script's or a style's text with the escapes it may hide an address
    behind read: JavaScript's \\/, \\xHH, \\uHHHH and \\u{H...}, and CSS's \\H..."""
    text = re.sub(r"\\(?:\r\n|[\n\r\u2028\u2029])", "", text)  # a line continuation
    text = re.sub(r"\\u\{([0-9a-fA-F]{1,6})\}", lambda m: chr(int(m.group(1), 16)), text)
    text = re.sub(r"\\(?:x([0-9a-fA-F]{2})|u([0-9a-fA-F]{4}))", lambda m: chr(int(m.group(1) or m.group(2), 16)), text)
    text = re.sub(r"\\([0-9a-fA-F]{1,6})[ \t\n\r\f]?", lambda m: chr(int(m.group(1), 16)), text)
    return re.sub(r"\\([^0-9a-fA-F\n])", r"\1", text)


def problems(text, allowed, links=()):
    r = read(text)
    out = policy_problems(r.metas)
    listed = {e["href"] for e in links}
    # The SVG namespace names and loads nothing; it is allowed only as a
    # quoted string, as the page's scripts write it.
    quoted_ns = '"' + SVG_NS + '"'
    rest = text.replace(quoted_ns, '""').replace("'" + SVG_NS + "'", "''")
    # Every address an attribute holds, as the browser decodes it.
    for tag, attr, value in r.urls:
        if value.startswith("#"):
            continue
        if tag == "link" and attr == "href" and value == "data:,":
            continue
        if tag == "a" and attr == "href" and value in listed:
            continue
        out.append(f"<{tag} {attr}> to somewhere not an anchor or a listed link: {value}")
    for tag, attr in r.handlers:
        out.append(f"an inline handler, <{tag} {attr}>, which can reach anywhere as the page runs")
    for tag in r.animations:
        out.append(f"an SVG animation element, <{tag}>, which can set an address as the page runs")
    if ODD_COMMENTS.search(text):
        out.append("a comment form browsers and Python's parser read differently")
    if any("<!--" in code for code in r.scripts):
        out.append("<!-- in a script, where browsers and Python's parser can end it differently")
    # Anywhere else: in the text, and in scripts and styles once read.
    hidden = "\n".join(unescaped(c) for c in r.scripts + r.styles)
    for addr in sorted(set(ADDRESS.findall(rest)) | set(ADDRESS.findall(hidden.replace(quoted_ns, '""').replace("'" + SVG_NS + "'", "''")))):
        if addr not in listed:
            out.append(f"an address of another site: {addr}")
        elif not (rest.count(addr) == rest.count(f'href="{addr}"') == r.links.count(addr)):
            out.append(f"a listed address used other than as a link: {addr}")
    # Every attribute's value, as the parser decodes it, holds no address of
    # another site either.
    for value in r.values:
        if value == SVG_NS:  # xmlns on an inline <svg>, which names and loads nothing
            continue
        for addr in ADDRESS.findall(value):
            if addr not in listed:
                out.append(f"an address of another site in an attribute: {addr}")
    for t in (rest, hidden, "\n".join(v for v in r.values if v != SVG_NS)):
        for m in re.finditer(r"(?i)\b(?:https?|wss?|ftp|file):(?!//)(?=[^\s\"'<>])", t):
            out.append(f"an address of another site without //: {t[m.start():m.start() + 40]!r}")
    if re.search(r"(?i)[\"'=(]\s*/?\\", rest) or re.search(r"(?i)[\"'=(]\s*/?\\", hidden):
        out.append("an address starting with a backslash, which a browser reads as another site")
    if len(re.findall(r"(?i)<link\b", rest)) != rest.count(ICON):
        out.append("a <link> other than the empty icon")
    # In each start tag (its name and attribute names), in the values of
    # attributes not shown as words, and in scripts and styles once their
    # escapes are read, with any space before a bracket closed up. Not in the
    # page's text or the attributes shown as words, so prose there may say
    # "JavaScript:" or "a location."; words a script or style shows, and an
    # input's value, are still matched.
    can_run = ("\n".join(r.tags), "\n".join(v for v in r.code_values if v != SVG_NS), hidden.replace(quoted_ns, '""'))
    for low in (re.sub(r"\s+\(", "(", t.lower()) for t in can_run):
        for sender in SENDERS:
            if sender in low:
                out.append(f"a way to send, keep or leave: {sender}")
    for code in r.scripts:
        if re.search(r"(?<![\w$])location\s*(?:\?\.|[.\[]|(?:[-+*/%&|^]|\*\*|<<|>>>?|&&|\|\||\?\?)?=(?!=))|(?<![\w$.])open\s*\(|\[\s*[\"'`]location[\"'`]\s*\]"
                     r"|\b(?:self|top|parent|frames|globalThis|window)\s*\.\s*open\s*\(", unescaped(code)):
            out.append("a way to send, keep or leave: open() or [\"location\"]")
    for tag, attr, value in r.urls:
        if value.startswith("#") and len(value) > 1 and value[1:] not in r.ids:
            out.append(f"a link to {value}, which no element is")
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
