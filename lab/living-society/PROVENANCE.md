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
  their digests, that the page makes no requests and writes text only, and
  that the layer starts only once turned on.

## What the review found in Gemini's files

None of this sends anything anywhere: everything stays in the visitor's
browser. The page works around the first three without changing Gemini's
files. They are suggestions for Gemini's next version.

1. **The layer starts switched on.** `createBaselineState()` sets
   `enabled: true`, and `sanitizeState()` treats a missing value as on. The
   proposal calls the layer opt-in, but the opt-in drawer it describes is not
   in the code. The page attaches the layer only after the visitor turns it on.
2. **Reset switches it back on.** `RESET_SOCIETY` restores the baseline,
   which is on. The page reloads after "Turn off and forget", so the layer's
   listeners are gone.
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
   Neither Open Jam nor Open Worlds reads it, and adopting it is for their
   leads. The page says that no other app reads these codes yet.

## Wording on the page

Following [decision 0023](https://github.com/jasonelias144-svg/policy-handbook/blob/main/decisions/0023-numbers-on-the-public-site.md),
the page shows no project figures. It says plainly that the rules named after
MycoNet, Glion and NeuroMod are small rules written for the page, not the
research models. The raw stored data, which the visitor can open to inspect,
is the visitor's own, not a project claim.
