r"""Check the page's palette schedule against the palette space.

The page may show a different palette each UTC day (palette/README.md). The
schedule is inline in index.html, in one
`<script type="application/json" id="palette-schedule">` in the head, because
the page's policy allows no requests. The space of allowed palettes is
palette/space.json. This check makes sure every scheduled palette lies inside
that space, so that the page stays readable and keeps the founder's palette
rules on every day. What it checks:

- **The schedule is there, once, in the head.** The page is read with an HTML
  parser, as check_page.py reads it. Exactly one element has the id
  palette-schedule, in any tag or attribute order, since the page's reader
  takes the first element with that id. It is a
  `<script type="application/json">` in the head, and its text holds neither
  "<!--" nor "<script", so that a browser and the parser agree on where it
  ends. Its text is a JSON object with exactly "space" (the path of the space
  file) and "entries" (a list).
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
  - it reads as red, as blue or as neither exactly as its default does,
    under the rendered colour check's bands (tools/check_colours.cjs, hue()),
    at both of the chroma floors that check uses. So a palette never puts
    red beside blue where the default palette doesn't.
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
- **No recent repeats.** No palette chosen by Glion repeats one shown in the
  window_days before it.
- **The space matches the page.** Each drifting colour's default is the
  value the page's first :root block sets. Outside the schedule, the page
  declares each drifting colour only there (so no later rule, dark mode
  included, gives it another value), and writes its value only there: not
  as hex in any case, nor as rgb() or rgba(). So a palette reaches every use
  of the colour. The page's reader reads the schedule by its id, sets
  exactly the space's drifting colours (`var drifting=[...]`) and accepts
  an axis rest only within the space's band (`band=[min,max]`).

What it can't see: how the palette looks. The rendered colour check
(tools/check_colours.cjs) reads the page as a browser draws it; this check
reads numbers. Luminance is checked on each colour as written: the page draws
these colours under the axis's saturate() filter and some opacities, which
change their rendered luminance by a few percent near the midpoint and by up
to about a tenth at the axis's ends (palette/README.md). None of them is a
text colour. Other ways of writing a colour (hsl(), a named colour, a colour
a script builds) are left to review.

    python3 tools/check_palette.py [page] [space]   # exit 1 and list each problem

tools/test_check_palette.py runs it on the page and on schedules broken on
purpose, one rule at a time.
"""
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
CHROMA_FLOORS = (0.04, 0.08)  # the rendered colour check's, for text and for painted colour


# Colour: sRGB hex to WCAG relative luminance and to OKLCH (Björn Ottosson's OKLab).
def _channels(h):
    return [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]


def _linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def luminance(h):
    r, g, b = (_linear(c) for c in _channels(h))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def oklch(h):
    r, g, b = (_linear(c) for c in _channels(h))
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


def hue_class(h, min_chroma):
    """Red, blue or neither, as the rendered colour check's hue() reads a colour."""
    _L, C, H = oklch(h)
    if C < min_chroma:
        return None
    if H >= 345 or H < 40:
        return "red"
    if 220 <= H < 280:
        return "blue"
    return None


def root_defaults(page):
    """The values the page's first :root block sets for each custom property."""
    m = re.search(r":root\{(.*?)\}", page, re.S)
    if not m:
        return {}
    return {k: v.lower() for k, v in re.findall(r"(--[a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\b", m.group(1))}


class _Finder(check_page.Reader):
    """check_page's reading of the page, which knows where the head ends, with
    every element whose id is the schedule's recorded as its start tag is read."""

    def __init__(self):
        super().__init__()
        self.found = []

    def handle_starttag(self, tag, attrs):
        super().handle_starttag(tag, attrs)
        a = {}
        for k, v in attrs:  # A browser keeps an attribute's first value.
            a.setdefault(k.lower(), v or "")
        if a.get("id") == SCHEDULE_ID:
            self.found.append({"tag": tag, "attrs": a, "pos": self.getpos(),
                               "start_tag": self.get_starttag_text(), "in_head": self.head_open})


