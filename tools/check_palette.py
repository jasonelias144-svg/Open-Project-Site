r"""Check the page's palette schedule against the palette space.

The page may show a different palette each UTC day (palette/README.md). The
schedule is inline in index.html, in one
`<script type="application/json" id="palette-schedule">` in the head, because
the page's policy lets it fetch nothing. The space of allowed palettes is
palette/space.json. This check makes sure every scheduled palette lies inside
that space, so that the page stays readable and keeps the founder's palette
rules on every day. What it checks:

- **The schedule is there, once, where the reader reads it.** The page is read
  with an HTML parser, as check_page.py reads it, and must hold none of the
  comment forms that parser and browsers read differently. Exactly one
  element has the id palette-schedule, in any tag or attribute order, and
  none inside a <template> or <noscript>. It is a
  `<script type="application/json">` in the head, and it ends before the
  page's reader (the one inline script holding `var drifting=`, also in the
  head) begins, since the reader runs as the page is read and sees only what
  comes before it. Its text holds neither "<!--" nor "<script", and it ends
  at a `</script` that a browser also ends it at. The text is a JSON object
  with exactly "space" (the path of the space file) and "entries" (a list),
  read as JavaScript's JSON.parse reads it: no NaN or Infinity, and no key
  twice in one object (JSON.parse keeps the last, so the check would judge
  a value the reader never sees).
  The reader's start tag is a bare <script>, so it runs at once as a classic
  script; no self-closing start tag of a raw-text element (<script/>,
  <style/>, <title/> and the like, which a browser reads on past where this
  parser stops) comes before the reader ends; and no data-axis-rest
  attribute is written in the markup, since only the reader may set where
  the axis rests. In these ways the check is stricter than the reader.
  Together with tools/test_palette_reader.cjs, which runs the same pages in
  Chromium, this is meant to make sure that whatever the check passes, the
  reader shows as written.
- **Each entry** has exactly "date", "axis_rest", "colours" and "chosen_by":
  - "date" is a real date, written YYYY-MM-DD, and the dates rise strictly;
  - "chosen_by" is "default" or "glion";
  - "axis_rest" is a whole number between the space's min and max;
  - "colours" names exactly the space's drifting colours, each written
    #rrggbb in lower case, and nothing else (no space, no newline).
- **Each colour stays in its place:**
  - its WCAG relative luminance is within the space's tolerance of its
    default's;
  - its OKLCH hue is within max_offset_deg of its default's;
  - its OKLCH chroma is within max_chroma_change of its default's;
  - **no new red or blue:** as the page draws it, under the axis's
    saturate() filter at every position of the slider, and unfiltered,
    it never reads as red or as blue where its default's hue doesn't, both
    as Chromium draws it, in eight bits (to within one step at an exact
    half-step tie, where its arithmetic and Python's round apart), and as the rendered colour check
    computes it, unrounded. Red and blue are the rendered colour check's bands
    (tools/check_colours.cjs, hue()); a colour counts once it is strong enough
    for that check to read it (OKLCH chroma 0.04, the lower of its floors). A
    colour may lose a red reading; it may not gain one, nor a blue one.
- **Small steps.** From one day to the next, the axis moves by at most its
  max_step, each hue by at most max_step_deg, and each chroma by at most
  max_chroma_step. A day with no entry shows the default palette, so the
  step into and out of such a day is measured from the default.
- **Colours keep apart.** On every day, each pair in the space's keep_apart
  list stays at least its min_deg apart in OKLCH hue: a drifting colour and
  a fixed accent (--ochre, voice IX's colour, and --violet, the mediator,
  read from the page's :root), or two drifting colours that are told apart
  by hue, so no colour is taken for another or trades places with it.
- **Defaults are defaults.** An entry chosen by "default" is exactly the
  default palette.
- **No recent repeats.** No palette chosen by Glion repeats the palette of any
  of the window_days before it, a day with no entry counting as the default.
- **The space matches the page.** Each drifting colour's default is the
  value the page's first :root block sets. Outside the schedule, the page
  declares each drifting colour only there (so no later rule, dark mode
  included, gives it another value), and writes its value only there: not
  as hex in any case, in the page's text or in its CSS as read (escapes
  read), nor as rgb() or rgba() with its channels written as plain CSS
  numbers (decimals, leading zeros, exponents, percentages). So a palette
  reaches every use of the colour. Other notations (relative colours,
  calc() in a channel, hsl(), hwb(), named colours, color(), lab(), lch(),
  oklab(), oklch(), color-mix() and light-dark()), and colours built from
  custom properties, this check doesn't read; the reader test does
  (palette/README.md says how far). No drifting colour is declared
  !important, registered with @property, or declared again under a name
  written with a CSS escape or behind a comment, or in a script. The
  space's axis default
  is where the page rests without an entry (its :root --t and the axis
  script's fallback). Each drifting colour, --t and --temp is declared
  exactly once, and in the first :root block. The reader reads the schedule
  by its id, sets exactly the space's drifting colours (`var drifting=[...]`)
  and accepts an axis rest only within the space's band (`band=[min,max]`).
- **The filter and the slider are the page's.** They are read as the page is
  parsed, and the CSS as a browser reads it (each stylesheet and style
  attribute on its own, comments dropped and escapes read): it holds exactly
  two filter declarations, the whole rule `.sat{...}`, at
  `saturate(calc(A + var(--t)*B))`, and the timeline bar's (#tlBar's) whole
  rule `.tl-bar.sat{...}`, capped at `saturate(min(1, calc(A + var(--t)*B)))`
  with the same A and B (a selector list that merely ends in .sat, such as
  `.x:hover,.sat`, is not the rule). No stylesheet or style attribute ends
  inside a comment, and the CSS holds no url() but a plain url(#id), written
  without escapes, since a browser reads a url's contents as one token,
  escapes, comments and quotes included, where this reading can't. No
  <style> sits inside <svg> or <math>. The grain, the one
  <div class="grain"> the parser finds, is written exactly as the check
  models it (GRAIN): its <filter> is the only element with the id gr
  (url(#gr) draws through the first), and its rect the only element with a
  filter attribute. The page holds no <use>, <marker> or <pattern>, which
  draw content away from where it sits in the document; no picture (<img>,
  <picture>, SVG's <image>, <video> or <input type=image>); no SVG
  animation element; and no legacy
  colour attribute (bgcolor, text, link, vlink, alink, bordercolor, or color
  outside SVG), which takes a colour without its "#". Its CSS holds no
  @property and no attr(), whose values this check doesn't read as colours.
  The page has exactly one
  #axisSlider, an <input type=range> whose min, max and step are plain whole
  numbers, each attribute's first value counting, as in a browser. No
  script before the reader ends holds "<!--".
- **What visitors have seen stays** (with --base; in CI on a pull request,
  against main's page, the one live, and on a push to main, against the page
  live until the push): on every UTC date
  up to and including today, the palette the new schedule shows is the one
  the base showed, and who chose it, a day with no entry showing its own
  page's default; and the default palette itself doesn't change.

This is a reading of the page as text, kept narrow enough to refuse what it
can't read as a browser does. The authority on the page's CSS is Chromium's
own reading of it: tools/test_palette_reader.cjs walks the CSSOM, as markup
and after the scripts run, and what every element and its pseudo-elements
draw, as Chromium computes it, in four views, at rest and at the slider's
two ends; palette/README.md says what it reads, and which states it doesn't
visit.
These checks are built to catch mistakes in the page's CSS, markup and
scripts, and to refuse what they can't read. They aren't a sandbox: a script
written to deceive them (one that replaces the browser functions they read
with, say) can, and review is the guard against that.

What it can't see: how the palette looks. The rendered colour check
(tools/check_colours.cjs) reads the page as a browser draws it, with opacity
and what lies beneath; this check reads numbers, and of the drawing it models
only the saturate() filter. Luminance is checked on each colour as written:
the filter and some opacities change rendered luminance by a few percent near
the midpoint (under 5% for the filter alone at the midpoint, up to about 9%
across the band with opacity), and towards the axis's ends by up to about a
fifth (about 23% at most, for --teal near 0), as much from the chroma the
space allows as from the turn (palette/README.md). None of these colours is
a text colour. A colour a script builds is left to review.

    python3 tools/check_palette.py [page] [space] [--base PAGE] [--today YYYY-MM-DD]

It exits 1 and lists each problem. tools/test_check_palette.py runs it on
the page and on schedules broken on purpose, one rule at a time.
"""
import copy
import datetime
import json
import math
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_page  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "index.html"
SPACE = ROOT / "palette" / "space.json"

