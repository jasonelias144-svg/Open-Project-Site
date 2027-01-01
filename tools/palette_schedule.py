r"""Write the page's palette schedule (palette/README.md).

    python3 tools/palette_schedule.py default START DAYS   # DAYS entries of the default palette from START (YYYY-MM-DD)
    python3 tools/palette_schedule.py set FILE              # the entries in FILE (a JSON list), as they are

It rewrites only the inside of the page's
`<script type="application/json" id="palette-schedule">`, one entry per line,
and then runs tools/check_palette.py on the result. A schedule that fails the
check is not written. Any schedule still reaches the site only through a
reviewed pull request.
"""
import datetime
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_palette  # noqa: E402

ROOT = check_palette.ROOT


def _from_oklch(L, C, H):
    """OKLCH to linear-light sRGB channels, or None outside the sRGB gamut."""
    a, b = C * math.cos(math.radians(H)), C * math.sin(math.radians(H))
    l, m, s = (L + 0.3963377774 * a + 0.2158037573 * b, L - 0.1055613458 * a - 0.0638541728 * b,
               L - 0.0894841775 * a - 1.2914855480 * b)
    l, m, s = l ** 3, m ** 3, s ** 3
    rgb = (4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
           -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s)
    return rgb if all(-1e-9 <= c <= 1 + 1e-9 for c in rgb) else None


def _hex(linear):
    g = [12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055 for c in linear]
    return "#" + "".join(f"{min(255, max(0, round(c * 255))):02x}" for c in g)


def turn(hexv, degrees, less_chroma=0.0):
    """The colour turned by `degrees` in OKLCH hue, with its chroma lowered by `less_chroma`,
    at the same WCAG luminance as far as eight-bit channels allow. Lightness is found by
    bisection; where the sRGB gamut ends first, chroma is lowered a little more. The eight-bit
    colour is then chosen from its neighbours to keep the luminance closest."""
    L0, C0, H0 = check_palette.oklch(hexv)
    y0 = check_palette.luminance(hexv)
    H, C = (H0 + degrees) % 360, C0 - less_chroma
    while C > 0:
        lo, hi = 0.0, 1.0
        for _ in range(60):
            mid = (lo + hi) / 2
            rgb = _from_oklch(mid, C, H)
            y = None if rgb is None else 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
            if y is None:
                break
            lo, hi = (mid, hi) if y < y0 else (lo, mid)
        rgb = _from_oklch(hi, C, H)
        if rgb is not None and abs(0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2] - y0) < 1e-4 * max(y0, 1e-3) + 1e-6:
            break
        C -= 0.002
    base = [int(_hex(rgb)[i:i + 2], 16) for i in (1, 3, 5)]
    best = None
    for dr in (-2, -1, 0, 1, 2):
        for dg in (-1, 0, 1):
            for db in (-2, -1, 0, 1, 2):
                ch = [min(255, max(0, v + d)) for v, d in zip(base, (dr, dg, db))]
                x = "#" + "".join(f"{v:02x}" for v in ch)
                err = abs(check_palette.luminance(x) - y0) / y0 + 0.002 * check_palette.hue_gap(check_palette.oklch(x)[2], H)
                if best is None or err < best[0]:
                    best = (err, x)
    return best[1]


def render(entries):
    lines = ",\n".join(json.dumps(e, separators=(", ", ": "), sort_keys=False) for e in entries)
    return '\n{"space": "palette/space.json", "entries": [\n' + lines + ("\n" if entries else "") + "]}\n"


def write(entries, page_path=check_palette.PAGE, space_path=check_palette.SPACE):
    page = page_path.read_text(encoding="utf-8")
    m = check_palette.SCHEDULE_TAG.search(page)
    if not m:
        raise SystemExit("the page has no palette schedule to rewrite")
    new = page[:m.start(1)] + render(entries) + page[m.end(1):]
    space = json.loads(space_path.read_text(encoding="utf-8"))
    found = check_palette.problems(new, space)
    if found:
        raise SystemExit("not written; the schedule fails the check:\n" + "\n".join(found))
    page_path.write_text(new, encoding="utf-8")
    return len(entries)


def default_entries(start, days, space):
    d0 = datetime.date.fromisoformat(start)
    colours = {k: v["default"] for k, v in space["hues"].items()}
    return [{"date": (d0 + datetime.timedelta(days=i)).isoformat(), "axis_rest": space["axis_rest"]["default"],
             "colours": dict(colours), "chosen_by": "default"} for i in range(days)]


def main(argv):
    space = json.loads(check_palette.SPACE.read_text(encoding="utf-8"))
    if len(argv) == 4 and argv[1] == "default":
        n = write(default_entries(argv[2], int(argv[3]), space))
    elif len(argv) == 3 and argv[1] == "set":
        n = write(json.loads(Path(argv[2]).read_text(encoding="utf-8")))
    else:
        print(__doc__)
        return 2
    print(f"wrote {n} entries")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
