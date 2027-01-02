"""Tests for tools/check_palette.py and tools/palette_schedule.py: the page's
own schedule passes, and schedules broken on purpose are refused, one rule at
a time, each with a case just inside its bound that passes where that can be
built.

    python3 -B -m unittest discover -s tools
"""
import copy
import datetime
import io
import json
import re
import sys
import tempfile
import types
import unittest
from unittest import mock
from contextlib import redirect_stdout
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_palette  # noqa: E402
import palette_schedule  # noqa: E402

PAGE = check_palette.PAGE.read_text(encoding="utf-8")
SPACE = json.loads(check_palette.SPACE.read_text(encoding="utf-8"))
RULES = SPACE["hue_rules"]
DEFAULTS = {k: v["default"] for k, v in SPACE["hues"].items()}


def span(page=PAGE):
    return check_palette.locate(page)[1]


def element(page=PAGE):
    s = span(page)
    return page[s[0]:s[3]]


def with_text(text, page=PAGE):
    s = span(page)
    return page[:s[1]] + text + page[s[2]:]


def with_entries(entries, page=PAGE):
    return with_text(palette_schedule.render(entries), page)


def default(date, **kw):
    e = {"date": date, "axis_rest": SPACE["axis_rest"]["default"], "colours": dict(DEFAULTS), "chosen_by": "default"}
    e.update(kw)
    return e


def glion(date, **colours):
    e = default(date, chosen_by="glion")
    e["colours"].update({"--" + k: v for k, v in colours.items()})
    return e


def offset(name, hexv):
    """The signed hue turn of hexv from the colour's default, in degrees."""
    d = (check_palette.oklch(hexv)[2] - check_palette.oklch(DEFAULTS[name])[2]) % 360
    return d - 360 if d > 180 else d


def turned(name, lo, hi, prefer=max):
    """A colour turned from its default at its own luminance, whose actual turn lies in [lo, hi]
    degrees; of those, the one whose turn is largest (or, with prefer=min, smallest)."""
    found = []
    for tenths in range(int(lo * 10) - 30, int(hi * 10) + 31):
        x = palette_schedule.turn(DEFAULTS[name], tenths / 10)
        if lo <= offset(name, x) <= hi:
            found.append((offset(name, x), x))
    if not found:
        raise AssertionError(f"no turn of {name} lands in [{lo}, {hi}]")
    return prefer(found)[1]


def walk(name, target):
    """Colours that turn from the default out to about `target` degrees, then back, each
    day's actual turn within 2.9° of the day before's: (out, back)."""
    sign = 1 if target > 0 else -1
    t = abs(target)
    out, back, at = [], [], 0.0
    while at < t - 0.6:
        lo, hi = at + 0.3, min(at + 2.9, t)
        try:
            x = turned(name, *sorted((sign * lo, sign * hi)), prefer=max if sign > 0 else min)
        except AssertionError:
            break  # no eight-bit colour lands in the last stretch; stop short
        out.append(x); at = abs(offset(name, x))
    while at > 2.9:
        lo, hi = at - 2.9, at - 0.3
        x = turned(name, *sorted((sign * lo, sign * hi)), prefer=min if sign > 0 else max)
        back.append(x); at = abs(offset(name, x))
    return out, back


def dated(walked, name, start="2027-03-01"):
    """Glion entries on consecutive days; the way back rests the axis one higher, so it repeats nothing."""
    out, back = walked if isinstance(walked, tuple) else (walked, [])
    d0 = datetime.date.fromisoformat(start)
    days = [(c, SPACE["axis_rest"]["default"]) for c in out] + [(c, SPACE["axis_rest"]["default"] + 1) for c in back]
    return [glion((d0 + datetime.timedelta(days=i)).isoformat(), **{name[2:]: c}) | {"axis_rest": a} for i, (c, a) in enumerate(days)]


def together(a, ta, b, tb, start="2027-03-01"):
    """Glion entries on which colours a and b walk out to about ta and tb degrees on the same days,
    then back, each from where its own walk out ended."""
    (oa, ba), (ob, bb) = walk(a, ta), walk(b, tb)
    n_out, n_back = max(len(oa), len(ob)), max(len(ba), len(bb))
    pad = lambda xs, n, fill: xs + [xs[-1] if xs else fill] * (n - len(xs))
    out = list(zip(pad(oa, n_out, DEFAULTS[a]), pad(ob, n_out, DEFAULTS[b])))
    back = list(zip(pad(ba, n_back, oa[-1]), pad(bb, n_back, ob[-1])))
    d0, rest = datetime.date.fromisoformat(start), SPACE["axis_rest"]["default"]
    days = [(x, rest) for x in out] + [(x, rest + 1) for x in back]
    return [glion((d0 + datetime.timedelta(days=i)).isoformat(), **{a[2:]: x[0], b[2:]: x[1]}) | {"axis_rest": r}
            for i, (x, r) in enumerate(days)]


def chroma_walk(name, sign, peak):
    """Glion entries on which the colour's chroma walks out in steps of about 0.008 to a change
    within `peak` (lo, hi), then back, at its own hue and luminance."""
    near = lambda v, w=0.0004: with_chroma(name, *sorted((sign * (v - w), sign * (v + w))))
    out = [near(v) for v in (0.008, 0.016, 0.024)] + [with_chroma(name, *sorted((sign * peak[0], sign * peak[1])))]
    return dated((out, [near(v) for v in (0.022, 0.014, 0.006)]), name)


SAT = ".sat{filter:saturate(calc(.12 + var(--t)*1.55))}"
TL = ".tl-bar.sat{filter:saturate(min(1, calc(.12 + var(--t)*1.55)))}"
SLIDER = re.search(r'<input[^>]*id="axisSlider"[^>]*>', PAGE).group(0)


def reader_span(page=PAGE):
    """Where the page's reader script starts and ends."""
    i = page.index("var drifting=")
    start = page.rindex("<script>", 0, i)
    end = page.index("</script>", i) + len("</script>")
    return start, end


def at_luminance(name, factor):
    """The colour's default at the same OKLCH hue and chroma, at `factor` times its WCAG luminance."""
    _L, C, H = check_palette.oklch(DEFAULTS[name])
    y = check_palette.luminance(DEFAULTS[name]) * factor
    lo, hi = 0.0, 1.0
    for _ in range(60):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if palette_schedule._y(palette_schedule._from_oklch(mid, C, H, clip=False)) < y else (lo, mid)
    base = palette_schedule._hex(palette_schedule._from_oklch(hi, C, H))
    ch = [int(base[i:i + 2], 16) for i in (1, 3, 5)]
    cands = ["#" + "".join(f"{min(255, max(0, v + d)):02x}" for v, d in zip(ch, (dr, dg, db)))
             for dr in range(-6, 7) for dg in range(-2, 3) for db in range(-6, 7)]
    close = [x for x in cands if check_palette.hue_gap(check_palette.oklch(x)[2], H) <= 1.0
             and abs(check_palette.oklch(x)[1] - C) <= 0.006]
    return min(close, key=lambda x: abs(check_palette.luminance(x) - y))


def with_chroma(name, lo, hi):
    """The colour at its own hue (within 1°) and luminance (within 0.6%), its chroma moved from its
    default's by an amount in [lo, hi]."""
    L0, C0, H0 = check_palette.oklch(DEFAULTS[name])
    y0 = check_palette.luminance(DEFAULTS[name])
    for k in range(0, 41):
        C = C0 + lo + (hi - lo) * k / 40
        a, b = 0.0, 1.0
        for _ in range(60):
            mid = (a + b) / 2
            a, b = (mid, b) if palette_schedule._y(palette_schedule._from_oklch(mid, C, H0, clip=False)) < y0 else (a, mid)
        rgb = palette_schedule._from_oklch(b, C, H0)
        if rgb is None:
            continue
        base = palette_schedule._hex(rgb)
        ch = [int(base[i:i + 2], 16) for i in (1, 3, 5)]
        for dr in range(-2, 3):
            for dg in range(-1, 2):
                for db in range(-2, 3):
                    x = "#" + "".join(f"{min(255, max(0, v + d)):02x}" for v, d in zip(ch, (dr, dg, db)))
                    _L, Cx, Hx = check_palette.oklch(x)
                    if (lo <= Cx - C0 <= hi and check_palette.hue_gap(Hx, H0) <= 1.0
                            and abs(check_palette.luminance(x) / y0 - 1) <= 0.006):
                        return x
    raise AssertionError(f"no colour of {name} with its chroma moved by [{lo}, {hi}]")


class ThePage(unittest.TestCase):
    def test_the_page_passes(self):
        self.assertEqual(check_palette.problems(PAGE, SPACE), [])

    def test_the_schedule_is_found_once_in_the_head(self):
        found, s = check_palette.locate(PAGE)
        self.assertEqual(found, [])
        self.assertTrue(element().startswith('<script type="application/json" id="palette-schedule">'))

    def test_the_default_palette_is_the_pages(self):
        root = check_palette.root_defaults(PAGE)
        for k, v in DEFAULTS.items():
            self.assertEqual(root[k], v, k)

    def test_a_small_turn_passes(self):
        self.assertEqual(check_palette.problems(with_entries([glion("2027-03-01", teal=turned("--teal", 1.5, 2.6))]), SPACE), [])

    def test_main_exit_codes(self):
        with tempfile.TemporaryDirectory() as d:
            good, bad = Path(d) / "good.html", Path(d) / "bad.html"
            good.write_text(PAGE, encoding="utf-8")
            bad.write_text(with_entries([default("2027-03-01", chosen_by="someone")]), encoding="utf-8")
            with redirect_stdout(io.StringIO()):
                self.assertEqual(check_palette.main(["x", str(good), str(check_palette.SPACE)]), 0)
                self.assertEqual(check_palette.main(["x", str(bad), str(check_palette.SPACE)]), 1)


