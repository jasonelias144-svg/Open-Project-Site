r"""Write the page's palette schedule (palette/README.md).

    python3 tools/palette_schedule.py default START DAYS   # the default palette on DAYS days from START (YYYY-MM-DD)
    python3 tools/palette_schedule.py set FILE              # the whole schedule: the entries in FILE (a JSON list)

`default` adds to the schedule: it writes the default palette on each of the
DAYS days from START (DAYS at least 1), replacing any entry on those days, and
keeps every other entry. `set`
replaces the whole schedule with the entries in FILE, as they are.

Either way it rewrites only the text of the page's
`<script type="application/json" id="palette-schedule">`, one entry per line,
and writes nothing unless the result passes tools/check_palette.py. It also
refuses to rewrite what visitors have already seen: on every UTC date up to
and including today, the palette shown and who chose it (the day's entry, or
the default without one) must stay as the page had it, and the default palette
itself may not change (check_palette.seen_problems). The
same rule runs in CI: on a pull request against main's page, the live one,
and on a push to main against the page before it. Any schedule still
reaches the site only through a reviewed pull request.
"""
import datetime
import functools
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_palette  # noqa: E402

ROOT = check_palette.ROOT


def _from_oklch(L, C, H, clip=True):
    """OKLCH to linear-light sRGB channels; with clip, None outside the sRGB gamut."""
    a, b = C * math.cos(math.radians(H)), C * math.sin(math.radians(H))
    l, m, s = (L + 0.3963377774 * a + 0.2158037573 * b, L - 0.1055613458 * a - 0.0638541728 * b,
               L - 0.0894841775 * a - 1.2914855480 * b)
    l, m, s = l ** 3, m ** 3, s ** 3
    rgb = (4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
           -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s)
    return rgb if not clip or all(-1e-9 <= c <= 1 + 1e-9 for c in rgb) else None


def _y(rgb):
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]


def _hex(linear):
    g = [12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055 for c in linear]
    return "#" + "".join(f"{min(255, max(0, round(c * 255))):02x}" for c in g)


# How far turn() lets an eight-bit colour stray from the luminance and chroma it aims at, to land
# nearer the hue it aims at: well inside the space's luminance tolerance and chroma bounds.
LUMINANCE_SLACK = 0.006
CHROMA_SLACK = 0.004


@functools.lru_cache(maxsize=None)
def turn(hexv, degrees, less_chroma=0.0):
    """The colour turned by `degrees` in OKLCH hue, with its chroma lowered by `less_chroma`,
    at the same WCAG luminance as far as eight-bit channels allow. The lightness with that
    luminance is found by bisection, without regard to the gamut; only if that colour lies
    outside sRGB is the chroma lowered, a little at a time, and the search made again. The
    eight-bit colour is then the neighbour (up to three steps in each channel) nearest the hue
    aimed at, among those within LUMINANCE_SLACK of the luminance and CHROMA_SLACK of the chroma;
    if none is, the one whose luminance is closest, weighing hue at 0.002 per degree."""
    _L0, C0, H0 = check_palette.oklch(hexv)
    y0 = check_palette.luminance(hexv)
    H, C = (H0 + degrees) % 360, C0 - less_chroma
    if C <= 0:
        raise ValueError(f"less_chroma {less_chroma} leaves no chroma in {hexv}")
    rgb = None
    while C > 0:
        lo, hi = 0.0, 1.0
        for _ in range(60):
            mid = (lo + hi) / 2
            lo, hi = (mid, hi) if _y(_from_oklch(mid, C, H, clip=False)) < y0 else (lo, mid)
        rgb = _from_oklch(hi, C, H)
        if rgb is not None and abs(_y(rgb) - y0) < 1e-4 * max(y0, 1e-3) + 1e-6:
            break
        rgb = None
        C -= 0.002
    if rgb is None:
        raise ValueError(f"no colour in sRGB at {hexv}'s luminance and hue {H:.1f}°")
    base = [int(_hex(rgb)[i:i + 2], 16) for i in (1, 3, 5)]
    near, best = [], None
    for dr in range(-3, 4):
        for dg in range(-3, 4):
            for db in range(-3, 4):
                ch = [min(255, max(0, v + d)) for v, d in zip(base, (dr, dg, db))]
                x = "#" + "".join(f"{v:02x}" for v in ch)
                dy = abs(check_palette.luminance(x) - y0) / y0
                _L, Cx, Hx = check_palette.oklch(x)
                miss = check_palette.hue_gap(Hx, H)
                if dy <= LUMINANCE_SLACK and abs(Cx - C) <= CHROMA_SLACK:
                    near.append((miss, dy, x))
                err = dy + 0.002 * miss
                if best is None or err < best[0]:
                    best = (err, x)
    return min(near)[2] if near else best[1]


