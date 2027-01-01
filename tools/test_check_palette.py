"""Tests for tools/check_palette.py: the page's own schedule passes, and
schedules broken on purpose, one rule at a time, are refused.

    python3 -B -m unittest discover -s tools
"""
import copy
import json
import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_palette  # noqa: E402
import palette_schedule  # noqa: E402

PAGE = check_palette.PAGE.read_text(encoding="utf-8")
SPACE = json.loads(check_palette.SPACE.read_text(encoding="utf-8"))


def with_entries(entries, page=PAGE):
    m = check_palette.SCHEDULE_TAG.search(page)
    return page[:m.start(1)] + palette_schedule.render(entries) + page[m.end(1):]


def default(date, **kw):
    e = {"date": date, "axis_rest": SPACE["axis_rest"]["default"],
         "colours": {k: v["default"] for k, v in SPACE["hues"].items()}, "chosen_by": "default"}
    e.update(kw)
    return e


def turned(name, degrees, date="2027-03-01"):
    """A Glion entry with one colour turned by `degrees` at its own luminance."""
    e = default(date, chosen_by="glion")
    e["colours"][name] = rotate(SPACE["hues"][name]["default"], degrees)
    return e


def rotate(hexv, degrees, less_chroma=0.0):
    return palette_schedule.turn(hexv, degrees, less_chroma)


class ThePage(unittest.TestCase):
    def test_the_page_passes(self):
        self.assertEqual(check_palette.problems(PAGE, SPACE), [])

    def test_the_schedule_is_in_the_head_once(self):
        self.assertEqual(len(check_palette.SCHEDULE_TAG.findall(PAGE)), 1)

    def test_a_small_turn_passes(self):
        self.assertEqual(check_palette.problems(with_entries([turned("--teal", 2)]), SPACE), [])

    def test_the_default_palette_is_the_pages(self):
        root = check_palette.root_defaults(PAGE)
        for k, v in SPACE["hues"].items():
            self.assertEqual(root[k], v["default"], k)


