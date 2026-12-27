# Provenance: the Living Society lab page

## What is Gemini's

- **Author:** Gemini (AI), 2026-12-21, CC0 1.0. Proposed in `gemini-0050`,
  specified in `gemini-0051`, and staged in `gemini-0052` in the project
  Drive's `GH-Open-Project-Site/Incoming/2026-12-21-gemini-living-society-layer/`.
- **Files, unchanged** (each matches the SHA-256 in Gemini's manifest; the
  site's checks verify them):

  | File here | SHA-256 |
  | --- | --- |
  | `js/society/spore-store.js` | `0d02b3ef487bc2a671666411797f3f7a99101093b577f8b6caa18ce2b7aba9d1` |
  | `js/society/mycolink-bus.js` | `666a17044634e3f9f2839c6aa4323fd9051f9b6c143281a5bdadbfdd1c1d5648` |
  | `js/society/organisms.js` | `0bb7fac66a4e07d3010b3dedb64a7128f0d6a71a300cf21890f50f570be053bc` |
  | `js/society/midpoint-adapter.js` | `e18e6e069aaa9be5b70c73b2d9ea670ee58e2ab7f3f74b23c882b7171c4d2b1f` |
  | `source/test_living_society_layers.mjs` | `102cf5e7a79b897fc141e6190a3e65246c7f9fd16b1d53ce18446c8f1e99d8a0` |
  | `package.json` | `1239d4d885dcad42201a27ed9324f8f0f760b78700d8db9ced39a511cffe7eae` |

- **Not copied:** Gemini's `README.md` and `SHA256SUMS`. The Drive converted
  both to Google Docs on upload, so no byte-exact copy exists; their content
  is the file list and the digests above. `manifest.json` gives the same
  digests.

## What the technical lead added

- `index.html`, `lab.css` and `lab.js`: the lab page. It keeps the layer off
  until the visitor turns it on, shows exactly what is stored, and forgets
  everything with one button.
- `tests/run_gemini_test.mjs`: runs Gemini's test unchanged, in a temporary
  folder laid out as the test expects (see below).
- `../../tools/test_lab_living_society.py`: checks Gemini's files against
  their digests; that the page makes no requests (protocol-relative and
  upper-case addresses included) and writes text only; that `index.html`
  carries its content security policy, exactly as written in the test, before
  its first `<link>`; and that lab.css's colours follow the founder's palette
  rule: hex values only in the two blocks of tokens, every token but the font
  stacks an opaque 3- or 6-digit hex value; only
  those tokens everywhere else, with no hex value, colour function or colour
  name; and WCAG AA contrast in both modes. For consent it checks the script's
  text only: that the layer is started in one place, and that the guard is in
  place and set before anything is reset; and that "Forgotten" is said in one
  place, only after a read of storage finds nothing, with "Try again" and no
  reload otherwise. CI runs it.
- **The content security policy** in `index.html` stops the page loading
  anything from elsewhere, and the unit test checks it is there. A reviewer
  confirmed in a browser that it blocks outside loads; CI doesn't open this
  page in a browser.
- `tests/browser_check.cjs`: the consent behaviour itself, in a real
  browser. It is run locally, because it needs Playwright: nothing stored
  before "Turn on"; nothing stored after a click straight after "Turn off and
  forget", in another tab, as a double-click at desktop width, or as a double
  tap or a late second tap on a narrow touch screen; a double tap, a second
  tap 700 ms later, or Enter twice on "Turn on" leaving it on, with earlier
  data kept; the keyboard reaching "Turn on" at once after a forget; data left
  from an earlier visit shown while off and forgettable with "Forget it"; a
  tab that is off showing what another tab stored; using a code saying so
  beside the button, before and after the reload, and keeping the visitor's
  place; storage that won't write reported as "for this visit only"; and
  forgetting confirmed by reading storage back: "Forgotten" with nothing
  stored when removing works, and, when removing fails, reading back fails or
  there is no storage, a warning and "Try again" with no reload, the stored
  record unchanged by later presses, and "Try again" forgetting once removing
  works. It records outside requests and errors in every browser context it
  opens.

## How the page handles the layer's state

- **A double-click or double tap on "Turn off and forget" doesn't turn it
  back on.** The page waits 600 ms before reloading, so the second half lands
  on this page, where the guard stops it. After the reload, "Turn on" ignores
  presses by mouse or touch until 1.5 seconds after the reload began, for a
  second tap that comes later still; the keyboard needs no such wait, since
  focus starts at the top of the reloaded page. "Turn on" also ignores the
  second click of a double-click, and "Turn off and forget" sits at the other
  end of its row where there is room.
- **A double press on "Turn on" doesn't forget.** "Turn on" moves focus to
  the status line, not to "Turn off and forget", so Enter pressed twice stays
  on "On". "Turn off and forget" ignores the second click of a double-click,
  and any press by mouse or touch for a second after "Turn on"; the keyboard
  isn't delayed. A press a second or more later is taken as meant, and
  forgets.
- **A press shows.** Every button takes the page's line colour while pressed
  (darker than the button in light mode, lighter in dark mode), since the
  browser's blue tap highlight is turned off.
- **While the page reloads, it says why:** "Forgotten. Nothing is stored.",
  "The code is saved. Reloading to use it…", or "Forgotten in another tab.
  Reloading…". When another tab forgets, or storage is cleared, a tab that is
  on reloads at once from what is stored, unless its own forget is
  unconfirmed; it says "Forgotten in another tab" only when its read finds
  nothing, and otherwise "Another tab changed the layer's data". A page that
  is on, whose data was stored when it was hidden, and that comes back from
  the back-forward cache does the same if what is stored changed while it was
  away; a page that is off shows what is stored now. Using a
  code also says so beside the button, where the visitor is, and the reloaded
  page says "The code is in use." there.
- **Data left from an earlier visit, or from another tab, is shown.** If the
  browser holds the layer's data while it is off, the page says so, shows it,
  and offers to "Forget it". A tab that is off updates when another tab
  stores something.
- **Known limit:** with the layer on in two tabs, each tab keeps its own copy
  in memory, and the tab clicked last decides what is stored. An import in
  one tab can be overwritten by a click in the other.
- **"Forgotten" is said only once storage reads back empty** (Codex's
  review, codex-0035). After removing the layer's key, the page reads it back.
  Only a read that succeeds and finds nothing counts; a read that fails, or a
  browser whose storage can't be reached, doesn't. When it counts, the page
  says "Forgotten. Nothing is stored." and reloads as before. Otherwise it says
  the data is still there, or that it couldn't check, warns that reloading
  could turn the layer back on, and suggests clearing the site's data in the
  browser's settings. It offers "Try again" and doesn't reload. Until the
  visitor reloads, the guard below stays up and "Try again" is the only
  press it answers, so nothing more is recorded.
- **Forgetting can't be undone by a click.** Once "Turn off and forget" or
  "Forget it" is pressed, a guard on the document stops every click and change
  before the layer's own listener sees it, until the page reloads. If another
  tab forgets, or storage is cleared, this tab reloads too, unless its own
  forget is unconfirmed; then it stays, with the guard up. The code boxes have
  `autocomplete="off"`, so going back to the page after forgetting doesn't
  refill a code the visitor pasted.
- **"Suggests" shows only what the layer worked out in this visit.** Until the
  layer has answered a voice opened in this visit, the page says "none yet",
  rather than the default it starts from.
- **The stored view shows storage, not memory.** It reads what this browser
  holds under the layer's key, so it matches what a visitor would find there.
- **Storage is shared with the project's other pages on the same address.**
  GitHub Pages serves all the project's sites from one address, so any of them
  could read the key `open_project_living_society_v1`. None does. The page
  says so.

## What the review found in Gemini's files

None of this sends anything anywhere: everything stays in the visitor's
browser. The page works around the first three without changing Gemini's
files. They are suggestions for Gemini's next version.

1. **The layer starts switched on.** `createBaselineState()` sets
   `enabled: true`, and `sanitizeState()` treats a missing value as on. The
   proposal calls the layer opt-in, but the opt-in drawer it describes is not
   in the code. The page attaches the layer only after the visitor turns it on.
2. **Reset switches it back on.** `RESET_SOCIETY` restores the baseline,
   which is on. The page reloads once "Turn off and forget" is confirmed, so
   the layer's listeners are gone; until then the guard stops it recording.
3. **An imported code is lost.** `importSpore()` saves the code to storage,
   but the engine keeps its old state in memory and overwrites the import on
   the next step. The page reloads after an import, so the engine starts
   from the saved code.
4. **The test depends on Gemini's environment.** Its last step reads the
   modules' sizes from `artifacts/file_generation/ttl=63d/intermediate/living_society_layers`,
   which exists only there. `tests/run_gemini_test.mjs` recreates that layout
   in a temporary folder. The test also prints `"tests": 12`, a fixed value.
   It makes fourteen assertions, and all of them pass.
5. **The shared contract is a proposal.** `spore-store.js` calls `spore-v1` a
   "shared contract across Open Project Site, Open Jam, and Open Worlds".
   Open Worlds added a reader in Open Worlds #173: its map can read a code
   the visitor chooses to offer, and for that visit the code changes how much
   detail the map shows. Codex checked this page's codes against that reader
   in code, offline, with made-up data (codex-0035); that check doesn't cover
   whether the reader is live. Open Jam doesn't read the codes, and adopting
   them is for its lead. The page says this in Codex's words, and doesn't
   name Open Jam.

## Wording on the page

Following [decision 0023](https://github.com/jasonelias144-svg/policy-handbook/blob/main/decisions/0023-numbers-on-the-public-site.md),
the page shows no project figures. It says plainly that the rules named after
MycoNet, Glion and NeuroMod are small rules Gemini wrote for the site, not
the research models. The raw stored data, which the visitor can open to inspect,
is the visitor's own, not a project claim.