def render(entries):
    lines = ",\n".join(json.dumps(e, separators=(", ", ": "), sort_keys=False) for e in entries)
    return '\n{"space": "palette/space.json", "entries": [\n' + lines + ("\n" if entries else "") + "]}\n"


def _utc_today():
    return datetime.datetime.now(datetime.timezone.utc).date()


def write(entries, page_path=check_palette.PAGE, space_path=check_palette.SPACE, today=None):
    page = page_path.read_text(encoding="utf-8")
    found, span = check_palette.locate(page)
    if span is None:
        raise SystemExit("the page has no palette schedule to rewrite:\n" + "\n".join(found))
    _start, text_start, text_end, _end = span
    try:
        old = check_palette.json_strict(page[text_start:text_end]).get("entries", [])
    except (ValueError, AttributeError):
        old = []
    space = json.loads(space_path.read_text(encoding="utf-8"))
    new = page[:text_start] + render(entries) + page[text_end:]
    seen = check_palette.seen_problems(old if isinstance(old, list) else [], entries, today or _utc_today(), space,
                                       old_page=page, new_page=new)
    if seen:
        raise SystemExit("not written; it would rewrite what visitors have seen:\n" + "\n".join(seen))
    bad = check_palette.problems(new, space)
    if bad:
        raise SystemExit("not written; the schedule fails the check:\n" + "\n".join(bad))
    page_path.write_text(new, encoding="utf-8")
    return len(entries)


def current_entries(page_path=check_palette.PAGE):
    page = page_path.read_text(encoding="utf-8")
    _found, span = check_palette.locate(page)
    if span is None:
        return []
    return check_palette.json_strict(page[span[1]:span[2]])["entries"]


def default_entries(start, days, space):
    if days < 1:
        raise SystemExit(f"DAYS must be at least 1, not {days}")
    d0 = datetime.date.fromisoformat(start)
    colours = {k: v["default"] for k, v in space["hues"].items()}
    return [{"date": (d0 + datetime.timedelta(days=i)).isoformat(), "axis_rest": space["axis_rest"]["default"],
             "colours": dict(colours), "chosen_by": "default"} for i in range(days)]


def with_defaults(existing, start, days, space):
    """The existing entries, with the default palette on each of the DAYS days from START."""
    added = default_entries(start, days, space)
    dates = {e["date"] for e in added}
    return sorted([e for e in existing if e.get("date") not in dates] + added, key=lambda e: e["date"])


def main(argv, page_path=check_palette.PAGE, today=None):
    space = json.loads(check_palette.SPACE.read_text(encoding="utf-8"))
    if len(argv) == 4 and argv[1] == "default":
        n = write(with_defaults(current_entries(page_path), argv[2], int(argv[3]), space), page_path, today=today)
    elif len(argv) == 3 and argv[1] == "set":
        n = write(json.loads(Path(argv[2]).read_text(encoding="utf-8")), page_path, today=today)
    else:
        print(__doc__)
        return 2
    print(f"wrote {n} entries")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
