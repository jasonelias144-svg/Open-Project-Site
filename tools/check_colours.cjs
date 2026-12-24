#!/usr/bin/env node
/*
 * Check the colours of the site's page (index.html) in a browser, against
 * the site's rules (AGENTS.md): contrast, and the founder's palette rules.
 * Run in CI: node tools/check_colours.cjs (needs Playwright's Chromium).
 *
 * The page is opened in light and dark mode, in a desktop and a phone
 * window, with the 0 · ∞ = 1 axis at 0, the midpoint and ∞ (the page's own
 * slider, moved as a visitor moves it), and in three states: at rest, with
 * the timeline's card open (a stage focused), and with every voice
 * sounding. tools/colour_probe.js, run in the page, reads what the browser
 * renders: each piece of text, its colour, and the colours behind it at
 * three points across its first line (every element painted under it
 * there, bottom up, with the saturate filter and opacity of each applied);
 * and every colour the page paints (text, backgrounds and gradient stops,
 * borders, SVG fills and strokes, canvas pixels) with the box it paints.
 *
 * What it checks, in every view and state:
 *
 * - **Contrast (WCAG 2.1 AA).** Every piece of text has a contrast ratio
 *   of at least 4.5:1 with what is behind it, or 3:1 for large text (24px,
 *   or 18.66px at weight 700 or more), at the worst of its points and,
 *   over a gradient, its worst stop. As WCAG allows, text that is part of
 *   a picture (inside aria-hidden="true" or role="img", which gives the
 *   picture a text alternative) and the logotype (inside data-logotype)
 *   are left out; the check says how many.
 * - **Words stay ink.** Prose text is black, grey or white: its colour has
 *   an OKLCH chroma below 0.03. Text in code, pre, kbd and samp may take
 *   syntax colours; pictures and the logotype are left out, as above.
 * - **Red and blue text never appear together.** No view has both red text
 *   (OKLCH hue from 345° through 40°) and blue text (hue 220° to 280°),
 *   counting text with chroma of at least 0.04, wherever it is.
 * - **Red, white and blue never assemble.** No clearly red colour (chroma
 *   at least 0.08) is painted within 24px of a clearly blue one, so the
 *   three can't meet in one place on the page's white or light grounds.
 *   This reads "assemble" as side by side; red and blue far apart on the
 *   page, which the design's warm foreground and cool ground can give
 *   toward ∞, are reported as a note, not a problem.
 * - **Nothing unread.** Anything the probe can't read (a filter other than
 *   saturate, an image's pixels, text in a pseudo-element, a background
 *   image, text something else covers) is a problem, so the check never
 *   passes what it didn't see.
 *
 * What it can't see: states other than those three (hover outlines, the
 * axis between its three positions, a voice part-way through sounding);
 * text whose first line differs from its others; the page's grain overlay
 * (a faint noise at half opacity, multiplied); anti-aliasing and text
 * shadows; colours as a person with a colour vision deficiency sees them;
 * and "purple mediates where warm meets cool", which needs a designer's
 * eye. The hue and chroma bounds are this check's reading of "red" and
 * "blue"; the founder's words are the rule.
 *
 * Written by Claude (AI), technical lead, 2026-12-24.
 */
"use strict";
const fs = require("fs");
const path = require("path");

const PROBE = fs.readFileSync(path.join(__dirname, "colour_probe.js"), "utf8");
const VIEWS = [];
for (const scheme of ["light", "dark"])
  for (const viewport of [[1280, 900], [390, 844]])
    for (const axis of [0, 50, 100]) VIEWS.push({ scheme, viewport, axis });
const STATES = [
  { name: "at rest", scope: null, enter: null },
  { name: "with the timeline's card open", scope: "#tlPop", enter: "card" },
  { name: "with every voice sounding", scope: "button.voice", enter: "voices" },
];
const NEAR = 24; // px: "side by side"