SCHEDULE_ID = "palette-schedule"
HEX = re.compile(r"#[0-9a-f]{6}")  # used with fullmatch: nothing before or after
DATE = re.compile(r"\d{4}-\d{2}-\d{2}")
ENTRY_KEYS = {"date", "axis_rest", "colours", "chosen_by"}
# The rendered colour check's bands (tools/check_colours.cjs, hue()), and the lower of its two chroma floors.
RED_FROM, RED_TO = 345, 40
BLUE_FROM, BLUE_TO = 220, 280
MIN_CHROMA = 0.04
# The axis's filter on the colours it draws (index.html, .sat): saturate(A + t * B), t from 0 to 1.
SAT_RULE = re.compile(r"(?:^|(?<=[{};]))\s*\.sat\{filter:saturate\(calc\(\s*([\d.]+)\s*\+\s*var\(--t\)\s*\*\s*([\d.]+)\s*\)\)\}")
# The timeline bar's (#tlBar's) form of it, capped at 1 (the same A and B).
TL_RULE = re.compile(r"(?:^|(?<=[{};]))\s*\.tl-bar\.sat\{filter:saturate\(min\(1,\s*calc\(\s*([\d.]+)\s*\+\s*var\(--t\)\s*\*\s*([\d.]+)\s*\)\)\)\}")
# Any CSS filter declaration, in a stylesheet or a style attribute.
FILTER_DECL = re.compile(r"(?<![\w-])(?:-webkit-)?(?:backdrop-)?filter\s*:", re.I)
# The slider that sets --t (index.html, #axisSlider): --t is its value over 100.
SLIDER_ID = "axisSlider"
CSS_ESCAPE = re.compile(r"\\([0-9a-fA-F]{1,6})[ \t\n\r\f]?|\\(.)", re.S)


def _no_constant(name):
    raise ValueError(f"{name} isn't JSON (JavaScript's JSON.parse refuses it)")


def _no_duplicates(pairs):
    seen = {}
    for k, v in pairs:
        if k in seen:
            raise ValueError(f"the key {k!r} appears twice in one object (JavaScript keeps the last, the check would judge one)")
        seen[k] = v
    return seen


def json_strict(text):
    """JSON as JavaScript's JSON.parse reads it, or ValueError: no NaN, Infinity or -Infinity,
    which Python's json.loads accepts and JSON.parse refuses, and no key twice in one object,
    so the value the check judges is the only one the reader could see."""
    return json.loads(text, parse_constant=_no_constant, object_pairs_hook=_no_duplicates)


