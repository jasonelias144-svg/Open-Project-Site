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
// What every element on the page draws with: each drifting colour and --t as the root has them, --t the
// slider's value over 100, and no filter but the axis's one .sat filter (at the value the check models for
// the slider's position) or the grain's; no ::before or ::after under any filter. Read at rest and with the
// slider moved to each given position. It reads what is drawn in the states it visits: hover, focus, an
// open menu and positions between those given are not visited.
const SAT_RULE = ".sat{filter:saturate(calc(.12 + var(--t)*1.55))}";
const SAT_AB = (() => { const m = PAGE.match(/\.sat\{filter:saturate\(calc\(([\d.]+) \+ var\(--t\)\*([\d.]+)\)\)\}/); return m ? [+m[1], +m[2]] : null; })();
async function invariants(browser, file, { scheme = "light", positions = [100], viewport = { width: 1280, height: 900 } } = {}) {
  const ctx = await browser.newContext({ colorScheme: scheme, viewport });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOON);
  await page.goto("file://" + file);
  const bad = [];
  const look = (names, ab, label) => page.evaluate(({ names, ab, label }) => {
    const out = [], root = getComputedStyle(document.documentElement);
    const want = Object.fromEntries(names.concat(["--t"]).map((n) => [n, root.getPropertyValue(n).trim()]));
    // The check models the filter at each position of the slider, so --t must be the slider's value over 100.
    const slider = document.getElementById("axisSlider");
    const t = slider ? Number(slider.value) / 100 : NaN;
    const grain = document.querySelector("body > div.grain > svg > rect");
    if (!(Math.abs(parseFloat(want["--t"]) - t) < 1e-6)) out.push(`${label}: the root's --t is ${want["--t"]}, but the slider is at ${slider ? slider.value : "nothing"}`);
    for (const el of document.querySelectorAll("*")) {
      // Pseudo-elements draw too; none may carry a filter.
      for (const pe of ["::before", "::after"]) {
        const pf = getComputedStyle(el, pe).filter;
        if (pf !== "none") out.push(`${label}: ${el.tagName}${el.id ? "#" + el.id : ""}${pe} draws under filter ${pf}`);
      }
      const cs = getComputedStyle(el);
      for (const n of names.concat(["--t"])) if (cs.getPropertyValue(n).trim() !== want[n]) { out.push(`${label}: ${el.tagName}${el.id ? "#" + el.id : ""} has ${n} ${cs.getPropertyValue(n).trim()}, not ${want[n]}`); break; }
      if (cs.backdropFilter && cs.backdropFilter !== "none") out.push(`${label}: ${el.tagName}${el.id ? "#" + el.id : ""} draws under backdrop filter ${cs.backdropFilter}`);
      const f = cs.filter;
      if (f === "none") continue;
      if (el === grain && f === 'url("#gr")') continue;
      const m = /^saturate\(([\d.]+)\)$/.exec(f);
      const sat = el.classList && el.classList.contains("sat");
      const expect = el.classList.contains("tl-bar") ? Math.min(1, ab[0] + t * ab[1]) : ab[0] + t * ab[1];
      if (!sat || !m || Math.abs(parseFloat(m[1]) - expect) > 1e-4) out.push(`${label}: ${el.tagName}${el.id ? "#" + el.id : ""}.${[...el.classList].join(".")} draws under filter ${f} (expected ${sat ? "saturate(" + expect.toFixed(4) + ")" : "none"})`);
      else if (el.parentElement && el.parentElement.closest(".sat")) out.push(`${label}: ${el.tagName}.${[...el.classList].join(".")} is a .sat inside another .sat, so its filters stack`);
    }
    return out;
  }, { names, ab, label });
  const names = Object.keys(DEFAULTS);
  bad.push(...await look(names, SAT_AB, `${scheme} at rest`));
  for (const v of positions) {
    await page.evaluate((v) => { const s = document.getElementById("axisSlider"); s.value = String(v); s.dispatchEvent(new Event("input", { bubbles: true })); }, v);
    bad.push(...await look(names, SAT_AB, `${scheme} at slider ${v}`));
  }
  await ctx.close();
  return bad;
}
// Chromium's own reading of the page's CSS (the CSSOM), the authority on what the check reads as text:
// every stylesheet, into @media, @supports, @layer, @container, nested rules and @keyframes, and every
// style attribute. The drifting colours, --t and --temp are declared once each, in the first top-level
// :root rule, and never !important or registered; only the top-level .sat and .tl-bar.sat rules set a
// filter, at the page's values; no declaration writes a drifting colour's default; no @import, adopted
// sheet or shadow root; one element with the id gr, the grain's <filter>, and one filter attribute, on
// its rect. With js false it reads the markup; with js true, the page after its scripts have run, when
// only the root's style may hold the drifting names (the reader's) and --t and --temp, and a style
// attribute's copy of a default counts only where the root's colour has drifted from it.
const FILTER_RAW = (sel) => { const m = PAGE.match(new RegExp("(?:^|[{};])\\s*" + sel.replace(/\./g, "\\.") + "\\{filter:([^;}]*)\\}", "m")); return m ? m[1] : null; };
const SAT_RAW = FILTER_RAW(".sat"), TL_RAW = FILTER_RAW(".tl-bar.sat");
async function cssom(browser, file, { js = true, scheme = "light", viewport = { width: 1280, height: 900 } } = {}) {
  const ctx = await browser.newContext({ colorScheme: scheme, viewport, javaScriptEnabled: js });
  const page = await ctx.newPage();
  if (js) await page.clock.setFixedTime(NOON);
  await page.goto("file://" + file);
  const out = await page.evaluate(({ names, defaults, satRaw, tlRaw, js }) => {
    const out = [];
    const counted = new Set(names.concat(["--t", "--temp"]));
    const FILTERS = new Set(["filter", "-webkit-filter", "backdrop-filter"]);
    const squash = (x) => x.replace(/\s+/g, "");
    const probe = document.createElement("i");
    const rgbOf = (v) => { probe.style.color = ""; probe.style.color = v; return probe.style.color; };
    const triple = (x) => { const m = /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)/.exec(x); return m ? m.slice(1, 4).map(Number) : null; };
    const defaultTriples = Object.entries(defaults).map(([k, hex]) => [k, triple(rgbOf(hex))]);
    // A drifting colour's default written in a value, in any notation a browser reads as that colour.
    const copies = (value, only = null) => {
      const cands = [value, ...[...value.matchAll(/[a-z-]*\([^()]*\)/gi)].map((m) => m[0]),
        ...[...value.matchAll(/(?:\\[0-9a-fA-F]{1,6}\s?|\\.|[^\s,()\/])+/g)].map((m) => m[0])];
      const hit = new Set();
      for (const c of cands) {
        const t = triple(rgbOf(c));
        if (t) for (const [k, d] of defaultTriples) if ((!only || only.has(k)) && d.every((x, i) => Math.abs(x - t[i]) < 0.5)) hit.add(k);
      }
      return [...hit];
    };
    let firstRoot = null;
    const seen = Object.fromEntries([...counted].map((n) => [n, []]));
    const filterRules = { ".sat": 0, ".tl-bar.sat": 0 };
    const inspect = (style, rule, top, label) => {
      for (let i = 0; i < style.length; i++) {
        const p = style.item(i), v = style.getPropertyValue(p), imp = style.getPropertyPriority(p);
        if (counted.has(p)) seen[p].push({ rule, imp, label });
        if (FILTERS.has(p)) {
          const sel = top && rule instanceof CSSStyleRule ? rule.selectorText : null;
          if (p === "filter" && !imp && ((sel === ".sat" && squash(v) === squash(satRaw)) || (sel === ".tl-bar.sat" && squash(v) === squash(tlRaw)))) filterRules[sel]++;
          else out.push(`${label} sets ${p}: ${v}${imp ? " !" + imp : ""}; only the top-level .sat and .tl-bar.sat rules may set a filter, at the page's values`);
        }
        if (!(rule && rule === firstRoot && counted.has(p))) for (const k of copies(v)) out.push(`${label} writes ${k}'s default (${p}: ${v})`);
      }
    };
    const walk = (rules, top, label) => {
      for (const r of rules) {
        const name = r.selectorText || r.keyText || r.conditionText || r.name || r.constructor.name;
        if (r instanceof CSSImportRule) { out.push(`${label}: an @import, which this check can't follow`); continue; }
        if (typeof CSSPropertyRule !== "undefined" && r instanceof CSSPropertyRule) {
          if (counted.has(r.name)) out.push(`${label}: @property ${r.name}, which changes how it inherits and what it falls back to`);
          continue;
        }
        if (top && r instanceof CSSStyleRule && firstRoot === null && r.selectorText === ":root") firstRoot = r;
        if (r.style) inspect(r.style, r, top, `${label} ${name}`);
        if (r.cssRules && r.cssRules.length) walk(r.cssRules, false, `${label} ${name} >`);
      }
    };
    if (document.adoptedStyleSheets && document.adoptedStyleSheets.length) out.push("the document has adopted stylesheets");
    [...document.styleSheets].forEach((sh, i) => {
      let rules;
      try { rules = sh.cssRules; } catch (e) { out.push(`stylesheet ${i} can't be read (${e.name})`); return; }
      walk(rules, true, `stylesheet ${i}${sh.ownerNode ? " <" + sh.ownerNode.tagName.toLowerCase() + ">" : ""}`);
    });
    if (firstRoot === null) out.push("no top-level :root rule");
    else if (firstRoot.parentStyleSheet.disabled || firstRoot.parentStyleSheet.media.mediaText) out.push("the first :root rule's stylesheet is disabled or applies only to some media");
    else for (const n of names) {
      const v = firstRoot.style.getPropertyValue(n).trim().toLowerCase();
      if (v !== defaults[n]) out.push(`the first :root rule sets ${n} to ${v || "nothing"}, not its default ${defaults[n]}`);
    }
    for (const n of counted) {
      const list = seen[n], inRoot = list.filter((d) => d.rule === firstRoot);
      if (list.length !== 1 || inRoot.length !== 1) out.push(`${n} is declared ${list.length} time(s), ${inRoot.length} in the first top-level :root rule (${list.map((d) => d.label).join("; ")}); it must be declared once, there`);
      else if (inRoot[0].imp) out.push(`${n} is declared !important`);
    }
    if (filterRules[".sat"] !== 1 || filterRules[".tl-bar.sat"] !== 1) out.push(`the .sat and .tl-bar.sat filter rules are found ${filterRules[".sat"]} and ${filterRules[".tl-bar.sat"]} times, not once each`);
    // After the scripts run, the page's own scripts copy each colour's current value into style attributes
    // (the voices' --vc); a copy of a default is stale only where the root's colour has drifted from it.
    const rootNow = getComputedStyle(document.documentElement);
    const drifted = new Set(names.filter((n) => rootNow.getPropertyValue(n).trim().toLowerCase() !== defaults[n]));
    for (const el of document.querySelectorAll("*")) {
      const label = `<${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}> style`;
      if (el.shadowRoot) out.push(`<${el.tagName.toLowerCase()}> has a shadow root`);
      const st = el.style;
      if (!st || !st.length) continue;
      const mine = js && el === document.documentElement;
      for (let i = 0; i < st.length; i++) {
        const p = st.item(i), v = st.getPropertyValue(p);
        if (counted.has(p) && !mine) out.push(`${label} sets ${p}; ${js ? "only the reader, on the root, may" : "no style attribute may"}`);
        if (FILTERS.has(p)) out.push(`${label} sets ${p}: ${v}; no style attribute may set a filter`);
        if (!(mine && counted.has(p))) for (const k of copies(v, js ? drifted : null)) out.push(`${label} writes ${k}'s default (${p}: ${v})`);
      }
    }
    const grs = document.querySelectorAll('[id="gr"]');
    if (grs.length !== 1 || grs[0].tagName.toLowerCase() !== "filter") out.push(`${grs.length} elements have the id gr; url(#gr) draws through the first, which must be the grain's <filter> and the only one`);
    const fa = [...document.querySelectorAll("[filter]")];
    if (fa.length !== 1 || fa[0].tagName.toLowerCase() !== "rect" || fa[0].getAttribute("filter").trim() !== "url(#gr)") out.push(`${fa.length} elements have a filter attribute (${fa.map((e) => e.tagName.toLowerCase() + "=" + e.getAttribute("filter")).join(", ")}); only the grain's rect may`);
    return out;
  }, { names: Object.keys(DEFAULTS), defaults: DEFAULTS, satRaw: SAT_RAW, tlRaw: TL_RAW, js });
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
    const walkAll = async (file) => { const bad = []; for (const [scheme, viewport] of VIEWS) bad.push(...await invariants(browser, file, { scheme, viewport, positions: [0, 100] })); return bad; };
    for (const [scheme, viewport] of VIEWS) {
      const bad = await invariants(browser, sevenPage, { scheme, viewport, positions: [0, 100] });
      check(`every element draws each colour, --t and its filter as the check models them (${scheme}, ${viewport.width}×${viewport.height}, at rest, 0 and ∞)`, bad.length === 0, bad.slice(0, 8));
    }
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
    };
    for (const [name, text] of Object.entries(cssEdits)) {
      check(`the edit applies: ${name}`, text !== PAGE);
      const f = withSeven(text);
      const off = await cssom(browser, f, { js: false }), on = await cssom(browser, f);
      check(`the CSSOM check refuses ${name}, as markup and after the scripts run`, off.length > 0 && on.length > 0, { off: off.slice(0, 2), on: on.slice(0, 2) });
    }
    // Scripts that change the CSS once they run, and leave the markup as it was: refused after the scripts run.
    const runtimeEdits = {
      "a script that sets a drifting colour on the body": "document.body.style.setProperty('--cyan','#1b7f8d');",
      "a script that adds a stylesheet with a filter": "var st=document.createElement('style');st.textContent='.vcard{filter:saturate(2)}';document.head.appendChild(st);",
      "a script that adopts a stylesheet": "var sh=new CSSStyleSheet();sh.replaceSync('.x{color:red}');document.adoptedStyleSheets=[sh];",
      "a script that attaches a shadow root": "document.querySelector('footer, main, body').attachShadow({mode:'open'});",
      "a script that inserts a rule into the page's sheet": "document.styleSheets[0].insertRule('.roles{--t:1.3}',document.styleSheets[0].cssRules.length);",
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
      const bad = await invariants(browser, f, { positions: [100] });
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
