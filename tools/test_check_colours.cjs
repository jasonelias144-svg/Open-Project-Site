#!/usr/bin/env node
/*
 * Tests for tools/check_colours.cjs: small pages, each built to break one
 * rule (or to pass), checked in a browser as the site's page is.
 * Run: node tools/test_check_colours.cjs (needs Playwright's Chromium).
 * Written by Claude (AI), technical lead, 2026-12-24.
 */
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const assert = require("assert");
const { checkPage, ratio, oklch, hue } = require("./check_colours.cjs");

const VIEWS = [{ scheme: "light", viewport: [800, 600], axis: null }];
const STATES = [{ name: "at rest", scope: null, enter: null }];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "colours-"));
let n = 0;
function page(body, style = "") {
  const f = path.join(dir, `p${n++}.html`);
  fs.writeFileSync(f, `<!doctype html><html><head><meta charset="utf-8"><style>
    body{margin:0;background:#fff;color:#000;font:16px/1.5 sans-serif}${style}</style></head>
    <body>${body}</body></html>`);
  return f;
}
const rules = (out) => out.problems.map((p) => p.rule);
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("WCAG's arithmetic: black on white is 21:1, and the known pairs", async () => {
  assert.equal(ratio([0, 0, 0], [1, 1, 1]).toFixed(2), "21.00");
  assert.equal(ratio([0x76 / 255, 0x76 / 255, 0x76 / 255], [1, 1, 1]).toFixed(2), "4.54"); // #767676, the usual threshold grey
  assert.equal(hue([0.8, 0.1, 0.1], 0.08), "red");
  assert.equal(hue([0.1, 0.2, 0.8], 0.08), "blue");
  assert.equal(hue([0.42, 0.31, 0.64], 0.08), null, "purple is neither");
  assert.ok(oklch([0.5, 0.5, 0.5]).C < 0.001, "grey has no chroma");
});
test("ink text with good contrast passes", async () => {
  const out = await checkPage(page(`<p>Black.</p><p style="color:#565a60">Grey.</p>`), { views: VIEWS, states: STATES });
  assert.deepEqual(out.problems, []);
  assert.equal(out.texts, 2);
});
test("small grey text below 4.5:1 is a contrast problem", async () => {
  const out = await checkPage(page(`<p style="color:#999">Too faint.</p>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(out), ["contrast"]);
});
test("large text needs 3:1, small text 4.5:1", async () => {
  const big = await checkPage(page(`<p style="color:#8a8e94;font-size:30px">Big.</p>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(big), [], "3.3:1 is enough at 30px");
  const bold = await checkPage(page(`<p style="color:#8a8e94;font-size:19px;font-weight:700">Bold.</p>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(bold), [], "and at 19px bold");
  const small = await checkPage(page(`<p style="color:#8a8e94;font-size:19px">Small.</p>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(small), ["contrast"], "not at 19px regular");
});
test("over a gradient, the worst stop counts", async () => {
  const out = await checkPage(page(`<p style="color:#fff;background:linear-gradient(90deg,#222,#ddd)">On a gradient.</p>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(out), ["contrast"]);
});
test("opacity is applied to the text", async () => {
  const out = await checkPage(page(`<div style="opacity:.3"><p>Faded.</p></div>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(out), ["contrast"]);
});
test("a saturate filter is applied to text and background", async () => {
  // At saturate(0) the pair is two greys of equal luminance-ish weight.
  const out = await checkPage(page(`<div style="filter:saturate(0)"><p style="color:#ff0000;background:#009500">Same grey.</p></div>`), { views: VIEWS, states: STATES });
  assert.ok(rules(out).includes("contrast"));
});
test("a filter it doesn't model is a problem, not a pass", async () => {
  const out = await checkPage(page(`<div style="filter:blur(1px)"><p>Blurred.</p></div>`), { views: VIEWS, states: STATES });
  assert.ok(rules(out).includes("unread"));
});
test("what's behind text is found by position, not by the document's nesting", async () => {
  const body = `<div style="position:relative;height:120px">
    <div style="position:absolute;inset:0;background:#111"></div>
    <span id="t" style="position:absolute;left:10px;top:10px;color:WHAT">Over the dark box.</span></div>`;
  const light = await checkPage(page(body.replace("WHAT", "#fff")), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(light), [], "white on the dark sibling passes");
  const dark = await checkPage(page(body.replace("WHAT", "#000")), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(dark), ["contrast"], "black on it fails, though its parent paints nothing");
});
test("coloured prose breaks 'words stay ink'; in code it doesn't", async () => {
  const prose = await checkPage(page(`<p style="color:#9c2a1f">Red words.</p>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(prose), ["ink"]);
  const code = await checkPage(page(`<p><code style="color:#9c2a1f">red()</code></p>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(code), []);
});
test("red text and blue text on one page is a problem, even in code", async () => {
  const out = await checkPage(page(`<p><code style="color:#a3201a">red</code></p><p style="margin-top:400px"><code style="color:#1d3fa6">blue</code></p>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(out), ["red and blue text"]);
});
test("red painted beside blue is a problem; far apart, a note", async () => {
  const pair = (gapPx) => `<div style="display:flex;gap:${gapPx}px"><div style="width:60px;height:40px;background:#b3261e"></div><div style="width:60px;height:40px;background:#1f3fae"></div></div>`;
  const near = await checkPage(page(pair(10)), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(near), ["red, white and blue"]);
  const far = await checkPage(page(pair(300)), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(far), []);
  assert.equal(far.notes.length, 1);
});
test("pale tints don't count as red or blue", async () => {
  const out = await checkPage(page(`<div style="display:flex"><div style="width:60px;height:40px;background:#f2d6c2"></div><div style="width:60px;height:40px;background:#c7d7ef"></div></div>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(out), []);
});
test("text in a pseudo-element, and an image's pixels, are problems it can't read", async () => {
  const pseudo = await checkPage(page(`<p class="x">Text.</p>`, `.x::after{content:" more"}`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(pseudo), ["unread"]);
  const img = await checkPage(page(`<img alt="" width="20" height="20" src="data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACwAAAAAAQABAAACAkQBADs=">`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(img), ["unread"]);
});
test("pictures and the logotype are left out, and counted", async () => {
  const out = await checkPage(page(`<svg role="img" aria-label="x" width="200" height="40"><text x="5" y="20" fill="#ccc">label</text></svg>
    <a data-logotype href="#">LOGO<span style="color:#d8c8f0">·</span></a><div aria-hidden="true" style="color:#ddd">ornament</div>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(out), []);
  assert.equal(out.left, 4);
});
test("a canvas's pixels are read", async () => {
  const body = `<canvas id="c" width="200" height="40"></canvas><script>
    const x = document.getElementById("c").getContext("2d");
    x.fillStyle = "#b3261e"; x.fillRect(0, 0, 60, 40); x.fillStyle = "#1f3fae"; x.fillRect(70, 0, 60, 40);</script>`;
  const out = await checkPage(page(body), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(out), ["red, white and blue"]);
});
test("in dark mode the page's own colours are read", async () => {
  const f = page(`<p>Words.</p>`, `@media (prefers-color-scheme:dark){body{background:#111;color:#333}}`);
  const out = await checkPage(f, { views: [{ scheme: "dark", viewport: [800, 600], axis: null }], states: STATES });
  assert.deepEqual(rules(out), ["contrast"]);
});
test("a page without the axis slider can't be checked at an axis position", async () => {
  const out = await checkPage(page(`<p>No slider.</p>`), { views: [{ scheme: "light", viewport: [800, 600], axis: 50 }], states: STATES });
  assert.deepEqual(rules(out), ["unread"]);
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log("ok - " + name); }
    catch (e) { failed++; console.log("not ok - " + name + ": " + e.message); }
  }
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`${tests.length - failed} colour-check tests passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
