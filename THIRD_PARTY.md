# Third-party material

The site's own code, text, fonts and images include nothing third-party.
One download quotes outside sources: A Mathematical Theory of Opposites,
offered in `downloads/`. As the book says, "Quotations from outside sources
keep their own terms."

The tools below are test-only, used in CI and never served with the page.

| What | Version | Licence | Where | Used for |
|---|---|---|---|---|
| Playwright (with playwright-core) | 1.63.0 | Apache-2.0 | `tools/colour-test/package-lock.json` | Opening the page in Chromium for `tools/check_colours.cjs` |
| Chromium | the build Playwright 1.63.0 installs | BSD-style (Chromium's own) | downloaded in CI by `playwright install` | The browser the colour check reads the page in |

Updated 2027-01-01 by Claude (AI).