def _scan_comments(text):
    """CSS text with each comment replaced by a space, and whether it ends inside a comment."""
    out, i, n, open_ = [], 0, len(text), False
    while i < n:
        c = text[i]
        if c in "\"'":
            j = i + 1
            while j < n and text[j] != c and text[j] != "\n":
                j += 2 if text[j] == "\\" else 1
            out.append(text[i:j + 1])
            i = j + 1
        elif text.startswith("/*", i):
            j = text.find("*/", i + 2)
            out.append(" ")
            open_ = j < 0
            i = n if j < 0 else j + 2
        elif c == "\\" and i + 1 < n:
            out.append(text[i:i + 2])
            i += 2
        else:
            out.append(c)
            i += 1
    return "".join(out), open_


def css_strip_comments(text):
    """CSS text with each comment replaced by a space, as a browser drops comments and ends a token
    at one before reading declarations; strings (and what looks like a comment inside one) and
    escaped characters are kept."""
    return _scan_comments(text)[0]


def css_read(text):
    """CSS text as a browser reads its declarations: comments dropped, then escapes read."""
    return css_unescape(css_strip_comments(text))


def read_styles(sheets):
    """The page's stylesheets and style attributes, each read on its own as css_read reads it (a
    comment left open ends with its own sheet, as in a browser), then joined."""
    return "\n".join(css_read(s) for s in sheets)


def css_open_comment(text):
    """Whether text ends inside a comment, read as css_strip_comments reads it."""
    return _scan_comments(text)[1]


# The grain, as the page writes it: the check models it as drawing no colour of the palette, so any
# change to it is for review, with this copy changed in the same pull request.
GRAIN = ('<div class="grain" aria-hidden="true"><svg><filter id="gr"><feTurbulence type="fractalNoise" '
         'baseFrequency="0.9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/>'
         '</filter><rect width="100%" height="100%" filter="url(#gr)" opacity="0.05"/></svg></div>')
# What draws content away from where it sits in the document tree that the checks read: SVG's <use>
# (a copy of other content), <marker> (a shape at another's points) and <pattern> (a tile painted
# into another shape); and pictures (<img>, <picture>, SVG's <image>, <video>), whose colours aren't
# the page's CSS. Matched in the page's whole text, scripts included, as tags are written; an
# <input type=image> is found as the page is parsed.
SVG_COPIES = re.compile(r"<(use|marker|pattern|img|picture|image|video)(?![\w-])", re.I)
# SVG's animation elements, whose runs document.getAnimations() doesn't list, so the reader test's
# walk can't see them.
SVG_ANIMATIONS = re.compile(r"<(animate|animateMotion|animateTransform|animateColor|set)(?![\w-])", re.I)
# HTML's legacy colour attributes, which take a colour without its "#" and which the checks don't
# read; `color` counts on any element outside <svg>, where it is SVG's presentation attribute.
LEGACY_COLOUR_ATTRS = ("bgcolor", "text", "link", "vlink", "alink", "bordercolor")

URL_FUNCTION = re.compile(r"url\(", re.I)
URL_TO_ID = re.compile(r"url\(\s*#[A-Za-z][\w-]*\s*\)", re.I)


def _sheet_problems(sheets):
    """What in the page's CSS this reading can't follow as a browser does, so it refuses: a sheet or
    style attribute that ends inside a comment, and any url() but a plain url(#id) written without
    escapes. A browser reads a url's contents as one token, escapes included, where this reading
    would take a comment or a string to start inside it; so every url( in the CSS as read (escapes
    read) must be a plain url(#id) in the text as written."""
    out = []
    for s in sheets:
        if css_open_comment(s):
            out.append("a stylesheet or style attribute ends inside a comment, which this check can't read as a browser does")
        u = css_unescape(s)
        if len(URL_FUNCTION.findall(u)) != len(URL_TO_ID.findall(s)):
            # The first url( that isn't url(#id) as read, or else the first (its escape is in the text as written).
            m = next((m for m in URL_FUNCTION.finditer(u) if not URL_TO_ID.match(u, m.start())), None) or URL_FUNCTION.search(u)
            at = u[m.start():m.start() + 24]
            out.append(f"the page's CSS uses url() ({at!r}), which this check can't read as a browser does; "
                       "only url(#id), written without escapes, may appear")
    return out


def css_unescape(text):
    """CSS text with its backslash escapes read as a browser reads them."""
    def one(m):
        if m.group(1):
            n = int(m.group(1), 16)
            return chr(n) if 0 < n <= 0x10FFFF and not 0xD800 <= n <= 0xDFFF else "\ufffd"
        return m.group(2)
    return CSS_ESCAPE.sub(one, text)


# Colour: sRGB hex to WCAG relative luminance and to OKLCH (Björn Ottosson's OKLab).
def _channels(h):
    return [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]


def _linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def luminance(h):
    r, g, b = (_linear(c) for c in _channels(h))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def oklch(h):
    return oklch_rgb(*_channels(h))


def oklch_rgb(r, g, b):
    """OKLCH of gamma-encoded sRGB channels in [0, 1], rounded or not."""
    r, g, b = (_linear(c) for c in (r, g, b))
    l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b
    m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b
    s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b
    l, m, s = (math.copysign(abs(x) ** (1 / 3), x) for x in (l, m, s))
    L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s
    a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s
    b2 = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
    return L, math.hypot(a, b2), math.degrees(math.atan2(b2, a)) % 360


def hue_gap(a, b):
    d = abs(a - b) % 360
    return min(d, 360 - d)


def band(H):
    """The rendered colour check's reading of an OKLCH hue: red, blue or neither."""
    if H >= RED_FROM or H < RED_TO:
        return "red"
    if BLUE_FROM <= H < BLUE_TO:
        return "blue"
    return None


