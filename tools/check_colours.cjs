#!/usr/bin/env node
/*
 * Check the colours of the site's page (index.html) in a browser, against
 * the site's rules (AGENTS.md): contrast, and this check's reading of the
 * founder's palette rules. Run in CI: node tools/check_colours.cjs (needs
 * Playwright's Chromium).
 *
 * The page is opened in light and dark mode, in a desktop and a phone
 * window, with and without a reduced-motion setting (the page switches its
 * animations off for those who ask), with the 0 · ∞ = 1 axis at 0, the
 * midpoint and ∞ (the page's own slider, moved as a visitor moves it), and
 * in five states: at rest, with the timeline's card open (a stage
 * focused), with every voice sounding (every voice's row and its entry
 * in the diagram at full strength at once), with the menu open, and with
 * the menu and its download choices open. First, each view is scrolled
 * through a window at a time, letting the page draw frames as a visitor
 * scrolls and resting 300 ms when it stops, so scripts that react to
 * scrolling act; the animations and transitions they play and the changes
 * they make to the document's elements are reported (below). Before each
 * reading, every running animation and transition is finished, so the
 * colours are the ones the state settles at; a paused one is read where it
 * stands and again finished, since a script may play it later (later states
 * see it finished). tools/colour_probe.js, run in the page, reads what the
 * browser renders. Each piece of text: the colour of its letters and, at
 * three points across its first line, everything painted under it there
 * (from elementsFromPoint), composited bottom up over white, with opacity
 * applied by groups as browsers apply it, the saturate filters of each
 * element's ancestors applied, and every stop of a gradient tried.
 * Every colour the page paints: text, backgrounds and gradient stops,
 * borders (of elements and of ::before and ::after), SVG fills and strokes
 * (a stroke's box widened by half its width, so a straight line counts),
 * canvas pixels, and the colours of style rules for other pseudo-elements
 * (a range input's track, for instance), each with its box, however thin,
 * marking boxes that stay on screen as the page scrolls.
 *
 * What it checks, in every view and state:
 *
 * - **Contrast (WCAG 2.1 AA).** Every piece of text has a contrast ratio
 *   of at least 4.5:1 with what is behind it, or 3:1 for large text (24px,
 *   or 18.66px at weight 700 or more, at its size on screen: its font size
 *   times any scaling of an SVG's viewBox or a CSS transform), at the worst
 *   of its points and stops. Only the logotype (inside data-logotype) is
 *   left out, as WCAG allows; the check says how many pieces.
 * - **Words stay ink.** The colour of prose letters has an OKLCH chroma
 *   below 0.03: black, grey or white. This reads the founder's "text is
 *   black in light mode and white or light grey in dark mode" as "no
 *   coloured prose"; that the text is dark in light mode and light in dark
 *   mode follows from contrast with the page's grounds, and black against
 *   grey isn't checked. Code, pre, kbd and samp may take syntax colours.
 *   The logotype is left out here too: its purple dot is a mark, not a
 *   word, as the design has it.
 * - **Red and blue, as the founder put it.** His words, 2026-12-24: "I
 *   meant side by side. It was in response to a single equation or formula
 *   had a red symbol and a blue symbol on a white background. That was all.
 *   Also, not set in stone, just a general idea. Red, white, and blue should
 *   be able to co-exist on the same page without drawing attention to that
 *   particular combination." He agreed to Muse's suggestion: keep that
 *   case, and note the rest for the eye. So:
 *   - red text (OKLCH hue from 345° through 40°) and blue text (hue 220° to
 *     280°), counting text with chroma of at least 0.04, in one line on a
 *     light ground (OKLCH lightness at least 0.85 behind either) is a problem,
 *     in code too. Two lines are level when their first lines overlap by at
 *     least half the shorter one's height, and at one height when they are
 *     level, or apart along the row (touching counts) and overlapping by a
 *     quarter (centred tiles whose captions differ by a line; a subscript
 *     then a superscript). They are side by side when both
 *     hold together (no text on them wraps onto another line, so neither is a
 *     word in a paragraph) and the gap between them is at most 10 ems of the
 *     larger text, however the page is built around them (tiles, captions
 *     above or below, groups, wrappers, links, floats, table cells). Red and
 *     blue are in one line when they are at one height and either side by side
 *     or joined by a chain of lines, each at one height with the next and side
 *     by side with it (the glyphs of a formula wider than 10 ems); or when
 *     they share a line context and are level, or at one height with their
 *     texts in different blocks within it and both lines holding together
 *     (the glyphs of captioned tiles, each tile its own block). The 10 ems
 *     are this check's
 *     bound, not his words. The line context decides for lines that aren't
 *     chained. It is the nearest ancestor that isn't part of a line; inline
 *     elements are part of one, and so are the parts of a MathML formula, the
 *     pieces of one SVG drawing, the items of an inline flex or grid, and the
 *     items of a flex row or a grid that each draw one line or whose texts
 *     don't wrap (a formula of tiles, with or without a caption, an annotation
 *     or limits stacked in a tile; a row of labels).
 *     Text clipped away for screen readers doesn't count in that test.
 *     Display: contents wrappers are looked through, and a block inside an
 *     inline-level box (an inline-block, an inline flex or grid) or inside a
 *     flex-row or grid item on its row's line (a glyph set as a block in a
 *     tile, a caption under it) is on the line that box sits in. In a
 *     flex-row or grid item that holds text that wraps, a text still leads
 *     the item, and is on the row's line, when its line holds together
 *     (every piece of text its box lays out on that line keeps all its
 *     fragments there; nested boxes, inline-blocks included, left out) and
 *     lies above or below all the text in the item that wraps (a glyph over
 *     or under a long caption, before a line break, a card's heading over
 *     its paragraph); text placed absolutely in the item is left out of that
 *     test. Only the nearest such item is tried, and then the row it leads
 *     into if that is an item too (a group of tiles in a formula), so a
 *     short line deep in a page column doesn't join the whole page;
 *   - in one line on a ground that isn't light, or both in a view but never
 *     in one line, they are a note. Words in paragraphs that wrap, in separate
 *     page columns or cards, count as apart. So do texts more than 10 ems
 *     apart, and not chained, in flex and grid items holding text that wraps,
 *     floats, table cells, and stacked parts such as a fraction's numerator
 *     and denominator, except inside an inline-level box (a link or
 *     inline-block around a card or a whole layout) or inside a flex-row or
 *     grid item on its row's line, where they count as on that line. Short
 *     labels set side by side in a flex row or grid count as one line, however
 *     far apart along it, and so do short cards and page columns whose texts
 *     don't wrap, and the leading lines of cards and page columns, at the
 *     heights where their lines meet. And any two short lines at one height
 *     (their heights differing by up to three quarters of a line, when apart
 *     along the row) within 10 ems, or chained through such lines, count as
 *     one line, such as a red button beside a blue one, a sidebar's link
 *     beside a column's heading, the ends of a row of short labels, or the
 *     first and last cells of a table row of short cells. Red and blue ones
 *     there are a problem: a false problem, never a silent pass. So are red
 *     and blue at one height in a paragraph that flows across CSS columns;
 *   - a clearly red colour (chroma at least 0.08) painted within 24px of a
 *     clearly blue one is a note for the eye, not a problem: he asked that
 *     proximity not be quantified, and that the built page be judged by eye
 *     and changed if anything jumps out. Paints shown at less than half
 *     opacity aren't counted, and a box that stays on screen as the page
 *     scrolls (inside position: sticky or fixed) is compared by its
 *     horizontal distance alone, since anything below it can scroll under
 *     it. Red and blue farther apart in one view are a note too.
 *   The bounds and the 24px are this check's, not his words.
 * - **Nothing unread.** Each of these is a problem, never a pass:
 *   something painted over the text (a background, a gradient, a border, a
 *   shape or an image); text over an SVG shape, a canvas, an image or a
 *   video; a pseudo-element painting at the text, or one whose box can't be
 *   read; a filter other than saturate; a blend mode or a backdrop filter;
 *   a gradient with a colour other than rgb() or color(srgb); an image's
 *   pixels (an SVG image's too); a mask on the text or under it; text in a
 *   pseudo-element, or styled through ::first-line, ::first-letter,
 *   ::marker or ::placeholder; text in a form control (its value or a
 *   button's label) or in a display: contents element; text that isn't
 *   drawn when it is read (at opacity 0 or hidden), which a script may show
 *   later; a colour with a component it can't read; a background colour a
 *   style rule names that it can't resolve (a text or border colour it
 *   can't resolve falls back to the current colour, as the browser paints
 *   it); a background image; an endless animation, running, paused, or seen
 *   as the page scrolls; any animation or transition a script plays as the
 *   page scrolls; an element, <html> included, whose attributes or content
 *   a script changes as the page scrolls or within 300 ms of its stopping;
 *   frames that stop for more than a second during the scroll-through, or a
 *   page that keeps growing as it scrolls; a scroll-through that doesn't
 *   finish in two minutes, or that fails any other way (when the page has
 *   stopped answering, after one more try in a fresh browser; a hang that
 *   passes on that try is printed as "retried", and in CI as a warning, and
 *   isn't a problem; at each hang the busiest of this check's Chromium
 *   threads go to stderr); the axis moving from its position before a
 *   reading; an SVG animation element, or SVG drawn through use or marker;
 *   a pseudo-element at the text with a margin or a transform; a script
 *   error as the page loads; a slider that doesn't move.
 *
 * What it can't see: states other than those four (hover outlines,
 * selected text, the axis between its three positions); colours partway
 * through an animation, or where a paused one would stop if a script played
 * it partway; lines of text after the first; the page's grain overlay (a
 * faint noise at half opacity, multiplied); anti-aliasing, text shadows and
 * text strokes; box shadows, outlines, text decorations and border images,
 * which are neither composited under text nor read for red and blue;
 * borders under text, which are read for red and blue but not composited;
 * Firefox and Safari, which may render filters differently; colours as a
 * person with a colour vision deficiency sees them; and "purple mediates
 * where warm meets cool", which needs a designer's eye; and, as the page
 * scrolls, changes a script makes through the CSSOM (insertRule, adopted
 * style sheets) or to properties that aren't attributes (a checkbox's
 * checked state, an input's value) rather than to elements' attributes or
 * content, and anything a script does more than 300 ms after scrolling
 * stops; a script error thrown after the page has loaded (by a scroll
 * handler, a timer or a state); where text inside an inner scroller sits
 * on the page (each piece is placed as it was scrolled into view, so two
 * lines far apart in one scroller can seem to share a line: a false
 * problem, never a silent pass); text inside a shadow root, which is
 * neither read for contrast nor for red and blue; red and blue in one line
 * set in a vertical writing mode or rotated, or as glyphs placed absolutely
 * in a positioned block, since lines are compared by their height on the
 * page alone; glyphs of one formula set at different heights, so that their
 * lines overlap by less than a quarter of the shorter one's height, as in
 * tiles aligned at their tops, bottoms or captions' baselines whose captions
 * above or below differ by a line, or centred tiles whose captions differ by
 * two lines or more (as on a phone, where captions wrap further) (a note);
 * a formula inline in a paragraph that wraps, whose red and blue parts
 * overlap by less than half a line, such as a subscript and then a
 * superscript (a note: in one block, only level lines are joined, so that
 * two lines set tight stay apart); a formula set across table cells, its
 * glyphs more than 10 ems apart with no chain (a note: each cell is its own
 * line context); two glyphs of one formula more than 10
 * ems apart with no chain between them, that is, no lines that hold, each at
 * one height with the next and within 10 ems of it, such as a raised "·" in
 * wide tiles or glyphs spread far apart (a note, unless the line context joins
 * them); a glyph that shares its line with a gloss that wraps, so its line
 * doesn't hold (a note, unless the line context joins them); a formula drawn
 * as SVG shapes or on a canvas rather than as text, which is read only as
 * paint (a note for the eye); and a script that hangs as the slider moves or
 * in one of the five states, which only CI's 20-minute job limit stops (the
 * scroll-through has its own limit, and loading the page Playwright's).
 * Filters are applied to each layer rather than to the group they belong
 * to, which is the same except where a colour is clipped at 0 or 1.
 *
 * Written by Claude (AI), technical lead, 2026-12-24; changed after its
 * independent reviews on 2026-12-24, 2026-12-25 and 2026-12-26.
 */
