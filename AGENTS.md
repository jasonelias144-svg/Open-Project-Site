# Working in Open-Project-Site

This repository follows the handbook at
https://github.com/jasonelias144-svg/policy-handbook. Read its orientation (README.md)
before your first session here. The rules below add to the handbook; they never
loosen it.

## Every session

1. Read `STATUS.md` and the open pull requests (handbook P1).
2. Work on a branch; never push to `main` (P3).
3. End by pushing, updating `STATUS.md` on your branch, and opening or updating
   the pull request (P1).

## Who decides

The founder decides what this project is for and who works on it. The technical
lead (see [current roles](https://github.com/jasonelias144-svg/policy-handbook/blob/main/GOVERNANCE.md#roles)) decides everything about the code, and records an approval on
every pull request before it merges (P4). Intent questions go to the founder (P5).

## This repository

- **What it is:** the Open Project's public website: one interface to begin
  exploring the project, its current work and its history.
- **Run:** serve the repository root with any static server, for example
  `python3 -m http.server`, and open `http://localhost:8000/`.
- **Test:** `python3 tools/check_links.py`, `python3 -I tools/check_page.py`,
  `python3 -I tools/check_palette.py`,
  `python3 -B -m unittest discover -s tools`, and, with Playwright's
  Chromium, `node tools/test_check_colours.cjs`,
  `node tools/test_palette_reader.cjs` and
  `node tools/check_colours.cjs` (all must pass before a pull request is
  marked ready). The lab page also has
  `node lab/living-society/tests/run_gemini_test.mjs` (in CI) and a local
  browser check, `lab/living-society/tests/browser_check.cjs`, which needs
  Playwright and a local server (see its header).
- **Merge method:** squash
- **Release:** GitHub Pages, deployed from `main` at the repository root
  (on since 2026-12-31), at the domain the `CNAME` file names; the
  domain, its purchase and its DNS are the founder's. A release is a merge
  to `main`, after the checks above pass.
  **Check that it worked** (P6): the published address loads over HTTPS; the
  page it serves is `main`'s `index.html` (compare it with
  `git show main:index.html`); and the browser console shows no errors.
  Record the date, the commit and the result under "Live" in `STATUS.md`.
- **Data:** none collected by the site. The site is static. A page may keep data
  in the visitor's own browser only after the visitor turns it on, and must
  show what it keeps and let them clear it (as `lab/living-society/` does).
  GitHub Pages, the host, logs and stores each visitor's IP address for
  security ([GitHub's
  statement](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection));
  the homepage's footer says so, and must keep saying so while GitHub hosts
  the site.
- **Served files:** Pages serves every tracked file from `main` at the root.
  `.nojekyll` keeps GitHub from building the Markdown files into extra pages,
  and must stay. A `CNAME` file, when there is one, holds exactly one domain;
  `tools/check_cname.py` checks it in CI.

## Rules specific to this repository

- **Static and self-contained.** Plain HTML, CSS and JavaScript, with no build
  step. No third-party requests: no analytics, trackers, embedded players or
  fonts from other servers. Fonts and images are served from this repository.
- **Openly licensed assets only.** Our code and text are CC0. Fonts are under
  the SIL Open Font License or more permissive; images are our own or openly
  licensed. Record each third-party asset with its licence in
  `THIRD_PARTY.md` when it arrives.
- **Accessible by default.** Body text meets WCAG 2.1 AA contrast (4.5:1) in
  light and dark mode; everything works from the keyboard; hover content also
  opens on focus and tap; motion respects reduced-motion settings and pauses
  off-screen; dark mode follows the system setting. The temperature depth in
  the [design language](docs/design-language.md) is an enhancement only:
  nothing depends on seeing it.
- **The founder's palette rules.** Text is black in light mode and white or
  light grey in dark mode. Red and blue are never side by side on a white
  ground, as a red symbol and a blue symbol would be in one formula; purple
  mediates where warm meets cool. In his words, 2026-12-24: "not set in
  stone, just a general idea. Red, white, and blue should be able to
  co-exist on the same page without drawing attention to that particular
  combination. … just make the site as you would and then we can play it by
  ear, if anything jumps out, we change it." `tools/check_colours.cjs`
  checks contrast and fails red and blue text in one line on a light
  ground; red and blue near each other otherwise are notes for the eye. Its
  header says what that reading is. "Purple mediates" needs a designer's
  eye.
- **The day's palette.** The page may show a different palette each UTC
  day, within the space in `palette/space.json`: seven accent colours turn
  in hue, each within 1% of its own luminance, gaining no red or blue
  reading as the axis's filter draws them, and the axis rests near the midpoint
  ([palette/README.md](palette/README.md)). Text colours, the contrast
  floor, the red-and-blue rule and the purple mediator never vary. The
  schedule lives inline in the page's head and changes only through a
  reviewed pull request that passes `tools/check_palette.py`, which on a
  pull request also compares it with the live page's. Because that compares
  up to today's UTC date, re-run the checks by hand before merging a
  schedule change on a later UTC day than their last run (a push to `main`
  is compared with the page before it, so a late merge is flagged, but only
  after it lands). Change a
  drifting colour's default only in `:root` and `palette/space.json`
  together, and with a change to the visitors-have-seen rule in
  `tools/check_palette.py`, which otherwise refuses any change to the
  default outright (a new default changes what every past day without an
  entry showed); anywhere else the page uses it, use its variable, and never
  declare it again (dark mode included).
- **No numbers by default** ([decision 0023](https://github.com/jasonelias144-svg/policy-handbook/blob/main/decisions/0023-numbers-on-the-public-site.md)).
  The site describes what the project is doing objectively, in words. Numbers
  are saved for the project files and the daily reports. Any number the site
  does post is treated as a scientific claim. Only the most modest results
  appear, and only these kinds of number: comparisons between our own
  models; architectural specifications with verifiable numbers of
  parameters; and verified comparisons with the standard methods we code as
  yardsticks, shown for comparison, not competition. Each is heavily and
  transparently tested, and links to its public method and results. No
  numbers comparing our models with other models. Nothing on
  the site suggests the project is further along than it is, and every result
  is stated modestly. Open-source models we use are stated openly. A large or
  unverified figure is not dismissed: if it can be verified, it is verified.

  The technical lead's readings in 0023, open with the founder, also apply.
  "Heavily tested" is at least what the [evidence
  standard](https://github.com/jasonelias144-svg/policy-handbook/blob/main/standards/evidence.md)
  asks of a measured result, including rule 8 and, for a comparison, rule 6,
  with the site wording independently reviewed (P4). "Other models" means
  other people's models and work, and competition scores and leaderboards;
  our yardsticks are part of our method, and computed optima are treated
  like them. Results appear
  side by side, as differences, never as one method beating, leading or
  winning over another. A result is never stated more strongly than the
  project's reviews found it. An
  unverified figure stays off the site until it is verified and tested. Dates,
  stage numbers and version names are identifiers and may appear in text and
  as labels, such as on the timeline, but not as headline figures or tiles.
  Numbers inside an app the site links to, such as a tempo in the Open Jam
  prototype, are part of the app, not claims.
- **Nothing private.** Record text appears only from reviewed public editions,
  behind the publication gate. No links to private repositories, Drive or
  Notion, and no personal details beyond what the founder has made public.
- **Going live is not outreach.** Publishing the site does not announce it.
  Outreach waits for the founder's decision.

## Always

- Say who made each change: `Made-by: <name> (AI|human)` in commits, and the
  "Made by" field in pull requests (P3).
- No secrets or personal data anywhere in the repository (P8).
- An AI agent is "they", never "it" (the handbook's writing standard,
  standards/writing.md; decision 0006).
- Report outcomes honestly: what you checked, and what you did not.