def hue_class(h, min_chroma):
    """Red, blue or neither, as the rendered colour check's hue() reads a colour."""
    _L, C, H = oklch(h)
    return band(H) if C >= min_chroma else None


def saturated_channels(h, s):
    """The colour drawn under CSS filter: saturate(s), as the Filter Effects specification defines it
    on sRGB channels, clamped but not rounded: what tools/colour_probe.js reads."""
    r, g, b = _channels(h)
    m = [0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s,
         0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s,
         0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s]
    out = (m[0] * r + m[1] * g + m[2] * b, m[3] * r + m[4] * g + m[5] * b, m[6] * r + m[7] * g + m[8] * b)
    return tuple(min(1, max(0, c)) for c in out)


def saturated(h, s):
    """The colour Chromium draws under saturate(s): the same, rounded to eight bits."""
    return "#" + "".join(f"{round(c * 255):02x}" for c in saturated_channels(h, s))


def saturations(page, finder=None):
    """Every saturate() the axis's filter can set, one for each position of the slider, and unfiltered
    (1); or None when the page's filter and slider can't be read as a browser applies them. Both are
    read as the page is parsed: its CSS (stylesheets and style attributes, read as a browser reads
    them: comments dropped, escapes read) must hold exactly two filter declarations, the .sat rule and
    the timeline bar's capped form of it with the same A and B, and the page exactly one #axisSlider,
    an <input type="range"> outside any <template> or <noscript>, with min, max and step written in
    ASCII digits (each attribute's first value, as a browser keeps it)."""
    f = finder or parse(page)
    css = read_styles(f.styles)
    sat, tl = SAT_RULE.findall(css), TL_RULE.findall(css)
    if len(FILTER_DECL.findall(css)) != 2 or len(sat) != 1 or len(tl) != 1 or sat[0] != tl[0]:
        return None
    if len(f.sliders) != 1 or f.sliders[0]["tag"] != "input" or f.sliders[0]["hidden"]:
        return None
    attrs = f.sliders[0]["attrs"]
    if attrs.get("type", "").lower() != "range":
        return None
    if not all(re.fullmatch(r"-?[0-9]+", attrs.get(k, ""), re.A) for k in ("min", "max", "step")):
        return None
    lo, hi, step = (int(attrs[k]) for k in ("min", "max", "step"))
    if step < 1 or hi < lo:
        return None
    a, b = float(sat[0][0]), float(sat[0][1])
    return sorted({1.0} | {a + b * v / 100 for v in range(lo, hi + 1, step)})


def new_red_or_blue(v, default, sats):
    """(saturate, reading, default's reading) where v reads as red or blue and its default's hue doesn't,
    as Chromium draws it (eight-bit) or as the rendered colour check reads it (unrounded), or None."""
    for sat in sats:
        for drawn in (lambda h: oklch(saturated(h, sat)), lambda h: oklch_rgb(*saturated_channels(h, sat))):
            _L, C, H = drawn(v)
            now, was = band(H), band(drawn(default)[2])
            if C >= MIN_CHROMA and now is not None and now != was:
                return sat, now, was
    return None


def page_css(page, finder=None):
    """The page's CSS, its stylesheets and style attributes, as a browser reads its declarations."""
    return read_styles((finder or parse(page)).styles)


def _first_root(css):
    m = re.search(r":root\s*\{(.*?)\}", css, re.S)
    return m.group(1) if m else None


def root_defaults(page, finder=None):
    """The hex values the page's first :root block sets for each custom property, read from its CSS
    as a browser reads it."""
    block = _first_root(page_css(page, finder))
    if block is None:
        return {}
    return {k: v.lower() for k, v in re.findall(r"(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\b", block)}


class _Finder(check_page.Reader):
    """check_page's reading of the page, which knows where the head ends, with
    every element whose id is the schedule's and every script recorded as its
    start tag is read: where it starts, whether the head is still open, what
    it is inside, and (for a script) its text."""

    # Elements whose text a browser reads raw up to their end tag, even when their start tag is
    # written self-closing; Python's parser closes them at once.
    RAW_TEXT = {"script", "style", "title", "textarea", "noframes", "noscript", "xmp", "iframe", "noembed", "plaintext"}

    def __init__(self):
        super().__init__()
        self.found, self.all_scripts, self.self_closed_raw, self.axis_rest_attrs, self.sliders = [], [], [], [], []
        self.foreign_styles, self.filter_attrs, self.id_tags, self.grains, self.legacy_attrs, self.image_inputs = [], [], [], [], [], []
        self._script = None

    def handle_startendtag(self, tag, attrs):
        if tag in self.RAW_TEXT:
            self.self_closed_raw.append((tag, self.getpos()))
        super().handle_startendtag(tag, attrs)

    def handle_starttag(self, tag, attrs):
        inside = set(self.stack)
        super().handle_starttag(tag, attrs)
        a = {}
        for k, v in attrs:  # A browser keeps an attribute's first value.
            a.setdefault(k.lower(), v or "")
        rec = {"tag": tag, "attrs": a, "pos": self.getpos(), "start_tag": self.get_starttag_text(),
               "in_head": self.head_open, "hidden": bool(inside & {"template", "noscript"}), "text": ""}
        if a.get("id") == SCHEDULE_ID:
            self.found.append(rec)
        if "data-axis-rest" in a:
            self.axis_rest_attrs.append(rec)
        if a.get("id") == SLIDER_ID:
            self.sliders.append(rec)
        if tag == "style" and inside & {"svg", "math"}:
            self.foreign_styles.append(rec)
        if "filter" in a:
            self.filter_attrs.append((tag, a["filter"].strip()))
        if tag == "div" and "grain" in a.get("class", "").split():
            self.grains.append(rec)
        if tag == "input" and a.get("type", "").strip().lower() == "image":
            self.image_inputs.append(rec)
        for x in LEGACY_COLOUR_ATTRS + (() if "svg" in inside or tag == "svg" else ("color",)):
            if x in a:
                self.legacy_attrs.append((tag, x, a[x]))
        if "id" in a:
            self.id_tags.append((a["id"], tag))
        if tag == "script":
            self.all_scripts.append(rec)
            self._script = rec

    def handle_data(self, data):
        if self.stack and self.stack[-1] == "script" and self._script is not None:
            self._script["text"] += data
        super().handle_data(data)