"use strict";
const fs = require("fs");
const path = require("path");

const PROBE = fs.readFileSync(path.join(__dirname, "colour_probe.js"), "utf8");
const VIEWS = [];
for (const motion of ["no-preference", "reduce"])
  for (const scheme of ["light", "dark"])
    for (const viewport of [[1280, 900], [390, 844]])
      for (const axis of [0, 50, 100]) VIEWS.push({ scheme, viewport, axis, motion });
const STATES = [
  { name: "at rest", scope: null, enter: null },
  { name: "with the timeline's card open", scope: "#tlPop", enter: "card" },
  { name: "with every voice sounding", scope: "button.voice", enter: "voices" },
  { name: "with the menu open", scope: "#siteMenu", enter: "menu" },
  // The menu open with all the outputs' download choices open too (the
  // "details" state opens the menu and each <details> inside it).
  { name: "with the menu's download choices open", scope: "#siteMenu, #siteMenu details", enter: "details" },
];
const NEAR = 24; // px: "side by side", reported for the eye, not as a rule
const LIGHT = 0.85; // OKLCH lightness of a light ground (white, stone, light grey)
// Two short lines at one height this close (in ems of the larger text) are
// side by side, however the page is built; a formula's glyphs are joined
// through the glyphs between them. This check's bound, not his words.
const NEAR_EMS = 10;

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
// The distance between two boxes; across a box that stays on screen and
// one that scrolls, only the horizontal distance, since either can pass the
// other as the page scrolls.
function gap(a, b, acrossScroll = false) {
  const dx = Math.max(0, a.left - b.right, b.left - a.right);
  const dy = acrossScroll ? 0 : Math.max(0, a.top - b.bottom, b.top - a.bottom);
  return Math.hypot(dx, dy);
}