class Broken(unittest.TestCase):
    def fails(self, page, pattern, space=SPACE):
        found = check_palette.problems(page, space)
        self.assertTrue(any(re.search(pattern, p) for p in found), f"expected {pattern!r} in {found}")

    def test_no_schedule(self):
        self.fails(check_palette.SCHEDULE_TAG.sub("", PAGE), r"has 0 palette schedules")

    def test_two_schedules(self):
        m = check_palette.SCHEDULE_TAG.search(PAGE)
        self.fails(PAGE.replace("</head>", m.group(0) + "\n</head>"), r"has 2 palette schedules")

    def test_schedule_outside_the_head(self):
        m = check_palette.SCHEDULE_TAG.search(PAGE)
        page = PAGE[:m.start()] + PAGE[m.end():]
        self.fails(page.replace("</body>", m.group(0) + "\n</body>"), r"isn't in the page's head")

    def test_not_json(self):
        m = check_palette.SCHEDULE_TAG.search(PAGE)
        self.fails(PAGE[:m.start(1)] + "{not json" + PAGE[m.end(1):], r"isn't JSON")

    def test_wrong_space(self):
        m = check_palette.SCHEDULE_TAG.search(PAGE)
        self.fails(PAGE[:m.start(1)] + json.dumps({"space": "elsewhere.json", "entries": []}) + PAGE[m.end(1):], r"names the space")

    def test_extra_key(self):
        e = default("2027-03-01"); e["note"] = "x"
        self.fails(with_entries([e]), r"needs exactly the keys")

    def test_bad_date(self):
        self.fails(with_entries([default("2027-02-30")]), r"isn't a date")

    def test_dates_must_rise(self):
        self.fails(with_entries([default("2027-03-02"), default("2027-03-01")]), r"must rise strictly")

    def test_chosen_by(self):
        self.fails(with_entries([default("2027-03-01", chosen_by="someone")]), r"chosen_by must be")

    def test_axis_out_of_range(self):
        self.fails(with_entries([default("2027-03-01", axis_rest=SPACE["axis_rest"]["max"] + 1, chosen_by="glion")]), r"axis_rest .* isn't a whole number")

    def test_axis_not_whole(self):
        self.fails(with_entries([default("2027-03-01", axis_rest=50.5, chosen_by="glion")]), r"isn't a whole number")

    def test_a_missing_colour(self):
        e = default("2027-03-01", chosen_by="glion"); del e["colours"]["--sage"]
        self.fails(with_entries([e]), r"colours must name exactly")

    def test_a_fixed_colour_is_refused(self):
        e = default("2027-03-01", chosen_by="glion"); e["colours"]["--ink"] = "#000000"
        self.fails(with_entries([e]), r"colours must name exactly")

    def test_upper_case_hex(self):
        e = default("2027-03-01", chosen_by="glion"); e["colours"]["--teal"] = "#0D8A70"
        self.fails(with_entries([e]), r"isn't a colour written #rrggbb")

    def test_luminance_change(self):
        e = default("2027-03-01", chosen_by="glion"); e["colours"]["--teal"] = "#000000"
        self.fails(with_entries([e]), r"changes luminance")

    def test_too_far_a_turn(self):
        far = SPACE["hue_rules"]["max_offset_deg"] + 3
        # Walk there in allowed steps, so only the offset rule fails.
        step = SPACE["hue_rules"]["max_step_deg"]
        entries, t, day = [], 0, 1
        while t < far:
            t = min(t + step, far)
            entries.append(turned("--teal", t, f"2027-03-{day:02d}")); day += 1
        self.fails(with_entries(entries), r"past max_offset_deg")

    def test_chroma_change(self):
        e = default("2027-03-01", chosen_by="glion")
        e["colours"]["--amber"] = rotate(SPACE["hues"]["--amber"]["default"], 0, SPACE["hue_rules"]["max_chroma_change"] + 0.02)
        found = check_palette.problems(with_entries([e]), SPACE)
        self.assertTrue(any("past max_chroma_change" in p for p in found), found)
        self.assertFalse(any("luminance" in p or "max_offset_deg" in p for p in found), found)

    def test_too_big_a_step(self):
        self.fails(with_entries([turned("--cyan", SPACE["hue_rules"]["max_step_deg"] + 2)]), r"from the day before, past max_step_deg")

    def test_step_back_to_default_after_the_last_entry(self):
        # One day turned by nearly a full step (eight-bit colours land within a degree), then nothing:
        # the day after shows the default, one step back. Allowed.
        self.assertEqual(check_palette.problems(with_entries([turned("--cyan", SPACE["hue_rules"]["max_step_deg"] - 1)]), SPACE), [])

    def test_step_into_a_gap(self):
        # Two steps' worth on consecutive days, then a gap: the day after drops back to the default in one big step.
        s = SPACE["hue_rules"]["max_step_deg"]
        self.fails(with_entries([turned("--cyan", s, "2027-03-01"), turned("--cyan", 2 * s, "2027-03-02")]), r"2027-03-03: --cyan turns")

    def test_axis_step(self):
        a = SPACE["axis_rest"]["default"] + SPACE["axis_rest"]["max_step"] + 1
        self.fails(with_entries([default("2027-03-01", axis_rest=a, chosen_by="glion")]), r"the axis moves")

    def test_default_must_be_default(self):
        self.fails(with_entries([default("2027-03-01", axis_rest=SPACE["axis_rest"]["default"] + 1)]), r"must be the default palette")

    def test_a_repeat(self):
        a = turned("--teal", 2, "2027-03-01")
        b = turned("--teal", 0, "2027-03-02")
        c = copy.deepcopy(a); c["date"] = "2027-03-03"
        self.fails(with_entries([a, b, c]), r"repeats the palette of 2027-03-01")

    def test_space_out_of_step_with_the_page(self):
        space = copy.deepcopy(SPACE); space["hues"]["--teal"]["default"] = "#0d8a71"
        self.fails(PAGE, r"isn't the page's :root value", space)

    def test_a_hard_coded_copy(self):
        self.fails(PAGE.replace("</body>", "<i style=\"color:#0d8a70\"></i></body>"), r"--teal's default #0d8a70 appears 2 times")

    def test_the_reader_sets_other_names(self):
        self.fails(PAGE.replace('var drifting=["--amber",', 'var drifting=["--ink","--amber",'), r"the page's reader sets")


class Writer(unittest.TestCase):
    def test_render_round_trips(self):
        entries = [default("2027-03-01"), turned("--rose", 2, "2027-03-02")]
        page = with_entries(entries)
        self.assertEqual(json.loads(check_palette.SCHEDULE_TAG.search(page).group(1))["entries"], entries)

    def test_the_writer_refuses_a_failing_schedule(self):
        import tempfile
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "index.html"
            p.write_text(PAGE, encoding="utf-8")
            with self.assertRaises(SystemExit):
                palette_schedule.write([default("2027-03-01", chosen_by="someone")], page_path=p)
            self.assertEqual(p.read_text(encoding="utf-8"), PAGE)


if __name__ == "__main__":
    unittest.main()