def parse(page):
    """The page as _Finder reads it."""
    f = _Finder()
    f.feed(page)
    f.close()
    return f


def _offset(page, pos):
    line_starts = [0] + [i + 1 for i, c in enumerate(page) if c == "\n"]
    return line_starts[pos[0] - 1] + pos[1]


def read_page(page):
    """(problems, span, reader): span is (start of the schedule element, start of its text,
    end of its text, end of the element) and reader the text of the page's reader, or None
    for either when there is no one to read."""
    if check_page.ODD_COMMENTS.search(page):
        return ["the page holds a comment form browsers and Python's parser read differently, so where the schedule is can't be known"], None, None
    f = parse(page)
    if len(f.found) != 1:
        return [f"the page has {len(f.found)} elements with the id {SCHEDULE_ID}; it needs exactly one, the palette schedule"], None, None
    e = f.found[0]
    if e["hidden"]:
        return ["the palette schedule is inside a <template> or <noscript>, where the page's reader can't find it"], None, None
    if e["tag"] != "script" or e["attrs"].get("type") != "application/json":
        return ['the palette schedule must be a <script type="application/json">'], None, None
    out = [] if e["in_head"] else ["the palette schedule isn't in the page's head"]
    start = _offset(page, e["pos"])
    text_start = start + len(e["start_tag"])
    found_end = re.compile("</script", re.I | re.A).search(page, text_start)
    text_end = found_end.start() if found_end else -1
    if page[start:text_start] != e["start_tag"] or text_end < 0:
        return out + ["the palette schedule couldn't be found where the parser read it"], None, None
    if page[text_end + len("</script"):text_end + len("</script") + 1] not in ("\t", "\n", "\f", "\r", " ", "/", ">"):
        return out + ["the palette schedule's text holds a \"</script\" that a browser doesn't end it at"], None, None
    end = page.find(">", text_end) + 1
    if re.search(r"<!--|<script", page[text_start:text_end], re.I):
        out.append('the palette schedule\'s text holds "<!--" or "<script", so a browser might end it elsewhere')
    readers = [r for r in f.all_scripts if "var drifting=" in r["text"]]
    if len(readers) != 1:
        return out + [f"the page has {len(readers)} scripts holding `var drifting=`; it needs exactly one, the palette reader"], (start, text_start, text_end, end), None
    r = readers[0]
    if not r["in_head"] or r["hidden"]:
        out.append("the palette reader isn't in the page's head, so the page would be drawn before it runs")
    if _offset(page, r["pos"]) < end:
        out.append("the palette schedule doesn't end before the palette reader begins, so the reader can't see it")
    if r["start_tag"] != "<script>":
        out.append(f"the palette reader's start tag is {r['start_tag']}; it must be a bare <script>, which a browser runs at once as a classic script")
    reader_end = _offset(page, r["pos"]) + len(r["start_tag"]) + len(r["text"])
    for sc in f.all_scripts:
        if _offset(page, sc["pos"]) < reader_end and "<!--" in sc["text"]:
            out.append('a script before the palette reader ends holds "<!--", after which a browser can read on past its end tag')
            break
    for tag, pos in f.self_closed_raw:
        if _offset(page, pos) < reader_end:
            out.append(f"the page has a self-closing <{tag}/> before the palette reader ends; a browser reads on past it to its end tag, so the reader might never run")
    for rec in f.axis_rest_attrs:
        out.append(f"the page's markup sets data-axis-rest on <{rec['tag']}>; only the palette reader may set where the axis rests")
    return out, (start, text_start, text_end, end), r["text"]


def locate(page):
    """(problems, span), as read_page gives them."""
    found, span, _reader = read_page(page)
    return found, span


def _reader_problems(reader, hues, axis):
    out = []
    m = re.search(r"var drifting=\[([^\]]*)\]", reader)
    names = re.findall(r'"(--[a-z]+)"', m.group(1)) if m else []
    if sorted(names) != sorted(hues):
        out.append(f"the page's reader sets {sorted(names)}, not the space's drifting colours {sorted(hues)}")
    b = re.search(r"\bband=\[(\d+),(\d+)\]", reader)
    if not b or [int(b.group(1)), int(b.group(2))] != [axis["min"], axis["max"]]:
        out.append(f"the page's reader doesn't limit the axis rest to the space's band [{axis['min']},{axis['max']}]")
    if f'getElementById("{SCHEDULE_ID}")' not in reader:
        out.append("the page's reader doesn't read the schedule by its id")
    return out


def _css_problems(sheets, defaults):
    """What in the page's CSS, read as a browser reads it (each sheet on its own, comments dropped,
    escapes read), could keep a drifting colour, or the axis, from reaching its uses as the reader
    sets it: each must be declared exactly once, in the first :root block."""
    out = []
    plain = read_styles(sheets)
    first = _first_root(plain) or ""
    for k in list(defaults) + ["--t", "--temp"]:
        name = re.escape(k)
        n = len(re.findall(rf"(?<![\w-]){name}\s*:", plain))
        if n != 1:
            out.append(f"{k} is declared {n} times in the page's CSS, read as a browser reads it (comments dropped, "
                       f"escapes read); only the first :root block may declare it")
        elif not re.search(rf"(?<![\w-]){name}\s*:", first):
            out.append(f"{k} is declared outside the first :root block, where the reader's value can't reach its uses")
        if re.search(rf"(?<![\w-]){name}\s*:[^;}}]*!\s*important", plain, re.I):
            out.append(f"{k} is declared !important, which the reader's inline value can't override")
        if re.search(rf"@property\s+{name}(?![\w-])", plain, re.I):
            out.append(f"{k} is registered with @property, which can change how its value reaches its uses")
    return out