class Broken(unittest.TestCase):
    def found(self, page, space=SPACE):
        return check_palette.problems(page, space)

    def fails(self, page, pattern, space=SPACE, only=None):
        found = self.found(page, space)
        self.assertTrue(any(re.search(pattern, p) for p in found), f"expected {pattern!r} in {found}")
        if only is not None:
            others = [p for p in found if not re.search(only, p)]
            self.assertEqual(others, [], f"only {only!r} was to fail")

    def passes(self, page):
        self.assertEqual(self.found(page), [])

    # Finding the schedule, as the page's reader does.
    def test_no_schedule(self):
        s = span()
        self.fails(PAGE[:s[0]] + PAGE[s[3]:], r"has 0 elements with the id palette-schedule")

    def test_two_schedules(self):
        self.fails(PAGE.replace("</head>", element() + "\n</head>"), r"has 2 elements")

    def test_a_second_tag_written_another_way(self):
        # The reader takes the first element with the id, however its tag is written.
        second = '<script id="palette-schedule" type="application/json">{"space": "palette/space.json", "entries": []}</script>'
        s = span()
        self.fails(PAGE[:s[0]] + second + PAGE[s[0]:], r"has 2 elements")

    def test_another_element_with_the_id(self):
        self.fails(PAGE.replace("</body>", '<div id="palette-schedule"></div></body>'), r"has 2 elements")

    def test_not_a_json_script(self):
        self.fails(PAGE.replace('<script type="application/json" id="palette-schedule">', '<script type="text/plain" id="palette-schedule">'),
                   r'must be a <script type="application/json">')

    def test_schedule_outside_the_head(self):
        s = span()
        page = PAGE[:s[0]] + PAGE[s[3]:]
        self.fails(page.replace("</body>", element() + "\n</body>"), r"isn't in the page's head")

    def test_text_a_browser_might_end_elsewhere(self):
        self.fails(with_text('<!-- {"space": "palette/space.json", "entries": []}'), r'holds "<!--" or "<script"')

    # The schedule's shape.
    def test_not_json(self):
        self.fails(with_text("{not json"), r"isn't JSON")

    def test_a_list_not_an_object(self):
        self.fails(with_text("[]"), r"must be an object")

    def test_an_extra_top_level_key(self):
        self.fails(with_text(json.dumps({"space": "palette/space.json", "entries": [], "note": "x"})), r"must be an object")

    def test_wrong_space(self):
        self.fails(with_text(json.dumps({"space": "elsewhere.json", "entries": []})), r"names the space")

    def test_extra_key(self):
        e = default("2027-03-01"); e["note"] = "x"
        self.fails(with_entries([e]), r"needs exactly the keys")

    # Dates.
    def test_bad_date(self):
        self.fails(with_entries([default("2027-02-30")]), r"isn't a date")

    def test_a_date_without_dashes(self):
        # Python reads "20270301" as a date; the page's reader would never match it.
        self.fails(with_entries([default("20270301")]), r"isn't a date written YYYY-MM-DD")

    def test_dates_must_rise(self):
        self.fails(with_entries([default("2027-03-02"), default("2027-03-01")]), r"must rise strictly")

    def test_a_repeated_date(self):
        self.fails(with_entries([default("2027-03-01"), default("2027-03-01")]), r"must rise strictly")

    def test_chosen_by(self):
        self.fails(with_entries([default("2027-03-01", chosen_by="someone")]), r"chosen_by must be")

    # The axis.
    def test_axis_above_the_band(self):
        self.fails(with_entries([default("2027-03-01", axis_rest=SPACE["axis_rest"]["max"] + 1, chosen_by="glion")]), r"axis_rest .* isn't a whole number")

    def test_axis_below_the_band(self):
        self.fails(with_entries([default("2027-03-01", axis_rest=SPACE["axis_rest"]["min"] - 1, chosen_by="glion")]), r"axis_rest .* isn't a whole number")

    def test_axis_at_the_band_ends_in_steps(self):
        lo, hi, step = SPACE["axis_rest"]["min"], SPACE["axis_rest"]["max"], SPACE["axis_rest"]["max_step"]
        mid = SPACE["axis_rest"]["default"]
        # Down to the band's foot, up to its top and back, never resting twice in a week on the same palette.
        rests = list(range(mid - step, lo - 1, -step)) + list(range(lo + 1, hi, step)) + [hi] + list(range(hi - step, mid - 1, -step))
        self.assertEqual(len(rests), len(set(rests)))
        d0 = datetime.date(2027, 3, 1)
        self.passes(with_entries([default((d0 + datetime.timedelta(days=i)).isoformat(), axis_rest=a, chosen_by="glion") for i, a in enumerate(rests)]))

    def test_axis_not_whole(self):
        self.fails(with_entries([default("2027-03-01", axis_rest=50.5, chosen_by="glion")]), r"isn't a whole number")

    def test_axis_not_a_number(self):
        self.fails(with_entries([default("2027-03-01", axis_rest=True, chosen_by="glion")]), r"isn't a whole number")

    def test_axis_step_up(self):
        a = SPACE["axis_rest"]["default"] + SPACE["axis_rest"]["max_step"] + 1
        self.fails(with_entries([default("2027-03-01", axis_rest=a, chosen_by="glion")]), r"the axis moves \+")

    def test_axis_step_down(self):
        a = SPACE["axis_rest"]["default"] - SPACE["axis_rest"]["max_step"] - 1
        self.fails(with_entries([default("2027-03-01", axis_rest=a, chosen_by="glion")]), r"the axis moves -")

    # Colours as written.
    def test_a_missing_colour(self):
        e = glion("2027-03-01"); del e["colours"]["--sage"]
        self.fails(with_entries([e]), r"colours must name exactly")

    def test_a_fixed_colour_is_refused(self):
        e = glion("2027-03-01"); e["colours"]["--ink"] = "#000000"
        self.fails(with_entries([e]), r"colours must name exactly")

    def test_upper_case_hex(self):
        self.fails(with_entries([glion("2027-03-01", teal="#0D8A70")]), r"isn't a colour written #rrggbb")

    def test_a_trailing_newline(self):
        # Python's "$" matches before a final newline; the page's reader refuses it.
        self.fails(with_entries([glion("2027-03-01", teal=turned("--teal", 1.5, 2.6) + "\n")]), r"isn't a colour written #rrggbb")

    # Luminance, pinned on both sides of the tolerance.
    def test_luminance_just_inside(self):
        # Rose and sage: their eight-bit neighbours let luminance move in small steps at the same hue.
        changes = []
        for name in ("--rose", "--sage"):
            for factor in (1.009, 0.991):
                x = at_luminance(name, factor)
                change = abs(check_palette.luminance(x) / check_palette.luminance(DEFAULTS[name]) - 1)
                self.assertLess(change, RULES["luminance_tolerance"])
                changes.append(change)
                self.passes(with_entries([glion("2027-03-01", **{name[2:]: x})]))
        self.assertGreater(max(changes), 0.8 * RULES["luminance_tolerance"])
        # And within 0.02% of it.
        for name, x in (("--rust", "#b06633"), ("--rust", "#b46229")):
            change = abs(check_palette.luminance(x) / check_palette.luminance(DEFAULTS[name]) - 1)
            self.assertTrue(0.98 * RULES["luminance_tolerance"] < change < RULES["luminance_tolerance"], change)
            self.passes(with_entries([glion("2027-03-01", **{name[2:]: x})]))

    def test_luminance_just_outside(self):
        changes = []
        for name in ("--rose", "--sage"):
            for factor, sign in ((1.011, r"\+"), (0.989, "-")):
                x = at_luminance(name, factor)
                change = abs(check_palette.luminance(x) / check_palette.luminance(DEFAULTS[name]) - 1)
                self.assertGreater(change, RULES["luminance_tolerance"])
                changes.append(change)
                self.fails(with_entries([glion("2027-03-01", **{name[2:]: x})]), rf"{name} {x} changes luminance by {sign}1\.[0-9]", only="changes luminance")
        self.assertLess(min(changes), 1.25 * RULES["luminance_tolerance"])
        # And within 0.03% of it, from eight-bit neighbours that happen to land there.
        for name, x, sign in (("--sage", "#75934b", r"\+"), ("--rust", "#b2632f", "-")):
            change = abs(check_palette.luminance(x) / check_palette.luminance(DEFAULTS[name]) - 1)
            self.assertLess(change, 1.03 * RULES["luminance_tolerance"])
            self.fails(with_entries([glion("2027-03-01", **{name[2:]: x})]), rf"{name} {x} changes luminance by {sign}1\.0", only="changes luminance")

    # Hue, chroma and the red-and-blue bands.
    def test_too_far_a_turn(self):
        # Rose, turned away from red's neighbours, meets no other rule on the way.
        out, back = walk("--rose", RULES["max_offset_deg"] + 0.4)
        self.assertTrue(RULES["max_offset_deg"] < max(abs(offset("--rose", x)) for x in out) <= RULES["max_offset_deg"] + 0.4)
        self.fails(with_entries(dated((out, back), "--rose")), r"past max_offset_deg", only="past max_offset_deg")

    def test_a_turn_just_past_the_limit(self):
        out, back = walk("--rose", RULES["max_offset_deg"] + 0.15)
        peak = max(abs(offset("--rose", x)) for x in out)
        self.assertTrue(RULES["max_offset_deg"] < peak < RULES["max_offset_deg"] + 0.2, peak)
        self.fails(with_entries(dated((out, back), "--rose")), r"past max_offset_deg", only="past max_offset_deg")

    def test_a_turn_just_inside(self):
        out, back = walk("--rose", RULES["max_offset_deg"] - 0.05)
        self.assertGreater(max(abs(offset("--rose", x)) for x in out), RULES["max_offset_deg"] - 0.1)
        self.passes(with_entries(dated((out, back), "--rose")))

    def test_too_big_a_step(self):
        x = turned("--sage", RULES["max_step_deg"] + 0.2, RULES["max_step_deg"] + 0.9, prefer=min)
        self.assertLess(offset("--sage", x), RULES["max_step_deg"] + 0.4)
        self.fails(with_entries([glion("2027-03-01", sage=x)]), r"from the day before, past max_step_deg", only="max_step_deg")

    def test_a_step_just_past_the_limit(self):
        x = turned("--sage", RULES["max_step_deg"], RULES["max_step_deg"] + 0.15, prefer=min)
        self.assertLess(offset("--sage", x), RULES["max_step_deg"] + 0.05)
        self.fails(with_entries([glion("2027-03-01", sage=x)]), r"2027-03-01: --sage turns 6\.0° from the day before, past max_step_deg", only="max_step_deg")

    def test_a_step_just_inside(self):
        x = turned("--sage", RULES["max_step_deg"] - 0.6, RULES["max_step_deg"] - 0.1)
        self.assertGreater(offset("--sage", x), RULES["max_step_deg"] - 0.3)
        self.passes(with_entries([glion("2027-03-01", sage=x)]))
        # Rust lands closer: within 0.05°.
        y = turned("--rust", RULES["max_step_deg"] - 0.2, RULES["max_step_deg"])
        self.assertGreater(offset("--rust", y), RULES["max_step_deg"] - 0.06)
        self.passes(with_entries([glion("2027-03-01", rust=y)]))

    def test_the_step_into_the_first_entry(self):
        # Too far a first day, then a day back within a step: only the step into the first entry fails.
        s = RULES["max_step_deg"]
        far = turned("--sage", s + 0.3, 2 * s - 0.2, prefer=min)
        near = turned("--sage", offset("--sage", far) - s + 0.2, s - 0.1)
        self.fails(with_entries(dated([far, near], "--sage")), r"2027-03-01: --sage turns", only="2027-03-01: --sage turns")

    def test_step_back_to_default_after_the_last_entry(self):
        self.passes(with_entries([glion("2027-03-01", sage=turned("--sage", RULES["max_step_deg"] - 0.6, RULES["max_step_deg"] - 0.1))]))

    def test_step_into_a_gap(self):
        s = RULES["max_step_deg"]
        a = turned("--sage", 1.5, s - 0.1)
        b = turned("--sage", s + 0.2, offset("--sage", a) + s - 0.1)
        self.fails(with_entries(dated([a, b], "--sage")), r"2027-03-03: --sage turns", only="2027-03-03")

    def test_chroma_raised(self):
        x = palette_schedule.turn(DEFAULTS["--sage"], 0, -(RULES["max_chroma_change"] + 0.006))
        self.assertGreater(check_palette.oklch(x)[1] - check_palette.oklch(DEFAULTS["--sage"])[1], RULES["max_chroma_change"])
        self.fails(with_entries([glion("2027-03-01", sage=x)]), r"changes chroma by \+")

    def test_chroma_lowered(self):
        x = palette_schedule.turn(DEFAULTS["--amber"], 0, RULES["max_chroma_change"] + 0.006)
        self.fails(with_entries([glion("2027-03-01", amber=x)]), r"changes chroma by -")
        self.assertFalse(any("luminance" in p or "max_offset_deg" in p for p in self.found(with_entries([glion("2027-03-01", amber=x)]))))

    def test_a_chroma_step(self):
        step = RULES["max_chroma_step"]
        self.fails(with_entries([glion("2027-03-01", teal=with_chroma("--teal", -step - 0.0006, -step - 0.0001))]),
                   r"--teal's chroma moves -0\.01", only="chroma moves")
        self.fails(with_entries([glion("2027-03-01", sage=with_chroma("--sage", step + 0.0001, step + 0.0006))]),
                   r"--sage's chroma moves \+0\.01", only="chroma moves")

    def test_a_chroma_step_just_inside(self):
        step = RULES["max_chroma_step"]
        self.passes(with_entries([glion("2027-03-01", teal=with_chroma("--teal", -step + 0.0001, -step + 0.0006))]))
        self.passes(with_entries([glion("2027-03-01", sage=with_chroma("--sage", step - 0.0006, step - 0.0001))]))

    def test_the_chroma_change_pinned(self):
        # Walked in small steps, so only the change from the default is at issue.
        cc = RULES["max_chroma_change"]
        self.fails(with_entries(chroma_walk("--sage", 1, (cc + 0.0001, cc + 0.0012))), r"--sage #[0-9a-f]{6} changes chroma by \+0\.03[0-9], past max_chroma_change",
                   only="max_chroma_change")
        self.fails(with_entries(chroma_walk("--teal", -1, (cc + 0.0001, cc + 0.0012))), r"--teal #[0-9a-f]{6} changes chroma by -0\.03[0-9]*, past max_chroma_change",
                   only="max_chroma_change")
        self.passes(with_entries(chroma_walk("--sage", 1, (cc - 0.0016, cc - 0.0004))))
        self.passes(with_entries(chroma_walk("--teal", -1, (cc - 0.0016, cc - 0.0004))))

    def test_cyan_turned_into_blue_as_drawn(self):
        # Cyan 7° towards blue reads as neither as written, but as blue where the axis's filter strengthens it.
        x = turned("--cyan", 6.5, 7.5)
        self.assertIsNone(check_palette.hue_class(x, check_palette.MIN_CHROMA))
        self.fails(with_entries(dated(walk("--cyan", 7), "--cyan")), r"--cyan #[0-9a-f]{6} reads as blue where the axis's filter draws it", only="reads as")

    def test_cyan_turned_into_blue_as_written(self):
        self.fails(with_entries(dated(walk("--cyan", 13), "--cyan")), r"--cyan #[0-9a-f]{6} reads as blue", only="reads as")

    def test_amber_turned_into_red(self):
        self.fails(with_entries(dated(walk("--amber", -7), "--amber")), r"--amber #[0-9a-f]{6} reads as red", only="reads as")

    def test_cyan_and_amber_just_inside(self):
        self.passes(with_entries([glion("2027-03-01", cyan=turned("--cyan", 2.5, 3.5), amber=turned("--amber", -2.5, -1.5))]))

    def test_a_colour_may_lose_red(self):
        # With room to lower its chroma, rose may drop below the floor where it read as red: no new red or blue.
        space = copy.deepcopy(SPACE)
        space["hue_rules"]["max_chroma_change"] = space["hue_rules"]["max_chroma_step"] = 0.2
        x = palette_schedule.turn(DEFAULTS["--rose"], 0, 0.11)
        sats = check_palette.saturations(PAGE)
        self.assertTrue(any(check_palette.hue_class(check_palette.saturated(x, t), check_palette.MIN_CHROMA) is None
                            and check_palette.hue_class(check_palette.saturated(DEFAULTS["--rose"], t), check_palette.MIN_CHROMA) == "red" for t in sats))
        self.assertEqual(check_palette.problems(with_entries([glion("2027-03-01", rose=x)]), space), [])

    def test_a_colour_may_leave_red(self):
        # Rose turned towards violet leaves the red band: no new red or blue, so it passes.
        out, back = walk("--rose", -20)
        self.assertTrue(any(check_palette.band(check_palette.oklch(x)[2]) is None for x in out))
        self.passes(with_entries(dated((out, back), "--rose")))

    def test_the_default_is_judged_as_drawn_too(self):
        # Amber 7° towards red reads as red only where the filter strengthens it; so does amber 7.5°.
        # Against a default that already reads so there, it gains nothing.
        sats = check_palette.saturations(PAGE)
        d, x = palette_schedule.turn(DEFAULTS["--amber"], -7), palette_schedule.turn(DEFAULTS["--amber"], -7.5)
        self.assertIsNone(check_palette.hue_class(d, check_palette.MIN_CHROMA))
        self.assertIsNotNone(check_palette.new_red_or_blue(d, DEFAULTS["--amber"], sats))
        self.assertIsNone(check_palette.new_red_or_blue(x, d, sats))

    def test_the_chroma_a_reading_needs(self):
        blueish = lambda c: palette_schedule._hex(palette_schedule._from_oklch(0.55, c, 250))
        grey = "#777777"
        self.assertIsNotNone(check_palette.new_red_or_blue(blueish(check_palette.MIN_CHROMA + 0.01), grey, [1.0]))
        self.assertIsNone(check_palette.new_red_or_blue(blueish(check_palette.MIN_CHROMA - 0.01), grey, [1.0]))
        # The chroma counted is the colour's as drawn: at saturate(0.12) this blue is too faint to read as blue.
        strong = blueish(0.1)
        self.assertLess(check_palette.oklch(check_palette.saturated(strong, 0.12))[1], check_palette.MIN_CHROMA)
        self.assertIsNone(check_palette.new_red_or_blue(strong, grey, [0.12]))
        self.assertIsNotNone(check_palette.new_red_or_blue(strong, grey, [1.0]))

    def test_the_default_is_judged_in_the_same_model(self):
        # At slider 58, both colours read as red unrounded and as neither once rounded: no reading is gained.
        sat = 0.12 + 1.55 * 58 / 100
        self.assertIn(sat, check_palette.saturations(PAGE))
        x, d = "#a14a2a", "#9f4c2e"
        for h in (x, d):
            self.assertEqual(check_palette.band(check_palette.oklch_rgb(*check_palette.saturated_channels(h, sat))[2]), "red")
            self.assertIsNone(check_palette.band(check_palette.oklch(check_palette.saturated(h, sat))[2]))
        self.assertIsNone(check_palette.new_red_or_blue(x, d, [sat]))

    def test_the_filter_is_the_pages(self):
        sats = check_palette.saturations(PAGE)
        self.assertIn(1.0, sats)
        self.assertAlmostEqual(min(sats), 0.12)
        self.assertAlmostEqual(max(sats), 1.67)
        self.fails(PAGE.replace(SAT, ".sat{}"), r"can't be read as a browser applies them")
        other = PAGE.replace(SAT, SAT.replace(".12 + var(--t)*1.55", ".2 + var(--t)*1.2")).replace(TL, TL.replace(".12 + var(--t)*1.55", ".2 + var(--t)*1.2"))
        self.assertAlmostEqual(min(check_palette.saturations(other)), 0.2)
        self.assertAlmostEqual(max(check_palette.saturations(other)), 1.4)
        # The timeline bar's rule must be the same filter, capped.
        self.assertIsNone(check_palette.saturations(PAGE.replace(SAT, SAT.replace("*1.55", "*1.2"))))

    def test_no_other_filter(self):
        # Any other filter, wherever the CSS holds it, would draw the colours differently from the check's model.
        dark = "@media (prefers-color-scheme: dark){ .sat{ filter: saturate(calc(.12 + var(--t) * 1.9)) } }"
        extra = (dark, ".vcard{f\\69lter:saturate(2)}", ".vcard{-webkit-filter:saturate(2)}", ".vcard{backdrop-filter:saturate(2)}",
                 ".vcard{FILTER:saturate(2)}", ".vcard{filter :saturate(2)}", ".vcard{fil\\ter:saturate(2)}",
                 ".vcard{\\000066ilter:saturate(2)}", ".vcard{fi\\6Cter:saturate(2)}", ".vcard{fi\\6cter:saturate(2)}",
                 ".sat{filter/**/:saturate(calc(.12 + var(--t)*2.5))}", ".vcard{filter /* night */ :saturate(2)}")
        pages = [PAGE.replace("</style>", x + "</style>", 1) for x in extra]
        pages += [PAGE.replace('<article class="vcard" style="--vc:var(--cyan)">', '<article class="vcard" style="--vc:var(--cyan);filter:saturate(2)">', 1),
                  PAGE.replace("</head>", "<style>.vcard{filter:saturate(2)}</style></head>", 1)]
        for page in pages:
            self.assertIsNone(check_palette.saturations(page))
            self.fails(page, r"can't be read as a browser applies them")
        # The timeline bar's capped rule must carry the same A as well as the same B.
        self.assertIsNone(check_palette.saturations(PAGE.replace(TL, TL.replace(".12 +", ".2 +"))))
        # A commented-out rule is no rule, in the check as in a browser; a comment inside a string is not a comment.
        self.assertEqual(check_palette.saturations(PAGE.replace(SAT, "/* .sat{filter:saturate(calc(.12 + var(--t)*1.2))} */" + SAT)), check_palette.saturations(PAGE))
        self.assertIsNone(check_palette.saturations(PAGE.replace("</style>", '.vcard::after{content:"/*"} .vcard{filter:saturate(2)} .x::after{content:"*/"}</style>', 1)))
        # The same in single quotes, a string that holds the other quote, and a "/*/" that doesn't close itself.
        for x in (".vcard::after{content:'/*'} .vcard{filter:saturate(2)} .x::after{content:'*/'}",
                  '.vcard::after{content:"it\'s"} .vcard{filter/**/:saturate(2)}',
                  '/*/ "*/ .vcard{filter/**/:saturate(2)}"'):
            self.assertIsNone(check_palette.saturations(PAGE.replace("</style>", x + "</style>", 1)), x)

    def test_css_read_as_a_browser_reads_it(self):
        # A comment ends a token, as a space does; an escaped "/" opens no comment.
        self.assertEqual(check_palette.css_strip_comments('a/* x */b "/* kept */" \\/* c */ d'), 'a b "/* kept */" \\/* c */ d')
        self.assertEqual(check_palette.css_read("f\\69lter \\000066 fi\\6Cter fil\\ter"), "filter ffilter filter")  # a six-digit escape takes the one space after it
        self.assertEqual(check_palette.css_strip_comments("a /* never closed"), "a  ")
        self.assertEqual(check_palette.css_read("fil/**/ter:x"), "fil ter:x")
        # A string ends at its closing quote, not at an escaped one, and at a newline if it is never closed;
        # what follows it is CSS again, comments and all.
        self.assertEqual(check_palette.css_strip_comments('a "b\\"/* in */" c'), 'a "b\\"/* in */" c')
        self.assertEqual(check_palette.css_strip_comments('a "never closed\n/* out */b'), 'a "never closed\n b')
        # Comments go before escapes are read, so an escaped "/" followed by "*" opens none.
        self.assertEqual(check_palette.css_read("\\2f* x */y"), "/* x */y")

    def test_css_strings_and_comments_at_their_edges(self):
        # Single-quoted strings keep their text; a string may hold the other quote; "/*/" doesn't close itself.
        self.assertEqual(check_palette.css_strip_comments("a '/* kept */' b"), "a '/* kept */' b")
        self.assertEqual(check_palette.css_strip_comments('a \'say "/*"\' /* out */ b'), 'a \'say "/*"\'   b')
        self.assertEqual(check_palette.css_strip_comments('a "it\'s /* in */" b'), 'a "it\'s /* in */" b')
        self.assertEqual(check_palette.css_strip_comments("a /*/ b */ c"), "a   c")
        for text, open_ in (("a /* x", True), ('a "/*" b', False), ("a /* x */ b", False), ('a "x" /* y', True), ("a \\/* b", False)):
            self.assertEqual(check_palette.css_open_comment(text), open_, text)

    def test_each_stylesheet_is_read_on_its_own(self):
        # A comment left open ends with its own sheet, as in a browser, so the next sheet is read; the check refuses it.
        self.assertEqual(check_palette.read_styles(["a /* x", "b"]), "a  \nb")
        page = PAGE.replace("</head>", "<style>.x{} /* open</style><style>.vcard{filter:saturate(2)}</style></head>", 1)
        self.assertIsNone(check_palette.saturations(page))
        self.fails(page, r"ends inside a comment")
        self.fails(page, r"can't be read as a browser applies them")
        self.fails(PAGE.replace('<div class="roles sat">', '<div class="roles sat" style="color:red /* open">', 1), r"ends inside a comment")

    def test_no_url_in_the_css(self):
        # A browser reads url(...) as one token, comments and quotes included; the check can't, so only url(#id) may appear.
        for x in (".x{background:url(/*)} .vcard{filter:saturate(2)} .y{background:url(*/)}", ".x{background:url(a'b)}",
                  ".x{background:u\\72l(a)}", ".x{background:URL(a.png)}",
                  "@media (min-width:1400px){.x{background:url(/*)} :root{--cyan:#000000} .y{background:url(*/)}}"):
            self.fails(PAGE.replace("</style>", x + "</style>", 1), r"uses url\(\)")
        self.fails(PAGE.replace('<div class="roles sat">', '<div class="roles sat" style="background:url(x.png)">', 1), r"uses url\(\)")
        # An escape inside a url: a browser reads it as part of the url, where this reading would start a comment
        # inside it, hiding the filter that follows. Every url( as read must be a plain url(#id) as written.
        for x in (".x{mask:url(#a\\)/*)} .role::before{filter:saturate(3)} .y{mask:url(#b\\)*/)}",
                  ".x{mask:url(#a\\29/*)} .role::before{filter:saturate(3)} .y{mask:url(#b\\29*/)}",
                  ".x{mask:url(#a/*)}", ".x{mask:url(#g\\72)}", ".x{mask:url(x.png)} .y{mask:url(#gr)}", ".x{mask:url(gr)}"):
            self.fails(PAGE.replace("</style>", x + "</style>", 1), r"uses url\(\)")
        for x in (".x{mask:url(#gr)}", ".x{mask:url( #gr )}"):
            self.assertEqual([p for p in self.found(PAGE.replace("</style>", x + "</style>", 1)) if "url()" in p], [])

    def test_the_filter_rules_are_whole_rules(self):
        # A selector list that ends in .sat would filter other elements too, and hover or a pseudo-element the walk doesn't read.
        for page in (PAGE.replace(SAT, ".role::before," + SAT, 1), PAGE.replace(SAT, ".role:hover,\n" + SAT, 1),
                     PAGE.replace(SAT, ".a,/**/" + SAT, 1), PAGE.replace(TL, ".x," + TL, 1)):
            self.assertIsNone(check_palette.saturations(page))
            self.fails(page, r"can't be read as a browser applies them")

    def test_each_name_in_the_first_root_block(self):
        # Declared once, but outside the first :root block: the reader's value on the root wouldn't reach its uses.
        self.fails(PAGE.replace("--temp:.125;", "", 1).replace("</style>", "body{--temp:.125}</style>", 1),
                   r"--temp is declared outside the first :root block")
        self.fails(PAGE.replace("--cyan:#1b7f8c;", "", 1).replace("</style>", "html{--cyan:#1b7f8c}</style>", 1),
                   r"--cyan is declared outside the first :root block")

    def test_copies_in_the_css_as_read(self):
        # A copy of a default, however the CSS writes it, is found as a browser reads it.
        for x in ("#1b7f8\\63", "#\\31 b7f8c", "#1B7F8\\43 "):
            self.fails(PAGE.replace("</style>", ".x{color:" + x + "}</style>", 1), r"--cyan's default #1b7f8c appears 2 times in the page's CSS as read")
        for x in ("rgb(27.0 127 140)", "rgb(027,127,140)", "rgb(27,/**/127,140)", "\\72gb(27,127,140)", "r\\67 b(27 127 140)",
                  "rgb(10.59% 49.8% 54.9%)", "rgba(27 127 140 / .5)", "rgb(27 127 140/.5)", "rgb(2.7e1,127,140)"):
            self.fails(PAGE.replace("</style>", ".x{color:" + x + "}</style>", 1), r"--cyan's default #1b7f8c is written as rgb\(\)")
        for x in ("rgb(+27 127 140)", "rgb(.27e2 127 140)", "rgb(27 127 140 / 1)"):
            self.fails(PAGE.replace("</style>", ".x{color:" + x + "}</style>", 1), r"--cyan's default #1b7f8c is written as rgb\(\)")
        self.fails(PAGE.replace("</body>", '<i style="color:rgb(27.0 127 140)"></i></body>', 1), r"--cyan's default #1b7f8c is written as rgb\(\)")
        # Hex outside the CSS: in an SVG colour attribute and in a script's string, read in the page's raw text.
        self.fails(PAGE.replace("</body>", '<svg width="1" height="1"><rect width="1" height="1" fill="#1b7f8c"/></svg></body>', 1),
                   r"--cyan's default #1b7f8c appears 2 times outside the schedule")
        self.fails(PAGE.replace("</body>", '<script>document.body.dataset.x="#1B7F8C"</script></body>', 1),
                   r"--cyan's default #1b7f8c appears 2 times outside the schedule")
        # And in a script, which isn't CSS: the page's text is read for rgb() too.
        self.fails(PAGE.replace("</body>", '<script>document.body.style.background="rgb(27.0, 127, 140)"</script></body>', 1),
                   r"--cyan's default #1b7f8c is written as rgb\(\)")
        self.assertEqual([p for p in self.found(PAGE.replace("</style>", ".x{color:rgb(28,127,140)}</style>", 1)) if "#1b7f8c" in p], [])

    def test_the_grain_filter_is_the_only_gr(self):
        # url(#gr) draws through the first element with that id, so there must be exactly one, the grain's <filter>.
        self.assertEqual([p for p in self.found(PAGE) if "id gr" in p or "grain's filter" in p], [])
        self.fails(PAGE.replace("</body>", '<svg width="0" height="0"><filter id="gr"></filter></svg></body>', 1), r"exactly one element with the id gr")
        self.fails(PAGE.replace("</body>", '<div id="gr"></div></body>', 1), r"exactly one element with the id gr")
        self.fails(PAGE.replace("</body>", '<svg><rect width="9" height="9" filter="url(#gr)"/></svg></body>', 1), r"more than one element draws through the grain's filter")

    def test_the_grain_is_as_modelled(self):
        # The grain draws no colour of the palette; any change to it, its filter included, is for review.
        self.assertEqual([p for p in self.found(PAGE) if "grain" in p], [])
        self.assertEqual(PAGE.count(check_palette.GRAIN), 1)
        self.fails(PAGE.replace('<feColorMatrix type="saturate" values="0"/>', '<feColorMatrix type="saturate" values="3"/>', 1),
                   r"the grain isn't written exactly as the check models it")
        self.fails(PAGE.replace('filter="url(#gr)" opacity="0.05"', 'filter="url(#gr)" opacity="0.05" style="fill:var(--cyan)"', 1),
                   r"the grain isn't written exactly as the check models it")
        # The grain's filter renamed, and the id given to another element: refused by both rules.
        page = PAGE.replace('<filter id="gr">', '<filter id="gr2">', 1).replace("</body>", '<div id="gr"></div></body>', 1)
        self.fails(page, r"exactly one element with the id gr")
        self.fails(page, r"the grain isn't written exactly as the check models it")
        # The grain is read where the parser finds it: a copy of GRAIN kept in a comment, a script string or a
        # <template> beside a changed grain is not the grain.
        changed = PAGE.replace('<feColorMatrix type="saturate" values="0"/>', '<feColorMatrix type="saturate" values="3"/>', 1)
        i = changed.index('<div class="grain"')
        for keep in ("<!-- " + check_palette.GRAIN + " -->", "<script>var g='" + check_palette.GRAIN + "';</script>",
                     "<template>" + check_palette.GRAIN + "</template>"):
            self.fails(changed[:i] + keep + changed[i:], r"the grain isn't written exactly as the check models it")
        # The grain inside a <template> isn't drawn, so it isn't the grain.
        self.fails(PAGE.replace(check_palette.GRAIN, "<template>" + check_palette.GRAIN + "</template>", 1), r"the grain isn't written exactly as the check models it")
        # Only one element is the grain: a second <div class="grain">, in a <template> or not, is refused.
        for second in ('<div class="grain x"></div>', '<template><div class="grain"></div></template>'):
            self.fails(PAGE.replace("</body>", second + "</body>", 1), r"the grain isn't written exactly as the check models it")

    def test_nothing_drawn_elsewhere(self):
        # <use> draws a copy of other content, <marker> draws at another shape's points and <pattern> tiles into another
        # shape; pictures hold colours that aren't the page's CSS; SVG's animation elements run unseen by the walk.
        for x in ('<svg width="9" height="9"><use href="#gr"/></svg>', '<svg><defs><marker id="m"></marker></defs></svg>',
                  '<svg><USE href="#x"/></svg>', '<svg><defs><pattern id="pp"></pattern></defs></svg>', '<img alt="" src="">',
                  '<picture></picture>', '<svg><image href=""/></svg>', '<video></video>'):
            self.fails(PAGE.replace("</body>", x + "</body>", 1), r"the page holds <(use|marker|USE|pattern|img|picture|image|video)>, which draws")
        self.fails(PAGE.replace("</body>", '<input type="Image" alt=""></body>', 1), r"an <input type=image>")
        self.assertEqual([p for p in self.found(PAGE.replace("</body>", '<input type="text" value="image"></body>', 1)) if "type=image" in p], [])
        for x in ('<svg><rect><animate attributeName="opacity" values="0;1" dur="1s"/></rect></svg>', '<svg><rect><set attributeName="x" to="1"/></rect></svg>',
                  '<svg><rect><animateMotion path="M0 0"/></rect></svg>', '<svg><rect><animateTransform attributeName="transform"/></rect></svg>'):
            self.fails(PAGE.replace("</body>", x + "</body>", 1), r"the page holds <(animate|set|animateMotion|animateTransform)>, an SVG animation")
        # Only those elements: a custom element whose name starts the same way is not one of them.
        self.assertEqual([p for p in self.found(PAGE.replace("</body>", "<use-note></use-note><markers></markers><image-card></image-card><set-list></set-list></body>", 1))
                          if "holds <" in p], [])

    def test_no_legacy_colour_attributes(self):
        # HTML's legacy colour attributes take a colour without its "#", so a default written there is neither hex nor CSS.
        for x in ('<table bgcolor="1b7f8c"><tr><td></td></tr></table>', '<font color="1b7f8c">x</font>', '<hr color="9c4f16">',
                  '<table bordercolor="1b7f8c"></table>'):
            self.fails(PAGE.replace("</body>", x + "</body>", 1), r"a legacy colour attribute")
        self.fails(PAGE.replace("<body", '<body text="1b7f8c"', 1), r"<body> has text='1b7f8c', a legacy colour attribute")
        # SVG's color is a presentation attribute, read as CSS, not a legacy one.
        self.assertEqual([p for p in self.found(PAGE.replace("</body>", '<svg><rect color="red"/></svg></body>', 1)) if "legacy" in p], [])

    def test_no_property_rules_or_attr(self):
        # A registered property's initial value, and attr()'s value, are colours the checks don't read.
        self.fails(PAGE.replace("</style>", "@property --zz{syntax:'<color>';inherits:true;initial-value:#000}</style>", 1), r"registers a property with @property")
        self.fails(PAGE.replace("</style>", "@\\70 roperty --zz{syntax:'<color>';inherits:true;initial-value:#000}</style>", 1), r"registers a property with @property")
        self.fails(PAGE.replace("</style>", ".roles{outline-color:attr(data-c type(<color>))}</style>", 1), r"uses attr\(\)")
        self.fails(PAGE.replace('<div class="roles sat">', '<div class="roles sat" style="outline-color:attr(data-c type(&lt;color&gt;))">', 1), r"uses attr\(\)")
        self.assertEqual([p for p in self.found(PAGE.replace("</style>", "/* @property attr( */</style>", 1)) if "@property" in p or "attr()" in p], [])

    def test_strict_json(self):
        # JSON.parse refuses NaN and Infinity, and keeps the last of a repeated key; the check refuses both.
        s = span(); text = PAGE[s[1]:s[2]]
        sch = check_palette.json_strict(text)
        entry = '{"date": "2027-03-01", "chosen_by": "default", "axis_rest": %s, "colours": %s}' % (SPACE["axis_rest"]["default"], json.dumps(DEFAULTS))
        cases = {
            '{"space": %s, "entries": [], "space": %s}' % (json.dumps(sch["space"]), json.dumps(sch["space"])): r"appears twice in one object",
            '{"space": %s, "entries": [%s]}' % (json.dumps(sch["space"]), entry.replace('"date": "2027-03-01"', '"date": "2027-03-01", "date": "2027-03-02"')): r"appears twice in one object",
        }
        for const in ("NaN", "Infinity", "-Infinity"):
            cases['{"space": %s, "entries": [%s]}' % (json.dumps(sch["space"]), entry.replace('"axis_rest": %s' % SPACE["axis_rest"]["default"], '"axis_rest": ' + const))] = r"isn't JSON \(JavaScript's JSON\.parse refuses it\)"
        for t, pattern in cases.items():
            page = with_text(t)
            self.fails(page, r"the palette schedule isn't JSON: .*" + pattern)
            with tempfile.TemporaryDirectory() as d:
                f = Path(d) / "index.html"; f.write_text(page, encoding="utf-8")
                with self.assertRaises(ValueError):
                    palette_schedule.current_entries(f)
        self.assertEqual(check_palette.json_strict('{"a": [1, {"b": 2}], "c": "NaN"}'), {"a": [1, {"b": 2}], "c": "NaN"})

    def test_the_slider_needs_its_type(self):
        for page in (PAGE.replace(SLIDER, SLIDER.replace('type="range" ', "", 1).replace(' type="range"', "", 1), 1),
                     PAGE.replace(SLIDER, SLIDER.replace('type="range"', 'type=" range "'), 1)):
            self.assertNotEqual(page, PAGE)
            self.assertIsNone(check_palette.saturations(page))
            self.fails(page, r"can't be read as a browser applies them")

    def test_no_comment_opener_in_the_reader(self):
        r0, r1 = reader_span()
        i = PAGE.index("var drifting=", r0)
        self.fails(PAGE[:i] + "/* <!-- */" + PAGE[i:], r"a script before the palette reader ends holds \"<!--\"")

    def test_no_style_inside_svg_or_math(self):
        # There a browser reads character references, as in markup; the check reads the text as CSS.
        for wrap in ("svg", "math"):
            self.fails(PAGE.replace("</body>", f"<{wrap}><style>.voice-list.sat{{f&#105;lter:saturate(3)}}</style></{wrap}></body>"),
                       r"a <style> inside <svg> or <math>")
        self.fails(PAGE.replace("</body>", "<svg><g><style>.x{color:red}</style></g></svg></body>"), r"a <style> inside <svg> or <math>")

    def test_no_other_filter_attribute(self):
        # Only the grain's rect may carry a filter presentation attribute.
        self.assertEqual([p for p in self.found(PAGE) if "filter attribute" in p], [])
        self.fails(PAGE.replace('<svg viewBox="0 0 300 100" aria-hidden="true"', '<svg viewBox="0 0 300 100" aria-hidden="true" filter="url(#s3)"', 1)
                   if '<svg viewBox="0 0 300 100" aria-hidden="true"' in PAGE else PAGE.replace("</body>", '<svg><rect filter="url(#s3)"/></svg></body>'),
                   r"sets a filter attribute on <(svg|rect)>")
        self.fails(PAGE.replace('filter="url(#gr)"', 'filter="url(#s3)"', 1), r"sets a filter attribute on <rect> \(url\(#s3\)\)")
        self.fails(PAGE.replace("</body>", '<svg><circle r="9" filter="url(#gr)"/></svg></body>'), r"sets a filter attribute on <circle> \(url\(#gr\)\)")
        self.assertEqual([p for p in self.found(PAGE.replace('filter="url(#gr)"', 'filter=" url(#gr) "', 1)) if "filter attribute" in p], [])

    def test_every_slider_position_is_judged(self):
        # One saturate() for each of the slider's 101 positions, and unfiltered.
        sats = check_palette.saturations(PAGE)
        self.assertEqual(len(sats), 102)
        self.assertEqual(sats, sorted({1.0} | {0.12 + 1.55 * v / 100 for v in range(101)}))
        slider = SLIDER
        narrower = PAGE.replace(slider, slider.replace('max="100"', 'max="80"'))
        self.assertAlmostEqual(max(check_palette.saturations(narrower)), 0.12 + 1.55 * 0.8)
        higher = PAGE.replace(slider, slider.replace('min="0"', 'min="10"'))
        self.assertAlmostEqual(min(check_palette.saturations(higher)), 0.12 + 1.55 * 0.1)
        self.assertEqual(len(check_palette.saturations(higher)), 92)
        for broken in (slider.replace('step="1"', 'step="any"'), slider.replace('step="1"', 'step="0"'),
                       slider.replace('min="0"', 'min="0.5"'), slider.replace(' max="100"', ""),
                       # Spellings Python's int() reads but a browser doesn't: it falls back to its own max and step.
                       slider.replace('max="100"', 'max="8_0"'), slider.replace('max="100"', 'max=" 80"'), slider.replace('max="100"', 'max="+80"'),
                       slider.replace('max="100"', 'max="\u0668\u0660"'), slider.replace('step="1"', 'step="10 "'),
                       slider.replace('max="100"', 'max="-1"'), slider.replace('type="range"', 'type="number"'),
                       slider.replace("<input", "<select", 1)):
            self.fails(PAGE.replace(slider, broken), r"can't be read as a browser applies them")
        self.fails(PAGE.replace('id="axisSlider"', 'id="axisSlider2"'), r"can't be read as a browser applies them")
        self.fails(PAGE.replace(slider, slider + slider.replace("axisSlider", "axisSlider", 1)), r"can't be read as a browser applies them")
        self.fails(PAGE.replace(slider, "<template>" + slider + "</template>"), r"can't be read as a browser applies them")

    def test_the_slider_as_a_browser_reads_it(self):
        # Each attribute's first value counts, as in a browser; a comment or data- attribute changes nothing.
        slider = SLIDER
        for page in (PAGE.replace(slider, slider.replace('max="100"', 'max="100" max="60"')),
                     PAGE.replace(slider, slider.replace('max="100"', 'max="100" data-max="60"')),
                     PAGE.replace(slider, '<!-- was: <input type="range" id="axisSlider" min="40" max="60" step="1"> -->' + slider)):
            self.assertEqual(check_palette.saturations(page), check_palette.saturations(PAGE))
            self.fails(with_entries([glion("2027-03-01", cyan="#147f91")], page), r"--cyan #147f91 reads as blue")
        # A browser reads the type in any case.
        upper = PAGE.replace(slider, slider.replace('type="range"', 'type="RANGE"'))
        self.assertEqual(check_palette.saturations(upper), check_palette.saturations(PAGE))

    def test_colours_between_the_old_samples(self):
        # Round 3's cases: each reads as red or blue at a slider position the check once skipped.
        sats = check_palette.saturations(PAGE)
        for x, name in (("#147f91", "--cyan"), ("#a9674e", "--rust"), ("#985031", "--amber"), ("#3b7c8c", "--cyan")):
            self.assertIsNotNone(check_palette.new_red_or_blue(x, DEFAULTS[name], sats), x)
            self.fails(with_entries([glion("2027-03-01", **{name[2:]: x})]), rf"{name} {x} reads as (red|blue)")

    def test_the_unrounded_colour_is_judged_too(self):
        # #337d8e reads as blue only before Chromium rounds it to eight bits, as the rendered check reads it.
        sats = check_palette.saturations(PAGE)
        x = "#337d8e"
        self.assertTrue(all(check_palette.band(check_palette.oklch(check_palette.saturated(x, t))[2]) != "blue" for t in sats))
        self.assertEqual(check_palette.new_red_or_blue(x, DEFAULTS["--cyan"], sats)[1], "blue")
        self.fails(with_entries([glion("2027-03-01", cyan=x)]), r"--cyan #337d8e reads as blue")

    def test_rust_kept_from_ochre(self):
        gap = next(p["min_deg"] for p in SPACE["keep_apart"] if (p["a"], p["b"]) == ("--rust", "--ochre"))
        ochre = check_palette.oklch(check_palette.root_defaults(PAGE)["--ochre"])[2]
        room = ochre - check_palette.oklch(DEFAULTS["--rust"])[2] - gap
        out, back = walk("--rust", room + 2)
        self.assertGreater(max(offset("--rust", x) for x in out), room)
        self.fails(with_entries(dated((out, back), "--rust")), r"--rust and --ochre are [0-9.]+° apart in hue, closer than", only="apart in hue")
        out, back = walk("--rust", room + 0.5)
        self.assertGreater(ochre - check_palette.oklch(DEFAULTS["--rust"])[2] - max(offset("--rust", x) for x in out), gap - 0.6)
        self.fails(with_entries(dated((out, back), "--rust")), r"--rust and --ochre are 19\.[0-9]° apart in hue", only="apart in hue")
        out, back = walk("--rust", room - 0.4)
        self.passes(with_entries(dated((out, back), "--rust")))

    def test_teal_and_cyan_never_trade_places(self):
        gap = next(p["min_deg"] for p in SPACE["keep_apart"] if (p["a"], p["b"]) == ("--teal", "--cyan"))
        room = check_palette.hue_gap(check_palette.oklch(DEFAULTS["--teal"])[2], check_palette.oklch(DEFAULTS["--cyan"])[2]) - gap
        out, back = walk("--teal", room + 2)
        self.assertGreater(max(offset("--teal", x) for x in out), room)
        self.fails(with_entries(dated((out, back), "--teal")), r"--teal and --cyan are [0-9.]+° apart in hue", only="apart in hue")
        out, back = walk("--teal", room - 1.5)
        self.passes(with_entries(dated((out, back), "--teal")))

    def test_teal_and_cyan_moving_towards_each_other(self):
        gap = next(p["min_deg"] for p in SPACE["keep_apart"] if (p["a"], p["b"]) == ("--teal", "--cyan"))
        room = check_palette.hue_gap(check_palette.oklch(DEFAULTS["--teal"])[2], check_palette.oklch(DEFAULTS["--cyan"])[2]) - gap
        self.assertLess(room / 2, RULES["max_offset_deg"])
        self.fails(with_entries(together("--teal", room / 2 + 0.3, "--cyan", -(room / 2 + 0.3))), r"--teal and --cyan are 1[0-9.]+° apart in hue", only="apart in hue")
        self.passes(with_entries(together("--teal", room / 2 - 0.3, "--cyan", -(room / 2 - 0.3))))

    def test_keep_apart_names_real_colours(self):
        space = copy.deepcopy(SPACE); space["keep_apart"].append({"a": "--teal", "b": "--nowhere", "min_deg": 10})
        self.fails(PAGE, r"keep_apart names --teal and --nowhere", space)

    def test_the_colour_checks_bands(self):
        b = check_palette.band
        self.assertEqual([b(39.99), b(40), b(344.99), b(345), b(0)], ["red", None, None, "red", "red"])
        self.assertEqual([b(219.99), b(220), b(279.99), b(280)], [None, "blue", "blue", None])
        self.assertEqual(check_palette.hue_class(DEFAULTS["--rose"], 0.08), "red")
        self.assertEqual(check_palette.hue_class(DEFAULTS["--cyan"], 0.08), None)

    def test_the_bands_are_the_colour_checks(self):
        src = (check_palette.ROOT / "tools" / "check_colours.cjs").read_text(encoding="utf-8")
        m = re.search(r"if \(H >= (\d+) \|\| H < (\d+)\) return \"red\";\s*if \(H >= (\d+) && H < (\d+)\) return \"blue\";", src)
        self.assertIsNotNone(m)
        self.assertEqual([int(x) for x in m.groups()], [check_palette.RED_FROM, check_palette.RED_TO, check_palette.BLUE_FROM, check_palette.BLUE_TO])
        floors = {float(x) for x in re.findall(r"\bhue\([^,()]+,\s*(0\.\d+)\)", src)}
        self.assertEqual(min(floors), check_palette.MIN_CHROMA)

    # Defaults and repeats.
    def test_default_must_be_default_axis(self):
        self.fails(with_entries([default("2027-03-01", axis_rest=SPACE["axis_rest"]["default"] + 1)]), r"must be the default palette")

    def test_default_must_be_default_colours(self):
        e = default("2027-03-01"); e["colours"]["--teal"] = turned("--teal", 1.5, 2.6)
        self.fails(with_entries([e]), r"must be the default palette")

    def test_a_repeat_within_the_window(self):
        a = glion("2027-03-01", teal=turned("--teal", 1.5, 2.6))
        c = copy.deepcopy(a); c["date"] = (datetime.date(2027, 3, 1) + datetime.timedelta(days=SPACE["repeats"]["window_days"])).isoformat()
        self.fails(with_entries([a, c]), r"repeats the palette of 2027-03-01")

    def test_a_repeat_of_a_day_with_no_entry(self):
        # The day before has no entry, so it showed the default palette; a Glion entry may not repeat it.
        self.fails(with_entries([glion("2027-03-02")]), r"repeats the palette of 2027-03-01 \(the default, shown on a day with no entry\)")

    def test_a_repeat_after_the_window(self):
        a = glion("2027-03-01", teal=turned("--teal", 1.5, 2.6))
        c = copy.deepcopy(a); c["date"] = (datetime.date(2027, 3, 1) + datetime.timedelta(days=SPACE["repeats"]["window_days"] + 1)).isoformat()
        self.passes(with_entries([a, c]))

    # The space and the page.
    def test_space_out_of_step_with_the_page(self):
        space = copy.deepcopy(SPACE); space["hues"]["--teal"]["default"] = "#0d8a71"
        self.fails(PAGE, r"isn't the page's :root value", space)

    def test_a_hard_coded_copy(self):
        self.fails(PAGE.replace("</body>", "<i style=\"color:#0d8a70\"></i></body>"), r"--teal's default #0d8a70 appears 2 times")

    def test_a_hard_coded_copy_in_upper_case(self):
        self.fails(PAGE.replace("</body>", "<i style=\"color:#0D8A70\"></i></body>"), r"--teal's default #0d8a70 appears 2 times")

    def test_an_rgb_copy(self):
        self.fails(PAGE.replace("</body>", '<i style="background:rgb(13, 138, 112)"></i></body>'), r"--teal's default #0d8a70 is written as rgb\(\)")

    def test_an_rgba_copy(self):
        self.fails(PAGE.replace("</body>", '<i style="background:rgba(13,138,112,.5)"></i></body>'), r"--teal's default #0d8a70 is written as rgb\(\)")

    def test_a_dark_mode_redefinition(self):
        m = re.search(r"@media \(prefers-color-scheme:\s*dark\)\s*\{\s*:root\{", PAGE)
        self.assertIsNotNone(m)
        self.fails(PAGE[:m.end()] + "--teal:#3fb89c;" + PAGE[m.end():], r"--teal is declared 2 times")

    def test_a_declaration_the_reader_cant_override(self):
        for imp in (" !important", " !IMPORTANT", " ! important", " !\\69mportant", " /*c*/ !important", " !/**/important"):
            self.fails(PAGE.replace("--cyan:#1b7f8c", "--cyan:#1b7f8c" + imp, 1), r"--cyan is declared !important")
        prop = "{syntax:'<color>';inherits:false;initial-value:#1b7f8d}"
        for at in ("@property --cyan", "@PROPERTY --cyan", "@property\n--cyan", "@property --\\63 yan", "@property/**/--cyan"):
            self.fails(PAGE.replace("</style>", at + prop + "</style>", 1), r"--cyan is registered with @property")
        self.fails(PAGE.replace("</head>", "<style>@property --cyan" + prop + "</style></head>", 1), r"--cyan is registered with @property")
        # A second declaration, however it is written, in a later stylesheet or in a style attribute.
        for decl in ("body{--\\63 yan:#1b7f8d}", "body{--cyan/**/:#1b7f8d}", ".roles{--cyan /* x */ :#1b7f8d}", "body{--CYAN:#1b7f8d}"):
            page = PAGE.replace("</style>", decl + "</style>", 1)
            if "CYAN" in decl:
                self.assertFalse(any("--cyan is declared 2 times" in p for p in self.found(page)))  # a different name: custom properties are case-sensitive
            else:
                self.fails(page, r"--cyan is declared 2 times in the page's CSS")
        self.fails(PAGE.replace('<div class="roles sat">', '<div class="roles sat" style="--cyan:#1b7f8d">', 1), r"--cyan is declared 2 times in the page's CSS")
        # Only the first :root block sets where the axis rests.
        for decl in (".roles{--t:1.3}", ".roles{--t/**/:1.3}", "html{--temp:.5}"):
            self.fails(PAGE.replace("</style>", decl + "</style>", 1), r"--(t|temp) is declared 2 times in the page's CSS")
        self.fails(PAGE.replace("--t:.5;", "--t:.5 !important;", 1), r"--t is declared !important")
        # Declared once, but not in the first :root block: its uses would not see the reader's value.
        self.fails(PAGE.replace("--cyan:#1b7f8c;", "", 1).replace("</style>", "body{--cyan:#1b7f8c}</style>", 1),
                   r"the space's default for --cyan \(#1b7f8c\) isn't the page's :root value \(None\)")
        self.fails(PAGE.replace("--t:.5;", "", 1).replace("</style>", "body{--t:.5;}</style>", 1), r"its :root --t, None")
        self.fails(PAGE.replace("--temp:.125;", "", 1), r"--temp is declared 0 times in the page's CSS")
        # A declaration written anywhere else in the page, a script included, is counted too.
        self.fails(PAGE.replace("</body>", '<script>document.documentElement.style.cssText+=";--cyan:#1b7f8d"</script></body>', 1),
                   r"--cyan is declared 2 times outside the schedule")

    def test_the_axis_default_is_the_pages(self):
        self.fails(PAGE.replace("--t:.5;", "--t:.505;", 1), r"its :root --t, 50\.5")
        self.fails(PAGE.replace("</script>", 'x=getAttribute("data-axis-rest")||50);</script>', 1) if False else
                   PAGE.replace('getAttribute("data-axis-rest")||50)', 'getAttribute("data-axis-rest")||50); var y=el.getAttribute("data-axis-rest")||56)', 1),
                   r"the axis script's fallback, None")
        space = copy.deepcopy(SPACE); space["axis_rest"]["default"] = 56
        self.fails(PAGE, r"the space's axis_rest default \(56\) isn't where the page rests without an entry", space)
        self.fails(PAGE.replace("--t:.5;", "--t:.56;", 1), r"axis_rest default \(50\) isn't where the page rests without an entry \(its :root --t, 56")
        self.fails(PAGE.replace('getAttribute("data-axis-rest")||50)', 'getAttribute("data-axis-rest")||56)', 1), r"the axis script's fallback, 56")

    def test_a_redefinition_in_a_rule(self):
        self.fails(PAGE.replace("</style>", ".vcard{--cyan:#1b7f8d}</style>", 1), r"--cyan is declared 2 times")

    def test_the_schedule_after_the_reader(self):
        s = span(); r0, r1 = reader_span()
        page = PAGE[:s[0]] + PAGE[s[3]:]
        r0, r1 = reader_span(page)
        self.fails(page[:r1] + element() + page[r1:], r"doesn't end before the palette reader begins")

    def test_the_reader_at_the_end_of_the_body(self):
        r0, r1 = reader_span()
        reader = PAGE[r0:r1]
        self.fails((PAGE[:r0] + PAGE[r1:]).replace("</body>", reader + "</body>"), r"the palette reader isn't in the page's head")

    def test_no_reader(self):
        r0, r1 = reader_span()
        self.fails(PAGE[:r0] + "<!-- " + PAGE[r0:r1].replace("<script>", "").replace("</script>", "").replace("--", "- -") + " -->" + PAGE[r1:],
                   r"has 0 scripts holding `var drifting=`")

    def test_the_schedule_in_a_template(self):
        s = span()
        self.fails(PAGE[:s[0]] + "<template>" + element() + "</template>" + PAGE[s[3]:], r"inside a <template> or <noscript>")

    def test_a_schedule_a_browser_reads_on_past(self):
        self.fails(with_text('{"space": "palette/space.json", "entries": []}</scriptx>'), r"a browser doesn't end it at")

    def test_a_comment_form_read_differently(self):
        self.fails(PAGE.replace("<head>", "<head><![CDATA[ x ]]>", 1), r"comment form browsers and Python's parser read differently")

    def test_a_style_with_the_id(self):
        self.fails(PAGE.replace('<script type="application/json" id="palette-schedule">', '<style type="application/json" id="palette-schedule">', 1)
                   .replace('"chosen_by": "default"}\n]}\n</script>', '"chosen_by": "default"}\n]}\n</style>', 1), r'must be a <script type="application/json">')

    def test_a_repeated_id_attribute(self):
        # A browser keeps an attribute's first value.
        tag = '<script type="application/json" id="palette-schedule">'
        self.passes(PAGE.replace(tag, '<script type="application/json" id="palette-schedule" id="other">', 1))
        self.fails(PAGE.replace(tag, '<script type="application/json" id="other" id="palette-schedule">', 1), r"has 0 elements with the id palette-schedule")

    def test_two_readers(self):
        r0, r1 = reader_span()
        self.fails(PAGE[:r1] + PAGE[r0:r1] + PAGE[r1:], r"has 2 scripts holding `var drifting=`")

    def test_the_readers_own_rules(self):
        # The band must be the reader's own, not a string elsewhere in the page.
        page = PAGE.replace(', band=[44,56];', ';', 1).replace("</body>", "<!-- band=[44,56] --></body>")
        self.fails(page, r"doesn't limit the axis rest")

    def test_the_reader_sets_other_names(self):
        self.fails(PAGE.replace('var drifting=["--amber",', 'var drifting=["--ink","--amber",'), r"the page's reader sets")

    def test_the_reader_has_another_band(self):
        self.fails(PAGE.replace("band=[44,56]", "band=[0,100]"), r"doesn't limit the axis rest")

    def test_the_reader_reads_another_element(self):
        self.fails(PAGE.replace('getElementById("palette-schedule")', 'getElementById("other")'), r"doesn't read the schedule by its id")

    def test_the_readers_start_tag(self):
        # Only a bare <script> runs at once as a classic script; a module runs after the page's main script.
        r0, _r1 = reader_span()
        for tag in ('<script type="module">', '<script type="text/plain">', "<script nomodule>", "<script defer>", "<SCRIPT>"):
            self.fails(PAGE[:r0] + tag + PAGE[r0 + len("<script>"):], r"the palette reader's start tag is .*it must be a bare <script>", only="bare <script>")

    def test_a_self_closing_raw_text_tag_before_the_reader(self):
        # Python's parser closes <style/> at once; a browser reads on to </style>, past the reader.
        s = span()
        for tag in ("<style/>", "<title/>", "<noframes/>", "<textarea/>", "<xmp/>", "<iframe/>", "<noembed/>", "<noscript/>", "<plaintext/>"):
            self.fails(PAGE.replace("<head>", "<head>" + tag, 1), rf"a self-closing <{tag[1:-2]}/> before the palette reader ends")
        self.fails(PAGE[:s[0]] + "<script/>" + PAGE[s[0]:], r"a self-closing <script/> before the palette reader ends")
        # After the reader, it can't stop the reader running.
        self.assertFalse(any("self-closing" in p for p in self.found(PAGE.replace("</body>", "<svg><title/></svg></body>"))))

    def test_an_axis_rest_in_the_markup(self):
        # The page's main script reads the attribute; only the reader may set it, within its band.
        self.fails(PAGE.replace("<html ", '<html data-axis-rest="100" ', 1), r"markup sets data-axis-rest on <html>")
        self.fails(PAGE.replace("</body>", '<i data-axis-rest="56"></i></body>'), r"markup sets data-axis-rest on <i>")

    def test_the_schedule_in_a_noscript(self):
        s = span()
        self.fails(PAGE[:s[0]] + "<noscript>" + element() + "</noscript>" + PAGE[s[3]:], r"inside a <template> or <noscript>")

    def test_the_reader_in_a_template_or_noscript(self):
        r0, r1 = reader_span()
        for wrap in ("template", "noscript"):
            self.fails(PAGE[:r0] + f"<{wrap}>" + PAGE[r0:r1] + f"</{wrap}>" + PAGE[r1:], r"the palette reader isn't in the page's head")

    def test_the_schedules_type_as_the_reader_reads_it(self):
        # The reader compares el.type, which keeps the attribute's spelling, so both refuse every other one.
        self.fails(PAGE.replace('<script type="application/json" id="palette-schedule">', '<script type="Application/JSON" id="palette-schedule">', 1),
                   r'must be a <script type="application/json">')

    def test_the_reader_has_another_band_end(self):
        self.fails(PAGE.replace("band=[44,56]", "band=[44,57]"), r"doesn't limit the axis rest")
        self.fails(PAGE.replace("band=[44,56]", "band=[43,56]"), r"doesn't limit the axis rest")

    def test_an_end_tag_a_browser_reads_on_past(self):
        # A browser ends a script only at "</script" followed by tab, LF, FF, CR, space, "/" or ">".
        for after in ("\u00a0", "\x0b", "x"):
            self.fails(with_text('{"space": "palette/space.json", "entries": []}</script' + after + '"'), r"a browser doesn't end it at")

    def test_no_comment_opener_in_a_script_before_the_reader(self):
        self.fails(PAGE.replace("<head>", "<head><script>/*<!--<script>*/</script>", 1), r'a script before the palette reader ends holds "<!--"')

    def test_the_schedules_end_tag_as_a_browser_reads_it(self):
        # ASCII letters in any case end it, as in the parser and a browser; other letters don't.
        page = with_entries([glion("2027-03-01", teal=turned("--teal", 1.5, 2.6))])
        s = span(page)
        upper = page[:s[2]] + "</SCRIPT>" + page[s[2] + len("</script>"):]
        self.assertEqual(check_palette.problems(upper, SPACE), [])
        for odd in ("</ſcript>", "</scrİpt>"):
            self.fails(page[:s[2]] + odd + page[s[2]:], r"isn't JSON")

    def test_a_letter_that_lengthens_when_lowered(self):
        # "İ".lower() is two code points; the schedule must still be found where it is.
        self.assertEqual(len("İ".lower()), 2)
        self.passes(PAGE.replace("<title>", "<title>İİ ", 1))
        self.passes(with_entries([glion("2027-03-01", teal=turned("--teal", 1.5, 2.6))], PAGE.replace("<title>", "<title>İ ", 1)))

    def test_a_bang_comment_end(self):
        self.fails(PAGE.replace("<head>", "<head><!-- x --!>", 1), r"comment form browsers and Python's parser read differently")


