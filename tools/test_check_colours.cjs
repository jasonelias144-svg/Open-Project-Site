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
const { checkPage, report, ratio, oklch, hue } = require("./check_colours.cjs");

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
// Red painted within 24px of blue: a note for the eye, not a problem.
const isNear = (out) => out.notes.some((n) => / within 24px of blue .*; for the eye$/.test(n));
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
test("a saturate filter is applied as the specification defines it", async () => {
  // saturate(0) turns pure red into the grey 0.213 (the red weight).
  const out = await checkPage(page(`<div style="filter:saturate(0)"><p style="color:#ff0000">Grey now.</p></div>`), { views: VIEWS, states: STATES, keep: true });
  const fg = out.measured[0].texts[0].fg;
  for (const ch of fg.slice(0, 3)) assert.ok(Math.abs(ch - 0.213) < 1e-6, "each channel is 0.213: " + fg);
  // And text that passes in colour fails once a filter greys it.
  const greyed = await checkPage(page(`<div style="filter:saturate(0)"><p style="color:#fff;background:#00a0ff">On sky blue.</p></div>`), { views: VIEWS, states: STATES });
  const coloured = await checkPage(page(`<p style="color:#fff;background:#0060c0">On blue.</p>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(coloured), []);
  assert.deepEqual(rules(greyed), ["contrast"]);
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
test("red and blue text in one line on a light ground is a problem, even in code; apart, or on a dark ground, a note", async () => {
  const apart = await checkPage(page(`<p><code style="color:#a3201a">red</code></p><p style="margin-top:400px"><code style="color:#1d3fa6">blue</code></p>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(apart), []);
  assert.ok(apart.notes.some((n) => n.endsWith("both appear, never in one line")), JSON.stringify(apart.notes));
  const formula = `<p><code><span style="color:#a3201a">0</span> · <span style="color:#1d3fa6">∞</span> = 1</code></p>`;
  const line = await checkPage(page(formula), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(line), ["red and blue text"]);
  assert.ok(line.problems[0].detail.endsWith("in one line on a light ground"), line.problems[0].detail);
  const dark = await checkPage(page(`<div style="background:#16181d;color:#e6e6e6;padding:8px">${formula.replace(/#a3201a/, "#ff6b6b").replace(/#1d3fa6/, "#7aa2ff")}</div>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(dark), []);
  assert.ok(dark.notes.some((n) => n.includes("in one line on a ground that isn't light")), JSON.stringify(dark.notes));
});
test("one line is a line as the page draws it: an inline flex, MathML, one SVG drawing, a flex row", async () => {
  const R = "#a3201a", B = "#1d3fa6";
  const cases = {
    "an inline flex in code": `<p><code style="display:inline-flex;gap:.25em"><span style="color:${R}">0</span><span>·</span><span style="color:${B}">∞</span></code></p>`,
    "MathML": `<p><math><mi style="color:${R}">x</mi><mo>+</mo><mi style="color:${B}">y</mi></math></p>`,
    "one SVG drawing": `<svg width="200" height="40"><text x="10" y="25" fill="${R}">0</text><text x="40" y="25" fill="${B}">∞</text></svg>`,
    "a flex row of code": `<div style="display:flex;gap:8px"><code style="color:${R}">0</code><code style="color:${B}">∞</code></div>`,
  };
  for (const [name, body] of Object.entries(cases)) {
    const out = await checkPage(page(body), { views: VIEWS, states: STATES });
    assert.ok(rules(out).includes("red and blue text"), name + ": " + JSON.stringify(out.problems));
  }
});
test("one line through wrappers and boxes: display: contents, tiles in an inline flex, a block in an inline-block, an inline grid, a grid row of labels, a raised exponent, tiles with screen-reader labels or stacked captions", async () => {
  const R = "#a3201a", B = "#1d3fa6";
  const SR = "position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)";
  const COL = "display:flex;flex-direction:column;align-items:center";
  const L1 = "the number of stones in the garden", L2 = "the size of the garden, without end";
  const cases = {
    "contents wrappers in an inline flex": `<p><code style="display:inline-flex;gap:.25em"><span style="display:contents"><span style="color:${R}">0</span></span><span>·</span><span style="display:contents"><span style="color:${B}">∞</span></span></code></p>`,
    "a contents wrapper around a flex row's items": `<div style="display:flex;gap:8px"><span style="display:contents"><code style="color:${R}">0</code><code style="color:${B}">∞</code></span></div>`,
    "grid tiles in an inline flex": `<p><code style="display:inline-flex;gap:4px"><span style="display:grid;place-items:center;color:${R}">0</span><span style="display:grid;place-items:center;color:${B}">∞</span></code></p>`,
    "a block inside an inline-block": `<p><code><span style="display:inline-block"><span style="display:block;color:${R}">0</span></span> · <span style="color:${B}">∞</span></code></p>`,
    "an inline grid": `<p><code style="display:inline-grid;grid-auto-flow:column;gap:4px"><span style="color:${R}">0</span><span style="color:${B}">∞</span></code></p>`,
    "a grid row of short labels": `<div style="display:grid;grid-template-columns:auto auto;justify-content:start;gap:8px"><code style="color:${R}">0</code><code style="color:${B}">∞</code></div>`,
    "a raised exponent": `<p><code><span style="color:${R}">x</span><span style="color:${B};vertical-align:.3em">2</span></code></p>`,
    "a flex row of column tiles": `<code style="display:flex;gap:6px"><span style="display:flex;flex-direction:column;align-items:center"><span style="color:${R}">0</span></span><span style="display:flex;flex-direction:column;align-items:center"><span style="color:${B}">∞</span></span></code>`,
    "grid cells holding a block glyph": `<code style="display:grid;grid-template-columns:auto auto;justify-content:start;gap:6px"><span><span style="display:block;color:${R}">0</span></span><span><span style="display:block;color:${B}">∞</span></span></code>`,
    "short labels in a grid, each in a paragraph": `<div style="display:grid;grid-template-columns:auto auto;justify-content:start;gap:12px"><div><p style="margin:0"><code style="color:${R}">0</code></p></div><div><p style="margin:0"><code style="color:${B}">∞</code></p></div></div>`,
    "contents wrappers around tiles holding a block glyph": `<code style="display:flex;gap:.3em"><span style="display:contents"><span><span style="display:block;color:${R}">0</span></span></span><span>·</span><span style="display:contents"><span><span style="display:block;color:${B}">∞</span></span></span></code>`,
    "tiles each with a label for screen readers": `<code style="display:flex;gap:.3em"><span><span aria-hidden="true" style="color:${R}">0</span><span style="${SR}">red zero</span></span><span>·</span><span><span aria-hidden="true" style="color:${B}">∞</span><span style="${SR}">blue infinity</span></span></code>`,
    "tiles with a caption under each glyph": `<code style="display:flex;gap:.6em;align-items:flex-start"><span><span style="color:${R}">0</span><small style="display:block">stone</small></span><span>·</span><span><span style="color:${B}">∞</span><small style="display:block">garden</small></span></code>`,
    "column tiles with a caption": `<code style="display:flex;gap:.6em"><span style="${COL}"><span style="color:${R}">0</span><small>none</small></span><span style="${COL}"><span>·</span></span><span style="${COL}"><span style="color:${B}">∞</span><small>all</small></span></code>`,
    "tiles with a ruby annotation": `<code style="display:flex;gap:.5em;padding-top:1em"><span><ruby><span style="color:${R}">0</span><rt>stone</rt></ruby></span><span>·</span><span><ruby><span style="color:${B}">∞</span><rt>garden</rt></ruby></span></code>`,
    "a sum with limits in a tile": `<code style="display:flex;align-items:center;gap:.2em"><span style="${COL}"><small>n</small><span style="color:${R};font-size:1.6em">∑</span><small>i=1</small></span><span style="color:${B}">x</span></code>`,
    "a table row in a one-line flex item": `<div style="display:flex;gap:1em"><div><table style="border-collapse:collapse"><tr><td><code style="color:${R}">0</code></td><td><code>·</code></td><td><code style="color:${B}">∞</code></td></tr></table></div><div><code>= 1</code></div></div>`,
    "floats in a one-line grid item": `<div style="display:grid;grid-template-columns:auto auto;justify-content:start;gap:1em"><div><p style="float:left;margin:0 .5em 0 0"><code style="color:${R}">0</code></p><p style="float:left;margin:0"><code style="color:${B}">∞</code></p></div><div><code>= 1</code></div></div>`,
    "tiles whose caption wraps": `<code style="display:flex;gap:.6em;align-items:flex-start"><span style="max-width:5em"><span style="color:${R}">0</span><small style="display:block">the number of stones in the garden</small></span><span>·</span><span style="max-width:5em"><span style="color:${B}">∞</span><small style="display:block">the size of the garden, without end</small></span></code>`,
    "column tiles whose caption wraps": `<code style="display:flex;gap:.6em"><span style="${COL};width:6em;text-align:center"><span style="color:${R}">0</span><small>the number of stones in the garden</small></span><span style="${COL}"><span>·</span></span><span style="${COL};width:6em;text-align:center"><span style="color:${B}">∞</span><small>the size of the garden, without end</small></span></code>`,
    "tiles with a wrapping annotation placed under the glyph": `<div style="padding-bottom:4em"><code style="display:flex;gap:.3em"><span style="position:relative"><span style="color:${R}">0</span><small style="position:absolute;left:0;top:100%;width:9em">zero, the number of stones</small></span><span>·</span><span style="position:relative"><span style="color:${B}">∞</span><small style="position:absolute;left:4em;top:100%;width:9em">infinity, the size of it</small></span></code></div>`,
    "tiles with a caption and a label for screen readers": `<code style="display:flex;gap:.6em;align-items:flex-start"><span><span style="color:${R}">0</span><small style="display:block">stone</small><span style="${SR}">zero, stone</span></span><span>·</span><span><span style="color:${B}">∞</span><small style="display:block">garden</small><span style="${SR}">infinity, garden</span></span></code>`,
    "column tiles with a wrapping caption above the glyph": `<code style="display:flex;gap:.6em;align-items:flex-end"><span style="${COL};width:6em;text-align:center"><small>${L1}</small><span style="color:${R}">0</span></span><span>·</span><span style="${COL};width:6em;text-align:center"><small>${L2}</small><span style="color:${B}">∞</span></span></code>`,
    "tiles with a wrapping caption set first as a block": `<code style="display:flex;gap:.6em;align-items:flex-end"><span style="max-width:5em"><small style="display:block">${L1}</small><span style="color:${R}">0</span></span><span>·</span><span style="max-width:5em"><small style="display:block">${L2}</small><span style="color:${B}">∞</span></span></code>`,
    "a sum whose upper limit wraps": `<code style="display:flex;gap:.3em;align-items:flex-end"><span style="${COL};width:5em;text-align:center"><small>every stone in the garden</small><span style="color:${R};font-size:1.6em">∑</span></span><span style="color:${B};font-size:1.6em">x</span></code>`,
    "a glyph, a line break, then a caption that wraps": `<code style="display:flex;gap:.6em;align-items:flex-start"><span style="max-width:6em"><span style="color:${R}">0</span><br><small>${L1}</small></span><span>·</span><span style="max-width:6em"><span style="color:${B}">∞</span><br><small>${L2}</small></span></code>`,
    "a glyph beside a caption that wraps, in a flex tile": `<code style="display:flex;gap:.6em;align-items:flex-start"><span style="display:flex;gap:.3em"><span style="color:${R}">0</span><small style="max-width:6em">${L1}</small></span><span>·</span><span style="display:flex;gap:.3em"><span style="color:${B}">∞</span><small style="max-width:6em">${L2}</small></span></code>`,
    "captioned tiles low on a tall page": `<div style="height:1500px"></div><code style="display:flex;gap:.6em;align-items:flex-start"><span style="max-width:5em"><span style="color:${R}">0</span><small style="display:block">${L1}</small></span><span>·</span><span style="max-width:5em"><span style="color:${B}">∞</span><small style="display:block">${L2}</small></span></code><div style="height:1500px"></div>`,
    "a group of captioned tiles inside a formula": `<code style="display:flex;gap:.6em;align-items:flex-start"><span style="display:flex;gap:.6em;align-items:flex-start"><span style="max-width:5em"><span style="color:${R}">0</span><small style="display:block">${L1}</small></span><span>·</span></span><span style="max-width:5em"><span style="color:${B}">∞</span><small style="display:block">${L2}</small></span></code>`,
    "a wrapping caption placed absolutely above the glyph": `<div style="padding-top:5em"><code style="display:flex;gap:.3em"><span style="position:relative"><span style="color:${R}">0</span><small style="position:absolute;left:0;bottom:100%;width:9em">zero, the number of stones</small></span><span style="width:8em">·</span><span style="position:relative"><span style="color:${B}">∞</span><small style="position:absolute;left:0;bottom:100%;width:9em">infinity, the size of it</small></span></code></div>`,
    "a glyph with wrapping captions above and below": `<code style="display:flex;gap:.6em;align-items:flex-start"><span style="${COL};width:6em;text-align:center"><small>${L1}</small><span style="color:${R}">0</span><small>${L2}</small></span><span>·</span><span style="${COL};width:6em;text-align:center"><small>${L1}</small><span style="color:${B}">∞</span><small>${L2}</small></span></code>`,
    "a group of captioned tiles in a plain box": `<code style="display:flex;gap:.6em;align-items:flex-start"><div><span style="display:flex;gap:.6em;align-items:flex-start"><span style="max-width:5em"><span style="color:${R}">0</span><small style="display:block">${L1}</small></span><span>·</span></span></div><span style="max-width:5em"><span style="color:${B}">∞</span><small style="display:block">${L2}</small></span></code>`,
    "a group of captioned tiles in a link": `<code style="display:flex;gap:.6em;align-items:flex-start"><a href="#x" style="color:inherit"><span style="display:flex;gap:.6em;align-items:flex-start"><span style="max-width:5em"><span style="color:${R}">0</span><small style="display:block">${L1}</small></span><span>·</span></span></a><span style="max-width:5em"><span style="color:${B}">∞</span><small style="display:block">${L2}</small></span></code>`,
    "floats side by side": `<div><p style="float:left;margin:0 16px 0 0"><code style="color:${R}">a</code></p><p style="float:left;margin:0"><code style="color:${B}">b</code></p></div>`,
    "far apart: column tiles with a wrapping caption above the glyph": `<code style="display:flex;gap:9em;align-items:flex-end"><span style="${COL};width:6em;text-align:center"><small>${L1}</small><span style="color:${R}">0</span></span><span>·</span><span style="${COL};width:6em;text-align:center"><small>${L2}</small><span style="color:${B}">∞</span></span></code>`,
    "far apart: a group of captioned tiles inside a formula": `<code style="display:flex;gap:9em;align-items:flex-start"><span style="display:flex;gap:9em;align-items:flex-start"><span style="max-width:5em"><span style="color:${R}">0</span><small style="display:block">${L1}</small></span><span>·</span></span><span style="max-width:5em"><span style="color:${B}">∞</span><small style="display:block">${L2}</small></span></code>`,
    "far apart: a glyph beside a caption that wraps, in a flex tile": `<code style="display:flex;gap:9em;align-items:flex-start"><span style="display:flex;gap:.3em"><span style="color:${R}">0</span><small style="max-width:6em">${L1}</small></span><span>·</span><span style="display:flex;gap:.3em"><span style="color:${B}">∞</span><small style="max-width:6em">${L2}</small></span></code>`,
    "far apart: captioned tiles partway down the window": `<div style="height:360px"></div><code style="display:flex;gap:9em;align-items:flex-start"><span style="max-width:5em"><span style="color:${R}">0</span><small style="display:block">${L1}</small></span><span>·</span><span style="max-width:5em"><span style="color:${B}">∞</span><small style="display:block">${L2}</small></span></code><div style="height:600px"></div>`,
    "far apart: a caption under the glyph and a note placed above it, both wrapping": `<div style="padding-top:5em"><code style="display:flex;gap:9em;align-items:flex-start"><span style="position:relative;max-width:5em"><span style="color:${R}">0</span><small style="display:block">${L1}</small><small style="position:absolute;left:0;bottom:100%;width:9em">zero, the number of stones</small></span><span>·</span><span style="position:relative;max-width:5em"><span style="color:${B}">∞</span><small style="display:block">${L2}</small><small style="position:absolute;left:0;bottom:100%;width:9em">infinity, the size of it</small></span></code></div>`,
    // The seventh review's escapes in a formula wider than 10 ems (the
    // heading's "0 · ∞ = 1" with 0 red and 1 blue): one line because each
    // glyph is side by side with the next (the eighth review's cases).
    "a formula wider than 10 ems: column tiles with wrapping captions above and below": `<code style="display:flex;gap:.6em;align-items:flex-start">${["0", "·", "∞", "=", "1"].map((t, k) => k % 2 ? `<span>${t}</span>` : `<span style="${COL};width:6em;text-align:center"><small>${L1}</small><span${k === 0 ? ` style="color:${R}"` : k === 4 ? ` style="color:${B}"` : ""}>${t}</span><small>${L2}</small></span>`).join("")}</code>`,
    "a formula wider than 10 ems: a group of captioned tiles in a plain box": `<code style="display:flex;gap:.6em;align-items:flex-start"><div><span style="display:flex;gap:.6em;align-items:flex-start"><span style="max-width:5em"><span style="color:${R}">0</span><small style="display:block">${L1}</small></span><span>·</span></span></div><span style="max-width:5em"><span>∞</span><small style="display:block">${L2}</small></span><span>=</span><span style="max-width:5em"><span style="color:${B}">1</span><small style="display:block">${L2}</small></span></code>`,
    // Centred tiles whose captions differ by a line: the glyphs overlap by
    // less than half a line, side by side (the eighth review's C1).
    "centred tiles whose captions below differ by a line": `<code style="display:flex;gap:.6em;align-items:center"><span style="${COL};width:6em;text-align:center"><span style="color:${R}">0</span><small>the number of stones</small></span><span>·</span><span style="${COL};width:6em;text-align:center"><span style="color:${B}">∞</span><small>all</small></span></code>`,
    // The bound, from below: two glyphs about 9 ems apart, each with
    // wrapping captions above and below, so only the side-by-side test
    // joins them (8 ems would miss it); and a glyph twice the size, about 9
    // of its own ems from a small one (the larger text's size counts).
    "two glyphs about 9 ems apart, captions above and below": `<code style="display:flex;gap:3.5em;align-items:flex-start">${[R, B].map((c, k) => `<span style="${COL};width:6em;text-align:center"><small>${L1}</small><span style="color:${c}">${k ? "1" : "0"}</span><small>${L2}</small></span>`).join("")}</code>`,
    // The ninth review's cases: tiles centred, so captions that differ by a
    // line set the glyphs half a line apart, in a formula wider than 10 ems:
    // one line through a chain of lines each at one height with the next.
    "a formula wider than 10 ems: centred tiles whose captions below differ by a line": `<code style="display:flex;gap:.6em;align-items:center">${[[R, "0", "the number of stones"], [null, "·"], [null, "∞", "all"], [null, "="], [B, "1", "this"]].map(([c, t, cap]) => cap ? `<span style="${COL};width:6em;text-align:center"><span${c ? ` style="color:${c}"` : ""}>${t}</span><small>${cap}</small></span>` : `<span>${t}</span>`).join("")}</code>`,
    "a formula wider than 10 ems: centred tiles, the first two in a link": `<code style="display:flex;gap:.6em;align-items:center"><a href="#x" style="color:inherit"><span style="display:flex;gap:.6em;align-items:center"><span style="${COL};width:6em;text-align:center"><span style="color:${R}">0</span><small>the number of stones</small></span><span>·</span></span></a><span style="${COL};width:6em;text-align:center"><span>∞</span><small>all</small></span><span>=</span><span style="${COL};width:6em;text-align:center"><span style="color:${B}">1</span><small>this</small></span></code>`,
    "a formula wider than 10 ems: a table, glyphs over captions of different lengths": `<table><tr>${[[R, "0", "the number of stones"], [null, "·", ""], [null, "∞", "all"], [null, "=", ""], [B, "1", "this"]].map(([c, t, cap]) => `<td style="${cap ? "width:6em;" : ""}text-align:center"><code><span${c ? ` style="color:${c}"` : ""}>${t}</span>${cap ? `<small style="display:block">${cap}</small>` : ""}</code></td>`).join("")}</tr></table>`,
    // The quarter, from below: centred tiles whose captions have a tall line
    // (line-height 2) overlap by about 0.3 of a line; 0.4 would miss them.
    "centred tiles whose glyphs overlap by about a third of a line": `<code style="display:flex;gap:.6em;align-items:center"><span style="${COL};width:6em;text-align:center"><span style="color:${R}">0</span><small style="line-height:2">the number of stones</small></span><span>·</span><span style="${COL};width:6em;text-align:center"><span style="color:${B}">∞</span><small style="line-height:2">all</small></span></code>`,
    // The tenth review's cases. Centred captioned tiles in a formula wider
    // than 10 ems, with wider tiles, or sized by captions that wrap: the
    // glyphs are a quarter of a line apart in height and out of each
    // other's reach, so only the line context joins them.
    "a formula wider than 10 ems: centred 10em tiles whose captions differ by a line": `<code style="display:flex;gap:.6em;align-items:center">${[[R, "0", "the number of stones"], [null, "·"], [null, "∞", "all"], [null, "="], [B, "1", "this"]].map(([c, t, cap]) => cap ? `<span style="${COL};width:10em;text-align:center"><span${c ? ` style="color:${c}"` : ""}>${t}</span><small>${cap}</small></span>` : `<span>${t}</span>`).join("")}</code>`,
    "a formula wider than 10 ems: centred tiles sized by captions that wrap": `<code style="display:flex;gap:.6em;align-items:center">${[[R, "0", "the number of stones in the garden"], [null, "·"], [null, "∞", "the size of the garden, without end"], [null, "="], [B, "1", "this"]].map(([c, t, cap]) => cap ? `<span style="${COL};max-width:12em;text-align:center"><span${c ? ` style="color:${c}"` : ""}>${t}</span><small>${cap}</small></span>` : `<span>${t}</span>`).join("")}</code>`,
    // A red subscript then a blue superscript: the two boxes touch, so they
    // are apart along the row, and overlap by about 0.3 of a line.
    "a red subscript then a blue superscript, in a short paragraph": `<p>Then <code>x<sub style="color:${R}">i</sub><sup style="color:${B}">2</sup></code>.</p>`,
    // The cache: the probe scrolls each text to the window's centre, so on a
    // tall page the page scrolls between two texts of one box. Measured in
    // window coordinates, the caption's fragments would be stale for the
    // glyph's line (the tenth review's T3).
    "a caption, a line break, then the glyph, low on a tall page": `<div style="height:1500px"></div><code style="display:flex;gap:.6em;align-items:flex-end">${[[R, "0"], [B, "∞"]].map(([c, t], k) => `${k ? "<span>·</span>" : ""}<span style="max-width:6em"><small>the stones in the garden</small><br><span style="color:${c}">${t}</span></span>`).join("")}</code><div style="height:1500px"></div>`,
    "a large glyph and a small one, within 10 of the large one's ems": `<code style="display:flex;gap:8em;align-items:flex-start">${[R, B].map((c, k) => `<span style="${COL};width:6em;text-align:center"><small>${L1}</small><span style="color:${c}${k ? "" : ";font-size:2em"}">${k ? "1" : "0"}</span><small>${L2}</small></span>`).join("")}</code>`,
    "floats side by side above a card's wrapping paragraph": `<div style="display:flex;gap:16px"><div style="width:14em"><p style="float:left;margin:0 1em 0 0"><code style="color:${R}">red</code></p><p style="float:left;margin:0"><code style="color:${B}">blue</code></p><p style="clear:both">and more words that run on to a second line here</p></div><div>other</div></div>`,
  };
  for (const [name, body] of Object.entries(cases)) {
    const out = await checkPage(page(body), { views: VIEWS, states: STATES });
    assert.ok(rules(out).includes("red and blue text"), name + ": " + JSON.stringify(out.problems));
  }
});
test("not one line: one block on two lines (also set tight), columns or cards of more than one line, and page columns with wrapping text or more than 10 ems apart", async () => {
  const R = "#a3201a", B = "#1d3fa6";
  const apart = (out) => rules(out).length === 0 && out.notes.some((n) => n.endsWith("both appear, never in one line"));
  const cases = {
    "one block on two lines": `<p style="width:4em"><code style="color:${R}">aaaa</code> <code style="color:${B}">bbbb</code></p>`,
    "two lines set tight": `<p style="width:4em;line-height:.8"><code style="color:${R}">aaaa</code> <code style="color:${B}">bbbb</code></p>`,
    // The eleventh review's cases: a heading set tight, a red chip with a
    // block or inline flex inside ending its first line, a blue word
    // starting its second (the chip is its own block, but its line wraps).
    "a heading set tight, a chip with an inline flex inside, then the next line": `<h2 style="width:9em;font-size:28px;line-height:.8;margin:0">The garden <span style="display:inline-flex;align-items:center;font-size:.6em;border:1px solid ${R};border-radius:4px;padding:0 .3em"><code style="color:${R}">new</code></span> <code style="color:${B}">stones</code> and more of them</h2>`,
    "a heading set tight, a chip with a block inside, then the next line": `<h2 style="width:9em;font-size:28px;line-height:.8;margin:0">The garden <span style="display:inline-block;font-size:.6em"><code style="display:block;color:${R}">new</code></span> <code style="color:${B}">stones</code> and more of them</h2>`,
    // A chain doesn't make a staircase one line: each step is at one height
    // with the next, but the red and blue ends don't overlap at all.
    "a staircase of short labels, each a little lower than the last": `<code style="display:flex;gap:.6em;align-items:flex-start">${["a", "b", "c", "d", "e"].map((t, k) => `<span style="padding-top:calc(${k} * 8px)${k === 0 ? `;color:${R}` : k === 4 ? `;color:${B}` : ""}">${t}</span>`).join("")}</code>`,
    "grid columns of more than one line": `<div style="display:grid;grid-template-columns:8em 8em;gap:16px"><p><code style="color:${R}">red</code> and more words that run on to a second line</p><p><code style="color:${B}">blue</code> and more words that run on to a second line</p></div>`,
    "a flex row of cards": `<div style="display:flex;gap:16px"><div style="width:8em"><code style="color:${R}">red</code> and more words that run on to a second line</div><div style="width:8em"><code style="color:${B}">blue</code> and more words that run on to a second line</div></div>`,
    "a sidebar link beside a page column's wrapping paragraph": `<div style="display:flex;gap:2em"><nav style="display:flex;flex-direction:column;width:8em"><a href="#a"><code style="color:${R}">Home</code></a><a href="#b" style="color:#000">About</a></nav><main style="flex:1"><p style="margin:0">Some words <a href="#c"><code style="color:${B}">blue link</code></a> and more words that run on and on to a second and third line in the main column of the page, well past the edge.</p></main></div>`,
    "a header bar above a grid's wrapping body": `<div style="display:grid;grid-template-columns:1fr 1fr;gap:1em"><header style="grid-column:1/3"><code style="color:${R}">Site</code></header><div><p style="margin:0"><code style="color:${B}">blue</code> and more words that run on to a second line here and on.</p></div><div>Short.</div></div>`,
    "a card's heading in a page column, more than 10 ems from a sidebar link": `<div style="display:flex;gap:2em"><nav style="display:flex;flex-direction:column;width:14em"><a href="#a"><code style="color:${R}">Home</code></a><a href="#b" style="color:#000">About</a></nav><main style="flex:1"><div style="display:grid;grid-template-columns:1fr 1fr;gap:1em"><div><h3 style="margin:0"><code style="color:${B}">Blue</code></h3><p style="margin:0">and more words that run on to a second line here and on and on</p></div><div><p style="margin:0">and more words that run on to a second line here and on and on</p></div></div><p>and more words that run on to a second line here and on and on and on and on, past the edge of the column</p></main></div>`,
  };
  for (const [name, body] of Object.entries(cases)) {
    const out = await checkPage(page(body), { views: VIEWS, states: STATES });
    assert.ok(apart(out), name + ": " + JSON.stringify([out.problems, out.notes]));
  }
});
test("light behind either text is enough: red on white beside blue on a dark chip, in one line, is a problem", async () => {
  const out = await checkPage(page(`<p><code><span style="color:#a3201a">0</span> · <span style="color:#7aa2ff;background:#16181d;padding:0 2px">∞</span></code></p>`), { views: VIEWS, states: STATES });
  assert.ok(rules(out).includes("red and blue text"), JSON.stringify(out.problems));
});
test("a light ground starts at OKLCH lightness 0.85: #cecece (0.851) is light, #cdcdcd (0.848) isn't", async () => {
  const on = (bg) => page(`<p style="background:${bg};padding:6px"><code><span style="color:#8f1c17">0</span> · <span style="color:#1a3796">∞</span></code></p>`);
  const light = await checkPage(on("#cecece"), { views: VIEWS, states: STATES });
  assert.ok(rules(light).includes("red and blue text"), JSON.stringify(light.problems));
  const notLight = await checkPage(on("#cdcdcd"), { views: VIEWS, states: STATES });
  assert.ok(!rules(notLight).includes("red and blue text"), JSON.stringify(notLight.problems));
  assert.ok(notLight.notes.some((n) => n.includes("in one line on a ground that isn't light")), JSON.stringify(notLight.notes));
});
test("red painted beside blue is a note for the eye, not a problem; far apart, a note too", async () => {
  const pair = (gapPx) => `<div style="display:flex;gap:${gapPx}px"><div style="width:60px;height:40px;background:#b3261e"></div><div style="width:60px;height:40px;background:#1f3fae"></div></div>`;
  const near = await checkPage(page(pair(10)), { views: VIEWS, states: STATES });
  assert.deepEqual([rules(near), isNear(near)], [[], true]);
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
test("only the logotype is left out, and counted; text in a picture is checked", async () => {
  const logo = await checkPage(page(`<a data-logotype href="#">LOGO<span style="color:#d8c8f0">·</span></a>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(logo), []);
  assert.equal(logo.left, 2);
  const picture = await checkPage(page(`<svg role="img" aria-label="x" width="200" height="40"><text x="5" y="20" font-size="16" fill="#ccc">label</text></svg>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(picture), ["contrast"]);
  const hiddenFromReaders = await checkPage(page(`<div aria-hidden="true" style="color:#ddd">ornament</div>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(hiddenFromReaders), ["contrast"]);
});
test("something painted over the text is a problem it can't read: opaque, or a scrim", async () => {
  const cover = (bg) => `<div style="position:relative"><p>Under a cover.</p><div style="position:absolute;inset:0;background:${bg}"></div></div>`;
  assert.deepEqual(rules(await checkPage(page(cover("#fff")), { views: VIEWS, states: STATES })), ["unread"]);
  assert.deepEqual(rules(await checkPage(page(cover("rgba(0,0,0,.6)")), { views: VIEWS, states: STATES })), ["unread"]);
  const empty = await checkPage(page(cover("transparent")), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(empty), [], "a cover that paints nothing changes nothing");
});
test("text over an SVG shape, a canvas, or a pseudo-element's panel can't be read", async () => {
  const over = (under, extra = "") => `<div class="h" style="position:relative;height:60px">${under}<p style="position:relative;margin:0;padding:10px">Over it.</p></div>`;
  const svg = await checkPage(page(over(`<svg style="position:absolute;inset:0" width="400" height="60"><rect width="400" height="60" fill="#000"/></svg>`)), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(svg), ["unread"]);
  const canvas = await checkPage(page(over(`<canvas width="400" height="60" style="position:absolute;inset:0"></canvas>`)), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(canvas), ["unread"]);
  const panel = await checkPage(page(over(""), `.h::before{content:"";position:absolute;inset:0;background:#000}`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(panel), ["unread"]);
  const strip = await checkPage(page(over(""), `.h::before{content:"";position:absolute;left:0;top:0;right:0;height:3px;background:#000}`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(strip), [], "a strip at the edge, away from the text, is fine");
});
test("a gradient with a colour it doesn't read is a problem, not a pass", async () => {
  // A stop it reads and one it doesn't: reading only the first, white on
  // black, would pass.
  const out = await checkPage(page(`<p style="color:#fff;background:linear-gradient(#000, oklch(0.95 0 0))">Over oklch.</p>`), { views: VIEWS, states: STATES });
  assert.ok(rules(out).length > 0 && rules(out).every((r) => r === "unread"), "only unread: " + rules(out));
});
test("a blend mode is a problem it can't read", async () => {
  const out = await checkPage(page(`<p style="mix-blend-mode:difference">Blended.</p>`), { views: VIEWS, states: STATES });
  assert.ok(rules(out).includes("unread"));
});
test("the letters' fill colour is the one read", async () => {
  const out = await checkPage(page(`<p style="color:#000;-webkit-text-fill-color:#bbb">Filled pale.</p>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(out), ["contrast"]);
});
test("opacity applies to a group, as browsers apply it", async () => {
  // White on #333 inside a half-opaque black card: on screen the letters
  // are white and the ground #999, 2.85:1. Fading each layer alone would
  // give 3.6:1, and pass at this size.
  const out = await checkPage(page(`<div style="opacity:.5;background:#000"><div style="background:#333"><p style="color:#fff;font-size:30px;margin:0">Dimmed.</p></div></div>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(out), ["contrast"]);
});
test("size is the size on screen: an SVG's viewBox and CSS transforms count", async () => {
  const svg = await checkPage(page(`<svg viewBox="0 0 1000 100" width="200" height="20"><text x="0" y="80" font-size="30" fill="#8a8e94">tiny</text></svg>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(svg), ["contrast"], "30px in a viewBox shown at a fifth is 6px");
  const css = await checkPage(page(`<p style="transform:scale(.3);transform-origin:0 0;font-size:30px;color:#8a8e94">Scaled.</p>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(css), ["contrast"]);
});
test("a pseudo-element's gradient and a range input's track are read for red and blue", async () => {
  const strip = await checkPage(page(`<div class="s" style="position:relative;height:40px"></div>`, `.s::before{content:"";position:absolute;left:0;top:0;width:120px;height:10px;background:linear-gradient(90deg,#b3261e,#1f3fae)}`), { views: VIEWS, states: STATES });
  assert.deepEqual([rules(strip), isNear(strip)], [[], true]);
  const track = await checkPage(page(`<input type="range" aria-label="x">`, `input[type=range]::-webkit-slider-runnable-track{height:4px;background:linear-gradient(90deg,#1f3fae,#b3261e)}`), { views: VIEWS, states: STATES });
  assert.deepEqual([rules(track), isNear(track)], [[], true]);
});
test("text styled through ::first-line is a problem it can't read", async () => {
  const out = await checkPage(page(`<p class="f">First line.</p>`, `.f::first-line{color:#bbb}`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(out), ["unread"]);
});
test("thin paints count: a straight SVG line's stroke and a 1px hairline", async () => {
  const line = await checkPage(page(`<svg width="200" height="60"><line x1="0" y1="30" x2="200" y2="30" stroke="#1f3fae" stroke-width="2"/><circle cx="100" cy="30" r="6" fill="#b3261e"/></svg>`), { views: VIEWS, states: STATES });
  assert.deepEqual([rules(line), isNear(line)], [[], true], "a blue line under a red note");
  const hair = await checkPage(page(`<div style="height:1px;width:200px;background:#1f3fae"></div><div style="margin-top:6px;width:40px;height:20px;background:#b3261e"></div>`), { views: VIEWS, states: STATES });
  assert.deepEqual([rules(hair), isNear(hair)], [[], true]);
});
test("animations are finished before colours are read", async () => {
  const out = await checkPage(page(`<div style="display:flex;gap:4px"><div class="r" style="width:60px;height:40px"></div><div style="width:60px;height:40px;background:#1f3fae"></div></div>`,
    `@keyframes k{from{background:#fff}to{background:#b3261e}}.r{animation:k 60s forwards}`), { views: VIEWS, states: STATES });
  assert.deepEqual([rules(out), isNear(out)], [[], true], "read at its end, red, not at its start, white");
  const endless = await checkPage(page(`<p class="e">Pulsing.</p>`, `@keyframes p{to{opacity:.2}}.e{animation:p 1s infinite}`), { views: VIEWS, states: STATES });
  assert.ok(rules(endless).includes("unread"), "an endless one can't be settled: " + rules(endless));
});
test("a transparent box whose border crosses the text is a cover", async () => {
  const out = await checkPage(page(`<div style="position:relative"><p style="margin:0;padding:12px">Framed over.</p><div style="position:absolute;inset:0;border:20px solid #000"></div></div>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(out), ["unread"]);
});
test("text it can't place is a problem: display: contents, form controls", async () => {
  const contents = await checkPage(page(`<div style="display:contents;color:#bbb">Loose text.</div>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(contents), ["unread"]);
  const input = await checkPage(page(`<input value="typed" aria-label="x">`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(input), ["unread"]);
});
test("the scale property counts toward size on screen", async () => {
  const out = await checkPage(page(`<p style="scale:.3;transform-origin:0 0;font-size:30px;color:#8a8e94">Scaled.</p>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(out), ["contrast"]);
});
test("animations are read as a visitor without a reduced-motion setting sees them", async () => {
  // The page turns its animations off for those who ask, as the site does;
  // everyone else sees the heading fade to a grey too faint to read.
  const f = page(`<h2 class="a">Fades in.</h2>`, `@keyframes a{to{color:#c8c8c8}}.a{animation:a .8s both}@media (prefers-reduced-motion:reduce){*{animation:none!important}}`);
  assert.deepEqual(rules(await checkPage(f, { views: VIEWS, states: STATES })), ["contrast"]);
  assert.deepEqual(rules(await checkPage(f, { views: [{ ...VIEWS[0], motion: "reduce" }], states: STATES })), [], "with reduced motion it stays black");
});
test("nothing inside display: none is counted", async () => {
  const out = await checkPage(page(`<div style="display:none"><span style="color:#b3261e">red</span> <span style="color:#1f3fae">blue</span></div><p>Shown.</p>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(out), []);
  assert.equal(out.texts, 1);
});
test("a pseudo-element's border over text is a cover; a frame around text is not", async () => {
  const cover = await checkPage(page(`<div class="fr" style="position:relative"><p style="margin:0;padding:6px">Under a frame.</p></div>`, `.fr::after{content:"";position:absolute;inset:0;border:24px solid rgba(0,0,0,.95)}`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(cover), ["unread"]);
  const frame = await checkPage(page(`<div style="position:relative"><p style="margin:0;padding:24px">Inside a frame.</p><div style="position:absolute;inset:4px;border:1px solid #ccc"></div></div>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(frame), [], "the text sits inside the frame's ring, not under it");
});
test("a range track coloured through a custom property on the input is read", async () => {
  const out = await checkPage(page(`<input type="range" aria-label="x" style="--track:linear-gradient(90deg,#1f3fae,#b3261e)">`, `input[type=range]::-webkit-slider-runnable-track{height:4px;background:var(--track)}`), { views: VIEWS, states: STATES });
  assert.deepEqual([rules(out), isNear(out)], [[], true]);
});
test("a button input's label and an SVG animation element are problems it can't read", async () => {
  assert.deepEqual(rules(await checkPage(page(`<input type="submit" value="Send">`), { views: VIEWS, states: STATES })), ["unread"]);
  const smil = await checkPage(page(`<svg width="40" height="40"><rect width="40" height="40" fill="#ccc"><animate attributeName="fill" to="#b3261e" dur="1s" repeatCount="indefinite"/></rect></svg>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(smil), ["unread"]);
});
test("text that shows outside a tiny element isn't skipped silently", async () => {
  // Read, or reported as unread when the browser doesn't place it: never
  // dropped for the element's size.
  const out = await checkPage(page(`<span style="display:inline-block;width:0;white-space:nowrap;color:#bbb">Spills out.</span>`), { views: VIEWS, states: STATES });
  assert.ok(rules(out).length > 0, "a problem, not silence");
});
test("a bar that stays on screen is beside everything that scrolls under it", async () => {
  const body = (pos) => `<div style="position:${pos};top:0;height:20px;background:#fff"><div style="margin-left:40px;width:60px;height:20px;background:#1f3fae"></div></div>
    <div style="height:800px"></div><div style="margin-left:50px;width:60px;height:20px;background:#b3261e"></div>`;
  const sticky = await checkPage(page(body("sticky")), { views: VIEWS, states: STATES });
  assert.deepEqual([rules(sticky), isNear(sticky)], [[], true]);
  const still = await checkPage(page(body("static")), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(still), []);
  assert.equal(still.notes.length, 1);
});
test("a canvas's pixels are read", async () => {
  const body = `<canvas id="c" width="200" height="40"></canvas><script>
    const x = document.getElementById("c").getContext("2d");
    x.fillStyle = "#b3261e"; x.fillRect(0, 0, 60, 40); x.fillStyle = "#1f3fae"; x.fillRect(70, 0, 60, 40);</script>`;
  const out = await checkPage(page(body), { views: VIEWS, states: STATES });
  assert.deepEqual([rules(out), isNear(out)], [[], true]);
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

test("an endless animation is a problem even while it is paused", async () => {
  const f = page(`<p class="e">Breathing.</p>`, `@keyframes b{50%{opacity:.35}} .e{animation:b 2s infinite paused}`);
  const out = await checkPage(f, { views: VIEWS, states: STATES });
  assert.deepEqual([...new Set(rules(out))], ["unread"]);
  assert.ok(out.problems.some((p) => p.where === "the page" && p.detail.startsWith("an endless animation:")), "in the state's reading");
  assert.ok(out.problems.some((p) => p.where === "the page, as it scrolls" && p.detail.startsWith("an endless animation:")), "and in the scroll-through");
});
test("a paused animation that ends is read where it stands and where it ends", async () => {
  const ends = await checkPage(page(`<p class="f">Fades later.</p>`, `@keyframes f{to{color:#c4c4c4}} .f{animation:f 1s forwards paused}`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(ends), ["contrast"], "readable where it stands, faint where it ends");
  assert.ok(ends.problems[0].label.includes("paused animations finished"), ends.problems[0].label);
  const stands = await checkPage(page(`<p class="g">Scrubbed.</p>`, `@keyframes g{from{color:#c4c4c4}to{color:#222}} .g{animation:g 1s -0.1s paused}`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(stands), ["contrast"], "faint where it stands, readable where it ends");
  assert.ok(!stands.problems[0].label.includes("finished"), stands.problems[0].label);
});
test("text that isn't drawn yet is a problem, not skipped; text for screen readers only is skipped", async () => {
  const f = page(`<h2 class="rv" style="color:#b5b5b5">Revealed on scroll.</h2>
    <span style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">For screen readers.</span>`, `.rv{opacity:0}`);
  const out = await checkPage(f, { views: VIEWS, states: STATES });
  assert.deepEqual(rules(out), ["unread"]);
  assert.ok(out.problems[0].detail.includes("isn't drawn now"), out.problems[0].detail);
  const hidden = await checkPage(page(`<p style="visibility:hidden">Hidden for now.</p>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(hidden), ["unread"]);
});
test("SVG drawn through use or marker is a problem it can't read", async () => {
  const f = page(`<svg width="200" height="40"><defs><marker id="m" markerWidth="8" markerHeight="8" refX="4" refY="4"><path d="M0 0L8 4L0 8z" fill="#b3261e"/></marker></defs>
    <line x1="0" y1="20" x2="190" y2="20" stroke="#1f3fae" stroke-width="2" marker-end="url(#m)"/></svg>`);
  const out = await checkPage(f, { views: VIEWS, states: STATES });
  assert.ok(rules(out).includes("unread"), JSON.stringify(out.problems));
});
test("a pseudo-element moved by a margin or a transform has a box it can't read", async () => {
  const st = (extra) => `.x{position:relative;padding:10px}.x::after{content:"";position:absolute;inset:0;border-left:8px solid #000;${extra}}`;
  const margin = await checkPage(page(`<p class="x">Text.</p>`, st("margin-left:8px")), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(margin), ["unread"]);
  const moved = await checkPage(page(`<p class="x">Text.</p>`, st("transform:translateX(8px)")), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(moved), ["unread"]);
  const frame = await checkPage(page(`<p class="x">Text.</p>`, st("")), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(frame), [], "the same frame where it stands is fine");
});

test("motion a script adds as an element comes on screen is a problem, not silence", async () => {
  const io = `<script>const io = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle("on", e.isIntersecting)));
    document.querySelectorAll(".n").forEach((el) => io.observe(el));</script>`;
  const body = `<div style="height:1400px"></div><p class="n">Numbered.</p><div style="height:400px"></div>${io}`;
  const pulse = await checkPage(page(body, `@keyframes b{50%{opacity:.35}} .n.on{animation:b 2s infinite}`), { views: VIEWS, states: STATES });
  assert.ok(pulse.problems.some((p) => p.where === "the page, as it scrolls" && p.detail.startsWith("an endless animation:")), JSON.stringify(pulse.problems));
  const fade = await checkPage(page(body, `@keyframes f{to{color:#c4c4c4}} .n.on{animation:f .5s both}`), { views: VIEWS, states: STATES });
  assert.ok(fade.problems.some((p) => p.detail === "a script changes its class as the page scrolls"), JSON.stringify(fade.problems));
  const still = await checkPage(page(`<div style="height:1400px"></div><p class="n">Numbered.</p>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(still), [], "a page whose scripts don't react to scrolling passes");
});
test("a mask on text, or under it, is a problem it can't read", async () => {
  const on = await checkPage(page(`<p style="mask-image:linear-gradient(90deg,#000 50%,transparent)">Fading out.</p>`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(on), ["unread"]);
  const under = await checkPage(page(`<div style="background:#000;mask-image:linear-gradient(#000,transparent)"><p style="color:#fff">On a masked ground.</p></div>`), { views: VIEWS, states: STATES });
  assert.ok(rules(under).includes("unread"), JSON.stringify(under.problems));
});
test("an SVG image's pixels are a problem it can't read, as an img's are", async () => {
  const px = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";
  const out = await checkPage(page(`<svg width="40" height="40"><image href="${px}" width="40" height="40"/></svg>`), { views: VIEWS, states: STATES });
  assert.ok(out.problems.some((p) => p.detail.includes("pixels of an image")), JSON.stringify(out.problems));
});
test("a pseudo-element that clicks pass through, outside its host, is still found over text", async () => {
  const st = `.bar{position:relative;height:20px;background:#fff}.bar::after{content:"";position:absolute;left:0;right:0;top:100%;height:60px;background:linear-gradient(#fff,transparent);pointer-events:none}`;
  const out = await checkPage(page(`<div class="bar"></div><p style="margin:10px 0">Under the fade.</p>`, st), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(out), ["unread"]);
});

test("changes a script makes as the page scrolls are seen anywhere: on html, after a pause, in any attribute", async () => {
  const tall = `<div style="height:1400px"></div><p class="n">Numbered.</p><div style="height:400px"></div>`;
  const onHtml = await checkPage(page(tall + `<script>addEventListener("scroll", () => document.documentElement.classList.toggle("scrolled", scrollY > 40), { passive: true });</script>`,
    `html.scrolled .n{color:#a8a8a8}`), { views: VIEWS, states: STATES });
  assert.ok(onHtml.problems.some((p) => p.where === "html" && p.detail === "a script changes its class as the page scrolls"), JSON.stringify(onHtml.problems));
  const later = await checkPage(page(tall + `<script>let t; addEventListener("scroll", () => { clearTimeout(t); t = setTimeout(() => document.body.classList.toggle("scrolled", scrollY > 40), 120); }, { passive: true });</script>`,
    `body.scrolled .n{color:#a8a8a8}`), { views: VIEWS, states: STATES });
  assert.ok(later.problems.some((p) => p.where.endsWith("body") && p.detail === "a script changes its class as the page scrolls"), JSON.stringify(later.problems));
  const aria = await checkPage(page(tall + `<script>const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting ? e.target.setAttribute("aria-current", "true") : e.target.removeAttribute("aria-current")));
    document.querySelectorAll(".n").forEach((el) => io.observe(el));</script>`, `.n[aria-current]{color:#a8a8a8}`), { views: VIEWS, states: STATES });
  assert.ok(aria.problems.some((p) => p.detail === "a script changes its aria-current as the page scrolls"), JSON.stringify(aria.problems));
});
test("a view whose axis moves away from its position before a reading is a problem", async () => {
  const f = page(`<input type="range" id="axisSlider" min="0" max="100" value="0"><div style="height:1400px"></div><p>Words.</p>
    <script>const s = document.getElementById("axisSlider"), r = document.documentElement;
    s.addEventListener("input", () => r.style.setProperty("--t", (s.value / 100).toFixed(3)));
    addEventListener("scroll", () => { if (scrollY > 40) r.style.setProperty("--t", "0.000"); }, { passive: true });</script>`);
  const out = await checkPage(f, { views: [{ scheme: "light", viewport: [800, 600], axis: 50 }], states: STATES });
  assert.ok(out.problems.some((p) => p.detail === "the axis moved away from its position before this reading"), JSON.stringify(out.problems));
});

test("an animation a script plays as an element comes on screen and cancels as it leaves is a problem, not silence", async () => {
  const io = `<script>const io = new IntersectionObserver((es) => es.forEach((e) => {
      const el = e.target;
      if (e.isIntersecting) el._a = el.animate([{ color: "#c4c4c4" }], { duration: 400, fill: "forwards" });
      else if (el._a) el._a.cancel();
    }));
    document.querySelectorAll(".n").forEach((el) => io.observe(el));</script>`;
  const out = await checkPage(page(`<div style="height:1400px"></div><p class="n">Numbered.</p><div style="height:1400px"></div>${io}`), { views: VIEWS, states: STATES });
  assert.ok(out.problems.some((p) => p.where.endsWith("p.n") && p.detail.startsWith("a script plays an animation or transition as the page scrolls")), JSON.stringify(out.problems));
});

test("an animation made at load, paused, and played by a script as the page scrolls is a problem, not silence", async () => {
  const io = `<script>document.querySelectorAll(".n").forEach((el) => { el._a = el.animate([{ color: "#c4c4c4" }], { duration: 400, fill: "forwards" }); el._a.pause(); });
    const io = new IntersectionObserver((es) => es.forEach((e) => { const a = e.target._a;
      if (e.isIntersecting) { a.playbackRate = 1; a.play(); } else if (a.currentTime > 0) { a.playbackRate = -1; a.play(); } }));
    document.querySelectorAll(".n").forEach((el) => io.observe(el));</script>`;
  const out = await checkPage(page(`<div style="height:1400px"></div><p class="n">Numbered.</p><div style="height:1400px"></div>${io}`), { views: VIEWS, states: STATES });
  assert.ok(out.problems.some((p) => p.where.endsWith("p.n") && p.detail.startsWith("a script plays an animation or transition as the page scrolls")), JSON.stringify(out.problems));
});
test("a fade on load that starts after a delay isn't counted as played by a script", async () => {
  const out = await checkPage(page(`<h2 class="a">Fades in.</h2>`, `@keyframes a{to{color:#555}}.a{animation:a .8s .4s both}`), { views: VIEWS, states: STATES });
  assert.deepEqual(rules(out), [], JSON.stringify(out.problems));
});
test("a page whose frames stop as it scrolls is a problem, not a hang, and the places are named", async () => {
  const out = await checkPage(page(`<div style="height:1400px"></div><p>After.</p>
    <script>window.requestAnimationFrame = function () { return 0; };</script>`), { views: VIEWS, states: STATES });
  assert.ok(out.problems.some((p) => p.where === "the page, as it scrolls" && p.detail.startsWith("frames stopped for more than 1 s")
    && /at scroll position\(s\) 0, 480, \d+ px,/.test(p.detail)), JSON.stringify(out.problems));
});
test("a page that keeps growing as it scrolls is a problem, not followed for ever", async () => {
  const out = await checkPage(page(`<div id="g" style="height:1400px"></div><p>After.</p>
    <script>addEventListener("scroll", () => { document.getElementById("g").style.height = (scrollY + 3000) + "px"; }, { passive: true });</script>`), { views: VIEWS, states: STATES });
  assert.ok(out.problems.some((p) => p.where === "the page, as it scrolls" && p.detail.startsWith("the page kept growing as it scrolled")), JSON.stringify(out.problems));
});
test("a page that stops answering as it scrolls is a problem, even after one more try in a fresh browser", async () => {
  const out = await checkPage(page(`<div style="height:1400px"></div><p>After.</p>
    <script>addEventListener("scroll", () => { if (scrollY > 400) for (;;) {} }, { passive: true });</script>`), { views: VIEWS, states: STATES, stepMs: 5000 });
  assert.equal(out.retried.length, 1, JSON.stringify(out.retried));
  assert.ok(out.problems.some((p) => p.where === "the page" && p.detail === "the scroll-through didn't finish in 5 s (the page didn't answer within 5 s, on its second try in a fresh browser)"), JSON.stringify(out.problems));
});
test("a scroll-through that hangs once, and not in a fresh browser, is reported as retried, not as a problem", async () => {
  // The first browser's pages hang as they scroll; the second's don't.
  const real = require("playwright").chromium;
  let launches = 0;
  const once = { launch: async (o) => {
    const b = await real.launch(o);
    if (++launches === 1) {
      const newContext = b.newContext.bind(b);
      b.newContext = async (opts) => {
        const c = await newContext(opts);
        await c.addInitScript(() => addEventListener("scroll", () => { if (scrollY > 400) for (;;) {} }, { passive: true }));
        return c;
      };
    }
    return b;
  } };
  const out = await checkPage(page(`<div style="height:1400px"></div><p>After.</p>`), { views: VIEWS, states: STATES, stepMs: 5000, chromium: once });
  assert.equal(launches, 2);
  assert.deepEqual(out.problems, []);
  assert.equal(out.retried.length, 1, JSON.stringify(out.retried));
  assert.ok(out.retried[0].endsWith(": the scroll-through didn't finish in 5 s, and the page didn't answer within 5 s; it was tried again in a fresh browser"), out.retried[0]);
  assert.equal(out.texts, 1, "the view was still read, in the fresh browser");
  // The report prints it on its own line, and it doesn't fail the check.
  const lines = [], log = console.log;
  console.log = (l) => lines.push(String(l));
  let n;
  try { n = report(out); } finally { console.log = log; }
  assert.equal(n, 0);
  assert.ok(lines.some((l) => l.startsWith("retried: ")), JSON.stringify(lines));
});
test("a scroll-through that runs out of time while the page still answers isn't retried", async () => {
  // Frames stopped: each step waits 1 s, so a 2 s limit runs out, but the page answers.
  let launches = 0;
  const real = require("playwright").chromium;
  const counted = { launch: async (o) => { launches++; return real.launch(o); } };
  const out = await checkPage(page(`<div style="height:1400px"></div><p>After.</p>
    <script>window.requestAnimationFrame = function () { return 0; };</script>`), { views: VIEWS, states: STATES, stepMs: 2000, chromium: counted });
  assert.equal(launches, 1);
  assert.deepEqual(out.retried, []);
  assert.ok(out.problems.some((p) => p.detail === "the scroll-through didn't finish in 2 s (the page still answered)"), JSON.stringify(out.problems));
});

test("a closed <details> is read opened, in a state that opens it, and closed again after", async () => {
  // Faint text inside a closed contents list: hidden at rest, so no problem;
  // opened by the state, its contrast is a problem; closed again after, so
  // the next state reads the page as a visitor left it.
  const f = page(`<details class="toc"><summary>Contents</summary><ol><li style="color:#999">Too faint.</li></ol></details>
    <style>details.toc:not([open])>ol{display:none}</style>`);
  const opened = { name: "with the contents open", scope: "details.toc", enter: "details" };
  const rest = await checkPage(f, { views: VIEWS, states: STATES });
  assert.deepEqual(rules(rest), []);
  const out = await checkPage(f, { views: VIEWS, states: [opened, STATES[0]] });
  assert.ok(out.problems.some((p) => p.rule === "contrast" && p.label.endsWith("with the contents open")), JSON.stringify(out.problems));
  assert.ok(!out.problems.some((p) => p.label.endsWith("at rest")), JSON.stringify(out.problems));
  const none = await checkPage(page(`<p>No contents here.</p>`), { views: VIEWS, states: [opened] });
  assert.ok(none.problems.some((p) => p.rule === "unread" && p.detail === "the page has no details.toc"), JSON.stringify(none.problems));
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