def page_axis_default(page, finder=None):
    """Where the page's axis rests without an entry: 100 times the --t its first :root block sets,
    or None if it sets none."""
    block = _first_root(page_css(page, finder))
    t = re.search(r"(?<![\w-])--t\s*:\s*([\d.]+)\s*;", block) if block is not None else None
    if not t:
        return None
    v = float(t.group(1)) * 100
    return int(round(v)) if abs(v - round(v)) < 1e-9 else v


RGB_FUNCTION = re.compile(r"rgba?\(([^)]*)\)", re.I)
CSS_NUMBER = re.compile(r"[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?(%?)", re.I)


def _rgb_values(text):
    """The first three channels, 0 to 255, of each rgb() or rgba() in text, with CSS numbers in any
    notation (decimals, leading zeros, exponents, percentages)."""
    found = []
    for m in RGB_FUNCTION.finditer(text):
        nums = [CSS_NUMBER.fullmatch(t) for t in re.split(r"[\s,/]+", m.group(1).strip()) if t]
        if len(nums) >= 3 and all(nums[:3]):
            found.append(tuple(float(x.group(0).rstrip("%")) * (2.55 if x.group(1) else 1) for x in nums[:3]))
    return found


def _copies_problems(outside, defaults, css=""):
    """A drifting colour's default written anywhere outside its :root definition: in the page's raw
    text (scripts and markup included) and in its CSS as read (escapes read, comments dropped)."""
    out = []
    low, css_low = outside.lower(), css.lower()
    rgbs = _rgb_values(low) + _rgb_values(css_low)
    for k, v in defaults.items():
        n = low.count(v)
        if n != 1:
            out.append(f"{k}'s default {v} appears {n} times outside the schedule; only its :root definition may set it")
        elif css and css_low.count(v) != 1:
            out.append(f"{k}'s default {v} appears {css_low.count(v)} times in the page's CSS as read (escapes read); "
                       f"only its :root definition may set it")
        r, g, b = (int(v[i:i + 2], 16) for i in (1, 3, 5))
        if any(all(abs(x - y) < 0.5 for x, y in zip(c, (r, g, b))) for c in rgbs):
            out.append(f"{k}'s default {v} is written as rgb() outside its :root definition")
        d = len(re.findall(rf"(?<![\w-]){re.escape(k)}\s*:", outside))
        if d != 1:
            out.append(f"{k} is declared {d} times outside the schedule; only the first :root block may declare it")
    return out