class Base(unittest.TestCase):
    TODAY = datetime.date(2027, 3, 5)

    def test_a_base_without_a_schedule(self):
        s = span()
        base = PAGE[:s[0]] + PAGE[s[3]:]
        self.assertEqual(check_palette.base_problems(with_entries([default("2027-03-05"), default("2027-03-06")]), base, self.TODAY, SPACE), [])
        found = check_palette.base_problems(with_entries([glion("2027-03-05", teal=turned("--teal", 1.5, 2.6))]), base, self.TODAY, SPACE)
        self.assertTrue(any("today's entry would be added" in f for f in found), found)

    def test_a_base_with_todays_palette(self):
        base = with_entries([glion("2027-03-05", teal=turned("--teal", 1.5, 2.6))])
        self.assertEqual(check_palette.base_problems(base, base, self.TODAY, SPACE), [])
        found = check_palette.base_problems(with_entries([default("2027-03-05")]), base, self.TODAY, SPACE)
        self.assertTrue(any("today's entry would be changed" in f for f in found), found)
        # Tomorrow is free to change.
        self.assertEqual(check_palette.base_problems(with_entries([base_e for base_e in json.loads(base[span(base)[1]:span(base)[2]])["entries"]] + [default("2027-03-06")]), base, self.TODAY, SPACE), [])

    def test_a_change_to_the_default(self):
        # Neither page has an entry today, but the live page's default isn't the new one: today's palette changes.
        s = span()
        base = (PAGE[:s[0]] + PAGE[s[3]:]).replace("--amber:#9c4f16", "--amber:#9a510d", 1)
        found = check_palette.base_problems(with_entries([]), base, self.TODAY, SPACE)
        self.assertTrue(any("today's palette would be changed by a change to the default palette" in f for f in found), found)
        # A default entry for today is that day's palette as the new page draws it: the old default is still gone.
        found = check_palette.base_problems(with_entries([default("2027-03-05")]), base, self.TODAY, SPACE)
        self.assertTrue(any("today's entry would be added" in f for f in found), found)
        self.assertEqual(check_palette.base_problems(with_entries([]), PAGE[:s[0]] + PAGE[s[3]:], self.TODAY, SPACE), [])
        # So is a change to where the axis rests without an entry.
        resting = (PAGE[:s[0]] + PAGE[s[3]:]).replace("--t:.5;", "--t:.56;", 1)
        found = check_palette.base_problems(with_entries([]), resting, self.TODAY, SPACE)
        self.assertTrue(any("today's palette would be changed by a change to the default palette" in f for f in found), found)

    def test_a_change_to_the_default_with_todays_entry_glions(self):
        # Both pages carry the same Glion entry for today, yet every past day without an entry showed the old default.
        today = glion("2027-03-05", teal=turned("--teal", 1.5, 2.6))
        base = with_entries([today])
        for old, new in (("--amber:#9c4f16", "--amber:#9a510d"), ("--cyan:#1b7f8c", "--cyan:#1b808c")):
            page = with_entries([today], PAGE.replace(old, new, 1))
            found = check_palette.base_problems(page, base, self.TODAY, SPACE)
            self.assertTrue(any("the default palette would change" in f for f in found), found)
        # The default is its axis rest too: moving it alone is refused, even with today's entry on both pages.
        found = check_palette.base_problems(with_entries([today], PAGE.replace("--t:.5;", "--t:.52;", 1)), base, self.TODAY, SPACE)
        self.assertTrue(any("the default palette would change" in f for f in found), found)

    def test_who_chose_a_palette_is_part_of_the_record(self):
        base = with_entries([glion("2027-03-05", teal=turned("--teal", 1.5, 2.6))])
        relabelled = with_entries([glion("2027-03-05", teal=turned("--teal", 1.5, 2.6)) | {"chosen_by": "default"}])
        self.assertTrue(any("today's entry would be changed" in f for f in check_palette.seen_problems(
            check_palette.schedule_entries(base), check_palette.schedule_entries(relabelled), self.TODAY, SPACE)))

    def test_only_the_axis_rest_changes(self):
        base = with_entries([glion("2027-03-05", teal=turned("--teal", 1.5, 2.6)) | {"axis_rest": 52}])
        moved = with_entries([glion("2027-03-05", teal=turned("--teal", 1.5, 2.6)) | {"axis_rest": 50}])
        found = check_palette.base_problems(moved, base, self.TODAY, SPACE)
        self.assertTrue(any("today's entry would be changed" in f for f in found), found)

    def test_an_unreadable_base(self):
        for base in (with_text("{not json"), with_text('{"space": "palette/space.json", "entries": {}}'),
                     PAGE.replace("</head>", element() + "\n</head>")):
            found = check_palette.base_problems(PAGE, base, self.TODAY, SPACE)
            self.assertTrue(any("can't be read" in f for f in found), found)

    def test_main_with_a_base(self):
        with tempfile.TemporaryDirectory() as d:
            page, base = Path(d) / "page.html", Path(d) / "base.html"
            base.write_text(with_entries([glion("2027-03-05", teal=turned("--teal", 1.5, 2.6))]), encoding="utf-8")
            page.write_text(with_entries([default("2027-03-05")]), encoding="utf-8")
            with redirect_stdout(io.StringIO()):
                self.assertEqual(check_palette.main(["x", str(page), str(check_palette.SPACE), "--base", str(base), "--today", "2027-03-05"]), 1)
                self.assertEqual(check_palette.main(["x", str(page), str(check_palette.SPACE), "--base", str(base), "--today", "2027-03-04"]), 0)


