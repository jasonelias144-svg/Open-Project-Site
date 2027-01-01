/*
 * Tests for the page's palette reader (palette/README.md), in Chromium:
 * today's entry sets the drifting colours and the axis rest, every use of a
 * colour follows it, and anything else leaves the default palette.
 *
 *   node tools/test_palette_reader.cjs
 *
 * Each case writes a copy of index.html with its own schedule into a
 * temporary folder and opens it from there. Written by Claude (AI),
 * technical lead, 2027-01-01.
 */
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium } = require("playwright");

const ROOT = path.join(__dirname, "..");
const PAGE = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const SPACE = JSON.parse(fs.readFileSync(path.join(ROOT, "palette", "space.json"), "utf8"));
const TAG = /(<script type="application\/json" id="palette-schedule">)([\s\S]*?)(<\/script>)/;
const DEFAULTS = Object.fromEntries(Object.entries(SPACE.hues).map(([k, v]) => [k, v.default]));
const today = new Date().toISOString().slice(0, 10);
const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

// A colour turned at constant luminance, from the schedule writer itself.
const turn = (hex, deg) => execFileSync("python3", ["-I", "-c",
  "import sys; sys.path.insert(0, sys.argv[1]); import palette_schedule as p; print(p.turn(sys.argv[2], float(sys.argv[3])))",
  path.join(ROOT, "tools"), hex, String(deg)]).toString().trim();

function pageWith(scheduleText) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "palette-"));
  const file = path.join(dir, "index.html");
  fs.writeFileSync(file, PAGE.replace(TAG, (_m, a, _b, c) => a + scheduleText + c));
  return file;
}
const entry = (date, over = {}) => Object.assign({ date, axis_rest: SPACE.axis_rest.default, colours: Object.assign({}, DEFAULTS), chosen_by: "default" }, over);
const schedule = (entries) => JSON.stringify({ space: "palette/space.json", entries });

async function read(browser, file, scheme = "light") {
  const ctx = await browser.newContext({ colorScheme: scheme, viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("file://" + file);
  const out = await page.evaluate((names) => {
    const css = getComputedStyle(document.documentElement);
    const v = {};
    for (const n of names) v[n] = css.getPropertyValue(n).trim();
    const glion = [...document.querySelectorAll("#voiceList button.voice")][2];
    const lit = document.querySelector("#brickArt rect[fill^='#']");
    return {
      vars: v,
      ink: css.getPropertyValue("--ink").trim(),
      rest: document.documentElement.getAttribute("data-axis-rest"),
      slider: document.getElementById("axisSlider").value,
      t: css.getPropertyValue("--t").trim(),
      glionVoice: glion ? glion.style.getPropertyValue("--vc").trim() : null,
      brick: lit ? lit.getAttribute("fill") : null,
    };
  }, [...Object.keys(DEFAULTS), "--violet", "--purple", "--ochre"]);
  await ctx.close();
  return { ...out, errors };
}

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
    check("with no entries, the page keeps its :root colours", Object.entries(DEFAULTS).every(([k, v]) => base.vars[k] === v) && base.rest === null, base);
    check("with no entries, the axis rests at the midpoint", base.slider === "50" && base.t === "0.500", base);
    check("the page loads without script errors", base.errors.length === 0, base.errors);

    const today1 = await read(browser, pageWith(schedule([entry(today, { chosen_by: "glion", axis_rest: 53, colours: Object.assign({}, DEFAULTS, { "--teal": teal }) })])));
    check("today's entry sets its colours", today1.vars["--teal"] === teal, today1);
    check("today's entry sets where the axis rests", today1.rest === "53" && today1.slider === "53" && today1.t === "0.530", today1);
    check("the voices follow today's colours", today1.glionVoice === teal, today1);
    check("the brick specimen follows today's colours", today1.brick === teal, today1);
    check("fixed colours stay fixed", today1.vars["--violet"] === "#6a4fa3" && today1.vars["--ochre"] === "#8a7a52", today1);
    const dark = await read(browser, pageWith(schedule([entry(today, { chosen_by: "glion", colours: Object.assign({}, DEFAULTS, { "--teal": teal }) })])), "dark");
    check("today's entry applies in dark mode too", dark.vars["--teal"] === teal, dark);

    const other = await read(browser, pageWith(schedule([entry(tomorrow, { chosen_by: "glion", axis_rest: 53, colours: Object.assign({}, DEFAULTS, { "--teal": teal }) })])));
    check("another day's entry changes nothing", other.vars["--teal"] === DEFAULTS["--teal"] && other.rest === null, other);

    const broken = await read(browser, pageWith("{not json"));
    check("a schedule that isn't JSON leaves the default palette", broken.vars["--teal"] === DEFAULTS["--teal"] && broken.errors.length === 0, broken);

    const ink = await read(browser, pageWith(schedule([entry(today, { chosen_by: "glion", colours: Object.assign({}, DEFAULTS, { "--ink": "#ff0000" }) })])));
    check("the reader sets only the drifting colours", ink.ink !== "#ff0000", ink);

    const odd = await read(browser, pageWith(schedule([entry(today, { chosen_by: "glion", axis_rest: 52.5, colours: Object.assign({}, DEFAULTS, { "--teal": "red" }) })])));
    check("a colour not written #rrggbb, or an axis rest that isn't whole, is ignored", odd.vars["--teal"] === DEFAULTS["--teal"] && odd.rest === null, odd);
  } finally {
    await browser.close();
  }
  console.log(`${passed} palette-reader tests passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