def problems(page, space):
    out = []
    hues = space["hues"]
    rules = space["hue_rules"]
    axis = space["axis_rest"]
    defaults = {k: v["default"] for k, v in hues.items()}
    default_palette = {"axis_rest": axis["default"], "colours": dict(defaults)}

    # The space matches the page.
    root = root_defaults(page)
    for k, v in defaults.items():
        if root.get(k) != v:
            out.append(f"the space's default for {k} ({v}) isn't the page's :root value ({root.get(k)})")
    found, span, reader = read_page(page)
    out += found
    if reader is not None:
        out += _reader_problems(reader, hues, axis)
    if span is None:
        return out
    parsed = parse(page)
    sats = saturations(page, parsed)
    if sats is None:
        out.append("the page's filter and slider can't be read as a browser applies them, so the colours can't be judged as drawn: "
                   "its CSS needs exactly two filter declarations, the .sat rule saturate(calc(A + var(--t)*B)) and the timeline bar's "
                   "saturate(min(1, calc(A + var(--t)*B))), and the page one #axisSlider range input with whole-number min, max and step")
        sats = [1.0]
    start, text_start, text_end, end = span
    out += _copies_problems(page[:start] + page[end:], defaults, read_styles(parsed.styles))
    out += _css_problems(parsed.styles, defaults)
    out += _sheet_problems(parsed.styles)
    for rec in parsed.foreign_styles:
        out.append("the page has a <style> inside <svg> or <math>, whose text a browser reads as markup (character "
                   "references and all), not as the check reads it")
    grains = [tag for i, tag in parsed.id_tags if i == "gr"]
    if grains != ["filter"]:
        out.append(f"the page needs exactly one element with the id gr, the grain's <filter>; it has {grains}, "
                   "and url(#gr) draws through the first")
    # The grain as parsed: one element <div class="grain">, not in a <template> or <noscript>, and the
    # page's text from its start tag on is exactly GRAIN.
    g = parsed.grains
    if len(g) != 1 or g[0]["hidden"] or not page.startswith(GRAIN, _offset(page, g[0]["pos"])):
        out.append("the grain isn't written exactly as the check models it (check_palette.GRAIN), as the one "
                   '<div class="grain">; a change to it is for review, with that copy changed in the same pull request')
    for m in SVG_COPIES.finditer(page):
        out.append(f"the page holds <{m.group(1)}>, which draws content the checks can't read where it is drawn")
        break
    if parsed.image_inputs:
        out.append("the page holds an <input type=image>, which draws a picture the checks can't read")
    for m in SVG_ANIMATIONS.finditer(page):
        out.append(f"the page holds <{m.group(1)}>, an SVG animation, which the checks can't see run")
        break
    for tag, x, value in parsed.legacy_attrs:
        out.append(f"<{tag}> has {x}={value!r}, a legacy colour attribute, which the checks don't read")
    plain = read_styles(parsed.styles)
    if re.search(r"@property(?![\w-])", plain, re.I):
        out.append("the page's CSS registers a property with @property, whose initial value the checks don't read as a colour")
    if re.search(r"(?<![\w-])attr\(", plain, re.I):
        out.append("the page's CSS uses attr(), whose value the checks can't read as a colour")
    if parsed.filter_attrs.count(("rect", "url(#gr)")) > 1:
        out.append("more than one element draws through the grain's filter; only the grain's rect may")
    for tag, value in parsed.filter_attrs:
        if (tag, value) != ("rect", "url(#gr)"):
            out.append(f"the page sets a filter attribute on <{tag}> ({value}), which draws colours in a way the check doesn't model; "
                       f"only the grain's rect may carry one")
    rest = page_axis_default(page, parsed)
    fallbacks = re.findall(r'getAttribute\("data-axis-rest"\)\|\|(\d+)\)', page)
    fallback = re.match(r"(\d+)", fallbacks[0]) if len(fallbacks) == 1 else None
    if rest != axis["default"] or not fallback or int(fallback.group(1)) != axis["default"]:
        out.append(f"the space's axis_rest default ({axis['default']}) isn't where the page rests without an entry "
                   f"(its :root --t, {rest}, and the axis script's fallback, {fallback.group(1) if fallback else None})")

    try:
        schedule = json_strict(page[text_start:text_end])
    except ValueError as e:
        out.append(f"the palette schedule isn't JSON: {e}")
        return out
    if not isinstance(schedule, dict) or set(schedule) != {"space", "entries"} or not isinstance(schedule["entries"], list):
        out.append('the palette schedule must be an object with exactly "space" and "entries" (a list)')
        return out
    if schedule["space"] != "palette/space.json":
        out.append(f"the schedule names the space {schedule['space']!r}, not palette/space.json")

    by_date = {}
    last = None
    for i, e in enumerate(schedule["entries"]):
        where = f"entry {i + 1}"
        if not isinstance(e, dict) or set(e) != ENTRY_KEYS:
            out.append(f"{where}: needs exactly the keys {sorted(ENTRY_KEYS)}")
            continue
        d = e["date"]
        try:
            day = datetime.date.fromisoformat(d) if isinstance(d, str) and DATE.fullmatch(d) else None
        except ValueError:
            day = None
        if day is None:
            out.append(f"{where}: {d!r} isn't a date written YYYY-MM-DD")
            continue
        where = f"{d}"
        if last is not None and day <= last:
            out.append(f"{where}: the dates must rise strictly")
        last = day
        if e["chosen_by"] not in ("default", "glion"):
            out.append(f"{where}: chosen_by must be \"default\" or \"glion\", not {e['chosen_by']!r}")
        a = e["axis_rest"]
        if not (isinstance(a, int) and not isinstance(a, bool) and axis["min"] <= a <= axis["max"]):
            out.append(f"{where}: axis_rest {a!r} isn't a whole number from {axis['min']} to {axis['max']}")
            continue
        c = e["colours"]
        if not isinstance(c, dict) or set(c) != set(hues):
            out.append(f"{where}: colours must name exactly {sorted(hues)}")
            continue
        bad = False
        for k, v in c.items():
            if not (isinstance(v, str) and HEX.fullmatch(v)):
                out.append(f"{where}: {k} {v!r} isn't a colour written #rrggbb in lower case")
                bad = True
                continue
            y0, y = luminance(defaults[k]), luminance(v)
            if abs(y - y0) > rules["luminance_tolerance"] * y0:
                out.append(f"{where}: {k} {v} changes luminance by {100 * (y - y0) / y0:+.2f}%, past the tolerance")
            _L0, C0, H0 = oklch(defaults[k])
            _L1, C1, H1 = oklch(v)
            if hue_gap(H1, H0) > rules["max_offset_deg"]:
                out.append(f"{where}: {k} {v} turns {hue_gap(H1, H0):.1f}° from its default, past max_offset_deg")
            if abs(C1 - C0) > rules["max_chroma_change"]:
                out.append(f"{where}: {k} {v} changes chroma by {C1 - C0:+.3f}, past max_chroma_change")
            gained = new_red_or_blue(v, defaults[k], sats) if v != defaults[k] else None
            if gained:
                sat, now, was = gained
                out.append(f"{where}: {k} {v} reads as {now} where the axis's filter draws it at saturate({sat:.2f}), "
                           f"and its default's hue there reads as {was or 'neither red nor blue'}")
        if bad:
            continue
        if e["chosen_by"] == "default" and (a != axis["default"] or c != defaults):
            out.append(f"{where}: an entry chosen by default must be the default palette")
        by_date[day] = {"axis_rest": a, "colours": c, "chosen_by": e["chosen_by"]}

    # Steps, into each entry and out of the last, from the day before (the default on a day with no entry).
    one = datetime.timedelta(days=1)
    days = sorted(by_date)
    for day in sorted(set(days) | {d + one for d in days}):
        today = by_date.get(day, default_palette)
        before = by_date.get(day - one, default_palette)
        if abs(today["axis_rest"] - before["axis_rest"]) > axis["max_step"]:
            out.append(f"{day}: the axis moves {today['axis_rest'] - before['axis_rest']:+d} from the day before, past max_step")
        for k in hues:
            _La, Ca, Ha = oklch(today["colours"][k])
            _Lb, Cb, Hb = oklch(before["colours"][k])
            if hue_gap(Ha, Hb) > rules["max_step_deg"] + 1e-9:
                out.append(f"{day}: {k} turns {hue_gap(Ha, Hb):.1f}° from the day before, past max_step_deg")
            if abs(Ca - Cb) > rules["max_chroma_step"] + 1e-9:
                out.append(f"{day}: {k}'s chroma moves {Ca - Cb:+.3f} from the day before, past max_chroma_step")

    # Pairs that keep apart, on every day with an entry and on the default palette itself.
    for pair in space.get("keep_apart", []):
        a, b, least = pair["a"], pair["b"], pair["min_deg"]
        if not all(n in hues or n in root for n in (a, b)):
            out.append(f"keep_apart names {a} and {b}, which aren't both drifting colours or :root colours")
            continue
        for day in [None] + days:
            colours = by_date[day]["colours"] if day else defaults
            ha, hb = (oklch(colours[n] if n in hues else root[n])[2] for n in (a, b))
            if hue_gap(ha, hb) < least:
                out.append(f"{day or 'the default palette'}: {a} and {b} are {hue_gap(ha, hb):.1f}° apart in hue, closer than {least}°")

    # No recent repeats among Glion's choices, a day with no entry counting as the default palette.
    window = space["repeats"]["window_days"]
    for day in days:
        e = by_date[day]
        if e["chosen_by"] != "glion":
            continue
        for back in range(1, window + 1):
            other = day - datetime.timedelta(days=back)
            o = by_date.get(other, default_palette)
            if (o["axis_rest"], o["colours"]) == (e["axis_rest"], e["colours"]):
                shown = "" if other in by_date else " (the default, shown on a day with no entry)"
                out.append(f"{day}: repeats the palette of {other}{shown}, within {window} days")
    return out