class TodayIsUTC(unittest.TestCase):
    # Where a machine's clock says it is still yesterday, the check and the writer still judge by the UTC date.
    def fake_datetime(self):
        class FakeDate(datetime.date):
            @classmethod
            def today(cls):
                return cls(2027, 3, 4)

        class FakeDatetime(datetime.datetime):
            @classmethod
            def now(cls, tz=None):
                return cls(2027, 3, 5, 1, 0, tzinfo=datetime.timezone.utc) if tz is not None else cls(2027, 3, 4, 17, 0)

        return types.SimpleNamespace(date=FakeDate, datetime=FakeDatetime, timezone=datetime.timezone, timedelta=datetime.timedelta)

    def test_main_judges_by_the_utc_date(self):
        fake = self.fake_datetime()
        with tempfile.TemporaryDirectory() as d:
            page, base = Path(d) / "page.html", Path(d) / "base.html"
            base.write_text(with_entries([glion("2027-03-05", teal=turned("--teal", 1.5, 2.6))]), encoding="utf-8")
            page.write_text(with_entries([default("2027-03-05")]), encoding="utf-8")
            out = io.StringIO()
            with mock.patch.object(check_palette, "datetime", fake), redirect_stdout(out):
                self.assertEqual(check_palette.main(["x", str(page), str(check_palette.SPACE), "--base", str(base)]), 1)
            self.assertIn("as of 2027-03-05 UTC", out.getvalue())

    def test_the_writer_judges_by_the_utc_date(self):
        with mock.patch.object(palette_schedule, "datetime", self.fake_datetime()):
            self.assertEqual(palette_schedule._utc_today(), datetime.date(2027, 3, 5))