def locate(page):
    """(problems, span). span is (start of the element, start of its text, end of its
    text, end of the element), or None when there is no one schedule to read."""
    f = _Finder()
    f.feed(page)
    f.close()
    if len(f.found) != 1:
        return [f"the page has {len(f.found)} elements with the id {SCHEDULE_ID}; it needs exactly one, the palette schedule"], None
    e = f.found[0]
    if e["tag"] != "script" or e["attrs"].get("type") != "application/json":
        return ['the palette schedule must be a <script type="application/json">'], None
    out = [] if e["in_head"] else ["the palette schedule isn't in the page's head"]
    line_starts = [0] + [i + 1 for i, c in enumerate(page) if c == "\n"]
    start = line_starts[e["pos"][0] - 1] + e["pos"][1]
    text_start = start + len(e["start_tag"])
    text_end = page.lower().find("</script", text_start)
    if page[start:text_start] != e["start_tag"] or text_end < 0:
        return out + ["the palette schedule couldn't be found where the parser read it"], None
    end = page.find(">", text_end) + 1
    if re.search(r"<!--|<script", page[text_start:text_end], re.I):
        out.append('the palette schedule\'s text holds "<!--" or "<script", so a browser might end it elsewhere')
    return out, (start, text_start, text_end, end)


def _reader_problems(page, hues, axis):
    out = []
    reader = re.search(r"var drifting=\[([^\]]*)\]", page)
    names = re.findall(r'"(--[a-z]+)"', reader.group(1)) if reader else []
    if sorted(names) != sorted(hues):
        out.append(f"the page's reader sets {sorted(names)}, not the space's drifting colours {sorted(hues)}")
    band = re.search(r"\bband=\[(\d+),(\d+)\]", page)
    if not band or [int(band.group(1)), int(band.group(2))] != [axis["min"], axis["max"]]:
        out.append(f"the page's reader doesn't limit the axis rest to the space's band [{axis['min']},{axis['max']}]")
    if f'getElementById("{SCHEDULE_ID}")' not in page:
        out.append("the page's reader doesn't read the schedule by its id")
    return out


def _copies_problems(outside, defaults):
    out = []
    low = outside.lower()
    for k, v in defaults.items():
        n = low.count(v)
        if n != 1:
            out.append(f"{k}'s default {v} appears {n} times outside the schedule; only its :root definition may set it")
        r, g, b = (int(v[i:i + 2], 16) for i in (1, 3, 5))
        if re.search(rf"rgba?\(\s*{r}[\s,]+{g}[\s,]+{b}\b", low):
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
    out += _reader_problems(page, hues, axis)
    found, span = locate(page)
    out += found
    if span is None:
        return out
    start, text_start, text_end, end = span
    out += _copies_problems(page[:start] + page[end:], defaults)

    try:
        schedule = json.loads(page[text_start:text_end])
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
            for floor in CHROMA_FLOORS:
                was, now = hue_class(defaults[k], floor), hue_class(v, floor)
                if was != now:
                    out.append(f"{where}: {k} {v} reads as {now or 'neither red nor blue'} at chroma {floor}, "
                               f"where its default reads as {was or 'neither red nor blue'}")
                    break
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

    # No recent repeats among Glion's choices.
    window = datetime.timedelta(days=space["repeats"]["window_days"])
    for day in days:
        e = by_date[day]
        if e["chosen_by"] != "glion":
            continue
        for other in days:
            if day - window <= other < day and (by_date[other]["axis_rest"], by_date[other]["colours"]) == (e["axis_rest"], e["colours"]):
                out.append(f"{day}: repeats the palette of {other}, within {window.days} days")
    return out


def main(argv):
    page = Path(argv[1]) if len(argv) > 1 else PAGE
    space_path = Path(argv[2]) if len(argv) > 2 else SPACE
    space = json.loads(space_path.read_text(encoding="utf-8"))
    found = problems(page.read_text(encoding="utf-8"), space)
    for p in found:
        print(p)
    print(f"checked the palette schedule in {page.name} against {space_path.name}: {len(found)} problem(s)")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