function lin(c) { return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
function luminance(c) { return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]); }
function ratio(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
function over(t, b) { const a = t[3]; return [0, 1, 2].map((i) => t[i] * a + b[i] * (1 - a)).concat(1); }
function oklch(c) {
  const [r, g, b] = c.slice(0, 3).map(lin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { L, C: Math.hypot(A, B), H: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 };
}
function hue(c, minChroma) {
  const { C, H } = oklch(c);
  if (C < minChroma) return null;
  if (H >= 345 || H < 40) return "red";
  if (H >= 220 && H < 280) return "blue";
  return null;
}
const hex = (c) => "#" + c.slice(0, 3).map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
function gap(a, b) {
  const dx = Math.max(0, a.left - b.right, b.left - a.right);
  const dy = Math.max(0, a.top - b.bottom, b.top - a.bottom);
  return Math.hypot(dx, dy);
}

// The rules, applied to one view's measurements.
function judge(m, label) {
  const problems = [], notes = [];
  let left = 0;
  const reds = [], blues = [];
  for (const u of m.unread) problems.push({ rule: "unread", where: u.where, label, detail: u.why + (u.text ? ` ("${u.text}")` : "") });
  for (const t of m.texts) {
    const exempt = t.picture || t.logotype;
    if (exempt) left++;
    const large = t.size >= 24 || (t.size >= 18.66 && t.weight >= 700);
    const need = large ? 3 : 4.5;
    let worst = Infinity, behind = null;
    for (const b of t.bgs) { const r = ratio(over(t.fg, b), b); if (r < worst) { worst = r; behind = b; } }
    if (!exempt && worst < need)
      problems.push({ rule: "contrast", where: t.where, label, value: worst,
        detail: `${worst.toFixed(2)}:1, needs ${need}:1 (${hex(t.fg)}${t.fg[3] < 1 ? " at " + t.fg[3].toFixed(2) : ""} on ${hex(behind)}, ${t.size}px): "${t.text}"` });
    const ink = oklch(t.fg);
    if (!exempt && !t.code && ink.C >= 0.03)
      problems.push({ rule: "ink", where: t.where, label, detail: `prose in a colour (${hex(t.fg)}, chroma ${ink.C.toFixed(3)}): "${t.text}"` });
    const k = hue(t.fg, 0.04);
    if (k === "red") reds.push(t); if (k === "blue") blues.push(t);
  }
  if (reds.length && blues.length)
    problems.push({ rule: "red and blue text", where: `${reds[0].where} and ${blues[0].where}`, label,
      detail: `red text ("${reds[0].text}", ${hex(reds[0].fg)}) and blue text ("${blues[0].text}", ${hex(blues[0].fg)})` });
  const R = [], B = [];
  for (const p of m.paints) {
    if (p.c[3] < 0.5) continue;
    const k = hue(p.c, 0.08);
    if (k === "red") R.push(p); else if (k === "blue") B.push(p);
  }
  let near = null;
  for (const r of R) { for (const b of B) if (gap(r.box, b.box) <= NEAR) { near = [r, b]; break; } if (near) break; }
  if (near)
    problems.push({ rule: "red, white and blue", where: `${near[0].where} and ${near[1].where}`, label,
      detail: `red ${near[0].role} ${hex(near[0].c)} within ${NEAR}px of blue ${near[1].role} ${hex(near[1].c)}` });
  else if (R.length && B.length)
    notes.push(`${label}: red (${R[0].where}, ${hex(R[0].c)}) and blue (${B[0].where}, ${hex(B[0].c)}) both appear, never side by side`);
  return { problems, notes, left, texts: m.texts.length };
}

async function enter(page, state) {
  if (state.enter === "card") {
    const opened = await page.evaluate(() => {
      const seg = document.querySelector("#tlBar .seg.now") || document.querySelector("#tlBar .seg");
      if (!seg) return false;
      seg.focus();
      const pop = document.getElementById("tlPop");
      return !!pop && !pop.hidden;
    });
    if (!opened) return "the timeline's card didn't open";
  } else if (state.enter === "voices") {
    const n = await page.evaluate(() => { const v = document.querySelectorAll("button.voice"); v.forEach((b) => b.classList.add("sounding")); return v.length; });
    if (!n) return "the page has no voices";
  }
  return null;
}
async function leave(page) {
  await page.evaluate(() => {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    document.querySelectorAll("button.voice.sounding").forEach((b) => b.classList.remove("sounding"));
  });
}

async function checkPage(file, { views = VIEWS, states = STATES, chromium } = {}) {
  chromium = chromium || require("playwright").chromium;
  const browser = await chromium.launch();
  const out = { problems: [], notes: [], left: 0, texts: 0, views: 0 };
  try {
    for (const v of views) {
      const ctx = await browser.newContext({ colorScheme: v.scheme, reducedMotion: "reduce",
        viewport: { width: v.viewport[0], height: v.viewport[1] } });
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto("file://" + path.resolve(file));
      await page.evaluate(() => document.fonts && document.fonts.ready);
      for (const e of errors) out.problems.push({ rule: "unread", where: "the page", label: v.scheme, detail: "a script error: " + e });
      if (v.axis !== null && v.axis !== undefined) {
        const moved = await page.evaluate((a) => {
          const s = document.getElementById("axisSlider");
          if (!s) return false;
          s.value = String(a);
          s.dispatchEvent(new Event("input", { bubbles: true }));
          return getComputedStyle(document.documentElement).getPropertyValue("--t").trim() === (a / 100).toFixed(3);
        }, v.axis);
        if (!moved) { out.problems.push({ rule: "unread", where: "#axisSlider", label: v.scheme, detail: "the axis slider is missing or didn't move" }); await ctx.close(); continue; }
      }
      for (const s of states) {
        const label = `${v.scheme} mode, ${v.viewport.join("×")}` + (v.axis === null || v.axis === undefined ? "" : `, axis ${v.axis === 0 ? "0" : v.axis === 50 ? "at the midpoint" : "at ∞"}`) + `, ${s.name}`;
        const why = await enter(page, s);
        if (why) { out.problems.push({ rule: "unread", where: s.scope || "the page", label, detail: why }); continue; }
        const m = await page.evaluate(`(${PROBE})(${JSON.stringify(s.scope)})`);
        const j = judge(m, label);
        out.problems.push(...j.problems); out.notes.push(...j.notes);
        out.left += j.left; out.texts += j.texts; out.views++;
        await leave(page);
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
  return out;
}

function report(out) {
  // One line per rule and element, with how many views and the worst one.
  const groups = new Map();
  for (const p of out.problems) {
    const k = p.rule + "\u0000" + p.where;
    const g = groups.get(k) || { rule: p.rule, where: p.where, n: 0, worst: p };
    g.n++;
    if (p.value !== undefined && (g.worst.value === undefined || p.value < g.worst.value)) g.worst = p;
    groups.set(k, g);
  }
  for (const g of groups.values())
    console.log(`${g.rule}: ${g.where}: ${g.worst.detail} [${g.worst.label}; ${g.n} view${g.n === 1 ? "" : "s"}]`);
  const notes = [...new Set(out.notes)];
  for (const n of notes.slice(0, 6)) console.log("note: " + n);
  if (notes.length > 6) console.log(`note: and ${notes.length - 6} more like it`);
  console.log(`checked ${out.texts} pieces of text in ${out.views} views and states ` +
    `(${out.left} left out as part of a picture or the logotype), ${groups.size} problem${groups.size === 1 ? "" : "s"}`);
  return groups.size;
}

module.exports = { checkPage, judge, report, ratio, oklch, hue, VIEWS, STATES };

if (require.main === module) {
  const file = process.argv[2] || path.join(__dirname, "..", "index.html");
  checkPage(file).then((out) => process.exit(report(out) ? 1 : 0), (e) => { console.error(e); process.exit(2); });
}
