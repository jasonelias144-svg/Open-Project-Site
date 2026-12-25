#!/usr/bin/env node
/*
 * Experiment, not for merge: repeats the colour check's two views that hang
 * in CI (reduced motion, 390×844, axis at the far end, light and dark) and,
 * when one makes no progress for 20 s, prints which Chromium processes and
 * threads are using the CPU, whether a fresh DevTools session to the page
 * answers, and whether the browser answers. Run from the repository root.
 * Written by Claude (AI), technical lead, 2026-12-25.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const m = require(path.resolve("tools/check_colours.cjs"));
const real = require("playwright").chromium;
const N = +process.argv[2] || 6;
let browser = null;
const chromium = { launch: async (o) => (browser = await real.launch(o)) };
let last = Date.now();
const write = process.stderr.write.bind(process.stderr);
process.stderr.write = (s, ...a) => { last = Date.now(); return write(s, ...a); };
const log = (s) => write(`[diag ${new Date().toISOString()}] ${s}\n`);

function ticks() {
  const out = {};
  for (const d of fs.readdirSync("/proc")) {
    if (!/^\d+$/.test(d)) continue;
    let cmd;
    try { cmd = fs.readFileSync(`/proc/${d}/cmdline`, "utf8"); } catch (_e) { continue; }
    if (!/chrom|headless_shell/.test(cmd)) continue;
    const type = (cmd.match(/--type=([a-z-]+)/) || [null, "browser"])[1];
    let tasks = [];
    try { tasks = fs.readdirSync(`/proc/${d}/task`); } catch (_e) { /* gone */ }
    for (const t of tasks) {
      try {
        const st = fs.readFileSync(`/proc/${d}/task/${t}/stat`, "utf8");
        const name = st.slice(st.indexOf("(") + 1, st.lastIndexOf(")"));
        const f = st.slice(st.lastIndexOf(")") + 2).split(" ");
        out[`${d}/${t}`] = { pid: d, type, name, state: f[0], t: +f[11] + +f[12] };
      } catch (_e) { /* gone */ }
    }
  }
  return out;
}
let dumped = false;
setInterval(async () => {
  if (Date.now() - last < 20000) { dumped = false; return; }
  if (dumped) return;
  dumped = true;
  log("no progress for 20 s; sampling Chromium threads over 3 s");
  const a = ticks();
  await new Promise((r) => setTimeout(r, 3000));
  const b = ticks();
  const rows = Object.entries(b).map(([k, v]) => ({ ...v, pct: Math.round((v.t - ((a[k] && a[k].t) || 0)) / 3) }))
    .sort((x, y) => y.pct - x.pct).slice(0, 12);
  for (const r of rows) log(`  pid ${r.pid} ${r.type} thread "${r.name}" state ${r.state} cpu ${r.pct}%`);
  try {
    const ctx = browser.contexts().at(-1); const page = ctx && ctx.pages().at(-1);
    if (page) {
      const s = await ctx.newCDPSession(page);
      const r = await Promise.race([s.send("Runtime.evaluate", { expression: "scrollY + ' of ' + document.documentElement.scrollHeight" }),
        new Promise((res) => setTimeout(() => res("no answer in 5 s"), 5000))]);
      log("  fresh DevTools session to the page: " + JSON.stringify(r).slice(0, 200));
    }
  } catch (e) { log("  fresh DevTools session failed: " + e.message); }
  try {
    const v = await Promise.race([browser.version(), new Promise((res) => setTimeout(() => res("no answer in 5 s"), 5000))]);
    log("  browser: " + v);
  } catch (e) { log("  browser failed: " + e.message); }
}, 2000);

(async () => {
  // "full" repeats the whole check (all views and states, in one browser
  // each time); otherwise only the two views that hang.
  const full = process.argv[3] === "full";
  const views = full ? m.VIEWS : m.VIEWS.filter((v) => v.motion === "reduce" && v.viewport[0] === 390 && v.axis === 100);
  log(`views: ${views.length}; runs: ${N}; ${full ? "with every state" : "scroll-throughs only"}`);
  for (let i = 0; i < N; i++) {
    dumped = false; last = Date.now();
    const t0 = Date.now();
    const out = await m.checkPage(path.resolve("index.html"), full ? { chromium } : { views, states: [], chromium });
    log(`run ${i + 1}: ${Date.now() - t0} ms; ${out.problems.length} problem(s) ${out.problems.map((p) => p.detail).join(" | ")}`);
  }
  process.exit(0);
})();
