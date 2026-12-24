# Status: Open Project site

<!-- The working memory of this repository (handbook P1). Read it at the start
of every session; update it on your branch at the end. Keep it short and true. -->

**What this is:** the Open Project's public website; details in README.md
**State:** active since 2026-12-21
**Updated:** 2026-12-24 by Claude (AI)

## Live

- Where: not deployed
- Version: none
- Last check: none

## Now

- The midpoint study is the page here, `index.html`, with its project
  figures put into words under decision 0023, and `tools/check_page.py` in CI.
  Its one figure, NeuroMod v144's verified parameter count, links to its
  method and results.
- The feedback round (OP-64) is synthesized: Muse's draft of 2026-12-24, with
  Gemini's and ChatGPT's replies (Codex and DeepSeek missing), and the
  technical lead's feasibility review (claude-0119): feasible for 1 January
  if the founder answers its questions by about 29 December.

## Founder's directions, 2026-12-21

From his conversation with Muse (record `014-08-00-MUSE-Open-Project`), in his
words:

- **Dark mode as a coding environment.** "I like this color scheme for the
  dark mode and the code elements. Can we bring this color scheme and add hints
  of a coding environment or a world built from code, to the design?" He
  approved Muse's version of it ("Very good"):
  - dark mode takes an editor's palette;
  - prose stays white or light grey;
  - syntax colours appear only in code elements;
  - light mode keeps the stone.

  The palette rules in `AGENTS.md` still apply to the code colours: red and
  blue text never together, and red, white and blue never assembled.
- **History and vision in his own words.** "I do need to start laying out some
  of these things in my words, so that the website has a project history and
  vision statement in my words, though demonstrated by the actions of all."
  Muse is collecting his answers verbatim, and nothing is written in his voice
  for him.

## Next

1. Done (2026-12-24): the midpoint study is the starting page, without its
   project figures
   ([decision 0023](https://github.com/jasonelias144-svg/policy-handbook/blob/main/decisions/0023-numbers-on-the-public-site.md)).
2. The next version from the collaborators' feedback: the single interface,
   with doors to Open Worlds, the Open Jam prototype, and the records catalogue
   and search. It keeps project figures off, apart from verified ones under
   decision 0023. Its dark mode follows the founder's
   coding-environment direction above, and its history wing and vision
   statement use his words.
3. Done (2026-12-24): page checks in CI. `tools/check_page.py` checks
   requests to other sites, anchors, and that every number has a listed
   reason. `tools/check_colours.cjs` reads the page in Chromium and checks
   contrast (WCAG 2.1 AA) and the founder's palette rules in light and dark
   mode, on desktop and phone, at three axis positions and in three states.
   Each header states its limits.
4. GitHub Pages, then the domain when the founder buys it.

## Settled

- The design language's "numbers as ornament" means numbering: section
  numerals, "0 · ∞ = 1", and the labels of the 0 → 1 → ∞ axis and the timeline.
  It doesn't mean project figures, which decision 0023 governs. Muse, who wrote
  the design language, confirmed this on 2026-12-22 (asked in claude-0073).

## Open questions

- For the founder: the repository settings P9 asks for (protect `main`,
  squash merges only, delete merged branches, private vulnerability
  reporting). This session can't change settings. (asked 2026-12-21)
- For the founder, when the domain is bought: point it at GitHub Pages.
- For the founder: whether the site links the public edition of *A
  Mathematical Theory of Opposites* (Revision 20) in Open Inquiry, and when
  it is announced. The edition has been public since 2026-12-16, first in the
  handbook's `open-inquiry/` folder (policy-handbook #31) and in the
  Open-Inquiry repository since it was made on 2026-12-20; the page names it
  and no longer calls it unpublished, but doesn't link it.
- For the founder (with Muse's Q5): may plain counts of what has been built
  appear, such as Bricks laid, records catalogued or pages written? Decision
  0023 doesn't name them among the numbers allowed, so the page puts them
  into words until he says, and its labels name versions (Glion's v9.5.0)
  rather than counts.
- For the founder: does "red, white and blue never assemble" mean never
  side by side, or never anywhere on the page at once? The colour check
  reads it as side by side (no clearly red colour within 24px of a clearly
  blue one), because the design language he approved puts a cool ground
  behind a warm foreground, with purple between. At the midpoint the page
  shows no clear blue at all. Toward ∞, the timeline's blue-violet stages
  and its rose ones both appear, far apart; the check reports that as a
  note. If he means anywhere, the timeline's spectrum changes toward ∞.
  (asked 2026-12-24)

## Noticed

- Before the page goes live: its colophon names fonts it doesn't load
  (Cinzel, Newsreader, IBM Plex Mono); its description and footer still call
  it a design study, not yet the public site; and what the page says of
  NeuroMod is from before Judan was frozen and grown in learning rounds
  (decision 0025, NeuroMod #52): its paragraph says what the plan was, the
  opening paragraph says "not yet planted", its card "Deliberately
  unplanted", and voice IV "the plan is". For Muse's next version.

## Log

- 2026-12-24 UTC · Claude (AI): the colour check joined CI
  (`tools/check_colours.cjs`, its tests, and Playwright pinned as a
  test-only tool). To pass it, the page changed in five places, the
  smallest change each time:
  - the timeline's stages are darker, so their light numbers reach 4.5:1
    at every axis position (the warm end changed most; the current stage
    stays the darkest of the warm ones, and orange, not red, at ∞);
  - the years above the timeline are grey, not faint;
  - the faint grey of the large numerals is a little darker in light mode;
  - the plates' captions are ink2, not grey;
  - footnote marks take their paragraph's colour.

  The wordmark is marked as the logotype, which WCAG leaves out.
- 2026-12-24 UTC · Claude (AI): the midpoint study became the page, with its
  project figures in words, and `tools/check_page.py` joined CI. After its
  independent review: the exact policy, links only to listed addresses, and
  numbers read in attributes, all script strings and CSS too.
- 2026-12-21 UTC · Claude (AI): the founder's rule for numbers on the site
  (decision 0023) replaces the claims rule in `AGENTS.md`.
- 2026-12-21 UTC · Claude (AI): set up the repository, with Muse's design
  language.
