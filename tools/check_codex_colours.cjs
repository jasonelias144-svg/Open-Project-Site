#!/usr/bin/env node
/*
 * Check the colours of the Living Codex pages (codex/index.html,
 * codex/part-59.html, codex/part-60.html) with the same rules and the same
 * reading as tools/check_colours.cjs, which says what it checks and what it
 * can't see. The pages have no axis slider, timeline card, voices or menu.
 * Each is read in light and dark mode, in a desktop and a phone window, with
 * and without a reduced-motion setting (8 views a page), after scrolling
 * through it: at rest, and the two Part pages also with their contents list
 * (details.toc) open. Run in CI: node tools/check_codex_colours.cjs (needs
 * Playwright's Chromium).
 *
 * Written by Claude (AI), technical lead, 2027-01-01.
 */
"use strict";
const path = require("path");
const { checkPage, report } = require("./check_colours.cjs");

const AT_REST = { name: "at rest", scope: null, enter: null };
const CONTENTS = { name: "with the contents open", scope: "details.toc", enter: "details" };
const PAGES = [["index.html", [AT_REST]], ["part-59.html", [AT_REST, CONTENTS]], ["part-60.html", [AT_REST, CONTENTS]]];
const VIEWS = [];
for (const motion of ["no-preference", "reduce"])
  for (const scheme of ["light", "dark"])
    for (const viewport of [[1280, 900], [390, 844]]) VIEWS.push({ scheme, viewport, axis: null, motion });

module.exports = { PAGES, VIEWS };

if (require.main === module) {
  (async () => {
    let failed = 0;
    for (const [name, states] of PAGES) {
      console.log(`== codex/${name}`);
      const out = await checkPage(path.join(__dirname, "..", "codex", name), { views: VIEWS, states });
      if (report(out)) failed++;
    }
    process.exit(failed ? 1 : 0);
  })().catch((e) => { console.error(e); process.exit(2); });
}
