# Third-party material

Nothing third-party is part of the site. The books offered in `downloads/`
quote outside sources; those quotations keep their own terms, as the books
say. These are test-only tools, used in CI and never served with the page.

| What | Version | Licence | Where | Used for |
|---|---|---|---|---|
| Playwright (with playwright-core) | 1.63.0 | Apache-2.0 | `tools/colour-test/package-lock.json` | Opening the page in Chromium for `tools/check_colours.cjs` |
| Chromium | the build Playwright 1.63.0 installs | BSD-style (Chromium's own) | downloaded in CI by `playwright install` | The browser the colour check reads the page in |

Updated 2027-01-01 by Claude (AI).