// The rules, applied to one view's measurements.
function judge(m, label) {
  const problems = [], notes = [];
  let left = 0;
  const reds = [], blues = [];
  for (const u of m.unread) problems.push({ rule: "unread", where: u.where, label, detail: u.why + (u.text ? ` ("${u.text}")` : "") });
  for (const t of m.texts) {
    const exempt = t.logotype;
    if (exempt) left++;
    const large = t.size >= 24 || (t.size >= 18.66 && t.weight >= 700);
    const need = large ? 3 : 4.5;
    let worst = Infinity, pair = null;
    for (const [px, bg] of t.pairs) { const r = ratio(px, bg); if (r < worst) { worst = r; pair = [px, bg]; } }
    if (!exempt && worst < need)
      problems.push({ rule: "contrast", where: t.where, label, value: worst,
        detail: `${worst.toFixed(2)}:1, needs ${need}:1 (${hex(pair[0])} on ${hex(pair[1])}, ${+t.size.toFixed(2)}px on screen): "${t.text}"` });
    const ink = oklch(t.fg);
    if (!exempt && !t.code && ink.C >= 0.03)
      problems.push({ rule: "ink", where: t.where, label, detail: `prose in a colour (${hex(t.fg)}, chroma ${ink.C.toFixed(3)}): "${t.text}"` });
    const k = hue(t.fg, 0.04);
    if (k === "red") reds.push(t); if (k === "blue") blues.push(t);
  }
  // Red and blue text in one line. Two lines are level when their first
  // lines overlap by at least half the shorter one's height, and at one
  // height when they are level, or apart along the row and overlapping by
  // a quarter (tiles whose captions differ by a line). They sit side by
  // side when both hold together (no text on them wraps onto another line,
  // so neither is a word in a paragraph) and the gap between them is at
  // most NEAR_EMS times the larger text's size. Red and blue are in one
  // line when they share a line context (the same block) and are level, or
  // at one height with their texts in different blocks within it and both
  // lines holding together (each text's own block: captioned tiles; two
  // lines of one paragraph set tight share a block and stay apart, and so
  // does a chip with a block inside, in a heading set tight, from the next
  // line's words); or are at one height and either
  // side by side or joined by a chain of
  // lines, each at one height with the next and side by side with it (the
  // glyphs of one formula, however wide).
  const overlap = (a, b, f) => Math.min(a.line.bottom, b.line.bottom) - Math.max(a.line.top, b.line.top) >=
    f * Math.min(a.line.bottom - a.line.top, b.line.bottom - b.line.top);
  const level = (a, b) => overlap(a, b, 0.5);
  const sideBySide = (a, b) => a.line.holds && b.line.holds && a.line.left !== undefined &&
    Math.max(0, Math.max(a.line.left, b.line.left) - Math.min(a.line.right, b.line.right)) <=
      NEAR_EMS * Math.max(a.size, b.size);
  const apartAlong = (a, b) => Math.max(a.line.left, b.line.left) >= Math.min(a.line.right, b.line.right);
  const atOneHeight = (a, b) => level(a, b) || (overlap(a, b, 0.25) && apartAlong(a, b));
  // The chains: lines that hold, joined when at one height and side by
  // side. Sorted by top, so only lines that can overlap are compared.
  const held = m.texts.filter((t) => t.line && t.line.holds && t.line.left !== undefined)
    .sort((x, y) => x.line.top - y.line.top);
  const up = new Map(held.map((t) => [t, t]));
  const find = (x) => { while (up.get(x) !== x) { up.set(x, up.get(up.get(x))); x = up.get(x); } return x; };
  for (let i = 0; i < held.length; i++)
    for (let j = i + 1; j < held.length && held[j].line.top < held[i].line.bottom; j++)
      if (sideBySide(held[i], held[j]) && atOneHeight(held[i], held[j])) up.set(find(held[i]), find(held[j]));
  const chained = (a, b) => up.has(a) && up.has(b) && find(a) === find(b);
  const oneLine = (a, b) => a.line && b.line &&
    ((a.line.block === b.line.block && (level(a, b) || (a.line.own !== b.line.own && a.line.holds && b.line.holds && atOneHeight(a, b)))) || (atOneHeight(a, b) && (sideBySide(a, b) || chained(a, b))));
  const onLight = (t) => t.pairs.some(([, bg]) => oklch(bg).L >= LIGHT);
  let line = null, dark = null;
  for (const r of reds) for (const b of blues) if (oneLine(r, b)) { if (onLight(r) || onLight(b)) { line = line || [r, b]; } else dark = dark || [r, b]; }
  const both = (r, b) => `red text ("${r.text}", ${hex(r.fg)}) and blue text ("${b.text}", ${hex(b.fg)})`;
  if (line)
    problems.push({ rule: "red and blue text", where: `${line[0].where} and ${line[1].where}`, label,
      detail: `${both(line[0], line[1])} in one line on a light ground` });
  else if (dark)
    notes.push(`${label}: ${both(dark[0], dark[1])} in one line on a ground that isn't light; for the eye`);
  else if (reds.length && blues.length)
    notes.push(`${label}: ${both(reds[0], blues[0])} both appear, never in one line`);
  const R = [], B = [];
  for (const p of m.paints) {
    if (p.c[3] < 0.5) continue;
    const k = hue(p.c, 0.08);
    if (k === "red") R.push(p); else if (k === "blue") B.push(p);
  }
  let near = null;
  for (const r of R) { for (const b of B) if (gap(r.box, b.box, r.stuck !== b.stuck) <= NEAR) { near = [r, b]; break; } if (near) break; }
  if (near)
    notes.push(`${label}: red ${near[0].role} ${hex(near[0].c)} (${near[0].where}) within ${NEAR}px of blue ${near[1].role} ${hex(near[1].c)} (${near[1].where}); for the eye`);
  else if (R.length && B.length)
    notes.push(`${label}: red (${R[0].where}, ${hex(R[0].c)}) and blue (${B[0].where}, ${hex(B[0].c)}) both appear, never side by side`);
  return { problems, notes, left, texts: m.texts.length };
}

