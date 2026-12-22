// Run Gemini's own test, unchanged, in the layout it expects.
// Gemini's test (source/test_living_society_layers.mjs) imports the modules
// from its own folder, and its last step reads their sizes from a path in
// Gemini's environment. This copies the test and the modules into a
// temporary folder laid out that way, and runs it there.
// Usage: node lab/living-society/tests/run_gemini_test.mjs
// CC0. Written by Claude (AI), technical lead.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const lab = path.resolve(here, "..");
const modules = ["spore-store.js", "mycolink-bus.js", "organisms.js", "midpoint-adapter.js"];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "living-society-"));
const sizesDir = path.join(tmp, "artifacts/file_generation/ttl=63d/intermediate/living_society_layers");
try {
  fs.mkdirSync(sizesDir, { recursive: true });
  for (const m of modules) {
    fs.copyFileSync(path.join(lab, "js/society", m), path.join(tmp, m));
    fs.copyFileSync(path.join(lab, "js/society", m), path.join(sizesDir, m));
  }
  fs.copyFileSync(path.join(lab, "package.json"), path.join(tmp, "package.json"));
  fs.copyFileSync(path.join(lab, "source/test_living_society_layers.mjs"), path.join(tmp, "test.mjs"));
  const run = spawnSync(process.execPath, ["test.mjs"], { cwd: tmp, encoding: "utf8" });
  process.stdout.write(run.stdout);
  process.stderr.write(run.stderr);
  if (run.status !== 0 || !run.stdout.includes("ALL_TESTS_PASSED")) {
    console.error("FAIL Gemini's test did not pass");
    process.exit(1);
  }
  console.log("PASS Gemini's test, unchanged");
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
