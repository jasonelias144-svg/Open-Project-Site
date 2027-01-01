r"""Check the page's palette schedule against the palette space.

The page may show a different palette each UTC day (palette/README.md). The
schedule is inline in index.html, in one
`<script type="application/json" id="palette-schedule">` in the head, because
the page's policy allows no requests. The space of allowed palettes is
palette/space.json. This check makes sure every scheduled palette lies inside
that space, so that the page stays readable and keeps the founder's palette
rules on every day. What it checks:

- **The schedule is there, once, in the head,** and is a JSON object with
  "space" (the path of the space file) and "entries" (a list).
- **Each entry** has exactly "date", "axis_rest", "colours" and "chosen_by":
  - "date" is a real date, written YYYY-MM-DD, and the dates rise strictly;
  - "chosen_by" is "default" or "glion";
  - "axis_rest" is a whole number between the space's min and max;
  - "colours" names exactly the space's drifting colours, each as #rrggbb in
    lower case.
- **Each colour stays in its place:**
  - its WCAG relative luminance is within the space's tolerance of its
    default's. Contrast ratios depend only on luminance, so every text and
    ground pair on the page keeps its contrast;
  - its OKLCH hue is within max_offset_deg of its default's, so warm stays
    warm and cool stays cool;
  - its OKLCH chroma is within max_chroma_change of its default's.
- **Small steps.** From one day to the next, the axis moves by at most its
  max_step, and each hue by at most max_step_deg. A day with no entry shows
  the default palette, so the step into and out of such a day is measured
  from the default.
- **Defaults are defaults.** An entry chosen by "default" is exactly the
  default palette.
- **No recent repeats.** No palette chosen by Glion repeats one shown in the
  window_days before it.
- **The space matches the page.** Each drifting colour's default is the
  value the page's :root sets, and it appears in the page only there (and in
  the schedule), so a palette reaches every use of the colour. The page's
  reader (`var drifting=[...]`) sets exactly the space's drifting colours.

What it can't see: how the palette looks. The rendered colour check
(tools/check_colours.cjs) reads the page as a browser draws it; this check
reads numbers.

    python3 tools/check_palette.py [page] [space]   # exit 1 and list each problem

tools/test_check_palette.py runs it on the page and on schedules broken on
purpose.
"""
import datetime
import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "index.html"
SPACE = ROOT / "palette" / "space.json"

SCHEDULE_TAG = re.compile(r'<script type="application/json" id="palette-schedule">(.*?)</script>', re.S)
HEX = re.compile(r"^#[0-9a-f]{6}$")
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
ENTRY_KEYS = {"date", "axis_rest", "colours", "chosen_by"}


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


def root_defaults(page):
    """The values the page's first :root block sets for each custom property."""
    m = re.search(r":root\{(.*?)\}", page, re.S)
    if not m:
        return {}
    return {k: v.lower() for k, v in re.findall(r"(--[a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\b", m.group(1))}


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
    reader = re.search(r'var drifting=\[([^\]]*)\]', page)
    names = re.findall(r'"(--[a-z]+)"', reader.group(1)) if reader else []
    if sorted(names) != sorted(hues):
        out.append(f"the page's reader sets {sorted(names)}, not the space's drifting colours {sorted(hues)}")
    found = SCHEDULE_TAG.findall(page)
    head_end = page.find("</head>")
    if len(found) != 1:
        out.append(f"the page has {len(found)} palette schedules; it needs exactly one")
        return out
    m = SCHEDULE_TAG.search(page)
    if head_end < 0 or m.start() > head_end:
        out.append("the palette schedule isn't in the page's head")
    outside = page[:m.start()] + page[m.end():]
    for k, v in defaults.items():
        n = outside.lower().count(v)
        if n != 1:
            out.append(f"{k}'s default {v} appears {n} times outside the schedule; only its :root definition may set it")

    try:
        schedule = json.loads(found[0])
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
            day = datetime.date.fromisoformat(d) if isinstance(d, str) and DATE.match(d) else None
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
            if not (isinstance(v, str) and HEX.match(v)):
                out.append(f"{where}: {k} {v!r} isn't a colour written #rrggbb in lower case")
                bad = True
                continue
            y0, y = luminance(defaults[k]), luminance(v)
            if abs(y - y0) > rules["luminance_tolerance"] * y0:
                out.append(f"{where}: {k} {v} changes luminance by {100 * (y - y0) / y0:+.2f}%, past the tolerance")
            L0, C0, H0 = oklch(defaults[k])
            L1, C1, H1 = oklch(v)
            if hue_gap(H1, H0) > rules["max_offset_deg"]:
                out.append(f"{where}: {k} {v} turns {hue_gap(H1, H0):.1f}° from its default, past max_offset_deg")
            if abs(C1 - C0) > rules["max_chroma_change"]:
                out.append(f"{where}: {k} {v} changes chroma by {C1 - C0:+.3f}, past max_chroma_change")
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
            gap = hue_gap(oklch(today["colours"][k])[2], oklch(before["colours"][k])[2])
            if gap > rules["max_step_deg"] + 1e-9:
                out.append(f"{day}: {k} turns {gap:.1f}° from the day before, past max_step_deg")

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
    n = len(SCHEDULE_TAG.findall(page.read_text(encoding="utf-8")))
    print(f"checked the palette schedule in {page.name} against {space_path.name}: {len(found)} problem(s)")
    return 1 if found or n != 1 else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
