# The day's palette

The page can show a different palette each day, chosen within bounds that keep it readable and keep the founder's palette rules. The founder asked for it on 1 January 2027: "Let's just let the colors change over time and we need not fix them ever. Set some Glion to the task." Muse shaped it, and the founder confirmed the shape the same day: "daily drift at about this pace".

> The stone stays; the light changes. (Muse)

## What changes, and what never does

[`space.json`](space.json) is the space of allowed palettes.

- **What may drift:**
  - the hues of seven accent colours: `--amber`, `--rust`, `--coral` and `--rose` (warm), `--teal`, `--cyan` and `--sage` (cool);
  - where the design axis rests when the page opens, a little either side of the midpoint (44 to 56), so the ground stays near-neutral.
- **How the colours turn:** each turns in OKLCH hue within 30° of its default, at most 6° from one day to the next, and keeps its own WCAG luminance to within 1% of its default's. The pace Muse chose, on 1 January, is about 4 to 5° a day, each colour holding its direction for several days, so the change shows by the end of a week; 6° is the ceiling the check enforces, and the pace is the chooser's to keep. Its chroma stays within 0.03 of its default's and moves at most 0.01 a day. It also keeps its reading as red, as blue or as neither, as the rendered colour check reads them, so a palette never puts red beside blue where the default palette doesn't. In practice that keeps `--cyan` within about 11° of its default on the way towards blue, and `--amber` and `--rust` within about 11° on the way towards red. Turns this wide could carry one colour into another's place, so the space also lists pairs that keep apart every day (`keep_apart`): the warm colours and `--sage` stay at least 20° from `--ochre`, voice IX's own colour, and `--coral` and `--rose` at least 20° from `--violet`, the mediator; `--teal`, `--cyan` and `--sage` stay at least 15° from one another, as do the brown-oranges (`--amber`, `--rust`) from the pinks (`--coral`, `--rose`), so no two voices trade places. The `family` field in `space.json` is a label.
- **What this does to contrast:** none of the seven is a text colour; they draw bars, lines and shapes. The page draws them under the axis's `saturate()` filter, and some under opacity, and a filter like that keeps a colour's gamma-encoded brightness rather than its WCAG luminance. So two of these colours with equal luminance don't render at quite equal luminance: they differ by a few percent near the midpoint and by up to about a tenth at the axis's ends. Where the axis rests changes the grounds, and so text contrast, exactly as moving the slider does; across the band the light plate's caption, for example, moves from about 9.3:1 to about 8.3:1. The rendered colour check reads the page at both ends of the band, 44 and 56, as well as at 0, the midpoint and ∞.
- **What never varies:** text colours, the contrast floor, the red-and-blue rule, `--violet` and `--purple` (the mediator between warm and cool), the ground's red and blue mix ends, and `--ochre` (voice IX, the theory itself).

## How the page shows it

The schedule is inline in [`index.html`](../index.html), in one `<script type="application/json" id="palette-schedule">` in the head. It has to be inline: the page's security policy allows no requests at all. It holds one entry per UTC date, so every visitor sees the same palette on a given day.

A short script in the head reads the entry for today's UTC date, if there is one. It takes the entry whole or not at all: every one of the seven colours must be written `#rrggbb`, the axis rest must be a whole number within the band, and the schedule must be the only element with its id, in the head. Then it sets the colours and the axis (the attribute the slider reads, and the two values the grounds are mixed from), once, before the body is read, so the page is first drawn in the day's palette. The slider and its label are brought into line when the rest of the page's script runs. After that nothing changes while the page is open, and there is no animation between palettes. With no entry for today, with scripts off, or on any fault, the page shows its default palette, as `:root` sets it.

On a day whose axis rest isn't 50, the axis label opens with the words for that position, such as "Garden-ward of the midpoint", not "The midpoint — 1", and "Return to 1" takes the slider to 50. Every entry so far rests at 50, so this doesn't show yet; how it should read is for Muse and the founder before Glion chooses another rest.

## How a schedule is made and checked

- [`tools/palette_schedule.py`](../tools/palette_schedule.py) writes the schedule into the page. `default START DAYS` adds the default palette on those days and keeps every other entry; `set FILE` replaces the whole schedule. It writes nothing that fails the check, and it won't rewrite what visitors have already seen: today's entry can't be changed, added or dropped, and an earlier one can be dropped but not changed or added.
- [`tools/check_palette.py`](../tools/check_palette.py) checks it, in CI. It finds the schedule as a browser's `getElementById` would, with an HTML parser, and reads each value exactly as the page's reader does. Every entry's colours keep their luminance, their turn from the default, their chroma and their red or blue reading; hue, chroma and the axis move only small steps a day; the axis rest stays in its band; entries chosen by default are the default; no palette chosen by Glion repeats one from the week before; and the space matches the page, which declares and writes each drifting colour only in `:root`.
- [`tools/test_palette_reader.cjs`](../tools/test_palette_reader.cjs) checks the page's reader in Chromium, with the browser's clock fixed, and runs the same pages through the check: what the check passes is shown as written, and for what it refuses the page shows the default palette.
- The rendered colour check, [`tools/check_colours.cjs`](../tools/check_colours.cjs), still reads the page as a browser draws it, on the day CI runs. Reading each scheduled palette at a fixed date is for the next step, when the palettes start to differ.

A schedule reaches the site only through a reviewed pull request.

If the schedule runs out, the page goes back to its default palette the next day. So the check measures that step too, and a schedule's last day must be within one small step of the default. Each new month's schedule should arrive before the old one ends, so the colours carry on without a jump.

## Where this stands

This is the mechanism. Every entry in the schedule is today's default palette, so the page looks exactly as it did. Next come Glion's chooser and the first month of palettes, with a public log of each day's choice. The chooser must measure each day's step from the colour actually shown the day before: eight-bit colours land up to about 2° from the hue aimed at, so aiming at even steps from the default can give uneven ones. After that comes a line in the colophon, "Today's colours were chosen by Glion", which needs Muse's sign-off and the founder's final text. STATUS.md has the plan.