// Finish every running animation and transition, so the colours read are
// the ones the state settles at. An endless one can't be settled, whether it
// is running or paused (a script may pause it off screen and play it again
// on screen). A paused one that ends is read where it stands, then again
// finished (finishPaused), since a script may play it later.
async function settle(page) {
  return page.evaluate(() => {
    const endless = [], paused = [];
    for (const a of document.getAnimations()) {
      const what = a.animationName || a.transitionProperty || "an animation";
      const t = a.effect && a.effect.getComputedTiming();
      if (!t || t.endTime === Infinity) { endless.push(what); continue; }
      if (a.playState === "paused") { paused.push(what); continue; }
      try { a.finish(); } catch (_e) { endless.push(what); }
    }
    return { endless: [...new Set(endless)], paused: [...new Set(paused)] };
  });
}
// Scroll through the view a window at a time, letting the page draw two
// frames at each step, as a visitor scrolls, and resting REST ms at the
// last step and again back at the top, so a handler that waits for
// scrolling to stop acts too. The probe's own scrolls draw no frames, so a
// script that reacts to scrolling (an IntersectionObserver, a scroll
// listener) acts only here. What it changes isn't read: every endless
// animation seen; every animation or transition that starts, or that a
// script plays, reverses or speeds up, during it (one already running when
// it begins, such as a fade on load, isn't counted); and every element of
// the document, <html> included, whose attributes or content a script
// changes, is reported as unread. So are the scroll positions where frames
// stopped for more than STALL ms (the step goes on after STALL ms, so a
// stall can't hang the check), and a page that keeps growing as it scrolls
// (it is followed for 100 steps past its first height, then left). With
// COLOUR_PROGRESS set, each step is printed as it is taken.
const REST = 300;
const STALL = 1000;
async function visit(page, diag = false) {
  return page.evaluate(async ({ REST, STALL, diag }) => {
    // Two frames after each scroll, or STALL ms if frames stop coming: the
    // scroll positions where that happened are reported, since what scripts
    // do as a frame is drawn wasn't seen there.
    const stalls = [];
    const frame = () => new Promise((res) => {
      let done = false;
      const t = setTimeout(() => { if (!done) { done = true; stalls.push(Math.round(scrollY)); res(); } }, STALL);
      requestAnimationFrame(() => requestAnimationFrame(() => { if (!done) { done = true; clearTimeout(t); res(); } }));
    });
    const say = diag ? (m) => console.debug("[scroll-through] " + m) : () => {};
    const one = (e) => e.tagName.toLowerCase() + (e.id ? "#" + e.id
      : typeof e.className === "string" && e.className.trim() ? "." + e.className.trim().split(/\s+/)[0] : "");
    const label = (e) => (e.parentElement ? one(e.parentElement) + " > " : "") + one(e);
    const rest = (ms) => new Promise((res) => setTimeout(res, ms));
    const changed = new Map();
    const note = (ms) => { for (const m of ms) {
      const t = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      if (t && !changed.has(t)) changed.set(t, m.type === "attributes" ? "its " + m.attributeName : "its content");
    } };
    const mo = new MutationObserver(note);
    mo.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true });
    const endless = new Set(), played = new Set();
    // Each animation's state as the scroll-through begins. One that was
    // running then (a fade on load) isn't counted; one that is new, or that
    // starts running or changes rate or direction, is.
    const state = (a) => a.playState + "|" + a.playbackRate;
    const before = new Map(document.getAnimations().map((a) => [a, state(a)]));
    const moved = (a) => !before.has(a) || (before.get(a) !== state(a) && a.playState === "running");
    const key = (el, name) => (el && el.nodeType === 1 ? label(el) : "the page") + "\u0000" + (name || "an animation");
    const what = (a) => key(a.effect && a.effect.target, a.animationName || a.transitionProperty);
    // CSS animations and transitions that start and end between two looks;
    // an event from one that already existed (a delayed fade on load
    // reaching its start) isn't counted unless the animation moved.
    const started = (ev) => {
      const name = ev.animationName || ev.propertyName;
      const own = ev.target && ev.target.getAnimations ? ev.target.getAnimations().filter((a) =>
        (a.animationName || a.transitionProperty) === name && ((a.effect && a.effect.pseudoElement) || "") === (ev.pseudoElement || "")) : [];
      if (own.length && own.every((a) => !moved(a))) return;
      played.add(key(ev.target, name));
    };
    document.addEventListener("animationstart", started, true);
    document.addEventListener("transitionrun", started, true);
    const look = () => { for (const a of document.getAnimations()) {
      const t = a.effect && a.effect.getComputedTiming();
      if (!t || t.endTime === Infinity) endless.add(a.animationName || a.transitionProperty || "an animation");
      else if (moved(a)) played.add(what(a));
    } };
    await frame();
    const step = Math.max(1, Math.floor(innerHeight * 0.8));
    // The page's height is read again at each step, in case it grows as it
    // scrolls; a page that keeps growing is reported rather than followed.
    const first = document.documentElement.scrollHeight, most = Math.ceil(first / step) + 100;
    let steps = 0, grew = 0;
    for (let y = 0; y <= document.documentElement.scrollHeight; y += step) {
      if (++steps > most) { grew = document.documentElement.scrollHeight; break; }
      scrollTo({ left: 0, top: y, behavior: "instant" });
      await frame(); look();
      say(`step ${steps} at ${Math.round(scrollY)} of ${document.documentElement.scrollHeight} px, ${Math.round(performance.now())} ms`);
    }
    await rest(REST); await frame(); look();
    scrollTo({ left: 0, top: 0, behavior: "instant" });
    await frame(); await rest(REST); await frame(); look();
    note(mo.takeRecords()); mo.disconnect();
    document.removeEventListener("animationstart", started, true);
    document.removeEventListener("transitionrun", started, true);
    say(`done: ${steps} steps, ${stalls.length} without frames`);
    return { endless: [...endless], played: [...played].map((k) => k.split("\u0000")), changed: [...changed].map(([e, how]) => [label(e), how]),
      stalls, grew: grew ? [first, grew] : null };
  }, { REST, STALL, diag });
}
async function finishPaused(page) {
  return page.evaluate(() => {
    for (const a of document.getAnimations()) if (a.playState === "paused") { try { a.finish(); } catch (_e) { /* settle() reported it */ } }
  });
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
    // As the page's soundVoice() shows one voice, for all nine at once: its
    // row marked sounding and its entry in the diagram at full strength.
    const n = await page.evaluate(() => {
      const v = document.querySelectorAll("button.voice");
      v.forEach((b) => b.classList.add("sounding"));
      document.querySelectorAll("#staff > g[opacity]").forEach((g) => { g.dataset.wasOpacity = g.getAttribute("opacity"); g.setAttribute("opacity", "1"); });
      return v.length;
    });
    if (!n) return "the page has no voices";
  } else if (state.enter === "menu") {
    const opened = await page.evaluate(() => {
      const m = document.getElementById("siteMenu");
      if (!m) return false;
      m.setAttribute("open", "");
      return m.hasAttribute("open");
    });
    if (!opened) return "the menu didn't open";
  } else if (state.enter === "details") {
    // Every closed <details> the state's scope names, opened as a visitor
    // opens it (another page's contents lists); leave() closes them again.
    const n = await page.evaluate((sel) => {
      const d = [...document.querySelectorAll(sel)].filter((e) => e.tagName === "DETAILS");
      d.forEach((e) => { if (!e.open) { e.dataset.colourOpened = "1"; e.open = true; } });
      return d.filter((e) => e.open).length === d.length ? d.length : -1;
    }, state.scope);
    if (n === 0) return `the page has no ${state.scope}`;
    if (n < 0) return `a ${state.scope} didn't open`;
  }
  return null;
}
async function leave(page) {
  await page.evaluate(() => {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    document.querySelectorAll("button.voice.sounding").forEach((b) => b.classList.remove("sounding"));
    const m = document.getElementById("siteMenu"); if (m) m.removeAttribute("open");
    document.querySelectorAll("details[data-colour-opened]").forEach((d) => { d.open = false; delete d.dataset.colourOpened; });
    document.querySelectorAll("#staff > g[data-was-opacity]").forEach((g) => { g.setAttribute("opacity", g.dataset.wasOpacity); delete g.dataset.wasOpacity; });
  });
}