def default_shown(space, page=None):
    """The palette a page shows on a day without an entry: its own :root colours and axis rest
    when a page is given (falling back to the space's for any it doesn't set), else the space's."""
    colours = {k: v["default"] for k, v in space["hues"].items()}
    axis = space["axis_rest"]["default"]
    if page is not None:
        root = root_defaults(page)
        colours = {k: root.get(k, v) for k, v in colours.items()}
        a = page_axis_default(page)
        axis = a if a is not None else axis
    return {"axis_rest": axis, "colours": colours, "chosen_by": "default"}


def _shown(entry_or_none, default):
    """What visitors see on a day: its entry without the date, or the page's default palette."""
    if entry_or_none is None:
        return copy.deepcopy(default)
    return {k: v for k, v in entry_or_none.items() if k != "date"}


def seen_problems(old_entries, new_entries, today, space, old_page=None, new_page=None):
    """What a new schedule would change of what visitors have already seen: on every UTC date up
    to and including today, the palette shown (its entry, or the page's default without one) must
    stay, with who chose it. Each side's default is its own page's (old_page, new_page), or the
    space's, and a change to the default is refused outright. Today is always compared."""
    old = {e.get("date"): e for e in old_entries if isinstance(e, dict)}
    new = {e.get("date"): e for e in new_entries if isinstance(e, dict)}
    old_default, new_default = default_shown(space, old_page), default_shown(space, new_page)
    t = today.isoformat()
    out = []
    if old_default != new_default:
        out.append("the default palette would change, and with it what every past day without an entry showed; "
                   "changing the default needs a change to this rule")
    for d in sorted({k for k in set(old) | set(new) if isinstance(k, str) and k <= t} | {t}):
        if _shown(old.get(d), old_default) != _shown(new.get(d), new_default):
            what = ("changed" if d in old and d in new else "dropped" if d in old else "added" if d in new
                    else "changed by a change to the default palette, with no entry on either page")
            when = "today's entry" if d == t else f"the entry for {d}"
            if d not in old and d not in new:
                when = "today's palette"
            out.append(f"{when} would be {what}, changing a palette visitors have seen ({d} UTC)")
    return out


def schedule_entries(page):
    """The schedule's entries, [] for a page without one, or None when it can't be read."""
    found, span, _reader = read_page(page)
    if span is None:
        return [] if found and found[0].startswith("the page has 0 elements") else None
    try:
        entries = json_strict(page[span[1]:span[2]])["entries"]
    except (ValueError, KeyError, TypeError):
        return None
    return entries if isinstance(entries, list) else None


def base_problems(page, base_page, today, space):
    """What visitors have seen stays: the page's schedule against the base branch's."""
    old, new = schedule_entries(base_page), schedule_entries(page)
    if old is None:
        return ["the base page's palette schedule can't be read, so what visitors have seen can't be checked"]
    if new is None:
        return []  # problems() already says why
    return seen_problems(old, new, today, space, old_page=base_page, new_page=page)


def main(argv):
    args, base, today = [], None, datetime.datetime.now(datetime.timezone.utc).date()
    rest = list(argv[1:])
    while rest:
        a = rest.pop(0)
        if a == "--base" and rest:
            base = Path(rest.pop(0))
        elif a == "--today" and rest:
            today = datetime.date.fromisoformat(rest.pop(0))
        else:
            args.append(a)
    page = Path(args[0]) if len(args) > 0 else PAGE
    space_path = Path(args[1]) if len(args) > 1 else SPACE
    space = json.loads(space_path.read_text(encoding="utf-8"))
    text = page.read_text(encoding="utf-8")
    found = problems(text, space)
    if base is not None:
        found += base_problems(text, base.read_text(encoding="utf-8"), today, space)
    for p in found:
        print(p)
    against = f", and against {base.name} as of {today} UTC" if base is not None else ""
    print(f"checked the palette schedule in {page.name} against {space_path.name}{against}: {len(found)} problem(s)")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
