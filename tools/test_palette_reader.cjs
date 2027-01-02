/*
 * Tests for the page's palette reader (palette/README.md), in Chromium, with
 * the browser's clock fixed so no run depends on the day it happens: today's
 * entry sets the drifting colours and the axis rest, every use of a colour
 * follows it, the head sets the axis before the body is read, and anything
 * else leaves the default palette. The agreement cases run the same pages
 * through tools/check_palette.py and require the two to agree: a schedule the
 * check passes is shown as written, the reader shows the default palette for
 * each schedule the check refuses, and the check refuses each page the reader
 * can't show as written (or, for an axis rest in the markup, one the reader
 * now guards against itself).
 *
 *   node tools/test_palette_reader.cjs
 *
 * Each case writes a copy of index.html with its own schedule into a
 * temporary folder, opens it from there, and the folders are removed at the
 * end. Written by Claude (AI), technical lead, 2027-01-01.
 */
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync, spawnSync } = require("child_process");
const { chromium } = require("playwright");

const ROOT = path.join(__dirname, "..");
const PAGE = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const SPACE = JSON.parse(fs.readFileSync(path.join(ROOT, "palette", "space.json"), "utf8"));
const OPEN = '<script type="application/json" id="palette-schedule">';
const TAG = /(<script type="application\/json" id="palette-schedule">)([\s\S]*?)(<\/script>)/;
const DEFAULTS = Object.fromEntries(Object.entries(SPACE.hues).map(([k, v]) => [k, v.default]));
const TODAY = "2027-03-01", TOMORROW = "2027-03-02";
const NOON = new Date(TODAY + "T12:00:00Z");

// A colour turned at constant luminance, from the schedule writer itself.
const turn = (hex, deg) => execFileSync("python3", ["-I", "-c",
  "import sys; sys.path.insert(0, sys.argv[1]); import palette_schedule as p; print(p.turn(sys.argv[2], float(sys.argv[3])))",
  path.join(ROOT, "tools"), hex, String(deg)]).toString().trim();

const dirs = [];
function write(text) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "palette-"));
  dirs.push(dir);
  const file = path.join(dir, "index.html");
  fs.writeFileSync(file, text);
  return file;
}
const pageWith = (scheduleText, page = PAGE) => write(page.replace(TAG, (_m, a, _b, c) => a + scheduleText + c));
const entry = (date, over = {}) => Object.assign({ date, axis_rest: SPACE.axis_rest.default, colours: Object.assign({}, DEFAULTS), chosen_by: "default" }, over);
const glion = (date, colours, over = {}) => entry(date, Object.assign({ chosen_by: "glion", colours: Object.assign({}, DEFAULTS, colours) }, over));
const schedule = (entries) => JSON.stringify({ space: "palette/space.json", entries });
// tools/check_palette.py on a page: true when it passes.
const checkPasses = (file) => spawnSync("python3", ["-I", path.join(ROOT, "tools", "check_palette.py"), file], { encoding: "utf8" }).status === 0;

