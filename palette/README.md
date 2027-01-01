# The day's palette

The page can show a different palette each day, chosen within bounds that keep it readable and keep the founder's palette rules. The founder asked for it on 1 January 2027: "Let's just let the colors change over time and we need not fix them ever. Set some Glion to the task." Muse shaped it, and the founder confirmed the shape the same day: "daily drift at about this pace".

> The stone stays; the light changes. (Muse)

## What changes, and what never does

[`space.json`](space.json) is the space of allowed palettes.

- **What may drift:**
  - the hues of seven colours, each within its warm or cool family: `--amber`, `--rust`, `--coral` and `--rose` (warm), `--teal`, `--cyan` and `--sage` (cool);
  - where the design axis rests when the page opens, a little either side of the midpoint, so the ground stays near-neutral.
- **How:** each colour turns only in hue, at the same WCAG luminance as its default. WCAG contrast depends only on luminance, so every contrast ratio on the page stays as it is on every day. Each colour stays within a small turn of its default and moves only a small step from one day to the next.
- **What never varies:** text colours, the contrast floor, the red-and-blue rule, `--violet` and `--purple` (the mediator between warm and cool), the ground's red and blue mix ends, and `--ochre` (voice IX, the theory itself).

## How the page shows it

The schedule is inline in [`index.html`](../index.html), in one `<script type="application/json" id="palette-schedule">` in the head. It has to be inline: the page's security policy allows no requests at all. It holds one entry per UTC date, so every visitor sees the same palette on a given day.

A short script in the head reads the entry for today's UTC date, if there is one, and sets the colours and the axis rest once, before the page is drawn. After that nothing changes while the page is open, and there is no animation between palettes. With no entry for today, with scripts off, or on any fault, the page shows its default palette, as `:root` sets it. The script sets only the seven drifting colours, and only values written `#rrggbb`.

## How a schedule is made and checked

- [`tools/palette_schedule.py`](../tools/palette_schedule.py) writes the schedule into the page, and refuses to write one that fails the check.
- [`tools/check_palette.py`](../tools/check_palette.py) checks it, in CI: every entry's colours keep their luminance, their family and their small steps; the axis rest stays in its band; entries chosen by default are the default; no palette chosen by Glion repeats one from the week before; and the space matches the page.
- [`tools/test_palette_reader.cjs`](../tools/test_palette_reader.cjs) checks the page's reader in Chromium.
- The rendered colour check, [`tools/check_colours.cjs`](../tools/check_colours.cjs), still reads the page as a browser draws it.

A schedule reaches the site only through a reviewed pull request.

If the schedule runs out, the page goes back to its default palette the next day. So the check measures that step too, and a schedule's last day must be within one small step of the default. Each new month's schedule should arrive before the old one ends, so the colours carry on without a jump.

## Where this stands

This is the mechanism. Every entry in the schedule is today's default palette, so the page looks exactly as it did. Next come Glion's chooser and the first month of palettes, with a public log of each day's choice. After that comes a line in the colophon, "Today's colours were chosen by Glion", which needs Muse's sign-off and the founder's final text. STATUS.md has the plan.