class Writer(unittest.TestCase):
    TODAY = datetime.date(2027, 3, 5)

    def page_at(self, d, entries):
        p = Path(d) / "index.html"
        p.write_text(with_entries(entries), encoding="utf-8")
        return p

    def entries_of(self, p):
        return palette_schedule.current_entries(p)

    def test_render_round_trips(self):
        entries = [default("2027-03-01"), glion("2027-03-02", rose=turned("--rose", 1.5, 2.6))]
        s = span(with_entries(entries))
        self.assertEqual(json.loads(with_entries(entries)[s[1]:s[2]])["entries"], entries)

    def test_the_writer_refuses_a_failing_schedule(self):
        with tempfile.TemporaryDirectory() as d:
            p = self.page_at(d, [])
            before = p.read_text(encoding="utf-8")
            with self.assertRaises(SystemExit):
                palette_schedule.write([default("2027-03-10", chosen_by="someone")], page_path=p, today=self.TODAY)
            self.assertEqual(p.read_text(encoding="utf-8"), before)

    def test_todays_entry_cant_change(self):
        t = glion("2027-03-05", teal=turned("--teal", 1.5, 2.6))
        with tempfile.TemporaryDirectory() as d:
            p = self.page_at(d, [t])
            for new, word in (([default("2027-03-05")], "changed"), ([], "dropped")):
                with self.assertRaisesRegex(SystemExit, f"today's entry would be {word}, changing a palette visitors have seen"):
                    palette_schedule.write(new, page_path=p, today=self.TODAY)

    def test_todays_entry_added(self):
        with tempfile.TemporaryDirectory() as d:
            p = self.page_at(d, [])
            with self.assertRaisesRegex(SystemExit, r"today's entry would be added, changing a palette visitors have seen"):
                palette_schedule.write([glion("2027-03-05", teal=turned("--teal", 1.5, 2.6))], page_path=p, today=self.TODAY)
            # The default palette for today changes nothing visitors see.
            self.assertEqual(palette_schedule.write([default("2027-03-05")], page_path=p, today=self.TODAY), 1)

    def test_past_entries(self):
        past = glion("2027-03-01", teal=turned("--teal", 1.5, 2.6))
        with tempfile.TemporaryDirectory() as d:
            p = self.page_at(d, [past, default("2027-03-02")])
            with self.assertRaisesRegex(SystemExit, r"the entry for 2027-03-01 would be dropped"):
                palette_schedule.write([default("2027-03-02")], page_path=p, today=self.TODAY)
            with self.assertRaisesRegex(SystemExit, r"the entry for 2027-03-01 would be changed"):
                palette_schedule.write([glion("2027-03-01", teal=turned("--teal", 2.7, 3.5)), default("2027-03-02")], page_path=p, today=self.TODAY)
            with self.assertRaisesRegex(SystemExit, r"the entry for 2027-03-03 would be added"):
                palette_schedule.write([past, default("2027-03-02"), glion("2027-03-03", sage=turned("--sage", 1.5, 2.6))], page_path=p, today=self.TODAY)
            # A past default entry may go: that day showed the default either way.
            self.assertEqual(palette_schedule.write([past, default("2027-03-06")], page_path=p, today=self.TODAY), 2)

    def test_a_drop_that_would_hide_a_repeat(self):
        x = glion("2027-03-01", teal=turned("--teal", 1.5, 2.6))
        again = copy.deepcopy(x); again["date"] = "2027-03-07"
        with tempfile.TemporaryDirectory() as d:
            p = self.page_at(d, [x] + [default(f"2027-03-0{i}") for i in (2, 3, 4, 5)])
            with self.assertRaises(SystemExit):
                palette_schedule.write([default(f"2027-03-0{i}") for i in (5, 6)] + [again], page_path=p, today=self.TODAY)

    def test_default_overwrites_its_days(self):
        g = glion("2027-03-07", teal=turned("--teal", 1.5, 2.6))
        entries = palette_schedule.with_defaults([g], "2027-03-06", 3, SPACE)
        self.assertEqual(entries[1], default("2027-03-07"))

    def test_default_adds_and_keeps_the_rest(self):
        kept = glion("2027-03-09", teal=turned("--teal", 1.5, 2.6))
        entries = palette_schedule.with_defaults([kept], "2027-03-06", 3, SPACE)
        self.assertEqual([e["date"] for e in entries], ["2027-03-06", "2027-03-07", "2027-03-08", "2027-03-09"])
        self.assertEqual(entries[-1], kept)

    def test_the_default_command(self):
        # `default START DAYS` through main(): the default palette on its days, every other entry kept.
        kept = glion("2027-03-09", teal=turned("--teal", 1.5, 2.6))
        with tempfile.TemporaryDirectory() as d:
            p = self.page_at(d, [default("2027-03-06"), kept])
            self.assertEqual(self.entries_of(p), [default("2027-03-06"), kept])
            with redirect_stdout(io.StringIO()):
                self.assertEqual(palette_schedule.main(["x", "default", "2027-03-06", "3"], page_path=p, today=self.TODAY), 0)
            self.assertEqual(self.entries_of(p), [default("2027-03-06"), default("2027-03-07"), default("2027-03-08"), kept])
        # Today (by the date given) already shows a Glion palette: `default` over it would change what visitors see.
        with tempfile.TemporaryDirectory() as d:
            p = self.page_at(d, [glion("2027-03-05", teal=turned("--teal", 1.5, 2.6))])
            with redirect_stdout(io.StringIO()), self.assertRaisesRegex(SystemExit, "today's entry would be changed"):
                palette_schedule.main(["x", "default", "2027-03-05", "1"], page_path=p, today=self.TODAY)

    def test_the_set_command(self):
        kept = glion("2027-03-05", teal=turned("--teal", 1.5, 2.6)) | {"axis_rest": 52}
        with tempfile.TemporaryDirectory() as d:
            p = self.page_at(d, [kept])
            f = Path(d) / "entries.json"
            f.write_text(json.dumps([kept, default("2027-03-06")]), encoding="utf-8")
            with redirect_stdout(io.StringIO()):
                self.assertEqual(palette_schedule.main(["x", "set", str(f)], page_path=p, today=self.TODAY), 0)
            self.assertEqual(self.entries_of(p), [kept, default("2027-03-06")])
            # Today's entry with only its axis rest moved is a change visitors would see.
            f.write_text(json.dumps([kept | {"axis_rest": 50}]), encoding="utf-8")
            with redirect_stdout(io.StringIO()), self.assertRaisesRegex(SystemExit, "today's entry would be changed"):
                palette_schedule.main(["x", "set", str(f)], page_path=p, today=self.TODAY)

    def test_default_needs_a_day(self):
        for days in (0, -3):
            with self.assertRaises(SystemExit):
                palette_schedule.default_entries("2027-03-06", days, SPACE)

    def test_turn_keeps_the_default(self):
        for k, v in DEFAULTS.items():
            self.assertEqual(palette_schedule.turn(v, 0), v, k)

    def test_turn_keeps_chroma_where_the_gamut_allows(self):
        x = palette_schedule.turn(DEFAULTS["--teal"], 2)
        self.assertLess(abs(check_palette.oklch(x)[1] - check_palette.oklch(DEFAULTS["--teal"])[1]), 0.003)

    def test_turn_gives_up_only_the_chroma_the_gamut_needs(self):
        # Where sRGB ends, turn() lowers chroma no more than a fine search says it must, within its
        # 0.002 step and the search's own 0.0005 (at most 0.0022 short in these cases, measured).
        for name, deg in (("--amber", 9), ("--amber", 27), ("--rust", 27), ("--teal", 9), ("--teal", 18)):
            L0, C0, H0 = check_palette.oklch(DEFAULTS[name]); y0 = check_palette.luminance(DEFAULTS[name]); H = (H0 + deg) % 360
            C = C0
            while C > 0:
                lo, hi = 0.0, 1.0
                for _ in range(60):
                    mid = (lo + hi) / 2
                    lo, hi = (mid, hi) if palette_schedule._y(palette_schedule._from_oklch(mid, C, H, clip=False)) < y0 else (lo, mid)
                if palette_schedule._from_oklch(hi, C, H) is not None:
                    break
                C -= 0.0005
            got = check_palette.oklch(palette_schedule.turn(DEFAULTS[name], deg))[1]
            self.assertGreater(got, C - 0.003, (name, deg))

    def test_turn_lands_near_the_hue_it_aims_at(self):
        for name, d in DEFAULTS.items():
            H0 = check_palette.oklch(d)[2]
            for deg in (-20, -7.5, 4, 12.5, 25):
                x = palette_schedule.turn(d, deg)
                self.assertLess(check_palette.hue_gap(check_palette.oklch(x)[2], (H0 + deg) % 360), 1.2, (name, deg))
                self.assertLess(abs(check_palette.luminance(x) / check_palette.luminance(d) - 1), palette_schedule.LUMINANCE_SLACK + 0.0005)

    def test_turn_lands_within_the_bound_the_readme_gives(self):
        # palette/README.md: turn() lands up to about 1.9 degrees from the hue it aims at (--cyan with its chroma
        # raised), about 1.4 for --teal and about 1 for the others, and within 0.6% of the luminance. Sampled
        # across the space (every degree within 30, and chroma moved by up to 0.03 either way, in steps of
        # 0.005), with the worst case a finer search found for --cyan.
        bound = {"--cyan": 1.9, "--teal": 1.4}
        samples = [(name, deg, j * 0.005) for name in DEFAULTS for deg in range(-30, 31) for j in range(-6, 7)]
        samples.append(("--cyan", -18.2855, -0.02455))
        for name, deg, less in samples:
            d = DEFAULTS[name]
            x = palette_schedule.turn(d, deg, less)
            miss = check_palette.hue_gap(check_palette.oklch(x)[2], (check_palette.oklch(d)[2] + deg) % 360)
            self.assertLess(miss, bound.get(name, 1.0), (name, deg, less, x))
            self.assertLessEqual(abs(check_palette.luminance(x) / check_palette.luminance(d) - 1), palette_schedule.LUMINANCE_SLACK, (name, deg, less, x))

    def test_turn_lands_near_its_hue_at_the_gamuts_edge(self):
        # Where sRGB makes it lower chroma, turn() still picks by hue among the colours at the chroma it keeps.
        H0 = check_palette.oklch(DEFAULTS["--amber"])[2]
        for deg in (12, 13, 27):
            x = palette_schedule.turn(DEFAULTS["--amber"], deg)
            self.assertLess(check_palette.hue_gap(check_palette.oklch(x)[2], (H0 + deg) % 360), 0.75, deg)

    def test_turn_refuses_no_chroma(self):
        with self.assertRaises(ValueError):
            palette_schedule.turn(DEFAULTS["--teal"], 5, less_chroma=0.2)


if __name__ == "__main__":
    unittest.main()