async function read(browser, file, { scheme = "light", at = NOON } = {}) {
  const ctx = await browser.newContext({ colorScheme: scheme, viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(at);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("file://" + file);
  const out = await page.evaluate((names) => {
    const css = getComputedStyle(document.documentElement);
    const v = {};
    for (const n of names) v[n] = css.getPropertyValue(n).trim();
    const glion = [...document.querySelectorAll("#voiceList button.voice")][2];
    const lit = document.querySelector("#brickArt rect[fill^='#']");
    const slider = document.getElementById("axisSlider");
    return {
      vars: v,
      ink: css.getPropertyValue("--ink").trim(),
      rest: document.documentElement.getAttribute("data-axis-rest"),
      slider: slider ? slider.value : null,
      t: css.getPropertyValue("--t").trim(),
      inlineT: document.documentElement.style.getPropertyValue("--t"),
      inlineTemp: document.documentElement.style.getPropertyValue("--temp"),
      glionVoice: glion ? glion.style.getPropertyValue("--vc").trim() : null,
      brick: lit ? lit.getAttribute("fill") : null,
      // Each drifting colour at one of its uses: the first element that sets --vc from it.
      uses: Object.fromEntries(names.slice(0, 7).map((n) => {
        const el = document.querySelector(`[style*="--vc:var(${n})"]`);
        return [n, el ? getComputedStyle(el).getPropertyValue("--vc").trim() : null];
      })),
    };
  }, [...Object.keys(DEFAULTS), "--violet", "--purple", "--ochre"]);
  await ctx.close();
  return { ...out, errors };
}
// What the page holds that the walk and the CSSOM can't read where it is drawn, or as it changes: a
// shadow root of the page's own, open or closed, however it was made (Chromium's DevTools protocol
// reads closed ones too); a frame, an object or an embed, with a document of its own; SVG's <use>,
// <marker> and <pattern>, which draw content away from where it sits in the document; a picture (<img>,
// <picture>, SVG's <image>, a <video> or an <input type=image>), whose colours aren't the page's CSS;
// and SVG's animation elements, which document.getAnimations() doesn't list.
const ELSEWHERE = ["iframe", "frame", "object", "embed", "use", "marker", "pattern", "img", "picture", "image", "video"];
const SMIL = ["animate", "set", "animatemotion", "animatetransform", "animatecolor"];
async function structure(page, label) {
  const cdp = await page.context().newCDPSession(page);
  const { root } = await cdp.send("DOM.getDocument", { depth: -1, pierce: true });
  await cdp.detach();
  const out = [];
  const visit = (n) => {
    const name = (n.localName || n.nodeName || "").toLowerCase();
    const attrs = n.attributes || [], type = attrs[attrs.indexOf("type") + 1];
    if (ELSEWHERE.includes(name) || n.contentDocument || (name === "input" && attrs.indexOf("type") % 2 === 0 && String(type).toLowerCase() === "image"))
      out.push(`${label}: the page holds <${name}>, which draws what the checks can't read where it is drawn`);
    if (SMIL.includes(name)) out.push(`${label}: the page holds <${name}>, an SVG animation, which the walk can't see run`);
    for (const sr of n.shadowRoots || []) if (sr.shadowRootType !== "user-agent") out.push(`${label}: <${name}> has a ${sr.shadowRootType} shadow root, which the checks can't read`);
    for (const c of n.children || []) visit(c);
  };
  visit(root);
  return out;
}
const SAT_RULE = ".sat{filter:saturate(calc(.12 + var(--t)*1.55))}";
const SAT_AB = (() => { const m = PAGE.match(/\.sat\{filter:saturate\(calc\(([\d.]+) \+ var\(--t\)\*([\d.]+)\)\)\}/); return m ? [+m[1], +m[2]] : null; })();
const SLIDER = (() => {
  const m = PAGE.match(/<input\b[^>]*\bid="axisSlider"[^>]*>/);
  const at = (n) => { const x = m && new RegExp(`\\s${n}="([^"]*)"`).exec(m[0]); return x ? x[1] : null; };
  return { type: at("type"), min: at("min"), max: at("max"), step: at("step") };
})();
// The grain as tools/check_palette.py models it (GRAIN), as the browser serializes it: each
// self-closing tag closed.
const GRAIN_DOM = execFileSync("python3", ["-I", "-c",
  "import sys; sys.path.insert(0, sys.argv[1]); import check_palette as c; sys.stdout.write(c.GRAIN)",
  path.join(__dirname)]).toString().replace(/<(\w+)([^<>]*?)\/>/g, "<$1$2></$1>");
const FIRST_ROOT = (() => { const i = PAGE.indexOf(":root{"); return i < 0 ? null : PAGE.slice(i, PAGE.indexOf("}", i) + 1); })();
// --cyan's default written in oklch(), from the check's own conversion: it draws the default exactly.
const CYAN_OKLCH = execFileSync("python3", ["-I", "-c",
  "import sys; sys.path.insert(0, sys.argv[1]); import check_palette as c; L, C, h = c.oklch(sys.argv[2]); print(f'oklch({L:.6f} {C:.6f} {h:.4f})')",
  path.join(__dirname), "#1b7f8c"]).toString().trim();
const FILTER_RAW = (sel) => { const m = PAGE.match(new RegExp("(?:^|[{};])\\s*" + sel.replace(/\./g, "\\.") + "\\{filter:([^;}]*)\\}", "m")); return m ? m[1] : null; };
const SAT_RAW = FILTER_RAW(".sat"), TL_RAW = FILTER_RAW(".tl-bar.sat");
// The pseudo-elements whose computed colours the walk reads, besides each element's own. Chromium's
// getComputedStyle doesn't read the vendor ones (the slider's thumb and track, the menu's details
// marker), so those are read only as written, by the CSSOM check.
const PSEUDOS = [null, "::before", "::after", "::marker", "::first-letter", "::first-line", "::placeholder", "::backdrop", "::file-selector-button", "::selection"];
// Every property whose computed value can hold a colour, as Chromium itself says: each property it
// computes that takes a colour in one of these forms and keeps it in its computed value.
const COLOUR_SAMPLES = ["rgb(1, 2, 3)", "linear-gradient(rgb(1, 2, 3), rgb(1, 2, 3))", "0px 0px rgb(1, 2, 3)",
  "drop-shadow(rgb(1, 2, 3) 0px 0px 0px)", "rgb(1, 2, 3) rgb(1, 2, 3)", 'url("#x") rgb(1, 2, 3)'];
let COLOUR_PROPS = null;
async function colourProperties(browser) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.setContent("<!doctype html><html><body><i></i></body></html>");
  const list = await page.evaluate((samples) => {
    const probe = document.querySelector("i");
    return [...getComputedStyle(document.body)].filter((k) => !k.startsWith("--")).filter((k) => samples.some((s) => {
      probe.style.cssText = "";
      probe.style.setProperty(k, s);
      const v = probe.style.getPropertyValue(k) ? getComputedStyle(probe).getPropertyValue(k) : "";
      probe.style.cssText = "";
      return /rgb\(1, 2, 3\)/.test(v);
    }));
  }, COLOUR_SAMPLES);
  await ctx.close();
  return list;
}

// What Chromium reads of the page, in one function run in the page, so that the CSSOM check and the
// walk read it with the same rules. Every mode reads the CSSOM (cssom() below says what that covers);
// "look", run by the walk in each state it visits, also reads what is drawn there (invariants() below).
function inPage(a) {
  const { names, defaults } = a;
  const out = [];
  const say = (m) => out.push(a.label ? `${a.label}: ${m}` : m);
  const counted = new Set(names.concat(["--t", "--temp"]));
  const FILTERS = new Set(["filter", "-webkit-filter", "backdrop-filter"]);
  const squash = (x) => x.replace(/\s+/g, "");
  const tagOf = (el) => `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}`;
  // The colour a value draws, as sRGB channels on the scale 0 to 255, in whatever notation it is
  // written: relative colour syntax converts it to sRGB, and Chromium computes that on a probe in the
  // document. A value that depends on custom properties is read with the declaration's own custom
  // properties and, in place of each drifting colour, a sentinel: it counts as a copy only if it draws
  // a default whatever the drifting colours are. One that is invalid once they are substituted
  // inherits the outer probe's colour, and reads as no colour.
  const outer = document.createElement("i"), probe = document.createElement("i");
  outer.appendChild(probe);
  document.documentElement.appendChild(outer);
  outer.style.color = "rgb(9, 8, 7)";
  const ours = new Set([outer, probe]);
  const SENTINELS = names.map((n, i) => [n, `rgb(1, ${20 + i}, 3)`]);
  const channels = (x) => {
    let m = /^rgba?\(([-\d.e+]+), ([-\d.e+]+), ([-\d.e+]+)/.exec(x);
    if (m) return m.slice(1, 4).map(Number);
    m = /^color\(srgb ([-\d.e+]+) ([-\d.e+]+) ([-\d.e+]+)/.exec(x);
    return m ? m.slice(1, 4).map((c) => Number(c) * 255) : null;
  };
  const drawn = new Map();
  const srgb = (v, custom = []) => {
    const dependent = /(?:^|[^\w-])var\(/i.test(v);
    const key = dependent ? v + "\u0000" + JSON.stringify(custom) : v;
    if (drawn.has(key)) return drawn.get(key);
    probe.style.cssText = "";
    if (dependent) {
      for (const [n, x] of custom) if (!counted.has(n)) probe.style.setProperty(n, x);
      for (const [n, s] of SENTINELS) probe.style.setProperty(n, s);
    }
    probe.style.color = `rgb(from ${v} r g b)`;
    let res = null;
    if (probe.style.color) { const c = getComputedStyle(probe).color; res = c === "rgb(9, 8, 7)" ? null : channels(c); }
    probe.style.cssText = "";
    drawn.set(key, res);
    return res;
  };
  const defaultTriples = Object.entries(defaults).map(([k, hex]) => [k, srgb(hex)]);
  const defaultsIn = (t, only) => t ? defaultTriples.filter(([k, d]) => (!only || only.has(k)) && d.every((x, i) => Math.abs(x - t[i]) < 0.5)).map(([k]) => k) : [];
  // Every function call in a value, at any depth, with its arguments.
  const calls = (value) => {
    const found = [], re = /[a-z-]+\(/gi;
    for (let m; (m = re.exec(value));) {
      let depth = 0, i = m.index + m[0].length - 1;
      for (; i < value.length; i++) { if (value[i] === "(") depth++; else if (value[i] === ")" && --depth === 0) break; }
      found.push(value.slice(m.index, i + 1));
    }
    return found;
  };
  // A drifting colour's default written in a value: the whole value, each function call in it and each
  // token of it, read as the colour each draws. attr() is refused where it appears, and env() holds no
  // colour.
  const copies = (value, only = null, custom = []) => {
    const cands = [value, ...calls(value), ...[...value.matchAll(/(?:\\[0-9a-fA-F]{1,6}\s?|\\.|[^\s,()\/])+/g)].map((m) => m[0])];
    const hit = new Set();
    for (const c of cands) {
      if (/(?:^|[^\w-])(?:attr|env)\(/i.test(c)) continue;
      for (const k of defaultsIn(srgb(c, custom), only)) hit.add(k);
    }
    return [...hit];
  };
  // A declaration block's declarations as written, shorthands included. Chromium keeps a shorthand
  // whose value holds var() as written, and gives each of its longhands the value "", so when any
  // longhand reads "" the block's own text (cssText) is read for the declarations it doesn't list.
  const split = (text) => {
    const decls = [];
    let depth = 0, quote = null, start = 0;
    for (let i = 0; i <= text.length; i++) {
      const ch = text[i];
      if (quote) { if (ch === "\\") i++; else if (ch === quote) quote = null; continue; }
      if (ch === '"' || ch === "'") quote = ch;
      else if (ch === "(") depth++;
      else if (ch === ")") depth--;
      else if ((ch === ";" && depth === 0) || i === text.length) {
        const d = text.slice(start, i), c = d.indexOf(":");
        if (c > 0) {
          let v = d.slice(c + 1).trim(), imp = "";
          const m = /\s*!\s*important\s*$/i.exec(v);
          if (m) { v = v.slice(0, m.index); imp = "important"; }
          decls.push([d.slice(0, c).trim().toLowerCase(), v, imp]);
        }
        start = i + 1;
      }
    }
    return decls;
  };
  const declarations = (style) => {
    const items = [];
    let pending = false;
    for (let i = 0; i < style.length; i++) {
      const p = style.item(i), v = style.getPropertyValue(p);
      items.push([p, v, style.getPropertyPriority(p)]);
      if (v === "") pending = true;
    }
    if (pending) { const have = new Set(items.map((x) => x[0])); for (const d of split(style.cssText)) if (!have.has(d[0])) items.push(d); }
    return items;
  };
  const ownCustom = (decls) => decls.filter(([p]) => p.startsWith("--")).map(([p, v]) => [p, v]);
  const ATTR = /(?:^|[^\w-])attr\(/i;

  // The CSSOM, the authority on what the check reads as text: every stylesheet, into @media, @supports,
  // @layer, @container, nested rules and @keyframes, and every style attribute.
  let firstRoot = null;
  const seen = Object.fromEntries([...counted].map((n) => [n, []]));
  const filterRules = { ".sat": 0, ".tl-bar.sat": 0 };
  const inspect = (style, rule, top, label) => {
    const decls = declarations(style), custom = ownCustom(decls);
    for (const [p, v, imp] of decls) {
      if (counted.has(p)) seen[p].push({ rule, imp, label });
      if (FILTERS.has(p)) {
        const sel = top && rule instanceof CSSStyleRule ? rule.selectorText : null;
        if (p === "filter" && !imp && ((sel === ".sat" && squash(v) === squash(a.satRaw)) || (sel === ".tl-bar.sat" && squash(v) === squash(a.tlRaw)))) filterRules[sel]++;
        else say(`${label} sets ${p}: ${v}${imp ? " !" + imp : ""}; only the top-level .sat and .tl-bar.sat rules may set a filter, at the page's values`);
      }
      if (ATTR.test(v)) say(`${label} uses attr() (${p}: ${v}), whose value the checks can't read as a colour`);
      if (!(rule && rule === firstRoot && counted.has(p))) for (const k of copies(v, null, custom)) say(`${label} writes ${k}'s default (${p}: ${v})`);
    }
  };
  // The pseudo-elements the page's CSS names: one no rule names draws only what it inherits from its element.
  const named = new Set();
  const walk = (rules, top, label) => {
    for (const r of rules) {
      const name = r.selectorText || r.keyText || r.conditionText || r.name || r.constructor.name;
      if (r.selectorText) for (const pe of a.pseudos || []) if (pe && r.selectorText.toLowerCase().includes(pe.slice(1))) named.add(pe);
      if (r instanceof CSSImportRule) { say(`${label}: an @import, which this check can't follow`); continue; }
      if (typeof CSSPropertyRule !== "undefined" && r instanceof CSSPropertyRule) {
        say(counted.has(r.name) ? `${label}: @property ${r.name}, which changes how it inherits and what it falls back to`
          : `${label}: @property ${r.name}, whose initial value the checks don't read as a colour`);
        continue;
      }
      if (top && r instanceof CSSStyleRule && firstRoot === null && r.selectorText === ":root") firstRoot = r;
      if (r.style) inspect(r.style, r, top, `${label} ${name}`);
      if (r.cssRules && r.cssRules.length) walk(r.cssRules, false, `${label} ${name} >`);
    }
  };
  if (document.adoptedStyleSheets && document.adoptedStyleSheets.length) say("the document has adopted stylesheets");
  [...document.styleSheets].forEach((sh, i) => {
    let rules;
    try { rules = sh.cssRules; } catch (e) { say(`stylesheet ${i} can't be read (${e.name})`); return; }
    walk(rules, true, `stylesheet ${i}${sh.ownerNode ? " <" + sh.ownerNode.tagName.toLowerCase() + ">" : ""}`);
  });
  if (firstRoot === null) say("no top-level :root rule");
  else if (firstRoot.parentStyleSheet.disabled || firstRoot.parentStyleSheet.media.mediaText) say("the first :root rule's stylesheet is disabled or applies only to some media");
  else for (const n of names) {
    const v = firstRoot.style.getPropertyValue(n).trim().toLowerCase();
    if (v !== defaults[n]) say(`the first :root rule sets ${n} to ${v || "nothing"}, not its default ${defaults[n]}`);
  }
  for (const n of counted) {
    const list = seen[n], inRoot = list.filter((d) => d.rule === firstRoot);
    if (list.length !== 1 || inRoot.length !== 1) say(`${n} is declared ${list.length} time(s), ${inRoot.length} in the first top-level :root rule (${list.map((d) => d.label).join("; ")}); it must be declared once, there`);
    else if (inRoot[0].imp) say(`${n} is declared !important`);
  }
  if (filterRules[".sat"] !== 1 || filterRules[".tl-bar.sat"] !== 1) say(`the .sat and .tl-bar.sat filter rules are found ${filterRules[".sat"]} and ${filterRules[".tl-bar.sat"]} times, not once each`);
  // The elements. After the scripts run, the page's own scripts copy each colour's current value into
  // style attributes (the voices' --vc), so a copy of a default there is stale only where the root's
  // colour has drifted from it.
  const rootNow = getComputedStyle(document.documentElement);
  const drifted = new Set(names.filter((n) => rootNow.getPropertyValue(n).trim().toLowerCase() !== defaults[n]));
  const only = a.js ? drifted : null;
  const SVG_NS = "http://www.w3.org/2000/svg";
  for (const el of document.querySelectorAll("*")) {
    if (ours.has(el)) continue;
    const t = el.tagName.toLowerCase();
    for (const x of ["bgcolor", "text", "link", "vlink", "alink", "bordercolor"].concat(el.namespaceURI === SVG_NS ? [] : ["color"]))
      if (el.hasAttribute(x)) say(`<${t}> has ${x}="${el.getAttribute(x)}", a legacy colour attribute, which the checks don't read`);
    for (const x of ["fill", "stroke", "stop-color", "flood-color", "lighting-color", "color"])
      if (el.hasAttribute(x)) for (const k of copies(el.getAttribute(x), only)) say(`<${t}> ${x}="${el.getAttribute(x)}" writes ${k}'s default`);
    const st = el.style;
    if (!st || !st.length) continue;
    const label = `<${tagOf(el)}> style`, mine = a.js && el === document.documentElement;
    const decls = declarations(st), custom = ownCustom(decls);
    for (const [p, v] of decls) {
      if (counted.has(p) && !mine) say(`${label} sets ${p}; ${a.js ? "only the reader, on the root, may" : "no style attribute may"}`);
      if (FILTERS.has(p)) say(`${label} sets ${p}: ${v}; no style attribute may set a filter`);
      if (ATTR.test(v)) say(`${label} uses attr() (${p}: ${v}), whose value the checks can't read as a colour`);
      if (!(mine && counted.has(p))) for (const k of copies(v, only, custom)) say(`${label} writes ${k}'s default (${p}: ${v})`);
    }
  }
  const grs = document.querySelectorAll('[id="gr"]');
  if (grs.length !== 1 || grs[0].tagName.toLowerCase() !== "filter" || !grs[0].closest("div.grain"))
    say(`${grs.length} elements have the id gr; url(#gr) draws through the first, which must be the grain's <filter> and the only one`);
  const fa = [...document.querySelectorAll("[filter]")];
  if (fa.length !== 1 || fa[0].tagName.toLowerCase() !== "rect" || fa[0].getAttribute("filter").trim() !== "url(#gr)")
    say(`${fa.length} elements have a filter attribute (${fa.map((e) => e.tagName.toLowerCase() + "=" + e.getAttribute("filter")).join(", ")}); only the grain's rect may`);
  if (a.mode !== "look") { outer.remove(); return { out }; }

  // What is drawn, in the state the walk has put the page in.
  const root = rootNow;
  const all = names.concat(["--t", "--temp"]);
  const want = Object.fromEntries(all.map((n) => [n, root.getPropertyValue(n).trim()]));
  if (a.colours) for (const n of names) if (want[n].toLowerCase() !== a.colours[n]) say(`the root's ${n} is ${want[n]}, not today's entry's ${a.colours[n]}`);
  const slider = document.getElementById("axisSlider");
  if (!slider) say("the page has no #axisSlider");
  else for (const k of ["type", "min", "max", "step"]) if (String(slider[k]) !== a.slider0[k]) say(`the slider's ${k} is ${slider[k]}, not the markup's ${a.slider0[k]}, which the check models`);
  const t = slider ? Number(slider.value) / 100 : NaN;
  if (!(Math.abs(parseFloat(want["--t"]) - t) < 1e-6)) say(`the root's --t is ${want["--t"]}, but the slider is at ${slider ? slider.value : "nothing"}`);
  if (!(Math.abs(parseFloat(want["--temp"]) - t * t * t) < 6e-5)) say(`the root's --temp is ${want["--temp"]}, not the cube of the slider's value over 100`);
  for (const an of document.getAnimations()) {
    const kf = an.effect && an.effect.getKeyframes ? an.effect.getKeyframes() : [];
    const props = [...new Set(kf.flatMap((k) => Object.keys(k)))].filter((x) => !["offset", "computedOffset", "easing", "composite"].includes(x));
    say(`an animation runs (${an.constructor.name}${props.length ? ": " + props.join(", ") : ""}); the walk reads only what is drawn as it stands`);
  }
  const grains = document.querySelectorAll("div.grain");
  if (grains.length !== 1 || grains[0].outerHTML !== a.grainDom) say("the grain isn't as tools/check_palette.py models it (GRAIN)");
  const grain = document.querySelector("body > div.grain > svg > rect");
  if (grain) { const g = getComputedStyle(grain); if (g.fill !== "rgb(0, 0, 0)" || g.stroke !== "none") say(`the grain's rect draws with fill ${g.fill} and stroke ${g.stroke}, where the check models it drawing no colour of the palette`); }
  const COLOUR_CALL = /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark|contrast-color)\(/i;
  for (const el of document.querySelectorAll("*")) {
    if (ours.has(el)) continue;
    // Pseudo-elements draw too: each follows the root, and none carries a filter or a backdrop filter.
    for (const pe of ["::before", "::after"]) {
      const ps = getComputedStyle(el, pe);
      if (ps.filter !== "none") say(`${tagOf(el)}${pe} draws under filter ${ps.filter}`);
      if (ps.backdropFilter && ps.backdropFilter !== "none") say(`${tagOf(el)}${pe} draws under backdrop filter ${ps.backdropFilter}`);
      for (const n of all) if (ps.getPropertyValue(n).trim() !== want[n]) { say(`${tagOf(el)}${pe} has ${n} ${ps.getPropertyValue(n).trim()}, not ${want[n]}`); break; }
    }
    // Every colour it and its pseudo-elements draw, as Chromium computes it: none is a drifting
    // colour's default, once that colour has drifted. A pseudo-element that no rule of the page's CSS
    // names draws only colours it inherits from the element, read with the element's own; ::before and
    // ::after are read where they are generated.
    for (const pe of a.pseudos) {
      if (pe && !named.has(pe)) continue;
      const cs = getComputedStyle(el, pe);
      if ((pe === "::before" || pe === "::after") && (cs.content === "none" || cs.content === "normal")) continue;
      for (const p of a.colourProps) {
        const v = cs.getPropertyValue(p);
        if (!v || !/rgb|hsl|hwb|lab|lch|color|#/i.test(v)) continue;
        const hit = new Set();
        for (const c of calls(v).filter((x) => COLOUR_CALL.test(x)).concat(v.match(/#[0-9a-f]{3,8}\b/gi) || [])) for (const k of defaultsIn(srgb(c), drifted)) hit.add(k);
        for (const k of hit) say(`${tagOf(el)}${pe || ""} draws ${k}'s default (${p}: ${v})`);
      }
    }
    const cs = getComputedStyle(el);
    for (const n of all) if (cs.getPropertyValue(n).trim() !== want[n]) { say(`${tagOf(el)} has ${n} ${cs.getPropertyValue(n).trim()}, not ${want[n]}`); break; }
    if (cs.backdropFilter && cs.backdropFilter !== "none") say(`${tagOf(el)} draws under backdrop filter ${cs.backdropFilter}`);
    const f = cs.filter;
    if (f === "none") continue;
    if (el === grain && f === 'url("#gr")') continue;
    const m = /^saturate\(([\d.]+)\)$/.exec(f);
    const sat = el.classList && el.classList.contains("sat");
    const expect = el.classList.contains("tl-bar") ? Math.min(1, a.ab[0] + t * a.ab[1]) : a.ab[0] + t * a.ab[1];
    if (!sat || !m || Math.abs(parseFloat(m[1]) - expect) > 1e-4) say(`${tagOf(el)}.${[...el.classList].join(".")} draws under filter ${f} (expected ${sat ? "saturate(" + expect.toFixed(4) + ")" : "none"})`);
    else if (el.parentElement && el.parentElement.closest(".sat")) say(`${el.tagName}.${[...el.classList].join(".")} is a .sat inside another .sat, so its filters stack`);
  }
  outer.remove();
  // The page's CSS as it stands: each sheet, whether it is disabled and the media it applies to, its rules.
  const sheets = [...document.styleSheets].map((sh) => {
    let rules;
    try { rules = [...sh.cssRules].map((r) => r.cssText).join("\n"); } catch (e) { rules = "(unreadable)"; }
    return `${sh.ownerNode ? sh.ownerNode.tagName : "(no owner)"} disabled=${sh.disabled} media=${sh.media.mediaText}\n${rules}`;
  }).join("\n/* next sheet */\n") + "\n/* adopted */ " + (document.adoptedStyleSheets ? document.adoptedStyleSheets.length : 0);
  return { out, sheets };
}
// What every element draws with, read at rest and at each end of the slider it is moved to. In each
// state: the root holds today's entry's colours, and --t and --temp follow the slider (its value over
// 100, and that cubed), whose type, min, max and step are the markup's, which the check models. Every
// element, and its ::before and ::after, has each drifting colour, --t and --temp as the root has them,
// and no filter but the axis's one .sat filter (at the value the check models for the slider's
// position) or the grain's; no element or ::before or ::after draws under a backdrop filter. No colour
// that any element, or any of the pseudo-elements in PSEUDOS that the page's CSS names, computes for
// any property that can hold one (COLOUR_PROPS) is a drifting colour's default, once that colour has
// drifted: that is what is drawn, whatever wrote it. The grain is as the check models it, and its rect draws no colour of the
// palette. No animation or transition runs (the page's only one, the voices' opacity, runs on hover and
// while a voice sounds, which the walk doesn't visit). The page holds nothing the CSSOM check refuses,
// read again in this state, and nothing structure() refuses; and its stylesheets are as they were at
// rest. The walk reads only the states it visits (palette/README.md lists what it doesn't).
// Every state the walk reads, with the page and the entry it compares the root with.
const WALKED = [];
async function invariants(browser, file, { scheme = "light", positions = ["max"], viewport = { width: 1280, height: 900 }, colours = null } = {}) {
  const ctx = await browser.newContext({ colorScheme: scheme, viewport });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOON);
  await page.goto("file://" + file);
  const bad = [];
  const visit = async (label, rest) => {
    const r = await page.evaluate(inPage, { mode: "look", js: true, label, names: Object.keys(DEFAULTS), defaults: DEFAULTS, colours,
      satRaw: SAT_RAW, tlRaw: TL_RAW, ab: SAT_AB, slider0: SLIDER, grainDom: GRAIN_DOM, colourProps: COLOUR_PROPS, pseudos: PSEUDOS });
    bad.push(...r.out, ...await structure(page, label));
    WALKED.push({ file, label, colours });
    if (rest !== null && r.sheets !== rest) bad.push(`${label}: the page's CSS isn't as it was at rest`);
    return r.sheets;
  };
  const rest = await visit(`${scheme} at rest`, null);
  for (const end of positions) {
    await page.evaluate((end) => { const s = document.getElementById("axisSlider"); s.value = end === "min" ? s.min : end === "max" ? s.max : String(end); s.dispatchEvent(new Event("input", { bubbles: true })); }, end);
    await visit(`${scheme} at the slider's ${end}`, rest);
  }
  await ctx.close();
  return bad;
}
// Chromium's own reading of the page's CSS (the CSSOM), the authority on what the check reads as text:
// every stylesheet, into @media, @supports, @layer, @container, nested rules and @keyframes, and every
// style attribute. The drifting colours, --t and --temp are declared once each, in the first top-level
// :root rule, and never !important or registered; only the top-level .sat and .tl-bar.sat rules set a
// filter, at the page's values; no declaration (shorthands included), style attribute or SVG colour
// attribute writes a drifting colour's default, each value read as the colour Chromium draws for it, a
// value that depends on custom properties read with the declaration's own and the root's, and with
// sentinels in place of the drifting colours; no @property, attr(), legacy colour attribute, @import or
// adopted sheet, and nothing structure() refuses; one element with the id gr, the grain's <filter>, and
// one filter attribute, on its rect. With js false it reads the markup; with js true, the page after its
// scripts have run, when only the root's style may hold the drifting names (the reader's) and --t and
// --temp, and a copy of a default in a style or colour attribute counts only where the root's colour
// has drifted from it (the page's own scripts copy each colour's current value there).
async function cssom(browser, file, { js = true, scheme = "light", viewport = { width: 1280, height: 900 } } = {}) {
  const ctx = await browser.newContext({ colorScheme: scheme, viewport, javaScriptEnabled: js });
  const page = await ctx.newPage();
  if (js) await page.clock.setFixedTime(NOON);
  await page.goto("file://" + file);
  const { out } = await page.evaluate(inPage, { mode: "cssom", js, names: Object.keys(DEFAULTS), defaults: DEFAULTS, satRaw: SAT_RAW, tlRaw: TL_RAW });
  out.push(...await structure(page, js ? "after the scripts run" : "as markup"));
  await ctx.close();
  return out;
}
const isDefault = (r) => Object.entries(DEFAULTS).every(([k, v]) => r.vars[k] === v) && r.rest === null && r.t === "0.500";

let failed = 0, passed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log("ok - " + name); }
  else { failed++; console.log("not ok - " + name + (detail ? "\n  " + JSON.stringify(detail) : "")); }
}

(async () => {
  const browser = await chromium.launch();
  try {
    COLOUR_PROPS = await colourProperties(browser);
    check("Chromium names the properties that can hold a colour, the common ones among them",
      ["color", "background-color", "background-image", "border-top-color", "box-shadow", "text-shadow", "fill", "stroke", "stop-color",
        "flood-color", "lighting-color", "outline-color", "text-decoration-color", "caret-color", "column-rule-color", "accent-color",
        "-webkit-text-fill-color", "-webkit-text-stroke-color", "mask-image", "border-image-source", "list-style-image"].every((k) => COLOUR_PROPS.includes(k)), COLOUR_PROPS);
    // The rendered colour check reads the page at both ends of the band where the day's palette may rest the axis.
    const cc = require(path.join(__dirname, "check_colours.cjs"));
    check("the rendered colour check reads the page at both ends of the axis's band", [SPACE.axis_rest.min, SPACE.axis_rest.max].every((x) => cc.VIEWS.some((v) => v.axis === x)), cc.VIEWS.map((v) => v.axis));
    const teal = turn(DEFAULTS["--teal"], 2);
    const base = await read(browser, pageWith(schedule([])));
    check("with no entries, the page keeps its :root colours", isDefault(base), base);
    check("with no entries, the axis rests at the midpoint", base.slider === "50", base);
    check("the page loads without script errors", base.errors.length === 0, base.errors);

    const todayPage = pageWith(schedule([glion(TODAY, { "--teal": teal }, { axis_rest: 52 })]));
    const today1 = await read(browser, todayPage);
    check("today's entry sets its colours", today1.vars["--teal"] === teal, today1);
    check("today's entry sets where the axis rests", today1.rest === "52" && today1.slider === "52" && today1.t === "0.520", today1);
    check("the voices follow today's colours", today1.glionVoice === teal, today1);
    check("the brick specimen follows today's colours", today1.brick === teal, today1);
    check("fixed colours stay fixed", today1.vars["--violet"] === "#6a4fa3" && today1.vars["--ochre"] === "#8a7a52", today1);
    // All seven colours at once, each read where the page uses it.
    const seven = Object.fromEntries(Object.entries(DEFAULTS).map(([k, v]) => [k, turn(v, 2)]));
    const sevenPage = pageWith(schedule([glion(TODAY, seven)]));
    const all7 = await read(browser, sevenPage);
    check("today's entry sets all seven colours, and each reaches a use", checkPasses(sevenPage)
      && Object.entries(seven).every(([k, v]) => v !== DEFAULTS[k] && all7.vars[k] === v && all7.uses[k] === v), { seven, vars: all7.vars, uses: all7.uses });
    // Every element draws with the entry's colours, the root's --t and only the filter the check models.
    check("a browser finds the page's filter and axis parsed: the .sat filter the check reads", SAT_AB !== null, SAT_AB);
    const VIEWS = [["light", { width: 1280, height: 900 }], ["dark", { width: 1280, height: 900 }], ["light", { width: 390, height: 844 }], ["light", { width: 1920, height: 1080 }]];
    check("a browser finds the page's slider and grain as the check reads them", SLIDER.type === "range" && SLIDER.min === "0" && SLIDER.max === "100" && SLIDER.step === "1" && GRAIN_DOM !== null, { SLIDER, GRAIN_DOM });
    // The page itself and every trick below are walked by the same function, in the same views and states.
    const walkAll = async (file, views = VIEWS) => { const bad = []; for (const [scheme, viewport] of views) bad.push(...await invariants(browser, file, { scheme, viewport, positions: ["min", "max"], colours: seven })); return bad; };
    for (const view of VIEWS) {
      const [scheme, viewport] = view;
      const bad = await walkAll(sevenPage, [view]);
      check(`every element draws each colour, --t, --temp and its filter as the check models them (${scheme}, ${viewport.width}×${viewport.height}, at rest, 0 and ∞)`, bad.length === 0, bad.slice(0, 8));
    }
    const mine = WALKED.filter((w) => w.file === sevenPage && w.colours === seven).map((w) => w.label);
    check("the page's own walk reads every view at rest and at both ends of the slider, against today's entry",
      VIEWS.every(([scheme]) => ["at rest", "at the slider's min", "at the slider's max"].every((st) => mine.includes(`${scheme} ${st}`))) && mine.length === VIEWS.length * 3, mine);
    // Chromium's reading of the CSS agrees with the check's, as markup and after the scripts run, in each view.
    check("a browser finds the page's .sat and .tl-bar.sat filters", SAT_RAW !== null && TL_RAW !== null, [SAT_RAW, TL_RAW]);
    const noEntry = pageWith(schedule([]));
    for (const [file, what] of [[sevenPage, "today's entry"], [noEntry, "no entry"]]) {
      check(`the CSSOM holds what the check reads, as markup (${what})`, (await cssom(browser, file, { js: false })).length === 0, await cssom(browser, file, { js: false }));
      for (const [scheme, viewport] of VIEWS) {
        const bad = await cssom(browser, file, { scheme, viewport });
        check(`the CSSOM holds what the check reads, after the scripts run (${what}, ${scheme}, ${viewport.width}×${viewport.height})`, bad.length === 0, bad.slice(0, 8));
      }
    }
    // Edits written to get past a reading of the CSS as text: Chromium's reading of them is refused.
    const withSeven = (text) => write(text.replace(TAG, (_m, a, _b, c) => a + schedule([glion(TODAY, seven)]) + c));
    const cssEdits = {
      "a selector list ending in .sat": PAGE.replace(SAT_RULE, ".role::before," + SAT_RULE),
      "a hover selector listed with .sat": PAGE.replace(SAT_RULE, ".role:hover," + SAT_RULE),
      "a default changed inside @media, hidden between url()s": PAGE.replace("</style>", "@media (min-width:1400px){.x{background:url(/*)} :root{--cyan:#000000} .y{background:url(*/)}}</style>"),
      "a comment left open in one sheet and a filter in the next": PAGE.replace("</head>", "<style>.x{} /* open</style><style>.vcard{filter:saturate(2)}</style></head>"),
      "an escaped copy of a default": PAGE.replace("</style>", ".x{color:#1b7f8\\63}</style>"),
      "a copy in rgb() percentages": PAGE.replace("</style>", ".x{color:rgb(10.59% 49.8% 54.9%)}</style>"),
      "a copy in a custom property": PAGE.replace("</style>", ".x{--y:1px solid #\\31 b7f8c}</style>"),
      "--temp declared in body": PAGE.replace("--temp:.125;", "").replace("</style>", "body{--temp:.125}</style>"),
      "a second <filter id=gr>": PAGE.replace("</body>", '<svg width="0" height="0"><filter id="gr"></filter></svg></body>'),
      "@keyframes that set a drifting colour": PAGE.replace("</style>", "@keyframes k{to{--cyan:#000000}}</style>"),
      "@keyframes that set a filter": PAGE.replace("</style>", "@keyframes k{to{filter:saturate(3)}}</style>"),
      "@property on a drifting colour": PAGE.replace("</style>", "@property --cyan{syntax:'<color>';inherits:false;initial-value:#1b7f8d}</style>"),
      "a drifting colour in @layer": PAGE.replace("</style>", "@layer x{:root{--cyan:#1b7f8d}}</style>"),
      "a filter in a nested rule": PAGE.replace("</style>", ".roles{& .role{filter:saturate(2)}}</style>"),
      "a filter in a style attribute": PAGE.replace('<div class="roles sat">', '<div class="roles sat" style="filter:saturate(2)">'),
      "a drifting colour in a style attribute": PAGE.replace('<div class="roles sat">', '<div class="roles sat" style="--sage:#000000">'),
      "a -webkit-filter": PAGE.replace("</style>", ".vcard{-webkit-filter:saturate(2)}</style>"),
      "a backdrop filter": PAGE.replace("</style>", ".vcard{backdrop-filter:saturate(2)}</style>"),
      "the .sat rule moved inside @media": PAGE.replace(SAT_RULE, "@media (min-width:1400px){" + SAT_RULE + "}"),
      "a copy inside a box shadow": PAGE.replace("</style>", ".x{box-shadow:0 0 2px rgb(27 127 140)}</style>"),
      "a second value for a drifting colour in the first :root rule": PAGE.replace("--cyan:#1b7f8c;", "--cyan:#1b7f8c;--cyan:#1b7f8d;"),
      "a copy in relative rgb()": PAGE.replace("</style>", ".x{color:rgb(from #1b7f8d r g calc(b - 1))}</style>"),
      "a copy in relative rgb(), in a box shadow": PAGE.replace("</style>", ".x{box-shadow:0 0 2px rgb(from red 27 127 140)}</style>"),
      "a copy in color(srgb)": PAGE.replace("</style>", ".x{color:color(srgb 0.105882 0.498039 0.549020)}</style>"),
      "a copy in oklch(), in a gradient": PAGE.replace("</style>", ".x{background:linear-gradient(" + CYAN_OKLCH + ",#fff)}</style>"),
      "a copy in color-mix()": PAGE.replace("</style>", ".x{color:color-mix(in srgb,#1b7f8d 50%,#1b7f8b)}</style>"),
      "a copy in light-dark()": PAGE.replace("</style>", ".x{color:light-dark(rgb(from #1b7f8d r g calc(b - 1)),#000)}</style>"),
      "a copy in a var() fallback": PAGE.replace("</style>", ".x{color:var(--nothing,#1b7f8c)}</style>"),
      "a copy in a custom property of the first :root rule": PAGE.replace("--cyan:#1b7f8c;", "--cyan:#1b7f8c;--x:rgb(27 127 140);"),
      "a copy in an SVG colour attribute": PAGE.replace("</body>", '<svg width="1" height="1"><rect width="1" height="1" fill="hsl(186.9027 67.6647% 32.7451%)"/></svg></body>'),
      "a copy in a style attribute": PAGE.replace('<div class="roles sat">', '<div class="roles sat" style="outline-color:rgb(27 127 140)">'),
      "the first :root rule moved inside @media": PAGE.replace(FIRST_ROOT, "@media all{" + FIRST_ROOT + "}"),
      "a media attribute on the sheet holding :root": PAGE.replace("<style>\n:root{", '<style media="all">\n:root{'),
      "a drifting colour declared !important": PAGE.replace("--cyan:#1b7f8c;", "--cyan:#1b7f8c !important;"),
      "the .sat filter declared !important": PAGE.replace(SAT_RULE, SAT_RULE.replace("))}", ")) !important}")),
      "the .sat filter at another value": PAGE.replace(SAT_RULE, ".sat{filter:saturate(calc(.12 + var(--t)*2.5))}"),
      "the timeline bar's filter rule left out": PAGE.replace(".tl-bar.sat{filter:" + TL_RAW + "}", ""),
      "a second element with a filter attribute": PAGE.replace("</body>", '<svg width="0" height="0"><rect width="1" height="1" filter="url(#gr)"/></svg></body>'),
      "the id gr on an element that isn't the grain's filter": PAGE.replace('<filter id="gr">', '<filter id="gr2">').replace("</body>", '<div id="gr"></div></body>'),
      "an @import": PAGE.replace("</head>", '<style>@import url("x.css");</style></head>'),
      "a declarative shadow root": PAGE.replace("</body>", '<div><template shadowrootmode="closed"><b>x</b></template></div></body>'),
      "a default in @property's initial value, used through var()": PAGE.replace("</style>", "@property --zz{syntax:'<color>';inherits:true;initial-value:" + CYAN_OKLCH + "} .x{color:var(--zz)}</style>"),
      "a default's channels in a custom property of the same rule, drawn by rgb(var())": PAGE.replace("</style>", ".x{--ch:27 127 140;color:rgb(var(--ch))}</style>"),
      "a default's channels in a custom property of the first :root rule, drawn by rgba(var())": PAGE.replace("--cyan:#1b7f8c;", "--cyan:#1b7f8c;--cyan-ch:27,127,140;").replace("</style>", ".x{color:rgba(var(--cyan-ch),.9)}</style>"),
      "a default drawn by relative rgb() from a drifting colour": PAGE.replace("</style>", ".x{color:rgb(from var(--cyan) 27 127 140)}</style>"),
      "a default in a typed attr()": PAGE.replace('<div class="roles sat">', '<div class="roles sat" data-c="' + CYAN_OKLCH + '">').replace("</style>", ".roles{outline-color:attr(data-c type(<color>))}</style>"),
      "a default in a legacy bgcolor attribute": PAGE.replace("</body>", '<table bgcolor="1b7f8c" width="90" height="9"><tr><td></td></tr></table></body>'),
      "a default in oklch() in an SVG stop-color attribute": PAGE.replace("</body>", '<svg width="1" height="1"><linearGradient id="lg"><stop stop-color="' + CYAN_OKLCH + '"/></linearGradient></svg></body>'),
      "a default in an SVG color attribute": PAGE.replace("</body>", '<svg width="1" height="1"><rect width="1" height="1" color="hsl(186.9027 67.6647% 32.7451%)" fill="currentColor"/></svg></body>'),
      "a default in an SVG flood-color attribute": PAGE.replace("</body>", '<svg width="0" height="0"><filter id="f9"><feFlood flood-color="hsl(186.9027 67.6647% 32.7451%)"/></filter></svg></body>'),
      "a default in an SVG lighting-color attribute": PAGE.replace("</body>", '<svg width="0" height="0"><filter id="f9"><feDiffuseLighting lighting-color="hsl(186.9027 67.6647% 32.7451%)"><feDistantLight/></feDiffuseLighting></filter></svg></body>'),
      "a default in a shorthand that holds var()": PAGE.replace("</style>", ".x{border-top:var(--bw,3px) solid hsl(186.9027 67.6647% 32.7451%)}</style>"),
      "a default in a shorthand that holds var(), in a style attribute": PAGE.replace('<div class="roles sat">', '<div class="roles sat" style="border-top:var(--bw,3px) solid hsl(186.9027 67.6647% 32.7451%)">'),
      "an SVG <pattern>": PAGE.replace("</body>", '<svg width="0" height="0"><defs><pattern id="pp" width="9" height="9"><rect width="9" height="9" fill="var(--cyan)"/></pattern></defs></svg></body>'),
      "an SVG <animate>": PAGE.replace("</body>", '<svg width="9" height="9"><rect width="9" height="9"><animate attributeName="opacity" values="0;1" dur="1s" repeatCount="indefinite"/></rect></svg></body>'),
      "an SVG <set>": PAGE.replace("</body>", '<svg width="1" height="1"><rect width="1" height="1"><set attributeName="opacity" to="0.5"/></rect></svg></body>'),
      "@property on a name that isn't a drifting colour": PAGE.replace("</style>", "@property --zz{syntax:'<color>';inherits:true;initial-value:#000}</style>"),
      "attr() in a style attribute": PAGE.replace('<div class="roles sat">', '<div class="roles sat" data-c="red" style="outline-color:attr(data-c type(&lt;color&gt;))">'),
      "a legacy color attribute on <font>": PAGE.replace("</body>", '<font color="1b7f8c">x</font></body>'),
      "the grain's filter renamed, and a filter with the id gr outside the grain": PAGE.replace('<filter id="gr">', '<filter id="gr2">').replace("</body>", '<svg width="0" height="0"><filter id="gr"></filter></svg></body>'),
      "an SVG <image>": PAGE.replace("</body>", '<svg width="1" height="1"><image width="1" height="1"/></svg></body>'),
      "a <picture>": PAGE.replace("</body>", "<picture></picture></body>"),
      "a <video>": PAGE.replace("</body>", "<video></video></body>"),
      "an <input type=image>": PAGE.replace("</body>", '<input type="IMAGE" alt=""></body>'),
      "an SVG <animateMotion>": PAGE.replace("</body>", '<svg width="1" height="1"><rect width="1" height="1"><animateMotion path="M0 0 L1 1" dur="1s"/></rect></svg></body>'),
      "an SVG <animateTransform>": PAGE.replace("</body>", '<svg width="1" height="1"><rect width="1" height="1"><animateTransform attributeName="transform" type="rotate" from="0" to="9" dur="1s"/></rect></svg></body>'),
      "an SVG <animateColor>": PAGE.replace("</body>", '<svg width="1" height="1"><rect width="1" height="1"><animateColor attributeName="fill" to="red" dur="1s"/></rect></svg></body>'),
      "an <img> of an SVG data: URL": PAGE.replace("</body>", "<img alt=\"\" src=\"data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='9' height='9'/>\"></body>"),
    };
    for (const [name, text] of Object.entries(cssEdits)) {
      check(`the edit applies: ${name}`, text !== PAGE);
      const f = withSeven(text);
      const off = await cssom(browser, f, { js: false }), on = await cssom(browser, f);
      check(`the CSSOM check refuses ${name}, as markup and after the scripts run`, off.length > 0 && on.length > 0, { off: off.slice(0, 2), on: on.slice(0, 2) });
    }
    // In the markup, only the reader's values are missing from the root's style: refused as markup.
    const markupEdits = {
      "--t in the root's style attribute": PAGE.replace("<html ", '<html style="--t:.5" '),
    };
    for (const [name, text] of Object.entries(markupEdits)) {
      check(`the edit applies: ${name}`, text !== PAGE);
      const off = await cssom(browser, withSeven(text), { js: false });
      check(`the CSSOM check refuses ${name}, as markup`, off.length > 0, off.slice(0, 2));
    }
    // Scripts that change the CSS once they run, and leave the markup as it was: refused after the scripts run.
    const runtimeEdits = {
      "a script that sets a drifting colour on the body": "document.body.style.setProperty('--cyan','#1b7f8d');",
      "a script that adds a stylesheet with a filter": "var st=document.createElement('style');st.textContent='.vcard{filter:saturate(2)}';document.head.appendChild(st);",
      "a script that adopts a stylesheet": "var sh=new CSSStyleSheet();sh.replaceSync('.x{color:red}');document.adoptedStyleSheets=[sh];",
      "a script that attaches a shadow root": "document.querySelector('footer, main, body').attachShadow({mode:'open'});",
      "a script that attaches a closed shadow root": "document.querySelector('footer, main, body').attachShadow({mode:'closed'});",
      "a script that adds a frame": "document.body.appendChild(document.createElement('iframe'));",
      "a script that writes a default into a style attribute": "document.body.style.setProperty('outline-color','rgb(27 127 140)');",
      "a script that writes a default into an SVG colour attribute": "var r=document.querySelector('#brickArt rect');if(r)r.setAttribute('stroke','#1b7f8c');",
      "a script that inserts a rule into the page's sheet": "document.styleSheets[0].insertRule('.roles{--t:1.3}',document.styleSheets[0].cssRules.length);",
      "a script that adds a <marker>": "var s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.innerHTML='<marker id=\"mk\"></marker>';document.body.appendChild(s);",
      "a script that adds an <object>": "document.body.appendChild(document.createElement('object'));",
      "a script that adds an <embed>": "document.body.appendChild(document.createElement('embed'));",
      "a script that writes a legacy bgcolor attribute": "document.body.setAttribute('bgcolor','1b7f8c');",
      "a script that registers a property with a default as its initial value, used through var()": "CSS.registerProperty({name:'--zz',syntax:'<color>',inherits:true,initialValue:'rgb(27, 127, 140)'});var st=document.createElement('style');st.textContent='.x{color:var(--zz)}';document.head.appendChild(st);",
    };
    for (const [name, js] of Object.entries(runtimeEdits)) {
      const f = withSeven(PAGE.replace("</body>", "<script>" + js + "</script></body>"));
      const off = await cssom(browser, f, { js: false }), on = await cssom(browser, f);
      check(`the CSSOM check refuses ${name}, after the scripts run`, off.length === 0 && on.length > 0, { off: off.slice(0, 2), on: on.slice(0, 2) });
    }
    // Scripts that change what is drawn only in one state the walk visits: each is caught there.
    const atEnd = (js) => PAGE.replace("</body>", "<script>" + js + "</script></body>");
    const onSlider = (cond, act) => atEnd(`document.getElementById("axisSlider").addEventListener("input",function(e){if(${cond}){${act}}});`);
    const tricks = {
      "--t set on an element with no filter, at ∞": onSlider('e.target.value==="100"', 'document.querySelector("title").style.setProperty("--t","1.3")'),
      "--sage changed on one element, at ∞": onSlider('e.target.value==="100"', 'document.querySelector("footer, main, body").style.setProperty("--sage","#000000")'),
      "--amber changed on one element, at 0": onSlider('e.target.value==="0"', 'document.querySelector("footer, main, body").style.setProperty("--amber","#000000")'),
      "--rust changed on one element, in dark mode": atEnd('if(matchMedia("(prefers-color-scheme: dark)").matches)document.body.style.setProperty("--rust","#000000");'),
      "a filter set on one element, at 1920 wide": atEnd('if(matchMedia("(min-width: 1600px)").matches)document.body.style.setProperty("filter","saturate(2)");'),
      "--coral changed on one element, at 390 wide": atEnd('if(matchMedia("(max-width: 500px)").matches)document.body.style.setProperty("--coral","#000000");'),
      "--t held at rest while the slider moves": onSlider("true", 'document.documentElement.style.setProperty("--t","0.5")'),
      "a filter on a ::before": PAGE.replace("</style>", ".vcard::before{filter:saturate(2)}</style>"),
      "a backdrop filter set by a script": atEnd('document.body.style.setProperty("backdrop-filter","saturate(2)");'),
      "a second rect drawn through the grain's filter": PAGE.replace("</body>", '<svg width="9" height="9"><rect width="9" height="9" filter="url(#gr)" fill="var(--cyan)"/></svg></body>'),
      "the root's --cyan changed, at ∞": onSlider("e.target.value===e.target.max", 'document.documentElement.style.setProperty("--cyan","#1b7e95")'),
      "the root's --rose changed, in dark mode": atEnd('if(matchMedia("(prefers-color-scheme: dark)").matches)document.documentElement.style.setProperty("--rose","#000000");'),
      "--temp held at rest while the slider moves": onSlider("true", 'document.documentElement.style.setProperty("--temp","0.1250")'),
      "--temp set to the square of the axis, at rest": atEnd('document.documentElement.style.setProperty("--temp","0.2500");'),
      "--temp registered so that it doesn't inherit": atEnd('CSS.registerProperty({name:"--temp",syntax:"<number>",inherits:false,initialValue:"1"});'),
      "the slider's range widened by a script": atEnd('var s=document.getElementById("axisSlider");s.max=s.max*2;'),
      "the slider's start moved by a script": atEnd('document.getElementById("axisSlider").min="-50";'),
      "the slider's step changed by a script": atEnd('document.getElementById("axisSlider").step="0.5";'),
      "the slider made a number input by a script": atEnd('document.getElementById("axisSlider").type="number";'),
      "a drifting colour set on a ::before": PAGE.replace("</style>", ".feature .f-main::before{--amber:#000000}</style>"),
      "--t set on an ::after": PAGE.replace("</style>", ".vcard::after{--t:1.3}</style>"),
      "a filter on an ::after": PAGE.replace("</style>", ".vcard::after{filter:saturate(2)}</style>"),
      "a backdrop filter on a ::before": PAGE.replace("</style>", ".vcard::before{backdrop-filter:saturate(2)}</style>"),
      "a stylesheet added at ∞, for the slider's track": onSlider("e.target.value===e.target.max", 'var st=document.createElement("style");st.textContent="input[type=range]::-webkit-slider-runnable-track{filter:saturate(3)}";document.head.appendChild(st)'),
      "an animation of a ::before's colour": atEnd('document.querySelector(".feature .f-main").animate({backgroundColor:["#2b55e6","#2b55e6"]},{duration:1e9,pseudoElement:"::before",fill:"both"});'),
      "a closed shadow root": atEnd('document.querySelector(".roles .role").attachShadow({mode:"closed"}).innerHTML="<slot></slot>";'),
      "a <use> that draws a copy": PAGE.replace("</body>", '<svg width="9" height="9"><use href="#gr"/></svg></body>'),
      "another filter on the grain's rect": PAGE.replace("</style>", ".grain rect{filter:url(#gr) saturate(3)}</style>"),
      "the grain's rect filled with a drifting colour": PAGE.replace("</style>", ".grain rect{fill:var(--cyan)}</style>"),
      "the grain changed by a script": atEnd('document.querySelector(".grain feColorMatrix").setAttribute("values","3");'),
      "a default written into a style attribute, at ∞": onSlider("e.target.value===e.target.max", "var r=[].concat.apply([],[].map.call(document.styleSheets,function(x){return [].slice.call(x.cssRules)})).filter(function(x){return x.selectorText===\":root\"})[0];document.querySelectorAll(\".roles .role\")[1].style.setProperty(\"--vc\",r.style.getPropertyValue(\"--cyan\"))"),
      "a second filter with the id gr, added at ∞": onSlider("e.target.value===e.target.max", "var s=document.createElementNS(\"http://www.w3.org/2000/svg\",\"svg\");s.innerHTML=\"<filter id=\\\"gr\\\"><feFlood style=\\\"flood-color:var(--cyan)\\\"/></filter>\";document.body.prepend(s)"),
      "the page's first stylesheet disabled, at ∞": onSlider("e.target.value===e.target.max", "document.styleSheets[0].disabled=true"),
      "the page's second stylesheet disabled, at ∞": onSlider("e.target.value===e.target.max", "document.styleSheets[1].disabled=true"),
      "the page's first stylesheet limited to print, at ∞": onSlider("e.target.value===e.target.max", "document.styleSheets[0].media.mediaText=\"print\""),
      "--t and --temp held together off the slider, at ∞": onSlider("e.target.value===e.target.max", "var d=document.documentElement.style;d.setProperty(\"--t\",\"2\");d.setProperty(\"--temp\",\"8\")"),
      "a default written into an SVG colour attribute, at ∞": onSlider("e.target.value===e.target.max", "var r=[].concat.apply([],[].map.call(document.styleSheets,function(x){return [].slice.call(x.cssRules)})).filter(function(x){return x.selectorText===\":root\"})[0];var e=document.querySelector(\"#brickArt rect\");if(e)e.setAttribute(\"stroke\",r.style.getPropertyValue(\"--cyan\"))"),
      "a closed shadow root attached at ∞": onSlider("e.target.value===e.target.max", "document.querySelector(\".roles .role\").attachShadow({mode:\"closed\"}).innerHTML=\"<slot></slot>\""),
      "a stylesheet adopted at ∞": onSlider("e.target.value===e.target.max", "var sh=new CSSStyleSheet();sh.replaceSync(\".x{color:red}\");document.adoptedStyleSheets=[sh]"),
      "the slider's start moved a little by a script": atEnd('document.getElementById("axisSlider").min="-5";'),
      "a declaration in the page's stylesheet changed, at ∞": onSlider("e.target.value===e.target.max", "var r=[].slice.call(document.styleSheets[0].cssRules).filter(function(x){return x.style&&x.selectorText&&x.selectorText!==\":root\"})[0];r.style.setProperty(\"letter-spacing\",\"1px\")"),
      "a default drawn by a ::before, through a custom property of another rule": PAGE.replace("</style>", ".feature{--ch:27 127 140}.feature .f-main::before{background-color:rgb(var(--ch))}</style>"),
      "a default drawn in a box shadow, through a custom property of another rule": PAGE.replace("</style>", ".roles{--ch:27 127 140}.roles .role{box-shadow:0 0 2px rgb(var(--ch))}</style>"),
      "a default drawn in a gradient, through a custom property of another rule": PAGE.replace("</style>", ".roles{--ch:27 127 140}.roles .role{background-image:linear-gradient(rgb(var(--ch)),#fff)}</style>"),
      "a default drawn in a second shadow and a gradient's second stop, through a custom property of another rule": PAGE.replace("</style>", ".roles{--ch:27 127 140}.roles .role{box-shadow:0 0 1px #fff,0 0 2px rgb(var(--ch));background-image:linear-gradient(#fff,rgb(var(--ch)))}</style>"),
      "a default drawn translucent, through a custom property of another rule": PAGE.replace("</style>", ".roles{--ch:27,127,140}.roles .role{outline:1px solid rgba(var(--ch),.5)}</style>"),
      "a default drawn by a ::first-letter, through a custom property of another rule": PAGE.replace("</style>", ".roles{--ch:27 127 140}.roles .role::first-letter{color:rgb(var(--ch))}</style>"),
      "a legacy colour attribute written at ∞": onSlider("e.target.value===e.target.max", "document.body.setAttribute(\"bgcolor\",\"1b7f8c\")"),
      "an unused custom property holding a default, written into a style attribute at ∞": onSlider("e.target.value===e.target.max", "var r=[].concat.apply([],[].map.call(document.styleSheets,function(x){return [].slice.call(x.cssRules)})).filter(function(x){return x.selectorText===\":root\"})[0];document.body.style.setProperty(\"--unused\",r.style.getPropertyValue(\"--cyan\"))"),
      "a default drawn in oklch(), through a custom property of another rule": PAGE.replace("</style>", ".roles{--lch:" + CYAN_OKLCH.slice(6, -1) + "}.roles .role{outline:1px solid oklch(var(--lch))}</style>"),
      "the grain changed, with the old grain kept in a comment after it": (() => { const i = PAGE.indexOf('<div class="grain"'), j = PAGE.indexOf("</div>", i) + 6; return PAGE.slice(0, i) + PAGE.slice(i, j).replace('values="0"', 'values="3"') + "<!-- " + PAGE.slice(i, j) + " -->" + PAGE.slice(j); })(),
      "a default drawn only at ∞, through a custom property set there": PAGE.replace("</style>", ".feature .f-main::before{background-color:rgb(var(--ch,1 2 3))}</style>").replace("</body>", "<script>document.getElementById(\"axisSlider\").addEventListener(\"input\",function(e){if(" + "e.target.value===e.target.max" + "){document.querySelector(\".feature\").style.setProperty(\"--ch\",\"27 127 140\")}});</script></body>"),
    };
    for (const [name, text] of Object.entries(tricks)) {
      check(`the trick applies: ${name}`, text !== PAGE);
      const bad = await walkAll(withSeven(text));
      check(`the walk catches ${name}`, bad.length > 0, bad.slice(0, 2));
    }
    // And each of these edits, written to get past a reading of the CSS as text, is caught in the browser.
    const edits = {
      "a comment before a redeclaration's colon": PAGE.replace("</style>", ".roles{--cyan/**/:#1b7f8d}</style>"),
      "a second filter with a comment before its colon": PAGE.replace("</style>", ".sat{filter/**/:saturate(calc(.12 + var(--t)*2.5))}</style>"),
      "--t set below the root": PAGE.replace("</style>", ".roles{--t:1.3}</style>"),
      "a .sat inside another .sat": PAGE.replace('<div class="roles sat">', '<div class="sat" style="display:contents"><div class="roles sat">'),
      "@property with no inheritance": PAGE.replace("</style>", "@property/**/--cyan{syntax:'<color>';inherits:false;initial-value:#1b7f8d}</style>"),
    };
    for (const [name, text] of Object.entries(edits)) {
      const f = write(text.replace(TAG, (_m, a, _b, c) => a + schedule([glion(TODAY, seven)]) + c));
      const bad = await invariants(browser, f, { positions: ["max"], colours: seven });
      check(`the browser check catches ${name}`, bad.length > 0, bad.slice(0, 2));
    }
    const dark = await read(browser, pageWith(schedule([glion(TODAY, { "--teal": teal })])), { scheme: "dark" });
    check("today's entry applies in dark mode too", dark.vars["--teal"] === teal, dark);

    // The head alone sets the axis, before the body (and the axis script) is read.
    const readerEnd = PAGE.indexOf("</script>", PAGE.indexOf("var drifting=")) + "</script>".length;
    const headOnly = PAGE.slice(0, readerEnd).replace(TAG, (_m, a, _b, c) => a + schedule([glion(TODAY, { "--teal": teal }, { axis_rest: 52 })]) + c) + "\n</head><body></body></html>";
    const head = await read(browser, write(headOnly));
    check("the head sets the axis before the body is read", head.inlineT === "0.520" && head.inlineTemp === "0.1406" && head.rest === "52", head);

    // Dates, by the fixed UTC clock.
    const two = pageWith(schedule([glion(TODAY, { "--teal": teal }), glion(TOMORROW, { "--teal": turn(DEFAULTS["--teal"], 4) })]));
    const late = await read(browser, two, { at: new Date(TODAY + "T23:59:59.500Z") });
    const early = await read(browser, two, { at: new Date(TOMORROW + "T00:00:00Z") });
    check("the last moment of a UTC day still shows that day's entry", late.vars["--teal"] === teal, late);
    check("the first moment of the next UTC day shows the next entry", early.vars["--teal"] !== teal && early.vars["--teal"] !== DEFAULTS["--teal"], early);
    const other = await read(browser, pageWith(schedule([glion(TOMORROW, { "--teal": teal }, { axis_rest: 52 })])));
    check("another day's entry changes nothing", isDefault(other), other);

    const broken = await read(browser, pageWith("{not json"));
    check("a schedule that isn't JSON leaves the default palette", isDefault(broken) && broken.errors.length === 0, broken);
    const ink = await read(browser, pageWith(schedule([glion(TODAY, { "--teal": teal, "--ink": "#ff0000" })])));
    check("the reader sets only the drifting colours", ink.ink !== "#ff0000" && ink.vars["--teal"] === teal, ink);

    // Agreement with tools/check_palette.py: what it passes is shown as written; what it refuses shows the default.
    check("agreement: the check passes today's entry, and the page shows it", checkPasses(todayPage) && today1.vars["--teal"] === teal, today1);
    const refused = {
      "a colour with a trailing newline": pageWith(schedule([glion(TODAY, { "--teal": teal + "\n" }, { axis_rest: 52 })])),
      "a colour in upper case": pageWith(schedule([glion(TODAY, { "--teal": teal.toUpperCase() }, { axis_rest: 52 })])),
      "a missing colour": pageWith(schedule([(() => { const e = glion(TODAY, { "--teal": teal }, { axis_rest: 52 }); delete e.colours["--sage"]; return e; })()])),
      "an axis rest outside the band": pageWith(schedule([glion(TODAY, { "--teal": teal }, { axis_rest: 80 })])),
      "an axis rest that isn't whole": pageWith(schedule([glion(TODAY, { "--teal": teal }, { axis_rest: 52.5 })])),
      "a second schedule, written another way, before the first": write(PAGE.replace(OPEN,
        '<script id="palette-schedule" type="application/json">' + schedule([glion(TODAY, { "--cyan": "#0000ff", "--teal": "#ffff00" }, { axis_rest: 50 })]) + "</script>\n" + OPEN)),
      "the schedule after the reader": (() => {
        const m = PAGE.match(TAG);
        const text = m[1] + schedule([glion(TODAY, { "--teal": teal }, { axis_rest: 52 })]) + m[3];
        const rest = PAGE.replace(TAG, "");
        const at = rest.indexOf("</script>", rest.indexOf("var drifting=")) + "</script>".length;
        return write(rest.slice(0, at) + "\n" + text + rest.slice(at));
      })(),
      "a <style> with the schedule's id": (() => {
        const m = PAGE.match(TAG);
        return write(PAGE.replace(TAG, '<style type="application/json" id="palette-schedule">' + schedule([glion(TODAY, { "--teal": teal }, { axis_rest: 52 })]) + "</style>"));
      })(),
      "the schedule outside the head": (() => {
        const m = PAGE.match(TAG);
        const text = m[1] + schedule([glion(TODAY, { "--teal": teal }, { axis_rest: 52 })]) + m[3];
        return write(PAGE.replace(TAG, "").replace("</body>", text + "\n</body>"));
      })(),
    };
    for (const [name, file] of Object.entries(refused)) {
      const r = await read(browser, file);
      check(`agreement: ${name} is refused by the check, and the page shows the default palette`, !checkPasses(file) && isDefault(r) && r.errors.length === 0, r);
    }
    // Pages the reader can't show as written, whatever their schedule: the check refuses each.
    const readerStart = PAGE.lastIndexOf("<script>", PAGE.indexOf("var drifting="));
    const withToday = (page) => page.replace(TAG, (_m, a, _b, c) => a + schedule([glion(TODAY, { "--teal": teal }, { axis_rest: 52 })]) + c);
    const around = (before, after) => withToday(PAGE.slice(0, readerStart) + before + PAGE.slice(readerStart, readerEnd) + after + PAGE.slice(readerEnd));
    const notAsWritten = {
      // A module runs after the page's main script: the colours change, the slider doesn't follow.
      "a reader marked type=module": { file: write(withToday(PAGE.slice(0, readerStart) + '<script type="module">' + PAGE.slice(readerStart + "<script>".length))), shown: (r) => r.slider === "50" },
      "a reader marked type=text/plain": { file: write(withToday(PAGE.slice(0, readerStart) + '<script type="text/plain">' + PAGE.slice(readerStart + "<script>".length))), shown: isDefault },
      // Python's parser closes <style/> at once; Chromium reads on to </style>, so the reader never runs.
      "a self-closing <style/> before the reader": { file: write(around("<style/>", "</style>")), shown: isDefault },
      "a self-closing <script/> before the schedule": { file: write(withToday(PAGE.replace(OPEN, "<script/>" + OPEN))), shown: isDefault, errors: true },
      // The page's main script reads the attribute; the reader clears it, so the axis rests at the midpoint.
      "an axis rest written in the markup, with no entry today": { file: pageWith(schedule([]), PAGE.replace("<html ", '<html data-axis-rest="100" ')), shown: (r) => isDefault(r) && r.slider === "50" },
    };
    for (const [name, c] of Object.entries(notAsWritten)) {
      const r = await read(browser, c.file);
      check(`agreement: ${name} is refused by the check (the page doesn't show an entry as written)`, !checkPasses(c.file) && c.shown(r) && (c.errors || r.errors.length === 0), r);
    }
    // tools/check_palette.py models the axis's filter as CSS's saturate matrix on eight-bit sRGB; Chromium draws the same.
    const samples = ["#1b7f8c", "#217e93", "#9c4f16", "#9f4c2c", "#bf5478", "#75924f", "#147f91", "#3b7c8c", "#a9674e", "#985031"];
    const sats = [0.12, 0.4765, 0.5, 1.0, 1.4762, 1.6235, 1.6545, 1.67];
    const predicted = JSON.parse(execFileSync("python3", ["-I", "-c",
      "import sys, json; sys.path.insert(0, sys.argv[1]); import check_palette as c; " +
      "print(json.dumps({h + '@' + s: c.saturated(h, float(s)) for h in sys.argv[2].split(',') for s in sys.argv[3].split(',')}))",
      path.join(ROOT, "tools"), samples.join(","), sats.join(",")]).toString());
    const ctx = await browser.newContext({ viewport: { width: 40, height: 40 }, deviceScaleFactor: 1 });
    const pg = await ctx.newPage();
    let worst = 0;
    for (const h of samples) for (const sat of sats) {
      await pg.setContent(`<body style="margin:0"><div style="width:40px;height:40px;background:${h};filter:saturate(${sat})"></div></body>`);
      const shot = await pg.screenshot({ clip: { x: 20, y: 20, width: 1, height: 1 }, type: "png" });
      const px = await pg.evaluate(async (b64) => {
        const img = new Image(); img.src = "data:image/png;base64," + b64; await img.decode();
        const c = document.createElement("canvas"); c.width = c.height = 1; const x = c.getContext("2d"); x.drawImage(img, 0, 0);
        return [...x.getImageData(0, 0, 1, 1).data.slice(0, 3)];
      }, shot.toString("base64"));
      const want = predicted[h + "@" + sat];
      const wantRgb = [1, 3, 5].map((i) => parseInt(want.slice(i, i + 2), 16));
      worst = Math.max(worst, ...px.map((v, i) => Math.abs(v - wantRgb[i])));
    }
    await ctx.close();
    check("the check's model of the axis's filter matches what Chromium draws, exactly", worst === 0, { worst });
  } finally {
    await browser.close();
    for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
  }
  console.log(`${passed} palette-reader tests passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
