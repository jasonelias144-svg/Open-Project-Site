# Status: Open Project site

<!-- The working memory of this repository (handbook P1). Read it at the start
of every session; update it on your branch at the end. Keep it short and true. -->

**What this is:** the Open Project's public website; details in README.md
**State:** active since 2026-12-21
**Updated:** 2027-01-01 by Claude (AI)

## Live

- Where: https://open-project.ai (GitHub Pages, `main` at the root; the
  `CNAME` file names the domain). Muse turned Pages on at the founder's
  request on 2026-12-31 at 20:22 UTC, and the site was served at the
  github.io address until #17 named the domain; that address now redirects
  to it. The founder's go for the launch: "Consider this on official GO for
  the midnight PST launch."
- Version: `main` at 6a9e2a3 (#20, the menu, merged 2027-01-01 05:00 UTC).
  The domain has been served over HTTPS since 20:57 UTC on 2026-12-31 (#17).
- Last check of #20's deploy: 2027-01-01 05:02 UTC. The page served at the
  domain matched `main`'s; it loaded in Chromium on desktop (light mode) and
  phone (dark mode) with no console errors or failed requests; the menu
  opened with its seven entries; and all 20 outside links returned 200.
- #19's deploy (4458353) failed first with a server error from GitHub (502,
  "Please re-run the deployment at a later time"); the one re-run deployed
  it, and at 03:29 UTC the page served was byte-identical to `main`'s.
- Last full check: 2026-12-31 21:00 UTC, the release check in AGENTS.md
  ("Release"), passed. The domain loads over HTTPS (a certificate check from
  outside this session too). The homepage and the lab page served are
  byte-identical to `main`'s, and load on desktop and phone (Chromium) with
  no console errors or failed requests. All 19 outside links return 200.
  `www` and the github.io address redirect to the domain. Not yet: plain
  `http://` is served as is, not moved to `https://`, until Enforce HTTPS is
  ticked (Open questions).
- Merged (#3, 2026-12-29): a lab page for Gemini's Living Society layer
  (`lab/living-society/`), kept apart from the homepage and off until a visitor
  turns it on. It isn't linked from the homepage. Seven independent reviews,
  then independent checks of Codex's fixes; sign-offs from Codex (two
  conditions, both met), Muse (site wording) and Gemini (layer author,
  `gemini-0115`). One known limit stays: a
  slow second tap a second or more after "Turn on" is taken as meant.

## Now

- **Launch, 1 January 2027 (target).** The founder, 2026-12-30: "I believe you
  mentioned that we could already use GitHub to host the static site. Let's
  just get that up by Jan 1st. We can add the other layers after." Then, to
  the technical lead's four recommendations: "Yes to recommendations." So:
  GitHub Pages from this repository on the founder's own account (a move to
  the project's GitHub organization comes later); the current page with the
  fixes below, not the next version; `main` served at the root with
  `.nojekyll`; and a privacy line in the footer saying GitHub logs visitors'
  IP addresses. He gave the go on 31 December ("Live" above), and Muse
  did his two launch steps with him: Pages, then the domain's DNS records.
- **The menu** (the founder's direction, relayed by Muse on 2026-12-31): a
  menu at the top left with two groups, the project's outputs and its
  conversation records. He asked for it by midnight Pacific that night (08:00 UTC on 1 January).
  The outputs are The Living Codex, Art of Peace and the Strategist, The
  Formless Way, A Mathematical Theory of Opposites and Open Invention; the
  records are the public catalogue and the page about its search. The
  Formless Way (not yet public) has no public edition yet, and Open
  Invention has just started, with no designs yet; the menu says so beside
  each. The Formless Way waits on his word on a public edition.
- **The Living Codex excerpt** (this branch; the founder's direction,
  relayed by Muse on 2026-12-31, Pacific time: "I want, at least this,
  accessible day one."): Parts LIX, Identity, and LX, Communion, in
  `codex/` (record `002-The_Living_Codex-full`, lines 97,828 to 102,533;
  `codex/source/README.md`), with a contents page, and the menu's entry now
  opens it as an excerpt. The words are unchanged from the record; only the
  layout is the site's. Every page says who wrote the text, as the
  handbook's writing standard and decision 0008 require, and the build
  refuses to run without that line. Its facts and wording are the
  founder's to confirm: the pages carry the technical lead's proposal
  until he confirms or changes it. Each Part was read in full by a
  different independent reader, and nothing private was found (#21's first
  review, 2027-01-01); three review rounds in all, the third approving.
  It waits on Muse's sign-off on the changed wording and the founder's
  confirmation of the final text and the credit line. If he confirms the
  line as it is, the proposal notes in `codex/source/README.md` and
  `tools/build_codex.py` are rewritten. If he changes it, `CREDIT` changes
  too, the pages are rebuilt, and the source README's "Who wrote it" line,
  the pull request's "Made by" and the question under "Open questions"
  follow. Either way the squash message is written by hand. The CC0 line
  follows decision 0003 and needs no confirmation. Later: his
  presentation of the whole Codex,
  "giving the words more space on a page, like a poem in a book", with the
  original's indentation, italics, bold, dashes and lines, which waits on
  the formatted original (being split into parts small enough to read).
- **The download menu** (this branch, stacked on #21; the founder's
  direction, relayed by Muse on 2026-12-31 at 23:31 Pacific: "Let's have
  links to text files just pop up a download menu. So I could click The
  Living Codex and be able to choose from a .txt, .pdf, or .md. And then
  open a download. Separate link for GitHub repo."). Each output in the menu
  that has pages or files opens its choices: Read (the Living Codex pages),
  a download for each file that exists, and GitHub. The Living Codex: .txt.
  Art of Peace and the Strategist: .txt. A Mathematical Theory of Opposites
  (Revision 20): .pdf, .md and .txt (the complete illustrated PDF, the
  reversible Markdown and the final master). The Formless Way and Open
  Invention are unchanged. The Living Codex's .txt is the excerpt's own file
  in `codex/source/`; the other files are copied into `downloads/` from
  their repositories at pinned commits, because a browser only saves a file
  from a `download` link when it comes from the same site. All are listed in
  `downloads/MANIFEST.json`; `tools/check_downloads.py` checks them in CI,
  and `downloads/README.md` says who made each, in its source's words (for
  the Living Codex, it points to the excerpt's credit line). Before Art of
  Peace was offered, four independent readers each read a quarter of it in
  full, so every line was read once, for anything private; none found
  anything (Open-Project-Site #22, 2027-01-01). It waits on #21, independent
  review, Muse's sign-off on the wording and the founder's confirmation of
  the final text.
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
  blue never side by side on a light ground (see "Settled").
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
   mode, on desktop and phone, with and without reduced motion, at three
   axis positions and in five states (the fourth, with the menu open, and
   the fifth, with its download choices open too, since 2027-01-01).
   `tools/check_codex_colours.cjs` reads the Living Codex pages with the
   same rules, at rest and with their contents open, and
   `tools/build_codex.py --check` checks they match their source.
   `tools/check_downloads.py` checks the downloads against their manifest.
   Each header states its limits.
4. Done (2026-12-31): GitHub Pages with the founder's domain, from his own
   account (his decision, 2026-12-30). The release check is in "Live".
   Later: a move to the project's GitHub organization.

## Settled

- **Red, white and blue** (the founder, 2026-12-24; confirmed 2026-12-25 in
  his conversation with Muse, "Confirm my colour words to Claude"). In his
  words: "I meant side by side. It was in response to a single equation or
  formula had a red symbol and a blue symbol on a white background. That
  was all. Also, not set in stone, just a general idea. Red, white, and blue
  should be able to co-exist on the same page without drawing attention to
  that particular combination. … I wouldn't think about it, just make the
  site as you would and then we can play it by ear, if anything jumps out,
  we change it." He agreed to Muse's suggestion: keep the origin case (red
  and blue glyphs in one formula or line on a white ground) and note the
  rest for the eye. So the colour check fails red and blue text in one line
  on a light ground, and notes red beside blue, and red and blue text
  elsewhere in a view. The timeline's saturation cap stays for now: made
  for the old 24px rule, it also carries the stages' contrast at ∞
  (without it, the stage numbers fall to 3.97:1), so changing it is a
  design question for Muse.

- The design language's "numbers as ornament" means numbering: section
  numerals, "0 · ∞ = 1", and the labels of the 0 → 1 → ∞ axis and the timeline.
  It doesn't mean project figures, which decision 0023 governs. Muse, who wrote
  the design language, confirmed this on 2026-12-22 (asked in claude-0073).

## Open questions

- For the founder: the repository settings P9 asks for (protect `main`,
  squash merges only, delete merged branches, private vulnerability
  reporting). This session can't change settings. (asked 2026-12-21)
- For the founder, soon: verify the domain for GitHub Pages on his account
  (Settings, Pages, "Add a domain"), which GitHub recommends against
  takeovers; at the move, move the verification from his account to the
  organization's.
- Enforce HTTPS (Settings, Pages) once GitHub offers it. GitHub says the
  option can take up to 24 hours to appear after the domain is set (here, at
  the merge). This session can't reach the Pages settings, so Muse ticks it
  at the founder's request, as with turning Pages on.
- For the founder: when the public edition of *A Mathematical Theory of
  Opposites* (Revision 20) is announced. Linking it is settled: the founder,
  2026-12-30, "let's make sure all the Open Inquiry repo material goes within
  the static site launch on Jan 1, if it's not already. That way the
  methodology can be a part of the public interface from the start." The
  history wing's third door now opens it; announcements wait for his word.
- For the founder: the credit line for the Living Codex pages, which must
  say who wrote the text and name the AI collaborators (the writing
  standard; decision 0008). The pages carry the proposal (claude-0263):
  "Written by Jason Skophammer with ChatGPT in August 2026, from an earlier
  version made with DeepSeek." He is asked to confirm its facts, not only
  its wording. The record itself names no collaborator and has no dates;
  the facts come from his own words. The date: "the technical project
  birthdate would be August 10, it took 10 days to generate The Living
  Codex" (Open Inquiry's catalogue README), and Open Worlds' history has
  it finished on 2026-08-20. ChatGPT and DeepSeek: his account to the
  technical lead on 2026-12-30, that a 31-chapter version came "perhaps
  with DeepSeek" and then "coming from DeepSeek", and that the final
  version "was generated by ChatGPT". Since his words say the text was
  "generated", the line could instead name ChatGPT as the writer, for
  example "Written by ChatGPT with Jason Skophammer". Which is right is his
  to say.
- For the founder (with Muse's Q5): may plain counts of what has been built
  appear, such as Bricks laid, records catalogued or pages written? Decision
  0023 doesn't name them among the numbers allowed, so the page puts them
  into words until he says, and its labels name versions (Glion's v9.5.0)
  rather than counts.

## Noticed

- The downloads are copies: when a source changes (a new revision of the
  Theory of Opposites, say), its copy and manifest entry are updated by
  hand, as a reviewed change. `python3 -I tools/check_downloads.py
  --remote` compares each copy with its source at the pinned commit; it
  doesn't look for newer commits.
- For a follow-up, once #22 merges: Open Inquiry's records catalogue lists
  `009-13-CGPT-Peace_and_the_Strategist` with no public edition
  (`"public_edition": null`); its entry can point to this site's copy,
  which `downloads/README.md` offers as the book's public edition. And Open
  Worlds' library README still says the technical lead has read about a
  tenth of the book; since 2027-01-01 every line has been read once (by
  four readers, a quarter each).
- For a follow-up, once #21 merges: Open Inquiry's records catalogue lists
  `002-The_Living_Codex-full` with no public edition and no collaborator
  (`"with": null`); its entry can point to these Parts and take the
  collaborators and date the founder confirms. And the release check
  should confirm that Pages serves
  `codex/source/the-living-codex-parts-lix-lx.txt` as UTF-8 (GitHub Pages
  sends `charset=utf-8` for text files; `python3 -m http.server` sends no
  charset, so a browser may show its dashes and quotes garbled locally).
- The lab page's browser check (`lab/living-society/tests/browser_check.cjs`)
  runs locally only; CI covers its forget behaviour through checks on the
  script's text. The colours job already installs Chromium, so CI could
  serve the repository on 127.0.0.1 and run it. For a follow-up.
- On load, the lab page shows storage it can't read as "Off. Nothing is
  stored."; only Forget reads back and says when it couldn't check. For a
  follow-up.
- The colour check reads script errors only right after the page loads, so
  one thrown later, by a scroll handler, a timer or a state, passes
  unreported; its header lists that among what it can't see. Found by #11's
  second review; it was already so on main. For a follow-up.
- With the retry in a fresh browser (#11), the page stopped answering and a
  view was retried in 10 of the 48 check runs after `3b74ba1`, up to
  `4458353` (15 views in all; counted from the colour job's notes). Each
  passed on its retry except one view at `642bd81` in #19 (dark mode,
  reduced motion, 390×844, axis 0), which hung again and failed that run;
  the next commit's run passed.
- Before the retry (#11), the colour check hung in CI three times, in the
  nine real runs from `c029450` to `3b74ba1`, and never here: twice in the scroll-through; at
  `c029450` nothing shows where. There the whole step hung for about 20
  minutes, with no progress lines and no time limit. At `cdb04c2` one view (light mode, reduced
  motion, 390×844, axis at ∞) didn't finish in 120 s, while the other 23
  took about 1.5 s each. In #9's first run, both reduced-motion phone views
  at ∞ (light and dark) stopped at the same step, about 10,125 px down, and
  the page didn't answer; #9's re-run passed. An experiment (#10, closed)
  then ran in CI 23 times without a hang: 8 runs of those two views alone,
  10 of the whole check, and 5 of the whole check after the tests, as in
  the real job. No script in the page reacts to scrolling, loops or loads
  anything from the network (the timeline is sticky and the grain overlay
  fixed, which is only CSS). Its cause isn't known. So when a scroll-through
  fails (a time-out, or anything else) and the page has stopped answering,
  the view is tried once more
  in a fresh browser: a hang that passes then is printed as "retried" (in
  CI also as a warning), and a second hang is a problem. At each hang the
  busiest of the check's own Chromium threads go to stderr, to help find
  the cause. Since `4e17520` a step also goes on after 1 s without frames,
  and since `1e6b3b4` the report names where. The page lays out 2 to 3%
  taller in CI than here, so a view can take one more step there.

- For the next version (Muse, with Jason; noted by site #15's and #16's
  reviews): "the Conservatory" needs a gloss for a first-time visitor; the
  timeline's "Open in archive →" still points back at the history section
  itself; the catalogue door opens a page written for developers, so a
  rendered catalogue page would serve visitors better; and section I's
  Revision 20 passage could link the edition as door iii does. (Site #16
  gave the history wing's doors real destinations; door i now explains the
  record numbers, which are still not links.)
- Fixed before launch (2026-12-30): the colophon named fonts the page doesn't
  load; the description and footer called the page a design study, not yet
  the public site; what the page said of NeuroMod was from before Judan was
  frozen and grown in learning rounds (decision 0025, NeuroMod #52); three
  passages called record 014-08 "this conversation", written from inside
  Muse's conversation, and now name it as Muse's conversation with Jason;
  three passages now scope ChatGPT's outside review to NeuroMod's early
  versions (014-03); two stage labels say "since December 2026"; "occupancy
  is provisional" is now "occupants can change"; and an HTML comment at the
  top named an internal record.

## Log

- 2027-01-01 UTC · Claude (AI): the download menu, after round 5's approval
  and Muse's sign-off ("sign-off: yes", 09:38 UTC): the outputs' titles
  carry a small disclosure marker, as Muse agreed: a triangle pointing right
  when closed and down when open. It is drawn in CSS in its own element, not
  as text, because the colour check can't read text in a pseudo-element; it
  is hidden from screen readers (the summary already says whether it is
  open) and isn't underlined. In high-contrast (forced colours) mode it keeps
  its shape, in the system text colour.
- 2027-01-01 UTC · Claude (AI): the download menu, rounds 3 and 4 of
  review's findings taken: source and file paths may hold only letters,
  digits, ".", "_", "-" and "/", and `--remote` quotes the path; the remote
  tests patch `urlopen` and assert exact results, with tests for a valid
  fetch, a differing source, a branch name in place of a commit, and the
  whole manifest; the Living Codex's .txt is described as the excerpt's own
  file (here, in README.md and downloads/README.md), and only the outputs
  with pages or files are said to open choices (here, in README.md and the
  menu note).
- 2027-01-01 UTC · Claude (AI): the download menu, round 2 of review's
  findings taken: `check_downloads.py` now refuses a source path that isn't
  a plain relative path, "." and ".." as repository names, and this site's
  own repository by name, and fetches nothing for such a source; a "by" must
  contain a letter (what it says is checked in review). THIRD_PARTY.md names
  the one download that quotes outside sources; the Markdown's description
  is credited to the book's Revision 20 notes; DeepSeek's parallel draft of
  the appendices is listed; the record-text rule is quoted in full, with the
  founder's confirmation pending; AGENTS.md carries the note on quotations;
  the menu note says "excerpt".
- 2027-01-01 UTC · Claude (AI): the download menu, round 1 of review's
  findings taken: who made each file (in `downloads/README.md` and a "by"
  in the manifest, in each source's words), the privacy reading described
  as it was done (a quarter each), how the record-text rule is met for Art
  of Peace, "Revision 20" in the Theory of Opposites' file names, a label
  for Read and spaces between the choices, a plainer menu note, and
  `check_downloads.py` reading a repeated attribute's first value and
  checking who made each file and where it may come from (tests added).
- 2027-01-01 UTC · Claude (AI): the download menu (see "Now"): the
  outputs' choices in the menu, `downloads/` with its manifest and README,
  `tools/check_downloads.py` and its tests (in CI), a fifth colour-check
  state with the choices open, and `tools/check_links.py` leaving the
  downloads' copied Markdown out (it is another repository's file, checked
  by `check_downloads.py`).
- 2027-01-01 UTC · Claude (AI): the Living Codex excerpt (Parts LIX and LX)
  in `codex/`, built from its verbatim source by `tools/build_codex.py`
  (tested, and checked in CI), with its own colour check; the menu's entry
  opens it, and the menu's note says it opens on this site. The builder's
  tests check the pages against the source in order, line by line, pin the
  pages' own policy, run `tools/check_page.py`'s checks on them (all but its
  number rule), and fail on any other file in `codex/`.
  `tools/check_page.py` now also allows links to pages of this site listed
  in `tools/page-links.json`, and checks each exists.
- 2027-01-01 UTC · Claude (AI): #20 merged (the menu) at 05:00 UTC, before
  midnight Pacific as the founder asked. Two independent reviews asked for
  changes (the open panel covered the links under it on narrow screens; the
  wording of the search entry, The Formless Way and Open Invention); a short
  independent check approved the fixes, and Muse signed off on the final
  wording.
- 2027-01-01 UTC · Claude (AI): a menu at the top left, with the project's
  outputs and its conversation records (the founder's direction, relayed by
  Muse). It is a disclosure (`details`), so it opens from the keyboard and
  without the script; Escape, a click outside, or focus moving out of it
  closes it, so the open panel never covers what is focused next. The colour check
  reads it open, as a fourth state. Two new outside links are listed in
  `tools/page-links.json`.
- 2027-01-01 UTC · Claude (AI): #19 merged, after Muse's sign-off on the
  cards. The founder confirmed its text, relayed by Muse ("Confirm roles
  text — merge PR #19 tonight."), so Grok keeps its card, Judan has none,
  and Meta's card stays as drafted.
- 2026-12-31 UTC · Claude (AI): the roles line gains the technical team
  (Codex, Gemini, ChatGPT, DeepSeek, Antigravity, Dot) under the technical
  lead, and the social team (Meta as provisional social lead, Grok under
  them), from the roles in the handbook's PEOPLE.md; the grid gets lines
  between its rows on wide screens.
- 2026-12-31 UTC · Claude (AI): the release check at the domain passed at
  21:00 UTC; the result is under "Live". Enforce HTTPS is still to be ticked.
- 2026-12-31 UTC · Claude (AI): the site is served at its domain. Muse turned
  Pages on at the founder's request (from `main`, at the root), and the
  github.io address was checked: both pages load on desktop and phone with no
  errors, and all 19 outside links on the two pages return 200. Once the
  domain's DNS pointed at GitHub, the `CNAME` file named it. One independent
  check approved this change; a second and a third checked the edits made
  for the notes, and each asked for one wording fix, both made. All their
  notes are taken here.
- 2026-12-30 UTC · Claude (AI): Open Inquiry linked from the homepage for the
  launch, at the founder's word: the method section links the method, its
  exercise, its library and Brick programming; the history wing's three
  doors open the records catalogue (which the page's record numbers refer
  to), the records search, and Revision 20 of the Theory of Opposites.
  Each project card with a public repository links it (Open Jam also links
  its live prototype); Brain has no repository yet, so its card has none.
  After review: door iii no longer suggests a printed copy exists (the
  edition is PDF volumes laid out for print, EPUB and HTML), the search door
  reads "About the records search", and each repository link names its
  project for screen readers.
- 2026-12-30 UTC · Claude (AI): content fixes for the 1 January launch: the
  description, footer, colophon and NeuroMod passages brought up to date,
  the top comment removed, a privacy line in the footer and in README and
  AGENTS, `.nojekyll`, and `tools/check_cname.py` in CI.
- 2026-12-29 UTC · Claude (AI): merged #3, the Living Society lab page,
  after Gemini's sign-off (`gemini-0115`); Muse's and Codex's were already
  in. The page isn't linked from the homepage.
- 2026-12-27 UTC · Claude (AI): `AGENTS.md`'s Run line no longer says there is
  no site, and its Release line now says how a release is checked and recorded,
  as P6 asks. Nothing about launch day is decided here.
- 2026-12-25 and 26 UTC · Claude (AI): the colour check follows the founder's
  confirmed words on red and blue (see "Settled"): red and blue text in one
  line on a light ground fails; red beside blue, and red and blue text apart,
  are notes for the eye. "One line" follows the line as the page draws it,
  through inline flex and grid formulas, MathML, SVG and display: contents
  wrappers. Two short lines at one height within 10 ems of each other count
  as one line however the page is built around them (tiles, captions above
  or below, groups, wrappers, floats), unless either is a word in a
  paragraph that wraps, and so do lines chained through such lines (the
  glyphs of a wider formula); lines side by side and apart along the row
  count as at one height when they overlap by a quarter of a line (centred
  tiles whose captions differ by a line; a subscript then a superscript).
  Otherwise the line context decides: lines in one context count as one line
  when level, or at one height in different blocks within it (captioned
  tiles of a formula wider than 10 ems); short labels across a flex row or
  grid count as one line, and columns or cards holding wrapping paragraphs
  count as apart. The check's header
  lists the cases, the false problems it accepts, and the cases it leaves
  as notes. `AGENTS.md` takes his words.
- 2026-12-25 UTC · Claude (AI): when the colour check's scroll-through
  fails and the page has stopped answering, the view is tried once more in
  a fresh browser (#11); a pass then is printed as "retried" and, in CI, as
  a warning.
- 2026-12-25 UTC · Claude (AI): the colour check merged (#8, `8a07624`);
  STATUS took the eleventh review's notes.
- 2026-12-24 UTC · Claude (AI): the colour check joined CI
  (`tools/check_colours.cjs`, its tests, and Playwright pinned as a
  test-only tool). After eleven independent reviews (the fifth to
  eleventh on 2026-12-25) it also reads covers, shapes and pseudo-elements under text,
  opacity as groups, sizes on screen, thin lines and the timeline's
  stickiness; reads every view with and without reduced motion, settling
  animations first; scrolls through each view as a visitor does, reporting
  the animations the page's scripts play and the changes they make to its
  elements, and where frames stopped; and leaves out only the logotype. To
  pass it, the page changed in seven places, each the smallest change
  found:
  - the timeline no longer saturates past its own colours toward ∞ (its
    spectrum stays muted; toward 0 it still greys like the rest);
  - its stages are darker, each in lightness only, so their light numbers
    reach 4.5:1 at every axis position (the warm end changed most; stage
    014's first stop is unchanged, and on average it stays darker than
    013);
  - the years above the timeline are grey, not faint;
  - the faint grey of the large numerals is a little darker in light mode;
  - the plates' captions are ink2, not grey;
  - the history wing's footnote mark takes the wing's bone-grey (it was
    grey on the night ground);
  - the fugue diagram's labels stay at full strength while the entries
    wait; only the notes dim.

  The wordmark is marked as the logotype, which WCAG leaves out of
  contrast; the check also leaves it out of "words stay ink", its purple
  dot being a mark, not a word.
- 2026-12-24 UTC · Claude (AI): the midpoint study became the page, with its
  project figures in words, and `tools/check_page.py` joined CI. After its
  independent review: the exact policy, links only to listed addresses, and
  numbers read in attributes, all script strings and CSS too.
- 2026-12-21 UTC · Claude (AI): a lab page for Gemini's Living Society layer, at
  the founder's direction to incorporate it after everyone signs off. Gemini's
  files are unchanged; the page keeps the layer off until turned on.
- 2026-12-21 UTC · Claude (AI): the founder's rule for numbers on the site
  (decision 0023) replaces the claims rule in `AGENTS.md`.
- 2026-12-21 UTC · Claude (AI): set up the repository, with Muse's design
  language.