// A scroll-through that doesn't finish in time is a problem, not a hang,
// unless the page had stopped answering and a fresh browser's second try
// finishes (then it is printed as retried).
// The scroll-through has this limit and loading the page has Playwright's
// 30 s; moving the slider, entering a state, settling and the probe have
// none, and CI's 20-minute job limit stops them.
// COLOUR_PROGRESS prints each view and state as it starts, and each step of
// a scroll-through (CI sets it), so a slow one can be found.
const STEP_MS = 120000;
function within(promise, what, ms = STEP_MS) {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${what} didn't finish in ${ms / 1000} s`)), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}
const progress = (msg) => { if (process.env.COLOUR_PROGRESS) console.error(`[${new Date().toISOString()}] ${msg}`); };
// Opens one view: a context with its colour scheme, motion setting and
// viewport, the page loaded, and the axis moved. Returns the context and
// page, or null when the axis slider is missing (the problem is recorded).
async function openView(browser, v, file, out, since = null) {
  const ctx = await browser.newContext({ colorScheme: v.scheme, reducedMotion: v.motion || "no-preference",
    viewport: { width: v.viewport[0], height: v.viewport[1] } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  if (process.env.COLOUR_PROGRESS) page.on("console", (m) => { if (m.text().startsWith("[scroll-through]")) progress("  " + m.text()); });
  await page.goto("file://" + path.resolve(file));
  await page.evaluate(() => document.fonts && document.fonts.ready);
  for (const e of errors) {
    const detail = "a script error: " + e;
    // On a second try, an error this view's first try already recorded isn't recorded again.
    if (since !== null && out.problems.slice(since).some((p) => p.label === v.scheme && p.detail === detail)) continue;
    out.problems.push({ rule: "unread", where: "the page", label: v.scheme, detail });
  }
  if (v.axis !== null && v.axis !== undefined) {
    const moved = await page.evaluate((a) => {
      const s = document.getElementById("axisSlider");
      if (!s) return false;
      s.value = String(a);
      s.dispatchEvent(new Event("input", { bubbles: true }));
      return getComputedStyle(document.documentElement).getPropertyValue("--t").trim() === (a / 100).toFixed(3);
    }, v.axis);
    if (!moved) { out.problems.push({ rule: "unread", where: "#axisSlider", label: v.scheme, detail: "the axis slider is missing or didn't move" }); await ctx.close(); return null; }
  }
  return { ctx, page };
}

// Which Chromium threads use the CPU, over two seconds (Linux only; empty
// elsewhere). Printed when a page stops answering, so the cause of a hang
// can be found: a busy renderer main thread is a page or layout problem,
// an idle one is waiting on something else.
async function busyThreads() {
  const read = () => {
    const out = {};
    let pids = [];
    try { pids = fs.readdirSync("/proc").filter((d) => /^\d+$/.test(d)); } catch (_e) { return out; }
    // Only this process's descendants: other Chromium on the machine isn't ours.
    const parent = {};
    for (const d of pids) {
      try { const st = fs.readFileSync(`/proc/${d}/stat`, "utf8"); parent[d] = st.slice(st.lastIndexOf(")") + 2).split(" ")[1]; } catch (_e) { /* gone */ }
    }
    const ours = (d) => { for (let i = 0; d && i < 64; i++, d = parent[d]) if (d === String(process.pid)) return true; return false; };
    for (const d of pids) {
      if (!ours(parent[d])) continue;
      let cmd = "";
      try { cmd = fs.readFileSync(`/proc/${d}/cmdline`, "utf8"); } catch (_e) { continue; }
      if (!/chrom|headless_shell/.test(cmd)) continue;
      const type = (cmd.match(/--type=([a-z-]+)/) || [null, "browser"])[1];
      let tasks = [];
      try { tasks = fs.readdirSync(`/proc/${d}/task`); } catch (_e) { continue; }
      for (const t of tasks) {
        try {
          const st = fs.readFileSync(`/proc/${d}/task/${t}/stat`, "utf8");
          const f = st.slice(st.lastIndexOf(")") + 2).split(" ");
          out[`${d}/${t}`] = { type, name: st.slice(st.indexOf("(") + 1, st.lastIndexOf(")")), t: +f[11] + +f[12] };
        } catch (_e) { /* gone */ }
      }
    }
    return out;
  };
  const a = read();
  await new Promise((r) => setTimeout(r, 2000));
  const b = read();
  return Object.entries(b).map(([k, x]) => ({ ...x, pct: Math.round((x.t - ((a[k] && a[k].t) || 0)) / 2) }))
    .filter((x) => x.pct > 0).sort((x, y) => y.pct - x.pct).slice(0, 5)
    .map((x) => `${x.type} "${x.name}" ${x.pct}%`).join(", ");
}

async function checkPage(file, { views = VIEWS, states = STATES, chromium, keep = false, stepMs = STEP_MS } = {}) {
  chromium = chromium || require("playwright").chromium;
  let browser = await chromium.launch();
  const out = { problems: [], notes: [], retried: [], left: 0, texts: 0, views: 0, measured: [] };
  try {
    for (const v of views) {
      const first = out.problems.length;
      let opened = await openView(browser, v, file, out);
      if (!opened) continue;
      let { ctx, page } = opened;
      {
        const label = `${v.scheme} mode${v.motion === "reduce" ? " with reduced motion" : ""}, ${v.viewport.join("×")}` + (v.axis === null || v.axis === undefined ? "" : `, axis ${v.axis === 0 ? "0" : v.axis === 50 ? "at the midpoint" : "at ∞"}`) + ", scrolled through";
        progress(label);
        let seen = null;
        for (let attempt = 1; ; attempt++) {
          try { seen = await within(visit(page, !!process.env.COLOUR_PROGRESS), "the scroll-through", stepMs); break; }
          catch (e) {
            // Whether the page still answers says whether its main thread was
            // busy. Stopped frames alone reach the limit only on a very long
            // page (about 100 steps or more), and then the places aren't named.
            let wait;
            const answer = await Promise.race([page.evaluate(() => true).catch(() => false), new Promise((r) => { wait = setTimeout(() => r(false), 5000); })]);
            clearTimeout(wait);
            if (!answer) console.error(`[${label}] the page stopped answering; busiest Chromium threads: ${(await busyThreads()) || "none found"}`);
            await ctx.close().catch(() => {});
            if (!answer && attempt === 1) {
              // In CI the page has stopped answering here at random, in a
              // view that passes on every other run of the same code. One
              // more try, in a fresh browser; the first hang is reported
              // whatever happens.
              out.retried.push(`${label}: ${e.message}, and the page didn't answer within 5 s; it was tried again in a fresh browser`);
              await browser.close().catch(() => {});
              browser = await chromium.launch();
              opened = await openView(browser, v, file, out, first);
              if (!opened) break;
              ({ ctx, page } = opened);
              continue;
            }
            out.problems.push({ rule: "unread", where: "the page", label,
              detail: `${e.message} (the page ${answer ? "still answered" : "didn't answer within 5 s"}${attempt > 1 ? ", on its second try in a fresh browser" : ""})` });
            break;
          }
        }
        if (!seen) { if (opened) await ctx.close().catch(() => {}); continue; }
        if (seen.stalls.length) out.problems.push({ rule: "unread", where: "the page, as it scrolls", label,
          detail: `frames stopped for more than ${STALL / 1000} s at scroll position(s) ${[...new Set(seen.stalls)].join(", ")} px, so what scripts do there wasn't seen` });
        if (seen.grew) out.problems.push({ rule: "unread", where: "the page, as it scrolls", label,
          detail: `the page kept growing as it scrolled (from ${seen.grew[0]} to ${seen.grew[1]} px), so it wasn't scrolled to the end` });
        if (seen.endless.length) out.problems.push({ rule: "unread", where: "the page, as it scrolls", label, detail: "an endless animation: " + seen.endless.join(", ") });
        for (const [where, name] of seen.played)
          out.problems.push({ rule: "unread", where, label, detail: "a script plays an animation or transition as the page scrolls: " + name });
        for (const [where, what] of seen.changed)
          out.problems.push({ rule: "unread", where, label, detail: `a script changes ${what} as the page scrolls` });
      }
      for (const s of states) {
        const label = `${v.scheme} mode${v.motion === "reduce" ? " with reduced motion" : ""}, ${v.viewport.join("×")}` + (v.axis === null || v.axis === undefined ? "" : `, axis ${v.axis === 0 ? "0" : v.axis === 50 ? "at the midpoint" : "at ∞"}`) + `, ${s.name}`;
        progress(label);
        const why = await enter(page, s);
        if (why) { out.problems.push({ rule: "unread", where: s.scope || "the page", label, detail: why }); continue; }
        const { endless, paused } = await settle(page);
        if (v.axis !== null && v.axis !== undefined) {
          const still = await page.evaluate((a) => getComputedStyle(document.documentElement).getPropertyValue("--t").trim() === (a / 100).toFixed(3), v.axis);
          if (!still) out.problems.push({ rule: "unread", where: "#axisSlider", label, detail: "the axis moved away from its position before this reading" });
        }
        if (endless.length) out.problems.push({ rule: "unread", where: "the page", label, detail: "an endless animation: " + endless.join(", ") });
        const m = await page.evaluate(`(${PROBE})(${JSON.stringify(s.scope)})`);
        if (keep) out.measured.push({ label, ...m });
        const j = judge(m, label);
        out.problems.push(...j.problems); out.notes.push(...j.notes);
        out.left += j.left; out.texts += j.texts; out.views++;
        if (paused.length) {
          // Read again with the paused animations finished: how they end.
          await finishPaused(page);
          const done = `${label}, with paused animations finished (${paused.join(", ")})`;
          const m2 = await page.evaluate(`(${PROBE})(${JSON.stringify(s.scope)})`);
          if (keep) out.measured.push({ label: done, ...m2 });
          const j2 = judge(m2, done);
          out.problems.push(...j2.problems); out.notes.push(...j2.notes);
        }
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
  // One line per rule and element (and, for unread, per kind), with how
  // many readings (a state, a view's scroll-through, or a reading with
  // paused animations finished) and the worst one.
  const groups = new Map();
  for (const p of out.problems) {
    const k = p.rule + "\u0000" + p.where + (p.rule === "unread" ? "\u0000" + p.detail.split(":")[0] : "");
    const g = groups.get(k) || { rule: p.rule, where: p.where, n: 0, worst: p };
    g.n++;
    if (p.value !== undefined && (g.worst.value === undefined || p.value < g.worst.value)) g.worst = p;
    groups.set(k, g);
  }
  for (const g of groups.values())
    console.log(`${g.rule}: ${g.where}: ${g.worst.detail} [${g.worst.label}; ${g.n} time${g.n === 1 ? "" : "s"}]`);
  for (const r of out.retried || []) {
    console.log("retried: " + r);
    if (process.env.GITHUB_ACTIONS) console.log("::warning title=Colour check retried a view::" + r.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A"));
  }
  const notes = [...new Set(out.notes)];
  for (const n of notes.slice(0, 6)) console.log("note: " + n);
  if (notes.length > 6) console.log(`note: and ${notes.length - 6} more like it`);
  console.log(`checked ${out.texts} pieces of text in ${out.views} views and states ` +
    `(${out.left} left out as the logotype), ${groups.size} problem${groups.size === 1 ? "" : "s"}`);
  return groups.size;
}

module.exports = { checkPage, judge, report, ratio, oklch, hue, VIEWS, STATES };

if (require.main === module) {
  const file = process.argv[2] || path.join(__dirname, "..", "index.html");
  checkPage(file).then((out) => process.exit(report(out) ? 1 : 0), (e) => { console.error(e); process.exit(2); });
}
