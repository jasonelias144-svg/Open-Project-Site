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
import unittest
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
             for dr in range(-2, 3) for dg in range(-2, 3) for db in range(-2, 3)]
    return min(cands, key=lambda x: abs(check_palette.luminance(x) - y) / y + 0.002 * check_palette.hue_gap(check_palette.oklch(x)[2], H))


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
        for name in ("--teal", "--rose"):
            for factor in (1.006, 0.994):
                x = at_luminance(name, factor)
                self.assertLess(abs(check_palette.luminance(x) / check_palette.luminance(DEFAULTS[name]) - 1), RULES["luminance_tolerance"])
                self.passes(with_entries([glion("2027-03-01", **{name[2:]: x})]))

    def test_luminance_just_outside(self):
        for name in ("--teal", "--rose"):
            for factor, sign in ((1.013, r"\+"), (0.987, "-")):
                x = at_luminance(name, factor)
                change = abs(check_palette.luminance(x) / check_palette.luminance(DEFAULTS[name]) - 1)
                self.assertTrue(RULES["luminance_tolerance"] < change < 1.5 * RULES["luminance_tolerance"], change)
                self.fails(with_entries([glion("2027-03-01", **{name[2:]: x})]), rf"{name} {x} changes luminance by {sign}1\.[0-9]", only="changes luminance")

    # Hue, chroma and the red-and-blue bands.
    def test_too_far_a_turn(self):
        # Rose, turned away from red's neighbours, meets no other rule on the way.
        out, back = walk("--rose", RULES["max_offset_deg"] + 0.9)
        self.assertTrue(RULES["max_offset_deg"] < max(abs(offset("--rose", x)) for x in out) <= RULES["max_offset_deg"] + 0.9)
        self.fails(with_entries(dated((out, back), "--rose")), r"past max_offset_deg", only="past max_offset_deg")

    def test_a_turn_just_inside(self):
        out, back = walk("--rose", RULES["max_offset_deg"] - 1)
        self.assertGreater(max(abs(offset("--rose", x)) for x in out), RULES["max_offset_deg"] - 3)
        self.passes(with_entries(dated((out, back), "--rose")))

    def test_too_big_a_step(self):
        x = turned("--sage", RULES["max_step_deg"] + 0.3, RULES["max_step_deg"] + 0.9)
        self.fails(with_entries([glion("2027-03-01", sage=x)]), r"from the day before, past max_step_deg", only="max_step_deg")

    def test_a_step_just_inside(self):
        self.passes(with_entries([glion("2027-03-01", sage=turned("--sage", RULES["max_step_deg"] - 0.9, RULES["max_step_deg"] - 0.3))]))

    def test_the_step_into_the_first_entry(self):
        # Too far a first day, then a day back within a step: only the step into the first entry fails.
        s = RULES["max_step_deg"]
        far = turned("--sage", s + 0.3, 2 * s - 0.2, prefer=min)
        near = turned("--sage", offset("--sage", far) - s + 0.2, s - 0.1)
        self.fails(with_entries(dated([far, near], "--sage")), r"2027-03-01: --sage turns", only="2027-03-01: --sage turns")

    def test_step_back_to_default_after_the_last_entry(self):
        self.passes(with_entries([glion("2027-03-01", cyan=turned("--cyan", 1.5, RULES["max_step_deg"] - 0.3))]))

    def test_step_into_a_gap(self):
        s = RULES["max_step_deg"]
        a = turned("--cyan", 1.5, s - 0.1)
        b = turned("--cyan", s + 0.2, offset("--cyan", a) + s - 0.1)
        self.fails(with_entries(dated([a, b], "--cyan")), r"2027-03-03: --cyan turns", only="2027-03-03")

    def test_chroma_raised(self):
        x = palette_schedule.turn(DEFAULTS["--sage"], 0, -(RULES["max_chroma_change"] + 0.006))
        self.assertGreater(check_palette.oklch(x)[1] - check_palette.oklch(DEFAULTS["--sage"])[1], RULES["max_chroma_change"])
        self.fails(with_entries([glion("2027-03-01", sage=x)]), r"changes chroma by \+")

    def test_chroma_lowered(self):
        x = palette_schedule.turn(DEFAULTS["--amber"], 0, RULES["max_chroma_change"] + 0.006)
        self.fails(with_entries([glion("2027-03-01", amber=x)]), r"changes chroma by -")
        self.assertFalse(any("luminance" in p or "max_offset_deg" in p for p in self.found(with_entries([glion("2027-03-01", amber=x)]))))

    def test_a_chroma_step(self):
        x = palette_schedule.turn(DEFAULTS["--teal"], 0, RULES["max_chroma_step"] + 0.005)
        self.fails(with_entries([glion("2027-03-01", teal=x)]), r"--teal's chroma moves -0\.0", only="chroma moves")

    def test_a_chroma_step_just_inside(self):
        self.passes(with_entries([glion("2027-03-01", teal=palette_schedule.turn(DEFAULTS["--teal"], 0, RULES["max_chroma_step"] - 0.003))]))

    def test_cyan_turned_into_blue(self):
        out, back = walk("--cyan", 13)
        self.assertTrue(any(check_palette.hue_class(x, 0.08) == "blue" for x in out))
        self.fails(with_entries(dated((out, back), "--cyan")), r"--cyan #[0-9a-f]{6} reads as blue", only="reads as")

    def test_amber_turned_into_red(self):
        self.fails(with_entries(dated(walk("--amber", -13), "--amber")), r"--amber #[0-9a-f]{6} reads as red", only="reads as")

    def test_both_chroma_floors(self):
        # With room to lower its chroma, rose keeps its hue but drops below the painted-colour floor:
        # it would no longer read as red where its default does.
        space = copy.deepcopy(SPACE)
        space["hue_rules"]["max_chroma_change"] = space["hue_rules"]["max_chroma_step"] = 0.1
        x = palette_schedule.turn(DEFAULTS["--rose"], 0, 0.07)
        self.assertEqual((check_palette.hue_class(x, 0.04), check_palette.hue_class(x, 0.08)), ("red", None))
        self.fails(with_entries([glion("2027-03-01", rose=x)]), r"reads as neither red nor blue at chroma 0\.08", space)

    def test_rust_kept_from_ochre(self):
        gap = next(p["min_deg"] for p in SPACE["keep_apart"] if (p["a"], p["b"]) == ("--rust", "--ochre"))
        ochre = check_palette.oklch(check_palette.root_defaults(PAGE)["--ochre"])[2]
        room = ochre - check_palette.oklch(DEFAULTS["--rust"])[2] - gap
        out, back = walk("--rust", room + 2)
        self.assertGreater(max(offset("--rust", x) for x in out), room)
        self.fails(with_entries(dated((out, back), "--rust")), r"--rust and --ochre are [0-9.]+° apart in hue, closer than", only="apart in hue")
        out, back = walk("--rust", room - 1.5)
        self.passes(with_entries(dated((out, back), "--rust")))

    def test_teal_and_cyan_never_trade_places(self):
        gap = next(p["min_deg"] for p in SPACE["keep_apart"] if (p["a"], p["b"]) == ("--teal", "--cyan"))
        room = check_palette.hue_gap(check_palette.oklch(DEFAULTS["--teal"])[2], check_palette.oklch(DEFAULTS["--cyan"])[2]) - gap
        out, back = walk("--teal", room + 2)
        self.assertGreater(max(offset("--teal", x) for x in out), room)
        self.fails(with_entries(dated((out, back), "--teal")), r"--teal and --cyan are [0-9.]+° apart in hue", only="apart in hue")
        out, back = walk("--teal", room - 1.5)
        self.passes(with_entries(dated((out, back), "--teal")))

    def test_keep_apart_names_real_colours(self):
        space = copy.deepcopy(SPACE); space["keep_apart"].append({"a": "--teal", "b": "--nowhere", "min_deg": 10})
        self.fails(PAGE, r"keep_apart names --teal and --nowhere", space)

    def test_the_colour_checks_bands(self):
        self.assertEqual(check_palette.hue_class(DEFAULTS["--rose"], 0.08), "red")
        self.assertEqual(check_palette.hue_class(DEFAULTS["--cyan"], 0.08), None)
        self.assertEqual(check_palette.hue_class("#2e3f9a", 0.08), "blue")
        self.assertEqual(check_palette.hue_class("#2e3f9a", 0.5), None)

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

    def test_a_dark_mode_redefinition(self):
        m = re.search(r"@media \(prefers-color-scheme:\s*dark\)\s*\{\s*:root\{", PAGE)
        self.assertIsNotNone(m)
        self.fails(PAGE[:m.end()] + "--teal:#3fb89c;" + PAGE[m.end():], r"--teal is declared 2 times")

    def test_a_redefinition_in_a_rule(self):
        self.fails(PAGE.replace("</style>", ".vcard{--cyan:#1b7f8d}</style>", 1), r"--cyan is declared 2 times")

    def test_the_reader_sets_other_names(self):
        self.fails(PAGE.replace('var drifting=["--amber",', 'var drifting=["--ink","--amber",'), r"the page's reader sets")

    def test_the_reader_has_another_band(self):
        self.fails(PAGE.replace("band=[44,56]", "band=[0,100]"), r"doesn't limit the axis rest")

    def test_the_reader_reads_another_element(self):
        self.fails(PAGE.replace('getElementById("palette-schedule")', 'getElementById("other")'), r"doesn't read the schedule by its id")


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
                with self.assertRaisesRegex(SystemExit, f"today's entry \\(2027-03-05\\) would be {word}"):
                    palette_schedule.write(new, page_path=p, today=self.TODAY)

    def test_todays_entry_cant_be_added(self):
        with tempfile.TemporaryDirectory() as d:
            p = self.page_at(d, [])
            with self.assertRaisesRegex(SystemExit, r"would be added; visitors are seeing the default"):
                palette_schedule.write([default("2027-03-05")], page_path=p, today=self.TODAY)

    def test_a_past_entry_can_be_dropped_not_changed_or_added(self):
        past = default("2027-03-01")
        with tempfile.TemporaryDirectory() as d:
            p = self.page_at(d, [past])
            with self.assertRaisesRegex(SystemExit, r"the entry for 2027-03-01 would be changed"):
                palette_schedule.write([glion("2027-03-01", teal=turned("--teal", 1.5, 2.6))], page_path=p, today=self.TODAY)
            with self.assertRaisesRegex(SystemExit, r"the entry for 2027-03-02 would be added"):
                palette_schedule.write([past, default("2027-03-02")], page_path=p, today=self.TODAY)
            self.assertEqual(palette_schedule.write([default("2027-03-06")], page_path=p, today=self.TODAY), 1)
            self.assertEqual([e["date"] for e in self.entries_of(p)], ["2027-03-06"])

    def test_default_adds_and_keeps_the_rest(self):
        kept = glion("2027-03-09", teal=turned("--teal", 1.5, 2.6))
        entries = palette_schedule.with_defaults([kept], "2027-03-06", 3, SPACE)
        self.assertEqual([e["date"] for e in entries], ["2027-03-06", "2027-03-07", "2027-03-08", "2027-03-09"])
        self.assertEqual(entries[-1], kept)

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

    def test_turn_refuses_no_chroma(self):
        with self.assertRaises(ValueError):
            palette_schedule.turn(DEFAULTS["--teal"], 5, less_chroma=0.2)


if __name__ == "__main__":
    unittest.main()
